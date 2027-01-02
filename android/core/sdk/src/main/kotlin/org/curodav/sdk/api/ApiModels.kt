// Written by scripts/build_api_clients.py from api/openapi.json. Change the server's routes and models, not this file.
// Every field of an answer has a default, so an older server's still reads; in a ...Body, null is not sent. canon: 23. Spheres and the ecosystem
@file:Suppress("PropertyName", "ConstructorParameterNaming")

package org.curodav.sdk.api

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject

@Serializable
data class Account(
    val uid: String = "",
    val name: String = "",
    val short: String = "",
    val type: String = "",
    val currency: String = "",
    val balance: Long = 0,
    val opening_balance: Long = 0,
    val opening_date: String = "",
    val closed: Boolean = false,
)

@Serializable
data class AlbumsBody(
    val albums: List<List<String>>? = null,
)

@Serializable
data class AlbumsOwnBody(
    val albums: List<List<String>>,
    val own: Boolean? = null,
)

@Serializable
data class AllocationTask(
    val uid: String = "",
    val title: String = "",
    val done: Boolean = false,
)

/** An app's item as the hub knows it. `item` is the app's own id for it; `uid` the hub's. */
@Serializable
data class AppLink(
    val uid: String = "",
    val app: String = "",
    val kind: String = "",
    val item: String = "",
    val title: String = "",
    val url: String = "",
    val day: String = "",
    val space: String = "",
    val tags: List<String> = emptyList(),
    val created_at: String = "",
    val updated_at: String = "",
)

/** An app's item in the hub's links registry. On a change, `tags` and `space` left out keep what is stored. */
@Serializable
data class AppLinkBody(
    val title: String,
    val url: String,
    val day: String? = null,
    val tags: List<String>? = null,
    val space: String? = null,
)

@Serializable
data class AppLinkGone(
    val gone: Boolean = false,
)

@Serializable
data class AppLinkItemBody(
    val title: String,
    val url: String,
    val day: String? = null,
    val tags: List<String>? = null,
    val space: String? = null,
    val kind: String,
    val item: String,
)

@Serializable
data class AppLinkKeyBody(
    val kind: String,
    val item: String,
)

/** `next` is the cursor of the page after this one, "" at the end. */
@Serializable
data class AppLinkPage(
    val items: List<AppLink> = emptyList(),
    val next: String = "",
)

@Serializable
data class AppLinkRefused(
    val kind: String = "",
    val item: String = "",
    val error: String = "",
    val message: String = "",
)

/** Up to 500 links to keep and 500 to forget, of the app in the address. */
@Serializable
data class AppLinksBody(
    val items: List<AppLinkItemBody>? = null,
    val gone: List<AppLinkKeyBody>? = null,
)

@Serializable
data class AppLinksKept(
    val kept: Long = 0,
    val gone: Long = 0,
    val refused: List<AppLinkRefused> = emptyList(),
)

/** A bell notification from the app in the address. The key is the app's own: told twice, it is stored once. */
@Serializable
data class AppNotificationBody(
    val key: String,
    val kind: String,
    val title: String,
    val body: String? = null,
    val url: String? = null,
)

/** `told` is false when the app's key was told before. */
@Serializable
data class AppNotified(
    val told: Boolean = false,
)

/** One app of the hub's "All apps": `href` is a path on the hub, `icon` a kit icon name. */
@Serializable
data class AppTile(
    val key: String = "",
    val name: String = "",
    val icon: String = "",
    val href: String = "",
)

@Serializable
data class AppTileGroup(
    val title: String = "",
    val apps: List<AppTile> = emptyList(),
)

/** Every app that is on, under the headings of the sidebar's "All apps", for the apps that run on their own (Captures). */
@Serializable
data class Apps(
    val groups: List<AppTileGroup> = emptyList(),
)

@Serializable
data class ArtBinned(
    val uid: String = "",
    val title: String = "",
    val deleted_at: String = "",
    val version: String = "",
    val width: Long = 0,
    val height: Long = 0,
    val color: String = "",
)

/** `items` are uids of pictures. An automatic board (this day, a busy keyword) has no `query` and no `match_mode`. `cover` is empty for a board without pictures. */
@Serializable
data class ArtBoard(
    val uid: String = "",
    val name: String = "",
    val description: String = "",
    val automatic: Boolean = false,
    val by_hand: Boolean = false,
    val cover: String = "",
    val sub_tags: List<String> = emptyList(),
    val items: List<String> = emptyList(),
    val query: List<String> = emptyList(),
    val match_mode: String = "",
)

@Serializable
data class ArtBoardBody(
    val name: String? = null,
    val description: String? = null,
    val dynamic: Boolean? = null,
    val match_mode: String? = null,
    val cover: String? = null,
    val query: List<String>? = null,
    val sub_tags: List<String>? = null,
)

@Serializable
data class ArtBoardItemsBody(
    val add: List<String>? = null,
    val remove: List<String>? = null,
    val order: List<String>? = null,
)

@Serializable
data class ArtBulkBody(
    val uids: List<String>? = null,
    val add: List<String>? = null,
    val remove: List<String>? = null,
    val board: String? = null,
    val delete: Boolean? = null,
)

@Serializable
data class ArtCategory(
    val name: String = "",
    val color: String = "",
    val icon: String = "",
    val links_enabled: Boolean = false,
    val collections: List<String> = emptyList(),
)

@Serializable
data class ArtCategoryBody(
    val name: String? = null,
    val color: String? = null,
    val icon: String? = null,
    val links_enabled: Boolean? = null,
    val collections: List<String>? = null,
)

/** `synced` is when Pineart was last imported, empty when never. Asked with `since=<cursor>` (feature changes.since), `items` holds only the pictures new or changed since, `removed` the uids of those gone, and `partial` is true; the rest is always whole, and a cursor that cannot be served gets every picture with `partial` false. */
@Serializable
data class ArtCollection(
    val items: List<ArtItem> = emptyList(),
    val boards: List<ArtBoard> = emptyList(),
    val synced: String = "",
    val keywords: List<ArtKeyword> = emptyList(),
    val categories: List<ArtCategory> = emptyList(),
    val links: List<ArtLink> = emptyList(),
    val profile: ArtProfile = ArtProfile(),
    val trash: List<ArtBinned> = emptyList(),
    val cursor: String = "",
    val collections: List<ArtCollectionView> = emptyList(),
    val partial: Boolean = false,
    val removed: List<String> = emptyList(),
)

@Serializable
data class ArtCollectionBody(
    val name: String? = null,
    val groups: List<String>? = null,
    val keywords: List<String>? = null,
    val position: Long? = null,
)

/** A collection (collections.py): the pictures with a keyword of one of its `groups` or one of its own `keywords`; Photos (`pictures`) also has the photos with camera details, NSFW (`nsfw`) the sensitive pictures. A `built_in` one cannot be deleted. */
@Serializable
data class ArtCollectionView(
    val uid: String = "",
    val name: String = "",
    val built_in: Boolean = false,
    val groups: List<String> = emptyList(),
    val keywords: List<String> = emptyList(),
)

@Serializable
data class ArtCropBody(
    val box: List<Double>,
    val target: String? = null,
    val board: String? = null,
    val width: Long? = null,
    val show: Boolean? = null,
)

/** `shown` is the uid of the version shown, the picture's own when none was chosen; `width`, `height`, `filesize` and `version` are that file's. `versions` starts with the picture itself and is empty when it has no other. */
@Serializable
data class ArtItem(
    val uid: String = "",
    val title: String = "",
    val description: String = "",
    val source_url: String = "",
    val width: Long = 0,
    val height: Long = 0,
    val color: String = "",
    val added_at: String = "",
    val version: String = "",
    val tags: List<String> = emptyList(),
    val filesize: Long = 0,
    val shown: String = "",
    val versions: List<ArtVersion> = emptyList(),
    val taken_at: String = "",
    val camera: String = "",
    val place: String = "",
)

@Serializable
data class ArtItemBody(
    val title: String? = null,
    val description: String? = null,
    val source_url: String? = null,
    val variant_label: String? = null,
    val tags: List<String>? = null,
)

@Serializable
data class ArtKeyword(
    val name: String = "",
    val color: String = "",
    val category: String = "",
    val sensitive: Boolean = false,
    val link_url: String = "",
    val icon: String = "",
    val collections: List<String> = emptyList(),
)

@Serializable
data class ArtKeywordBody(
    val name: String? = null,
    val color: String? = null,
    val category: String? = null,
    val link_url: String? = null,
    val icon: String? = null,
    val sensitive: Boolean? = null,
    val collections: List<String>? = null,
)

/** `cover` is the uid of a picture, empty when the link has none. */
@Serializable
data class ArtLink(
    val uid: String = "",
    val title: String = "",
    val url: String = "",
    val description: String = "",
    val group_name: String = "",
    val icon: String = "",
    val cover: String = "",
    val keywords: List<String> = emptyList(),
    val nsfw: Boolean = false,
)

@Serializable
data class ArtMergeBody(
    val into: String,
)

/** The name as it is kept, which may differ from the one sent. */
@Serializable
data class ArtName(
    val name: String = "",
)

/** Pairs of picture uids. */
@Serializable
data class ArtNearDuplicates(
    val pairs: List<List<String>> = emptyList(),
)

/** `avatar` and `banner` are picture uids for artImage, empty when there is none. */
@Serializable
data class ArtProfile(
    val display_name: String = "",
    val description: String = "",
    val avatar: String = "",
    val banner: String = "",
)

@Serializable
data class ArtProfileBody(
    val display_name: String? = null,
    val description: String? = null,
)

/** Uids of pictures, the closest first. */
@Serializable
data class ArtRelated(
    val items: List<String> = emptyList(),
)

/** `new` is false for a picture that was already kept. */
@Serializable
data class ArtSaved(
    val uid: String = "",
    val new: Boolean = false,
    val similar: List<String> = emptyList(),
)

@Serializable
data class ArtShownBody(
    val version: String? = null,
)

/** One file of a picture that has several. `version` changes with the file; `label` is the user's own name for it. */
@Serializable
data class ArtVersion(
    val uid: String = "",
    val width: Long = 0,
    val height: Long = 0,
    val filesize: Long = 0,
    val label: String = "",
    val version: String = "",
)

@Serializable
data class ArticlesRuleBody(
    val on: Boolean? = null,
    val pages: Long? = null,
)

@Serializable
data class ArtistCountryBody(
    val name: String,
    val country: String,
)

@Serializable
data class AuthorBody(
    val family: String? = null,
    val given: String? = null,
)

@Serializable
data class BookBookmark(
    val uid: String = "",
    val section: Long = 0,
    val cfi: String = "",
    val label: String = "",
    val fraction: Double = 0.0,
    val created_at: String = "",
)

/** A book in chapters lists them in `items`; one in pages has `note` instead. `toc` is the book's own contents, nested by `level`. `kind`: chapters, pages. */
@Serializable
data class BookContents(
    val format: String = "",
    val kind: String = "",
    val sections: Long = 0,
    val passages: Long = 0,
    val note: String = "",
    val items: List<BookSection> = emptyList(),
    val truncated: Boolean = false,
    val toc: List<BookTocEntry> = emptyList(),
)

@Serializable
data class BookHighlight(
    val uid: String = "",
    val section: Long = 0,
    val cfi: String = "",
    val quote: String = "",
    val note: String = "",
    val color: String = "",
    val created_at: String = "",
)

@Serializable
data class BookHit(
    val section: Long = 0,
    val title: String = "",
    val page: Long? = null,
    val hit: Long = 0,
    val snippet: String = "",
)

/** `mode`: words, phrase, regex. */
@Serializable
data class BookHits(
    val format: String = "",
    val passages: Long = 0,
    val mode: String = "",
    val hits: List<BookHit> = emptyList(),
)

/** `next_hit` is where to read on, left out at the end of the book. */
@Serializable
data class BookPassage(
    val from: BookPlace = BookPlace(),
    val text: String = "",
    val first_hit: Long = 0,
    val last_hit: Long = 0,
    val next_hit: Long = 0,
)

/** `page` is null for a book without pages. */
@Serializable
data class BookPlace(
    val section: Long = 0,
    val title: String = "",
    val page: Long? = null,
)

@Serializable
data class BookReading(
    val position: ReadingPlace? = null,
    val highlights: List<BookHighlight> = emptyList(),
    val bookmarks: List<BookBookmark> = emptyList(),
)

/** `title` is the book's own name for the section where its contents give one (else the heading or file name); `level` its depth. */
@Serializable
data class BookSection(
    val section: Long = 0,
    val title: String = "",
    val passages: Long = 0,
    val level: Long = 0,
)

/** An entry of the book's own contents (EPUB nav or toc.ncx, PDF outline): read_book with `section`, starting `fraction_in_section` of the way in (0 at its top). */
@Serializable
data class BookTocEntry(
    val title: String = "",
    val level: Long = 0,
    val section: Long = 0,
    val fraction_in_section: Double = 0.0,
)

@Serializable
data class BookmarkBody(
    val section: Double? = null,
    val fraction: Double? = null,
    val cfi: String? = null,
    val label: String? = null,
    val uid: String? = null,
)

@Serializable
data class BooksBody(
    val books: List<String>? = null,
)

/** `note` says why there is nothing, or is "". `genres` are those the lists can be narrowed to. */
@Serializable
data class BrowseLists(
    val sections: List<MediaFoundSection> = emptyList(),
    val note: String = "",
    val genres: List<String> = emptyList(),
)

/** A task or an event that is gone. */
@Serializable
data class CalendarDeleted(
    val uid: String = "",
    val deleted: Boolean = false,
)

@Serializable
data class CareRunBody(
    val uids: List<String>? = null,
)

@Serializable
data class CareSkipBody(
    val keys: List<String>? = null,
    val skip: Boolean? = null,
)

/** Asked with `since=<cursor>` (feature changes.since), `items` holds only the entries new or changed since, `removed` the uids of those gone, and `partial` is true; a cursor that cannot be served gets every entry with `partial` false. */
@Serializable
data class Catalogue(
    val items: List<CatalogueEntry> = emptyList(),
    val cursor: String = "",
    val partial: Boolean = false,
    val removed: List<String> = emptyList(),
)

/** `score` is 0 to 100 whatever the scale. `read_fraction` is 0 to 1, null when it was never opened. `cover` changes with the picture. */
@Serializable
data class CatalogueEntry(
    val uid: String = "",
    val type: String = "",
    val kind_name: String = "",
    val verb: String = "",
    val unit: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val series: String = "",
    val volume: String = "",
    val tags: List<String> = emptyList(),
    val genres: List<String> = emptyList(),
    val status: String = "",
    val progress: Long = 0,
    val progress_total: Long = 0,
    val score: Double? = null,
    val cover: String = "",
    val added_at: String = "",
    val updated_at: String = "",
    val started_on: String = "",
    val finished_on: String = "",
    val files: List<MediaFile> = emptyList(),
    val read_fraction: Double? = null,
    val read_at: String? = null,
)

/** `key` is a space's or tag's name, `<app>/<kind>/<item>` of a link, or the uid of a task or event. `area`: space, tag, link, task, event. `action`: set, gone. */
@Serializable
data class Change(
    val seq: Long = 0,
    val at: String = "",
    val area: String = "",
    val key: String = "",
    val action: String = "",
)

/** `reset`: the cursor was missing or too old, so read everything once and go on from `cursor`. `more`: ask again at once. */
@Serializable
data class Changes(
    val cursor: String = "",
    val reset: Boolean = false,
    val more: Boolean = false,
    val items: List<Change> = emptyList(),
)

/** `handle` is what a note cites it by, "" until it was cited. */
@Serializable
data class Citation(
    val uid: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val editors: String = "",
    val year: String = "",
    val container_title: String = "",
    val publisher: String = "",
    val place: String = "",
    val edition: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val doi: String = "",
    val isbn: String = "",
    val issn: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val keywords: List<String> = emptyList(),
    val note: String = "",
    val created_at: String? = null,
    val updated_at: String? = null,
    val display: String = "",
    val url_in_app: String = "",
    val cited_work: Boolean = false,
    val media: CitationTracking = CitationTracking(),
    val handle: String = "",
)

@Serializable
data class CitationAuthor(
    val family: String = "",
    val given: String = "",
)

@Serializable
data class CitationDetail(
    val uid: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val editors: String = "",
    val year: String = "",
    val container_title: String = "",
    val publisher: String = "",
    val place: String = "",
    val edition: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val doi: String = "",
    val isbn: String = "",
    val issn: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val keywords: List<String> = emptyList(),
    val note: String = "",
    val created_at: String? = null,
    val updated_at: String? = null,
    val display: String = "",
    val url_in_app: String = "",
    val cited_work: Boolean = false,
    val media: CitationTrackingDetail = CitationTrackingDetail(),
    val handles: List<String> = emptyList(),
    val editions: List<CitationEdition> = emptyList(),
    val notes: List<NoteLink> = emptyList(),
)

