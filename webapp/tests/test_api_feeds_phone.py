"""What the Feeds phone app reads since 2026-12-31 (thread "Catch the phone apps up for Curo 7"): each feed's shape, pin, pace and
picture, the collections, an article's whole text, a webtoon episode's pictures and place, all over /api/v1 with the app's scopes."""

from __future__ import annotations

import io

import pytest

from src.plugins.curocast import comics, feeds, podcasts
from tests.test_api_access import _bearer, _personal_token
from tests.test_feed_comics import RSS, TOON
from tests.test_feed_kinds import BLOG_EXCERPT, MASTODON, PAGE, YOUTUBE
from tests.test_podcasts import POD, SHOW, _Host
from tests.test_feeds import fake
from tests.test_music import client  # noqa: F401

ORIGIN = {"Origin": "http://testserver"}
TUBE = "https://www.youtube.com/feeds/videos.xml?channel_id=UCabc"
ROUTES = {TOON: RSS, "https://slow.example/feed": BLOG_EXCERPT, "https://slow.example/archives": PAGE, "https://mastodon.social/@ana.rss": MASTODON,
          TUBE: YOUTUBE, SHOW: POD}


@pytest.fixture
def phone(client, monkeypatch):  # noqa: F811
    monkeypatch.setattr(feeds, "http_get", fake(ROUTES))
    monkeypatch.setattr(comics, "fetch_ahead", lambda *a, **k: None)
    client.read = _bearer(_personal_token(client, "read:feeds")[1])
    client.write = _bearer(_personal_token(client, "write:feeds")[1])
    client.other = _bearer(_personal_token(client, "read:calendar")[1])
    return client


def _follow(phone, url: str) -> dict:
    made = phone.post("/api/v1/feeds", json={"url": url}, headers=phone.write)
    assert made.status_code == 201, made.text
    return made.json()


def test_the_server_announces_what_the_feeds_app_may_ask(phone):
    features = phone.get("/api/v1/server", headers=phone.read).json()["features"]
    assert {"feeds.kinds", "feeds.collections", "feeds.pins", "feeds.podcasts"} <= set(features)


def test_a_feed_tells_its_shape_pin_and_pace_and_the_phone_can_change_them(phone):
    toon = _follow(phone, TOON)
    assert (toon["shape"], toon["pinned"], toon["every_pick"], toon["has_picture"]) == ("episodes", False, 0, False)
    assert "kind" not in toon and "own_picture" not in toon, "only what the typed model names"
    changed = phone.patch(f"/api/v1/feeds/{toon['uid']}", json={"pinned": True, "every_pick": 60, "shape_pick": "pictures"}, headers=phone.write).json()
    assert (changed["pinned"], changed["every_pick"], changed["shape"], changed["shape_pick"]) == (True, 60, "pictures", "pictures")
    assert phone.patch(f"/api/v1/feeds/{toon['uid']}", json={"every_pick": 7}, headers=phone.write).status_code == 422
    assert phone.patch(f"/api/v1/feeds/{toon['uid']}", json={"pinned": False}, headers=phone.read).status_code == 403
    listed = phone.get("/api/v1/feeds", headers=phone.read).json()["items"]
    assert [(f["uid"], f["pinned"]) for f in listed] == [(toon["uid"], True)]
    assert phone.get(f"/api/v1/feeds/{toon['uid']}/picture", headers=phone.read).status_code == 404


def test_a_feed_picture_picked_on_the_web_reaches_the_phone(phone):
    from PIL import Image

    toon = _follow(phone, TOON)
    png = io.BytesIO()
    Image.new("RGB", (60, 60), (10, 200, 10)).save(png, "PNG")
    phone.put(f"/curocast/data/feeds/{toon['uid']}/picture", content=png.getvalue(), headers={**ORIGIN, "Content-Type": "image/png"})
    assert phone.get("/api/v1/feeds", headers=phone.read).json()["items"][0]["has_picture"] is True
    got = phone.get(f"/api/v1/feeds/{toon['uid']}/picture", headers=phone.read)
    assert (got.status_code, got.headers["content-type"]) == (200, "image/webp")
    assert phone.get(f"/api/v1/feeds/{toon['uid']}/picture", headers=phone.other).status_code == 403


