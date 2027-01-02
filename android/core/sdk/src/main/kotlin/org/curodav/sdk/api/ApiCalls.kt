// Written by scripts/build_api_clients.py from api/openapi.json. Change the server's routes and models, not this file.
// canon: 23. Spheres and the ecosystem
@file:Suppress("LocalVariableName", "FunctionParameterNaming")

package org.curodav.sdk.api

import io.ktor.client.call.body
import io.ktor.client.request.forms.MultiPartFormDataContent
import io.ktor.client.request.forms.formData
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.Headers
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import io.ktor.http.encodeURLPathPart
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.curodav.sdk.CurodavClient

private val JSON = Json { ignoreUnknownKeys = true; coerceInputValues = true }

/** A file to send: its name, its bytes and what it is. */
class ApiFile(val name: String, val bytes: ByteArray, val mime: String = "application/octet-stream")

/** Every call of the server's API, typed: `client.api.listTasks()`. Failures are the client's own ([org.curodav.sdk.ApiException], [org.curodav.sdk.ServerUnreachable]). */
val CurodavClient.api: CurodavApi get() = CurodavApi(this)

class CurodavApi internal constructor(private val client: CurodavClient) {
    private suspend fun send(method: String, path: String, query: List<Pair<String, Any?>> = emptyList(), content: Any? = null, kind: ContentType? = null,
                             headers: List<Pair<String, String?>> = emptyList()): HttpResponse =
        client.check(client.http.request(client.url(path)) {
            this.method = HttpMethod.parse(method)
            client.authorize(this)
            for ((name, value) in query) if (value is Iterable<*>) value.forEach { parameter(name, it) } else if (value != null) parameter(name, value)
            for ((name, value) in headers) if (value != null) header(name, value)
            if (kind != null) contentType(kind)
            if (content != null) setBody(content)
        })

    private suspend inline fun <reified T> read(response: HttpResponse): T = JSON.decodeFromString(response.bodyAsText())