@Serializable
data class CitationEdition(
    val uid: String = "",
    val year: String = "",
    val publisher: String = "",
    val place: String = "",
    val edition: String = "",
    val isbn: String = "",
    val doi: String = "",
    val url: String = "",
    val file_label: String = "",
)

/** A source written in the user's style. The page goes in place of {page}, `chapter_prefix` and the chapter in place of {locator}. */
@Serializable
data class CitationForms(
    val style: String = "",
    val reference: String = "",
    val reference_html: String = "",
    val footnote: String = "",
    val footnote_html: String = "",
    val page_template: String = "",
    val page_template_html: String = "",
    val chapter_template: String = "",
    val chapter_template_html: String = "",
    val chapter_prefix: String = "",
)

/** `next` is the cursor of the page after this one, "" at the end. */
@Serializable
data class CitationPage(
    val items: List<Citation> = emptyList(),
    val next: String = "",
    val total: Long = 0,
)

/** `rating` is in the user's scale, which `rating_scale` names. `progress` counts `unit`s. */
@Serializable
data class CitationTracking(
    val kind: String = "",
    val verb: String = "",
    val unit: String = "",
    val status: String? = null,
    val status_label: String? = null,
    val progress: Long = 0,
    val progress_total: Long = 0,
    val season: Long = 0,
    val repeats: Long = 0,
    val started_on: String? = null,
    val finished_on: String? = null,
    val rating: Double? = null,
    val rating_scale: String = "",
)

/** `criteria` holds the ratings by the criterion's name. */
@Serializable
data class CitationTrackingDetail(
    val kind: String = "",
    val verb: String = "",
    val unit: String = "",
    val status: String? = null,
    val status_label: String? = null,
    val progress: Long = 0,
    val progress_total: Long = 0,
    val season: Long = 0,
    val repeats: Long = 0,
    val started_on: String? = null,
    val finished_on: String? = null,
    val rating: Double? = null,
    val rating_scale: String = "",
    val criteria: Map<String, Double> = emptyMap(),
    val summary: String = "",
)

/** What is being read or watched now, on hold, planned, and finished lately. */
@Serializable
data class CitationsNow(
    val current: List<TrackedCitation> = emptyList(),
    val paused: List<TrackedCitation> = emptyList(),
    val planned: List<TrackedCitation> = emptyList(),
    val finished: List<TrackedCitation> = emptyList(),
)

/** `title` is honorary (Dr). `org` is the organisation's name and `org_uid` its own contact, if any. `birthday` is YYYY-MM-DD, or --MM-DD without a year. `photo_version` is "" without a photo. `kind`: person, org. */
@Serializable
data class Contact(
    val uid: String = "",
    val kind: String = "",
    val org_uid: String = "",
    val full_name: String = "",
    val pseudonym: String = "",
    val title: String = "",
    val role: String = "",
    val org: String = "",
    val phones: List<ContactValue> = emptyList(),
    val emails: List<ContactValue> = emptyList(),
    val websites: List<ContactWebsite> = emptyList(),
    val addresses: List<ContactAddress> = emptyList(),
    val birthday: String = "",
    val notes: String = "",
    val photo_version: String = "",
    val archived: Boolean = false,
    val updated_at: String = "",
)

@Serializable
data class ContactAddress(
    val type: String = "",
    val po_box: String = "",
    val extended: String = "",
    val street: String = "",
    val city: String = "",
    val region: String = "",
    val postal_code: String = "",
    val country: String = "",
)

@Serializable
data class ContactAddressBody(
    val type: String? = null,
    val po_box: String? = null,
    val extended: String? = null,
    val street: String? = null,
    val city: String? = null,
    val region: String? = null,
    val postal_code: String? = null,
    val country: String? = null,
)

/** `kind`: person, org. */
@Serializable
data class ContactBody(
    val full_name: String? = null,
    val pseudonym: String? = null,
    val title: String? = null,
    val role: String? = null,
    val org: String? = null,
    val kind: String? = null,
    val notes: String? = null,
    val birthday: String? = null,
    val phones: List<ContactValueBody>? = null,
    val emails: List<ContactValueBody>? = null,
    val websites: List<ContactUrlBody>? = null,
    val addresses: List<ContactAddressBody>? = null,
)

/** The uid of what was deleted. */
@Serializable
data class ContactDeleted(
    val deleted: String = "",
)

@Serializable
data class ContactUrlBody(
    val type: String? = null,
    val url: String? = null,
)

/** A phone number or an email address. */
@Serializable
data class ContactValue(
    val type: String = "",
    val value: String = "",
)

@Serializable
data class ContactValueBody(
    val type: String? = null,
    val value: String? = null,
)

@Serializable
data class ContactWebsite(
    val type: String = "",
    val url: String = "",
)

@Serializable
data class Contacts(
    val items: List<Contact> = emptyList(),
)

@Serializable
data class CrashBody(
    val app: String,
    val trace: String,
    val version: String? = null,
    val device: String? = null,
    val at: String? = null,
)

@Serializable
data class CrashesBody(
    val reports: List<CrashBody>,
)

@Serializable
data class DocumentBody(
    val format: String? = null,
    val together: String? = null,
    val doc_class: String? = null,
    val lang: String? = null,
    val notes: String? = null,
    val citations: String? = null,
    val sides: String? = null,
    val bibliography: String? = null,
    val theme: String? = null,
    val cover: String? = null,
    val colophon: String? = null,
    val endnotes: String? = null,
    val notenumbers: String? = null,
    val sources: List<String>? = null,
    val title: String? = null,
    val text: String? = null,
    val `class`: String? = null,
    val recipe: String? = null,
)

@Serializable
data class DocumentChecks(
    val problems: List<DocumentProblem> = emptyList(),
    val words: Long = 0,
    val minutes: Long = 0,
    val pages: Long = 0,
)

/** The values each choice can have. */
@Serializable
data class DocumentChoices(
    val format: List<String> = emptyList(),
    val together: List<String> = emptyList(),
    val doc_class: List<String> = emptyList(),
    val lang: List<String> = emptyList(),
    val notes: List<String> = emptyList(),
    val citations: List<String> = emptyList(),
    val sides: List<String> = emptyList(),
    val bibliography: List<String> = emptyList(),
    val theme: List<String> = emptyList(),
    val cover: List<String> = emptyList(),
    val colophon: List<String> = emptyList(),
    val endnotes: List<String> = emptyList(),
    val notenumbers: List<String> = emptyList(),
)

/** The choices of a document; `documentsOptions` lists what each may be. */
@Serializable
data class DocumentChoicesBody(
    val format: String? = null,
    val together: String? = null,
    val doc_class: String? = null,
    val lang: String? = null,
    val notes: String? = null,
    val citations: String? = null,
    val sides: String? = null,
    val bibliography: String? = null,
    val theme: String? = null,
    val cover: String? = null,
    val colophon: String? = null,
    val endnotes: String? = null,
    val notenumbers: String? = null,
)

/** What a new document starts from. Switches are "1" and "0". */
@Serializable
data class DocumentDefaults(
    val format: String = "",
    val together: String = "",
    val doc_class: String = "",
    val lang: String = "",
    val notes: String = "",
    val citations: String = "",
    val sides: String = "",
    val bibliography: String = "",
    val theme: String = "",
    val cover: String = "",
    val colophon: String = "",
    val endnotes: String = "",
    val notenumbers: String = "",
)

@Serializable
data class DocumentDefaultsAnswer(
    val defaults: DocumentDefaults = DocumentDefaults(),
)

/** The name of a theme, or the path of a recipe. */
@Serializable
data class DocumentDeleted(
    val deleted: String = "",
)

/** The user's details that covers, colophons, letters and signatures print; empty where not given. */
@Serializable
data class DocumentFront(
    val author: String = "",
    val organization: String = "",
    val department: String = "",
    val role: String = "",
    val contact: String = "",
    val version: String = "",
    val status: String = "",
    val location: String = "",
    val copyright: String = "",
    val docid: String = "",
    val address: String = "",
    val phone: String = "",
    val email: String = "",
    val logo: String = "",
    val signature: String = "",
)

@Serializable
data class DocumentFrontAnswer(
    val front: DocumentFront = DocumentFront(),
)

@Serializable
data class DocumentFrontBody(
    val author: String? = null,
    val organization: String? = null,
    val department: String? = null,
    val role: String? = null,
    val contact: String? = null,
    val version: String? = null,
    val status: String? = null,
    val location: String? = null,
    val copyright: String? = null,
    val docid: String? = null,
    val address: String? = null,
    val phone: String? = null,
    val email: String? = null,
    val logo: String? = null,
    val signature: String? = null,
)

/** `file` is the path in Files once done; `finished_at` is empty until the build ends. `checks` is null for a document of the designer. `state`: queued, running, done, failed. */
@Serializable
data class DocumentJob(
    val id: String = "",
    val state: String = "",
    val error: String = "",
    val file: String = "",
    val source: String = "",
    val created_at: String = "",
    val finished_at: String = "",
    val spec: DocumentSpec = DocumentSpec(),
    val checks: DocumentChecks? = null,
)

@Serializable
data class DocumentJobs(
    val builds: List<DocumentJob> = emptyList(),
)

@Serializable
data class DocumentOptions(
    val options: DocumentChoices = DocumentChoices(),
    val defaults: DocumentDefaults = DocumentDefaults(),
    val themes: List<DocumentTheme> = emptyList(),
    val front: DocumentFront = DocumentFront(),
    val source_forms: List<String> = emptyList(),
    val text_form: String = "",
)

/** `note` is the title of the note it is in, empty for a source or a citation. `kind`: source, empty, heading, caption, link, map, citation. */
@Serializable
data class DocumentProblem(
    val kind: String = "",
    val note: String = "",
    val message: String = "",
)

/** `spec` is the recipe's file as it stands: a DocumentSpec when saved here, perhaps only part of one when written by hand. */
@Serializable
data class DocumentRecipe(
    val name: String = "",
    val path: String = "",
    val spec: JsonObject = JsonObject(emptyMap()),
)

@Serializable
data class DocumentRecipes(
    val recipes: List<DocumentRecipe> = emptyList(),
)

/** What a build makes. One made from notes has `sources` and the choices; one of the designer has `document`, its file, with `variant` or `exam` when the answers or every variant are printed. Switches are "1" and "0". */
@Serializable
data class DocumentSpec(
    val title: String = "",
    val doc_class: String = "",
    val sources: List<String> = emptyList(),
    val lang: String = "",
    val notes: String = "",
    val citations: String = "",
    val sides: String = "",
    val together: String = "",
    val bibliography: String = "",
    val theme: String = "",
    val cover: String = "",
    val colophon: String = "",
    val endnotes: String = "",
    val notenumbers: String = "",
    val document: String = "",
    val variant: String = "",
    val exam: String = "",
)

@Serializable
data class DocumentSpecBody(
    val format: String? = null,
    val together: String? = null,
    val doc_class: String? = null,
    val lang: String? = null,
    val notes: String? = null,
    val citations: String? = null,
    val sides: String? = null,
    val bibliography: String? = null,
    val theme: String? = null,
    val cover: String? = null,
    val colophon: String? = null,
    val endnotes: String? = null,
    val notenumbers: String? = null,
    val sources: List<String>? = null,
    val title: String? = null,
    val text: String? = null,
    val `class`: String? = null,
)

@Serializable
data class DocumentTheme(
    val key: String = "",
    val name: String = "",
    val built_in: Boolean = false,
    val colors: DocumentThemeColors = DocumentThemeColors(),
)

@Serializable
data class DocumentThemeBody(
    val colors: Map<String, String>? = null,
    val base: String? = null,
)

@Serializable
data class DocumentThemeColors(
    val ink: String = "",
    val muted: String = "",
    val rule: String = "",
    val accent: String = "",
    val example: String = "",
    val remark: String = "",
    val warning: String = "",
    val source: String = "",
)

@Serializable
data class DocumentThemeSaved(
    val name: String = "",
    val colors: DocumentThemeColors = DocumentThemeColors(),
)

@Serializable
data class DoublesRuleBody(
    val kind: Boolean? = null,
    val author: Boolean? = null,
    val volume: Boolean? = null,
)

@Serializable
data class EditionsBody(
    val editions: List<String>? = null,
)

/** An empty object. Not called Nothing in the contract: the phones' Kotlin has a Nothing of its own. */
@Serializable
class EmptyAnswer

@Serializable
data class Entries(
    val items: List<Entry> = emptyList(),
)

@Serializable
data class EntriesBody(
    val entries: List<String>? = null,
)

@Serializable
data class Entry(
    val uid: String = "",
    val name: String = "",
    val kind: String = "",
    val subject: String? = null,
    val aliases: List<String> = emptyList(),
    val url: String = "",
)

@Serializable
data class EntryBody(
    val name: String? = null,
    val kind: String? = null,
    val subject: String? = null,
    val aliases: List<String>? = null,
    val definition: String? = null,
    val sections: List<EntrySectionBody>? = null,
)

@Serializable
data class EntryDetail(
    val uid: String = "",
    val name: String = "",
    val kind: String = "",
    val subject: String? = null,
    val aliases: List<String> = emptyList(),
    val url: String = "",
    val definition: String = "",
    val sections: List<EntrySection> = emptyList(),
    val wiki_note_uid: String? = null,
    val updated_at: String? = null,
)

/** `fields` are the names of the texts an entry of the kind has beside its definition. */
@Serializable
data class EntryKind(
    val name: String = "",
    val icon: String = "",
    val color: String = "",
    val fields: List<String> = emptyList(),
)

@Serializable
data class EntryKinds(
    val items: List<EntryKind> = emptyList(),
)

@Serializable
data class EntrySection(
    val title: String = "",
    val text: String = "",
)

@Serializable
data class EntrySectionBody(
    val title: String? = null,
    val text: String? = null,
    val body: String? = null,
)

/** `entries` is how many are filed under it. */
@Serializable
data class EntrySubject(
    val name: String = "",
    val color: String = "",
    val entries: Long = 0,
)

@Serializable
data class EntrySubjects(
    val items: List<EntrySubject> = emptyList(),
)

/** `series_uid` is null for an event that does not repeat, `recurrence` its series' rule (an RRULE). `reminders` are minutes before the start, 0 at the start; an event with none is not told. `locked_series` is true for a University class or exam, whose dates follow the course sheet: it takes no new rule and no change to later or all dates (`source` is then "university"). */
@Serializable
data class Event(
    val uid: String = "",
    val title: String = "",
    val description: String = "",
    val status: String = "",
    val start_at: String? = null,
    val end_at: String? = null,
    val all_day: Boolean = false,
    val location: String = "",
    val series_uid: String? = null,
    val space: String? = null,
    val tags: List<String> = emptyList(),
    val updated_at: String? = null,
    val url: String = "",
    val reminders: List<Long> = emptyList(),
    val recurrence: String? = null,
    val locked_series: Boolean = false,
    val source: String? = null,
)

@Serializable
data class EventBody(
    val title: String? = null,
    val description: String? = null,
    val start_at: String? = null,
    val end_at: String? = null,
    val all_day: Boolean? = null,
    val location: String? = null,
    val meeting_url: String? = null,
    val tags: List<String>? = null,
    val recurrence: String? = null,
    val reminders: List<Long>? = null,
    val expected_updated: String? = null,
)

/** `current` is the event as it is now; null for another reason (`message` says which). */
@Serializable
data class EventChanged(
    val error: String = "",
    val message: String = "",
    val current: Event? = null,
)

/** The 409 of a change made from an older copy. */
@Serializable
data class EventConflict(
    val detail: EventChanged = EventChanged(),
)

/** `next` is the cursor of the page after this one, "" at the end. */
@Serializable
data class EventPage(
    val items: List<Event> = emptyList(),
    val next: String = "",
)

/** `importance`: high, medium, low. `shape_pick`: empty, articles, pictures, episodes, videos, posts. `every_pick`: 0, 15, 60, 180, 720, 1440. */
@Serializable
data class FeedBody(
    val title: String? = null,
    val keyword: String? = null,
    val importance: String? = null,
    val keep_limit: Long? = null,
    val pinned: Boolean? = null,
    val shape_pick: String? = null,
    val every_pick: Long? = null,
)

/** A collection (feature feeds.collections): the feeds picked by hand (`sources`) and those its keywords bring (`by_keyword`, not already picked), and how many articles in it still call (`new`: unread and not yet opened). Collections are changed on the web. */
@Serializable
data class FeedCollection(
    val uid: String = "",
    val name: String = "",
    val icon: String = "",
    val keywords: List<String> = emptyList(),
    val kinds: List<String> = emptyList(),
    val sources: List<String> = emptyList(),
    val by_keyword: List<String> = emptyList(),
    val new: Long = 0,
)

@Serializable
data class FeedCollections(
    val items: List<FeedCollection> = emptyList(),
)

/** The uid of what was deleted. */
@Serializable
data class FeedDeleted(
    val deleted: String = "",
)

