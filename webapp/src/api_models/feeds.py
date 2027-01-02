"""Feeds, their articles and the saved links. canon: 11. Feeds"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import Field

from .common import Model

FeedImportance = Literal["high", "medium", "low"]
FeedShape = Literal["articles", "pictures", "episodes", "videos", "posts", "podcast"]


class FeedSource(Model):
    """`last_fetch` is empty before the first refresh; `last_error` is empty when the last one went well, `failures` counts those in a row."""

    uid: str
    url: str
    site_url: str
    title: str
    keyword: str
    importance: FeedImportance
    keep_limit: int
    last_fetch: str
    failures: int
    last_error: str
    unread: int
    shape: FeedShape = "articles"
    """How it is shown (feature feeds.kinds): guessed from its address and what it holds, or `shape_pick` when one was picked ("" =
    guessed). A podcast is "podcast": the phones leave it to the web, which plays it."""
    shape_pick: str = ""
    pinned: bool = False
    """Kept at the top of the lists (feature feeds.pins)."""
    every_pick: int = 0
    """How often it may be fetched, in minutes (0 = by itself, else 15, 60, 180, 720 or 1440)."""
    has_picture: bool = False
    """feedPicture sends its picture: its own, picked on the web, or the one its feed names."""


class FeedRefreshed(FeedSource):
    """`added` is how many articles are new."""

    added: int


class FeedSources(Model):
    items: list[FeedSource]


class FeedItem(Model):
    """An article; `source` is the uid of its feed. `seen`: opened, so it no longer calls for attention (no dot, not counted), yet it
    stays unread until marked read (Curocast's one rule, István 2026-12-26)."""

    uid: str
    source: str
    source_title: str
    keyword: str
    importance: FeedImportance
    title: str
    link: str
    author: str
    published: str
    summary: str
    read: bool
    seen: bool = False
    starred: bool
    shape: FeedShape = "articles"
    """Its feed's shape (feature feeds.kinds), so a mixed list shows each article as what it is."""
    pictures: int = 0
    """How many pictures it carries; feedItemPicture sends each, through Curo, so the site never sees the phone."""
    has_text: bool = False
    """The feed sent a text of its own; feedItemText sends the whole text either way."""
    blocks: list[Any] = []
    """A post's whole text (posts only, when not too long), as feedItemText's `blocks`."""


class FeedItems(Model):
    """`next` is what `before` takes for the page after this one, empty at the end."""

    items: list[FeedItem]
    next: str


class FeedMarked(Model):
    marked: int


class FeedDeleted(Model):
    """The uid of what was deleted."""

    deleted: str


class FeedImported(Model):
    """`skipped` says for each feed that was not added why."""

    added: int
    skipped: list[str]


class FeedLink(Model):
    """`cover` is the uid of a picture, empty when the link has none; linkCover sends it."""

    uid: str
    url: str
    title: str
    keywords: list[str]
    note: str
    summary: str
    created_at: str
    updated_at: str
    cover: str
    position: int


class FeedLinks(Model):
    items: list[FeedLink]


class FeedText(Model):
    """The whole text of an article (feature feeds.kinds). `blocks` is a safe tree, never markup: a node is a string or
    [tag, {attributes}, [children]] with the tags p, h2, h3, h4, blockquote, ul, ol, li, pre, code, em, strong, a (href), br, hr,
    figure, figcaption, img ({"n": the picture's number for feedItemPicture, "alt"}), sup, sub, s, table, thead, tbody, tr, td, th
    (colspan), dl, dt, dd. `from`: "feed" (its own text), "page" (the page, fetched once because the feed sends an excerpt), or ""
    (only the summary)."""

    uid: str
    shape: FeedShape
    from_: str = Field("", alias="from")
    blocks: list[Any]
    words: int


class FeedEpisode(Model):
    """An episode for the scroll reader (feature feeds.kinds): its pictures, the episodes before and after it in its feed ("" at
    either end) and the place it was left, as the share scrolled (0 to 1). Asking for it starts its pictures coming into Curo."""

    uid: str
    pictures: int
    previous: str
    next: str
    place: float


class FeedPlace(Model):
    place: float


class FeedCollection(Model):
    """A collection (feature feeds.collections): the feeds picked by hand (`sources`) and those its keywords bring (`by_keyword`, not
    already picked), and how many articles in it still call (`new`: unread and not yet opened). Collections are changed on the web."""

    uid: str
    name: str
    icon: str
    keywords: list[str]
    kinds: list[str] = []
    """The kinds it gathers by themselves (feature feeds.podcasts): every feed shown as one of them joins `by_keyword`."""
    sources: list[str]
    by_keyword: list[str]
    new: int


class FeedCollections(Model):
    items: list[FeedCollection]


class PodcastEpisode(Model):
    """A podcast's episode (feature feeds.podcasts); `show` is the uid of its podcast. `duration` and `position` are seconds; the place
    goes back to 0 once heard to the end. `new`: it still calls for attention; `read` and `played` come together by hearing it."""

    uid: str
    show: str
    show_title: str
    title: str
    link: str
    published: str
    summary: str
    audio_type: str
    audio_bytes: int
    duration: int
    position: int
    played: bool
    new: bool
    read: bool
    starred: bool
    heard_at: str
    has_audio: bool


class PodcastEpisodes(Model):
    """`next` is what `before` takes for the page after this one, empty at the end."""

    items: list[PodcastEpisode]
    next: str
