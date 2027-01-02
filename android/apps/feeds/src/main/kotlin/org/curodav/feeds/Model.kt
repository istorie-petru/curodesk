package org.curodav.feeds

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.curodav.design.tr
import org.curodav.feeds.data.FeedsStore
import org.curodav.sdk.ApiException
import org.curodav.sdk.Connection
import org.curodav.sdk.ConnectionStore
import org.curodav.sdk.CurodavClient
import org.curodav.sdk.api.FeedBody
import org.curodav.sdk.api.NewFeedBody
import org.curodav.sdk.api.api
import org.curodav.feeds.data.Links
import org.curodav.feeds.data.Kinds
import org.curodav.feeds.data.Marks
import org.curodav.feeds.data.Opens
import org.curodav.feeds.data.Pictures

/** The Art app, which keeps a picture handed to it (Save to Art). */
const val ART = "org.curo.pineart"

enum class Tab { Articles, Feeds, Links }
enum class Show { Unread, Saved, All }

sealed interface Screen {
    /** An article open in the reader. */
    data class Reader(val uid: String) : Screen
    /** The pictures of an article in the picture viewer, from the [start]th. */
    data class Pictures(val uid: String, val start: Int = 0) : Screen
    /** An episode that carries its pages, in the scroll reader. */
    data class Pages(val uid: String) : Screen
    /** The podcast player, over whatever was open. */
    data object Player : Screen
    data object Settings : Screen
    data object About : Screen
}

data class Shell(val connection: Connection? = null, val tab: Tab = Tab.Articles, val screens: List<Screen> = emptyList(), val show: Show = Show.Unread,
                 /** Only the articles of this source, or of this collection (its uid) when `collection` is set. */
                 val source: String = "", val collection: String = "", val query: String = "", val connecting: Boolean = false, val message: String? = null,
                 /** A source or link change is on its way to the server. */
                 val working: Boolean = false,
                 /** Why the server refused the last source or link change, shown in its sheet (a snackbar would sit under the sheet). */
                 val refused: String? = null)

class FeedsViewModel(app: Application) : AndroidViewModel(app) {
    private val connections = ConnectionStore(app)
    val settings = Settings.get(app)
    val store = FeedsStore.get(app)
    private val _shell = MutableStateFlow(Shell(connection = connections.load()))
    val shell = _shell.asStateFlow()
    val state = store.state

    init { if (_shell.value.connection != null) DigestWorker.start(app) }

    /** The server is asked before the connection is kept, so a wrong token says so at once. */
    fun connect(connection: Connection) {
        if (_shell.value.connecting) return
        val client = CurodavClient(connection)
        viewModelScope.launch {
            _shell.update { it.copy(connecting = true, message = null) }
            try {
                client.api.listFeeds()
                connections.save(connection)
                _shell.update { it.copy(connection = connection, connecting = false) }
                DigestWorker.start(getApplication())
                refresh()
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                _shell.update { it.copy(connecting = false, message = explain(e)) }
            } finally { client.close() }
        }
    }

    /** Also picks up a connection another Curodav app passed on while this one was closed. */
    fun came() {
        val kept = connections.load()
        if (kept != _shell.value.connection) _shell.update { it.copy(connection = kept) }
        if (kept != null) { DigestWorker.start(getApplication()); refresh() }
    }

    fun refresh() {
        val c = connections.load() ?: return
        viewModelScope.launch {
            val client = CurodavClient(c)
            try { store.sync(client) } catch (e: Exception) {
                if (e is CancellationException) throw e
                // Before the first read the page itself says it.
                if (state.value.page.has) say(explain(e))
            } finally { client.close() }
        }
    }

    /** The article opens and is seen: it stops calling for attention, yet stays unread until marked read (Curocast's one rule). Each
     *  kind opens its own way: the reader, the picture viewer, the scroll reader, or its site (videos; Curo has no player). */
    fun open(uid: String, site: (String) -> Unit = {}) {
        val item = state.value.items.firstOrNull { it.uid == uid }
        if (item?.let { Marks.quiet(it) } != true) store.mark(uid, seen = true)
        val screen = when (item?.let { Kinds.opens(it) } ?: Opens.Reader) {
            Opens.Site -> { item?.link?.takeIf { it.isNotBlank() }?.let(site); null }
            Opens.Pictures -> Screen.Pictures(uid)
            Opens.Pages -> if (state.value.can("feeds.kinds")) Screen.Pages(uid) else Screen.Reader(uid)
            Opens.Reader -> Screen.Reader(uid)
        }
        if (screen != null) _shell.update { it.copy(screens = it.screens + screen) }
        pushMarks()
    }

