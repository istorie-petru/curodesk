package org.curodav.feeds

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSourceBitmapLoader
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.CacheBitmapLoader
import androidx.media3.session.MediaController
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.MoreExecutors
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.curodav.feeds.data.Episodes
import org.curodav.feeds.data.FeedsStore
import org.curodav.feeds.data.Pictures
import org.curodav.sdk.ConnectionStore
import org.curodav.sdk.CurodavClient
import org.curodav.sdk.api.PodcastEpisode
import org.curodav.sdk.api.PodcastPlaceBody
import org.curodav.sdk.api.api

/**
 * Plays a podcast's episode in the background, with its notification and the lock screen's controls. The audio comes through Curo
 * with this phone's token; where it is goes to the server every 15 seconds while playing, on pause and at the end (the web goes on
 * from there). One episode at a time: podcasts are heard one by one.
 */
@UnstableApi
class ListenService : MediaSessionService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var player: ExoPlayer
    private lateinit var session: MediaSession
    private var client: CurodavClient? = null
    private var reportedAt = 0L

    override fun onCreate() {
        super.onCreate()
        running = true
        setMediaNotificationProvider(androidx.media3.session.DefaultMediaNotificationProvider(this).apply { setSmallIcon(R.drawable.ic_notification) })
        client = ConnectionStore(this).load()?.let { CurodavClient(it) }
        val http = DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(false)
            .setDefaultRequestProperties(client?.let { mapOf("Authorization" to it.authorization) }.orEmpty())
        val data = DefaultDataSource.Factory(this, http)
        player = ExoPlayer.Builder(this)
            // Many podcast files have no seek table; their bit rate still lets the place be moved.
            .setMediaSourceFactory(DefaultMediaSourceFactory(data, androidx.media3.extractor.DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true)))
            .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), true)
            .setHandleAudioBecomingNoisy(true).setWakeMode(C.WAKE_MODE_NETWORK)
            .setSeekBackIncrementMs(15_000).setSeekForwardIncrementMs(30_000)
            .build()
        player.addListener(object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) { if (!isPlaying && player.playbackState != Player.STATE_ENDED) report() }
            override fun onPlaybackStateChanged(state: Int) { if (state == Player.STATE_ENDED) report(ended = true) }
            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) { reportedAt = 0 }
            override fun onPlayerError(error: PlaybackException) { Listening.failed.value = player.currentMediaItem?.mediaId.orEmpty() }
        })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, player).setSessionActivity(open)
            .setBitmapLoader(CacheBitmapLoader(DataSourceBitmapLoader(MoreExecutors.listeningDecorator(Executors.newSingleThreadExecutor()), data)))
            .build()
        scope.launch {
            while (isActive) {
                delay(1000)
                if (player.isPlaying && System.currentTimeMillis() - reportedAt >= Episodes.REPORT_MS) report()
            }
        }
    }

    /** Tells the server where the episode is; its answer takes the episode's place in the phone's list. A missed report is no loss. */
    private fun report(ended: Boolean = false) {
        val uid = player.currentMediaItem?.mediaId ?: return
        val c = client ?: return
        val position = player.currentPosition.coerceAtLeast(0) / 1000.0
        val duration = player.duration.takeIf { it > 0 }?.let { it / 1000.0 }
        reportedAt = System.currentTimeMillis()
        scope.launch {
            runCatching { c.api.setPodcastPlace(uid, PodcastPlaceBody(position, duration, ended.takeIf { it })) }.getOrNull()
                ?.let { FeedsStore.get(this@ListenService).placed(it) }
        }
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession = session

    /** Swiped away from the recent apps while paused: nothing keeps playing, so the service goes. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        if (!player.playWhenReady || player.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        report()
        session.release()
        player.release()
        client?.close()
        scope.cancel()
        running = false
        super.onDestroy()
    }

    companion object {
        /** The service lives in the app's process, so this says whether an episode may be playing when the app comes back. */
        @Volatile var running = false
    }
}

/** What the screens show of the player. Times are milliseconds. */
data class Now(val uid: String = "", val title: String = "", val show: String = "", val showUid: String = "", val playing: Boolean = false,
               val loading: Boolean = false, val position: Long = 0, val duration: Long = 0, val speed: Float = 1f)

/** The app's hand on [ListenService]. */
@UnstableApi
object Listening {
    private val state = MutableStateFlow(Now())
    val now = state.asStateFlow()
    /** The episode that could not be played, for the app to say so. */
    val failed = MutableStateFlow("")
    private var controller: MediaController? = null
    private val waiting = mutableListOf<(MediaController) -> Unit>()
    private var connecting = false
    private var ticking: Job? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private fun with(context: Context, use: (MediaController) -> Unit) {
        controller?.takeIf { it.isConnected }?.let { use(it); return }
        waiting.add(use)
        if (connecting) return
        connecting = true
        val future = MediaController.Builder(context.applicationContext, SessionToken(context.applicationContext, ComponentName(context.applicationContext, ListenService::class.java))).buildAsync()
        future.addListener({
            connecting = false
            val made = runCatching { future.get() }.getOrNull() ?: run { waiting.clear(); return@addListener }
            controller = made
            made.addListener(object : Player.Listener { override fun onEvents(player: Player, events: Player.Events) = look(player) })
            waiting.toList().also { waiting.clear() }.forEach { it(made) }
            look(made)
            ticking?.cancel()
            ticking = scope.launch { while (isActive) { delay(500); controller?.takeIf { it.isPlaying }?.let(::look) } }
        }, MoreExecutors.directExecutor())
    }

    private fun look(p: Player) {
        val item = p.currentMediaItem
        state.value = if (item == null) Now() else Now(item.mediaId, item.mediaMetadata.title?.toString().orEmpty(), item.mediaMetadata.artist?.toString().orEmpty(),
            item.mediaMetadata.extras?.getString("show").orEmpty(), p.isPlaying, p.playbackState == Player.STATE_BUFFERING,
            p.currentPosition.coerceAtLeast(0), p.duration.coerceAtLeast(0), p.playbackParameters.speed)
    }

    /** Joins a service already playing, so the bar shows after the app is reopened; with none running nothing is started. */
    fun connect(context: Context) { if (ListenService.running) with(context) { } }

    /** Plays an episode from where it was left; the one playing already just plays on. */
    fun play(context: Context, server: String, e: PodcastEpisode) = with(context) { c ->
        if (c.currentMediaItem?.mediaId == e.uid) { c.play(); return@with }
        failed.value = ""
        val meta = MediaMetadata.Builder().setTitle(e.title).setArtist(e.show_title)
            .setArtworkUri(android.net.Uri.parse(Pictures.url(server, e.show, -1)))
            .setExtras(android.os.Bundle().apply { putString("show", e.show) }).build()
        c.setMediaItem(MediaItem.Builder().setMediaId(e.uid).setUri(Episodes.audioUrl(server, e.uid)).setMediaMetadata(meta).build(), Episodes.startAt(e) * 1000)
        c.prepare()
        c.play()
    }

    fun toggle(context: Context) = with(context) { if (it.isPlaying) it.pause() else it.play() }
    fun seekBy(context: Context, ms: Long) = with(context) { it.seekTo((it.currentPosition + ms).coerceIn(0, it.duration.takeIf { d -> d > 0 } ?: Long.MAX_VALUE)) }
    fun seekTo(context: Context, ms: Long) = with(context) { it.seekTo(ms.coerceAtLeast(0)) }
    fun speed(context: Context, speed: Float) = with(context) { it.setPlaybackSpeed(speed) }
    fun stop(context: Context) = with(context) { it.stop(); it.clearMediaItems() }
}