/** An episode for the scroll reader (feature feeds.kinds): its pictures, the episodes before and after it in its feed ("" at either end) and the place it was left, as the share scrolled (0 to 1). Asking for it starts its pictures coming into Curo. */
@Serializable
data class FeedEpisode(
    val uid: String = "",
    val pictures: Long = 0,
    val previous: String = "",
    val next: String = "",
    val place: Double = 0.0,
)

/** `skipped` says for each feed that was not added why. */
@Serializable
data class FeedImported(
    val added: Long = 0,
    val skipped: List<String> = emptyList(),
)

/** An article; `source` is the uid of its feed. `seen`: opened, so it no longer calls for attention (no dot, not counted), yet it stays unread until marked read (Curocast's one rule, István 2026-12-26). `importance`: high, medium, low. `shape`: articles, pictures, episodes, videos, posts, podcast. */
@Serializable
data class FeedItem(
    val uid: String = "",
    val source: String = "",
    val source_title: String = "",
    val keyword: String = "",
    val importance: String = "",
    val title: String = "",
    val link: String = "",
    val author: String = "",
    val published: String = "",
    val summary: String = "",
    val read: Boolean = false,
    val seen: Boolean = false,
    val starred: Boolean = false,
    val shape: String = "",
    val pictures: Long = 0,
    val has_text: Boolean = false,
    val blocks: List<JsonElement> = emptyList(),
)

@Serializable
data class FeedItemBody(
    val read: Boolean? = null,
    val seen: Boolean? = null,
    val starred: Boolean? = null,
)

/** `next` is what `before` takes for the page after this one, empty at the end. */
@Serializable
data class FeedItems(
    val items: List<FeedItem> = emptyList(),
    val next: String = "",
)

/** `cover` is the uid of a picture, empty when the link has none; linkCover sends it. */
@Serializable
data class FeedLink(
    val uid: String = "",
    val url: String = "",
    val title: String = "",
    val keywords: List<String> = emptyList(),
    val note: String = "",
    val summary: String = "",
    val created_at: String = "",
    val updated_at: String = "",
    val cover: String = "",
    val position: Long = 0,
)

@Serializable
data class FeedLinks(
    val items: List<FeedLink> = emptyList(),
)

@Serializable
data class FeedMarked(
    val marked: Long = 0,
)

@Serializable
data class FeedPlace(
    val place: Double = 0.0,
)

@Serializable
data class FeedPlaceBody(
    val fraction: Double,
)

@Serializable
data class FeedReadBody(
    val source: String? = null,
    val before: String? = null,
)

/** `added` is how many articles are new. `importance`: high, medium, low. `shape`: articles, pictures, episodes, videos, posts, podcast. */
@Serializable
data class FeedRefreshed(
    val uid: String = "",
    val url: String = "",
    val site_url: String = "",
    val title: String = "",
    val keyword: String = "",
    val importance: String = "",
    val keep_limit: Long = 0,
    val last_fetch: String = "",
    val failures: Long = 0,
    val last_error: String = "",
    val unread: Long = 0,
    val shape: String = "",
    val shape_pick: String = "",
    val pinned: Boolean = false,
    val every_pick: Long = 0,
    val has_picture: Boolean = false,
    val added: Long = 0,
)

/** `last_fetch` is empty before the first refresh; `last_error` is empty when the last one went well, `failures` counts those in a row. `importance`: high, medium, low. `shape`: articles, pictures, episodes, videos, posts, podcast. */
@Serializable
data class FeedSource(
    val uid: String = "",
    val url: String = "",
    val site_url: String = "",
    val title: String = "",
    val keyword: String = "",
    val importance: String = "",
    val keep_limit: Long = 0,
    val last_fetch: String = "",
    val failures: Long = 0,
    val last_error: String = "",
    val unread: Long = 0,
    val shape: String = "",
    val shape_pick: String = "",
    val pinned: Boolean = false,
    val every_pick: Long = 0,
    val has_picture: Boolean = false,
)

@Serializable
data class FeedSources(
    val items: List<FeedSource> = emptyList(),
)

/** The whole text of an article (feature feeds.kinds). `blocks` is a safe tree, never markup: a node is a string or [tag, {attributes}, [children]] with the tags p, h2, h3, h4, blockquote, ul, ol, li, pre, code, em, strong, a (href), br, hr, figure, figcaption, img ({"n": the picture's number for feedItemPicture, "alt"}), sup, sub, s, table, thead, tbody, tr, td, th (colspan), dl, dt, dd. `from`: "feed" (its own text), "page" (the page, fetched once because the feed sends an excerpt), or "" (only the summary). `shape`: articles, pictures, episodes, videos, posts, podcast. */
@Serializable
data class FeedText(
    val uid: String = "",
    val shape: String = "",
    val from: String = "",
    val blocks: List<JsonElement> = emptyList(),
    val words: Long = 0,
)

/** `trash_id` restores it. */
@Serializable
data class FileBinned(
    val trash_id: String = "",
)

/** `current` is the file or folder as it is now; null for another reason (`message` says which). */
@Serializable
data class FileChanged(
    val error: String = "",
    val message: String = "",
    val current: FileItem? = null,
)

/** The 409 of a change made from an older copy. */
@Serializable
data class FileConflict(
    val detail: FileChanged = FileChanged(),
)

@Serializable
data class FileFolder(
    val path: String = "",
    val can_add: Boolean = false,
    val can_add_folder: Boolean = false,
    val items: List<FileItem> = emptyList(),
)

/** `origin` is the path it was deleted from; it and `deleted` are "" when not known. `type`: folder, file. */
@Serializable
data class FileInTrash(
    val id: String = "",
    val name: String = "",
    val type: String = "",
    val size: Long = 0,
    val deleted: String = "",
    val origin: String = "",
)

/** `size` is 0 for a folder. `kind`: own is the user's, managed and generated are kept by Curo. `type`: folder, file. `kind`: own, managed, generated, protected. */
@Serializable
data class FileItem(
    val name: String = "",
    val path: String = "",
    val type: String = "",
    val size: Long = 0,
    val modified: String = "",
    val kind: String = "",
    val can_change: Boolean = false,
)

@Serializable
data class FileList(
    val items: List<FileItem> = emptyList(),
)

@Serializable
data class FileMoveBody(
    val path: String,
    val to: String,
    val expected_updated: String? = null,
)

@Serializable
data class FileNameBody(
    val path: String,
    val name: String,
    val expected_updated: String? = null,
)

/** `modified` is what /files/content sends as the ETag: give it as If-Match to save. */
@Serializable
data class FileNote(
    val path: String = "",
    val volume: String = "",
    val modified: String = "",
    val size: Long = 0,
)

@Serializable
data class FileNotes(
    val volumes: List<FileVolume> = emptyList(),
    val items: List<FileNote> = emptyList(),
)

@Serializable
data class FileSearch(
    val query: String = "",
    val items: List<FileItem> = emptyList(),
)

@Serializable
data class FileTextBody(
    val text: String,
    val expected_updated: String? = null,
)

@Serializable
data class FileTrash(
    val items: List<FileInTrash> = emptyList(),
)

/** The file as FileItem gives it. Only `name` comes with `skipped` (the name was taken) or `imported` (what the app that owns the folder made of it, in words). `type`: folder, file. `kind`: own, managed, generated, protected. */
@Serializable
data class FileUploaded(
    val name: String = "",
    val path: String = "",
    val type: String = "",
    val size: Long = 0,
    val modified: String = "",
    val kind: String = "",
    val can_change: Boolean = false,
    val skipped: Boolean = false,
    val imported: String = "",
)

/** α or a volume: its Syncthing folder id, its name, and its folder's path in the file tree. */
@Serializable
data class FileVolume(
    val id: String = "",
    val name: String = "",
    val path: String = "",
)

@Serializable
data class FinanceOverview(
    val currency: String = "",
    val today: String = "",
    val accounts: List<Account> = emptyList(),
    val tags: List<MoneyTag> = emptyList(),
    val limits: List<MonthlyLimit> = emptyList(),
    val scheduled: List<JsonElement> = emptyList(),
)

/** `target` is the amount that keeps a day. Streaks count `streak_unit`s. `completion_rate` is 0 to 1 and `strength` 0 to 100, null before any day counted. An `is_avoid` habit logs relapses. `week` is the calendar week of `today`. */
@Serializable
data class Habit(
    val uid: String = "",
    val title: String = "",
    val is_quantity: Boolean = false,
    val target: Double = 0.0,
    val unit: String = "",
    val today: String = "",
    val today_value: Double = 0.0,
    val done_today: Boolean = false,
    val partial_today: Boolean = false,
    val current_streak: Long = 0,
    val longest_streak: Long = 0,
    val streak_unit: String = "",
    val completion_rate: Double? = null,
    val strength: Long? = null,
    val due_today: Boolean = false,
    val period_done: Long = 0,
    val period_target: Long = 0,
    val is_period: Boolean = false,
    val is_avoid: Boolean = false,
    val relapsed_today: Boolean = false,
    val paused_today: Boolean = false,
    val paused_until: String? = null,
    val recurrence_label: String = "",
    val icon: String? = null,
    val color: String? = null,
    val reminder_time: String? = null,
    val tags: List<String> = emptyList(),
    val week: List<HabitWeekDay> = emptyList(),
)

@Serializable
data class HabitBody(
    val title: String? = null,
    val description: String? = null,
    val repeat: HabitRepeatBody? = null,
    val target: Double? = null,
    val unit: String? = null,
    val avoid: Boolean? = null,
    val icon: String? = null,
    val color: String? = null,
    val reminder_time: String? = null,
    val tags: List<String>? = null,
    val archived: Boolean? = null,
)

@Serializable
data class HabitDay(
    val date: String = "",
    val value: Double = 0.0,
    val note: String = "",
)

@Serializable
data class HabitDayBody(
    val value: Double? = null,
    val note: String? = null,
)

/** `days` is every logged day, oldest first. */
@Serializable
data class HabitDetail(
    val uid: String = "",
    val title: String = "",
    val is_quantity: Boolean = false,
    val target: Double = 0.0,
    val unit: String = "",
    val today: String = "",
    val today_value: Double = 0.0,
    val done_today: Boolean = false,
    val partial_today: Boolean = false,
    val current_streak: Long = 0,
    val longest_streak: Long = 0,
    val streak_unit: String = "",
    val completion_rate: Double? = null,
    val strength: Long? = null,
    val due_today: Boolean = false,
    val period_done: Long = 0,
    val period_target: Long = 0,
    val is_period: Boolean = false,
    val is_avoid: Boolean = false,
    val relapsed_today: Boolean = false,
    val paused_today: Boolean = false,
    val paused_until: String? = null,
    val recurrence_label: String = "",
    val icon: String? = null,
    val color: String? = null,
    val reminder_time: String? = null,
    val tags: List<String> = emptyList(),
    val week: List<HabitWeekDay> = emptyList(),
    val days: List<HabitDay> = emptyList(),
)

@Serializable
data class HabitList(
    val items: List<Habit> = emptyList(),
)

@Serializable
data class HabitPauseBody(
    val end: String,
    val start: String? = null,
)

/** `every`: day, days, week, month. */
@Serializable
data class HabitRepeatBody(
    val every: String,
    val days: List<String>? = null,
    val times: Long? = null,
)

/** The habit as HabitDetail gives it; one that is archived answers with `uid` and `archived` alone. */
@Serializable
data class HabitSaved(
    val uid: String = "",
    val archived: Boolean = false,
    val title: String = "",
    val is_quantity: Boolean = false,
    val target: Double = 0.0,
    val unit: String = "",
    val today: String = "",
    val today_value: Double = 0.0,
    val done_today: Boolean = false,
    val partial_today: Boolean = false,
    val current_streak: Long = 0,
    val longest_streak: Long = 0,
    val streak_unit: String = "",
    val completion_rate: Double? = null,
    val strength: Long? = null,
    val due_today: Boolean = false,
    val period_done: Long = 0,
    val period_target: Long = 0,
    val is_period: Boolean = false,
    val is_avoid: Boolean = false,
    val relapsed_today: Boolean = false,
    val paused_today: Boolean = false,
    val paused_until: String? = null,
    val recurrence_label: String = "",
    val icon: String? = null,
    val color: String? = null,
    val reminder_time: String? = null,
    val tags: List<String> = emptyList(),
    val week: List<HabitWeekDay> = emptyList(),
    val days: List<HabitDay> = emptyList(),
)

/** `off_day`: nothing is due, by the habit's schedule, a pause or a holiday. */
@Serializable
data class HabitWeekDay(
    val date: String = "",
    val value: Double = 0.0,
    val done: Boolean = false,
    val partial: Boolean = false,
    val off_day: Boolean = false,
    val future: Boolean = false,
)

@Serializable
data class HighlightBody(
    val section: Double? = null,
    val quote: String,
    val note: String? = null,
    val cfi: String? = null,
    val color: String? = null,
    val uid: String? = null,
)

@Serializable
data class HighlightChangeBody(
    val note: String? = null,
    val color: String? = null,
)

@Serializable
data class LimitGone(
    val tag: String = "",
)

@Serializable
data class LinkBody(
    val url: String? = null,
    val title: String? = null,
    val note: String? = null,
    val keywords: List<String>? = null,
)

/** `%s` in `url` takes the word. */
@Serializable
data class LookupSource(
    val name: String = "",
    val url: String = "",
)

@Serializable
data class LookupSources(
    val items: List<LookupSource> = emptyList(),
)

@Serializable
data class LyricsBody(
    val text: String? = null,
)

@Serializable
data class MakeArticlesBody(
    val uids: List<String>,
    val kind: String? = null,
)

@Serializable
data class MangaChapterBody(
    val token: String,
    val folders: List<String>? = null,
)

@Serializable
data class MangaFolderBody(
    val chapters: List<MangaChapterBody>,
    val details: String? = null,
    val cover: String? = null,
    val into: String? = null,
)

@Serializable
data class MediaAddBody(
    val chosen: MediaFoundBody? = null,
    val kind: String? = null,
    val status: String? = null,
    val token: String? = null,
    val folder: MangaFolderBody? = null,
)

/** `file` comes with a film or an episode sent as a file; the counts with a manga folder. `same`: that very file was there already, and nothing was added. */
@Serializable
data class MediaAdded(
    val uid: String = "",
    val file: String = "",
    val same: Boolean = false,
    val chapters: Long = 0,
    val added: Long = 0,
    val moved: Long = 0,
    val volumes: Long = 0,
    val placed: Long = 0,
)

/** `change` is the uid to undo it with, "" when nothing was written. */
@Serializable
data class MediaApplied(
    val applied: Long = 0,
    val change: String = "",
)

/** Library care's rule (off by default): a book shorter than `pages` counts as an article. */
@Serializable
data class MediaArticlesRule(
    val on: Boolean = false,
    val pages: Long = 0,
)

/** `sure`: the names differ only in accents, case, dots or order, and the whole-library run merges them by itself. */
@Serializable
data class MediaAuthorGroup(
    val names: List<MediaAuthorSpelling> = emptyList(),
    val sure: Boolean = false,
)

@Serializable
data class MediaAuthorGroups(
    val items: List<MediaAuthorGroup> = emptyList(),
)

@Serializable
data class MediaAuthorName(
    val family: String = "",
    val given: String = "",
)

@Serializable
data class MediaAuthorSpelling(
    val name: String = "",
    val entries: Long = 0,
)

/** `edition` comes with a gone one, `want` (the folder its details give) with a moved one; `uid` is "" for a new one. `kind`: new, gone, moved. */
@Serializable
data class MediaCareFile(
    val kind: String = "",
    val uid: String = "",
    val book: String = "",
    val edition: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val path: String = "",
    val want: String = "",
)

@Serializable
data class MediaCareFileCounts(
    val new: Long = 0,
    val gone: Long = 0,
    val moved: Long = 0,
)

@Serializable
data class MediaCareFiles(
    val items: List<MediaCareFile> = emptyList(),
)

/** The run in the background, or the last one; `message` says how it ended; `queued`: another run waits its turn. */
@Serializable
data class MediaCareJob(
    val running: Boolean = false,
    val name: String = "",
    val done: Long = 0,
    val total: Long = 0,
    val note: String = "",
    val message: String = "",
    val queued: Boolean = false,
)

/** What the last run skipped: `at` is when it ran. */
@Serializable
data class MediaCareLastSkipped(
    val at: String = "",
    val items: List<MediaCareSkippedItem> = emptyList(),
)

/** Review in one call: the figures, the proposals not skipped, the book files to look at and the run. */
@Serializable
data class MediaCareOverview(
    val total: Long = 0,
    val complete: Long = 0,
    val without_cover: Long = 0,
    val without_genres: Long = 0,
    val duplicates: Long = 0,
    val lookable: Long = 0,
    val files: MediaCareFileCounts = MediaCareFileCounts(),
    val proposals: List<MediaCareProposal> = emptyList(),
    val skipped: Long = 0,
    val job: MediaCareJob = MediaCareJob(),
    val last_skipped: MediaCareLastSkipped = MediaCareLastSkipped(),
)