    /** Opens another episode in place of the one open (Next episode), so Back leaves the reader. */
    fun swap(screen: Screen) {
        val uid = when (screen) { is Screen.Reader -> screen.uid; is Screen.Pages -> screen.uid; is Screen.Pictures -> screen.uid; else -> "" }
        if (uid.isNotEmpty() && state.value.items.firstOrNull { it.uid == uid }?.let { Marks.quiet(it) } != true) store.mark(uid, seen = true)
        _shell.update { it.copy(screens = it.screens.dropLast(1) + screen) }
        pushMarks()
    }

    /** A call that only reads, with this phone's connection (the whole text, an episode); the SDK keeps its last answer for offline. */
    suspend fun <T> ask(run: suspend (CurodavClient) -> T): T {
        val c = connections.load() ?: throw IOException("not connected")
        val client = CurodavClient(c)
        try { return run(client) } finally { client.close() }
    }

    /** The address of the nth picture of an article, or of a feed's picture ([n] < 0); the picture loader sends the token. */
    fun pictureUrl(uid: String, n: Int): String = connections.load()?.let { c -> Pictures.url(c.baseUrl, uid, n) }.orEmpty()

    /** The server's address, which the picture loader sends the token to (and nowhere else). */
    fun server(): String = connections.load()?.baseUrl?.trimEnd('/').orEmpty()
    fun authorization(): String = connections.load()?.let { "Bearer ${it.token}" }.orEmpty()

    /** Where the scroll reader was left; a missed report is no loss (the next one carries it). */
    fun place(uid: String, fraction: Double) {
        val c = connections.load() ?: return
        viewModelScope.launch {
            val client = CurodavClient(c)
            try { client.api.setFeedItemPlace(uid, org.curodav.sdk.api.FeedPlaceBody(fraction)) } catch (e: Exception) { if (e is CancellationException) throw e } finally { client.close() }
        }
    }

    /** Pins a feed to the top of the lists, or lets it go back among the others. */
    fun pin(uid: String, on: Boolean) = change(if (on) tr(R.string.pinned) else tr(R.string.unpinned), {}) { it.api.changeFeed(uid, FeedBody(pinned = on)) }

