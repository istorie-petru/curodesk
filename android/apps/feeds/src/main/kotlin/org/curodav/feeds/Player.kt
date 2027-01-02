/** A podcast's episodes on the phone: their rows among the articles, the bar of the one playing, and the player. */
package org.curodav.feeds

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Forward30
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import org.curodav.design.CurodavSpacing
import org.curodav.design.CurodavTopBar
import org.curodav.design.tr
import org.curodav.feeds.data.Episodes
import org.curodav.feeds.data.Format
import org.curodav.sdk.api.PodcastEpisode

/** The podcast's picture, or the microphone when it has none (or before pairing). */
@Composable
fun ShowPicture(show: String, has: Boolean, model: FeedsViewModel, size: Dp, modifier: Modifier = Modifier) {
    Box(modifier.size(size).clip(RoundedCornerShape(if (size > 80.dp) 20.dp else 10.dp)).background(MaterialTheme.colorScheme.tertiaryContainer), contentAlignment = Alignment.Center) {
        Icon(Icons.Filled.Mic, null, Modifier.size(size / 2), tint = MaterialTheme.colorScheme.onTertiaryContainer)
        if (has) ServerPicture(model.pictureUrl(show, -1), null, Modifier.fillMaxSize())
    }
}

/** An episode among the articles: the podcast's picture, its title, how long or how much is left, and Play. A tap plays it too. */
@Composable
fun EpisodeRow(e: PodcastEpisode, playing: Boolean, picture: Boolean, model: FeedsViewModel) {
    val colors = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().clickable { model.listen(e.uid) }.padding(start = CurodavSpacing.Lg, top = CurodavSpacing.Sm, bottom = CurodavSpacing.Sm), verticalAlignment = Alignment.CenterVertically) {
        ShowPicture(e.show, picture, model, 56.dp)
        Column(Modifier.weight(1f).padding(start = CurodavSpacing.Md), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(e.title, fontWeight = if (e.new) FontWeight.SemiBold else FontWeight.Normal, color = if (e.read) colors.onSurfaceVariant else colors.onSurface, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(listOf(e.show_title, Format.ago(e.published), Episodes.line(e)).filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.labelSmall, color = colors.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (e.position > 0 && e.duration > 0 && !e.played)
                LinearProgressIndicator({ (e.position.toFloat() / e.duration).coerceIn(0f, 1f) }, Modifier.fillMaxWidth(0.6f).padding(top = 2.dp).height(3.dp).clip(RoundedCornerShape(2.dp)))
        }
        IconButton({ model.listen(e.uid) }) {
            Icon(if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (playing) tr(R.string.pause) else tr(R.string.play), tint = colors.primary)
        }
    }
}

/** The bar of the episode playing, over the tabs: a tap opens the player. */
@Composable
fun ListenBar(now: Now, picture: Boolean, model: FeedsViewModel) {
    if (now.uid.isEmpty()) return
    Surface(color = MaterialTheme.colorScheme.surfaceContainerHigh) {
        Column {
            if (now.duration > 0) LinearProgressIndicator({ (now.position.toFloat() / now.duration).coerceIn(0f, 1f) }, Modifier.fillMaxWidth().height(2.dp))
            Row(Modifier.fillMaxWidth().clickable { model.push(Screen.Player) }.padding(horizontal = CurodavSpacing.Lg, vertical = CurodavSpacing.Xs), verticalAlignment = Alignment.CenterVertically) {
                ShowPicture(now.showUid, picture, model, 40.dp)
                Column(Modifier.weight(1f).padding(start = CurodavSpacing.Md)) {
                    Text(now.title, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(now.show, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                IconButton({ model.toggle() }) { Icon(if (now.playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (now.playing) tr(R.string.pause) else tr(R.string.play)) }
            }
        }
    }
}

/** The player: the podcast's picture, the episode, where it is, back 15 and on 30 seconds, the speed, Save and Mark heard. */
@Composable
fun PlayerScreen(now: Now, episode: PodcastEpisode?, picture: Boolean, model: FeedsViewModel) {
    var dragging by remember { mutableStateOf<Float?>(null) }
    androidx.compose.material3.Scaffold(topBar = {
        CurodavTopBar(now.show.ifBlank { episode?.show_title.orEmpty() }, onBack = model::back) {
            if (episode != null) {
                IconButton({ model.markEpisode(episode.uid, starred = !episode.starred) }) {
                    Icon(if (episode.starred) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder, if (episode.starred) tr(R.string.no_longer_saved) else tr(R.string.save_article),
                        tint = if (episode.starred) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                }
                IconButton({ model.markEpisode(episode.uid, played = !episode.played) }) { Icon(Icons.Filled.DoneAll, if (episode.played) tr(R.string.mark_not_heard) else tr(R.string.mark_heard)) }
            }
        }
    }, contentWindowInsets = androidx.compose.foundation.layout.WindowInsets(0)) { pad ->
        Column(Modifier.padding(pad).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = CurodavSpacing.Xl, vertical = CurodavSpacing.Lg),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(CurodavSpacing.Md)) {
            if (now.uid.isEmpty()) {
                Text(tr(R.string.nothing_is_playing), color = MaterialTheme.colorScheme.onSurfaceVariant)
                return@Column
            }
            ShowPicture(now.showUid, picture, model, 240.dp, Modifier.aspectRatio(1f))
            Text(now.title, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
            val total = now.duration.takeIf { it > 0 } ?: (episode?.duration ?: 0) * 1000
            val at = dragging?.toLong() ?: now.position
            Column(Modifier.fillMaxWidth()) {
                Slider(value = at.toFloat().coerceIn(0f, total.toFloat().coerceAtLeast(1f)), onValueChange = { dragging = it },
                    onValueChangeFinished = { dragging?.let { model.seekTo(it.toLong()) }; dragging = null }, valueRange = 0f..total.toFloat().coerceAtLeast(1f), enabled = total > 0)
                Row(Modifier.fillMaxWidth()) {
                    Text(Episodes.clock(at), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.weight(1f))
                    Text(if (total > 0) "-" + Episodes.clock(total - at) else "", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(CurodavSpacing.Lg)) {
                IconButton({ model.seekBy(-15_000) }, Modifier.size(56.dp)) { Icon(Icons.Filled.Replay, tr(R.string.back_15_seconds), Modifier.size(32.dp)) }
                FilledIconButton({ model.toggle() }, Modifier.size(72.dp), colors = IconButtonDefaults.filledIconButtonColors()) {
                    Icon(if (now.playing) Icons.Filled.Pause else Icons.Filled.PlayArrow, if (now.playing) tr(R.string.pause) else tr(R.string.play), Modifier.size(40.dp))
                }
                IconButton({ model.seekBy(30_000) }, Modifier.size(56.dp)) { Icon(Icons.Filled.Forward30, tr(R.string.on_30_seconds), Modifier.size(32.dp)) }
            }
            TextButton({ model.speed(Episodes.nextSpeed(now.speed)) }) { Text(tr(R.string.speed, speedName(now.speed))) }
            if (episode != null && episode.summary.isNotBlank()) {
                HorizontalDivider()
                Text(episode.summary, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}

/** `1×`, `1.25×`. */
fun speedName(speed: Float): String = (if (speed % 1f == 0f) speed.toInt().toString() else speed.toString().trimEnd('0')) + "×"