/** One thing to say yes or no to. `kind` details: found details for one entry (`uid`, `fields`, `now`, `why` it is not sure); authors: spellings of one author (`names`, most used first); duplicate: entries that look doubled (`entries`). `key` skips it. `kind`: details, authors, duplicate. */
@Serializable
data class MediaCareProposal(
    val key: String = "",
    val kind: String = "",
    val uid: String = "",
    val title: String = "",
    val type: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val source: String = "",
    val match: String = "",
    val why: String = "",
    val cover: Boolean = false,
    val fields: MediaProposedFields? = null,
    val now: MediaCareProposalNow? = null,
    val names: List<MediaAuthorSpelling> = emptyList(),
    val sure: Boolean = false,
    val entries: List<MediaDuplicate> = emptyList(),
)

/** What the entry has now, for each detail the proposal would fill. */
@Serializable
data class MediaCareProposalNow(
    val authors: List<String> = emptyList(),
    val year: String = "",
    val publisher: String = "",
    val isbn: String = "",
    val summary: String = "",
    val genres: List<String> = emptyList(),
    val cover_url: String = "",
)

/** An entry the last run could not look up, and why (the source asked to slow down, could not be reached...). */
@Serializable
data class MediaCareSkippedItem(
    val uid: String = "",
    val title: String = "",
    val why: String = "",
)

/** A run of Library care. `undoes` is the uid of the change this one took back, or "". */
@Serializable
data class MediaChange(
    val uid: String = "",
    val at: String = "",
    val source: String = "",
    val tool: String = "",
    val summary: String = "",
    val undone_at: String? = null,
    val undoes: String = "",
    val token_name: String = "",
)

@Serializable
data class MediaChanges(
    val items: List<MediaChange> = emptyList(),
)

/** `rules` is null for a hand-picked one. `picture` is the address of its own picture, or "". `part` is the player it belongs to (read, finn, game), or "" for Curotrack's own. */
@Serializable
data class MediaCollection(
    val uid: String = "",
    val name: String = "",
    val description: String = "",
    val icon: String = "",
    val part: String = "",
    val rules: MediaCollectionRules? = null,
    val entries: List<String> = emptyList(),
    val picture: String = "",
    val created_at: String = "",
)

@Serializable
data class MediaCollectionAdded(
    val uid: String = "",
    val added: Long = 0,
)

@Serializable
data class MediaCollectionBody(
    val name: String? = null,
    val description: String? = null,
    val icon: String? = null,
    val rules: MediaRulesBody? = null,
    val entries: List<String>? = null,
    val part: String? = null,
)

/** Only the rules that are set. `view`: books, comics or shows; `status`: a status key, or none for no status; `order`: added, title, year, rating or recent. */
@Serializable
data class MediaCollectionRules(
    val view: String = "",
    val kinds: List<String> = emptyList(),
    val genre: String = "",
    val tag: String = "",
    val status: String = "",
    val author: String = "",
    val year_from: Long = 0,
    val year_to: Long = 0,
    val score_from: Long = 0,
    val order: String = "",
    val limit: Long = 0,
)

/** The rating criteria (`kinds` empty: graded for every kind) and the kinds they can be for. */
@Serializable
data class MediaCriteria(
    val criteria: List<MediaCriterionHeld> = emptyList(),
    val kinds: List<MediaKindName> = emptyList(),
)

/** One criterion of the entry's kind and its grade in the library's scale (null: not graded). */
@Serializable
data class MediaCriterion(
    val uid: String = "",
    val name: String = "",
    val weight: Double = 0.0,
    val value: Double? = null,
)

/** A rating criterion: what is left out keeps its value. */
@Serializable
data class MediaCriterionBody(
    val name: String? = null,
    val weight: Double? = null,
    val kinds: List<String>? = null,
)

@Serializable
data class MediaCriterionHeld(
    val uid: String = "",
    val name: String = "",
    val weight: Double = 0.0,
    val kinds: List<String> = emptyList(),
    val graded: Long = 0,
)

@Serializable
data class MediaDeleted(
    val uid: String = "",
    val binned: Long = 0,
)

@Serializable
data class MediaDetailsBody(
    val title: String? = null,
    val authors: List<AuthorBody>? = null,
    val year: Long? = null,
    val series: String? = null,
    val volume: String? = null,
    val publisher: String? = null,
    val isbn: String? = null,
    val summary: String? = null,
    val keywords: List<String>? = null,
    val genres: List<String>? = null,
    val started_on: String? = null,
    val finished_on: String? = null,
    val type: String? = null,
    val container_title: String? = null,
    val issue: String? = null,
    val pages: String? = null,
    val doi: String? = null,
)

@Serializable
data class MediaDismissed(
    val left: Long = 0,
)

/** `binned`: files of the others that went to the Explorer's Bin. */
@Serializable
data class MediaDoublesMerged(
    val kept: String = "",
    val merged: Long = 0,
    val binned: Long = 0,
)

/** What counts as a double besides the same title: the same kind, a shared author, the same volume. */
@Serializable
data class MediaDoublesRule(
    val kind: Boolean = false,
    val author: Boolean = false,
    val volume: Boolean = false,
)

@Serializable
data class MediaDuplicate(
    val uid: String = "",
    val title: String = "",
    val type: String = "",
    val year: String = "",
    val authors: List<String> = emptyList(),
    val status: String = "",
    val files: Long = 0,
)

@Serializable
data class MediaDuplicateGroup(
    val entries: List<MediaDuplicate> = emptyList(),
)

@Serializable
data class MediaDuplicates(
    val items: List<MediaDuplicateGroup> = emptyList(),
    val rule: MediaDoublesRule = MediaDoublesRule(),
)

/** `reference` is HTML. */
@Serializable
data class MediaEntry(
    val uid: String = "",
    val summary: String = "",
    val publisher: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val series: String = "",
    val volume: String = "",
    val isbn: String = "",
    val keywords: List<String> = emptyList(),
    val genres: List<String> = emptyList(),
    val url: String = "",
    val started_on: String = "",
    val finished_on: String = "",
    val rating: MediaRating = MediaRating(),
    val videos: List<Video> = emptyList(),
    val reference: String = "",
    val own_cover: Boolean = false,
    val own_details: Boolean = false,
    val seasons: List<MediaSeason> = emptyList(),
    val subtitle: String = "",
    val edition: String = "",
    val pages: String = "",
    val place: String = "",
    val container_title: String = "",
    val issue: String = "",
    val doi: String = "",
    val editors: String = "",
    val added: String = "",
    val editions: Long = 0,
)

@Serializable
data class MediaFile(
    val edition: String = "",
    val format: String = "",
    val path: String = "",
    val size: Long = 0,
)

/** The first words of the entry's book and a title read from them; `read_from` is the file's format, or "ocr" for a scan's searchable copy; all empty without a readable file. */
@Serializable
data class MediaFirstWords(
    val words: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val read_from: String = "",
)

@Serializable
data class MediaForgotten(
    val forgotten: Long = 0,
)

/** A work a source knows. `total` counts its pages, chapters or episodes, 0 when unknown; `in_library` is the uid of the entry the library holds for it, or "". */
@Serializable
data class MediaFound(
    val provider: String = "",
    val id: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<MediaAuthorName> = emptyList(),
    val year: String = "",
    val publisher: String = "",
    val isbn: String = "",
    val doi: String = "",
    val container_title: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val url: String = "",
    val total: Long = 0,
    val summary: String = "",
    val cover_url: String = "",
    val type: String = "",
    val genres: List<String> = emptyList(),
    val in_library: String = "",
)

/** A search or browse result as the API gave it, or at least a title. */
@Serializable
data class MediaFoundBody(
    val title: String? = null,
    val type: String? = null,
    val provider: String? = null,
    val id: String? = null,
    val authors: List<AuthorBody>? = null,
    val year: Long? = null,
    val publisher: String? = null,
    val isbn: String? = null,
    val url: String? = null,
    val summary: String? = null,
    val genres: List<String>? = null,
    val total: Long? = null,
    val cover_url: String? = null,
    val subtitle: String? = null,
    val doi: String? = null,
    val container_title: String? = null,
    val volume: String? = null,
    val issue: String? = null,
    val pages: String? = null,
    val in_library: String? = null,
)

/** `failed`: the kinds whose source did not answer. */
@Serializable
data class MediaFoundByKind(
    val sections: List<MediaFoundSection> = emptyList(),
    val failed: List<String> = emptyList(),
)

/** `note` says why there is nothing, or is "". */
@Serializable
data class MediaFoundList(
    val items: List<MediaFound> = emptyList(),
    val note: String = "",
)

@Serializable
data class MediaFoundSection(
    val key: String = "",
    val title: String = "",
    val items: List<MediaFound> = emptyList(),
)

/** A file kept aside until Add. All but `token` and `name` is what it says about itself, left out for one file of a manga folder; `kind` is book, manga, film or tv; `season` and `episode` come with a video only. */
@Serializable
data class MediaIncoming(
    val token: String = "",
    val name: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val kind: String = "",
    val season: Long = 0,
    val episode: Long = 0,
    val total: Long = 0,
    val doi: String = "",
    val container_title: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val summary: String = "",
)

@Serializable
data class MediaIncomingDropped(
    val token: String = "",
)

@Serializable
data class MediaJoinBody(
    val uids: List<String>? = null,
)

/** `change` undoes the join (Library care's Undo): the entries come back with their tracking, the show as it was. */
@Serializable
data class MediaJoined(
    val uid: String = "",
    val seasons: List<MediaSeason> = emptyList(),
    val status: String = "",
    val progress: Long = 0,
    val progress_total: Long = 0,
    val rating: MediaRating = MediaRating(),
    val change: String = "",
    val joined: Long = 0,
    val binned: Long = 0,
)

@Serializable
data class MediaKindName(
    val key: String = "",
    val name: String = "",
)

@Serializable
data class MediaLacking(
    val uid: String = "",
    val title: String = "",
    val type: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val genres: List<String> = emptyList(),
    val lacks: List<String> = emptyList(),
    val own: Boolean = false,
)

@Serializable
data class MediaLibrary(
    val items: List<MediaLibraryEntry> = emptyList(),
    val words: MediaWords = MediaWords(),
    val scale: MediaScale = MediaScale(),
    val genres: List<String> = emptyList(),
    val collections: List<MediaCollection> = emptyList(),
    val lists: MediaListPrefs = MediaListPrefs(),
    val one_entry_pages: Boolean = false,
    val people_pictures: Map<String, String> = emptyMap(),
)

/** `score` is 0 to 100 whatever the scale. `screen` is null without videos on the server. `read_fraction` is 0 to 1. */
@Serializable
data class MediaLibraryEntry(
    val uid: String = "",
    val type: String = "",
    val kind_name: String = "",
    val verb: String = "",
    val unit: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val year: String = "",
    val series: String = "",
    val volume: String = "",
    val tags: List<String> = emptyList(),
    val genres: List<String> = emptyList(),
    val status: String = "",
    val score: Double? = null,
    val cover: String = "",
    val added_at: String = "",
    val updated_at: String = "",
    val started_on: String = "",
    val finished_on: String = "",
    val files: List<MediaFile> = emptyList(),
    val read_fraction: Double? = null,
    val read_at: String? = null,
    val readable: Boolean = false,
    val screen: MediaScreen? = null,
    val progress: Long = 0,
    val progress_total: Long = 0,
    val season_now: MediaSeasonNow? = null,
    val seasons: List<MediaSeasonBrief> = emptyList(),
)

/** Curotrack's built-in collections, one per kind: those hidden, those shown while empty, their order; and how each collection (a kind, c:<uid>, or * for every one) shows: view, sort, status groups and table columns (DL-5). */
@Serializable
data class MediaListPrefs(
    val hidden: List<String> = emptyList(),
    val pinned: List<String> = emptyList(),
    val order: List<String> = emptyList(),
    val views: Map<String, String> = emptyMap(),
    val orders: Map<String, String> = emptyMap(),
    val groups: Map<String, String> = emptyMap(),
    val columns: Map<String, List<String>> = emptyMap(),
)

@Serializable
data class MediaListPrefsBody(
    val hidden: List<String>? = null,
    val pinned: List<String>? = null,
    val order: List<String>? = null,
    val views: Map<String, String?>? = null,
    val orders: Map<String, String?>? = null,
    val groups: Map<String, String?>? = null,
    val columns: Map<String, List<String>?>? = null,
)

/** `failures`: the items a source gave no answer for, and why; `nothing_found`: answered, but nothing to propose, and why; `films`: what film lookups use and need, when films were looked up. */
@Serializable
data class MediaLookedUp(
    val found: Long = 0,
    val looked: Long = 0,
    val failed: Long = 0,
    val failures: List<MediaCareSkippedItem> = emptyList(),
    val nothing_found: List<MediaCareSkippedItem> = emptyList(),
    val films: String = "",
)

@Serializable
data class MediaMadeArticles(
    val moved: Long = 0,
    val change_uid: String = "",
)

@Serializable
data class MediaMarkBody(
    val status: String? = null,
    val rating: Double? = null,
    val criteria: Map<String, Double?>? = null,
    val automatic: Boolean? = null,
    val progress: Long? = null,
    val progress_total: Long? = null,
)

@Serializable
data class MediaMarked(
    val uid: String = "",
    val rating: MediaRating = MediaRating(),
    val status: String = "",
    val progress: Long = 0,
    val progress_total: Long = 0,
)

@Serializable
data class MediaMerged(
    val changed: Long = 0,
    val change: String = "",
)

@Serializable
data class MediaMissing(
    val items: List<MediaLacking> = emptyList(),
)

@Serializable
data class MediaNewBody(
    val title: String? = null,
    val type: String? = null,
    val provider: String? = null,
    val id: String? = null,
    val authors: List<AuthorBody>? = null,
    val year: Long? = null,
    val publisher: String? = null,
    val isbn: String? = null,
    val url: String? = null,
    val summary: String? = null,
    val genres: List<String>? = null,
    val total: Long? = null,
    val cover_url: String? = null,
    val subtitle: String? = null,
    val doi: String? = null,
    val container_title: String? = null,
    val volume: String? = null,
    val issue: String? = null,
    val pages: String? = null,
    val in_library: String? = null,
    val status: String? = null,
    val stars: Double? = null,
    val rating: Double? = null,
)

@Serializable
data class MediaNextVideo(
    val uid: String = "",
    val season: Long = 0,
    val episode: Long = 0,
    val position: Double = 0.0,
    val duration: Double = 0.0,
)

@Serializable
data class MediaOwnDetails(
    val own: Long = 0,
)

/** Each person with a picture of their own and when it was set; the picture is GET /media/people/picture?name=…&v=…. */
@Serializable
data class MediaPeoplePictures(
    val pictures: Map<String, String> = emptyMap(),
)

/** `picture` is when the person's picture was set, or "" when they have none now. */
@Serializable
data class MediaPersonPicture(
    val name: String = "",
    val picture: String = "",
)

@Serializable
data class MediaPositionBody(
    val at: String? = null,
    val fraction: Double? = null,
    val cfi: String? = null,
)

/** `source` is where the details come from, `match` the title found there. */
@Serializable
data class MediaProposal(
    val uid: String = "",
    val title: String = "",
    val source: String = "",
    val match: String = "",
    val why: String = "",
    val fields: MediaProposedFields = MediaProposedFields(),
)

/** Only the details that would be filled. */
@Serializable
data class MediaProposedFields(
    val authors: List<String> = emptyList(),
    val year: String = "",
    val publisher: String = "",
    val isbn: String = "",
    val summary: String = "",
    val genres: List<String> = emptyList(),
    val cover_url: String = "",
)

/** `overall` (also `rating`) is the entry's one rating in the library's scale. It follows the criteria graded (their weighted mean), else a show's rated seasons, unless `by_hand`; `automatic` is what they work out to and `source` says from what: criteria, seasons, hand or "". */
@Serializable
data class MediaRating(
    val scale: MediaScale = MediaScale(),
    val rating: Double? = null,
    val overall: Double? = null,
    val by_hand: Boolean = false,
    val automatic: Double? = null,
    val source: String = "",
    val criteria: List<MediaCriterion> = emptyList(),
)

@Serializable
data class MediaReview(
    val items: List<MediaProposal> = emptyList(),
)

@Serializable
data class MediaRulesBody(
    val view: String? = null,
    val kinds: List<String>? = null,
    val genre: String? = null,
    val tag: String? = null,
    val score_from: Long? = null,
    val status: String? = null,
    val author: String? = null,
    val year_from: Long? = null,
    val year_to: Long? = null,
    val order: String? = null,
    val limit: Long? = null,
)

/** How ratings are shown: from `step` to `top`. */
@Serializable
data class MediaScale(
    val key: String = "",
    val label: String = "",
    val top: Long = 0,
    val step: Double = 0.0,
)

@Serializable
data class MediaScaleChoice(
    val key: String = "",
    val label: String = "",
)

/** An entry's videos on the server; `next` is the first not watched, null when all are. */
@Serializable
data class MediaScreen(
    val count: Long = 0,
    val watched: Long = 0,
    val played_at: String = "",
    val next: MediaNextVideo? = null,
)

