"""Curocast in the browser, a page of its own like Curosound's and Curotrack's (István 2026-12-26): the feeds you follow, their
articles and your saved links (feeds.py keeps them).

Before Curo, Feeds lived first on a page of its own, then inside Pineart (2026-12-24). Pineart is its own app again, so the articles
come home to Curocast, which needs Curotrack (plugins.py): later Curotrack lists the shows and sources you follow, while the episodes
and articles stay here. The page (templates/curocast.html, static/curocast/) calls the JSON below with its session, like the rest
of the web app; phones keep /api/v1/feeds.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import FileResponse, RedirectResponse, Response, StreamingResponse

from . import comics, episodes as webcomic, feeds, collections as feeds_collections, podcasts
from ... import plugins
from ...deps import get_db, picture_db, templates

router = APIRouter(tags=["curocast"])
_STATUS = {"invalid": 400, "not_found": 404, "conflict": 409, "exists": 409, "unreachable": 502, "not_a_feed": 422}


def _run(run, *args, **kwargs):
    try:
        return run(*args, **kwargs)
    except feeds.FeedsError as exc:
        raise HTTPException(status_code=_STATUS.get(exc.code, 400), detail={"error": exc.code, "message": str(exc)}) from None


@router.get("/curocast")
def page(request: Request):
    # Art on: a picture can be saved there (through /api/v1, as Art's own page does; Curocast never imports Art).
    return templates.TemplateResponse("curocast.html", {"request": request, "art_on": plugins.is_on("pineart")})


@router.get("/curocast/data/side")
def side(conn=Depends(get_db)) -> dict[str, Any]:
    """The sidebar's counts, the feeds followed (grouped by the page from their keyword) and, in a group of their own, the shows."""
    shows = [{k: s[k] for k in ("uid", "title", "new", "has_image", "own_picture", "track_uid", "keyword", "pinned")} for s in podcasts.shows(conn)]
    return {**feeds.counts(conn), "feeds": feeds.list_sources(conn, "articles"), "shows": shows, "collections": feeds_collections.list_all(conn)}


@router.get("/curocast/data/stats")
def stats(conn=Depends(get_db)) -> dict[str, Any]:
    """Home's figures (feeds.home_stats)."""
    return feeds.home_stats(conn)


@router.get("/curocast/data/items")
def items(state: str = "unread", source: str = "", keyword: str = "", q: str = "", before: str = "", conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds.list_items, conn, source=source, keyword=keyword, state=state, q=q, before=before, limit=40)


# ---- Collections: one stream from several sources, articles and episodes together ----

@router.post("/curocast/data/collections", status_code=201)
def new_collection(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds_collections.create, conn, body)


@router.patch("/curocast/data/collections/{uid}")
def change_collection(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds_collections.change, conn, uid, {k: v for k, v in body.items() if k in ("name", "icon", "keywords", "kinds", "sources", "add", "leave")})


@router.delete("/curocast/data/collections/{uid}")
def delete_collection(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds_collections.delete, conn, uid)


@router.get("/curocast/data/collections/{uid}/items")
def collection_items(uid: str, state: str = "unread", only: str = "", q: str = "", before: str = "", conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds_collections.stream, conn, uid, state=state, only=only, q=q, before=before)


@router.post("/curocast/data/collections/{uid}/read-all")
def collection_read_all(uid: str, conn=Depends(get_db)) -> dict[str, int]:
    return _run(feeds_collections.mark_all_read, conn, uid)