def test_articles_carry_their_shape_pictures_and_a_posts_whole_text(phone):
    toon = _follow(phone, TOON)
    posts = _follow(phone, "@ana@mastodon.social")
    items = phone.get("/api/v1/feeds/items?state=all", headers=phone.read).json()["items"]
    episode = next(i for i in items if i["source"] == toon["uid"] and i["title"] == "Episode 2")
    assert (episode["shape"], episode["pictures"]) == ("episodes", 3)
    post = next(i for i in items if i["source"] == posts["uid"] and i["pictures"] == 1)
    assert post["shape"] == "posts" and post["blocks"][0][0] == "p", "a timeline shows the post whole"


def test_the_whole_text_of_an_article_comes_as_a_safe_tree(phone):
    blog = _follow(phone, "https://slow.example/feed")
    first = phone.get(f"/api/v1/feeds/items?source={blog['uid']}", headers=phone.read).json()["items"][0]
    got = phone.get(f"/api/v1/feeds/items/{first['uid']}/text", headers=phone.read)
    assert got.status_code == 200
    text = got.json()
    assert text["from"] == "page" and text["words"] > 150 and text["shape"] == "articles"
    assert all(isinstance(n, str) or n[0] in ("p", "h2", "h3", "h4", "figure", "blockquote", "ul", "ol", "pre", "table", "hr") for n in text["blocks"])
    assert phone.get(f"/api/v1/feeds/items/{first['uid']}/text", headers=phone.other).status_code == 403
    assert phone.get("/api/v1/feeds/items/nope/text", headers=phone.read).status_code == 404


def test_a_webtoon_episode_gives_its_pictures_neighbours_and_place(phone, monkeypatch):
    toon = _follow(phone, TOON)
    two, one = phone.get(f"/api/v1/feeds/items?source={toon['uid']}", headers=phone.read).json()["items"]
    got = phone.get(f"/api/v1/feeds/items/{two['uid']}/episode", headers=phone.read).json()
    assert got == {"uid": two["uid"], "pictures": 3, "previous": one["uid"], "next": "", "place": 0.0}
    monkeypatch.setattr(comics, "fetch", lambda url, referer: (200, b"\x89PNG..", "image/png"))
    picture = phone.get(f"/api/v1/feeds/items/{two['uid']}/pictures/1", headers=phone.read)
    assert (picture.status_code, picture.content) == (200, b"\x89PNG..")
    assert phone.get(f"/api/v1/feeds/items/{two['uid']}/pictures/9", headers=phone.read).status_code == 404
    placed = phone.post(f"/api/v1/feeds/items/{two['uid']}/place", json={"fraction": 0.5}, headers=phone.write)
    assert placed.json() == {"place": 0.5}
    assert phone.post(f"/api/v1/feeds/items/{two['uid']}/place", json={"fraction": 2}, headers=phone.write).status_code == 422
    assert phone.post(f"/api/v1/feeds/items/{two['uid']}/place", json={"fraction": 0.2}, headers=phone.read).status_code == 403
    assert phone.get(f"/api/v1/feeds/items/{two['uid']}/episode", headers=phone.read).json()["place"] == 0.5


def test_collections_list_what_they_gather(phone):
    toon = _follow(phone, TOON)
    blog = _follow(phone, "https://slow.example/feed")
    phone.patch(f"/api/v1/feeds/{blog['uid']}", json={"keyword": "History"}, headers=phone.write)
    made = phone.post("/curocast/data/collections", json={"name": "Reading"}, headers=ORIGIN).json()
    phone.patch(f"/curocast/data/collections/{made['uid']}", json={"keywords": ["history"], "sources": [toon["uid"]]}, headers=ORIGIN)
    found = phone.get("/api/v1/feeds/collections", headers=phone.read)
    assert found.status_code == 200
    reading = next(c for c in found.json()["items"] if c["uid"] == made["uid"])
    assert (reading["name"], reading["sources"], reading["by_keyword"], reading["keywords"]) == ("Reading", [toon["uid"]], [blog["uid"]], ["history"])
    assert reading["new"] > 0
    assert phone.get("/api/v1/feeds/collections", headers=phone.other).status_code == 403


