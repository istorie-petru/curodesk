/** Following: the collections, then every feed followed, pinned ones first, with a kind filter when the feeds are of several kinds. */
package org.curodav.feeds

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.RssFeed
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.curodav.design.CurodavChip
import org.curodav.design.CurodavEmpty
import org.curodav.design.CurodavPage
import org.curodav.design.CurodavRow
import org.curodav.design.CurodavSectionHeader
import org.curodav.design.CurodavSpacing
import org.curodav.design.tr
import org.curodav.feeds.data.FeedsState
import org.curodav.feeds.data.Kind
import org.curodav.feeds.data.Kinds
import org.curodav.feeds.data.Marks
import org.curodav.sdk.api.FeedSource

/** A kind's name, as the web's Shown as says it. */
fun kindName(kind: Kind): String = when (kind) {
    Kind.Articles -> tr(R.string.articles)
    Kind.Pictures -> tr(R.string.kind_pictures)
    Kind.Episodes -> tr(R.string.kind_episodes)
    Kind.Videos -> tr(R.string.kind_videos)
    Kind.Posts -> tr(R.string.kind_posts)
    Kind.Podcast -> tr(R.string.kind_podcast)
}

/** A kind as a filter chip says it: the podcasts, in the plural like the others. */
fun kindsName(kind: Kind): String = if (kind == Kind.Podcast) tr(R.string.podcasts) else kindName(kind)

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun FollowingTab(state: FeedsState, working: Boolean, model: FeedsViewModel) {
    val podcasts = state.can("feeds.podcasts")
    // What still calls: unread articles, and for a podcast its new episodes.
    val unread = Marks.unread(state.items) + state.kept.episodes.filter { it.new }.groupingBy { it.show }.eachCount()
    // null: no sheet; a source with an empty uid: a new feed.
    var editing by remember { mutableStateOf<FeedSource?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf<String?>(null) }
    val kinds = Kinds.present(state.kept.sources, podcasts)
    val feeds = remember(state.kept.sources, query, kind, podcasts) {
        Kinds.ordered(state.kept.sources, podcasts).filter { s -> (kind == null || Kinds.of(s).name == kind) && (query.isBlank() || s.title.contains(query, ignoreCase = true) || s.keyword.contains(query, ignoreCase = true)) }
    }
    val collections = if (query.isBlank() && kind == null) Kinds.collections(state.kept.collections, state.kept.sources, podcasts) else emptyList()
    Scaffold(topBar = { org.curodav.design.CurodavHeader(query, { query = it }, tr(R.string.search_feeds), actions = {
        IconButton({ editing = FeedSource("") }) { Icon(Icons.Filled.Add, tr(R.string.follow_a_feed)) }
    }, chips = if (kinds.size < 2) null else ({
        CurodavChip(tr(R.string.all), kind == null) { kind = null }
        kinds.forEach { k -> CurodavChip(kindsName(k), kind == k.name) { kind = if (kind == k.name) null else k.name } }
    })) }, contentWindowInsets = WindowInsets(0)) { pad ->
        CurodavPage(state.page, model::refresh, tr(R.string.your_feeds), Modifier.padding(pad).fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize()) {
            if (collections.isNotEmpty()) {
                item(key = "collections") { CurodavSectionHeader(tr(R.string.collections)) }
                items(collections, key = { "c" + it.uid }) { c ->
                    val shown = Kinds.members(c)
                    val calling = shown.sumOf { unread[it] ?: 0 }
                    CurodavRow(Icons.Outlined.CollectionsBookmark, c.name, summary = tr(R.string.feeds_n, shown.count { uid -> state.kept.sources.any { it.uid == uid && (podcasts || Kinds.of(it) != Kind.Podcast) } }),
                        trailing = if (calling > 0) "$calling" else "") { model.filter(collection = c.uid) }
                }
                item(key = "following") { CurodavSectionHeader(tr(R.string.following_tab)) }
            }
            if (feeds.isEmpty()) item { if (query.isNotBlank() || kind != null) CurodavEmpty(tr(R.string.nothing_matches), Modifier.fillMaxWidth())
                else CurodavEmpty(Icons.Filled.RssFeed, tr(R.string.sites_you_follow_show_here), action = tr(R.string.follow_a_site)) { editing = FeedSource("") } }
            items(feeds, key = { it.uid }) { s ->
                val calling = unread[s.uid] ?: 0
                Row(Modifier.fillMaxWidth().combinedClickable(onClick = { model.filter(source = s.uid) }, onLongClick = { editing = s })
                    .padding(start = CurodavSpacing.Lg, top = CurodavSpacing.Sm, bottom = CurodavSpacing.Sm), verticalAlignment = Alignment.CenterVertically) {
                    FeedAvatar(s, model)
                    Column(Modifier.weight(1f).padding(start = CurodavSpacing.Md)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (s.pinned) Icon(Icons.Filled.PushPin, tr(R.string.pinned), Modifier.size(14.dp).padding(end = 2.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(s.title, fontWeight = if (calling > 0) FontWeight.SemiBold else FontWeight.Normal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        val note = when { s.failures > 2 -> tr(R.string.not_answering, s.last_error); else -> listOf(kindName(Kinds.of(s)), s.keyword).filter { it.isNotBlank() }.joinToString(" · ") }
                        Text(note, style = MaterialTheme.typography.bodySmall, color = if (s.failures > 2) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (calling > 0) Text("$calling", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    IconButton({ editing = s }) { Icon(Icons.Filled.MoreVert, tr(R.string.edit, s.title)) }
                }
            }
        }
        }
    }
    editing?.let { s -> SourceSheet(s.takeIf { it.uid.isNotEmpty() }, keywordsOf(state), working, state.can("feeds.kinds") && Kinds.of(s) != Kind.Podcast, state.can("feeds.pins"), model) { editing = null } }
}