/** One season of a series or an anime, or (`kind` film) one of its films: `label` is its name or "Season N" ("Film"), `rating` in the library's scale. A film keeps its own status and rating, out of the show's line. */
@Serializable
data class MediaSeason(
    val uid: String = "",
    val kind: String = "",
    val number: Long = 0,
    val name: String = "",
    val label: String = "",
    val episodes: Long = 0,
    val progress: Long = 0,
    val status: String = "",
    val rating: Double? = null,
    val started_on: String = "",
    val finished_on: String = "",
    val year: String = "",
    val url: String = "",
)

/** One season of a series or an anime; what is left out keeps its value (a new season gets the next number). */
@Serializable
data class MediaSeasonBody(
    val kind: String? = null,
    val number: Long? = null,
    val name: String? = null,
    val episodes: Long? = null,
    val progress: Long? = null,
    val status: String? = null,
    val rating: Double? = null,
    val started_on: String? = null,
    val finished_on: String? = null,
    val year: Long? = null,
)

/** One season or film of a show as Home counts it; `score` is 0 to 100. */
@Serializable
data class MediaSeasonBrief(
    val kind: String = "",
    val label: String = "",
    val status: String = "",
    val progress: Long = 0,
    val episodes: Long = 0,
    val score: Double? = null,
    val started_on: String = "",
    val finished_on: String = "",
)

/** `kind` film: joined, it becomes one of the show's films. */
@Serializable
data class MediaSeasonEntry(
    val uid: String = "",
    val kind: String = "",
    val title: String = "",
    val year: String = "",
    val status: String = "",
    val episodes: Long = 0,
)

/** Entries that look like seasons of one show: `key` skips it in Library care. */
@Serializable
data class MediaSeasonGroup(
    val key: String = "",
    val show: MediaSeasonEntry = MediaSeasonEntry(),
    val seasons: List<MediaSeasonEntry> = emptyList(),
)

@Serializable
data class MediaSeasonGroups(
    val groups: List<MediaSeasonGroup> = emptyList(),
    val checking: Boolean = false,
)

/** The season a show tracked by season is on (watching, else the first not finished, else its last), and how many it has. */
@Serializable
data class MediaSeasonNow(
    val count: Long = 0,
    val number: Long = 0,
    val label: String = "",
    val progress: Long = 0,
    val episodes: Long = 0,
)

/** A show's seasons after a change, with the show's own line as they made it. */
@Serializable
data class MediaSeasons(
    val uid: String = "",
    val seasons: List<MediaSeason> = emptyList(),
    val status: String = "",
    val progress: Long = 0,
    val progress_total: Long = 0,
    val rating: MediaRating = MediaRating(),
    val change: String = "",
)

@Serializable
data class MediaSettings(
    val genres: List<String> = emptyList(),
    val built_in: List<String> = emptyList(),
    val scale: String = "",
    val scales: List<MediaScaleChoice> = emptyList(),
    val sources: List<MediaSource> = emptyList(),
    val lists: MediaListPrefs = MediaListPrefs(),
    val one_entry_pages: Boolean = false,
)

@Serializable
data class MediaSettingsBody(
    val genres: List<String>? = null,
    val scale: String? = null,
    val source: MediaSourceBody? = null,
    val lists: MediaListPrefsBody? = null,
    val one_entry_pages: Boolean? = null,
)

@Serializable
data class MediaShortBook(
    val uid: String = "",
    val title: String = "",
    val authors: List<String> = emptyList(),
    val pages: Long = 0,
)

/** The books under the rule's page limit that nobody set by hand; empty while the rule is off. */
@Serializable
data class MediaShortBooks(
    val items: List<MediaShortBook> = emptyList(),
    val rule: MediaArticlesRule = MediaArticlesRule(),
)

@Serializable
data class MediaSkipped(
    val skipped: Long = 0,
)

@Serializable
data class MediaSource(
    val key: String = "",
    val name: String = "",
    val used_for: String = "",
    val on: Boolean = false,
    val needs_key: Boolean = false,
)

@Serializable
data class MediaSourceBody(
    val key: String,
    val on: Boolean,
)

@Serializable
data class MediaStarted(
    val started: Boolean = false,
)

@Serializable
data class MediaStarter(
    val sections: List<MediaStarterSection> = emptyList(),
    val note: String = "",
)

/** `list` is the name of the source's list, such as Trending now. */
@Serializable
data class MediaStarterSection(
    val key: String = "",
    val title: String = "",
    val items: List<MediaFound> = emptyList(),
    val list: String = "",
)

/** `change` is the uid to undo it with, "" when nothing moved. */
@Serializable
data class MediaTidied(
    val moved: Long = 0,
    val change: String = "",
)

@Serializable
data class MediaTimeBody(
    val seconds: Double? = null,
    val day: String? = null,
)

@Serializable
data class MediaTrackingBody(
    val status: String? = null,
    val rating: Double? = null,
    val criteria: Map<String, Double?>? = null,
    val automatic: Boolean? = null,
    val progress: Long? = null,
    val progress_total: Long? = null,
    val season: Long? = null,
    val started_on: String? = null,
    val finished_on: String? = null,
)

@Serializable
data class MediaUndone(
    val change: String = "",
)

/** What each status is called, by status key ("" is no status), for what is read, watched, played or listened to. */
@Serializable
data class MediaWords(
    val read: Map<String, String> = emptyMap(),
    val watch: Map<String, String> = emptyMap(),
    val play: Map<String, String> = emptyMap(),
    val listen: Map<String, String> = emptyMap(),
)

@Serializable
data class MediaYear(
    val seconds: Long = 0,
    val finished: Long = 0,
)

@Serializable
data class MergeAuthorsBody(
    val names: List<String>? = null,
    val into: String,
)

@Serializable
data class MergeDoublesBody(
    val keep: String,
    val others: List<String>? = null,
)

@Serializable
data class MoneyAccountBody(
    val uid: String,
    val name: String,
    val type: String,
    val currency: String? = null,
    val abbreviation: String? = null,
    val opening_balance: Long? = null,
    val opening_date: String? = null,
)

@Serializable
data class MoneyBody(
    val date: String,
    val type: String,
    val amount: Long,
    val account_uid: String,
    val uid: String? = null,
    val to_account_uid: String? = null,
    val to_amount: Long? = null,
    val description: String? = null,
    val tags: List<String>? = null,
)

@Serializable
data class MoneyLimitBody(
    val tag: String,
    val amount: Long,
    val currency: String? = null,
)

@Serializable
data class MoneyTag(
    val name: String = "",
    val color: String? = null,
)

/** What a tag may cost in a month, in one currency. */
@Serializable
data class MonthlyLimit(
    val tag: String = "",
    val currency: String = "",
    val amount: Long = 0,
)

@Serializable
data class MusicAdded(
    val added: Long = 0,
)

/** `uid` is null when the file was put in its place but is not in the index yet. */
@Serializable
data class MusicAddedSong(
    val uid: String? = null,
    val path: String = "",
)

/** `state` is what the last look-up left: several releases fit (choice), nothing did (none), or it keeps its own details (own). `state`: empty, own, choice, none. */
@Serializable
data class MusicAlbum(
    val artist: String = "",
    val album: String = "",
    val uids: List<String> = emptyList(),
    val matched: Boolean = false,
    val cover: Boolean = false,
    val state: String = "",
)

@Serializable
data class MusicAlbumOrigin(
    val artist: String = "",
    val album: String = "",
    val uids: List<String> = emptyList(),
)

@Serializable
data class MusicAlbums(
    val albums: List<MusicAlbum> = emptyList(),
)

@Serializable
data class MusicArtistNamesBody(
    val from: List<String>,
    val to: String? = null,
    val kind: String,
)

@Serializable
data class MusicArtistOrigin(
    val name: String = "",
    val songs: Long = 0,
)

/** `kind`: spelling, guests, alike. */
@Serializable
data class MusicArtistSuggestion(
    val kind: String = "",
    val from: List<String> = emptyList(),
    val to: String = "",
    val uids: List<String> = emptyList(),
)

@Serializable
data class MusicCareArtists(
    val suggestions: List<MusicArtistSuggestion> = emptyList(),
    val merges: List<MusicMerge> = emptyList(),
)

@Serializable
data class MusicCareGenres(
    val genres: List<MusicGenreCount> = emptyList(),
    val without: Long = 0,
    val suggestions: List<MusicGenreSuggestion> = emptyList(),
    val allowed: List<String> = emptyList(),
)

@Serializable
data class MusicCareLyrics(
    val songs: List<MusicWordsOf> = emptyList(),
    val counts: MusicWordsCounts = MusicWordsCounts(),
    val online: Boolean = false,
)

/** What Library care's Review counts, without the lists behind it: lyrics by kind, albums matched on MusicBrainz (or kept as they are), and songs missing an artist or an album. */
@Serializable
data class MusicCareSummary(
    val lyrics: MusicWordsCounts = MusicWordsCounts(),
    val albums: Long = 0,
    val matched: Long = 0,
    val bare: Long = 0,
)

/** One action, over `files` files. `undo` when some of it can still be put back. `kind`: tags, lyrics, move, trash. */
@Serializable
data class MusicChange(
    val batch: String = "",
    val at: String = "",
    val kind: String = "",
    val summary: String = "",
    val files: Long = 0,
    val undo: Boolean = false,
)

/** How many songs (or albums) were changed. */
@Serializable
data class MusicChanged(
    val changed: Long = 0,
)

/** `bin` is the size of the removed files, in bytes. */
@Serializable
data class MusicChanges(
    val changes: List<MusicChange> = emptyList(),
    val bin: Long = 0,
)

/** Made from listening, never empty. `since` is the first day it counts, empty when nothing was played. */
@Serializable
data class MusicCollection(
    val key: String = "",
    val name: String = "",
    val since: String = "",
    val tracks: List<String> = emptyList(),
)

/** One of several copies of a song. `size` is in bytes, 0 when the file is gone; `format` is the ending in capitals. */
@Serializable
data class MusicCopy(
    val uid: String = "",
    val path: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val duration: Double = 0.0,
    val size: Long = 0,
    val format: String = "",
    val plays: Long = 0,
    val favourite: Boolean = false,
)

/** In each group the copy to keep comes first. */
@Serializable
data class MusicDuplicates(
    val groups: List<List<MusicCopy>> = emptyList(),
)

@Serializable
data class MusicFavouriteBody(
    val path: String,
    val on: Boolean? = null,
)

@Serializable
data class MusicFoundLyrics(
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val duration: Double = 0.0,
    val synced: String = "",
    val plain: String = "",
)

@Serializable
data class MusicFoundRelease(
    val id: String = "",
    val title: String = "",
    val artist: String = "",
    val date: String = "",
    val country: String = "",
    val tracks: Long = 0,
    val score: Long = 0,
    val group: String = "",
)

@Serializable
data class MusicFoundReleases(
    val releases: List<MusicFoundRelease> = emptyList(),
    val asked: String = "",
    val instead: String = "",
)

/** A song on one release as MusicBrainz has it. The ids (release, recording, group, albumartist_id) are MusicBrainz's. */
@Serializable
data class MusicFoundSong(
    val title: String = "",
    val artist: String = "",
    val artists: List<String> = emptyList(),
    val albumartist: String = "",
    val album: String = "",
    val tracknumber: String = "",
    val discnumber: String = "",
    val date: String = "",
    val country: String = "",
    val release: String = "",
    val recording: String = "",
    val group: String = "",
    val albumartist_id: String = "",
)

/** `asked` is what was looked for; `instead` the words without marks that were asked after it found nothing, or empty. */
@Serializable
data class MusicFoundSongs(
    val songs: List<MusicFoundSong> = emptyList(),
    val asked: String = "",
    val instead: String = "",
)

/** Bytes. */
@Serializable
data class MusicFreed(
    val freed: Long = 0,
)

@Serializable
data class MusicGain(
    val gain: Double? = null,
)

@Serializable
data class MusicGenreCount(
    val name: String = "",
    val songs: Long = 0,
)

@Serializable
data class MusicGenreList(
    val genres: List<String> = emptyList(),
    val built_in: List<String> = emptyList(),
)

@Serializable
data class MusicGenreNames(
    val genres: List<String> = emptyList(),
)

@Serializable
data class MusicGenreSuggestion(
    val from: List<String> = emptyList(),
    val to: String = "",
    val songs: Long = 0,
)

@Serializable
data class MusicGenresBody(
    val genres: List<String>?,
)

/** `missing` names at most 50 of the `missing_count` songs that were not found. */
@Serializable
data class MusicImported(
    val uid: String = "",
    val name: String = "",
    val found: Long = 0,
    val missing: List<String> = emptyList(),
    val missing_count: Long = 0,
)

/** A sent song that waits under `token` until it is added. `same` is a song already in the music that looks like it. */
@Serializable
data class MusicIncoming(
    val token: String = "",
    val name: String = "",
    val tags: MusicIncomingTags = MusicIncomingTags(),
    val artists: List<String> = emptyList(),
    val cover: Boolean = false,
    val duration: Double = 0.0,
    val taggable: Boolean = false,
    val same: MusicSameSong? = null,
    val genres: List<String> = emptyList(),
)

/** As MusicTags, but a file that holds no details (WAV) gives only the title, made from its name. */
@Serializable
data class MusicIncomingTags(
    val title: String = "",
    val artist: String = "",
    val albumartist: String = "",
    val album: String = "",
    val tracknumber: String = "",
    val discnumber: String = "",
    val date: String = "",
    val genre: String = "",
    val releasecountry: String = "",
    val language: String = "",
)

/** The long work in the background, or the last one done; `message` says how it ended. */
@Serializable
data class MusicJob(
    val running: Boolean = false,
    val name: String = "",
    val done: Long = 0,
    val total: Long = 0,
    val note: String = "",
    val message: String = "",
    val edit: MusicProgress = MusicProgress(),
)

@Serializable
data class MusicKept(
    val kept: Boolean = false,
)

@Serializable
data class MusicLetters(
    val on: Boolean = false,
)

/** `reading` while files are still being read again; `letters` when other scripts show in Latin letters; `one_song_pages` when an artist with only one song gets a page of their own. */
@Serializable
data class MusicLibrary(
    val tracks: List<MusicTrack> = emptyList(),
    val playlists: List<MusicPlaylist> = emptyList(),
    val collections: List<MusicCollection> = emptyList(),
    val reading: Boolean = false,
    val artist_pictures: Map<String, Long> = emptyMap(),
    val letters: Boolean = false,
    val one_song_pages: Boolean = false,
)

/** `bare` when the artist or the album is missing; `state` as in MusicAlbum. `state`: empty, own, choice, none. */
@Serializable
data class MusicLooseSong(
    val uid: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val path: String = "",
    val bare: Boolean = false,
    val state: String = "",
)

/** `listens` when the server can recognise a song by its sound. */
@Serializable
data class MusicLooseSongs(
    val songs: List<MusicLooseSong> = emptyList(),
    val listens: Boolean = false,
)

/** `source` is "file", "tags", "LRCLIB" or empty. `original` is there when `synced` and `plain` are in Latin letters instead of the song's own; `latin` when both were asked for. */
@Serializable
data class MusicLyrics(
    val synced: String = "",
    val plain: String = "",
    val source: String = "",
    val online: Boolean = false,
    val original: MusicWords = MusicWords(),
    val latin: MusicWords = MusicWords(),
)

@Serializable
data class MusicLyricsResults(
    val results: List<MusicFoundLyrics> = emptyList(),
    val asked: String = "",
    val instead: String = "",
)

@Serializable
data class MusicMerge(
    val from: List<String> = emptyList(),
    val to: String = "",
    val batch: String = "",
    val at: String = "",
)

/** `clash` when another file has or takes that name, so this one is left where it is. */
@Serializable
data class MusicMove(
    val uid: String = "",
    val from: String = "",
    val to: String = "",
    val clash: Boolean = false,
)

@Serializable
data class MusicMovePlan(
    val folder: String = "",
    val file: String = "",
    val moves: List<MusicMove> = emptyList(),
)

@Serializable
data class MusicMoved(
    val moved: Long = 0,
)

/** A song's names in one writing. Only the names that have a reading in Latin letters are there. */
@Serializable
data class MusicNames(
    val title: String = "",
    val album: String = "",
    val artist: String = "",
    val albumartist: String = "",
    val artists: List<String> = emptyList(),
    val album_artists: List<String> = emptyList(),
)

@Serializable
data class MusicNamesBody(
    val from: List<String>,
    val to: String? = null,
)

@Serializable
data class MusicOnline(
    val online: Boolean = false,
)

@Serializable
data class MusicOrigins(
    val artists: List<MusicArtistOrigin> = emptyList(),
    val albums: List<MusicAlbumOrigin> = emptyList(),
)

@Serializable
data class MusicOwnNames(
    val title: String = "",
    val artist: String = "",
    val album: String = "",
)

/** A file's title beside the track it would become, empty when it keeps its own details. */
@Serializable
data class MusicPair(
    val file: String = "",
    val track: String = "",
)