def test_a_collection_can_gather_a_kind_every_video_feed_now_and_later(phone):
    blog = _follow(phone, "https://slow.example/feed")
    made = phone.post("/curocast/data/collections", json={"name": "Videos"}, headers=ORIGIN).json()
    assert phone.patch(f"/curocast/data/collections/{made['uid']}", json={"kinds": ["films"]}, headers=ORIGIN).status_code == 400
    assert phone.patch(f"/curocast/data/collections/{made['uid']}", json={"kinds": ["videos"]}, headers=ORIGIN).json()["kinds"] == ["videos"]
    tube = _follow(phone, TUBE)
    assert tube["shape"] == "videos"
    videos = next(c for c in phone.get("/api/v1/feeds/collections", headers=phone.read).json()["items"] if c["uid"] == made["uid"])
    assert (videos["kinds"], videos["by_keyword"], videos["sources"]) == (["videos"], [tube["uid"]], []), "the video feed followed later joins"
    assert blog["uid"] not in videos["by_keyword"]
    stream = phone.get(f"/curocast/data/collections/{made['uid']}/items?state=all").json()["items"]
    assert stream and {i["source"] for i in stream} == {tube["uid"]}
    phone.patch(f"/api/v1/feeds/{tube['uid']}", json={"shape_pick": "articles"}, headers=phone.write)
    videos = next(c for c in phone.get("/api/v1/feeds/collections", headers=phone.read).json()["items"] if c["uid"] == made["uid"])
    assert videos["by_keyword"] == [], "shown as articles, it leaves"


def test_the_phone_lists_plays_and_keeps_the_place_of_podcast_episodes(phone, monkeypatch):
    show = _follow(phone, SHOW)
    assert show["shape"] == "podcast"
    assert all(i["source"] != show["uid"] for i in phone.get("/api/v1/feeds/items?state=all", headers=phone.read).json()["items"]), "episodes are their own list"
    new = phone.get(f"/api/v1/feeds/episodes?show={show['uid']}", headers=phone.read)
    assert new.status_code == 200
    items = new.json()["items"]
    assert [e["title"] for e in items][:3] == ["Ep 3: Rome", "Ep 2: Dacia", "Ep 1: Troy"]
    rome = items[0]
    assert (rome["show"], rome["duration"], rome["position"], rome["has_audio"], rome["new"]) == (show["uid"], 3725, 0, True, True)
    placed = phone.post(f"/api/v1/feeds/episodes/{rome['uid']}/place", json={"position": 600, "duration": 3725}, headers=phone.write)
    assert placed.status_code == 200 and (placed.json()["position"], placed.json()["played"], placed.json()["new"]) == (600, False, False)
    going = phone.get("/api/v1/feeds/episodes?state=progress", headers=phone.read).json()["items"]
    assert [e["uid"] for e in going] == [rome["uid"]], "Go on listening"
    heard = phone.post(f"/api/v1/feeds/episodes/{rome['uid']}/place", json={"position": 3000, "duration": 3725}, headers=phone.write).json()
    assert heard["played"] and heard["read"], "past three quarters it is heard"
    assert phone.post(f"/api/v1/feeds/episodes/{rome['uid']}/place", json={"position": -1}, headers=phone.write).status_code == 422
    assert phone.post(f"/api/v1/feeds/episodes/{rome['uid']}/place", json={"position": 1}, headers=phone.read).status_code == 403
    marked = phone.patch(f"/api/v1/feeds/episodes/{rome['uid']}", json={"played": False, "starred": True}, headers=phone.write).json()
    assert (marked["played"], marked["position"], marked["starred"]) == (False, 0, True)
    assert phone.get("/api/v1/feeds/episodes?state=nothing", headers=phone.read).status_code == 422
    assert phone.get("/api/v1/feeds/episodes", headers=phone.other).status_code == 403
    host = _Host()
    real = podcasts.httpx.Client
    monkeypatch.setattr(podcasts.httpx, "Client", lambda **kw: real(transport=host, **{k: v for k, v in kw.items() if k != "transport"}))
    monkeypatch.setattr(podcasts.link_preview, "public", lambda url: True)
    part = phone.get(f"/api/v1/feeds/episodes/{rome['uid']}/audio", headers={**phone.read, "Range": "bytes=2-5"})
    assert (part.status_code, part.content, part.headers["content-type"]) == (206, b"2345", "audio/mpeg")
    assert phone.get(f"/api/v1/feeds/episodes/{rome['uid']}/audio", headers=phone.other).status_code == 403
    assert phone.get("/api/v1/feeds/episodes/nope/audio", headers=phone.read).status_code == 404
