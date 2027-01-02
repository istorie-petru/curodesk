package org.curodav.feeds.data

import android.content.Context
import java.io.File
import java.io.IOException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.curodav.sdk.ApiException
import org.curodav.sdk.ConnectionStore
import org.curodav.sdk.CurodavClient
import org.curodav.sdk.api.FeedItemBody
import org.curodav.sdk.api.FeedReadBody
import org.curodav.sdk.api.LinkBody
import org.curodav.sdk.api.api
import org.curodav.sdk.api.FeedItem
import org.curodav.sdk.api.FeedSource
import org.curodav.sdk.api.FeedLink
import org.curodav.sdk.api.FeedCollection
import org.curodav.sdk.api.PodcastEpisode

/** A read, seen or star change made here that the server has not heard yet. */
@Serializable
data class Mark(val uid: String, val read: Boolean? = null, val starred: Boolean? = null, val seen: Boolean? = null)

/** What was last read, and the changes waiting. The server stays the truth; this is a copy for reading offline. */
@Serializable
data class Kept(val sources: List<FeedSource> = emptyList(), val items: List<FeedItem> = emptyList(), val links: List<FeedLink> = emptyList(),
                val marks: List<Mark> = emptyList(), val read: Long = 0, val sharedLinks: List<String> = emptyList(),
                /** The collections, as the web lists them (feature feeds.collections); changed on the web only. */
                val collections: List<FeedCollection> = emptyList(),
                /** What the server can do (`/api/v1/server` features), read at each sync; every new control asks [can]. */
                val features: List<String> = emptyList(),
                /** The plugins that are on (Settings, Plugins on the web), such as pineart for Save to Art. */
                val plugins: List<String> = emptyList(),
                /** The podcasts' episodes (feature feeds.podcasts): the newest and those started, with where each was left. */
                val episodes: List<PodcastEpisode> = emptyList()) {
    fun can(feature: String) = feature in features

    companion object {
        /** The older version's types left out a medium importance and a keep limit of 200; those are put back before reading. */
        private val older = listOf(org.curodav.sdk.KeptDefaults.Rule("sources/*", "importance" to "medium", "keep_limit" to 200),
            org.curodav.sdk.KeptDefaults.Rule("items/*", "importance" to "medium"))

        fun read(json: Json, text: String): Kept = json.decodeFromJsonElement(serializer(), org.curodav.sdk.KeptDefaults.fill(json.parseToJsonElement(text), older))
    }
}

data class FeedsState(val kept: Kept = Kept(), val syncing: Boolean = false, val offline: Boolean = false, val needsPairing: Boolean = false,
                      /** What the server refused at the last read. */
                      val problem: String? = null) {
    val page get() = org.curodav.design.CurodavPageData(kept.read > 0, syncing, offline, problem)
    fun can(feature: String) = kept.can(feature)
    /** The articles with the waiting changes shown over them. */
    val items: List<FeedItem> by lazy { Marks.apply(kept.items, kept.marks) }
    val waiting get() = kept.marks.size + kept.sharedLinks.size
}

object Marks {
    /** A change to an article that already waits joins it. Marked unread by hand, it calls for attention again (seen goes too). */
    fun add(marks: List<Mark>, mark: Mark): List<Mark> {
        val m = if (mark.read == false) mark.copy(seen = false) else mark
        val old = marks.firstOrNull { it.uid == m.uid } ?: return marks + m
        return marks.map { if (it.uid == m.uid) old.copy(read = m.read ?: old.read, starred = m.starred ?: old.starred, seen = m.seen ?: old.seen) else it }
    }

    fun apply(items: List<FeedItem>, marks: List<Mark>): List<FeedItem> {
        if (marks.isEmpty()) return items
        val by = marks.associateBy { it.uid }
        return items.map { i -> by[i.uid]?.let { m -> i.copy(read = m.read ?: i.read, starred = m.starred ?: i.starred, seen = m.seen ?: i.seen) } ?: i }
    }

    /** Curocast's one rule (István 2026-12-26): opening is not reading. Seen (opened) is quiet like read, yet stays unread. */
    fun quiet(item: FeedItem): Boolean = item.read || item.seen

    /** What each source shows as unread once the waiting changes are counted: what was not opened or read. */
    fun unread(items: List<FeedItem>): Map<String, Int> = items.filter { !quiet(it) }.groupingBy { it.source }.eachCount()
}

class FeedsStore private constructor(context: Context) {
    private val app = context.applicationContext
    private val file = File(app.filesDir, "feeds.json")
    private val json = Json { ignoreUnknownKeys = true }
    private val writing = Mutex()
    private val syncing = Mutex()
    private val _state = MutableStateFlow(FeedsState(kept = runCatching { Kept.read(json, file.readText()) }.getOrDefault(Kept())))
    val state = _state.asStateFlow()