@Serializable
data class MusicPairs(
    val tracks: Long = 0,
    val files: Long = 0,
    val by_title: Long = 0,
    val kept: Long = 0,
    val pairs: List<MusicPair> = emptyList(),
)

@Serializable
data class MusicPath(
    val path: String = "",
)

@Serializable
data class MusicPlayBody(
    val uid: String,
    val path: String,
    val at: String? = null,
    val day: String? = null,
    val seconds: Double? = null,
)

/** `tracks` are paths, also of songs that are gone; `rules` is null for a playlist made by hand. `picture` changes with the picture and is empty without one. */
@Serializable
data class MusicPlaylist(
    val uid: String = "",
    val name: String = "",
    val description: String = "",
    val rules: MusicRules? = null,
    val picture: String = "",
    val updated_at: String = "",
    val tracks: List<String> = emptyList(),
)

@Serializable
data class MusicPlaylists(
    val items: List<MusicPlaylist> = emptyList(),
    val collections: List<MusicCollection> = emptyList(),
)

@Serializable
data class MusicPlaysBody(
    val plays: List<MusicPlayBody>,
)

/** A change to the files that a request waits for. */
@Serializable
data class MusicProgress(
    val running: Boolean = false,
    val name: String = "",
    val done: Long = 0,
    val total: Long = 0,
)

@Serializable
data class MusicRelease(
    val id: String = "",
    val title: String = "",
    val artist: String = "",
    val artist_id: String = "",
    val date: String = "",
    val country: String = "",
    val group: String = "",
    val tracks: List<MusicReleaseTrack> = emptyList(),
    val discs: Long = 0,
)

@Serializable
data class MusicReleaseTrack(
    val disc: Long = 0,
    val number: Long = 0,
    val title: String = "",
    val artist: String = "",
    val recording: String = "",
    val id: String = "",
)

@Serializable
data class MusicRemoved(
    val removed: Long = 0,
)

/** What a playlist by rules picks; a rule left out does not count. `order`: recently_added, most_played, title, year, random. */
@Serializable
data class MusicRules(
    val artist: String = "",
    val genre: String = "",
    val year_from: Long = 0,
    val year_to: Long = 0,
    val favourite: Boolean = false,
    val min_plays: Long = 0,
    val added_days: Long = 0,
    val order: String = "",
    val limit: Long = 0,
)

@Serializable
data class MusicRulesBody(
    val artist: String? = null,
    val genre: String? = null,
    val year_from: Long? = null,
    val year_to: Long? = null,
    val favourite: Boolean? = null,
    val min_plays: Long? = null,
    val added_days: Long? = null,
    val order: String? = null,
    val limit: Long? = null,
)

@Serializable
data class MusicSameSong(
    val uid: String = "",
    val title: String = "",
    val artist: String = "",
)

/** `kept`: files missing from the folder whose rows stayed, because most of the folder vanished at once (QA-3). */
@Serializable
data class MusicScan(
    val added: Long = 0,
    val changed: Long = 0,
    val moved: Long = 0,
    val removed: Long = 0,
    val unreadable: Long = 0,
    val kept: Long = 0,
)

@Serializable
data class MusicSong(
    val path: String = "",
    val tags: MusicTags = MusicTags(),
    val cover: Boolean = false,
    val artists: List<String> = emptyList(),
    val genres: List<String> = emptyList(),
)

/** A song imported with its own details, now in the music at `path`. `same`: the file was in the music already, byte for byte, and was not added twice; the answer is that song. */
@Serializable
data class MusicSongImported(
    val uid: String? = null,
    val path: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val albumartist: String = "",
    val same: Boolean = false,
)

@Serializable
data class MusicStats(
    val from: String = "",
    val to: String = "",
    val plays: Long = 0,
    val seconds: Long = 0,
    val days: Long = 0,
    val songs: List<MusicTopSong> = emptyList(),
    val artists: List<MusicTopArtist> = emptyList(),
    val albums: List<MusicTopAlbum> = emptyList(),
)

@Serializable
data class MusicSwitchBody(
    val on: Boolean,
)

/** The details a song's file holds, as text. */
@Serializable
data class MusicTags(
    val title: String = "",
    val artist: String = "",
    val albumartist: String = "",
    val album: String = "",
    val tracknumber: String = "",
    val discnumber: String = "",
    val date: String = "",
    val genre: String = "",
    val releasecountry: String = "",
    val language: String = "",
)

@Serializable
data class MusicTopAlbum(
    val album: String = "",
    val artist: String = "",
    val plays: Long = 0,
    val seconds: Long = 0,
)

@Serializable
data class MusicTopArtist(
    val artist: String = "",
    val plays: Long = 0,
    val seconds: Long = 0,
)

@Serializable
data class MusicTopSong(
    val path: String = "",
    val title: String = "",
    val artist: String = "",
    val plays: Long = 0,
    val seconds: Long = 0,
)

/** `path` is told from the music folder. `duration` is in seconds, `version` is the file's time (it changes with the file). `latin` (library) holds the readings in Latin letters; `original` (tracks) the names the readings took the place of. */
@Serializable
data class MusicTrack(
    val uid: String = "",
    val path: String = "",
    val title: String = "",
    val artist: String = "",
    val albumartist: String = "",
    val album: String = "",
    val track: Long = 0,
    val disc: Long = 0,
    val date: String = "",
    val genre: String = "",
    val duration: Double = 0.0,
    val added_at: String = "",
    val has_cover: Boolean = false,
    val version: Long = 0,
    val plays: Long = 0,
    val last_played: String = "",
    val favourite: Boolean = false,
    val artists: List<String> = emptyList(),
    val album_artists: List<String> = emptyList(),
    val country: String = "",
    val language: String = "",
    val matched: Boolean = false,
    val gain: Double? = null,
    val latin: MusicNames = MusicNames(),
    val original: MusicNames = MusicNames(),
)

@Serializable
data class MusicTrackId(
    val uid: String = "",
)

/** `moved` tells old paths' present ones; `artist_pictures` the artists with a picture of their own and the picture's time. Asked with `since=<cursor>` (feature changes.since), `items` holds only the songs new or changed since, `removed` the paths of those gone, and `partial` is true; a cursor that cannot be served gets every song with `partial` false. */
@Serializable
data class MusicTracks(
    val items: List<MusicTrack> = emptyList(),
    val scannable: Boolean = false,
    val moved: Map<String, String> = emptyMap(),
    val artist_pictures: Map<String, Long> = emptyMap(),
    val cursor: String = "",
    val partial: Boolean = false,
    val removed: List<String> = emptyList(),
)

@Serializable
data class MusicUndone(
    val undone: Long = 0,
    val failed: Long = 0,
)

/** A song's words: with times (LRC lines or a TTML document) or plain, empty when it has none of that kind. */
@Serializable
data class MusicWords(
    val synced: String = "",
    val plain: String = "",
)

@Serializable
data class MusicWordsCounts(
    val synced: Long = 0,
    val plain: Long = 0,
    val none: Long = 0,
)

/** `state`: synced, plain, none. */
@Serializable
data class MusicWordsOf(
    val uid: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val state: String = "",
)

/** `change` names the match to put back; `was` is what the song said before it. */
@Serializable
data class MusicWrongMatch(
    val change: Long = 0,
    val uid: String = "",
    val title: String = "",
    val artist: String = "",
    val album: String = "",
    val was: MusicOwnNames = MusicOwnNames(),
)

@Serializable
data class MusicWrongMatches(
    val songs: List<MusicWrongMatch> = emptyList(),
)

/** `importance`: high, medium, low. `shape_pick`: empty, articles, pictures, episodes, videos, posts. `every_pick`: 0, 15, 60, 180, 720, 1440. */
@Serializable
data class NewFeedBody(
    val title: String? = null,
    val keyword: String? = null,
    val importance: String? = null,
    val keep_limit: Long? = null,
    val pinned: Boolean? = null,
    val shape_pick: String? = null,
    val every_pick: Long? = null,
    val url: String,
)

@Serializable
data class NextClass(
    val title: String = "",
    val discipline: String = "",
    val kind: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val event_uid: String = "",
)

/** `kind`: exam, deadline, homework. */
@Serializable
data class NextDue(
    val title: String = "",
    val discipline: String = "",
    val kind: String = "",
    val date: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val event_uid: String = "",
    val task_uid: String = "",
)

/** `blocks` comes with include_blocks only. */
@Serializable
data class Note(
    val uid: String = "",
    val title: String = "",
    val note_type: String = "",
    val tags: List<String> = emptyList(),
    val space: String? = null,
    val pinned: Boolean = false,
    val journal_week: String = "",
    val created_at: String? = null,
    val updated_at: String? = null,
    val revision: String = "",
    val url: String = "",
    val properties: Map<String, String> = emptyMap(),
    val markdown: String = "",
    val links_to: List<NoteLink> = emptyList(),
    val linked_from: List<NoteLink> = emptyList(),
    val citations: List<NoteSource> = emptyList(),
    val entries: List<NoteEntryLink> = emptyList(),
    val blocks: List<NoteBlock> = emptyList(),
)

/** A block of the editor; what `data` holds depends on `type`. `id` is the block's id where it has one: blocks read from a note's Markdown have none, so a phone keeps the ids it gave them (NoteBlockBody takes them back). */
@Serializable
data class NoteBlock(
    val type: String = "",
    val data: JsonObject = JsonObject(emptyMap()),
    val id: String = "",
)

/** A block as older phone apps keep it. */
@Serializable
data class NoteBlockBody(
    val type: String,
    val data: JsonObject? = null,
    val id: String? = null,
)

@Serializable
data class NoteBody(
    val title: String? = null,
    val markdown: String? = null,
    val blocks: List<NoteBlockBody>? = null,
    val base: String? = null,
    val note_type: String? = null,
    val tags: List<String>? = null,
    val pinned: Boolean? = null,
    val properties: Map<String, String?>? = null,
    val journal_week: String? = null,
)

@Serializable
data class NoteEditBody(
    val ops: List<NoteOpBody>,
    val summary: String? = null,
    val revision: String? = null,
)

/** `blocks` is how many the note has now. */
@Serializable
data class NoteEdited(
    val uid: String = "",
    val revision: String = "",
    val version: String = "",
    val blocks: Long = 0,
)

@Serializable
data class NoteEntryLink(
    val uid: String = "",
    val kind: String = "",
    val name: String = "",
)

@Serializable
data class NoteLink(
    val uid: String = "",
    val title: String = "",
)

@Serializable
data class NoteMade(
    val uid: String = "",
    val url: String = "",
)

/** `op`: replace, delete, insert_before, insert_after, append, replace_section, delete_section. */
@Serializable
data class NoteOpBody(
    val op: String,
    val find: String? = null,
    val with: String? = null,
    val markdown: String? = null,
    val heading: String? = null,
    val all: Boolean? = null,
)

/** `next` is the cursor of the page after this one, "" at the end. */
@Serializable
data class NotePage(
    val items: List<NoteSummary> = emptyList(),
    val next: String = "",
)

/** `version` is the uid under which the note as it was before is kept. */
@Serializable
data class NoteRestored(
    val uid: String = "",
    val revision: String = "",
    val version: String = "",
)

/** `display` is the source on one line, as the lists show it. */
@Serializable
data class NoteSource(
    val uid: String = "",
    val display: String = "",
)

@Serializable
data class NoteSourcesBody(
    val sources: List<String>,
)

/** `revision` is what an edit names; `journal_week` is "" for a note that is no journal entry. */
@Serializable
data class NoteSummary(
    val uid: String = "",
    val title: String = "",
    val note_type: String = "",
    val tags: List<String> = emptyList(),
    val space: String? = null,
    val pinned: Boolean = false,
    val journal_week: String = "",
    val created_at: String? = null,
    val updated_at: String? = null,
    val revision: String = "",
    val url: String = "",
)

/** The note before a change. `source`: web, api or mcp. */
@Serializable
data class NoteVersion(
    val uid: String = "",
    val title: String = "",
    val revision: String = "",
    val source: String = "",
    val summary: String = "",
    val created_at: String = "",
)

@Serializable
data class NoteVersionText(
    val uid: String = "",
    val title: String = "",
    val revision: String = "",
    val source: String = "",
    val summary: String = "",
    val created_at: String = "",
    val note_uid: String = "",
    val markdown: String = "",
)

@Serializable
data class NoteVersions(
    val items: List<NoteVersion> = emptyList(),
)

@Serializable
data class NotebookBodies(
    val notes: List<NotebookBody> = emptyList(),
)

/** `sources` are the uids of the sources attached to the note. */
@Serializable
data class NotebookBody(
    val uid: String = "",
    val revision: String = "",
    val blocks: List<NoteBlock> = emptyList(),
    val markdown: String = "",
    val properties: Map<String, String> = emptyMap(),
    val sources: List<String> = emptyList(),
)

@Serializable
data class NotebookEntry(
    val uid: String = "",
    val name: String = "",
    val kind: String = "",
    val subject: String = "",
    val aliases: List<String> = emptyList(),
    val definition: String = "",
    val sections: List<EntrySection> = emptyList(),
    val updated_at: String = "",
)

/** `url` is what a note refers to the picture by. */
@Serializable
data class NotebookImage(
    val id: String = "",
    val url: String = "",
)

/** `tag_colors` goes by the tag's name; `journal_template` is a template's uid or "". */
@Serializable
data class NotebookIndex(
    val notes: List<NotebookNote> = emptyList(),
    val spaces: List<NotebookSpace> = emptyList(),
    val tag_colors: Map<String, String> = emptyMap(),
    val note_types: List<String> = emptyList(),
    val journal_template: String = "",
    val citation_style: String = "",
)

/** `types` goes from a source type's key to its name. */
@Serializable
data class NotebookLibrary(
    val style: String = "",
    val sources: List<NotebookSource> = emptyList(),
    val types: Map<String, String> = emptyMap(),
    val entries: List<NotebookEntry> = emptyList(),
    val entry_kinds: List<String> = emptyList(),
    val entry_subjects: List<String> = emptyList(),
)

/** Every map goes from a uid: to a note's title and type, an entry's, a contact's or a task's name, an event's [title, date], and a source's (or source@edition's) citation handle. */
@Serializable
data class NotebookNames(
    val notes: Map<String, NotebookNoteName> = emptyMap(),
    val entries: Map<String, String> = emptyMap(),
    val contacts: Map<String, String> = emptyMap(),
    val tasks: Map<String, String> = emptyMap(),
    val events: Map<String, List<String>> = emptyMap(),
    val handles: Map<String, String> = emptyMap(),
)

@Serializable
data class NotebookNote(
    val uid: String = "",
    val title: String = "",
    val note_type: String = "",
    val template: Boolean = false,
    val journal_week: String = "",
    val pinned: Boolean = false,
    val tags: List<String> = emptyList(),
    val space: String = "",
    val created_at: String = "",
    val updated_at: String = "",
)

@Serializable
data class NotebookNoteName(
    val title: String = "",
    val note_type: String = "",
)

/** `merged_into` comes when the journal week was already started on the server: the uid of the note that holds both texts. */
@Serializable
data class NotebookSaved(
    val uid: String = "",
    val revision: String = "",
    val blocks: List<NoteBlock> = emptyList(),
    val markdown: String = "",
    val properties: Map<String, String> = emptyMap(),
    val sources: List<String> = emptyList(),
    val merged_into: String = "",
)

@Serializable
data class NotebookSource(
    val uid: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val year: String = "",
    val container_title: String = "",
    val publisher: String = "",
    val place: String = "",
    val edition: String = "",
    val series: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val doi: String = "",
    val isbn: String = "",
    val issn: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val editors: String = "",
    val note: String = "",
    val summary: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val keywords: List<String> = emptyList(),
    val updated_at: String = "",
)

@Serializable
data class NotebookSourceSaved(
    val uid: String = "",
    val new: Boolean = false,
)

@Serializable
data class NotebookSources(
    val uid: String = "",
    val sources: List<String> = emptyList(),
)

@Serializable
data class NotebookSpace(
    val name: String = "",
    val tags: List<String> = emptyList(),
    val color: String = "",
)

/** `key` stops a problem from being stored twice; null when it has none. */
@Serializable
data class NotificationItem(
    val id: Long = 0,
    val kind: String = "",
    val title: String = "",
    val body: String = "",
    val url: String = "",
    val key: String? = null,
    val created_at: String = "",
    val read_at: String? = null,
)

@Serializable
data class NotificationNewest(
    val id: Long = 0,
    val kind: String = "",
    val title: String = "",
    val body: String = "",
    val url: String = "",
)

@Serializable
data class NotificationReadBody(
    val id: Long? = null,
)

/** `newest` is one from the last minutes, for a toast; `ended` the last run that finished. */
@Serializable
data class NotificationSummary(
    val unread: Long = 0,
    val running: Long = 0,
    val newest: NotificationNewest? = null,
    val ended: ProcessEnded? = null,
)

@Serializable
data class Notifications(
    val summary: NotificationSummary = NotificationSummary(),
    val items: List<NotificationItem> = emptyList(),
    val processes: List<ProcessItem> = emptyList(),
)

