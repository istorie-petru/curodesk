package org.curodav.feeds

import org.curodav.feeds.data.Episodes
import org.curodav.feeds.data.Kind
import org.curodav.feeds.data.Kinds
import org.curodav.sdk.api.FeedSource
import org.curodav.sdk.api.PodcastEpisode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class EpisodesTest {
    init { org.curodav.design.TestWords.speak(R.string::class.java) }
    private val rome = EPISODES[0]
    private val dacia = EPISODES[1]
    private val troy = EPISODES[2]

    @Test fun anEpisodeStartsWhereItWasLeftOrFromTheStartOnceHeard() {
        assertEquals(1200L, Episodes.startAt(rome))
        assertEquals(0L, Episodes.startAt(dacia))
        assertEquals(0L, Episodes.startAt(troy.copy(position = 300)))
        assertEquals("nearly at the end starts again", 0L, Episodes.startAt(rome.copy(position = 3720)))
    }

    @Test fun theListPicksUnheardSavedOrAllOfOnePodcastOrACollection() {
        assertEquals(listOf("e3", "e2"), Episodes.visible(EPISODES, "Unread", "", null, "").map { it.uid })
        assertEquals(listOf("e3", "e2", "e1"), Episodes.visible(EPISODES, "All", "pod", null, "").map { it.uid })
        assertEquals(emptyList<String>(), Episodes.visible(EPISODES, "All", "other", null, "").map { it.uid })
        assertEquals(listOf("e1"), Episodes.visible(EPISODES, "All", "", setOf("pod"), "troy").map { it.uid })
        assertEquals(emptyList<String>(), Episodes.visible(EPISODES, "All", "", emptySet(), "").map { it.uid })
        assertEquals(emptyList<String>(), Episodes.visible(EPISODES, "Saved", "", null, "").map { it.uid })
        assertTrue("one without audio is not offered", Episodes.visible(listOf(dacia.copy(has_audio = false)), "All", "", null, "").isEmpty())
    }

    @Test fun theServersAnswerTakesTheEpisodesPlaceAndListsMergeNewestFirst() {
        val heard = rome.copy(played = true, read = true, position = 0)
        assertEquals(listOf(heard, dacia, troy), Episodes.placed(EPISODES, heard))
        val older = PodcastEpisode("e0", "pod", "History Hour", "Ep 0", published = "2026-11-01T10:00:00", has_audio = true)
        assertEquals(listOf("e3", "e2", "e1", "e0"), Episodes.merge(listOf(troy, older), EPISODES).map { it.uid })
    }

    @Test fun lengthsAndTimesReadAsAPersonSaysThem() {
        assertEquals("1 h 2 min", Episodes.length(3725))
        assertEquals("45 min", Episodes.length(2700))
        assertEquals("1 min", Episodes.length(20))
        assertEquals("", Episodes.length(0))
        assertEquals("42 min left", Episodes.line(rome))
        assertEquals("Heard", Episodes.line(troy))
        assertEquals("45 min", Episodes.line(dacia))
        assertEquals("20:00", Episodes.clock(1_200_000))
        assertEquals("1:02:05", Episodes.clock(3_725_000))
        assertEquals(1.25f, Episodes.nextSpeed(1f))
        assertEquals(1f, Episodes.nextSpeed(2f))
        assertEquals("1.5×", speedName(1.5f))
        assertEquals("1×", speedName(1f))
    }

    @Test fun theAudioComesThroughTheOwnServer() {
        assertEquals("https://curo.example/api/v1/feeds/episodes/a%20b/audio", Episodes.audioUrl("https://curo.example/", "a b"))
    }

    @Test fun podcastsAreFollowedOnlyWhenTheServerLendsTheirEpisodes() {
        val sources = listOf(FeedSource("b", title = "Blog"), FeedSource("p", title = "Pod", shape = "podcast"))
        assertEquals(listOf("b"), Kinds.ordered(sources).map { it.uid })
        assertEquals(listOf("b", "p"), Kinds.ordered(sources, podcasts = true).map { it.uid })
        assertEquals(listOf(Kind.Articles, Kind.Podcast), Kinds.present(sources, podcasts = true))
    }
}