    /** Keeps a picture of an article in Art: the picture comes through Curo and is handed to the Art app, which asks how to keep it. */
    fun saveToArt(context: android.content.Context, uid: String, n: Int) {
        viewModelScope.launch {
            try {
                val bytes = ask { it.api.feedItemPicture(uid, n.toLong()) }
                val uri = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    val folder = java.io.File(context.cacheDir, "share").apply { mkdirs(); listFiles()?.forEach { it.delete() } }
                    val file = java.io.File(folder, "picture-${uid.take(8)}-$n.${Pictures.extension(bytes)}").apply { writeBytes(bytes) }
                    androidx.core.content.FileProvider.getUriForFile(context, context.packageName + ".files", file)
                }
                val send = android.content.Intent(android.content.Intent.ACTION_SEND).setType("image/*").setPackage(ART)
                    .putExtra(android.content.Intent.EXTRA_STREAM, uri).addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION or android.content.Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(send)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                say(if (e is IOException) tr(R.string.the_picture_needs_the_server) else explain(e))
            }
        }
    }

    fun mark(uid: String, read: Boolean? = null, starred: Boolean? = null) { store.mark(uid, read, starred); pushMarks() }

    // ---- podcasts (feeds.podcasts): played in ListenService, the place kept on the server ----

    /** Plays an episode from where it was left and opens the player; the one playing pauses or plays on. */
    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun listen(uid: String) {
        val e = state.value.kept.episodes.firstOrNull { it.uid == uid } ?: return
        val app = getApplication<Application>()
        if (Listening.now.value.uid == uid) { Listening.toggle(app); return }
        Listening.play(app, server(), e)
        if (e.new) store.placed(e.copy(new = false))
        if (_shell.value.screens.lastOrNull() != Screen.Player) push(Screen.Player)
    }

    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun toggle() = Listening.toggle(getApplication())
    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun seekBy(ms: Long) = Listening.seekBy(getApplication(), ms)
    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun seekTo(ms: Long) = Listening.seekTo(getApplication(), ms)
    @androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
    fun speed(speed: Float) = Listening.speed(getApplication(), speed)

    /** Heard or not, saved or not: straight to the server, whose answer the list then shows. */
    fun markEpisode(uid: String, played: Boolean? = null, starred: Boolean? = null) {
        viewModelScope.launch {
            try {
                store.placed(ask { it.api.markPodcastEpisode(uid, org.curodav.sdk.api.PodcastEpisodeBody(played = played, starred = starred)) })
                say(when { played == true -> tr(R.string.marked_heard); played == false -> tr(R.string.marked_not_heard); starred == true -> tr(R.string.saved); else -> tr(R.string.no_longer_saved) })
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                say(if (e is IOException) tr(R.string.marking_an_episode_needs_the_server) else explain(e))
            }
        }
    }

    /** A podcast opened from Following: its older episodes come too. */
    private fun showMore(source: String) {
        if (!state.value.can("feeds.podcasts") || state.value.kept.sources.none { it.uid == source && Kinds.of(it) == org.curodav.feeds.data.Kind.Podcast }) return
        viewModelScope.launch { runCatching { ask { it.api.listPodcastEpisodes(show = source, state = "all", limit = 200) } }.getOrNull()?.let { store.shown(it.items) } }
    }

    private var seenLater: kotlinx.coroutines.Job? = null

    /** A post seen in the timeline: it stops calling, and the marks go to the server a moment later, together. */
    fun seen(uid: String) {
        if (state.value.items.firstOrNull { it.uid == uid }?.let { Marks.quiet(it) } != false) return
        store.mark(uid, seen = true)
        seenLater?.cancel()
        seenLater = viewModelScope.launch { kotlinx.coroutines.delay(3000); pushMarks() }
    }

    private fun pushMarks() {
        val c = connections.load() ?: return
        viewModelScope.launch {
            val client = CurodavClient(c)
            try { store.sync(client) } catch (_: Exception) {} finally { client.close() }
        }
    }

    fun markAllRead() {
        val c = connections.load() ?: return
        val s = _shell.value
        viewModelScope.launch {
            val client = CurodavClient(c)
            try {
                store.sync(client)
                // A podcast's episodes only stop being new, as on the web: an episode is read by hearing it, never by Mark all read.
                val podcasts = state.value.kept.sources.filter { Kinds.of(it) == org.curodav.feeds.data.Kind.Podcast }.map { it.uid }.toSet()
                val sources = if (s.collection.isEmpty()) listOf(s.source) else state.value.kept.collections.firstOrNull { it.uid == s.collection }?.let { Kinds.members(it) }.orEmpty().toList()
                sources.filter { it !in podcasts }.forEach { store.markAllRead(client, it) }
                state.value.kept.episodes.filter { it.new && (it.show in sources || s.source.isEmpty() && s.collection.isEmpty()) }
                    .forEach { store.placed(client.api.markPodcastEpisode(it.uid, org.curodav.sdk.api.PodcastEpisodeBody(new = false))) }
                say(tr(R.string.marked_read))
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                say(if (e is IOException) tr(R.string.marking_everything_read_needs_the_server) else explain(e))
            } finally { client.close() }
        }
    }

    /** A page shared from the browser. */
    fun share(text: String) {
        val url = Regex("https?://\\S+").find(text)?.value ?: return say(tr(R.string.that_is_not_a_web_address))
        store.share(url)
        say(tr(R.string.saving_the_link))
        refresh()
    }

    /** Follows a feed, or the feed a page points to. */
    fun addSource(address: String, keyword: String, importance: String, done: () -> Unit) =
        change(tr(R.string.following), done) { it.api.addFeed(NewFeedBody(url = address.trim(), keyword = keyword.trim(), importance = importance)) }

    /** [shape] is the kind picked in its sheet ("" = guessed) and [every] how often it may be fetched; both only go to a server that knows them. */
    fun changeSource(uid: String, title: String, keyword: String, importance: String, shape: String?, every: Long?, done: () -> Unit) {
        val kinds = state.value.can("feeds.kinds")
        change(tr(R.string.saved), done) { it.api.changeFeed(uid, FeedBody(title = title.trim(), keyword = keyword.trim(), importance = importance,
            shape_pick = shape.takeIf { kinds }, every_pick = every.takeIf { kinds })) }
    }

    fun deleteSource(uid: String, done: () -> Unit) = change(tr(R.string.no_longer_followed), done) {
        it.api.deleteFeed(uid)
        if (_shell.value.source == uid) _shell.update { s -> s.copy(source = "") }
    }

    /** A new link; without the server only its address waits on the phone, like a shared page. */
    fun addLink(address: String, title: String, keywords: List<String>, note: String, done: () -> Unit) =
        change(tr(R.string.saved), done, offline = { store.share(address.trim()); done(); say(tr(R.string.saved_on_this_phone_sent_when_the_server)) }) {
            it.api.createLink(Links.body(address.trim(), title.trim(), keywords, note.trim(), new = true))
        }

    fun changeLink(uid: String, address: String, title: String, keywords: List<String>, note: String, done: () -> Unit) =
        change(tr(R.string.saved), done) { it.api.changeLink(uid, Links.body(address.trim(), title.trim(), keywords, note.trim())) }

    fun deleteLink(uid: String, done: () -> Unit) = change(tr(R.string.deleted), done) { it.api.deleteLink(uid) }

    /** One change to sources or links: it needs the server, and the lists are read again after it. */
    private fun change(said: String, done: () -> Unit, offline: (() -> Unit)? = null, run: suspend (CurodavClient) -> Unit) {
        val c = connections.load() ?: return
        if (_shell.value.working) return
        _shell.update { it.copy(working = true, refused = null) }
        viewModelScope.launch {
            val client = CurodavClient(c)
            try {
                run(client)
                done()
                say(said)
                store.sync(client)
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                if (e is IOException && offline != null) offline()
                else _shell.update { it.copy(refused = if (e is IOException) tr(R.string.changing_feeds_and_links_needs_the_server) else explain(e)) }
            } finally { client.close(); _shell.update { it.copy(working = false) } }
        }
    }

    fun disconnect() { DigestWorker.stop(getApplication()); connections.clear(); store.clear(); _shell.value = Shell() }
    fun tab(tab: Tab) = _shell.update { it.copy(tab = tab, screens = emptyList()) }
    fun show(show: Show) = _shell.update { it.copy(show = show) }
    fun search(query: String) = _shell.update { it.copy(query = query) }
    /** Opens the articles of one feed, or of one collection. */
    fun filter(source: String = "", collection: String = "") {
        _shell.update { it.copy(tab = Tab.Articles, screens = emptyList(), source = source, collection = collection, show = Show.All) }
        if (source.isNotEmpty()) showMore(source)
    }
    fun push(screen: Screen) = _shell.update { it.copy(screens = it.screens + screen) }
    fun back() = _shell.update { if (it.screens.isNotEmpty()) it.copy(screens = it.screens.dropLast(1)) else if (it.source.isNotEmpty() || it.collection.isNotEmpty()) it.copy(source = "", collection = "", tab = Tab.Feeds) else it.copy(tab = Tab.Articles) }
    fun say(message: String) = _shell.update { it.copy(message = message) }
    fun clearMessage() = _shell.update { it.copy(message = null) }
    fun clearRefused() = _shell.update { it.copy(refused = null) }
}

/** A failure in words for a person. */
internal fun explain(e: Exception): String = when {
    e is ApiException && e.status == 401 -> tr(R.string.the_server_did_not_accept_the_token)
    e is ApiException && e.status == 403 -> tr(R.string.this_token_is_not_for_feeds_make_a_new_code)
    e is ApiException && e.status in setOf(409, 422) -> serverSays(e.message.orEmpty()) ?: tr(R.string.the_server_refused_that)
    e is ApiException && e.status == 404 -> tr(R.string.the_server_is_older_than_the_app)
    e is IOException -> org.curodav.design.CALM_AWAY
    else -> org.curodav.design.calmWords(e)
}

/** The sentence in a refusal's `{"detail": {"message": …}}`. */
internal fun serverSays(body: String): String? = Regex("\"message\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").find(body)?.groupValues?.get(1)?.replace("\\\"", "\"")
