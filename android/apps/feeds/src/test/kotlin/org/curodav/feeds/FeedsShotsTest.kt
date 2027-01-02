package org.curodav.feeds

import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import com.github.takahirom.roborazzi.captureRoboImage
import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import org.curodav.design.Smoke
import org.curodav.feeds.data.FeedsStore
import org.curodav.feeds.data.Kept
import org.curodav.sdk.api.FeedCollection
import org.curodav.sdk.api.FeedItem
import org.curodav.sdk.api.FeedSource
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.RuleChain
import org.junit.rules.TestRule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Feeds with every kind, a pinned feed and a collection kept on the phone, as pictures under build/outputs/roborazzi. The server
 *  never answers, so pictures stay empty and the whole text says calmly that it needs the server. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class FeedsShotsTest {
    private val compose = createAndroidComposeRule<MainActivity>()
    @get:Rule val rules: TestRule = RuleChain.outerRule { base, _ -> object : org.junit.runners.model.Statement() {
        override fun evaluate() { Smoke.connect(); keep(); base.evaluate() }
    } }.around(compose)

    private fun keep() {
        val post = (Json.parseToJsonElement("""[["p",{},["Found an 1848 ",["a",{"href":"https://archive.example/map"},["map"]]," of Bucharest today, with the old river bed."]]]""") as JsonArray).toList()
        val sources = listOf(
            FeedSource("blog", title = "Slow History", keyword = "History", importance = "high", shape = "articles", pinned = true),
            FeedSource("toon", title = "Night Bloom", keyword = "Comics", shape = "episodes"),
            FeedSource("art", title = "Old maps", keyword = "Maps", shape = "pictures"),
            FeedSource("yt", title = "History Matters", keyword = "History", shape = "videos"),
            FeedSource("ana", title = "Ana", shape = "posts"),
            FeedSource("pod", title = "A podcast", shape = "podcast"))
        val items = listOf(
            FeedItem("a1", "blog", "Slow History", "History", "high", "On archives", "https://slow.example/archives", published = "2026-12-31T10:00:00", summary = "Archives keep more than they show."),
            FeedItem("t2", "toon", "Night Bloom", "Comics", "medium", "Episode 2", "https://toons.example/2", published = "2026-12-31T09:00:00", shape = "episodes", pictures = 12),
            FeedItem("m1", "art", "Old maps", "Maps", "medium", "Wallachia, 1790", "https://maps.example/1", published = "2026-12-31T08:00:00", shape = "pictures", pictures = 3),
            FeedItem("v1", "yt", "History Matters", "History", "medium", "The fall of Rome", "https://www.youtube.com/watch?v=aaa", published = "2026-12-31T07:00:00", shape = "videos", pictures = 1),
            FeedItem("p1", "ana", "Ana", "", "medium", "", "https://mastodon.social/@ana/1", published = "2026-12-31T06:00:00", shape = "posts", blocks = post),
            FeedItem("a2", "blog", "Slow History", "History", "high", "On maps", "https://slow.example/maps", published = "2026-12-30T06:00:00", summary = "Maps lie a little, always.", starred = true))
        val kept = Kept(sources, items, read = System.currentTimeMillis(), collections = listOf(FeedCollection("c1", "Reading", "book", listOf("history"), sources = listOf("toon"), by_keyword = listOf("blog", "yt"), new = 3)),
            features = listOf("feeds.write", "feeds.kinds", "feeds.collections", "feeds.pins"), plugins = listOf("curocast", "pineart"))
        val dir = ApplicationProvider.getApplicationContext<android.content.Context>().filesDir
        File(dir, "feeds.json").writeText(Json.encodeToString(Kept.serializer(), kept))
        // The store is one per process: another test may have made it from its own copy.
        FeedsStore::class.java.getDeclaredField("one").apply { isAccessible = true }.set(null, null)
    // made now from this test's files, before anything left from an earlier test can make it from its own
    FeedsStore.get(ApplicationProvider.getApplicationContext())
    }

    @Test fun everyKindFollowingAndTheReader() {
        compose.mainClock.autoAdvance = false
        fun settle() { repeat(10) { compose.mainClock.advanceTimeBy(100) } }
        fun shot(name: String) { settle(); compose.onRoot().captureRoboImage("build/outputs/roborazzi/feeds-$name.png") }
        fun back() { compose.activityRule.scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }; settle() }
        shot("articles")
        assertTrue("a podcast's episodes stay on the web", compose.onAllNodes(hasText("A podcast", substring = true)).fetchSemanticsNodes().isEmpty())
        compose.onAllNodes(hasText("Following"))[0].performClick(); shot("following")
        assertTrue(compose.onAllNodes(hasText("Reading")).fetchSemanticsNodes().isNotEmpty())
        compose.onAllNodes(hasText("Reading"))[0].performClick(); shot("collection")
        assertTrue("the collection gathers the toon by hand and the blog by keyword", compose.onAllNodes(hasText("Episode 2", substring = true)).fetchSemanticsNodes().isNotEmpty())
        assertTrue("and not the picture feed", compose.onAllNodes(hasText("Wallachia", substring = true)).fetchSemanticsNodes().isEmpty())
        back()
        compose.onAllNodes(hasText("Articles")).let { it[it.fetchSemanticsNodes().size - 1] }.performClick(); settle()
        compose.onAllNodes(hasText("All"))[0].performClick(); settle()
        compose.onAllNodes(hasText("On archives", substring = true))[0].performClick(); shot("reader-needs-server")
        assertTrue(compose.onAllNodes(hasText("Try again")).fetchSemanticsNodes().isNotEmpty())
        back()
        compose.onAllNodes(hasText("1848", substring = true))[0].performClick(); shot("post")
        back()
        compose.onAllNodes(hasText("Wallachia", substring = true))[0].performClick(); shot("pictures")
        back()
        compose.onAllNodes(hasText("Episode 2", substring = true))[0].performClick(); shot("pages")
    }
}