    private fun keep(change: (Kept) -> Kept) {
        _state.update { it.copy(kept = change(it.kept)) }
        val data = _state.value.kept
        file.parentFile?.mkdirs()
        val part = File(file.path + ".part")
        part.writeText(json.encodeToString(Kept.serializer(), data))
        part.renameTo(file)
        // Every change, read here or on the server, is drawn again on the home screen.
        org.curodav.feeds.FeedsWidget.refresh(app)
    }

    fun clear() { file.delete(); _state.value = FeedsState() }

    fun mark(uid: String, read: Boolean? = null, starred: Boolean? = null, seen: Boolean? = null) = keep { it.copy(marks = Marks.add(it.marks, Mark(uid, read, starred, seen))) }

    /** Everything on the server read at the time of the call; the waiting changes go first. */
    suspend fun sync(client: CurodavClient) {
        if (!syncing.tryLock()) return
        _state.update { it.copy(syncing = true) }
        try {
            send(client)
            val server = client.api.server()
            val features = server.features
            val sources = client.api.listFeeds().items
            val items = newest(client)
            // NSFW links belong to Pineart's NSFW mode only; the server leaves them out too, this covers an older server.
            val links = client.api.listLinks().items.filterNot { l -> l.keywords.any { it.equals("NSFW", ignoreCase = true) } }
            // A change made while reading stays waiting and shows over what was read.
            val collections = if ("feeds.collections" in features) client.api.listFeedCollections().items else emptyList()
            val episodes = if ("feeds.podcasts" in features) Episodes.merge(client.api.listPodcastEpisodes(state = "progress").items,
                client.api.listPodcastEpisodes(state = "all", limit = 200).items) else emptyList()
            writing.withLock { keep { it.copy(sources = sources, items = items, links = links, collections = collections, features = features, plugins = server.plugins,
                episodes = episodes, read = System.currentTimeMillis()) } }
            _state.update { it.copy(syncing = false, offline = false, needsPairing = false, problem = null) }
        } catch (e: Exception) {
            _state.update { it.copy(syncing = false, offline = e is IOException, needsPairing = e is ApiException && e.status == 403,
                problem = if (e is IOException || e is kotlinx.coroutines.CancellationException) null else org.curodav.feeds.explain(e)) }
            if (e !is IOException && !(e is ApiException && e.status == 403)) throw e
        } finally { syncing.unlock() }
    }

    /** The newest articles, [pages] of 100, each page continuing after the last. */
    private suspend fun newest(client: CurodavClient, pages: Int = 5): List<FeedItem> {
        val all = mutableListOf<FeedItem>()
        var before: String? = null
        repeat(pages) {
            val page = client.api.listFeedItems(before = before, limit = 100)
            all += page.items
            before = page.next.ifEmpty { return all }
        }
        return all
    }

    /** One change at a time; an article the server no longer has is forgotten. */
    private suspend fun send(client: CurodavClient) {
        for (m in _state.value.kept.marks) {
            try { client.api.markFeedItem(m.uid, FeedItemBody(read = m.read, seen = m.seen, starred = m.starred)) } catch (e: ApiException) { if (e.status != 404) throw e }
            keep { it.copy(marks = it.marks.filterNot { x -> x == m }) }
        }
        for (url in _state.value.kept.sharedLinks) {
            try { client.api.createLink(LinkBody(url = url)) } catch (e: ApiException) { if (e.status !in 400..499) throw e }
            keep { it.copy(sharedLinks = it.sharedLinks - url) }
        }
    }

    /** The server's answer about an episode (a place reported, a mark) takes its place in the list. */
    fun placed(e: PodcastEpisode) = keep { it.copy(episodes = Episodes.placed(it.episodes, e)) }

    /** The episodes of one podcast read now, older ones too, joining those the phone had. */
    fun shown(more: List<PodcastEpisode>) = keep { it.copy(episodes = Episodes.merge(it.episodes, more)) }

    /** A page shared from the browser; saved at once when the server is there, kept until it is when not. */
    fun share(url: String) = keep { it.copy(sharedLinks = (it.sharedLinks + url).distinct()) }

    suspend fun markAllRead(client: CurodavClient, source: String) {
        client.api.markFeedsRead(FeedReadBody(source = source.ifEmpty { null }))
        keep { k -> k.copy(items = k.items.map { if (source.isEmpty() || it.source == source) it.copy(read = true) else it }) }
    }

    companion object {
        @Volatile private var one: FeedsStore? = null
        fun get(context: Context): FeedsStore = one ?: synchronized(this) { one ?: FeedsStore(context.applicationContext).also { one = it } }
        fun client(context: Context): CurodavClient? = ConnectionStore(context).load()?.let { CurodavClient(it) }
    }
}