@router.put("/curocast/data/feeds/{uid}/collections")
def file_source(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return {"collections": _run(feeds_collections.file_source, conn, uid, body.get("collections"))}


@router.post("/curocast/data/items/{uid}")
def mark(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds.mark_item, conn, uid, {k: v for k, v in body.items() if k in ("read", "seen", "starred")})


@router.post("/curocast/data/read-all")
def read_all(body: dict[str, Any] = Body(default={}), conn=Depends(get_db)) -> dict[str, int]:
    return _run(feeds.mark_all_read, conn, str(body.get("source") or ""))


@router.post("/curocast/data/add", status_code=201)
def add(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    """The header's +: a feed is followed, any other page is kept as a link."""
    url = str(body.get("url") or "").strip()
    if not url:
        raise HTTPException(status_code=400, detail={"error": "invalid", "message": "Type or paste an address"})
    return _run(feeds.follow_or_save, conn, url)


@router.get("/curocast/data/feeds")
def sources(conn=Depends(get_db)) -> dict[str, Any]:
    return {"items": feeds.list_sources(conn, "articles")}


@router.post("/curocast/data/feeds", status_code=201)
def follow(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    url = str(body.get("url") or "").strip()
    if not url:
        raise HTTPException(status_code=400, detail={"error": "invalid", "message": "Type the address of a site or a feed"})
    return _run(feeds.add_source, conn, url, {})


@router.patch("/curocast/data/feeds/{uid}")
def change(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    was = _run(feeds.get_source, conn, uid)
    now = _run(feeds.change_source, conn, uid, {k: v for k, v in body.items() if k in ("title", "keyword", "importance", "keep_limit", "pinned", "shape_pick",
                                                                                      "every_pick", "tidy", "links", "archive", "chapters")})
    if now["archive"] and not was["archive"]:  # "Every episode, kept in Tracker" just turned on: the earlier episodes come in the background
        webcomic.fetch_archive(conn, uid)
    return now


# ---- a webcomic's whole run (episodes.py): the earlier episodes, its chapters, one comic in Tracker ----
@router.post("/curocast/data/feeds/{uid}/archive")
def fetch_archive(uid: str, conn=Depends(get_db)) -> dict[str, bool]:
    return {"started": _run(webcomic.fetch_archive, conn, uid)}


@router.get("/curocast/data/feeds/{uid}/chapters")
def chapters(uid: str, rule: str | None = None, conn=Depends(get_db)) -> dict[str, Any]:
    """The feed's episodes in chapters; `rule` tries one before it is kept (the Details' chapters row)."""
    if rule is not None:
        rule = _run(webcomic.check_rule, rule)
    return {"chapters": _run(webcomic.chapters, conn, uid, rule)}


@router.post("/curocast/data/feeds/{uid}/to-tracker")
def to_tracker(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    started = _run(webcomic.to_tracker, conn, uid)
    return {"started": started, "track_uid": _run(feeds.get_source, conn, uid)["track_uid"]}


# A picture of its own for a feed or podcast (its Details): the file itself as the body; GET serves whichever picture it shows.
@router.get("/curocast/data/feeds/{uid}/picture")
def feed_picture(uid: str, conn=Depends(picture_db)):  # a kept connection: a page shows many (TR-2)
    return podcast_cover(uid, conn)


@router.put("/curocast/data/feeds/{uid}/picture")
async def set_feed_picture(uid: str, request: Request, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.set_picture, conn, uid, await request.body())


@router.delete("/curocast/data/feeds/{uid}/picture")
def drop_feed_picture(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.drop_picture, conn, uid)


@router.post("/curocast/data/feeds/{uid}/refresh")
def refresh(uid: str, conn=Depends(get_db)) -> dict[str, int]:
    return {"new": _run(feeds.refresh_source, conn, uid)}


@router.delete("/curocast/data/feeds/{uid}")
def unfollow(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds.delete_source, conn, uid)


@router.get("/curocast/data/links")
def links(q: str = "", conn=Depends(get_db)) -> dict[str, Any]:
    return {"items": feeds.list_links(conn, q, sensitive=False)}


@router.post("/curocast/data/links", status_code=201)
def save_link(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds.save_link, conn, fields={k: body[k] for k in ("url", "title", "note") if k in body})


@router.delete("/curocast/data/links/{uid}")
def delete_link(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(feeds.delete_link, conn, uid)


@router.get("/curocast/data/settings")
def settings(conn=Depends(get_db)) -> dict[str, Any]:
    """Curocast's own settings: what a newly followed feed starts with, and the choices for it."""
    return {"new": feeds.new_defaults(conn), "importance": list(feeds.IMPORTANCE), "keep": list(feeds.KEEP_CHOICES)}


@router.post("/curocast/data/settings")
def save_settings(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return {"new": _run(feeds.set_new_defaults, conn, {k: v for k, v in body.items() if k in ("importance", "keep_limit")})}


@router.post("/curocast/data/opml")
async def import_opml(request: Request, conn=Depends(get_db)) -> dict[str, Any]:
    data = await request.body()
    if not data:
        raise HTTPException(status_code=400, detail={"error": "invalid", "message": "Choose an OPML file first"})
    since = feeds._stamp(feeds._now())
    done = _run(feeds.import_opml, conn, data)
    feeds_collections.from_keywords(conn, since)  # each OPML folder becomes a collection, as the keywords did
    return done


# ---- Podcasts (podcasts.py): the shows, their episodes, the place in each and the audio through Curo ----

@router.get("/curocast/data/podcasts")
def podcast_home(conn=Depends(get_db)) -> dict[str, Any]:
    """The Podcasts place: the shows followed and the episode to go on with."""
    return {"shows": podcasts.shows(conn), "resume": podcasts.last_heard(conn)}


@router.get("/curocast/data/podcasts/{uid}")
def podcast_show(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.show, conn, uid)


@router.get("/curocast/data/podcasts/{uid}/cover")
def podcast_cover(uid: str, conn=Depends(picture_db)):
    path = podcasts.cover_path(conn, uid)
    if path is None:
        raise HTTPException(status_code=404, detail={"error": "not_found", "message": "This podcast has no picture"})
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})


@router.post("/curocast/data/podcasts/{uid}/seen")
def podcast_seen(uid: str, conn=Depends(get_db)) -> dict[str, int]:
    """No episode of this show stays new ("all" for every show)."""
    return _run(podcasts.mark_show_seen, conn, "" if uid == "all" else uid)


@router.get("/curocast/data/episodes")
def episodes(state: str = "new", show: str = "", q: str = "", before: str = "", conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.episodes, conn, show=show, state=state, q=q, before=before)


@router.get("/curocast/data/episodes/{uid}")
def episode(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.episode, conn, uid)


@router.post("/curocast/data/episodes/{uid}")
def mark_episode(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    return _run(podcasts.mark, conn, uid, {k: v for k, v in body.items() if k in ("played", "new", "starred")})


@router.post("/curocast/data/episodes/{uid}/place")
def episode_place(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    """The player reports where it is (every few seconds while playing, on pause and when the page closes)."""
    return _run(podcasts.set_place, conn, uid, {k: v for k, v in body.items() if k in ("position", "duration", "ended")})


@router.get("/curocast/data/episodes/{uid}/audio")
def episode_audio(uid: str, request: Request, conn=Depends(get_db)):
    """The episode's audio, fetched from its host as the player asks for it (Range passed on, so seeking works)."""
    opened = _run(podcasts.stream, conn, uid, request.headers.get("range", ""))
    return StreamingResponse(opened.chunks(), status_code=opened.status, headers={**opened.headers, "Cache-Control": "no-store"})


# ---- Picture feeds and webcomics (comics.py): the pictures through Curo, the reader, the feed listed in Tracker ----

@router.get("/curocast/data/items/{uid}/text")
def article_text(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    """The whole text of an article for the reader (fulltext.py's safe tree): the feed's, or its page's when the feed sends an excerpt."""
    return _run(feeds.article_text, conn, uid)


@router.get("/curocast/data/items/{uid}/episode")
def comic_episode(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    """The episode for the reader; its pages start coming into Curo at once, so they are there when the reader asks."""
    found = _run(comics.episode, conn, uid)
    comics.fetch_ahead(conn, uid)
    return found


@router.get("/curocast/data/items/{uid}/pictures/{n}")
def comic_picture(uid: str, n: int, conn=Depends(get_db)):
    """The nth picture of an article, fetched from its site now; the browser keeps it a week."""
    got = _run(comics.picture, conn, uid, n)
    return Response(got.body, media_type=got.kind, headers={"Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff"})


@router.post("/curocast/data/items/{uid}/place")
def comic_place(uid: str, body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, float]:
    """The reader reports how far down the episode it is (while scrolling, at most every few seconds, and when the page closes)."""
    return _run(comics.set_place, conn, uid, body.get("fraction"))


@router.post("/curocast/data/reader")
def reader_settings(body: dict[str, Any] = Body(...), conn=Depends(get_db)) -> dict[str, Any]:
    """The reader's theme, brightness and margins: the Library reader's own settings, so both read alike."""
    from ..curotrack import interface

    return interface.save_reader_settings(conn, body)


@router.put("/curocast/data/feeds/{uid}/track")
def track_feed(uid: str, body: dict[str, Any] = Body(default={}), conn=Depends(get_db)) -> dict[str, Any]:
    """Lists the feed in Tracker as a Manga or Comic entry; each episode read counts one chapter there."""
    return _run(comics.track, conn, uid, str(body.get("kind") or "manga"), str(body.get("title") or ""))


@router.delete("/curocast/data/feeds/{uid}/track")
def untrack_feed(uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    return _run(comics.untrack, conn, uid)


@router.get("/curocast/data/tracked/{track_uid}")
def tracked_feed(track_uid: str, conn=Depends(get_db)) -> dict[str, Any]:
    """For Tracker's entry page: the feed listed under that entry and the episode to read next."""
    return _run(comics.tracked, conn, track_uid)


_OLD_TABS = {"all": "#/all", "starred": "#/saved", "links": "#/links"}


@router.get("/feeds")
def old_feeds_page(show: str = "unread"):
    """The old Feeds page's addresses (bookmarks, notifications, phones) open the same view in Curocast."""
    return RedirectResponse("/curocast" + _OLD_TABS.get(show, ""), status_code=301)


@router.get("/feeds/article/{uid}")
def old_article(uid: str):
    return RedirectResponse("/curocast#/all", status_code=301)