@Serializable
data class Ok(
    val ok: Boolean = false,
)

@Serializable
data class Organisation(
    val spaces: List<OrganisationSpace> = emptyList(),
    val tags: List<OrganisationTag> = emptyList(),
)

@Serializable
data class OrganisationSpace(
    val name: String = "",
    val tags: List<String> = emptyList(),
)

/** `space` is "" for a tag in none. */
@Serializable
data class OrganisationTag(
    val name: String = "",
    val space: String = "",
)

@Serializable
data class OwnDetailsBody(
    val uids: List<String>? = null,
    val own: Boolean? = null,
)

@Serializable
data class PlaylistBody(
    val name: String? = null,
    val description: String? = null,
    val rules: MusicRulesBody? = null,
    val tracks: List<String>? = null,
    val uid: String? = null,
)

/** A podcast's episode (feature feeds.podcasts); `show` is the uid of its podcast. `duration` and `position` are seconds; the place goes back to 0 once heard to the end. `new`: it still calls for attention; `read` and `played` come together by hearing it. */
@Serializable
data class PodcastEpisode(
    val uid: String = "",
    val show: String = "",
    val show_title: String = "",
    val title: String = "",
    val link: String = "",
    val published: String = "",
    val summary: String = "",
    val audio_type: String = "",
    val audio_bytes: Long = 0,
    val duration: Long = 0,
    val position: Long = 0,
    val played: Boolean = false,
    val new: Boolean = false,
    val read: Boolean = false,
    val starred: Boolean = false,
    val heard_at: String = "",
    val has_audio: Boolean = false,
)

@Serializable
data class PodcastEpisodeBody(
    val played: Boolean? = null,
    val new: Boolean? = null,
    val starred: Boolean? = null,
)

/** `next` is what `before` takes for the page after this one, empty at the end. */
@Serializable
data class PodcastEpisodes(
    val items: List<PodcastEpisode> = emptyList(),
    val next: String = "",
)

@Serializable
data class PodcastPlaceBody(
    val position: Double,
    val duration: Double? = null,
    val ended: Boolean? = null,
)

@Serializable
data class ProblemBody(
    val method: String? = null,
    val path: String? = null,
    val kind: String? = null,
    val reason: String? = null,
    val times: Long? = null,
)

@Serializable
data class ProblemsBody(
    val problems: List<ProblemBody>,
)

/** `mark` grows with every run that ends. */
@Serializable
data class ProcessEnded(
    val id: Long = 0,
    val title: String = "",
    val state: String = "",
    val message: String = "",
    val finished_at: String = "",
    val mark: String = "",
)

/** Work that runs for a while; `ref` names the job. `total` is 0 when its length is not known. */
@Serializable
data class ProcessItem(
    val id: Long = 0,
    val ref: String = "",
    val kind: String = "",
    val title: String = "",
    val state: String = "",
    val done: Long = 0,
    val total: Long = 0,
    val note: String = "",
    val message: String = "",
    val url: String = "",
    val started_at: String = "",
    val finished_at: String? = null,
    val stoppable: Boolean = false,
)

/** `avatar` and `banner` are the pictures' versions, "" when there is none. `accent` is a hex colour, `language` the web interface's. `language`: en, ro. */
@Serializable
data class Profile(
    val name: String = "",
    val bio: String = "",
    val avatar: String = "",
    val banner: String = "",
    val theme: String = "",
    val accent: String = "",
    val language: String = "",
)

@Serializable
data class ReadingBook(
    val uid: String = "",
    val title: String = "",
    val type: String = "",
    val seconds: Long = 0,
)

@Serializable
data class ReadingDay(
    val day: String = "",
    val seconds: Long = 0,
    val progress: Long = 0,
)

@Serializable
data class ReadingFinished(
    val total: Long = 0,
    val by_kind: Map<String, Long> = emptyMap(),
)

/** `fraction` is 0 to 1. */
@Serializable
data class ReadingPlace(
    val cfi: String = "",
    val fraction: Double = 0.0,
    val updated_at: String = "",
)

/** `saved` is false when a newer place was stored already; `position` is the one stored. */
@Serializable
data class ReadingPlaceSaved(
    val saved: Boolean = false,
    val position: ReadingPlace = ReadingPlace(),
)

@Serializable
data class ReadingStats(
    val from: String = "",
    val to: String = "",
    val seconds: Long = 0,
    val progress: Long = 0,
    val days_read: Long = 0,
    val books_read: Long = 0,
    val average_seconds_per_day_read: Long = 0,
    val finished: ReadingFinished = ReadingFinished(),
    val started: Long = 0,
    val top_books: List<ReadingBook> = emptyList(),
    val per_day: List<ReadingDay> = emptyList(),
    val streak: ReadingStreak = ReadingStreak(),
)

@Serializable
data class ReadingStreak(
    val current: Long = 0,
    val longest: Long = 0,
)

/** The seconds read on that day in all. */
@Serializable
data class ReadingTime(
    val day: String = "",
    val seconds: Long = 0,
)

/** How the web is set to remind. Quiet hours are HH:MM, or "" when there are none; `handover`: phone apps make the reminders. */
@Serializable
data class ReminderSettings(
    val types: List<String> = emptyList(),
    val digest_time: String = "",
    val quiet_start: String = "",
    val quiet_end: String = "",
    val handover: Boolean = false,
)

@Serializable
data class ReminderTypesBody(
    val types: List<String>,
)

@Serializable
data class ReviewPickBody(
    val uid: String,
    val fields: List<String>? = null,
    val values: ReviewValuesBody? = null,
)

@Serializable
data class ReviewPicksBody(
    val picks: List<ReviewPickBody>? = null,
)

/** What the owner typed over a found detail before saying yes. */
@Serializable
data class ReviewValuesBody(
    val authors: List<String>? = null,
    val year: String? = null,
    val publisher: String? = null,
    val isbn: String? = null,
    val summary: String? = null,
    val genres: List<String>? = null,
)

/** `status` and `date` are what the kind has: a task's status and due date, an entry's kind, a source's type and year, a file's type. `kind`: note, entry, citation, task, event, contact, file, song, article, link, transaction, picture, photo. */
@Serializable
data class SearchHit(
    val kind: String = "",
    val uid: String = "",
    val title: String = "",
    val snippet: String = "",
    val status: String? = null,
    val date: String? = null,
    val updated_at: String? = null,
    val url: String = "",
)

@Serializable
data class SearchResults(
    val results: List<SearchHit> = emptyList(),
)

/** `features` are what this server's API can do beyond version 1; `modules` the older module switches; `plugins` the plugins on and the parts of them shown (habits, contacts...), by key: what a phone asks before it shows a part. */
@Serializable
data class ServerInfo(
    val name: String = "",
    val version: String = "",
    val title: String = "",
    val api: Long = 0,
    val modules: List<String> = emptyList(),
    val features: List<String> = emptyList(),
    val plugins: List<String> = emptyList(),
)

@Serializable
data class SongAddBody(
    val tags: SongTagsBody,
    val artists: List<String>? = null,
    val cover: String? = null,
    val playlist: String? = null,
)

@Serializable
data class SongBody(
    val albumartist: String? = null,
    val album: String? = null,
    val date: String? = null,
    val genre: String? = null,
    val discnumber: String? = null,
    val releasecountry: String? = null,
    val language: String? = null,
    val title: String? = null,
    val artist: String? = null,
    val tracknumber: String? = null,
    val artists: List<String>? = null,
    val lyrics: String? = null,
    val cover: String? = null,
)

@Serializable
data class SongMatchBody(
    val row: SongMatchRowBody,
)

/** A row as musicCareFindLoose gave it. */
@Serializable
data class SongMatchRowBody(
    val release: String,
    val title: String,
    val artist: String? = null,
    val artists: List<String>? = null,
    val albumartist: String? = null,
    val albumartist_id: String? = null,
    val album: String? = null,
    val tracknumber: String? = null,
    val discnumber: String? = null,
    val date: String? = null,
    val country: String? = null,
    val recording: String? = null,
    val group: String? = null,
)

@Serializable
data class SongSharedBody(
    val albumartist: String? = null,
    val album: String? = null,
    val date: String? = null,
    val genre: String? = null,
    val discnumber: String? = null,
    val releasecountry: String? = null,
    val language: String? = null,
)

@Serializable
data class SongTagsBody(
    val albumartist: String? = null,
    val album: String? = null,
    val date: String? = null,
    val genre: String? = null,
    val discnumber: String? = null,
    val releasecountry: String? = null,
    val language: String? = null,
    val title: String? = null,
    val artist: String? = null,
    val tracknumber: String? = null,
)

@Serializable
data class SongsBody(
    val ids: List<String>,
)

@Serializable
data class SongsChangeBody(
    val ids: List<String>,
    val changes: SongSharedBody,
    val artists: List<String>? = null,
    val cover: String? = null,
)

@Serializable
data class SongsLanguageBody(
    val ids: List<String>,
    val language: String,
)

@Serializable
data class SongsMatchBody(
    val ids: List<String>? = null,
)

@Serializable
data class SongsNamesBody(
    val ids: List<String>,
    val folder: String,
    val file: String,
)

@Serializable
data class SongsOwnBody(
    val ids: List<String>,
    val own: Boolean? = null,
)

@Serializable
data class SongsPutBackBody(
    val changes: List<Long>,
)

@Serializable
data class SongsReleaseBody(
    val ids: List<String>,
    val release: String,
)

@Serializable
data class SongsTrashBody(
    val ids: List<String>,
    val keep: String? = null,
)

/** A Notebook source (5.9.0): `ref` names it (`uid`, or `uid@edition`), `handle` is what a note cites it by ([@handle, page]). `plack_uid` is the owned Curotrack book it opens, "" when there is none. */
@Serializable
data class Source(
    val ref: String = "",
    val handle: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val editors: String = "",
    val year: String = "",
    val container_title: String = "",
    val edition: String = "",
    val series: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val publisher: String = "",
    val place: String = "",
    val isbn: String = "",
    val issn: String = "",
    val doi: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val note: String = "",
    val language: String = "",
    val keywords: List<String> = emptyList(),
    val display: String = "",
    val plack_uid: String = "",
    val url_in_app: String = "",
)

@Serializable
data class SourceBody(
    val fields: SourceFieldsBody,
    val allow_duplicate: Boolean? = null,
)

@Serializable
data class SourceDetail(
    val ref: String = "",
    val handle: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val editors: String = "",
    val year: String = "",
    val container_title: String = "",
    val edition: String = "",
    val series: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val publisher: String = "",
    val place: String = "",
    val isbn: String = "",
    val issn: String = "",
    val doi: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val note: String = "",
    val language: String = "",
    val keywords: List<String> = emptyList(),
    val display: String = "",
    val plack_uid: String = "",
    val url_in_app: String = "",
    val notes: List<NoteLink> = emptyList(),
)

@Serializable
data class SourceFieldsBody(
    val title: String? = null,
    val type: String? = null,
    val subtitle: String? = null,
    val authors: List<AuthorBody>? = null,
    val year: String? = null,
    val container_title: String? = null,
    val publisher: String? = null,
    val place: String? = null,
    val edition: String? = null,
    val series: String? = null,
    val volume: String? = null,
    val issue: String? = null,
    val pages: String? = null,
    val doi: String? = null,
    val isbn: String? = null,
    val issn: String? = null,
    val url: String? = null,
    val accessed: String? = null,
    val institution: String? = null,
    val degree: String? = null,
    val editors: String? = null,
    val note: String? = null,
    val summary: String? = null,
    val keywords: List<String>? = null,
)

@Serializable
data class SourcePage(
    val items: List<Source> = emptyList(),
    val total: Long = 0,
)

@Serializable
data class Space(
    val name: String = "",
    val icon: String = "",
    val color: String = "",
)

@Serializable
data class Spaces(
    val items: List<Space> = emptyList(),
)

@Serializable
data class SyncAnswered(
    val said: String = "",
)

@Serializable
data class SyncBin(
    val items: List<SyncBinItem> = emptyList(),
)

@Serializable
data class SyncBinItem(
    val path: String = "",
    val kept: String = "",
    val size: Long = 0,
    val at: Long = 0,
)

@Serializable
data class SyncChallenge(
    val challenge: String = "",
)

/** `computer_id` signs every later call; the desktop pairs its Syncthing with `server_syncthing_id` on `sync_port`, and reads the mirrors as `rsync` says when it sent an `rsync_key`. */
@Serializable
data class SyncComputerPaired(
    val computer_id: String = "",
    val server_syncthing_id: String = "",
    val sync_port: Long = 0,
    val token: String = "",
    val rsync: SyncRsync? = null,
)

@Serializable
data class SyncDeviceBody(
    val device_id: String,
    val name: String? = null,
)

@Serializable
data class SyncExpectBody(
    val folder_id: String? = null,
    val deleted: List<String>? = null,
    val rewritten: List<String>? = null,
)

@Serializable
data class SyncExpected(
    val expected: Long = 0,
)

@Serializable
data class SyncFolder(
    val folder_id: String = "",
    val name: String = "",
)

/** A folder the device offers: `kind` takes it as a library folder, `volume` as a volume of that name. */
@Serializable
data class SyncFolderBody(
    val folder_id: String,
    val device_id: String,
    val kind: String? = null,
    val volume: String? = null,
)

@Serializable
data class SyncHello(
    val proof: String = "",
)

@Serializable
data class SyncJoinBody(
    val device_id: String,
)

@Serializable
data class SyncKind(
    val kind: String = "",
    val name: String = "",
)

@Serializable
data class SyncLeft(
    val left: Boolean = false,
)

@Serializable
data class SyncMirror(
    val files: Long = 0,
    val bytes: Long = 0,
    val updated_at: String = "",
)

/** Each mirror's size now, so a run knows what it should bring and stops before deleting far more. */
@Serializable
data class SyncMirrors(
    val modules: Map<String, SyncMirror> = emptyMap(),
    val reachable_port: Long = 0,
)

@Serializable
data class SyncPairBody(
    val code: String? = null,
    val password: String? = null,
    val name: String? = null,
    val public_key: String? = null,
    val syncthing_id: String? = null,
    val folders: List<String>? = null,
    val rsync_key: String? = null,
)

@Serializable
data class SyncPaired(
    val paired: String = "",
)

@Serializable
data class SyncRestoreBody(
    val folder_id: String? = null,
    val since: Long? = null,
)

@Serializable
data class SyncRestored(
    val restored: Long = 0,
)

/** Where a computer reads the one-way mirrors (D33): rsync over SSH as `user` on `host`:`port`, the host key pinned by its fingerprint, one of `modules` (music, books, films) at a time, home network only. */
@Serializable
data class SyncRsync(
    val host: String = "",
    val port: Long = 0,
    val user: String = "",
    val host_key_fingerprint: String = "",
    val modules: List<String> = emptyList(),
)

@Serializable
data class SyncRsyncKeyBody(
    val public_key: String? = null,
)

@Serializable
data class SyncRsyncKeyed(
    val rsync: SyncRsync = SyncRsync(),
)

@Serializable
data class SyncRunning(
    val running: Boolean = false,
)

@Serializable
data class SyncShareBody(
    val kind: String,
    val device_id: String,
)

@Serializable
data class SyncShared(
    val folder_id: String = "",
    val label: String = "",
    val receive_only: Boolean = false,
)

@Serializable
data class SyncStatus(
    val running: Boolean = false,
    val installed: Boolean = false,
    val device_id: String = "",
    val sync_port: Long = 0,
    val devices: List<JsonObject> = emptyList(),
    val folders: List<JsonObject> = emptyList(),
    val home_shared: Boolean = false,
    val error: String = "",
    val kinds: List<SyncKind> = emptyList(),
)

/** A folder the server's fuse paused: why, and how many files a device deleted or rewrote. */
@Serializable
data class SyncTrip(
    val folder_id: String = "",
    val label: String = "",
    val reason: String = "",
    val deleted_count: Long = 0,
    val rewritten: Long = 0,
    val at: Long = 0,
)

@Serializable
data class SyncTrips(
    val items: List<SyncTrip> = emptyList(),
)

/** A volume the server holds (a folder some computer made and shares): its name, and whether this computer has it. */
@Serializable
data class SyncVolume(
    val folder_id: String = "",
    val name: String = "",
    val here: Boolean = false,
)

@Serializable
data class SyncVolumeNameBody(
    val name: String,
)

@Serializable
data class SyncVolumes(
    val items: List<SyncVolume> = emptyList(),
)

@Serializable
data class Tag(
    val name: String = "",
    val space: String = "",
    val color: String = "",
    val icon: String = "",
    val archived: Boolean = false,
)

@Serializable
data class Tags(
    val items: List<Tag> = emptyList(),
)

