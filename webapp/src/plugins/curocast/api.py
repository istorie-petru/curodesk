"""Feeds and saved links over /api/v1 (read:feeds, write:feeds): the sources, the articles and the links; the Feeds app reads and marks them.

Feature document: docs/canon.md (11. Feeds)
"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import Body, Depends, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, StreamingResponse

from ... import api_contract, access_tokens, api_activity
from . import collections as feeds_collections, comics, feeds, podcasts
from ...log import get_logger
from ...api_auth import require
from ...api_contract import takes
from ...api_models import bodies
from ...api_models import feeds as m
from ...deps import get_db

logger = get_logger(__name__)


def _bare(item: dict[str, Any]) -> dict[str, Any]:
    """An article as /api/v1's FeedItem has it (shape, pictures, has_text and a post's blocks since feeds.kinds)."""
    return item

router = api_contract.router("/api/v1")
_STATUS = {"conflict": 409, "not_found": 404, "invalid": 422, "not_a_feed": 422, "unreachable": 502}
Limit = Annotated[int, Query(ge=1, le=200)]


def _run(run, *args, **kwargs):
    try:
        return run(*args, **kwargs)
    except feeds.FeedsError as exc:
        raise HTTPException(status_code=_STATUS[exc.code], detail={"error": exc.code, "message": str(exc)}) from None


def _log(conn, token, request: Request) -> None:
    access_tokens.log_activity(conn, token["uid"], "api", *api_activity.describe_request(conn, request.method, request.url.path))


@router.get("/feeds", response_model=m.FeedSources, operation_id="listFeeds")
def list_feeds(request: Request, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    _log(conn, token, request)
    return {"items": [feeds.for_api(f) for f in feeds.list_sources(conn)]}


@router.post("/feeds", status_code=201, response_model=m.FeedSource, operation_id="addFeed")
def add_feed(request: Request, body: takes(bodies.NewFeedBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    """Body: {"url": a feed or a page that has one, and optionally title, keyword, importance, keep_limit}."""
    _log(conn, token, request)
    return feeds.for_api(_run(feeds.add_source, conn, str(body.get("url") or ""), body))


@router.get("/feeds/items", response_model=m.FeedItems, operation_id="listFeedItems")
def list_items(request: Request, source: str = "", state: str = "all", q: str = "", before: str = "", importance: str = "", limit: Limit = 50,
               conn=Depends(get_db), token=Depends(require("read:feeds"))):
    _log(conn, token, request)
    found = _run(feeds.list_items, conn, source=source, state=state, q=q, before=before, importance=importance, limit=limit)
    found["items"] = [_bare(i) for i in found["items"]]
    return found


@router.post("/feeds/items/read", response_model=m.FeedMarked, operation_id="markFeedsRead")
def mark_all_read(request: Request, body: takes(bodies.FeedReadBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return feeds.mark_all_read(conn, str(body.get("source") or ""), str(body.get("before") or ""))


@router.patch("/feeds/items/{uid}", response_model=m.FeedItem, operation_id="markFeedItem")
def mark_item(request: Request, uid: str, body: takes(bodies.FeedItemBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _bare(_run(feeds.mark_item, conn, uid, body))


@router.get("/feeds/collections", response_model=m.FeedCollections, operation_id="listFeedCollections")
def list_collections(request: Request, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """The collections, as the web's sidebar lists them (feeds.collections); they are made and changed on the web."""
    _log(conn, token, request)
    return {"items": feeds_collections.list_all(conn)}


