package org.curodav.feeds.data

import org.curodav.sdk.api.FeedCollection
import org.curodav.sdk.api.FeedItem
import org.curodav.sdk.api.FeedSource

/**
 * Each kind of feed its own way, as on the web (plugins/curocast/kinds.py, István 2026-12-31): articles read in the quiet reader,
 * pictures open in the picture viewer, episodes that carry their pages in the scroll reader (text ones in the reader with Next
 * episode), videos open their site, posts show whole in the list. A podcast's episodes are listened to in the app's player when the
 * server lends them (feeds.podcasts, István 2027-01-02); an older server leaves podcasts to the web.
 */
enum class Kind { Articles, Pictures, Episodes, Videos, Posts, Podcast }

/** What opening an article does. */
enum class Opens { Reader, Pictures, Pages, Site }

object Kinds {
    /** The server's word; an older server sends none, and then everything is an article. */
    fun of(shape: String): Kind = when (shape) {
        "pictures" -> Kind.Pictures
        "episodes" -> Kind.Episodes
        "videos" -> Kind.Videos
        "posts" -> Kind.Posts
        "podcast" -> Kind.Podcast
        else -> Kind.Articles
    }

    fun of(item: FeedItem): Kind = of(item.shape)
    fun of(source: FeedSource): Kind = of(source.shape)

    /** The web's word for a kind picked in a feed's Details ("" = guessed). */
    fun word(kind: Kind): String = kind.name.lowercase()

    /** The kinds a feed can be shown as (Shown as in its sheet); a podcast is never one of them. */
    val shown = listOf(Kind.Articles, Kind.Pictures, Kind.Episodes, Kind.Videos, Kind.Posts)

    /** How often a feed may be fetched, in minutes, as its Details offers it (0 = by itself). */
    val paces = listOf(0L, 15L, 60L, 180L, 720L, 1440L)

    /** What a tap on the article opens. An episode without pictures is read as text; a picture feed with none as well. */
    fun opens(item: FeedItem): Opens = when (of(item)) {
        Kind.Videos -> Opens.Site
        Kind.Pictures -> if (item.pictures > 0) Opens.Pictures else Opens.Reader
        Kind.Episodes -> if (item.pictures > 0) Opens.Pages else Opens.Reader
        else -> Opens.Reader
    }

    /** The feeds this phone shows: podcasts too when the server lends their episodes ([podcasts]), else they stay on the web. */
    fun followed(sources: List<FeedSource>, podcasts: Boolean = false): List<FeedSource> = sources.filter { podcasts || of(it) != Kind.Podcast }

    /** Pinned feeds first, then the others, each by name. */
    fun ordered(sources: List<FeedSource>, podcasts: Boolean = false): List<FeedSource> =
        followed(sources, podcasts).sortedWith(compareBy<FeedSource> { !it.pinned }.thenBy { it.title.lowercase() })

    /** The kinds among the feeds, in the web's order; a filter is offered only when there are two or more. */
    fun present(sources: List<FeedSource>, podcasts: Boolean = false): List<Kind> = followed(sources, podcasts).map { of(it) }.distinct().sortedBy { it.ordinal }

    /** Every feed a collection gathers: picked by hand and brought by a keyword. */
    fun members(collection: FeedCollection): Set<String> = (collection.sources + collection.by_keyword).toSet()

    /** The collections worth listing: those that gather at least one feed this phone shows. */
    fun collections(collections: List<FeedCollection>, sources: List<FeedSource>, podcasts: Boolean = false): List<FeedCollection> {
        val shown = followed(sources, podcasts).map { it.uid }.toSet()
        return collections.filter { c -> members(c).any { it in shown } }
    }

    /** The episodes before and after one in its feed, by the day they came out (oldest first), from the articles on the phone. */
    fun neighbours(items: List<FeedItem>, item: FeedItem): Pair<FeedItem?, FeedItem?> {
        val line = items.filter { it.source == item.source }.sortedWith(compareBy<FeedItem> { it.published }.thenBy { it.uid })
        val at = line.indexOfFirst { it.uid == item.uid }
        if (at < 0) return null to null
        return line.getOrNull(at - 1) to line.getOrNull(at + 1)
    }

    /** Where a scroll reader stands, as the share of the episode scrolled (0 to 1): the page at the top and how far into it. */
    fun place(page: Int, into: Float, pages: Int): Double =
        if (pages <= 0) 0.0 else ((page + into.coerceIn(0f, 1f)) / pages).toDouble().coerceIn(0.0, 1.0)

    /** The page to open an episode at from its kept place, and how far into that page. */
    fun startAt(place: Double, pages: Int): Pair<Int, Float> {
        if (pages <= 0 || place <= 0.0) return 0 to 0f
        val at = place.coerceIn(0.0, 1.0) * pages
        val page = at.toInt().coerceAtMost(pages - 1)
        return page to (at - page).toFloat().coerceIn(0f, 1f)
    }

    /** Zoom steps of the scroll reader and the picture viewer, as the Library reader's (50% to 300%). */
    val zooms = listOf(0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f, 2.5f, 3f)

    /** The next zoom step up (+1) or down (-1) from where a pinch left it. */
    fun zoomStep(now: Float, by: Int): Float {
        val at = zooms.indexOfFirst { it >= now - 0.01f }.let { if (it < 0) zooms.size - 1 else it }
        val exact = kotlin.math.abs(zooms[at] - now) < 0.01f
        val next = when {
            by > 0 -> if (exact) at + 1 else at
            else -> at - 1
        }
        return zooms[next.coerceIn(0, zooms.size - 1)]
    }
}