/** Dates are YYYY-MM-DD, with a time when one was set. `progress` is 0 to 100. `recurrence` is the repeat rule (an RRULE), null when the task does not repeat; `reminders` are minutes before it is due (feature calendar.repeats). */
@Serializable
data class Task(
    val uid: String = "",
    val title: String = "",
    val description: String = "",
    val status: String = "",
    val start_at: String? = null,
    val due_at: String? = null,
    val completed_at: String? = null,
    val progress: Double? = null,
    val recurring: Boolean = false,
    val tags: List<String> = emptyList(),
    val space: String? = null,
    val updated_at: String? = null,
    val url: String = "",
    val recurrence: String? = null,
    val reminders: List<Long> = emptyList(),
)

/** `status`: active, in_progress, waiting, done, archived. */
@Serializable
data class TaskBody(
    val title: String? = null,
    val description: String? = null,
    val status: String? = null,
    val start_at: String? = null,
    val due_at: String? = null,
    val tags: List<String>? = null,
    val recurrence: String? = null,
    val reminders: List<Long>? = null,
    val expected_updated: String? = null,
)

/** `current` is the task as it is now; null for another reason (`message` says which). */
@Serializable
data class TaskChanged(
    val error: String = "",
    val message: String = "",
    val current: Task? = null,
)

/** The 409 of a change made from an older copy. */
@Serializable
data class TaskConflict(
    val detail: TaskChanged = TaskChanged(),
)

/** `next` is the cursor of the page after this one, "" at the end. */
@Serializable
data class TaskPage(
    val items: List<Task> = emptyList(),
    val next: String = "",
)

/** A lesson or an examination of the month; `end` and `number` come with a lesson only. `kind`: class, exam. */
@Serializable
data class TeachingCalendarRow(
    val uid: String = "",
    val kind: String = "",
    val date: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val number: Long = 0,
    val label: String = "",
    val session: TeachingSession? = null,
    val plan_items: List<TeachingPlanLink> = emptyList(),
)

/** `planned` is how many of the `lessons` have a plan. */
@Serializable
data class TeachingCard(
    val uid: String = "",
    val title: String = "",
    val class_name: String = "",
    val track: String = "",
    val tag: String = "",
    val students: Long = 0,
    val lessons: Long = 0,
    val planned: Long = 0,
    val next_lesson: TeachingLesson? = null,
    val next_exam: TeachingEvaluation? = null,
)

/** A class; `year` and `programme` are uids. */
@Serializable
data class TeachingCourse(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val class_name: String = "",
    val track: String = "",
    val summary: String = "",
    val tag: String = "",
    val space: String = "",
    val year: String = "",
    val programme: String = "",
)

/** `lessons` are those of `month` (YYYY-MM), examinations among them. */
@Serializable
data class TeachingCourseDetail(
    val course: TeachingCourse = TeachingCourse(),
    val year: TeachingYear = TeachingYear(),
    val month: String = "",
    val timetable: List<TeachingSlot> = emptyList(),
    val units: List<TeachingUnit> = emptyList(),
    val evaluations: List<TeachingEvaluation> = emptyList(),
    val readings: List<TeachingReading> = emptyList(),
    val students: List<TeachingStudent> = emptyList(),
    val lessons: List<TeachingCalendarRow> = emptyList(),
)

/** An examination; `exam` is a worksheet's uid, `plans` are the uids of notes. `weight` is a percent. */
@Serializable
data class TeachingEvaluation(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val form: String = "",
    val weight: Double? = null,
    val elimination: Boolean = false,
    val date: String = "",
    val start: String = "",
    val description: String = "",
    val exam: String = "",
    val plans: List<String> = emptyList(),
)

@Serializable
data class TeachingLesson(
    val uid: String = "",
    val kind: String = "",
    val date: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val number: Long = 0,
    val label: String = "",
)

@Serializable
data class TeachingNextExam(
    val course: String = "",
    val row: TeachingEvaluation = TeachingEvaluation(),
    val worksheet: Boolean = false,
)

/** `plans` are titles. */
@Serializable
data class TeachingNextLesson(
    val course: String = "",
    val row: TeachingLesson = TeachingLesson(),
    val plans: List<String> = emptyList(),
)

/** `plans` is how many notes the lessons link. */
@Serializable
data class TeachingOverview(
    val year: TeachingYear = TeachingYear(),
    val classes: List<TeachingCard> = emptyList(),
    val next_lesson: TeachingNextLesson? = null,
    val next_exam: TeachingNextExam? = null,
    val plans: Long = 0,
)

/** `linked` is how many lessons and examinations link the note. */
@Serializable
data class TeachingPlan(
    val uid: String = "",
    val title: String = "",
    val updated_at: String? = null,
    val tags: List<String> = emptyList(),
    val linked: Long = 0,
)

@Serializable
data class TeachingPlanLink(
    val uid: String = "",
    val title: String = "",
)

@Serializable
data class TeachingPlans(
    val items: List<TeachingPlan> = emptyList(),
)

@Serializable
data class TeachingReading(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val author: String = "",
    val locator: String = "",
    val category: String = "",
)

/** What is written on one lesson or examination, `event_uid`. */
@Serializable
data class TeachingSession(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val event_uid: String = "",
    val date: String = "",
    val plans: List<String> = emptyList(),
    val exam: String = "",
    val note: String = "",
    val unit: String = "",
)

@Serializable
data class TeachingSlot(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val weekday: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val weeks: String = "",
    val series_uid: String = "",
)

@Serializable
data class TeachingStudent(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val name: String = "",
    val class_name: String = "",
    val school: String = "",
    val phone: String = "",
    val email: String = "",
    val notes: String = "",
)

@Serializable
data class TeachingUnit(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val description: String = "",
    val hours: Double? = null,
    val competences: List<String> = emptyList(),
    val contents: String = "",
)

/** `variants` is how many exams it prints, `total` the points of one. */
@Serializable
data class TeachingWorksheet(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val subtitle: String = "",
    val variants: Double? = null,
    val overlap: String = "",
    val shuffle: Boolean = false,
    val instructions: String = "",
    val minutes: Double? = null,
    val total: Double? = null,
    val single: Boolean = false,
    val duplex: Boolean = false,
    val answers: Boolean = false,
    val scores: Boolean = false,
    val fields: Boolean = false,
    val show_points: Boolean = false,
    val document: String = "",
)

@Serializable
data class TeachingWorksheets(
    val items: List<TeachingWorksheet> = emptyList(),
)

/** `holidays` is the name of the holiday calendar the lessons skip. */
@Serializable
data class TeachingYear(
    val uid: String = "",
    val module: String = "",
    val kind: String = "",
    val parent: String = "",
    val title: String = "",
    val stage: String = "",
    val position: Long = 0,
    val created_at: String = "",
    val updated_at: String = "",
    val terms: Map<String, List<String>> = emptyMap(),
    val start: String = "",
    val end: String = "",
    val holidays: String = "",
)

/** Time set aside for Work, Leisure, Sleep or Transport: not an event, not a task. `from_rule` is true for time from a weekly rule (Settings > Calendar > Time allocations); `uid` is null for a rule's day that was never changed. Hours are HH:MM. `kind`: work, leisure, sleep, transport. */
@Serializable
data class TimeAllocation(
    val from_rule: Boolean = false,
    val rule_uid: String? = null,
    val uid: String? = null,
    val day: String = "",
    val kind: String = "",
    val label: String = "",
    val aim: String = "",
    val start: String = "",
    val end: String = "",
    val tasks: List<AllocationTask> = emptyList(),
)

/** `kind`: work, leisure, sleep, transport. */
@Serializable
data class TimeAllocationBody(
    val kind: String,
    val day: String,
    val start: String,
    val end: String,
    val aim: String? = null,
    val tasks: List<String>? = null,
)

@Serializable
data class TimeAllocations(
    val items: List<TimeAllocation> = emptyList(),
)

/** Sleep or leisure time; `days` are weekday names in English. */
@Serializable
data class TimeBlock(
    val uid: String = "",
    val kind: String = "",
    val label: String = "",
    val start_time: String = "",
    val end_time: String = "",
    val days: List<String> = emptyList(),
)

@Serializable
data class TimeBlocks(
    val items: List<TimeBlock> = emptyList(),
)

@Serializable
data class TokenInfo(
    val scopes: List<String> = emptyList(),
    val kind: String = "",
    val name: String = "",
)

/** A library entry. `cited_work`: there is no file behind it. `url` is its own link, `url_in_app` its page in Curo. */
@Serializable
data class TrackedCitation(
    val uid: String = "",
    val type: String = "",
    val title: String = "",
    val subtitle: String = "",
    val authors: List<CitationAuthor> = emptyList(),
    val editors: String = "",
    val year: String = "",
    val container_title: String = "",
    val publisher: String = "",
    val place: String = "",
    val edition: String = "",
    val volume: String = "",
    val issue: String = "",
    val pages: String = "",
    val doi: String = "",
    val isbn: String = "",
    val issn: String = "",
    val url: String = "",
    val accessed: String = "",
    val institution: String = "",
    val degree: String = "",
    val keywords: List<String> = emptyList(),
    val note: String = "",
    val created_at: String? = null,
    val updated_at: String? = null,
    val display: String = "",
    val url_in_app: String = "",
    val cited_work: Boolean = false,
    val media: CitationTracking = CitationTracking(),
)

/** `amount` is above zero but for a balance correction (type adjustment), which keeps its sign. `to_amount` is what a transfer between two currencies arrives as, in the other account's currency; null for everything else. */
@Serializable
data class Transaction(
    val uid: String = "",
    val date: String = "",
    val description: String = "",
    val account_uid: String = "",
    val to_account_uid: String? = null,
    val type: String = "",
    val amount: Long = 0,
    val to_amount: Long? = null,
    val tags: List<String> = emptyList(),
    val created_at: String? = null,
)

@Serializable
data class Transactions(
    val items: List<Transaction> = emptyList(),
    val next: Long? = null,
)

@Serializable
data class TrashBody(
    val id: String,
)

@Serializable
data class Uid(
    val uid: String = "",
)

@Serializable
data class UidsBody(
    val uids: List<String>,
)

/** The classes of one kind. `limit` is how many may be missed and `left` how many still may, null without a limit. `kind`: lecture, seminar, lab. */
@Serializable
data class UniversityAttendance(
    val kind: String = "",
    val label: String = "",
    val total: Long = 0,
    val held: Long = 0,
    val missed: Long = 0,
    val limit: Long? = null,
    val left: Long? = null,
    val over: Boolean = false,
    val at_risk: Boolean = false,
)

/** One class; `number` counts those of its kind. */
@Serializable
data class UniversityClass(
    val date: String = "",
    val start: String = "",
    val kind: String = "",
    val number: Long = 0,
    val status: String = "",
    val content: String = "",
)

/** `met` is null while it cannot be known yet. */
@Serializable
data class UniversityCondition(
    val label: String = "",
    val met: Boolean? = null,
)

/** `grade` is the final one, null until every part has its grade; `grade_so_far` comes before it. */
@Serializable
data class UniversityDiscipline(
    val name: String = "",
    val teachers: List<String> = emptyList(),
    val attendance: List<UniversityAttendance> = emptyList(),
    val grade: Double? = null,
    val grade_so_far: Double? = null,
    val passed: Boolean? = null,
    val url: String = "",
)

/** `course_sheet` holds every field of the sheet by its key. */
@Serializable
data class UniversityDisciplineDetail(
    val name: String = "",
    val semester: UniversitySemester = UniversitySemester(),
    val teachers: List<String> = emptyList(),
    val course_sheet: Map<String, String> = emptyMap(),
    val timetable: List<UniversitySlot> = emptyList(),
    val evaluation: List<UniversityEvaluation> = emptyList(),
    val grade: Double? = null,
    val grade_so_far: Double? = null,
    val passing_grade: Double = 0.0,
    val passed: Boolean? = null,
    val exams: List<UniversityExam> = emptyList(),
    val readings: List<UniversityReading> = emptyList(),
    val attendance: List<UniversityAttendance> = emptyList(),
    val classes: List<UniversityClass> = emptyList(),
    val url: String = "",
)

/** A way of evaluating. `weight` is a percent of the grade, null for one that only has to be passed; `eligible` says whether its conditions are met. */
@Serializable
data class UniversityEvaluation(
    val id: String = "",
    val name: String = "",
    val weight: Double? = null,
    val min_grade: Double? = null,
    val grade: Double? = null,
    val passed: Boolean? = null,
    val eligible: Boolean? = null,
    val conditions: List<UniversityCondition> = emptyList(),
)

/** An exam or another graded milestone. `date` is its day, or else its deadline `due`; `weight` is a percent of the grade. `status` is its task's, null without one. */
@Serializable
data class UniversityExam(
    val uid: String = "",
    val discipline: String = "",
    val title: String = "",
    val way: String? = null,
    val weight: Double? = null,
    val date: String? = null,
    val start: String? = null,
    val end_day: String? = null,
    val end: String? = null,
    val location: String? = null,
    val due: String? = null,
    val notes: String? = null,
    val status: String? = null,
    val event_uid: String? = null,
    val task_uid: String? = null,
    val days_left: Long? = null,
)

@Serializable
data class UniversityExams(
    val items: List<UniversityExam> = emptyList(),
)

/** Times are the server's own, YYYY-MM-DDTHH:MM for a class; `start` and `end` of an exam are HH:MM or empty. */
@Serializable
data class UniversityNext(
    val semester: String? = null,
    val next_class: NextClass? = null,
    val next_due: NextDue? = null,
)

@Serializable
data class UniversityOverview(
    val semester: UniversitySemester? = null,
    val semesters: List<UniversitySemester> = emptyList(),
    val disciplines: List<UniversityDiscipline> = emptyList(),
)

/** `citation_id` is the uid of its library entry, or "". */
@Serializable
data class UniversityReading(
    val task_uid: String = "",
    val title: String = "",
    val author: String = "",
    val locator: String = "",
    val category_label: String = "",
    val due: String = "",
    val status: String = "",
    val citation_id: String = "",
)

@Serializable
data class UniversitySemester(
    val uid: String = "",
    val name: String = "",
    val start_date: String? = null,
    val end_date: String? = null,
    val class_end_date: String? = null,
    val exam_start: String? = null,
    val exam_end: String? = null,
)

/** A weekly class; `weeks` says which weeks, `first` and `last` are dates. */
@Serializable
data class UniversitySlot(
    val series_uid: String = "",
    val kind: String = "",
    val weekday: String = "",
    val start: String = "",
    val end: String = "",
    val room: String = "",
    val weeks: String = "",
    val first: String = "",
    val last: String = "",
)

/** A film or an episode in the Videos folder; `year` is a film's, `show`, `season` and `episode` an episode's ("" and 0 otherwise). `play`: direct opens as it is, repack once prepared, unsupported not at all. `reading`: its length and codecs are not known yet. `version` changes with the file. `entry` is the uid of its Library entry, or "". `kind`: film, episode. `play`: direct, repack, unsupported. */
@Serializable
data class Video(
    val uid: String = "",
    val kind: String = "",
    val title: String = "",
    val show: String = "",
    val season: Long = 0,
    val episode: Long = 0,
    val year: String = "",
    val path: String = "",
    val added_at: String = "",
    val version: Long = 0,
    val duration: Double = 0.0,
    val play: String = "",
    val hevc: Boolean = false,
    val reading: Boolean = false,
    val subtitles: List<VideoSubtitle> = emptyList(),
    val position: Double = 0.0,
    val watched: Boolean = false,
    val played_at: String = "",
    val entry: String = "",
)

/** `state`: "ready", "running", or why the video cannot be prepared. `kind`: film, episode. `play`: direct, repack, unsupported. */
@Serializable
data class VideoDetail(
    val uid: String = "",
    val kind: String = "",
    val title: String = "",
    val show: String = "",
    val season: Long = 0,
    val episode: Long = 0,
    val year: String = "",
    val path: String = "",
    val added_at: String = "",
    val version: Long = 0,
    val duration: Double = 0.0,
    val play: String = "",
    val hevc: Boolean = false,
    val reading: Boolean = false,
    val subtitles: List<VideoSubtitle> = emptyList(),
    val position: Double = 0.0,
    val watched: Boolean = false,
    val played_at: String = "",
    val entry: String = "",
    val state: String = "",
)

@Serializable
data class VideoList(
    val items: List<Video> = emptyList(),
)

@Serializable
data class VideoPlaceBody(
    val position: Double? = null,
    val duration: Double? = null,
    val watched: Boolean? = null,
)

/** `state`: "ready", "running", or why the video cannot be prepared. */
@Serializable
data class VideoState(
    val state: String = "",
)

@Serializable
data class VideoSubtitle(
    val id: String = "",
    val label: String = "",
)

/** A dictionary gives `entries`, Wikipedia a `summary`; both are empty when nothing was found. */
@Serializable
data class WordDefinition(
    val title: String = "",
    val source: String = "",
    val url: String = "",
    val entries: List<WordMeaning> = emptyList(),
    val summary: String = "",
)

/** `pos` is the part of speech. */
@Serializable
data class WordMeaning(
    val pos: String = "",
    val defs: List<String> = emptyList(),
)

@Serializable
data class WorksBody(
    val uids: List<String>? = null,
)

@Serializable
data class Written(
    val written: Long = 0,
)
