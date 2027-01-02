package org.curodav.feeds.data

import org.curodav.design.tr
import org.curodav.feeds.R
import org.curodav.sdk.api.PodcastEpisode

/**
 * A podcast's episodes on the phone (feature feeds.podcasts, István 2027-01-02): listed beside the articles, played through Curo
 * (the host never sees the phone), the place kept on the server so the web goes on from it. Heard past three quarters, as on the web.
 */
object Episodes {
    /** How often the player tells the server where it is while playing, besides on pause and at the end. */
    const val REPORT_MS = 15_000L

    /** The speeds the player steps through. */
    val speeds = listOf(1f, 1.25f, 1.5f, 2f)

    fun nextSpeed(now: Float): Float = speeds.getOrNull(speeds.indexOfFirst { kotlin.math.abs(it - now) < 0.01f } + 1) ?: speeds.first()

    /** The episode's audio, through the own server, which the player sends the token to. */
    fun audioUrl(server: String, uid: String): String =
        server.trimEnd('/') + "/api/v1/feeds/episodes/" + java.net.URLEncoder.encode(uid, "UTF-8").replace("+", "%20") + "/audio"

    /** Seconds to start from: where it was left, or the start once heard (or nearly at the end). */
    fun startAt(e: PodcastEpisode): Long = if (e.played || (e.duration > 0 && e.position >= e.duration - 10)) 0 else e.position

    /** The episodes of the current view, as Format.visible picks articles: unread (not heard), saved or all, one podcast or a collection. */
    fun visible(episodes: List<PodcastEpisode>, show: String, source: String, members: Set<String>?, query: String): List<PodcastEpisode> {
        val words = query.lowercase().split(" ").filter { it.isNotBlank() }
        return episodes.filter { e ->
            e.has_audio && (show == "All" || (show == "Unread" && !e.read) || (show == "Saved" && e.starred)) &&
                (source.isEmpty() || e.show == source) && (members == null || e.show in members) &&
                words.all { w -> e.title.lowercase().contains(w) || e.summary.lowercase().contains(w) || e.show_title.lowercase().contains(w) }
        }.sortedByDescending { it.published }
    }

    /** What was read now joins what the phone had; one list, newest first. */
    fun merge(vararg lists: List<PodcastEpisode>): List<PodcastEpisode> =
        lists.toList().flatten().distinctBy { it.uid }.sortedWith(compareByDescending<PodcastEpisode> { it.published }.thenByDescending { it.uid })

    /** The server's answer to a report or a mark takes the episode's place in the list. */
    fun placed(episodes: List<PodcastEpisode>, e: PodcastEpisode): List<PodcastEpisode> =
        if (episodes.any { it.uid == e.uid }) episodes.map { if (it.uid == e.uid) e else it } else merge(episodes, listOf(e))

    /** `1 h 2 min`, `45 min`, or nothing for an unknown length. */
    fun length(seconds: Long): String = when {
        seconds <= 0 -> ""
        seconds >= 3600 -> tr(R.string.h_min, seconds / 3600, (seconds % 3600) / 60)
        else -> tr(R.string.min, maxOf(1, seconds / 60))
    }

    /** The row's line under the title: heard, how much is left, or how long it is. */
    fun line(e: PodcastEpisode): String = when {
        e.played -> tr(R.string.heard)
        e.position > 0 && e.duration > e.position -> tr(R.string.left, length(e.duration - e.position))
        else -> length(e.duration)
    }

    /** `12:05` or `1:02:05`, for the player's times. */
    fun clock(ms: Long): String {
        val s = (ms.coerceAtLeast(0) / 1000)
        return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60) else "%d:%02d".format(s / 60, s % 60)
    }
}