    private fun form(vararg fields: Pair<String, Any?>) = MultiPartFormDataContent(formData {
        for ((name, value) in fields) for (one in if (value is Iterable<*>) value else listOf(value)) when (one) {
            null -> Unit
            is ApiFile -> append(name, one.bytes, Headers.build {
                append(HttpHeaders.ContentType, one.mime)
                append(HttpHeaders.ContentDisposition, "filename=\"${one.name.replace("\"", "'")}\"")
            })
            else -> append(name, one.toString())
        }
    })

    /** Body: {"url": a feed or a page that has one, and optionally title, keyword, importance, keep_limit}. */
    suspend fun addFeed(body: NewFeedBody): FeedSource = read(send("POST", "feeds", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** This document. */
    suspend fun apiDocument(): JsonObject = read(send("GET", "openapi.json"))

    /** The hub's "All apps" (sidebar_apps.grouped), so an app that runs on its own can show the same panel. Names and headings are the English keys of the catalogs: the app translates them into its own reader's language. */
    suspend fun apps(): Apps = read(send("GET", "apps"))

    /** Add Board */
    suspend fun artAddBoard(body: ArtBoardBody): Uid = read(send("POST", "media/art/boards", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Add Collection */
    suspend fun artAddCollection(body: ArtCollectionBody): Uid = read(send("POST", "media/art/collections", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Add Version */
    suspend fun artAddVersion(uid: String, file: ApiFile, label: String? = null): Uid = read(send("POST", "media/art/items/${uid.encodeURLPathPart()}/versions", content = form("file" to file, "label" to label)))

    /** Board Items */
    suspend fun artBoardItems(uid: String, body: ArtBoardItemsBody): EmptyAnswer = read(send("PUT", "media/art/boards/${uid.encodeURLPathPart()}/items", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Bulk */
    suspend fun artBulk(body: ArtBulkBody): EmptyAnswer = read(send("POST", "media/art/bulk", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Board */
    suspend fun artChangeBoard(uid: String, body: ArtBoardBody): Uid = read(send("PATCH", "media/art/boards/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Collection */
    suspend fun artChangeCollection(uid: String, body: ArtCollectionBody): Uid = read(send("PATCH", "media/art/collections/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Item */
    suspend fun artChangeItem(uid: String, body: ArtItemBody): Uid = read(send("PATCH", "media/art/items/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Every picture and board, with the keywords, their groups (categories), the collections, links, profile and bin. Pictures with a sensitive keyword (one in the NSFW collection) are left out unless asked for. */
    suspend fun artCollection(sensitive: Boolean? = null, since: String? = null): ArtCollection = read(send("GET", "media/art", listOf("sensitive" to sensitive, "since" to since)))

    /** `{box, target?, board?, width?, show?}`: `box` is left, top, right and bottom as fractions; `target` is a new picture (new) or another version of this one (version), which `show` makes the one shown; `width` makes it smaller, in pixels. */
    suspend fun artCrop(uid: String, body: ArtCropBody): Uid = read(send("POST", "media/art/items/${uid.encodeURLPathPart()}/crop", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Delete Board */
    suspend fun artDeleteBoard(uid: String): EmptyAnswer = read(send("DELETE", "media/art/boards/${uid.encodeURLPathPart()}"))

    /** Delete Category */
    suspend fun artDeleteCategory(name: String): EmptyAnswer = read(send("DELETE", "media/art/categories/${name.encodeURLPathPart()}"))

    /** Forgets a collection of the user's own; its pictures, groups and keywords stay. The five that come with Art are refused. */
    suspend fun artDeleteCollection(uid: String): EmptyAnswer = read(send("DELETE", "media/art/collections/${uid.encodeURLPathPart()}"))

    /** Delete Item */
    suspend fun artDeleteItem(uid: String, forever: Boolean? = null): Uid = read(send("DELETE", "media/art/items/${uid.encodeURLPathPart()}", listOf("forever" to forever)))

    /** Delete Keyword */
    suspend fun artDeleteKeyword(name: String): EmptyAnswer = read(send("DELETE", "media/art/keywords/${name.encodeURLPathPart()}"))

    /** Detach Version */
    suspend fun artDetachVersion(uid: String, version: String): Uid = read(send("DELETE", "media/art/items/${uid.encodeURLPathPart()}/versions/${version.encodeURLPathPart()}"))

    /** The picture; `size` asks for a smaller copy for walls or for the screen, `own` for this file even when another version is chosen. */
    suspend fun artImage(uid: String, size: Long? = null, own: Boolean? = null): ByteArray = send("GET", "media/art/items/${uid.encodeURLPathPart()}/image", listOf("size" to size, "own" to own)).body()

    /** Merge Keyword */
    suspend fun artMergeKeyword(name: String, body: ArtMergeBody): ArtName = read(send("POST", "media/art/keywords/${name.encodeURLPathPart()}/merge", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Near Duplicates */
    suspend fun artNearDuplicates(): ArtNearDuplicates = read(send("GET", "media/art/near-duplicates"))

    /** Profile */
    suspend fun artProfile(body: ArtProfileBody): EmptyAnswer = read(send("PUT", "media/art/profile", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Related */
    suspend fun artRelated(uid: String, sensitive: Boolean? = null): ArtRelated = read(send("GET", "media/art/items/${uid.encodeURLPathPart()}/related", listOf("sensitive" to sensitive)))

    /** Restore Item */
    suspend fun artRestoreItem(uid: String): Uid = read(send("POST", "media/art/items/${uid.encodeURLPathPart()}/restore"))

    /** Keeps one picture; `tags` is comma-separated. A picture already kept gains the tags and board. `similar` names kept pictures that look like this one, so the page can offer to keep only the best. */
    suspend fun artSave(file: ApiFile, title: String? = null, tags: String? = null, board: String? = null, source_url: String? = null): ArtSaved = read(send("POST", "media/art/items", content = form("file" to file, "title" to title, "tags" to tags, "board" to board, "source_url" to source_url)))

    /** Save Category */
    suspend fun artSaveCategory(name: String, body: ArtCategoryBody): ArtName = read(send("PUT", "media/art/categories/${name.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Save Keyword */
    suspend fun artSaveKeyword(name: String, body: ArtKeywordBody): ArtName = read(send("PUT", "media/art/keywords/${name.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Show Version */
    suspend fun artShowVersion(uid: String, body: ArtShownBody): Uid = read(send("PUT", "media/art/items/${uid.encodeURLPathPart()}/shown", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Book Contents */
    suspend fun bookContents(uid: String, edition: String? = null, format: String? = null): BookContents = read(send("GET", "citations/${uid.encodeURLPathPart()}/book/contents", listOf("edition" to edition, "format" to format)))

    /** Change Contact */
    suspend fun changeContact(uid: String, body: ContactBody): Contact = read(send("PATCH", "contacts/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Event */
    suspend fun changeEvent(uid: String, body: EventBody, scope: String? = null, if_match: String? = null): Event = read(send("PATCH", "events/${uid.encodeURLPathPart()}", listOf("scope" to scope), content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** Change Feed */
    suspend fun changeFeed(uid: String, body: FeedBody): FeedSource = read(send("PATCH", "feeds/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Link */
    suspend fun changeLink(uid: String, body: LinkBody): FeedLink = read(send("PATCH", "links/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Task */
    suspend fun changeTask(uid: String, body: TaskBody, if_match: String? = null): Task = read(send("PATCH", "tasks/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** Send `v` with the contact's `photo_version` so the phone can keep it. */
    suspend fun contactPhoto(uid: String, v: String? = null): ByteArray = send("GET", "contacts/${uid.encodeURLPathPart()}/photo", listOf("v" to v)).body()

    /** Create Contact */
    suspend fun createContact(body: ContactBody): Contact = read(send("POST", "contacts", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Create Event */
    suspend fun createEvent(body: EventBody): Event = read(send("POST", "events", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Create Link */
    suspend fun createLink(body: LinkBody): FeedLink = read(send("POST", "links", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Create Source */
    suspend fun createSource(body: SourceBody): Source = read(send("POST", "sources", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Create Task */
    suspend fun createTask(body: TaskBody): Task = read(send("POST", "tasks", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Time made by hand for one day; it takes its hours out of any rule's that day. */
    suspend fun createTimeAllocation(body: TimeAllocationBody): TimeAllocation = read(send("POST", "time-allocations", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Delete Contact */
    suspend fun deleteContact(uid: String): ContactDeleted = read(send("DELETE", "contacts/${uid.encodeURLPathPart()}"))

    /** Delete Event */
    suspend fun deleteEvent(uid: String, scope: String? = null, if_match: String? = null): CalendarDeleted = read(send("DELETE", "events/${uid.encodeURLPathPart()}", listOf("scope" to scope), headers = listOf("if-match" to if_match)))

    /** Delete Feed */
    suspend fun deleteFeed(uid: String): FeedDeleted = read(send("DELETE", "feeds/${uid.encodeURLPathPart()}"))

    /** Moves to the trash; the answer's trash_id restores it (POST /files/trash/restore). */
    suspend fun deleteFile(path: String, if_match: String? = null): FileBinned = read(send("DELETE", "files", listOf("path" to path), headers = listOf("if-match" to if_match)))

    /** Delete Link */
    suspend fun deleteLink(uid: String): FeedDeleted = read(send("DELETE", "links/${uid.encodeURLPathPart()}"))

    /** Delete Task */
    suspend fun deleteTask(uid: String, if_match: String? = null): CalendarDeleted = read(send("DELETE", "tasks/${uid.encodeURLPathPart()}", headers = listOf("if-match" to if_match)))

    /** Takes away time made by hand; a rule's changed day is freed instead, and the rule stays. */
    suspend fun deleteTimeAllocation(uid: String): Ok = read(send("DELETE", "time-allocations/${uid.encodeURLPathPart()}"))

    /** Body: a spec, or {"text": "--article a.md --tag x"}, or {"recipe": name, ...changes}. */
    suspend fun documentsBuild(body: DocumentBody): DocumentJob = read(send("POST", "documents", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Builds */
    suspend fun documentsBuilds(): DocumentJobs = read(send("GET", "documents/jobs"))

    /** Change Front */
    suspend fun documentsChangeFront(body: DocumentFrontBody): DocumentFrontAnswer = read(send("PATCH", "documents/front", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Settings */
    suspend fun documentsChangeSettings(body: DocumentChoicesBody): DocumentDefaultsAnswer = read(send("PATCH", "documents/settings", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** What to fix before building (unknown sources, missing notes, figures without captions, skipped headings) and the length. */
    suspend fun documentsCheck(body: DocumentBody): DocumentChecks = read(send("POST", "documents/check", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Delete Recipe */
    suspend fun documentsDeleteRecipe(name: String): DocumentDeleted = read(send("DELETE", "documents/recipes/${name.encodeURLPathPart()}"))

    /** Delete Theme */
    suspend fun documentsDeleteTheme(name: String): DocumentDeleted = read(send("DELETE", "documents/themes/${name.encodeURLPathPart()}"))

    /** Front */
    suspend fun documentsFront(): DocumentFrontAnswer = read(send("GET", "documents/front"))

    /** Job */
    suspend fun documentsJob(job_id: String): DocumentJob = read(send("GET", "documents/jobs/${job_id.encodeURLPathPart()}"))

    /** Options */
    suspend fun documentsOptions(): DocumentOptions = read(send("GET", "documents/options"))

    /** Recipes */
    suspend fun documentsRecipes(): DocumentRecipes = read(send("GET", "documents/recipes"))

    /** Save Recipe */
    suspend fun documentsSaveRecipe(name: String, body: DocumentSpecBody): DocumentRecipe = read(send("PUT", "documents/recipes/${name.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Save Theme */
    suspend fun documentsSaveTheme(name: String, body: DocumentThemeBody): DocumentThemeSaved = read(send("PUT", "documents/themes/${name.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Duplicate Event */
    suspend fun duplicateEvent(uid: String): Event = read(send("POST", "events/${uid.encodeURLPathPart()}/duplicate"))

    /** Duplicate Task */
    suspend fun duplicateTask(uid: String): Task = read(send("POST", "tasks/${uid.encodeURLPathPart()}/duplicate"))

    /** Body: {"ops": [...], "summary": "..."} with the Markdown operations of MCP's edit_note (find, heading); the revision comes from If-Match (or "revision" in the body). The path keeps its old name so clients need no new URL. */
    suspend fun editNote(uid: String, body: NoteEditBody, if_match: String? = null): NoteEdited = read(send("PATCH", "notes/${uid.encodeURLPathPart()}/blocks", content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** Export Opml */
    suspend fun exportOpml(): ByteArray = send("GET", "feeds/opml").body()

    /** An episode for the scroll reader; its pictures start coming into Curo at once, so they are there when the phone asks. */
    suspend fun feedEpisode(uid: String): FeedEpisode = read(send("GET", "feeds/items/${uid.encodeURLPathPart()}/episode"))

    /** The nth picture of an article (0 first), fetched from its site by Curo, so the site never sees the phone. */
    suspend fun feedItemPicture(uid: String, n: Long): ByteArray = send("GET", "feeds/items/${uid.encodeURLPathPart()}/pictures/${n}").body()

    /** The whole text of an article: the feed's own, or its page fetched once when the feed sends only an excerpt (feeds.kinds). */
    suspend fun feedItemText(uid: String): FeedText = read(send("GET", "feeds/items/${uid.encodeURLPathPart()}/text"))

    /** A feed's picture: its own, picked on the web, or the one its feed names; 404 when it has none. */
    suspend fun feedPicture(uid: String): ByteArray = send("GET", "feeds/${uid.encodeURLPathPart()}/picture").body()

    /** The file's bytes, with Range support for streaming and resuming downloads. */
    suspend fun fileContent(path: String): ByteArray = send("GET", "files/content", listOf("path" to path)).body()

    /** File Thumbnail */
    suspend fun fileThumbnail(path: String, size: Long? = null): ByteArray = send("GET", "files/thumbnail", listOf("path" to path, "size" to size)).body()

    /** Finance Add */
    suspend fun financeAdd(body: MoneyBody): Transaction = read(send("POST", "finance/transactions", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"uid", "name", "type": cash, bank, savings or credit_card, "currency", "opening_balance", "opening_date", "abbreviation"}. The phone makes the uid; sent twice it makes one account. Balance, date and currency may be left out: 0, today, the default one. */
    suspend fun financeAddAccount(body: MoneyAccountBody): Account = read(send("POST", "finance/accounts", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Finance Change */
    suspend fun financeChange(uid: String, body: MoneyBody): Transaction = read(send("PUT", "finance/transactions/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Finance Delete */
    suspend fun financeDelete(uid: String): Uid = read(send("DELETE", "finance/transactions/${uid.encodeURLPathPart()}"))

    /** Takes a tag's limit away: in `currency`, or in every one. */
    suspend fun financeDeleteLimit(tag: String, currency: String? = null): LimitGone = read(send("DELETE", "finance/limits/${tag.encodeURLPathPart()}", listOf("currency" to currency)))

    /** Finance Overview */
    suspend fun financeOverview(): FinanceOverview = read(send("GET", "finance"))

    /** Body: {"tag", "amount", "currency"}: what the tag may cost in a month. Makes the limit or changes the one there is. */
    suspend fun financeSetLimit(body: MoneyLimitBody): MonthlyLimit = read(send("PUT", "finance/limits", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Finance Transactions */
    suspend fun financeTransactions(since: String? = null, offset: Long? = null, limit: Long? = null): Transactions = read(send("GET", "finance/transactions", listOf("since" to since, "offset" to offset, "limit" to limit)))

    /** Forget Link */
    suspend fun forgetAppLink(app: String, kind: String, item: String): AppLinkGone = read(send("DELETE", "app-links/${app.encodeURLPathPart()}/${kind.encodeURLPathPart()}/${item.encodeURLPathPart()}"))

    /** Get Link */
    suspend fun getAppLink(app: String, kind: String, item: String): AppLink = read(send("GET", "app-links/${app.encodeURLPathPart()}/${kind.encodeURLPathPart()}/${item.encodeURLPathPart()}"))

    /** Get Citation */
    suspend fun getCitation(uid: String): CitationDetail = read(send("GET", "citations/${uid.encodeURLPathPart()}"))

    /** Get Contact */
    suspend fun getContact(uid: String): Contact = read(send("GET", "contacts/${uid.encodeURLPathPart()}"))

    /** Get Discipline */
    suspend fun getDiscipline(name: String, semester_uid: String? = null): UniversityDisciplineDetail = read(send("GET", "university/disciplines/${name.encodeURLPathPart()}", listOf("semester_uid" to semester_uid)))

    /** Get Entry */
    suspend fun getEntry(uid: String): EntryDetail = read(send("GET", "entries/${uid.encodeURLPathPart()}"))

    /** Get Event */
    suspend fun getEvent(uid: String): Event = read(send("GET", "events/${uid.encodeURLPathPart()}"))

    /** Get Habit */
    suspend fun getHabit(uid: String): HabitDetail = read(send("GET", "habits/${uid.encodeURLPathPart()}"))

    /** Get Note */
    suspend fun getNote(uid: String, include_blocks: Boolean? = null): Note = read(send("GET", "notes/${uid.encodeURLPathPart()}", listOf("include_blocks" to include_blocks)))

    /** Get Note Version */
    suspend fun getNoteVersion(version_uid: String): NoteVersionText = read(send("GET", "note-versions/${version_uid.encodeURLPathPart()}"))

    /** One source by its ref or handle, with the notes that cite it. */
    suspend fun getSource(ref: String): SourceDetail = read(send("GET", "sources/${ref.encodeURLPathPart()}"))

    /** Get Task */
    suspend fun getTask(uid: String): Task = read(send("GET", "tasks/${uid.encodeURLPathPart()}"))

    /** Any of the create fields, and "archived": true to stop tracking it (false brings it back). */
    suspend fun habitChange(uid: String, body: HabitBody): HabitSaved = read(send("PATCH", "habits/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"title", "repeat": {"every": "day"}, "target", "unit", "avoid", "icon", "color", "reminder_time", "tags"}. */
    suspend fun habitCreate(body: HabitBody): HabitSaved = read(send("POST", "habits", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"start": "2026-12-20", "end": "2026-12-27"}; start defaults to today. */
    suspend fun habitPause(uid: String, body: HabitPauseBody): HabitDetail = read(send("POST", "habits/${uid.encodeURLPathPart()}/pause", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Resume */
    suspend fun habitResume(uid: String): HabitDetail = read(send("POST", "habits/${uid.encodeURLPathPart()}/resume"))

    /** Import Opml */
    suspend fun importOpml(body: ByteArray): FeedImported = read(send("POST", "feeds/opml", content = body, kind = ContentType.Application.OctetStream))

    /** Keep Link */
    suspend fun keepAppLink(app: String, kind: String, item: String, body: AppLinkBody): AppLink = read(send("PUT", "app-links/${app.encodeURLPathPart()}/${kind.encodeURLPathPart()}/${item.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Keep Links */
    suspend fun keepAppLinks(app: String, body: AppLinksBody): AppLinksKept = read(send("POST", "app-links/${app.encodeURLPathPart()}/batch", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Reading statistics: time read, progress, books finished, streaks, for the week, month, year or all time. */
    suspend fun libraryStats(range: String? = null): ReadingStats = read(send("GET", "library/stats", listOf("range" to range)))

    /** List Links */
    suspend fun listAppLinks(app: String, kind: String? = null, tag: String? = null, space: String? = null, day: String? = null, cursor: String? = null, limit: Long? = null): AppLinkPage = read(send("GET", "app-links/${app.encodeURLPathPart()}", listOf("kind" to kind, "tag" to tag, "space" to space, "day" to day, "cursor" to cursor, "limit" to limit)))

    /** List Changes */
    suspend fun listChanges(since: String? = null, areas: String? = null, limit: Long? = null): Changes = read(send("GET", "changes", listOf("since" to since, "areas" to areas, "limit" to limit)))

    /** List Citations */
    suspend fun listCitations(q: String? = null, types: List<String>? = null, cursor: String? = null, limit: Long? = null): CitationPage = read(send("GET", "citations", listOf("q" to q, "types" to types, "cursor" to cursor, "limit" to limit)))

    /** The contacts, A to Z. Sent with an ETag: asked again with If-None-Match, an unchanged list is a short 304. */
    suspend fun listContacts(q: String? = null, updated_since: String? = null, include_archived: Boolean? = null): Contacts = read(send("GET", "contacts", listOf("q" to q, "updated_since" to updated_since, "include_archived" to include_archived)))

    /** List Entries */
    suspend fun listEntries(q: String? = null, kind: String? = null, subject: String? = null): Entries = read(send("GET", "entries", listOf("q" to q, "kind" to kind, "subject" to subject)))

    /** List Entry Kinds */
    suspend fun listEntryKinds(): EntryKinds = read(send("GET", "entry-kinds"))

    /** List Entry Subjects */
    suspend fun listEntrySubjects(): EntrySubjects = read(send("GET", "entry-subjects"))

    /** List Events */
    suspend fun listEvents(start: String? = null, end: String? = null, tag: String? = null, cursor: String? = null, limit: Long? = null): EventPage = read(send("GET", "events", listOf("start" to start, "end" to end, "tag" to tag, "cursor" to cursor, "limit" to limit)))

    /** List Exams */
    suspend fun listExams(semester_uid: String? = null, discipline: String? = null, upcoming: Boolean? = null): UniversityExams = read(send("GET", "university/exams", listOf("semester_uid" to semester_uid, "discipline" to discipline, "upcoming" to upcoming)))

    /** The collections, as the web's sidebar lists them (feeds.collections); they are made and changed on the web. */
    suspend fun listFeedCollections(): FeedCollections = read(send("GET", "feeds/collections"))

    /** List Items */
    suspend fun listFeedItems(source: String? = null, state: String? = null, q: String? = null, before: String? = null, importance: String? = null, limit: Long? = null): FeedItems = read(send("GET", "feeds/items", listOf("source" to source, "state" to state, "q" to q, "before" to before, "importance" to importance, "limit" to limit)))

    /** List Feeds */
    suspend fun listFeeds(): FeedSources = read(send("GET", "feeds"))

    /** List Files */
    suspend fun listFiles(path: String? = null): FileFolder = read(send("GET", "files", listOf("path" to path)))

    /** List Habits */
    suspend fun listHabits(): HabitList = read(send("GET", "habits"))

    /** List Links */
    suspend fun listLinks(q: String? = null): FeedLinks = read(send("GET", "links", listOf("q" to q)))

    /** Every Markdown file in α and the volumes in one answer, for a computer that keeps its notes in step. */
    suspend fun listNoteFiles(): FileNotes = read(send("GET", "files/notes"))

    /** List Note Versions */
    suspend fun listNoteVersions(uid: String): NoteVersions = read(send("GET", "notes/${uid.encodeURLPathPart()}/versions"))

    /** List Notes */
    suspend fun listNotes(space: String? = null, tag: String? = null, note_type: String? = null, updated_since: String? = null, cursor: String? = null, limit: Long? = null): NotePage = read(send("GET", "notes", listOf("space" to space, "tag" to tag, "note_type" to note_type, "updated_since" to updated_since, "cursor" to cursor, "limit" to limit)))

    /** The podcasts' episodes, newest first (feeds.podcasts). `state`: new, all, progress (started, not heard; the last heard first), saved or heard; `show` keeps one podcast. */
    suspend fun listPodcastEpisodes(show: String? = null, state: String? = null, q: String? = null, before: String? = null, limit: Long? = null): PodcastEpisodes = read(send("GET", "feeds/episodes", listOf("show" to show, "state" to state, "q" to q, "before" to before, "limit" to limit)))

    /** Notebook Sources, the works notes cite, by title. */
    suspend fun listSources(q: String? = null, limit: Long? = null): SourcePage = read(send("GET", "sources", listOf("q" to q, "limit" to limit)))

    /** List Spaces */
    suspend fun listSpaces(): Spaces = read(send("GET", "spaces"))

    /** List Tags */
    suspend fun listTags(space: String? = null): Tags = read(send("GET", "tags", listOf("space" to space)))

    /** List Tasks */
    suspend fun listTasks(status: String? = null, tag: String? = null, due_before: String? = null, due_after: String? = null, cursor: String? = null, limit: Long? = null): TaskPage = read(send("GET", "tasks", listOf("status" to status, "tag" to tag, "due_before" to due_before, "due_after" to due_after, "cursor" to cursor, "limit" to limit)))

    /** Each day's time allocations from `start` to `end` (both YYYY-MM-DD, at most 42 days), rules and hand-made ones together. */
    suspend fun listTimeAllocations(start: String, end: String? = null): TimeAllocations = read(send("GET", "time-allocations", listOf("start" to start, "end" to end)))

    /** Mark Item */
    suspend fun markFeedItem(uid: String, body: FeedItemBody): FeedItem = read(send("PATCH", "feeds/items/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Mark All Read */
    suspend fun markFeedsRead(body: FeedReadBody): FeedMarked = read(send("POST", "feeds/items/read", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Heard or not (`played`, the place back to the start), new or not (`new`), saved or not (`starred`). */
    suspend fun markPodcastEpisode(uid: String, body: PodcastEpisodeBody): PodcastEpisode = read(send("PATCH", "feeds/episodes/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Adds a browse or search result to the library, with its status and rating. */
    suspend fun mediaAdd(body: MediaNewBody): Uid = read(send("POST", "media/items", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Add Bookmark */
    suspend fun mediaAddBookmark(uid: String, body: BookmarkBody): Uid = read(send("POST", "media/items/${uid.encodeURLPathPart()}/bookmarks", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Add Criterion */
    suspend fun mediaAddCriterion(body: MediaCriterionBody): MediaCriteria = read(send("POST", "media/criteria", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The Add window: {"chosen", "kind", "status", "token"}; the token names a file sent to /media/incoming before. A manga folder comes as "folder" (plack_web.add_manga) instead of a token. */
    suspend fun mediaAddEntry(body: MediaAddBody): MediaAdded = read(send("POST", "media/add", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Add Highlight */
    suspend fun mediaAddHighlight(uid: String, body: HighlightBody): Uid = read(send("POST", "media/items/${uid.encodeURLPathPart()}/highlights", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Adds a season (the next number unless one is given); answers the seasons and the show's line as they made it. */
    suspend fun mediaAddSeason(uid: String, body: MediaSeasonBody): MediaSeasons = read(send("POST", "media/items/${uid.encodeURLPathPart()}/seasons", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Add To Collection */
    suspend fun mediaAddToCollection(uid: String, body: EntriesBody): MediaCollectionAdded = read(send("POST", "media/collections/${uid.encodeURLPathPart()}/add", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Other works by an author, from the sources. */
    suspend fun mediaAuthor(name: String): MediaFoundList = read(send("GET", "media/author", listOf("name" to name)))

    /** Lists of things to add: trending, popular and highest rated, from the lookup sources. */
    suspend fun mediaBrowse(kind: String, genre: String? = null, year: Long? = null): BrowseLists = read(send("GET", "media/browse", listOf("kind" to kind, "genre" to genre, "year" to year)))

    /** Media Browse Cover */
    suspend fun mediaBrowseCover(u: String): ByteArray = send("GET", "media/browse/cover", listOf("u" to u)).body()

    /** {"picks": [{"uid", "fields": [names]}]}: writes the ticked proposals as one run. */
    suspend fun mediaCareApply(body: ReviewPicksBody): MediaApplied = read(send("POST", "media/care/apply", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The books shorter than the articles rule's page limit, which one call can make articles; none while the rule is off. */
    suspend fun mediaCareArticles(): MediaShortBooks = read(send("GET", "media/care/articles"))

    /** Turns the rule on or off and sets its page limit; a PDF dropped afterwards follows it. */
    suspend fun mediaCareArticlesRule(body: ArticlesRuleBody): MediaArticlesRule = read(send("POST", "media/care/articles-rule", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Names that are spellings of one author. */
    suspend fun mediaCareAuthors(): MediaAuthorGroups = read(send("GET", "media/care/authors"))

    /** Care Dismiss */
    suspend fun mediaCareDismiss(body: WorksBody): MediaDismissed = read(send("POST", "media/care/dismiss", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** What counts as a double besides the same title; each left out stays as it was. */
    suspend fun mediaCareDoublesRule(body: DoublesRuleBody): MediaDoublesRule = read(send("POST", "media/care/doubles-rule", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Care Duplicates */
    suspend fun mediaCareDuplicates(): MediaDuplicates = read(send("GET", "media/care/duplicates"))

    /** Books without an entry (new), entries whose book is gone (gone) and folders not named after their book (moved). */
    suspend fun mediaCareFiles(): MediaCareFiles = read(send("GET", "media/care/files"))

    /** Books without an entry get one, in the background. */
    suspend fun mediaCareFilesAdd(): MediaStarted = read(send("POST", "media/care/files/add"))

    /** {"editions": [...]}: entries whose book is gone become Cited works. */
    suspend fun mediaCareFilesForget(body: EditionsBody): MediaForgotten = read(send("POST", "media/care/files/forget", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"books": [store uuids]}: each moves to the Author/Title folder its details give; one Undo. */
    suspend fun mediaCareFilesTidy(body: BooksBody): MediaTidied = read(send("POST", "media/care/files/tidy", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"uids": [...]}: looked up online (at most 25 a run); what a sure match would fill waits in Review. */
    suspend fun mediaCareFind(body: WorksBody): MediaLookedUp = read(send("POST", "media/care/find", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Care First Words */
    suspend fun mediaCareFirstWords(uid: String): MediaFirstWords = read(send("GET", "media/care/first-words/${uid.encodeURLPathPart()}"))

    /** Care History */
    suspend fun mediaCareHistory(): MediaChanges = read(send("GET", "media/care/history"))

    /** Care Job */
    suspend fun mediaCareJob(): MediaCareJob = read(send("GET", "media/care/job"))

    /** Moves the entries `uids` to Articles (or to Books with kind "book"), one Undo for all. */
    suspend fun mediaCareMakeArticles(body: MakeArticlesBody): MediaMadeArticles = read(send("POST", "media/care/make-articles", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"names": [...], "into": name}. */
    suspend fun mediaCareMerge(body: MergeAuthorsBody): MediaMerged = read(send("POST", "media/care/merge-authors", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The entry kept takes over the others' tracking, ratings, highlights, collections and missing details; the others are deleted, their files to the Explorer's Bin. */
    suspend fun mediaCareMergeDoubles(body: MergeDoublesBody): MediaDoublesMerged = read(send("POST", "media/care/merge-doubles", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Entries without an author, a year, a cover or genres, and what each lacks. */
    suspend fun mediaCareMissing(): MediaMissing = read(send("GET", "media/care/missing"))

    /** Review in one call: figures, proposals not skipped, book files to look at, the run. */
    suspend fun mediaCareOverview(): MediaCareOverview = read(send("GET", "media/care/overview"))

    /** Keep my own details: lookups (the whole-library run and picked ones) leave these entries alone; own=false lets them in again. */
    suspend fun mediaCareOwn(body: OwnDetailsBody): MediaOwnDetails = read(send("POST", "media/care/own", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Details found online or in keywords that wait to be ticked. */
    suspend fun mediaCareReview(): MediaReview = read(send("GET", "media/care/review"))

    /** Tidies the whole library (no `uids`) or looks up the entries given, in the background: sure matches are written as one change with one Undo, the rest wait in Review. */
    suspend fun mediaCareRun(body: CareRunBody): MediaCareJob = read(send("POST", "media/care/run", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"keys": [...], "skip": true}: proposals hidden until shown again ({"keys": [], "skip": false} shows them all). */
    suspend fun mediaCareSkip(body: CareSkipBody): MediaSkipped = read(send("POST", "media/care/skip", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Care Suggest */
    suspend fun mediaCareSuggest(body: WorksBody): MediaLookedUp = read(send("POST", "media/care/suggest-genres", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Care Undo */
    suspend fun mediaCareUndo(change: String): MediaUndone = read(send("POST", "media/care/undo/${change.encodeURLPathPart()}"))

    /** Change Collection */
    suspend fun mediaChangeCollection(uid: String, body: MediaCollectionBody): Uid = read(send("PATCH", "media/collections/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** A weight changed moves the overall of the entries graded by it. */
    suspend fun mediaChangeCriterion(uid: String, body: MediaCriterionBody): MediaCriteria = read(send("PATCH", "media/criteria/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Change Highlight */
    suspend fun mediaChangeHighlight(uid: String, highlight: String, body: HighlightChangeBody): Uid = read(send("PATCH", "media/items/${uid.encodeURLPathPart()}/highlights/${highlight.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Status, episodes watched of how many, rating, dates or name of one season; a status brings its dates, as an entry's does. */
    suspend fun mediaChangeSeason(uid: String, season: String, body: MediaSeasonBody): MediaSeasons = read(send("PATCH", "media/items/${uid.encodeURLPathPart()}/seasons/${season.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Citation */
    suspend fun mediaCitation(uid: String, edition: String? = null): CitationForms = read(send("GET", "media/items/${uid.encodeURLPathPart()}/citation", listOf("edition" to edition)))

    /** Takes the entry's own cover off; one found online shows again. */
    suspend fun mediaClearCover(uid: String): MediaEntry = read(send("DELETE", "media/items/${uid.encodeURLPathPart()}/cover"))

    /** Keeps the picture sent; without a file it is removed. */
    suspend fun mediaCollectionPicture(uid: String, file: ApiFile? = null): Uid = read(send("PUT", "media/collections/${uid.encodeURLPathPart()}/picture", content = form("file" to file)))

    /** The picture of a collection; `picture` in the list is its address, new with every change. */
    suspend fun mediaCollectionPictureFile(uid: String): ByteArray = send("GET", "media/collections/${uid.encodeURLPathPart()}/picture").body()

    /** The cover; `size` asks for a smaller JPEG for grids. Read through a kept connection (deps.picture_db), as Music's covers are: a grid asks for a hundred at once (Curo 7, TR-2). */
    suspend fun mediaCover(uid: String, size: Long? = null): ByteArray = send("GET", "media/items/${uid.encodeURLPathPart()}/cover", listOf("size" to size)).body()

    /** Criteria */
    suspend fun mediaCriteria(): MediaCriteria = read(send("GET", "media/criteria"))

    /** The dictionary the web reader shows for selected words. */
    suspend fun mediaDefine(q: String? = null, lang: String? = null): WordDefinition = read(send("GET", "media/define", listOf("q" to q, "lang" to lang)))

    /** Deletes the entry; its files go to the Explorer's Bin, `binned` of them. */
    suspend fun mediaDelete(uid: String): MediaDeleted = read(send("DELETE", "media/items/${uid.encodeURLPathPart()}"))

    /** The collection goes; its entries stay in the library. */
    suspend fun mediaDeleteCollection(uid: String): Uid = read(send("DELETE", "media/collections/${uid.encodeURLPathPart()}"))

    /** Any of title, authors, year, series, volume, publisher, isbn, summary, keywords, genres, started_on, finished_on, and type (Books or Articles, a choice by hand) with an article's container_title, issue, pages and doi. */
    suspend fun mediaDetails(uid: String, body: MediaDetailsBody): MediaEntry = read(send("PATCH", "media/items/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** A book file, with Range support so a download can resume. */
    suspend fun mediaFile(uid: String, edition: String, format: String): ByteArray = send("GET", "media/items/${uid.encodeURLPathPart()}/file", listOf("edition" to edition, "format" to format)).body()

    /** Forgets the place read or played; status, dates and watched episodes stay. */
    suspend fun mediaForgetPlace(uid: String): Uid = read(send("DELETE", "media/items/${uid.encodeURLPathPart()}/position"))

    /** A file is sent once and kept aside; the answer is what it says about itself, and its token for /media/add. `part`: one file of a manga folder, only kept until Add joins them. */
    suspend fun mediaIncoming(file: ApiFile, part: Boolean? = null): MediaIncoming = read(send("POST", "media/incoming", listOf("part" to part), content = form("file" to file)))

    /** Incoming Drop */
    suspend fun mediaIncomingDrop(waiting: String): MediaIncomingDropped = read(send("DELETE", "media/incoming/${waiting.encodeURLPathPart()}"))

    /** An entry's details, its rating with the criteria, its videos and its reference. */
    suspend fun mediaItem(uid: String): MediaEntry = read(send("GET", "media/items/${uid.encodeURLPathPart()}"))

    /** Media Items */
    suspend fun mediaItems(since: String? = null): Catalogue = read(send("GET", "media/items", listOf("since" to since)))

    /** Makes the entries `uids` seasons of this show, oldest first; they are then merged into it as doubles are (files to the Bin). */
    suspend fun mediaJoinSeasons(uid: String, body: MediaJoinBody): MediaJoined = read(send("POST", "media/items/${uid.encodeURLPathPart()}/join", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Entries that look like seasons of one show (AniList keeps each season apart), one group per show; skipped ones left out. */
    suspend fun mediaJoinableSeasons(): MediaSeasonGroups = read(send("GET", "media/seasons/joinable"))

    /** Every entry with what a cover or a row shows, the collections, the genre list, the rating scale and the status words. Sent with an ETag: asked again with If-None-Match, an unchanged library is a short 304. */
    suspend fun mediaLibrary(): MediaLibrary = read(send("GET", "media/library"))

    /** Media Lookups */
    suspend fun mediaLookups(): LookupSources = read(send("GET", "media/lookups"))

    /** {"status"}, {"rating"} or {"criteria": {name: value}}, in the library's own scale; answers the rating as it is now. */
    suspend fun mediaMark(uid: String, body: MediaMarkBody): MediaMarked = read(send("PUT", "media/items/${uid.encodeURLPathPart()}/mark", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** {"name", "description", "icon", "entries"} for a hand-picked one, or "rules" for one that fills itself. */
    suspend fun mediaNewCollection(body: MediaCollectionBody): Uid = read(send("POST", "media/collections", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** A new note about the entry, with the entry in its bibliography; `url` is where it opens on the web. */
    suspend fun mediaNewNote(uid: String): NoteMade = read(send("POST", "media/items/${uid.encodeURLPathPart()}/note"))

    /** Media Now */
    suspend fun mediaNow(finished_days: Long? = null): CitationsNow = read(send("GET", "media/now", listOf("finished_days" to finished_days)))

    /** Who has a picture of their own and when it was set; the library's `people_pictures` says the same. */
    suspend fun mediaPeoplePictures(): MediaPeoplePictures = read(send("GET", "media/people/pictures"))

    /** A person's own picture, scaled to fit `size` pixels when one is given; 404 when they have none. Kept a week by a browser when the address carries `v` (the time it was set), with an ETag either way. */
    suspend fun mediaPersonPictureFile(name: String? = null, size: Long? = null): ByteArray = send("GET", "media/people/picture", listOf("name" to name, "size" to size)).body()

    /** Body: {"cfi", "fraction", "at"}. Not logged: a reader sends it every few pages. */
    suspend fun mediaPosition(uid: String, body: MediaPositionBody): ReadingPlaceSaved = read(send("PUT", "media/items/${uid.encodeURLPathPart()}/position", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Rating */
    suspend fun mediaRating(uid: String): MediaRating = read(send("GET", "media/items/${uid.encodeURLPathPart()}/rating"))

    /** Media Reading */
    suspend fun mediaReading(uid: String): BookReading = read(send("GET", "media/items/${uid.encodeURLPathPart()}/reading"))

    /** Media Remove Bookmark */
    suspend fun mediaRemoveBookmark(uid: String, bookmark: String) { send("DELETE", "media/items/${uid.encodeURLPathPart()}/bookmarks/${bookmark.encodeURLPathPart()}") }

    /** Takes the criterion away with its grades; their entries work their overall out again. */
    suspend fun mediaRemoveCriterion(uid: String): MediaCriteria = read(send("DELETE", "media/criteria/${uid.encodeURLPathPart()}"))

    /** Remove From Collection */
    suspend fun mediaRemoveFromCollection(uid: String, body: EntriesBody): Uid = read(send("POST", "media/collections/${uid.encodeURLPathPart()}/remove", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Remove Highlight */
    suspend fun mediaRemoveHighlight(uid: String, highlight: String) { send("DELETE", "media/items/${uid.encodeURLPathPart()}/highlights/${highlight.encodeURLPathPart()}") }

    /** Remove Season */
    suspend fun mediaRemoveSeason(uid: String, season: String): MediaSeasons = read(send("DELETE", "media/items/${uid.encodeURLPathPart()}/seasons/${season.encodeURLPathPart()}"))

    /** {"genres": [...] or null, "scale": key, "source": {"key", "on"}}. */
    suspend fun mediaSaveSettings(body: MediaSettingsBody): MediaSettings = read(send("PUT", "media/settings", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Search */
    suspend fun mediaSearch(kind: String, q: String): MediaFoundList = read(send("GET", "media/search", listOf("kind" to kind, "q" to q)))

    /** Looks in the sources of several kinds at once (`kinds` joined by commas), a section for each. */
    suspend fun mediaSearchKinds(kinds: String, q: String): MediaFoundByKind = read(send("GET", "media/search/kinds", listOf("kinds" to kinds, "q" to q)))

    /** Set Cover */
    suspend fun mediaSetCover(uid: String, file: ApiFile): MediaEntry = read(send("PUT", "media/items/${uid.encodeURLPathPart()}/cover", content = form("file" to file)))

    /** Keeps the picture sent as the person's own, shown wherever their name stands; without a file it is removed. */
    suspend fun mediaSetPersonPicture(name: String? = null, file: ApiFile? = null): MediaPersonPicture = read(send("PUT", "media/people/picture", content = form("name" to name, "file" to file)))

    /** Settings */
    suspend fun mediaSettings(): MediaSettings = read(send("GET", "media/settings"))

    /** The shelves Search shows before anything is typed, kept on disk so they show at once; old ones are fetched again after. */
    suspend fun mediaStarter(): MediaStarter = read(send("GET", "media/starter"))

    /** Reading statistics for the week, month, year or all time. */
    suspend fun mediaStats(range: String? = null): ReadingStats = read(send("GET", "media/stats", listOf("range" to range)))

    /** Body: {"seconds", "day"}. Not logged, like the position. */
    suspend fun mediaTime(uid: String, body: MediaTimeBody): ReadingTime = read(send("POST", "media/items/${uid.encodeURLPathPart()}/time", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Media Tracking */
    suspend fun mediaTracking(uid: String, body: MediaTrackingBody): Uid = read(send("PATCH", "media/items/${uid.encodeURLPathPart()}/tracking", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** This year's reading: seconds read and books finished. */
    suspend fun mediaYear(): MediaYear = read(send("GET", "media/year"))

    /** Move File */
    suspend fun moveFile(body: FileMoveBody, if_match: String? = null): FileItem = read(send("POST", "files/move", content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** An artist's own picture, as the web keeps it, scaled to fit `size` pixels when one is given; 404 when they have none. */
    suspend fun musicArtistPicture(name: String? = null, size: Long? = null): ByteArray = send("GET", "media/music/artists/picture", listOf("name" to name, "size" to size)).body()

    /** Add a song, second step: the checked details go into the file, which moves into the music. */
    suspend fun musicCareAddSong(waiting: String, body: SongAddBody): MusicAddedSong = read(send("POST", "media/music/care/incoming/${waiting.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Albums */
    suspend fun musicCareAlbums(): MusicAlbums = read(send("GET", "media/music/care/albums"))

    /** Apply Loose */
    suspend fun musicCareApplyLoose(track_id: String, body: SongMatchBody): MusicChanged = read(send("POST", "media/music/care/loose/${track_id.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Apply Match */
    suspend fun musicCareApplyMatch(body: SongsReleaseBody): MusicChanged = read(send("POST", "media/music/care/match", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Apply Names */
    suspend fun musicCareApplyNames(body: SongsNamesBody): MusicMoved = read(send("POST", "media/music/care/names", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Artists */
    suspend fun musicCareArtists(): MusicCareArtists = read(send("GET", "media/music/care/artists"))

    /** Change Artists */
    suspend fun musicCareChangeArtists(body: MusicArtistNamesBody): MusicChanged = read(send("POST", "media/music/care/artists", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Genres */
    suspend fun musicCareChangeGenres(body: MusicNamesBody): MusicChanged = read(send("POST", "media/music/care/genres", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Song */
    suspend fun musicCareChangeSong(track_id: String, body: SongBody): MusicChanged = read(send("POST", "media/music/care/songs/${track_id.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Change Songs */
    suspend fun musicCareChangeSongs(body: SongsChangeBody): MusicChanged = read(send("POST", "media/music/care/bulk", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Changes */
    suspend fun musicCareChanges(): MusicChanges = read(send("GET", "media/music/care/changes"))

    /** Drop Song */
    suspend fun musicCareDropSong(waiting: String) { send("POST", "media/music/care/incoming/${waiting.encodeURLPathPart()}/drop") }

    /** Duplicates */
    suspend fun musicCareDuplicates(artist: Boolean? = null, title: Boolean? = null, duration: Boolean? = null): MusicDuplicates = read(send("GET", "media/music/care/duplicates", listOf("artist" to artist, "title" to title, "duration" to duration)))

    /** Empty Bin */
    suspend fun musicCareEmptyBin(): MusicFreed = read(send("POST", "media/music/care/bin/empty"))

    /** Fetch Lyrics */
    suspend fun musicCareFetchLyrics(body: SongsBody): MusicJob = read(send("POST", "media/music/care/fetch-lyrics", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Find Loose */
    suspend fun musicCareFindLoose(track_id: String, sound: Boolean? = null, title: String? = null, artist: String? = null, album: String? = null): MusicFoundSongs = read(send("GET", "media/music/care/loose/${track_id.encodeURLPathPart()}/find", listOf("sound" to sound, "title" to title, "artist" to artist, "album" to album)))

    /** Genres */
    suspend fun musicCareGenres(): MusicCareGenres = read(send("GET", "media/music/care/genres"))

    /** MusicBrainz's candidates for a song recognised by its sound (AcoustID). */
    suspend fun musicCareIdentify(track_id: String): MusicFoundSongs = read(send("GET", "media/music/care/identify/${track_id.encodeURLPathPart()}"))

    /** A round of imports is over: what new songs start in the background (artist countries, loudness) runs once. */
    suspend fun musicCareImportDone() { send("POST", "media/music/care/import/done") }

    /** Import a song: it goes straight into the music with the details it carries, filed by Library care's folder and file name patterns; its details are changed afterwards in Library care. Send the files of a round one after another (two at a time is fine), then call import/done once. */
    suspend fun musicCareImportSong(file: ApiFile): MusicSongImported = read(send("POST", "media/music/care/import", content = form("file" to file)))

    /** Job */
    suspend fun musicCareJob(): MusicJob = read(send("GET", "media/music/care/job"))

    /** Albums kept with their own details, never matched by themselves again; own false makes them matchable again. */
    suspend fun musicCareKeepOwn(body: AlbumsOwnBody): MusicChanged = read(send("POST", "media/music/care/albums/own", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Keep Own Songs */
    suspend fun musicCareKeepOwnSongs(body: SongsOwnBody): MusicChanged = read(send("POST", "media/music/care/loose-own", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Songs not matched on MusicBrainz (Library care, Tags, Songs). */
    suspend fun musicCareLoose(): MusicLooseSongs = read(send("GET", "media/music/care/loose"))

    /** Lyrics */
    suspend fun musicCareLyrics(): MusicCareLyrics = read(send("GET", "media/music/care/lyrics"))

    /** Lyrics Of */
    suspend fun musicCareLyricsOf(track_id: String): MusicWords = read(send("GET", "media/music/care/lyrics/${track_id.encodeURLPathPart()}"))

    /** Lyrics Search */
    suspend fun musicCareLyricsSearch(track_id: String): MusicLyricsResults = read(send("GET", "media/music/care/lyrics/${track_id.encodeURLPathPart()}/search"))

    /** Match */
    suspend fun musicCareMatch(artist: String? = null, album: String? = null, tracks: Long? = null): MusicFoundReleases = read(send("GET", "media/music/care/match", listOf("artist" to artist, "album" to album, "tracks" to tracks)))

    /** Match Albums */
    suspend fun musicCareMatchAlbums(body: AlbumsBody): MusicJob = read(send("POST", "media/music/care/match-albums", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Match Loose */
    suspend fun musicCareMatchLoose(body: SongsMatchBody): MusicJob = read(send("POST", "media/music/care/match-loose", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Match Pairs */
    suspend fun musicCareMatchPairs(body: SongsReleaseBody): MusicPairs = read(send("POST", "media/music/care/match/pairs", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Match Songs */
    suspend fun musicCareMatchSongs(title: String? = null, artist: String? = null, album: String? = null): MusicFoundSongs = read(send("GET", "media/music/care/match-songs", listOf("title" to title, "artist" to artist, "album" to album)))

    /** Names */
    suspend fun musicCareNames(folder: String? = null, file: String? = null): MusicMovePlan = read(send("GET", "media/music/care/names", listOf("folder" to folder, "file" to file)))

    /** Body: {"ids": [...], "language": "jpn"}. Written into the album's files, as a song's Language row does. */
    suspend fun musicCareOriginAlbum(body: SongsLanguageBody): MusicChanged = read(send("POST", "media/music/care/origins/album", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"name": "...", "country": "RO"}. The artist's country, chosen by the user. */
    suspend fun musicCareOriginArtist(body: ArtistCountryBody): MusicKept = read(send("POST", "media/music/care/origins/artist", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** What Sound could not fill in by itself: artists without a country, albums without a language (music_fill.py). */
    suspend fun musicCareOrigins(): MusicOrigins = read(send("GET", "media/music/care/origins"))

    /** Put Back */
    suspend fun musicCarePutBack(body: SongsPutBackBody): MusicChanged = read(send("POST", "media/music/care/wrong-matches/put-back", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Add a song, first step: the file waits aside and its own details come back to be checked. */
    suspend fun musicCareReceiveSong(file: ApiFile): MusicIncoming = read(send("POST", "media/music/care/incoming", content = form("file" to file)))

    /** One MusicBrainz release with its tracks, for Add an album. */
    suspend fun musicCareRelease(release_id: String): MusicRelease = read(send("GET", "media/music/care/release/${release_id.encodeURLPathPart()}"))

    /** Release Cover */
    suspend fun musicCareReleaseCover(release_id: String): ByteArray = send("GET", "media/music/care/release/${release_id.encodeURLPathPart()}/cover").body()

    /** Set Lyrics */
    suspend fun musicCareSetLyrics(track_id: String, body: LyricsBody): MusicTrackId = read(send("POST", "media/music/care/lyrics/${track_id.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Song */
    suspend fun musicCareSong(track_id: String): MusicSong = read(send("GET", "media/music/care/songs/${track_id.encodeURLPathPart()}"))

    /** Summary */
    suspend fun musicCareSummary(): MusicCareSummary = read(send("GET", "media/music/care/summary"))

    /** Trash */
    suspend fun musicCareTrash(body: SongsTrashBody): MusicRemoved = read(send("POST", "media/music/care/trash", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Undo */
    suspend fun musicCareUndo(batch: String): MusicUndone = read(send("POST", "media/music/care/changes/${batch.encodeURLPathPart()}/undo"))

    /** Undo Merge */
    suspend fun musicCareUndoMerge(batch: String): MusicUndone = read(send("POST", "media/music/care/artists/merges/${batch.encodeURLPathPart()}/undo"))

    /** Songs a match made into other songs, with the details they had (Library care, Review). */
    suspend fun musicCareWrongMatches(): MusicWrongMatches = read(send("GET", "media/music/care/wrong-matches"))

    /** Change Playlist */
    suspend fun musicChangePlaylist(uid: String, body: PlaylistBody): Uid = read(send("PATCH", "media/music/playlists/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Cover */
    suspend fun musicCover(track_id: String, size: Long? = null): ByteArray = send("GET", "media/music/tracks/${track_id.encodeURLPathPart()}/cover", listOf("size" to size)).body()

    /** Delete Playlist */
    suspend fun musicDeletePlaylist(uid: String) { send("DELETE", "media/music/playlists/${uid.encodeURLPathPart()}") }

    /** Favourite */
    suspend fun musicFavourite(body: MusicFavouriteBody): MusicPath = read(send("PUT", "media/music/favourites", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The song's own volume correction (ReplayGain, in dB), null when its file says none. */
    suspend fun musicGain(track_id: String): MusicGain = read(send("GET", "media/music/tracks/${track_id.encodeURLPathPart()}/gain"))

    /** Genre List */
    suspend fun musicGenreList(): MusicGenreList = read(send("GET", "media/music/genres"))

    /** A new playlist from an M3U or M3U8 file of any player. */
    suspend fun musicImportPlaylist(file: ApiFile): MusicImported = read(send("POST", "media/music/playlists/import", content = form("file" to file)))

    /** Body: {"on": false}. Whether Japanese, Korean, Chinese and Cyrillic show in Latin letters (web and phone). */
    suspend fun musicLetters(body: MusicSwitchBody): MusicLetters = read(send("PUT", "media/music/letters", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The whole library as Sound in the browser shows it: songs, playlists, collections, favourites and pictures. Sent with an ETag: asked again with If-None-Match, an unchanged library is a short 304. */
    suspend fun musicLibrary(): MusicLibrary = read(send("GET", "media/music/library"))

    /** The words, in Latin letters when Settings say so, with the ones the song has under `original`. `beside` always gives the song's own words, with their Latin letters under `latin`. */
    suspend fun musicLyrics(track_id: String, again: Boolean? = null, beside: Boolean? = null): MusicLyrics = read(send("GET", "media/music/tracks/${track_id.encodeURLPathPart()}/lyrics", listOf("again" to again, "beside" to beside)))

    /** Body: {"on": true}. Whether missing lyrics may be asked of LRCLIB. */
    suspend fun musicLyricsOnline(body: MusicSwitchBody): MusicOnline = read(send("PUT", "media/music/lyrics-online", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Lyrics Online State */
    suspend fun musicLyricsOnlineState(): MusicOnline = read(send("GET", "media/music/lyrics-online"))

    /** New Playlist */
    suspend fun musicNewPlaylist(body: PlaylistBody): Uid = read(send("POST", "media/music/playlists", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"on": false}. Whether an artist with only one song gets a page of their own (web and phone). */
    suspend fun musicOneSongPages(body: MusicSwitchBody): MusicLetters = read(send("PUT", "media/music/one-song-pages", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Picture */
    suspend fun musicPicture(uid: String): ByteArray = send("GET", "media/music/playlists/${uid.encodeURLPathPart()}/picture").body()

    /** The playlist as an M3U file, its paths relative to the music folder. */
    suspend fun musicPlaylistM3u(uid: String): ByteArray = send("GET", "media/music/playlists/${uid.encodeURLPathPart()}/m3u").body()

    /** Playlists */
    suspend fun musicPlaylists(): MusicPlaylists = read(send("GET", "media/music/playlists"))

    /** Plays */
    suspend fun musicPlays(body: MusicPlaysBody): MusicAdded = read(send("POST", "media/music/plays", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Restore Playlist */
    suspend fun musicRestorePlaylist(uid: String): Uid = read(send("POST", "media/music/playlists/${uid.encodeURLPathPart()}/restore"))

    /** Scan */
    suspend fun musicScan(): MusicScan = read(send("POST", "media/music/scan"))

    /** The artist's own picture, kept as artist.jpg in their folder; without a file it is removed. */
    suspend fun musicSetArtistPicture(name: String? = null, file: ApiFile? = null): MusicKept = read(send("PUT", "media/music/artists/picture", content = form("name" to name, "file" to file)))

    /** The genre list songs pick from; null goes back to the built-in one. Songs keep the genres they have. */
    suspend fun musicSetGenreList(body: MusicGenresBody): MusicGenreNames = read(send("PUT", "media/music/genres", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Sends the picture; without a file the picture is removed. */
    suspend fun musicSetPicture(uid: String, file: ApiFile? = null): Uid = read(send("PUT", "media/music/playlists/${uid.encodeURLPathPart()}/picture", content = form("file" to file)))

    /** Stats */
    suspend fun musicStats(range: String? = null): MusicStats = read(send("GET", "media/music/stats", listOf("range" to range)))

    /** Stream */
    suspend fun musicStream(track_id: String): ByteArray = send("GET", "media/music/tracks/${track_id.encodeURLPathPart()}/stream").body()

    /** Tracks */
    suspend fun musicTracks(since: String? = null): MusicTracks = read(send("GET", "media/music/tracks", listOf("since" to since)))

    /** Body: {"path": parent folder, "name": new folder name}. */
    suspend fun newFolder(body: FileNameBody): FileItem = read(send("POST", "files/folder", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"uids": [...]}; the text of up to 100 notes. */
    suspend fun notebookBodies(body: UidsBody): NotebookBodies = read(send("POST", "notebook/bodies", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Image */
    suspend fun notebookImage(image_id: String): ByteArray = send("GET", "notebook/images/${image_id.encodeURLPathPart()}").body()

    /** Index */
    suspend fun notebookIndex(): NotebookIndex = read(send("GET", "notebook/index"))

    /** Every note, entry, contact, task and event a note can point to, with their handles. Sent with an ETag: asked again with If-None-Match, an unchanged list is a short 304. */
    suspend fun notebookLibrary(): NotebookLibrary = read(send("GET", "notebook/library"))

    /** Note titles, glossary terms, contacts, tasks, events and citation handles, for writing and reading Markdown. */
    suspend fun notebookNames(): NotebookNames = read(send("GET", "notebook/names"))

    /** Save Entry */
    suspend fun notebookSaveEntry(uid: String, body: EntryBody): Uid = read(send("PUT", "notebook/entries/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Not logged: the app saves as the user types. */
    suspend fun notebookSaveNote(uid: String, body: NoteBody): NotebookSaved = read(send("PUT", "notebook/notes/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"fields": {...}, "allow_duplicate": false}. 409 names the uid of the source it looks like. */
    suspend fun notebookSaveSource(uid: String, body: SourceBody): NotebookSourceSaved = read(send("PUT", "notebook/sources/${uid.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Source Citation */
    suspend fun notebookSourceCitation(uid: String): CitationForms = read(send("GET", "notebook/sources/${uid.encodeURLPathPart()}/citation"))

    /** Sources */
    suspend fun notebookSources(uid: String, body: NoteSourcesBody): NotebookSources = read(send("PUT", "notebook/notes/${uid.encodeURLPathPart()}/sources", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** A figure's picture as the raw request body; the answer's url is what the note refers to it by. */
    suspend fun notebookUploadImage(body: ByteArray): NotebookImage = read(send("POST", "notebook/images", content = body, kind = ContentType.Application.OctetStream))

    /** Clear */
    suspend fun notificationsClear(): Ok = read(send("POST", "notifications/clear"))

    /** Clear Processes */
    suspend fun notificationsClearProcesses(): Ok = read(send("POST", "notifications/processes/clear"))

    /** Everything */
    suspend fun notificationsEverything(): Notifications = read(send("GET", "notifications"))

    /** Read */
    suspend fun notificationsRead(body: NotificationReadBody): Ok = read(send("POST", "notifications/read", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Notify From App */
    suspend fun notifyFromApp(app: String, body: AppNotificationBody): AppNotified = read(send("POST", "app-notifications/${app.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Organisation */
    suspend fun organisation(): Organisation = read(send("GET", "organisation"))

    /** A phone app says which reminder types it now makes, so phone browsers stop getting them as Web Push. */
    suspend fun phoneCheckin(body: ReminderTypesBody): ReminderSettings = read(send("POST", "reminders/phone", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The episode's audio, fetched from its host by Curo as the player asks (Range passed on, so seeking works); the host never sees the phone. */
    suspend fun podcastAudio(uid: String): ByteArray = send("GET", "feeds/episodes/${uid.encodeURLPathPart()}/audio").body()

    /** The account's name, bio and pictures, plus its theme key, accent hex and interface language so the phone apps can match the web. */
    suspend fun profile(): Profile = read(send("GET", "profile"))

    /** `avatar` or `banner`; the caller sends `v` with the version from /profile to cache it. */
    suspend fun profilePicture(kind: String, v: String? = null): ByteArray = send("GET", "profile/${kind.encodeURLPathPart()}", listOf("v" to v)).body()

    /** Read Book */
    suspend fun readBook(uid: String, hit: Long? = null, section: Long? = null, before: Long? = null, after: Long? = null, edition: String? = null, format: String? = null): BookPassage = read(send("GET", "citations/${uid.encodeURLPathPart()}/book/read", listOf("hit" to hit, "section" to section, "before" to before, "after" to after, "edition" to edition, "format" to format)))

    /** Recent Files */
    suspend fun recentFiles(limit: Long? = null): FileList = read(send("GET", "files/recent", listOf("limit" to limit)))

    /** Refresh Feed */
    suspend fun refreshFeed(uid: String): FeedRefreshed = read(send("POST", "feeds/${uid.encodeURLPathPart()}/refresh"))

    /** How the web is set to remind, for a phone app that makes its reminders itself. */
    suspend fun reminderSettings(): ReminderSettings = read(send("GET", "reminders"))

    /** Rename File */
    suspend fun renameFile(body: FileNameBody, if_match: String? = null): FileItem = read(send("POST", "files/rename", content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** Crashes */
    suspend fun reportCrashes(body: CrashesBody): Written = read(send("POST", "crashes", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Body: {"problems": [{"method", "path", "kind", "reason", "times"}]}, `kind` one of network, timeout, unreadable, token, server, other. Each becomes a line in Settings, Logs. */
    suspend fun reportProblems(body: ProblemsBody): Written = read(send("POST", "problems", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Restore Note Version */
    suspend fun restoreNoteVersion(version_uid: String): NoteRestored = read(send("POST", "note-versions/${version_uid.encodeURLPathPart()}/restore"))

    /** Body: {"text": "..."}; saves a text file under Home that is the user's own (up to 2 MB). With If-Match (the ETag of the read, the file's `modified`), a file that changed since is refused with 409 and the file as it is now. */
    suspend fun saveFile(path: String, body: FileTextBody, if_match: String? = null): FileItem = read(send("PUT", "files/content", listOf("path" to path), content = JSON.encodeToString(body), kind = ContentType.Application.Json, headers = listOf("if-match" to if_match)))

    /** Search */
    suspend fun search(q: String, kinds: List<String>? = null, limit: Long? = null): SearchResults = read(send("GET", "search", listOf("q" to q, "kinds" to kinds, "limit" to limit)))

    /** Search Book */
    suspend fun searchBook(uid: String, q: String, mode: String? = null, edition: String? = null, format: String? = null, limit: Long? = null): BookHits = read(send("GET", "citations/${uid.encodeURLPathPart()}/book/search", listOf("q" to q, "mode" to mode, "edition" to edition, "format" to format, "limit" to limit)))

    /** Search Files */
    suspend fun searchFiles(q: String): FileSearch = read(send("GET", "files/search", listOf("q" to q)))

    /** Version, modules on and API features: an app that needs something newer says "update your server". */
    suspend fun server(): ServerInfo = read(send("GET", "server"))

    /** Where the scroll reader was left in an episode, as the share scrolled (0 to 1). */
    suspend fun setFeedItemPlace(uid: String, body: FeedPlaceBody): FeedPlace = read(send("POST", "feeds/items/${uid.encodeURLPathPart()}/place", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Set Habit Day */
    suspend fun setHabitDay(uid: String, day: String, body: HabitDayBody): HabitDetail = read(send("PUT", "habits/${uid.encodeURLPathPart()}/days/${day.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The player reports where it is, every few seconds while playing, on pause and at the end; past three quarters it is heard. */
    suspend fun setPodcastPlace(uid: String, body: PodcastPlaceBody): PodcastEpisode = read(send("POST", "feeds/episodes/${uid.encodeURLPathPart()}/place", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Takes a folder a paired device offers: as a library kind (music, calibre, pineart...) or, with `volume`, as a volume. */
    suspend fun syncAcceptFolder(body: SyncFolderBody): SyncFolder = read(send("POST", "sync/folders", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Sync Answer Trip */
    suspend fun syncAnswerTrip(folder_id: String, answer: String): SyncAnswered = read(send("POST", "sync/trips/${folder_id.encodeURLPathPart()}/${answer.encodeURLPathPart()}"))

    /** Sync Bin */
    suspend fun syncBin(folder_id: String): SyncBin = read(send("GET", "sync/bin", listOf("folder_id" to folder_id)))

    /** A fresh challenge, only for a computer on the list (X-Curo-Computer). */
    suspend fun syncChallenge(): SyncChallenge = read(send("GET", "sync/challenge"))

    /** The computer's own fuse asked and got "Yes, remove": the server's fuse lets exactly these paths through (sync_fuse.expect). */
    suspend fun syncExpect(body: SyncExpectBody): SyncExpected = read(send("POST", "sync/expect", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Home network only: this server's proof for a nonce, so a computer knows the home address is the server it asked through the domain before it sends the password there. */
    suspend fun syncHello(nonce: String? = null): SyncHello = read(send("GET", "sync/hello", listOf("nonce" to nonce)))

    /** Shares a volume made on another computer with this one (FS-15); it then adds the folder wherever it likes. */
    suspend fun syncJoinVolume(folder_id: String, body: SyncJoinBody): SyncVolume = read(send("POST", "sync/volumes/${folder_id.encodeURLPathPart()}/join", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Disconnect on the computer: off the list, its API connection and its Syncthing device gone, as Remove in Settings does. */
    suspend fun syncLeave(): SyncLeft = read(send("POST", "sync/leave"))

    /** Home network only, with the one-time code from Settings, Connections and the account password. A refusal, for whatever reason, is the answer of any API address (`_refuse`), so it says nothing about why. Asked through the public address with the right code and password, it answers 409 not_home with where the server is at home (sync_computers.directions). */
    suspend fun syncPairComputer(body: SyncPairBody): SyncComputerPaired = read(send("POST", "sync/pair", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Sync Pair Device */
    suspend fun syncPairDevice(body: SyncDeviceBody): SyncPaired = read(send("POST", "sync/devices", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** A new name made on a computer that has the volume reaches the server and the other devices (FS-14). */
    suspend fun syncRenameVolume(folder_id: String, body: SyncVolumeNameBody): SyncVolume = read(send("POST", "sync/volumes/${folder_id.encodeURLPathPart()}/rename", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Sync Restore Bin */
    suspend fun syncRestoreBin(body: SyncRestoreBody): SyncRestored = read(send("POST", "sync/bin/restore", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** This computer's ed25519 key for reading Music, Books and Films over SSH, in place of any earlier one. From then on it leaves the Syncthing folders that brought them (its files stay); older desktops that never sent a key keep those. */
    suspend fun syncRsyncKey(body: SyncRsyncKeyBody): SyncRsyncKeyed = read(send("POST", "sync/rsync/key", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Each mirror's files, bytes and newest change: what a run should bring, and how much it may delete before it stops to ask. */
    suspend fun syncRsyncStatus(): SyncMirrors = read(send("GET", "sync/rsync"))

    /** Shares the server's Music, Books, Notes, Videos, Pineart or Photos folder, or with kind "home" α, with a paired device. */
    suspend fun syncShare(body: SyncShareBody): SyncShared = read(send("POST", "sync/share", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Starts the server's Syncthing; it stays on, as the switch in Settings does. */
    suspend fun syncStart(): SyncRunning = read(send("POST", "sync/start"))

    /** Sync Status */
    suspend fun syncStatus(): SyncStatus = read(send("GET", "sync"))

    /** The paused folders shared with the calling computer (not the others'). */
    suspend fun syncTrips(): SyncTrips = read(send("GET", "sync/trips"))

    /** The volumes on the server: this computer's own, and with the volumes folder allowed (lock 5), those made elsewhere. */
    suspend fun syncVolumes(): SyncVolumes = read(send("GET", "sync/volumes"))

    /** One class; `month` (YYYY-MM) picks the lessons listed, this month by default. */
    suspend fun teachingCourse(uid: String, month: String? = null): TeachingCourseDetail = read(send("GET", "teaching/courses/${uid.encodeURLPathPart()}", listOf("month" to month)))

    /** Overview */
    suspend fun teachingOverview(): TeachingOverview = read(send("GET", "teaching"))

    /** Plans */
    suspend fun teachingPlans(q: String? = null, tag: String? = null): TeachingPlans = read(send("GET", "teaching/plans", listOf("q" to q, "tag" to tag)))

    /** Worksheets */
    suspend fun teachingWorksheets(): TeachingWorksheets = read(send("GET", "teaching/worksheets"))

    /** Sleep and leisure time as set on the web, for the phone's own reminders and its calendar. */
    suspend fun timeBlocks(): TimeBlocks = read(send("GET", "time-blocks"))

    /** Ends the presented token: an app that signed its admin in with Curo needs it no longer (canon 23). */
    suspend fun tokenEnd(): Ok = read(send("DELETE", "token"))

    /** What the presented token may do: the apps beside the hub (Captures) ask this for a phone's token (canon 23). */
    suspend fun tokenInfo(): TokenInfo = read(send("GET", "token"))

    /** Trash */
    suspend fun trash(): FileTrash = read(send("GET", "files/trash"))

    /** Permanently removes one item from the trash. */
    suspend fun trashPurge(id: String) { send("DELETE", "files/trash", listOf("id" to id)) }

    /** Trash Restore */
    suspend fun trashRestore(body: TrashBody): FileItem = read(send("POST", "files/trash/restore", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** The next class, and the next exam, deadline or homework, for a card on the phone. Each is null when there is none, and all three are without a current semester. */
    suspend fun universityNext(): UniversityNext = read(send("GET", "university/next"))

    /** University Overview */
    suspend fun universityOverview(semester_uid: String? = null): UniversityOverview = read(send("GET", "university", listOf("semester_uid" to semester_uid)))

    /** Update Source */
    suspend fun updateSource(ref: String, body: SourceBody): Source = read(send("PATCH", "sources/${ref.encodeURLPathPart()}", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Multipart: `path` is the folder, `file` the content; `conflict` (keep_both, replace, skip) says what to do when the name is taken. */
    suspend fun uploadFile(file: ApiFile, path: String? = null, conflict: String? = null): FileUploaded = read(send("POST", "files/upload", content = form("path" to path, "conflict" to conflict, "file" to file)))

    /** The playable copy; `original=true` sends the file as it is, for a player that opens MKV and other containers itself. */
    suspend fun videoFile(video_id: String, original: Boolean? = null): ByteArray = send("GET", "media/videos/${video_id.encodeURLPathPart()}/file", listOf("original" to original)).body()

    /** One */
    suspend fun videoItem(video_id: String): VideoDetail = read(send("GET", "media/videos/${video_id.encodeURLPathPart()}"))

    /** Every film and episode, or only those of one Library entry; `entry` on each item is its entry's uid or "". Sent with an ETag: asked again with If-None-Match, an unchanged list is a short 304. */
    suspend fun videoList(entry: String? = null): VideoList = read(send("GET", "media/videos", listOf("entry" to entry)))

    /** {"position", "duration"} in seconds, or {"watched": true|false}. Playing to the end marks the Library entry on. */
    suspend fun videoPlace(video_id: String, body: VideoPlaceBody): Video = read(send("PUT", "media/videos/${video_id.encodeURLPathPart()}/place", content = JSON.encodeToString(body), kind = ContentType.Application.Json))

    /** Poster */
    suspend fun videoPoster(video_id: String): ByteArray = send("GET", "media/videos/${video_id.encodeURLPathPart()}/poster").body()

    /** Starts repackaging a file the phone cannot play as it is; answers its state (ready, running or why it failed). */
    suspend fun videoPrepare(video_id: String): VideoState = read(send("POST", "media/videos/${video_id.encodeURLPathPart()}/prepare"))

    /** Subtitles */
    suspend fun videoSubtitles(which: String, video_id: String): ByteArray = send("GET", "media/videos/${video_id.encodeURLPathPart()}/subtitles/${which.encodeURLPathPart()}").body()
}