@router.get("/feeds/episodes", response_model=m.PodcastEpisodes, operation_id="listPodcastEpisodes")
def list_episodes(request: Request, show: str = "", state: str = "new", q: str = "", before: str = "", limit: Limit = 50,
                  conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """The podcasts' episodes, newest first (feeds.podcasts). `state`: new, all, progress (started, not heard; the last heard first),
    saved or heard; `show` keeps one podcast."""
    _log(conn, token, request)
    return _run(podcasts.episodes, conn, show=show, state=state, q=q, before=before, limit=limit)


@router.patch("/feeds/episodes/{uid}", response_model=m.PodcastEpisode, operation_id="markPodcastEpisode")
def mark_episode(request: Request, uid: str, body: takes(bodies.PodcastEpisodeBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    """Heard or not (`played`, the place back to the start), new or not (`new`), saved or not (`starred`)."""
    _log(conn, token, request)
    return _run(podcasts.mark, conn, uid, {k: v for k, v in body.items() if k in ("played", "new", "starred") and v is not None})


@router.post("/feeds/episodes/{uid}/place", response_model=m.PodcastEpisode, operation_id="setPodcastPlace")
def episode_place(uid: str, body: takes(bodies.PodcastPlaceBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    """The player reports where it is, every few seconds while playing, on pause and at the end; past three quarters it is heard."""
    return _run(podcasts.set_place, conn, uid, {k: v for k, v in body.items() if k in ("position", "duration", "ended")})


@router.get("/feeds/episodes/{uid}/audio", operation_id="podcastAudio", **api_contract.binary("audio/*"))
def episode_audio(uid: str, request: Request, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """The episode's audio, fetched from its host by Curo as the player asks (Range passed on, so seeking works); the host never
    sees the phone."""
    opened = _run(podcasts.stream, conn, uid, request.headers.get("range", ""))
    return StreamingResponse(opened.chunks(), status_code=opened.status, headers={**opened.headers, "Cache-Control": "no-store"})


@router.get("/feeds/items/{uid}/text", response_model=m.FeedText, operation_id="feedItemText")
def item_text(request: Request, uid: str, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """The whole text of an article: the feed's own, or its page fetched once when the feed sends only an excerpt (feeds.kinds)."""
    _log(conn, token, request)
    return _run(feeds.article_text, conn, uid)


@router.get("/feeds/items/{uid}/episode", response_model=m.FeedEpisode, operation_id="feedEpisode")
def item_episode(request: Request, uid: str, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """An episode for the scroll reader; its pictures start coming into Curo at once, so they are there when the phone asks."""
    _log(conn, token, request)
    found = _run(comics.episode, conn, uid)
    comics.fetch_ahead(conn, uid)
    return {"uid": found["uid"], "pictures": found["pictures"], "previous": found["previous"], "next": found["next"], "place": found["place"]}


@router.get("/feeds/items/{uid}/pictures/{n}", operation_id="feedItemPicture", **api_contract.binary("image/*"))
def item_picture(uid: str, n: int, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """The nth picture of an article (0 first), fetched from its site by Curo, so the site never sees the phone."""
    got = _run(comics.picture, conn, uid, n)
    return Response(got.body, media_type=got.kind, headers={"Cache-Control": "private, max-age=604800", "X-Content-Type-Options": "nosniff"})


@router.post("/feeds/items/{uid}/place", response_model=m.FeedPlace, operation_id="setFeedItemPlace")
def item_place(request: Request, uid: str, body: takes(bodies.FeedPlaceBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    """Where the scroll reader was left in an episode, as the share scrolled (0 to 1)."""
    return _run(comics.set_place, conn, uid, body.get("fraction"))


@router.get("/feeds/{uid}/picture", operation_id="feedPicture", **api_contract.binary("image/webp"))
def feed_picture(uid: str, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    """A feed's picture: its own, picked on the web, or the one its feed names; 404 when it has none."""
    path = podcasts.cover_path(conn, uid)
    if path is None:
        raise HTTPException(status_code=404, detail={"error": "not_found", "message": "This feed has no picture"})
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})


@router.get("/feeds/opml", operation_id="exportOpml", **api_contract.binary("text/x-opml"))
def export_opml(request: Request, conn=Depends(get_db), token=Depends(require("read:feeds"))):
    _log(conn, token, request)
    return Response(feeds.export_opml(conn), media_type="text/x-opml")


@router.post("/feeds/opml", response_model=m.FeedImported, operation_id="importOpml", **api_contract.takes_bytes("text/x-opml"))
async def import_opml(request: Request, conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _run(feeds.import_opml, conn, await request.body())


@router.patch("/feeds/{uid}", response_model=m.FeedSource, operation_id="changeFeed")
def change_feed(request: Request, uid: str, body: takes(bodies.FeedBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return feeds.for_api(_run(feeds.change_source, conn, uid, body))


@router.post("/feeds/{uid}/refresh", response_model=m.FeedRefreshed, operation_id="refreshFeed")
def refresh_feed(request: Request, uid: str, conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    added = _run(feeds.refresh_source, conn, uid)
    return {**feeds.for_api(feeds.get_source(conn, uid)), "added": added}


@router.delete("/feeds/{uid}", response_model=m.FeedDeleted, operation_id="deleteFeed")
def delete_feed(request: Request, uid: str, conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _run(feeds.delete_source, conn, uid)


@router.get("/links", response_model=m.FeedLinks, operation_id="listLinks")
def list_links(request: Request, q: str = "", conn=Depends(get_db), token=Depends(require("read:feeds"))):
    _log(conn, token, request)
    return {"items": feeds.list_links(conn, q, sensitive=False)}


@router.post("/links", status_code=201, response_model=m.FeedLink, operation_id="createLink")
def create_link(request: Request, body: takes(bodies.LinkBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _run(feeds.save_link, conn, fields=body)


@router.patch("/links/{uid}", response_model=m.FeedLink, operation_id="changeLink")
def change_link(request: Request, uid: str, body: takes(bodies.LinkBody), conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _run(feeds.save_link, conn, uid=uid, fields=body)


@router.delete("/links/{uid}", response_model=m.FeedDeleted, operation_id="deleteLink")
def delete_link(request: Request, uid: str, conn=Depends(get_db), token=Depends(require("write:feeds"))):
    _log(conn, token, request)
    return _run(feeds.delete_link, conn, uid)
