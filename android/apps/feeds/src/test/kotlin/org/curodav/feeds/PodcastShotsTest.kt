package org.curodav.feeds

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import com.github.takahirom.roborazzi.captureRoboImage
import java.io.File
import kotlinx.serialization.json.Json
import org.curodav.design.CurodavApp
import org.curodav.design.CurodavTheme
import org.curodav.design.Smoke
import org.curodav.feeds.data.FeedsStore
import org.curodav.feeds.data.Kept
import org.curodav.sdk.api.FeedCollection
import org.curodav.sdk.api.FeedItem
import org.curodav.sdk.api.FeedSource
import org.curodav.sdk.api.PodcastEpisode
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.rules.TestRule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

internal val SHOW = FeedSource("pod", title = "History Hour", keyword = "History", shape = "podcast")
internal val EPISODES = listOf(
    PodcastEpisode("e3", "pod", "History Hour", "Ep 3: Rome", published = "2026-12-31T11:00:00", summary = "How a city became an empire, and what it kept of the village.",
        duration = 3725, position = 1200, new = false, has_audio = true),
    PodcastEpisode("e2", "pod", "History Hour", "Ep 2: Dacia", published = "2026-12-30T10:00:00", duration = 2700, new = true, has_audio = true),
    PodcastEpisode("e1", "pod", "History Hour", "Ep 1: Troy", published = "2026-12-20T10:00:00", duration = 600, played = true, read = true, has_audio = true))

/** Kept on the phone by a server that lends podcasts (feeds.podcasts): the episodes among the articles, the podcast in Following. */
internal fun keepPodcasts() {
    val sources = listOf(FeedSource("blog", title = "Slow History", keyword = "History", importance = "high", shape = "articles"),
        FeedSource("yt", title = "History Matters", keyword = "History", shape = "videos"), SHOW)
    val items = listOf(
        FeedItem("a1", "blog", "Slow History", "History", "high", "On archives", "https://slow.example/archives", published = "2026-12-31T10:00:00", summary = "Archives keep more than they show."),
        FeedItem("v1", "yt", "History Matters", "History", "medium", "The fall of Rome", "https://www.youtube.com/watch?v=aaa", published = "2026-12-31T07:00:00", shape = "videos", pictures = 1))
    val kept = Kept(sources, items, read = System.currentTimeMillis(), episodes = EPISODES,
        collections = listOf(FeedCollection("v", "Videos", "", emptyList(), kinds = listOf("videos"), sources = emptyList(), by_keyword = listOf("yt"), new = 1)),
        features = listOf("feeds.write", "feeds.kinds", "feeds.collections", "feeds.pins", "feeds.podcasts"))
    val dir = ApplicationProvider.getApplicationContext<android.content.Context>().filesDir
    File(dir, "feeds.json").writeText(Json.encodeToString(Kept.serializer(), kept))
    FeedsStore::class.java.getDeclaredField("one").apply { isAccessible = true }.set(null, null)
    // made now from this test's files, before anything left from an earlier test can make it from its own
    FeedsStore.get(ApplicationProvider.getApplicationContext())
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class PodcastShotsTest {
    private val compose = createAndroidComposeRule<MainActivity>()
    @get:Rule val rules: TestRule = RuleChain.outerRule { base, _ -> object : org.junit.runners.model.Statement() {
        override fun evaluate() { Smoke.connect(); keepPodcasts(); base.evaluate() }
    } }.around(compose)

    @Test fun episodesStandAmongTheArticlesAndThePodcastInFollowing() {
        compose.mainClock.autoAdvance = false
        fun settle() { repeat(10) { compose.mainClock.advanceTimeBy(100) } }
        fun shot(name: String) { settle(); compose.onRoot().captureRoboImage("build/outputs/roborazzi/feeds-$name.png") }
        compose.onAllNodes(hasText("All"))[0].performClick(); shot("podcast-articles")
        assertTrue("the new episode is among the articles", compose.onAllNodes(hasText("Ep 2: Dacia")).fetchSemanticsNodes().isNotEmpty())
        assertTrue("how much is left", compose.onAllNodes(hasText("42 min left", substring = true)).fetchSemanticsNodes().isNotEmpty())
        compose.onAllNodes(hasText("Following"))[0].performClick(); shot("podcast-following")
        assertTrue(compose.onAllNodes(hasText("Podcasts")).fetchSemanticsNodes().isNotEmpty())
        assertTrue("a collection of one kind", compose.onAllNodes(hasText("Videos")).fetchSemanticsNodes().isNotEmpty())
        compose.onAllNodes(hasText("History Hour"))[0].performClick(); shot("podcast-show")
        assertTrue("its episodes, the heard one too", compose.onAllNodes(hasText("Ep 1: Troy")).fetchSemanticsNodes().isNotEmpty())
        assertTrue("and no article", compose.onAllNodes(hasText("On archives", substring = true)).fetchSemanticsNodes().isEmpty())
    }
}

/** The player and its bar, drawn as the service would have them. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class PlayerShotTest {
    @get:Rule val compose = createComposeRule()

    @Test fun thePlayer() {
        keepPodcasts()
        val model = FeedsViewModel(ApplicationProvider.getApplicationContext())
        val now = Now("e3", "Ep 3: Rome", "History Hour", "pod", playing = true, position = 1_200_000, duration = 3_725_000, speed = 1.5f)
        compose.setContent { CurodavTheme(app = CurodavApp.Feeds) { androidx.compose.foundation.layout.Column {
            androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.weight(1f)) { PlayerScreen(now, EPISODES[0], false, model) }
            ListenBar(now, false, model)
        } } }
        compose.onRoot().captureRoboImage("build/outputs/roborazzi/feeds-player.png")
        assertTrue(compose.onAllNodes(hasText("Speed 1.5×")).fetchSemanticsNodes().isNotEmpty())
        assertTrue(compose.onAllNodes(hasText("20:00")).fetchSemanticsNodes().isNotEmpty())
    }
}
