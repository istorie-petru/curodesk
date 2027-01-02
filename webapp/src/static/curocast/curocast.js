/* Curocast, a page of its own (István 2026-12-26), as Curosound's and Curotrack's: its sidebar (Unread, Saved, Links, the feeds by
   keyword, All feeds, Settings), the list of articles and, beside it, the article (plugins/curocast/router.py serves the JSON).
   The place is the hash (#/read/<article uid> is the scroll reader of a webcomic episode; #/, #/all, #/saved, #/kw/<keyword>, #/feed/<uid>, #/col/<uid>, #/collections, #/links, #/feeds, #/settings), so Back and a reload keep
   it. Opening an article marks it read; its own page opens in a new tab. Nothing here is ever shared without an account. */
(function () {
  "use strict";
  const view = document.getElementById("view");
  if (!view) return;
  const { h } = cd;
  const t = (text, vars) => (window.t ? window.t(text, vars) : text);
  const icon = (name) => cd.icon(name);
  const field = document.querySelector("[data-search]");
  const sideFeeds = document.querySelector("[data-side-feeds]"), sideShows = document.querySelector("[data-side-shows]");
  const sideCollections = document.querySelector("[data-side-collections]");
  const scrim = document.querySelector("[data-scrim]"), drawerButton = document.querySelector("[data-drawer]");
  const PHONE = window.matchMedia("(max-width:900px)");
  const TINTS = ["#D9650A", "#2f6f8f", "#6a579c", "#5f7a55", "#9a4b33", "#8E3B5A", "#3d6e9e", "#7a6a2f"];
  const STATES = { unread: "unread", all: "all", saved: "starred" };

  let side = { unread: 0, saved: 0, links: 0, podcasts: 0, feeds: [], shows: [], collections: [] };
  // Curo's one empty state (<cd-empty>, as on Tasks and Notes): a quiet line in a list, an icon and a title in the reading pane.
  const emptyLine = (text) => cd("empty", { title: text, size: "compact" });
  const emptyPane = (glyph, text) => cd("empty", { title: text, icon: glyph });
  let place = { name: "home" }, items = [], next = "", query = "", openUid = "", turn = 0, openSoon = "";

  // ---- small helpers ----
  const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url || ""; } };
  const safeUrl = (url) => (/^https?:\/\//i.test(url || "") ? url : "");
  const fail = (e) => cd.toast(e && e.message ? e.message : t("Something went wrong"), { variant: "error" });
  const tint = (key) => { let n = 0; for (const ch of String(key || "")) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return TINTS[n % TINTS.length]; };
  // A feed's tile: its first letter on its tint, or the picture picked in its Details (OWN_PICTURE: the feeds that have one, from the side).
  const OWN_PICTURE = new Map();
  const pictureOf = (uid) => "/curocast/data/feeds/" + encodeURIComponent(uid) + "/picture?v=" + (OWN_PICTURE.get(uid) || "");
  const tile = (key, title, cls) => {
    const el = h("span", { class: "cst-tile" + (cls ? " " + cls : ""), "aria-hidden": "true" }, ((title || "").replace(/^[^\p{L}\p{N}]+/u, "") || "?").charAt(0).toUpperCase());
    el.style.background = tint(key);
    if (OWN_PICTURE.has(key)) {
      const url = pictureOf(key), probe = new Image();
      probe.onload = () => { el.style.background = `center / cover no-repeat url("${url}")`; el.classList.add("has-picture"); };
      probe.src = url;
    }
    return el;
  };
  const keywordName = (k) => (k ? k.charAt(0).toUpperCase() + k.slice(1) : t("Not filed"));
  const iconBtn = (name, label, onclick, extra) => h("button", { type: "button", class: "icon-btn", title: label, "aria-label": label, onclick, ...(extra || {}) }, icon(name));

  async function call(method, url, body, raw) {
    const resp = await fetch(url, { method, credentials: "same-origin", headers: body && !raw ? { "Content-Type": "application/json" } : {}, body: raw ? body : body ? JSON.stringify(body) : undefined });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw Object.assign(new Error((data.detail && data.detail.message) || t("Something went wrong")), { status: resp.status });
    return data;
  }

  const dayOf = (iso) => (iso ? String(iso).slice(0, 10) : "");
  function dayLabel(iso) {
    if (!iso) return t("Undated");
    const then = new Date(dayOf(iso) + "T00:00:00"), now = new Date();
    now.setHours(0, 0, 0, 0);
    const days = Math.round((now - then) / 86400000);
    if (days === 0) return t("Today");
    if (days === 1) return t("Yesterday");
    return then.toLocaleDateString(document.documentElement.lang || undefined, { weekday: "long", day: "numeric", month: "long" });
  }
  function ago(iso) {
    if (!iso) return "";
    const then = new Date(String(iso).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? "" : "Z"));
    const hours = Math.floor((Date.now() - then) / 3600000);
    if (hours < 1) return t("now");
    if (hours < 24) return t("%(num)s h", { num: hours });
    return then.toLocaleDateString(document.documentElement.lang || undefined, { day: "numeric", month: "short" });
  }
  const timeOf = (iso) => (iso && iso.length >= 16 ? iso.slice(11, 16) : "");

  // ---- the place, from the hash (the old #links, #starred, #feeds still open their place) ----
  function readPlace() {
    const raw = decodeURIComponent(location.hash.split("?")[0].replace(/^#\/?/, ""));  // ?q= is the search (cd.searchKeep)
    const [first, ...rest] = raw.split("/");
    const old = { starred: "saved" };
    const name = old[first] || first || "home";
    if (name === "kw") return { name: "kw", keyword: rest.join("/") };
    if (name === "feed") return { name: "feed", uid: rest.join("/") };
    if (name === "col") return { name: "col", uid: (rest[rest.length - 1] === "edit" ? rest.slice(0, -1) : rest).join("/") };
    if (name === "podcast") return { name: "podcast", uid: rest.join("/") };
    if (name === "track") return { name: "track", uid: rest.join("/") };  // from Curotrack: the show its entry lists
    if (name === "read") return { name: "read", uid: rest.join("/") };  // a webcomic episode in the scroll reader
    return ["home", "unread", "all", "saved", "links", "feeds", "settings", "podcasts", "collections"].includes(name) ? { name } : { name: "home" };
  }
  const isList = () => ["unread", "all", "saved", "kw", "feed", "col"].includes(place.name);

  function markNav() {
    const here = place.name === "kw" ? "kw/" + place.keyword : ["feed", "podcast", "col"].includes(place.name) ? place.name + "/" + place.uid : place.name;
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const on = a.dataset.nav === here || (a.dataset.nav === "home" && ["unread", "all", "podcasts"].includes(here));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  // ---- the sidebar: counts and the feeds by keyword ----
  // What the sidebar knows decides most pages: until it came they wait (Loading), and if it never came they say so with Retry,
  // never "You follow nothing yet" (István 2026-12-31, loading audit). A later failure keeps what was read before.
  let sideState = "loading";
  async function loadSide() {
    try { side = await call("GET", "/curocast/data/side"); sideState = "ok"; } catch (e) { if (sideState !== "ok") sideState = "failed"; return; }
    for (const f of [...side.feeds, ...side.shows]) { if (f.own_picture) { if (!OWN_PICTURE.has(f.uid)) OWN_PICTURE.set(f.uid, Date.now()); } else OWN_PICTURE.delete(f.uid); }
    paintSide();
  }
  async function retrySide() {
    sideState = "loading";
    view.replaceChildren(cd.loading());
    await loadSide();
    render();
  }
  const unreadable = (retry) => view.replaceChildren(cd.unreadable(retry || (() => render())));
  function paintSide() {
    const count = (name, n) => { const el = document.querySelector('[data-count="' + name + '"]'); if (el) el.textContent = n ? String(n) : ""; };
    count("home", side.unread + side.podcasts); count("saved", side.saved); count("links", side.links); count("feeds", side.feeds.length + side.shows.length); count("podcasts", side.podcasts);
    // The collections took the keyword folders' place (István 2026-12-26): the feeds stand one by one, the collections above.
    // Each with its own icon (István 2026-12-31), then All collections, the page that lists and edits them.
    if (sideCollections) sideCollections.replaceChildren(...(side.collections || []).map((c) => h("a", { href: "#/col/" + encodeURIComponent(c.uid), "data-nav": "col/" + c.uid, "data-collection": c.uid, title: c.name },
      icon(collectionIcon(c)), h("span", {}, c.name), h("em", {}, String(c.new || "")))),
      h("a", { href: "#/collections", "data-nav": "collections", title: t("All collections") }, icon("list"), h("span", {}, t("All collections")), h("em", {}, String((side.collections || []).length || ""))));
    const links = [];
    // With ~50 sources (István 2026-12-31) the sidebar keeps only the pinned favourites, and the one open; the rest are on All
    // feeds. While none of a kind is pinned, those with something new stand there instead, so the group is never empty for nothing.
    const here = (uid) => ["feed", "podcast"].includes(place.name) && place.uid === uid;
    const kept = (list, fresh) => { const pins = list.some((x) => x.pinned); return list.filter((x) => here(x.uid) || (pins ? x.pinned : fresh(x))); };
    kept(side.feeds, (f) => f.unread || f.failures >= 3).sort((a, b) => (a.title || host(a.url)).localeCompare(b.title || host(b.url))).forEach((f) => links.push(h("a", { href: "#/feed/" + encodeURIComponent(f.uid), "data-nav": "feed/" + f.uid, title: f.title || host(f.url), class: f.failures >= 3 ? "is-failing" : null },
      tile(f.uid, f.title || host(f.url)), h("span", {}, f.title || host(f.url)), h("em", {}, String(f.unread || "")))));
    sideFeeds.replaceChildren(...links);
    if (sideShows) sideShows.replaceChildren(...kept(side.shows || [], (s) => s.new).map((s) => h("a", { href: "#/podcast/" + encodeURIComponent(s.uid), "data-nav": "podcast/" + s.uid, "data-show": s.uid, title: s.title },
      cover(s.has_image ? s.uid : "", s.title, "is-side"), h("span", {}, s.title), h("em", {}, String(s.new || "")))));
    markNav();
  }
  const feedOf = (uid) => side.feeds.find((f) => f.uid === uid);
  const collectionOf = (uid) => (side.collections || []).find((c) => c.uid === uid);
  const collectionIcon = (c) => c.icon || (c.kinds && c.kinds.length === 1 ? KIND_ICONS[c.kinds[0]] : (c.keywords && c.keywords.length) || (c.kinds && c.kinds.length) ? "sparkles" : "layers");
  const gathered = (c) => c.sources.concat(c.by_keyword || []);
  const sourceOf = (uid) => feedOf(uid) || side.shows.find((s) => s.uid === uid);
  // What in a collection still calls moves with each article or episode quieted or called again.
  const countCollections = (source, by) => (side.collections || []).forEach((c) => { if (gathered(c).includes(source)) c.new = Math.max(0, c.new + by); });

  // ---- the list of articles and the article ----
  function listTitle() {
    if (place.name === "kw") return keywordName(place.keyword);
    if (place.name === "col") { const c = collectionOf(place.uid); return c ? c.name : t("Collection"); }
    if (place.name === "feed") { const f = feedOf(place.uid); return f ? f.title || host(f.url) : t("Feed"); }
    return { unread: t("Unread"), all: t("All articles"), saved: t("Saved") }[place.name];
  }
  function listCount() {
    if (place.name === "unread") return side.unread;
    if (place.name === "saved") return side.saved;
    if (place.name === "feed") { const f = feedOf(place.uid); return f ? f.unread : 0; }
    if (place.name === "col") { const c = collectionOf(place.uid); return c ? c.new : 0; }
    if (place.name === "kw") return side.feeds.filter((f) => (f.keyword || "").toLowerCase() === place.keyword).reduce((n, f) => n + f.unread, 0);
    return 0;
  }
  // A feed or a keyword shows its unread articles or all of them, as you pick; kept on this browser.
  const SHOW = "curocast-show-all";
  const showAll = () => { try { return localStorage.getItem(SHOW) === "1"; } catch (e) { return false; } };
  function stateNow() {
    if (["kw", "feed", "col"].includes(place.name)) return showAll() ? "all" : "unread";
    return STATES[place.name] || "unread";
  }

  async function loadItems(append) {
    const mark = ++turn;
    const params = { state: stateNow(), q: query, before: append ? next : "" };
    if (place.name === "kw") params.keyword = place.keyword;
    if (place.name === "feed") params.source = place.uid;
    const url = place.name === "col" ? "/curocast/data/collections/" + encodeURIComponent(place.uid) + "/items?" : "/curocast/data/items?";
    try {
      const got = await call("GET", url + new URLSearchParams(params));
      if (mark !== turn) return;
      items = append ? items.concat(got.items) : got.items;
      next = got.next;
      paintList();
      if (openSoon) { const a = items.find((x) => x.uid === openSoon); openSoon = ""; if (a) openArticle(a); }
    } catch (e) { if (mark === turn) { if (append || items.length) fail(e); else unreadable(); } }
  }

  function listHead() {
    const tools = [];
    const unreadHere = place.name !== "saved" && stateNow() === "unread";
    if (place.name === "col") tools.push(queueButton());
    if (unreadHere || place.name === "feed") tools.push(iconBtn("check-check", t("Mark all read"), markAllRead));
    if (place.name === "feed") {
      const f = feedOf(place.uid);
      if (f) tools.push(iconBtn("ellipsis", t("More"), (e) => feedMenu(f, e.currentTarget)));
    }
    if (place.name === "col") {
      const c = collectionOf(place.uid);
      if (c) tools.push(iconBtn("pencil", t("Edit"), () => { collectionWindow(c); }),
        iconBtn("ellipsis", t("More"), (e) => cd.menu(e.currentTarget, collectionItems(c), { label: c.name })));
    }
    const n = listCount();
    return h("div", { class: "cst-list-head" }, h("h1", {}, listTitle(), n ? h("small", {}, String(n)) : null), ...tools);
  }
  function show(all) {
    if (place.name === "unread" || place.name === "all") { location.hash = all ? "#/all" : "#/unread"; return; }
    try { localStorage.setItem(SHOW, all ? "1" : ""); } catch (e) { /* storage blocked */ }
    loadItems();
  }
  async function markAllRead() {
    const scoped = place.name === "feed" ? place.uid : "";
    if (place.name === "col") {  // its articles are read, its episodes stop being new and wait to be heard
      try { await call("POST", "/curocast/data/collections/" + encodeURIComponent(place.uid) + "/read-all"); } catch (e) { fail(e); return; }
    } else if (place.name === "kw") {  // a keyword: each of its feeds
      const feeds = side.feeds.filter((f) => (f.keyword || "").toLowerCase() === place.keyword && f.unread);
      try { for (const f of feeds) await call("POST", "/curocast/data/read-all", { source: f.uid }); } catch (e) { fail(e); }
    } else if (!scoped && !(await cd.confirm(t("Mark every unread article read?"), { confirmLabel: t("Mark all read") }))) {
      return;
    } else {
      try { await call("POST", "/curocast/data/read-all", { source: scoped }); } catch (e) { fail(e); return; }
    }
    cd.toast(t("Marked read"), { level: "quiet" });
    await loadSide();
    render();
  }

  function articleRow(a) {
    // A video (a YouTube channel's feed) never looks like an article in a mixed list (István 2027-01-02): its wide thumbnail with
    // the play mark, "Video" beside the time, and a click opens its site.
    const video = a.shape === "videos";
    const row = h("li", { class: "cst-row" + (video ? " is-video" : "") + looks(a) + (a.uid === openUid ? " is-open" : ""), tabindex: "0", "data-uid": a.uid },
      h("div", { class: "cst-row-src" }, tile(a.source, a.source_title), h("span", {}, a.source_title || host(a.link))),
      h("div", { class: "cst-row-time" }, a.starred ? h("span", { class: "cst-row-saved", title: t("Saved") }, icon("bookmark-check")) : null,
        video ? h("span", { class: "cst-row-kind" }, icon("circle-play"), t("Video")) : null, ago(a.published)),
      h("div", { class: "cst-row-title" + (a.title ? "" : " is-post") }, a.title || a.summary || host(a.link)),  // a post has no title: its words are it
      a.summary && a.title && !video ? h("div", { class: "cst-row-text" }, a.summary) : null,
      a.pictures ? h("span", { class: "cst-row-pic" }, h("img", { src: pictureUrl(a, 0), alt: "", loading: "lazy", decoding: "async" }), video ? h("span", { class: "cst-row-play" }, icon("play")) : null) : null);
    if (a.pictures) {
      row.classList.add("has-pic");
      // A picture that cannot be fetched (gone from its site) leaves the row as a row without one, never a broken image (FD-1)
      row.querySelector(".cst-row-pic img").addEventListener("error", () => { row.querySelector(".cst-row-pic").remove(); row.classList.remove("has-pic"); }, { once: true });
    }
    const go = () => (a.shape === "videos" ? watch(a) : openArticle(a));  // a video opens its site: Curo has no player
    row.addEventListener("click", go);
    row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    return row;
  }

  // How the page draws its list: a feed as its kind; a collection of one kind (István 2027-01-02: "Videos" gathering every YouTube
  // feed) as that kind too; anything mixed as rows.
  function pageLook() {
    if (place.name === "feed") return feedOf(place.uid) || {};
    const c = place.name === "col" ? collectionOf(place.uid) : null;
    const all = c ? gathered(c).map(sourceOf).filter(Boolean) : [];
    if (!all.length || all.some((x) => side.shows.includes(x)) || !all.every((x) => x.shape === all[0].shape)) return {};
    return { shape: all[0].shape, pictures: all.every((x) => x.pictures) };
  }
  function paintList() {
    const here = pageLook();
    if (here.shape === "videos") return paintVideos();
    if (here.shape === "posts" && !openUid) return paintPosts();
    if (here.pictures) return paintCards(here);
    const list = h("section", { class: "cst-list", "aria-label": t("Articles") }, listHead());
    if (!items.length) {
      const none = query ? t("No articles match.") : place.name === "col" && !gathered(collectionOf(place.uid) || { sources: [1] }).length
        ? t("This collection gathers no feeds or podcasts yet.") : place.name === "col" && stateNow() === "unread" ? t("Nothing new here. You are up to date.")
        : place.name === "saved" ? t("No saved articles yet.")
        : stateNow() === "unread" ? t("Nothing unread. You are up to date.") : t("No articles yet.");
      list.append(emptyLine(none));
    }
    let day = null, ul = null;
    items.forEach((a) => {
      const label = dayLabel(a.published);
      if (label !== day) { day = label; list.append(h("div", { class: "cst-day" }, label)); ul = h("ul", { class: "cst-rows" }); list.append(ul); }
      ul.append(a.kind === "episode" ? episodeRow(a) : articleRow(a));
    });
    if (next) list.append(moreFoot(() => loadItems(true)));
    const open = items.find((a) => a.uid === openUid);
    view.className = "cst-main" + (open ? " is-reading" : "");
    const empty = place.name === "col" ? t("Pick an article or an episode.") : t("Pick an article to read it here.");
    const pane = open ? keptPane(open, () => (open.kind === "episode" ? episodePane(open) : reader(open))) : h("div", { class: "cst-read" }, emptyPane(place.name === "col" ? "layers" : "rss", empty));
    keepingPlace(() => view.replaceChildren(list, pane));
  }

  // ---- scrolling (István 2026-12-31: "very bad, not up to par") ----
  // A list drawn again (an article seen, saved or marked, new ones on a return to the tab) keeps the row you were looking at where it
  // was: the rows are new elements, so the browser's own anchoring has nothing to hold on to.
  function keepingPlace(paint) {
    const top = document.querySelector(".cst-top"), below = top ? top.getBoundingClientRect().bottom + 52 : 108;
    const was = [...view.querySelectorAll(".cst-list [data-uid], .cst-list [data-episode]")].find((r) => r.getBoundingClientRect().bottom > below);
    const key = was && (was.dataset.uid ? '[data-uid="' + CSS.escape(was.dataset.uid) + '"]' : '[data-episode="' + CSS.escape(was.dataset.episode) + '"]');
    const at = was ? was.getBoundingClientRect().top : 0;
    const pane = view.querySelector(".cst-read[data-open]"), paneTop = pane ? pane.scrollTop : 0;
    paint();
    if (pane && pane.isConnected && paneTop) pane.scrollTop = paneTop;  // a kept pane, moved back in, starts at its top again otherwise
    if (!was || window.scrollY === 0 && at > below) return;
    const now = view.querySelector(".cst-list " + key);
    if (now && now.offsetParent) { const by = now.getBoundingClientRect().top - at; if (Math.abs(by) > 1) window.scrollBy(0, by); }
  }
  // The article open before is kept as it is, scrolled where you were, when the list is drawn again around it: only its bar (Save,
  // Mark as read) and its foot are new. A new pane would start at the top and, on a phone, shorten the page while its text comes.
  function keptPane(open, make) {
    const old = view.querySelector(".cst-read[data-open]");
    const made = make();
    made.dataset.open = open.uid;
    if (!old || old.dataset.open !== open.uid) return made;
    for (const part of [".cst-read-bar", ".cst-article-foot"]) {
      const was = old.querySelector(part), now = made.querySelector(part);
      if (was && now) was.replaceWith(now);
    }
    return old;
  }
  // The next page comes by itself as the list's end nears, as Pineart's feed; the button stays for a keyboard and a failed load.
  function moreFoot(load) {
    const button = h("button", { type: "button", class: "btn ghost" }, t("Show more"));
    const foot = h("div", { class: "cst-more" }, button);
    let busy = false;
    const go = async () => { if (busy) return; busy = true; button.disabled = true; try { await load(); } finally { busy = false; if (foot.isConnected) button.disabled = false; } };
    button.addEventListener("click", go);
    if ("IntersectionObserver" in window) {
      const seen = new IntersectionObserver((hits) => { if (!foot.isConnected) { seen.disconnect(); return; } if (hits.some((x) => x.isIntersecting)) { seen.disconnect(); go(); } }, { rootMargin: "0px 0px 900px 0px" });
      requestAnimationFrame(() => { if (foot.isConnected) seen.observe(foot); });
    }
    return foot;
  }

  // Curocast's one rule (István 2026-12-26): opening is not reading. What was opened is seen: it stops calling (no dot, not counted)
  // yet stays unread; read is set by hand (or, for an episode, by hearing past three quarters of it).
  const quiet = (a) => a.read || a.seen;
  // How a row looks (István 2027-01-02): grey only once marked read; opened (seen) loses its dot and nothing else.
  const looks = (a) => (a.read ? " is-read" : a.seen ? " is-seen" : "");
  async function setItem(a, fields) {
    const before = { quiet: quiet(a), starred: a.starred };
    Object.assign(a, await call("POST", "/curocast/data/items/" + encodeURIComponent(a.uid), fields));
    if (before.quiet !== quiet(a)) { const by = quiet(a) ? -1 : 1; side.unread += by; const f = feedOf(a.source); if (f) f.unread += by; countCollections(a.source, by); }
    if (before.starred !== a.starred) side.saved += a.starred ? 1 : -1;
    paintSide();
  }

  function readButton(a) {
    const b = h("button", { type: "button", class: a.read ? "btn" : "btn primary", "aria-pressed": String(!!a.read) }, icon(a.read ? "circle-dot" : "check"), " ", a.read ? t("Mark unread") : t("Mark as read"));
    b.addEventListener("click", async () => {
      try { await setItem(a, { read: !a.read }); } catch (e) { fail(e); return; }
      if (!a.read) cd.toast(t("Marked unread"), { level: "quiet" });
      paintList();
    });
    return b;
  }
  function reader(a) {
    if (a.shape === "videos") return videoPane(a);
    const link = safeUrl(a.link);
    const save = iconBtn(a.starred ? "bookmark-check" : "bookmark", a.starred ? t("Saved") : t("Save"), () => toggleSave(a), { "aria-pressed": String(!!a.starred) });
    const bar = h("div", { class: "cst-read-bar" },
      iconBtn("arrow-left", t("Back to the list"), closeArticle), h("span", { class: "cst-grow" }), save,
      a.read ? iconBtn("circle-dot", t("Mark unread"), async () => { try { await setItem(a, { read: false }); paintList(); } catch (e) { fail(e); } })
        : iconBtn("check", t("Mark as read"), async () => { try { await setItem(a, { read: true }); paintList(); } catch (e) { fail(e); } }),
      link ? h("a", { class: "icon-btn", href: link, target: "_blank", rel: "noopener noreferrer", title: t("Open the page"), "aria-label": t("Open the page") }, icon("external-link")) : null);
    const when = [dayLabel(a.published), timeOf(a.published)].filter(Boolean).join(", ");
    const article = h("div", { class: "cst-article" },
      h("div", { class: "cst-article-src" }, tile(a.source, a.source_title), h("span", { class: "cst-article-when" }, [a.source_title, when].filter(Boolean).join(" · "))),
      h("h2", {}, a.title || host(a.link)),
      a.author ? h("div", { class: "cst-article-by" }, a.author) : null);
    // An episode that carries its pages reads in the scroll reader; any other picture opens in the viewer.
    const comic = a.shape === "episodes" && a.pictures > 2;
    const lead = a.pictures ? h("button", { type: "button", class: "cst-article-pic", onclick: () => (comic ? readHere(a) : viewer(picturesOf(a), 0)) }, h("img", { src: pictureUrl(a, 0), alt: "", decoding: "async" })) : null;
    const body = h("div", { class: "cst-article-body cst-prose" }, a.summary ? h("p", {}, a.summary) : null);
    const newer = a.shape === "episodes" ? items[items.indexOf(a) - 1] : null;  // the list is newest first: the next episode is the one above
    const foot = h("div", { class: "cst-article-foot" },
      comic ? h("button", { type: "button", class: "btn primary", onclick: () => readHere(a) }, icon("book-open"), " ", t("Read here (%(num)s pages)", { num: a.pictures })) : null,
      newer ? h("button", { type: "button", class: "btn primary", onclick: () => openArticle(newer) }, t("Next episode"), " ", icon("chevron-right")) : null,
      // Reading is marked here, in words (István 2027-01-02): opening an article never greys it; this does.
      readButton(a),
      link ? h("a", { class: "btn ghost", href: link, target: "_blank", rel: "noopener noreferrer" }, icon("external-link"), " ", a.shape === "posts" ? t("Open the post") : t("Open on the site")) : null,
      h("button", { type: "button", class: "btn ghost", onclick: () => toggleSave(a) }, icon(a.starred ? "bookmark-check" : "bookmark"), " ", a.starred ? t("Saved") : t("Save")));
    // The text comes first, its pictures after (István 2027-01-02: pictures came before the words and seemed to move while the text
    // loaded). The lead picture waits for the text: shown only when the text carries none of its own.
    article.append(comic && lead ? lead : "", body, foot);
    if (!comic) {
      body.classList.add("is-waiting");
      textOf(a).then((got) => {
        if (!body.isConnected) return;
        body.classList.remove("is-waiting");
        const shots = [];
        const made = prose(a, got.blocks || [], shots);
        if (lead && !shots.length) body.before(lead);
        body.replaceChildren(...(made.length ? made : [h("p", { class: "cst-line-sub" }, a.pictures ? "" : t("This feed sends no text with its articles."))]));
        const minutes = Math.round((got.words || 0) / 230);
        if (minutes >= 2) article.querySelector(".cst-article-when").append(" · " + t("%(m)s min", { m: minutes }));
      }).catch(() => {
        // The excerpt stays; the reader says the rest did not come and offers it again, or the page itself (the foot's Read on the site).
        if (!body.isConnected) return;
        body.classList.remove("is-waiting");
        const again = h("button", { type: "button", class: "btn ghost" }, icon("rotate-cw"), " ", t("Try again"));
        const note = h("div", { class: "cst-text-missing", role: "status" }, icon("cloud-off"), h("span", {}, t("The whole text did not come.")), again);
        again.addEventListener("click", () => { if (article.closest(".cst-read")) article.closest(".cst-read").replaceWith(reader(a)); });
        body.append(note);
      });
    }
    return h("article", { class: "cst-read", "aria-live": "polite" }, bar, article);
  }

  // ---- the whole text (István 2026-12-31): the feed's own, or the page's when the feed sends an excerpt (plugins/curocast/fulltext.py) ----
  // The server sends a tree of plain parts, never markup: each is made here element by element, from the few tags a text needs.
  const texts = new Map();
  function textOf(a) {
    if (!texts.has(a.uid)) texts.set(a.uid, call("GET", "/curocast/data/items/" + encodeURIComponent(a.uid) + "/text").catch((e) => { texts.delete(a.uid); throw e; }));
    return texts.get(a.uid);
  }
  const PROSE_TAGS = new Set(["p", "h2", "h3", "h4", "blockquote", "ul", "ol", "li", "pre", "code", "em", "strong", "br", "hr", "figure", "figcaption",
    "sup", "sub", "s", "table", "thead", "tbody", "tr", "td", "th", "dl", "dt", "dd"]);
  function prose(a, blocks, shots) {
    const build = (n) => {
      if (typeof n === "string") return n;
      if (!Array.isArray(n)) return null;
      const [tag, at, kids] = n;
      const inner = (kids || []).map(build);
      if (tag === "img") {
        shots.push(at.n);
        const i = shots.length - 1;
        return h("button", { type: "button", class: "cst-text-pic", "aria-label": at.alt || t("Look at the picture"), onclick: () => viewer(shots.map((m) => ({ a, n: m })), i) },
          h("img", { src: pictureUrl(a, at.n), alt: at.alt || "", loading: "lazy", decoding: "async", ...(at.w && at.h ? { width: String(at.w), height: String(at.h) } : {}) }));
      }
      if (tag === "a") { const href = safeUrl(at.href); return href ? h("a", { href, target: "_blank", rel: "noopener noreferrer" }, inner) : h("span", {}, inner); }
      if (!PROSE_TAGS.has(tag)) return h("span", {}, inner);
      const el = h(tag, at && at.colspan ? { colspan: String(at.colspan) } : {}, inner);
      return tag === "table" ? h("div", { class: "cst-table" }, el) : el;
    };
    return blocks.map(build).filter(Boolean);
  }
  const picturesOf = (a) => Array.from({ length: a.pictures || 0 }, (_, n) => ({ a, n }));

  // ---- the picture viewer: one picture as large as the screen allows, the others of the feed beside it ----
  // ← and → move, Escape or Back closes, a click on the picture shows it at its own size. Save to Art keeps it in Art when Art is on.
  const ART = !!document.querySelector('meta[name="cst-art"]');
  const art = ART && window.CurodavApi ? window.CurodavApi.open("pineart") : null;
  function viewer(list, start) {
    if (!list.length) return;
    let at = Math.max(0, Math.min(start, list.length - 1));
    const img = h("img", { class: "cst-viewer-img", alt: "", decoding: "async" });
    const stage = h("div", { class: "cst-viewer-stage" }, img);
    const title = h("span", { class: "cst-viewer-title" }), sub = h("span", { class: "cst-viewer-sub" });
    const open = h("a", { class: "icon-btn", target: "_blank", rel: "noopener noreferrer", title: t("Open the page"), "aria-label": t("Open the page") }, icon("external-link"));
    const prev = iconBtn("chevron-left", t("Previous picture"), () => go(-1), { class: "icon-btn cst-viewer-prev" });
    const nextBtn = iconBtn("chevron-right", t("Next picture"), () => go(1), { class: "icon-btn cst-viewer-next" });
    const save = art ? iconBtn("image-plus", t("Save to Art"), () => saveToArt(list[at])) : null;
    const box = h("div", { class: "cst-viewer", role: "dialog", "aria-modal": "true", "aria-label": t("Picture") },
      h("div", { class: "cst-viewer-bar" }, h("div", { class: "cst-viewer-names" }, title, sub), save, open, iconBtn("x", t("Close"), () => close())),
      stage, prev, nextBtn);
    const paint = () => {
      const { a, n } = list[at];
      img.classList.remove("is-full");
      img.src = pictureUrl(a, n);
      img.alt = a.title || "";
      title.textContent = a.title || a.source_title || host(a.link);
      sub.textContent = [a.source_title, list.length > 1 ? t("%(n)s of %(all)s", { n: at + 1, all: list.length }) : ""].filter(Boolean).join(" · ");
      const link = safeUrl(a.link);
      open.hidden = !link; if (link) open.href = link;
      prev.disabled = at === 0; nextBtn.disabled = at === list.length - 1;
      if (!quiet(a)) setItem(a, { seen: true }).catch(() => {});
    };
    const go = (by) => { const to = at + by; if (to >= 0 && to < list.length) { at = to; paint(); } };
    const keys = (e) => {
      if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } else if (e.key === "ArrowRight") { e.preventDefault(); go(1); } else if (e.key === "Escape") { e.preventDefault(); close(); }
    };
    let closed = false;
    const shut = () => { if (closed) return; closed = true; document.removeEventListener("keydown", keys, true); window.removeEventListener("popstate", shut); box.remove(); document.body.classList.remove("cst-viewing"); };
    const close = () => { if (history.state && history.state.cstView) history.back(); else shut(); };
    img.addEventListener("click", () => img.classList.toggle("is-full"));
    stage.addEventListener("click", (e) => { if (e.target === stage) close(); });
    let x0 = null;  // a swipe moves on a phone
    stage.addEventListener("touchstart", (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener("touchend", (e) => { if (x0 == null || img.classList.contains("is-full")) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
    history.pushState({ ...(history.state || {}), cstView: 1 }, "");
    window.addEventListener("popstate", shut);
    document.addEventListener("keydown", keys, true);
    document.body.classList.add("cst-viewing");
    document.body.append(box);
    paint();
    box.querySelector(".cst-viewer-bar .icon-btn:last-child").focus();
  }
  async function saveToArt({ a, n }) {
    try {
      const got = await fetch(pictureUrl(a, n), { credentials: "same-origin" });
      if (!got.ok) throw new Error(t("The picture did not come"));
      const blob = await got.blob();
      const ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
      const made = await art.call("artSave", undefined, { file: new File([blob], "picture." + ext, { type: blob.type }), title: a.title || "", source_url: safeUrl(a.link) });
      cd.toast(made && made.new === false ? t("Already in Art") : t("Saved to Art"), { level: "quiet" });
    } catch (e) { fail(e); }
  }

  // ---- videos (István 2026-12-17: no player in Curo): new videos as thumbnails, a click opens the site ----
  function watch(a) {
    const link = safeUrl(a.link);
    if (link) window.open(link, "_blank", "noopener,noreferrer");
    if (!quiet(a)) setItem(a, { seen: true }).then(() => { const card = view.querySelector('[data-uid="' + CSS.escape(a.uid) + '"]'); if (card) card.classList.add("is-seen"); }).catch(() => {});
  }
  function videoCard(a) {
    const link = safeUrl(a.link);
    const card = h("a", { class: "cst-video" + looks(a), "data-uid": a.uid, href: link || "#", target: "_blank", rel: "noopener noreferrer" },
      h("span", { class: "cst-video-art" }, a.pictures ? h("img", { src: pictureUrl(a, 0), alt: "", loading: "lazy", decoding: "async" }) : tile(a.source, a.source_title),
        h("span", { class: "cst-video-go" }, icon("external-link"))),
      h("span", { class: "cst-video-title" }, a.title || host(a.link)),
      h("span", { class: "cst-video-sub" }, [place.name === "feed" ? "" : a.source_title, ago(a.published)].filter(Boolean).join(" · ")));
    card.addEventListener("click", (e) => { e.preventDefault(); watch(a); });
    return card;
  }
  function videoPane(a) {  // a video picked in a mixed list: its picture and the way to the site
    const link = safeUrl(a.link);
    return h("article", { class: "cst-read", "aria-live": "polite" },
      h("div", { class: "cst-read-bar" }, iconBtn("arrow-left", t("Back to the list"), closeArticle), h("span", { class: "cst-grow" })),
      h("div", { class: "cst-article" },
        h("div", { class: "cst-article-src" }, tile(a.source, a.source_title), h("span", {}, [a.source_title, ago(a.published)].filter(Boolean).join(" · "))),
        h("h2", {}, a.title || host(a.link)),
        a.pictures ? h("button", { type: "button", class: "cst-article-pic is-video", onclick: () => watch(a) }, h("img", { src: pictureUrl(a, 0), alt: "", decoding: "async" }), h("span", { class: "cst-video-go" }, icon("external-link"))) : null,
        h("div", { class: "cst-article-foot" }, link ? h("button", { type: "button", class: "btn primary", onclick: () => watch(a) }, icon("external-link"), " ", t("Watch on the site")) : null,
          h("button", { type: "button", class: "btn ghost", onclick: () => toggleSave(a) }, icon(a.starred ? "bookmark-check" : "bookmark"), " ", a.starred ? t("Saved") : t("Save")))));
  }
  function paintVideos() {
    const body = items.length ? h("div", { class: "cst-videos" }, items.map(videoCard)) : emptyLine(query ? t("No videos match.") : stateNow() === "unread" ? t("No new videos. You are up to date.") : t("No videos yet."));
    view.className = "cst-main is-wide cst-pictures";
    keepingPlace(() => view.replaceChildren(h("section", { class: "cst-list", "aria-label": t("Videos") }, listHead(), body,
      next ? moreFoot(() => loadItems(true)) : null)));
  }

  // ---- posts (Mastodon, Bluesky, a subreddit, a Lemmy community): a timeline of whole posts with their pictures, never their comments ----
  function postOf(a) {
    const link = safeUrl(a.link);
    const shots = [];
    const text = a.blocks ? prose(a, a.blocks, shots) : a.summary ? [h("p", {}, a.summary)] : [];
    const extra = [];  // pictures the text does not show (a Mastodon post's attachments come as Media RSS)
    for (let n = 0; n < (a.pictures || 0) && extra.length < 4; n++) if (!shots.includes(n)) extra.push(n);
    const all = shots.concat(extra);
    const grid = extra.length ? h("div", { class: "cst-post-pics is-" + Math.min(extra.length, 4) }, extra.map((n) => h("button", { type: "button", class: "cst-text-pic", "aria-label": t("Look at the picture"),
      onclick: () => viewer(all.map((m) => ({ a, n: m })), all.indexOf(n)) }, h("img", { src: pictureUrl(a, n), alt: "", loading: "lazy", decoding: "async" })))) : null;
    const post = h("article", { class: "cst-post" + looks(a), "data-uid": a.uid },
      h("div", { class: "cst-post-head" }, tile(a.source, a.author || a.source_title),
        h("div", { class: "cst-post-who" }, h("span", {}, a.author || a.source_title), place.name === "feed" || !a.author ? null : h("small", {}, a.source_title)),
        h("span", { class: "cst-post-time" }, ago(a.published)),
        iconBtn(a.starred ? "bookmark-check" : "bookmark", a.starred ? t("Saved") : t("Save"), () => toggleSave(a), { "aria-pressed": String(!!a.starred) }),
        link ? h("a", { class: "icon-btn", href: link, target: "_blank", rel: "noopener noreferrer", title: t("Open the post"), "aria-label": t("Open the post") }, icon("external-link")) : null),
      a.title ? h("h3", { class: "cst-post-title" }, a.title) : null,
      text.length ? h("div", { class: "cst-post-text cst-prose" }, text) : null, grid);
    return post;
  }
  function paintPosts() {
    const body = items.length ? h("div", { class: "cst-posts" }, items.map(postOf)) : emptyLine(query ? t("No posts match.") : stateNow() === "unread" ? t("No new posts. You are up to date.") : t("No posts yet."));
    view.className = "cst-main is-wide cst-timeline";
    keepingPlace(() => view.replaceChildren(h("section", { class: "cst-list", "aria-label": t("Posts") }, listHead(), body,
      next ? moreFoot(() => loadItems(true)) : null)));
    // A post read on the screen for a moment is seen: it stops calling, as an opened article does (read stays by hand).
    if ("IntersectionObserver" in window) {
      const looked = new IntersectionObserver((entries) => entries.forEach((x) => {
        if (!x.isIntersecting) return;
        looked.unobserve(x.target);
        const a = items.find((i) => i.uid === x.target.dataset.uid);
        if (a && !quiet(a)) setTimeout(() => { if (x.target.isConnected) setItem(a, { seen: true }).then(() => x.target.classList.add("is-seen")).catch(() => {}); }, 1500);
      }), { threshold: 0.6 });
      view.querySelectorAll(".cst-post:not(.is-read)").forEach((el) => looked.observe(el));
    }
  }
  async function toggleSave(a) {
    try { await setItem(a, { starred: !a.starred }); cd.toast(a.starred ? t("Saved") : t("No longer saved"), { level: "quiet" }); paintList(); } catch (e) { fail(e); }
  }

  // ---- picture feeds and webcomics (István 2026-12-31): cards, and an episode read top to bottom (plugins/curocast/comics.py) ----
  // The pictures come through Curo; the site never sees the browser. A feed whose articles mostly carry pictures shows cards.
  const pictureUrl = (a, n) => "/curocast/data/items/" + encodeURIComponent(a.uid) + "/pictures/" + n;
  const readHere = (a) => { location.hash = "#/read/" + encodeURIComponent(a.uid); };
  function cardOf(a) {
    // An episode with its pages reads in the scroll reader; a picture of a picture feed opens in the viewer, with the feed's others beside it.
    const look = () => { const all = items.filter((i) => i.pictures).map((i) => ({ a: i, n: 0 })); viewer(all, all.findIndex((x) => x.a === a)); };
    const card = h("button", { type: "button", class: "cst-card" + looks(a), "data-uid": a.uid, onclick: () => (!a.pictures ? openArticle(a) : a.shape === "pictures" ? look() : readHere(a)) },
      h("span", { class: "cst-card-art" }, a.pictures ? h("img", { src: pictureUrl(a, 0), alt: "", loading: "lazy", decoding: "async" }) : tile(a.source, a.title),
        a.pictures > 1 ? h("span", { class: "cst-card-pages" }, t("%(num)s pages", { num: a.pictures })) : null),
      h("span", { class: "cst-card-title" }, a.title || host(a.link)),
      h("span", { class: "cst-card-sub" }, [a.read ? t("Read") : "", ago(a.published)].filter(Boolean).join(" · ")));
    return card;
  }
  // A webcomic whose Details gather its episodes into chapters shows them under their chapter (plugins/curocast/episodes.py).
  const chapterMaps = new Map();
  function chapterMap(f) {
    if (!f || !f.chapters) return null;
    const key = f.uid + "|" + f.chapters;
    if (!chapterMaps.has(key)) {
      chapterMaps.set(key, null);
      call("GET", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/chapters").then((got) => {
        const map = new Map();
        got.chapters.forEach((c) => c.episodes.forEach((uid) => map.set(uid, c)));
        chapterMaps.set(key, map);
        if (place.name === "feed" && place.uid === f.uid) paintList();
      }).catch(() => chapterMaps.delete(key));
    }
    return chapterMaps.get(key);
  }
  const chapterName = (c) => [c.volume ? t("Volume %(n)s", { n: c.volume }) : "", t("Chapter %(n)s", { n: c.number })].filter(Boolean).join(" · ");
  function cardsBody(f) {
    const map = chapterMap(f);
    if (!map) return h("div", { class: "cst-cards" }, items.map(cardOf));
    const out = [];
    let last = null, grid = null;
    items.forEach((a) => {
      const c = map.get(a.uid) || null;
      if (!grid || c !== last) {
        last = c;
        grid = h("div", { class: "cst-cards" });
        out.push(h("div", { class: "cst-day cst-chapter" }, c ? chapterName(c) : t("Not in a chapter")), grid);
      }
      grid.append(cardOf(a));
    });
    return h("div", { class: "cst-chapters" }, out);
  }
  function paintCards(look) {
    const f = place.name === "feed" ? feedOf(place.uid) : null;
    const body = items.length ? cardsBody(f) : emptyLine(query ? t("No articles match.") : stateNow() === "unread" ? t("Nothing new here. You are up to date.") : t("No articles yet."));
    const tracked = f && f.track_uid ? h("a", { class: "btn btn-sm", href: "/curotrack#/item/" + encodeURIComponent(f.track_uid) }, icon("list-checks"), t("Open in Tracker")) : null;
    view.className = "cst-main is-wide cst-pictures" + (look && look.shape === "pictures" ? " is-art" : "");
    keepingPlace(() => view.replaceChildren(h("section", { class: "cst-list", "aria-label": t("Articles") }, listHead(), tracked ? h("div", { class: "cst-cards-tools" }, tracked) : null, body,
      next ? moreFoot(() => loadItems(true)) : null)));
  }
  // The reader: the pages one under the other, as wide as they may be (a webtoon's slices join into one strip). Reaching the end
  // reads the episode, as hearing an episode past three quarters does: in a feed listed in Tracker that counts one chapter.
  let reading = null;
  // The Library reader's own settings (theme, brightness, margins), so both read alike; a change here is the Library's too.
  const THEMES = { light: ["#1d1d1f", "#ffffff"], sepia: ["#4a3b27", "#f4ecd8"], dark: ["#e6e6e6", "#1f1f1f"] };
  const WIDTHS = { 0: "100%", 3: "960px", 6: "800px", 10: "680px", 15: "560px" };  // a margin choice, as the page's width
  // Light and Dark are the colour theme's own (Redpine's dark is Redpine's), as in the Library reader; Sepia is the reader's paper.
  function themeInk(mode) {
    const html = document.documentElement, now = html.getAttribute("data-theme") === "dark" ? "dark" : "light";
    const read = (el) => { const cs = getComputedStyle(el); return [cs.getPropertyValue("--fg-primary").trim(), cs.getPropertyValue("--bg-elevated").trim()]; };
    const shown = read(html);
    if (mode === now) return shown[1] ? shown : THEMES[mode];
    const probe = h("div", { hidden: true, "data-palette": html.getAttribute("data-palette") || "fidelity", "data-theme": mode });
    document.body.append(probe);
    const other = read(probe);
    probe.remove();
    return other[1] && other[1] !== shown[1] ? other : THEMES[mode];
  }
  function readerLook(box, values) {
    const theme = values.theme === "sepia" ? THEMES.sepia : values.theme === "light" || values.theme === "dark" ? themeInk(values.theme) : null;
    box.style.setProperty("--cst-comic-fg", theme ? theme[0] : "var(--fg-primary)");
    box.style.setProperty("--cst-comic-bg", theme ? theme[1] : "var(--bg-elevated)");
    box.style.setProperty("--cst-comic-width", WIDTHS[values.margin] || WIDTHS[6]);
    box.style.setProperty("--cst-comic-zoom", String(Number(values.zoom || 100) / 100));  // Zoom, times the width; past the screen it scrolls sideways
    box.style.setProperty("--cst-comic-bright", values.brightness && values.brightness !== "100" ? `brightness(${Number(values.brightness) / 100})` : "none");
  }
  function readerSettings(e, box) {
    const r = e.reader, rows = [];
    const label = { theme: t("Theme"), brightness: t("Brightness"), margin: t("Margins"), zoom: t("Zoom") };
    const glyph = { theme: "palette", brightness: "sun", margin: "move-horizontal", zoom: "zoom-in" };
    Object.keys(label).forEach((key) => {
      const names = Object.fromEntries((r.choices[key] || []).map(([v, n]) => [v, t(n)]));
      const b = pick(label[key], (r.choices[key] || []).map((c) => c[0]), r.values[key], (v) => names[v] || v);
      b.addEventListener("change", async () => {
        r.values[key] = b.picked();
        readerLook(box, r.values);
        try { Object.assign(r, await call("POST", "/curocast/data/reader", { [key]: r.values[key] })); } catch (err) { fail(err); }
      });
      rows.push(cd.openRow(glyph[key], label[key], b));
    });
    cd.window({ title: t("Reading"), kind: "view", done: t("Done"), cancel: false, body: [cd.rows(t("Pages"), ...rows)] });  // the Library reader's own settings: a change here is the Library's too
  }
  // Zoom: + and - step through the Zoom choices, 0 goes back to 100% (Ctrl with them stays the browser's own); kept as the Library's.
  function stepZoom(dir) {
    const r = reading.reader, opts = (r.choices.zoom || []).map((c) => c[0]);
    if (!opts.length) return;
    const at = opts.indexOf(r.values.zoom || "100");
    r.values.zoom = dir === 0 ? "100" : opts[Math.max(0, Math.min(opts.length - 1, (at < 0 ? opts.indexOf("100") : at) + dir))];
    const box = view.querySelector(".cst-comic");
    if (box) readerLook(box, r.values);
    call("POST", "/curocast/data/reader", { zoom: r.values.zoom }).catch(fail);
  }
  // Full screen and quiet bars, as the Library reader: the bars leave while you read down, and come back on a tap or a step up.
  function setFullscreen(on) {
    document.documentElement.toggleAttribute("data-cst-fullscreen", on);
    if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
  }
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) document.documentElement.removeAttribute("data-cst-fullscreen"); });
  const barsAway = (on) => document.documentElement.toggleAttribute("data-cst-bars-away", on);
  let lastY = 0;
  window.addEventListener("scroll", () => {
    if (place.name !== "read") return;
    const y = window.scrollY;
    if (Math.abs(y - lastY) > 24) { barsAway(y > lastY && y > 120); lastY = y; }
    keepPlace();
  }, { passive: true });
  // The place in an episode: the share scrolled, sent at most every three seconds and when the page closes.
  let placeTimer = 0, userMoved = false;
  const shareScrolled = () => { const most = document.documentElement.scrollHeight - window.innerHeight; return most > 0 ? Math.min(1, Math.max(0, window.scrollY / most)) : 0; };
  function sendPlace(keepalive) {
    clearTimeout(placeTimer); placeTimer = 0;
    if (!reading || !userMoved) return;
    reading.place = shareScrolled();
    fetch("/curocast/data/items/" + encodeURIComponent(reading.uid) + "/place", { method: "POST", credentials: "same-origin", keepalive: !!keepalive,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fraction: Math.round(reading.place * 10000) / 10000 }) }).catch(() => {});
  }
  function keepPlace() { if (userMoved && !placeTimer) placeTimer = setTimeout(() => sendPlace(false), 3000); }
  ["wheel", "touchmove", "keydown", "pointerdown"].forEach((n) => window.addEventListener(n, () => { if (place.name === "read") userMoved = true; }, { passive: true }));
  window.addEventListener("pagehide", () => sendPlace(true));
  document.addEventListener("keydown", (ev) => {
    if (place.name !== "read" || !reading || ev.altKey || ev.ctrlKey || ev.metaKey || document.querySelector(".modal-overlay.is-open, [role=dialog][open]")) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((ev.target && ev.target.tagName) || "") || (ev.target && ev.target.isContentEditable)) return;
    const go = (to) => { if (to) { ev.preventDefault(); sendPlace(false); location.hash = "#/read/" + encodeURIComponent(to); } };
    if (ev.key === "ArrowRight" || ev.key === "n") go(reading.next);
    else if (ev.key === "ArrowLeft" || ev.key === "p") go(reading.previous);
    else if (["+", "=", "-", "0"].includes(ev.key) && reading.reader) { ev.preventDefault(); stepZoom(ev.key === "0" ? 0 : ev.key === "-" ? -1 : 1); }
    else if (ev.key === "f") { ev.preventDefault(); setFullscreen(!document.documentElement.hasAttribute("data-cst-fullscreen")); }
    else if (ev.key === "Escape" && document.documentElement.hasAttribute("data-cst-fullscreen") && !document.fullscreenElement) setFullscreen(false);
  });
  window.addEventListener("hashchange", () => { if (!location.hash.startsWith("#/read/")) { sendPlace(false); barsAway(false); if (document.documentElement.hasAttribute("data-cst-fullscreen")) setFullscreen(false); } });
  async function readerPage() {
    const uid = place.uid, mark = ++turn;
    if (reading && reading.uid !== uid) sendPlace(false);
    view.className = "cst-main is-wide cst-reading";
    view.replaceChildren(cd.loading());
    let e;
    try { e = await call("GET", "/curocast/data/items/" + encodeURIComponent(uid) + "/episode"); } catch (err) { if (mark === turn) { if (err.status === 404) view.replaceChildren(emptyPane("image-off", t("This episode is no longer kept."))); else unreadable(); } return; }
    if (mark !== turn) return;
    reading = e; userMoved = false; barsAway(false);
    const go = (to) => { if (to) location.hash = "#/read/" + encodeURIComponent(to); };
    const back = () => { location.hash = "#/feed/" + encodeURIComponent(e.source); };
    const link = safeUrl(e.link);
    const readBtn = iconBtn(e.read ? "circle-dot" : "check", e.read ? t("Mark unread") : t("Mark as read"), async () => {
      try { await setItem(e, { read: !e.read }); readerPage(); } catch (err) { fail(err); } });
    const box = h("article", { class: "cst-comic", "aria-label": e.title });
    const fullBtn = iconBtn("maximize", t("Full screen"), () => setFullscreen(!document.documentElement.hasAttribute("data-cst-fullscreen")));
    const bar = h("div", { class: "cst-comic-bar" },
      iconBtn("arrow-left", t("Back to the feed"), back),
      h("div", { class: "cst-comic-names" }, h("span", { class: "cst-comic-title" }, e.title || host(e.link)), h("span", {}, e.source_title)),
      iconBtn("chevron-left", t("Previous episode"), () => go(e.previous), { disabled: !e.previous }),
      iconBtn("chevron-right", t("Next episode"), () => go(e.next), { disabled: !e.next }),
      readBtn,
      iconBtn("a-large-small", t("Reading"), () => readerSettings(e, box)),
      fullBtn,
      link ? h("a", { class: "icon-btn", href: link, target: "_blank", rel: "noopener noreferrer", title: t("Open the page"), "aria-label": t("Open the page") }, icon("external-link")) : null);
    const pages = h("div", { class: "cst-comic-pages" });
    const siteBtn = link ? h("a", { class: "btn", href: link, target: "_blank", rel: "noopener noreferrer", hidden: !!e.pictures }, icon("external-link"), " ", t("Read on the site")) : null;
    pages.addEventListener("click", () => barsAway(!document.documentElement.hasAttribute("data-cst-bars-away")));
    // Back where it was left: the place is put again as the pages above it come, until you move yourself.
    const restore = () => { if (!userMoved && e.place > 0 && reading === e) window.scrollTo(0, e.place * (document.documentElement.scrollHeight - window.innerHeight)); };
    for (let n = 0; n < e.pictures; n++) {
      const img = h("img", { class: "is-waiting", src: pictureUrl(e, n), alt: t("Page %(num)s", { num: n + 1 }), loading: n < 3 || e.place > 0 ? "eager" : "lazy", decoding: "async" });
      img.addEventListener("load", () => { img.classList.remove("is-waiting"); restore(); }, { once: true });
      img.addEventListener("error", () => {
        // A page that did not come can be asked again, and once any is missing the end offers the episode on its site.
        const again = h("button", { type: "button", class: "btn ghost" }, t("Try again"));
        const miss = h("div", { class: "cst-comic-missing" }, icon("image-off"), h("span", {}, t("Page %(num)s did not come", { num: n + 1 })), again);
        again.addEventListener("click", () => { const fresh = img.cloneNode(); fresh.src = pictureUrl(e, n) + (pictureUrl(e, n).includes("?") ? "&" : "?") + "again=" + Date.now();
          fresh.addEventListener("load", () => fresh.classList.remove("is-waiting"), { once: true }); fresh.addEventListener("error", () => fresh.replaceWith(miss), { once: true }); miss.replaceWith(fresh); });
        img.replaceWith(miss);
        if (siteBtn) siteBtn.hidden = false;
      }, { once: true });
      pages.append(img);
    }
    const end = h("div", { class: "cst-comic-end" },
      e.next ? h("button", { type: "button", class: "btn primary", onclick: () => go(e.next) }, t("Next episode"), " ", icon("chevron-right"))
        : h("p", { class: "cst-line-sub" }, t("That is the newest episode.")),
      siteBtn);
    box.append(bar, e.pictures ? h("div", { class: "cst-comic-scroll" }, pages) : emptyPane("image-off", t("This episode came without pages. Read it on the site.")), end);
    readerLook(box, e.reader.values);
    view.replaceChildren(box);
    window.scrollTo(0, 0); lastY = 0;
    restore();
    if (!quiet(e)) { try { await setItem(e, { seen: true }); } catch (err) { /* opening only quiets */ } }
    if (!e.read && e.pictures && "IntersectionObserver" in window) {
      const seenEnd = new IntersectionObserver(async (entries) => {
        if (!entries.some((x) => x.isIntersecting) || reading !== e || e.read || !userMoved) return;
        seenEnd.disconnect();
        try { await setItem(e, { read: true }); readBtn.replaceWith(iconBtn("circle-dot", t("Mark unread"), async () => { try { await setItem(e, { read: false }); readerPage(); } catch (err) { fail(err); } }));
          cd.toast(e.track_uid ? t("Read, counted in Tracker") : t("Read"), { level: "quiet" }); } catch (err) { fail(err); }
      }, { rootMargin: "0px 0px 200px 0px" });
      seenEnd.observe(end);
    }
  }
  // A feed listed in Tracker (as podcasts are): a Manga or Comic entry, found by its name or made; each episode read counts once.
  const KIND_NAMES = { manga: t("Manga"), comic: t("Comic") };
  function trackWindow(f) {
    const kind = pick(t("Kind"), ["manga", "comic"], "manga", (k) => KIND_NAMES[k]);
    const name = h("input", { type: "text", autocomplete: "off", value: f.title || "" });
    cd.window({ title: t("List in Tracker"), kind: "view", done: t("List it"),
      body: [cd.rows(t("Tracker entry"), cd.openRow("book-image", t("Kind"), kind), cd.openRow("type", t("Name"), name))],  // an entry of that name is taken up, else made
      submit: async () => {
        const got = await call("PUT", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/track", { kind: kind.picked(), title: name.value.trim() });
        cd.toast(t("Listed in Tracker as %(name)s. Each episode you read counts one chapter.", { name: got.track_title }), { level: "quiet" });
        await loadSide();
        render();
        return true;
      } });
  }
  async function bringArchive(f) {
    try {
      if (!f.archive) await call("PATCH", "/curocast/data/feeds/" + encodeURIComponent(f.uid), { archive: true });  // turning it on starts it
      else await call("POST", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/archive");
      cd.toast(t("Bringing every earlier episode into Tracker. The bell shows how far it is."), { level: "quiet" });
      await loadSide();
    } catch (e) { fail(e); }
  }
  // Every episode saved as the one comic file of the feed's Manga entry in Tracker, chapter by chapter (episodes.to_tracker).
  async function saveComic(f) {
    if (!(await cd.confirm(t("Save every episode of %(name)s in Tracker as one comic? Its pages are fetched now, which can take a while; the bell shows how far it is.", { name: f.title }), { confirmLabel: t("Save in Tracker") }))) return;
    try { await call("POST", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/to-tracker"); cd.toast(t("Saving in Tracker. The bell shows how far it is."), { level: "quiet" }); await loadSide(); } catch (e) { fail(e); }
  }
  async function untrack(f) {
    try { await call("DELETE", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/track"); cd.toast(t("No longer listed in Tracker. The entry stays."), { level: "quiet" }); await loadSide(); render(); } catch (e) { fail(e); }
  }

  async function openArticle(a) {
    const phoneOpen = PHONE.matches && !openUid;
    openUid = a.uid;
    if (phoneOpen) { listPlace = cd.keep.mark(); history.pushState({ ...(history.state || {}), cstRead: a.uid }, ""); }
    paintList();
    const pane = view.querySelector(".cst-read");
    if (PHONE.matches) window.scrollTo(0, 0);
    else {
      if (pane) pane.scrollTop = 0;
      const row = view.querySelector('.cst-list [data-uid="' + CSS.escape(a.uid) + '"]');
      if (row) row.scrollIntoView({ block: "nearest" });  // j, k and Next episode bring their row into sight, below the bars
    }
    if (!quiet(a)) { try { await setItem(a, { seen: true }); paintList(); } catch (e) { fail(e); } }
  }
  function closeArticle() {
    if (!openUid) return;
    if (history.state && history.state.cstRead) { history.back(); return; }  // the phone's article was a step of its own
    const was = openUid;
    openUid = "";
    if (isEpisodes()) paintEpisodes(); else paintList();
    const row = view.querySelector('[data-uid="' + CSS.escape(was) + '"], [data-episode="' + CSS.escape(was) + '"]');
    if (row) row.focus({ preventScroll: false });
  }
  let listPlace = null;  // the list under a phone's article, put back when Back closes it
  window.addEventListener("popstate", () => {
    if (openUid && !(history.state && history.state.cstRead)) {
      openUid = "";
      if (isList()) paintList(); else if (isEpisodes()) paintEpisodes();
      if (listPlace) { listPlace(); listPlace = null; }
    }
  });

  // ---- the feeds ----
  function feedSub(f) {
    if (f.failures >= 3) return h("div", { class: "cst-line-sub is-bad" }, t("Could not be read %(num)s times in a row", { num: f.failures }) + (f.last_error ? " · " + f.last_error : ""));
    return h("div", { class: "cst-line-sub" }, [SHAPE_NAMES[f.shape], host(f.site_url || f.url), f.last_fetch ? t("checked %(when)s", { when: ago(f.last_fetch) }) : ""].filter(Boolean).join(" · "));
  }
  const feedItems = (f) => [
    { label: t("Look for new articles"), icon: "refresh-cw", onSelect: () => refreshFeed(f) },
    { label: t("Details"), icon: "settings-2", onSelect: () => feedWindow(f) },
    ...pictureEntries(f),
    { label: t("Collections"), icon: "layers", onSelect: () => sourceCollectionsWindow(f) },
    ...(f.track_uid ? [{ label: t("Open in Tracker"), icon: "list-checks", onSelect: () => { location.href = "/curotrack#/item/" + encodeURIComponent(f.track_uid); } },
      { label: t("Stop listing in Tracker"), icon: "list-x", onSelect: () => untrack(f) }]
      : f.shape === "episodes" ? [{ label: t("List in Tracker…"), icon: "list-plus", onSelect: () => trackWindow(f) }] : []),
    ...(f.shape === "episodes" || f.archive ? [
      { label: t("Bring every earlier episode"), icon: "library", onSelect: () => bringArchive(f) },
      { label: f.archive && f.track_uid ? t("Update the comic in Tracker") : t("Save in Tracker as a comic"), icon: "book-down", onSelect: () => saveComic(f) }] : []),
    pinItem(f),
    { label: t("Stop following"), icon: "trash", danger: true, onSelect: () => unfollow(f) }];
  // Pinned to the sidebar: only the favourites stay there (István 2026-12-31).
  function pinItem(src) {
    return { label: src.pinned ? t("Unpin from the sidebar") : t("Pin to the sidebar"), icon: src.pinned ? "pin-off" : "pin", onSelect: async () => {
      try {
        await call("PATCH", "/curocast/data/feeds/" + encodeURIComponent(src.uid), { pinned: !src.pinned });
        cd.toast(src.pinned ? t("Unpinned") : t("Pinned to the sidebar"), { level: "quiet" });
        await loadSide();
        if (place.name === "feeds") render();
      } catch (e) { fail(e); }
    } };
  }
  function feedMenu(f, anchor) { cd.menu(anchor, feedItems(f), { label: f.title }); }
  async function refreshFeed(f) {
    try { const r = await call("POST", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/refresh"); cd.toast(t("%(num)s new", { num: r.new })); await loadSide(); render(); } catch (e) { fail(e); }
  }
  async function unfollow(f) {
    if (!(await cd.confirm(t("Stop following %(name)s? Its saved articles stay.", { name: f.title || host(f.url) }), { confirmLabel: t("Stop following"), danger: true }))) return;
    try { await call("DELETE", "/curocast/data/feeds/" + encodeURIComponent(f.uid)); cd.toast(t("No longer followed"), { level: "quiet" }); await loadSide(); if (place.name === "feed") location.hash = "#/feeds"; else render(); } catch (e) { fail(e); }
  }
  // ---- Home (István 2026-12-31): what is new, articles and episodes together, in the shape of Tracker's, Library's and Music's
  // homes: the episode in hand first, then shelves (new episodes, the collections, unread articles), each with See all. ----
  let homeData = null;
  async function homePage() {
    view.className = "cst-main is-wide cst-home-main";
    if (homeData) paintHome(); else view.replaceChildren(cd.loading());
    const mark = ++turn;
    try {
      const [arts, eps, pods, stats] = await Promise.all([call("GET", "/curocast/data/items?" + new URLSearchParams({ state: "unread" })),
        call("GET", "/curocast/data/episodes?" + new URLSearchParams({ state: "new" })), call("GET", "/curocast/data/podcasts"), call("GET", "/curocast/data/stats")]);
      if (mark !== turn || place.name !== "home") return;
      homeData = { arts: arts.items, eps: eps.items, resume: pods.resume, stats };
      episodesHere = eps.items;
      resume = pods.resume;
      paintHome();
    } catch (e) { if (mark === turn) { if (homeData) fail(e); else unreadable(); } }
  }
  const sec = (title, n, href) => h("div", { class: "cst-sec" }, h("h2", {}, title, n ? h("small", {}, String(n)) : null), href ? h("a", { class: "cst-sec-all", href }, t("See all")) : null);
  function episodeCard(e) {
    const btn = h("button", { type: "button", class: "cst-card-play", "aria-label": t("Play"), title: t("Play"), "data-ep-play": e.uid, disabled: !e.has_audio,
      onclick: (ev) => { ev.stopPropagation(); if (playingNow(e)) audio.pause(); else play(e); } }, icon(playingNow(e) ? "pause" : "play"));
    const card = h("div", { class: "cst-card", role: "button", tabindex: "0", "data-episode": e.uid },
      h("span", { class: "cst-card-art" }, coverOf(e.show, e.show_title, "is-card"), btn),
      h("span", { class: "cst-card-title" }, e.title || t("Untitled episode")),
      h("span", { class: "cst-card-sub" }, [e.show_title, ago(e.published)].filter(Boolean).join(" · ")));
    const go = () => { location.hash = "#/podcast/" + encodeURIComponent(e.show); };
    card.addEventListener("click", go);
    card.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
    return card;
  }
  // Unread on Home is a table (István 2026-12-31, "transform the unread into a table like"; rules K14): title, feed, when.
  function unreadTable(arts) {
    const head = h("div", { class: "cd-table-head" }, h("span", {}, t("Title")), h("span", {}, t("Feed")), h("span", { class: "is-num" }, t("When")));
    return h("div", { class: "cd-table cst-unread-table", role: "table" }, head, arts.map((a) => {
      const row = h("div", { class: "cd-table-row", role: "row", tabindex: "0", "data-uid": a.uid },
        h("span", { class: "cd-table-main", title: a.summary || "" }, a.title || a.summary || host(a.link)),  // a post's words are its title
        h("span", { class: "cst-unread-src" }, tile(a.source, a.source_title), h("span", {}, a.source_title || host(a.link))),
        h("span", { class: "is-num" }, ago(a.published)));
      // A video opens its site and a picture the viewer, wherever they are listed; the rest open in the reader.
      const go = () => { if (a.shape === "videos") return watch(a); if (a.shape === "pictures" && a.pictures) return viewer(picturesOf(a), 0); openSoon = a.uid; location.hash = "#/unread"; };
      row.addEventListener("click", go);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
      return row;
    }));
  }
  // Home's figures, cards like Tracker's home: what came in (with the last seven days), the listening, what is followed.
  function statsBand(st) {
    const fig = (v, l) => h("span", { class: "cst-stat-fig" }, h("span", { class: "cst-stat-num" }, String(v)), h("small", {}, l));
    const card = (ic, title, href, figs, more) => h("a", { class: "cst-stat", href }, h("span", { class: "cst-stat-head" }, icon(ic), h("span", {}, title)), h("span", { class: "cst-stat-figs" }, figs), more || null);
    const top = Math.max(1, ...st.days.map((d) => d.articles));
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { weekday: "short" });
    const week = h("span", { class: "cst-week", role: "img", "aria-label": t("Articles each day this week") }, st.days.map((d) =>
      h("span", { class: "cst-week-day", title: d.articles + " · " + fmt.format(new Date(d.day + "T12:00:00")) }, (() => { const bar = h("span", { class: "cst-week-bar" }); bar.style.height = Math.max(4, Math.round((d.articles / top) * 100)) + "%"; return bar; })(), h("small", {}, fmt.format(new Date(d.day + "T12:00:00")).slice(0, 2)))));
    const busy = st.busiest ? h("span", { class: "cst-stat-note" }, t("Busiest this week: %(name)s, %(num)s articles", { name: st.busiest.title, num: st.busiest.articles })) : null;
    return h("section", { class: "cst-stats", "aria-label": t("Figures") },
      card("newspaper", t("Articles"), "#/unread", [fig(side.unread, t("Unread")), fig(st.today, t("Today")), fig(st.week, t("This week"))], week),
      card("headphones", t("Listening"), "#/podcasts", [fig(st.episodes_waiting, t("New episodes")), fig(length(st.seconds_left) || "0", t("Left to hear")), fig(length(st.seconds_heard_week) || "0", t("Heard this week"))]),
      card("library", t("Following"), "#/feeds", [fig(side.feeds.length, t("Feeds")), fig(side.shows.length, t("Podcasts"))], busy));
  }
  function paintHome() {
    const { arts, eps, resume: inHand, stats } = homeData;
    const out = [];
    // Nothing followed yet: Curo's one empty state with the two ways in, as Tracker's empty home (not a page of zeros).
    if (!side.feeds.length && !side.shows.length) {
      view.className = "cst-main is-wide cst-home-main";
      view.replaceChildren(cd("empty", { title: t("You follow nothing yet"), icon: "rss", text: t("Follow the feeds of the sites you read and the podcasts you hear; what is new gathers here.") },
        h("button", { type: "button", class: "btn primary", onclick: () => addWindow(true, false) }, icon("rss"), t("Follow a feed")),
        h("button", { type: "button", class: "btn", onclick: () => addWindow(true, true) }, icon("mic"), t("Follow a podcast"))));
      return;
    }
    if (inHand && !inHand.played) {
      out.push(h("section", { class: "cst-hero" }, h("button", { type: "button", class: "cst-hero-art", "aria-label": inHand.show_title, onclick: () => { location.hash = "#/podcast/" + encodeURIComponent(inHand.show); } }, coverOf(inHand.show, inHand.show_title, "is-hero")),
        h("div", { class: "cst-hero-text" }, h("span", { class: "cst-hero-label" }, t("Go on listening")), h("h2", {}, inHand.title), h("span", { class: "cst-line-sub" }, [inHand.show_title, episodeState(inHand)].filter(Boolean).join(" · ")),
          h("div", { class: "cst-hero-actions" }, playButton(inHand)))));
    }
    if (stats) out.push(statsBand(stats));
    const newEps = eps.filter((e) => !inHand || e.uid !== inHand.uid);
    if (newEps.length) out.push(h("section", { class: "cst-shelf" }, sec(t("New episodes"), side.podcasts, "#/podcasts"), h("div", { class: "cst-cards" }, newEps.slice(0, 16).map(episodeCard))));
    if (arts.length) out.push(h("section", { class: "cst-shelf" }, sec(t("Unread"), side.unread, "#/unread"), unreadTable(arts.slice(0, 15))));
    if (!out.length) out.push(emptyPane("inbox", t("Nothing new. You are up to date.")));
    view.className = "cst-main is-wide cst-home-main";
    view.replaceChildren(...out);
  }

  function feedsPage() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const feeds = followKind === "podcasts" ? [] : side.feeds.filter((f) => words.every((w) => [f.title, f.url, f.keyword].join(" ").toLowerCase().includes(w)));
    const head = h("div", { class: "cst-head" }, h("h1", {}, t("Following")));
    const out = [head];
    const shows = followKind === "feeds" ? [] : side.shows.filter((x) => words.every((w) => [x.title, x.keyword].join(" ").toLowerCase().includes(w)));
    if (followKind !== "podcasts" && (feeds.length || followKind === "feeds")) out.push(h("div", { class: "cst-group" }, t("Feeds")));
    if (!feeds.length && followKind === "feeds") out.push(emptyLine(query ? t("No feeds match.") : t("You follow no feeds yet. Follow one with the + above.")));
    if (!feeds.length && !shows.length && followKind === "all") out.push(emptyLine(query ? t("Nothing matches.") : t("You follow nothing yet. Follow a feed or a podcast with the + above.")));
    if (feeds.length) {
      feeds.sort((a, b) => (a.title || host(a.url)).localeCompare(b.title || host(b.url)));
      out.push(h("ul", { class: "cst-lines" }, feeds.map((f) => {
        const more = iconBtn("ellipsis", t("More"), (e) => { e.stopPropagation(); feedMenu(f, more); });
        const row = h("li", { class: "cst-line", tabindex: "0", "data-feed": f.uid }, tile(f.uid, f.title || host(f.url)),
          h("div", {}, h("div", { class: "cst-line-title" }, f.title || host(f.url)), feedSub(f)),
          h("span", { class: "cst-line-n" }, f.unread ? t("%(num)s unread", { num: f.unread }) : ""), more);
        row.addEventListener("click", () => { location.hash = "#/feed/" + encodeURIComponent(f.uid); });
        row.addEventListener("keydown", (e) => { if (e.key === "Enter") location.hash = "#/feed/" + encodeURIComponent(f.uid); });
        return row;
      })));
    }
    // The podcasts followed, so a show with nothing new is still one click away.
    if (!shows.length && followKind === "podcasts") out.push(emptyLine(query ? t("No podcasts match.") : t("You follow no podcasts yet. Follow one with the + above.")));
    if (shows.length) {
      out.push(h("div", { class: "cst-group" }, t("Podcasts")), h("ul", { class: "cst-lines" }, shows.slice().sort((a, b) => a.title.localeCompare(b.title)).map((x) => {
        const more = iconBtn("ellipsis", t("More"), (e) => { e.stopPropagation(); cd.menu(more, showItems(x), { label: x.title }); });
        const row = h("li", { class: "cst-line", tabindex: "0", "data-show": x.uid }, cover(x.has_image ? x.uid : "", x.title, "is-line"),
          h("div", {}, h("div", { class: "cst-line-title" }, x.title), h("div", { class: "cst-line-sub" }, x.author || host(x.url))),
          h("span", { class: "cst-line-n" }, x.new ? t("%(num)s new", { num: x.new }) : ""), more);
        const go = () => { location.hash = "#/podcast/" + encodeURIComponent(x.uid); };
        row.addEventListener("click", go);
        row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
        return row;
      })));
    }
    view.className = "cst-main is-wide";
    view.replaceChildren(...out);
  }

  // One window for a feed's details: its name, its collections, how important it is and how many articles it keeps.
  // A quick choice in a view window or a settings row: the kit's own dropdown (<cd-choice> single, rules M13), as the Keyword row.
  // picked() gives the choice in its own type (a number stays a number); a pick sends `change`.
  function pick(label, choices, value, paint) {
    const c = cd("choice", { mode: "single", label, options: choices.map((v) => ({ value: String(v), label: paint(v), checked: v === value })) });
    c.make();
    c.picked = () => { const v = c.value; return choices.find((x) => String(x) === v) ?? value; };
    return c;
  }
  const importanceName = (v) => ({ high: t("High"), medium: t("Medium"), low: t("Low") }[v] || v);
  const keepName = (n) => t("%(num)s articles", { num: n });
  const EVERY = [0, 15, 60, 180, 720, 1440];  // feeds.EVERY: minutes between fetches picked by hand; 0 = by itself
  const span = (m) => (m < 60 ? t("%(num)s minutes", { num: m }) : m < 1440 ? (m === 60 ? t("1 hour") : t("%(num)s hours", { num: Math.round(m / 60) })) : t("1 day"));
  const everyName = (f) => (m) => (m ? t("Every %(time)s", { time: span(m) }) : f.interval_min ? t("By itself (now every %(time)s)", { time: span(f.interval_min) }) : t("By itself"));
  // A feed's or podcast's own picture is changed from its ⋯ menus (the feed's and its Details window's), saved at once, never by a
  // button in the window (István 2026-12-29, cd.pictureEntries): Upload (cropped square), Choose from Art, Remove.
  let pictureInput = null, pictureFor = null;
  function pictureEntries(f) {
    if (!pictureInput) {
      pictureInput = h("input", { type: "file", accept: "image/*", hidden: true, "aria-label": t("Picture") });
      pictureInput.addEventListener("change", async () => {
        const file = pictureInput.files[0], src = pictureFor;
        pictureInput.value = "";
        if (!file || !src) return;
        const cropped = await cd.crop(file, "square");
        if (cropped) savePicture(src, cropped);  // Cancel in the crop editor keeps what was there
      });
      document.body.append(pictureInput);
    }
    const url = "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/picture";
    return cd.pictureEntries(pictureInput, { what: "picture", remove: OWN_PICTURE.has(f.uid) ? async () => {
      try { await call("DELETE", url); OWN_PICTURE.delete(f.uid); cd.toast(t("Picture removed"), { level: "quiet" }); await loadSide(); render(); } catch (e) { fail(e); } } : null })
      .map((e) => ({ ...e, onSelect: () => { pictureFor = f; e.onSelect(); } }));
  }
  async function savePicture(f, file) {
    try {
      await call("PUT", "/curocast/data/feeds/" + encodeURIComponent(f.uid) + "/picture", file, true);
      OWN_PICTURE.set(f.uid, Date.now());
      cd.toast(t("Picture saved"), { level: "quiet" });
      await loadSide(); render();
    } catch (e) { fail(e); }
  }
  const SHAPES = ["articles", "pictures", "episodes", "videos", "posts"];
  const SHAPE_NAMES = { articles: t("Articles"), pictures: t("Pictures"), episodes: t("Episodes"), videos: t("Videos"), posts: t("Posts") };
  const kindName = (k) => (k === "podcast" ? t("Podcasts") : SHAPE_NAMES[k] || k);
  const KIND_ICONS = { articles: "newspaper", pictures: "image", episodes: "book-open", videos: "circle-play", posts: "message-square", podcast: "mic" };
  async function feedWindow(f) {
    let kept = { importance: ["high", "medium", "low"], keep: [50, 100, 200, 500, 1000] };
    try { kept = await call("GET", "/curocast/data/settings"); } catch (e) { /* the usual choices */ }
    const name = h("input", { type: "text", autocomplete: "off", value: f.title || "" });
    const keyword = cd("choice", { mode: "single", label: t("Keyword"), empty: t("None"), "allow-new": true, search: "always",
      options: [{ value: "", label: t("None"), checked: !f.keyword }, ...[...new Set([f.keyword || "", ...knownKeywords()])].filter(Boolean).map((k) => ({ value: k, label: k, checked: k === (f.keyword || "") }))] });
    keyword.make();
    const inCollections = (side.collections || []).length ? ticks(collectionChoices(), collectionsOfSource(f.uid)) : null;
    const importance = pick(t("Importance"), kept.importance, f.importance, importanceName);
    const keep = pick(t("Articles kept"), [...new Set([...kept.keep, f.keep_limit])].sort((a, b) => a - b), f.keep_limit, keepName);
    const every = pick(t("Look for new"), EVERY, f.every_pick || 0, everyName(f));
    // How the page shows it (plugins/curocast/kinds.py): guessed from the address and what the feed holds, unless picked here.
    const guessed = f.shape_pick ? "" : f.shape;
    const shownAs = pick(t("Shown as"), ["", ...SHAPES], f.shape_pick || "", (v) => (v ? SHAPE_NAMES[v] : guessed ? t("Guessed: %(shape)s", { shape: SHAPE_NAMES[guessed] || guessed }) : t("Guessed")));
    // What the reader keeps of its text (István 2027-01-02, plugins/curocast/fulltext.py tidy): every feed loses menus, link lists,
    // tag lines and the site's logo; Strict also lines that are mostly links and pictures leading elsewhere; or only the pictures.
    const text = f.kind === "podcast" ? null : pick(t("Text kept"), ["", "strict", "pictures"], f.tidy || "", (v) => ({ "": t("The article"), strict: t("Strict"), pictures: t("Only the pictures") }[v]));
    const links = f.kind === "podcast" ? null : pick(t("Links"), [true, false], f.links !== false, (v) => (v ? t("Keep") : t("As plain words")));
    // A webcomic's whole run (plugins/curocast/episodes.py): every episode from the first, each whole, and its chapters.
    const comicLike = f.kind !== "podcast" && (f.shape === "episodes" || f.shape === "pictures" || f.archive);
    const archive = comicLike ? pick(t("Episodes"), [false, true], !!f.archive, (v) => (v ? t("Every episode, kept in Tracker") : t("What the feed sends"))) : null;
    const rules = [{ value: "", label: t("Each episode alone") }, { value: "auto", label: t("By the titles") }];
    if (f.chapters && f.chapters !== "auto") rules.push({ value: f.chapters, label: f.chapters });
    const chapters = comicLike ? cd("choice", { mode: "single", label: t("Chapters"), "allow-new": true, search: "always",
      options: rules.map((r) => ({ ...r, checked: r.value === (f.chapters || "") })) }) : null;
    if (chapters) chapters.make();
    const w = cd.window({ title: f.title || host(f.url), kind: "view", className: "cst-feed-window", done: t("Done"), cancel: false,
      menu: [{ label: t("Look for new articles"), icon: "refresh-cw", onSelect: () => refreshFeed(f) }, null, ...pictureEntries(f), null,
        { label: t("Stop following"), icon: "trash", danger: true, onSelect: () => { w.close(true); unfollow(f); } }],
      body: [cd.rows(null,
        cd.openRow("type", t("Name"), name),
        cd.openRow("hash", t("Keyword"), keyword),
        cd.openRow("flag", t("Importance"), importance),
        f.kind === "podcast" ? null : cd.openRow("layout-grid", t("Shown as"), shownAs),
        text ? cd.openRow("filter", t("Text kept"), text) : null,
        links ? cd.openRow("link", t("Links"), links) : null,
        archive ? cd.openRow("library", t("Episodes"), archive) : null,
        f.archive && f.archive_note ? cd.openRow("info", t("Earlier episodes"), h("span", { class: "cst-line-sub" }, f.archive_note)) : null,
        chapters ? cd.openRow("book-open", t("Chapters"), chapters) : null,
        cd.openRow("archive", t("Articles kept"), keep),
        cd.openRow("refresh-cw", t("Look for new"), every),
        cd.openRow("rss", t("Address"), h("span", { class: "cst-line-sub" }, f.url))),
        inCollections ? h("div", { class: "cst-group" }, t("Collections")) : null, inCollections],
      submit: async () => {
        await call("PATCH", "/curocast/data/feeds/" + encodeURIComponent(f.uid), { title: name.value.trim(), keyword: String(keyword.value || "").trim(), importance: importance.picked(), keep_limit: keep.picked(), every_pick: every.picked(), ...(f.kind === "podcast" ? {} : { shape_pick: shownAs.picked(), tidy: text.picked(), links: links.picked() }),
          ...(comicLike ? { archive: archive.picked(), chapters: String(chapters.value || "").trim() } : {}) });
        texts.clear();  // what the reader keeps may have changed: the open texts are asked again
        if (comicLike && archive.picked() && !f.archive) cd.toast(t("Bringing every earlier episode into Tracker. The bell shows how far it is."), { level: "quiet" });
        if (inCollections) await fileSource(f.uid, inCollections.value());
        await loadSide();
        render();
        return true;
      } });
  }

  // ---- collections (István 2026-12-26): one stream from several sources, articles and episodes together; a source may sit in several ----
  // Play the new episodes: the collection's episodes not heard, oldest first, one after the other (a morning briefing). Its button is
  // the turn's play state, as every Play here: Pause while the turn plays, Go on while it waits.
  function queueButton() {
    const b = iconBtn("list-music", t("Play the new episodes in order"), () => playQueue(place.uid), { "data-queue-play": place.uid });
    paintQueueButton(b);
    return b;
  }
  function paintQueueButton(b) {
    const mine = player.queueOf === b.dataset.queuePlay && !!player.episode;
    const on = mine && !audio.paused;
    const label = on ? t("Pause") : mine ? t("Go on with the new episodes") : t("Play the new episodes in order");
    b.replaceChildren(icon(on ? "pause" : mine ? "play" : "list-music"));
    b.title = label; b.setAttribute("aria-label", label); b.setAttribute("aria-pressed", String(on));
  }
  async function playQueue(uid) {
    if (player.queueOf === uid && player.episode) { if (audio.paused) play(player.episode, true, true); else audio.pause(); return; }
    let got;
    try { got = await call("GET", "/curocast/data/collections/" + encodeURIComponent(uid) + "/items?" + new URLSearchParams({ state: "unread", only: "episodes" })); } catch (e) { fail(e); return; }
    const [first, ...rest] = got.items;
    if (!first) { cd.toast(t("No new episodes here.")); return; }
    player.queue = rest; player.queueOf = uid;
    play(first, true, true);
  }

  const collectionItems = (c) => [
    { label: t("Edit"), icon: "pencil", onSelect: () => { collectionWindow(c); } },
    { label: t("Delete the collection"), icon: "trash", danger: true, onSelect: () => deleteCollection(c) }];
  async function deleteCollection(c) {
    if (!(await cd.confirm(t("Delete %(name)s? Its feeds and podcasts stay followed.", { name: c.name }), { confirmLabel: t("Delete"), danger: true }))) return;
    try { await call("DELETE", "/curocast/data/collections/" + encodeURIComponent(c.uid)); cd.toast(t("Deleted"), { level: "quiet" }); await loadSide(); if (place.name === "col" && place.uid === c.uid) location.hash = "#/collections"; else render(); } catch (e) { fail(e); }
  }
  // A list of ticks: the feeds and podcasts a collection gathers, or the collections a feed or podcast sits in.
  function ticks(choices, chosen) {
    const boxes = choices.map((c) => ({ uid: c.uid, box: h("input", { type: "checkbox", class: "row-select", checked: chosen.includes(c.uid), "aria-label": c.name }) }));
    const list = h("ul", { class: "cst-ticks" }, choices.map((c, n) => h("li", {}, h("label", {}, c.picture || null, h("span", {}, c.name), c.sub ? h("small", {}, c.sub) : null, boxes[n].box))));
    list.value = () => boxes.filter((b) => b.box.checked).map((b) => b.uid);
    return list;
  }
  const sourceChoices = () => [
    ...side.shows.map((s) => ({ uid: s.uid, name: s.title, sub: t("Podcast"), picture: cover(s.has_image ? s.uid : "", s.title, "is-side") })),
    ...side.feeds.map((f) => ({ uid: f.uid, name: f.title || host(f.url), sub: t("Feed"), picture: tile(f.uid, f.title || host(f.url)) }))]
    .sort((a, b) => a.name.localeCompare(b.name));
  // A new collection asks only its name; its View window then picks its icon, keywords and sources. From a feed's or a
  // podcast's page it starts with that one in it.
  function newCollectionWindow(withSource, from_plus) {
    const name = h("input", { type: "text", autocomplete: "off" });
    const from = typeof withSource === "string" ? [withSource] : place.name === "feed" || place.name === "podcast" ? [place.uid] : [];
    cd.window({ title: t("New collection"), kind: "new", done: t("Make"), className: "cst-collection-window", ...plusKinds("collection", from_plus),
      body: [cd.rows(t("Collection"), cd.openRow("type", t("Name"), name))],
      submit: async () => {
        const made = await call("POST", "/curocast/data/collections", { name: name.value.trim(), sources: from });
        await loadSide();
        location.hash = "#/col/" + encodeURIComponent(made.uid);
        setTimeout(() => { const c = collectionOf(made.uid); if (c) collectionWindow(c); }, 0);
        return true;
      } });
  }

  // ---- All collections, a list page like All feeds (István 2026-12-31: "a page like any other") ----
  const sourceName = (uid) => { const x = sourceOf(uid); return x ? x.title || host(x.url) : ""; };
  function collectionSub(c) {
    const n = gathered(c).length;
    return [n ? t("%(num)s sources", { num: n }) : t("Gathers nothing yet"), c.keywords && c.keywords.length ? t("keywords: %(words)s", { words: c.keywords.join(", ") }) : "",
      c.kinds && c.kinds.length ? t("kinds: %(kinds)s", { kinds: c.kinds.map(kindName).join(", ") }) : ""].filter(Boolean).join(" · ");
  }
  function collectionsPage() {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const all = (side.collections || []).filter((c) => words.every((w) => [c.name, (c.keywords || []).join(" "), ...gathered(c).map(sourceName)].join(" ").toLowerCase().includes(w)));
    const out = [h("div", { class: "cst-head" }, h("h1", {}, t("Collections")))];
    if (!all.length) out.push(emptyLine(query ? t("No collections match.") : t("No collections yet. Make one with the + above.")));
    out.push(h("ul", { class: "cst-lines" }, all.map((c) => {
      const more = iconBtn("ellipsis", t("More"), (e) => { e.stopPropagation(); cd.menu(more, collectionItems(c), { label: c.name }); });
      const edit = iconBtn("pencil", t("Edit"), (e) => { e.stopPropagation(); collectionWindow(c); });
      const row = h("li", { class: "cst-line cst-line-col", tabindex: "0", "data-collection": c.uid }, h("span", { class: "cst-col-icon" }, icon(collectionIcon(c))),
        h("div", {}, h("div", { class: "cst-line-title" }, c.name), h("div", { class: "cst-line-sub" }, collectionSub(c))),
        h("span", { class: "cst-line-n" }, c.new ? t("%(num)s new", { num: c.new }) : ""), edit, more);
      const go = () => { location.hash = "#/col/" + encodeURIComponent(c.uid); };
      row.addEventListener("click", go);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
      return row;
    })));
    view.className = "cst-main is-wide";
    view.replaceChildren(...out);
  }

  // The icons offered first (any Lucide icon is found by its categories or a search), as Curotrack's collections offer theirs.
  const COLLECTION_ICONS = ["layers", "sparkles", "newspaper", "rss", "mic", "audio-lines", "radio", "headphones", "globe", "landmark", "scale", "vote",
    "flag", "building", "briefcase", "chart-line", "coins", "cpu", "code", "rocket", "atom", "flask-conical", "brain", "book-open", "library",
    "graduation-cap", "scroll", "feather", "pen-tool", "palette", "camera", "film", "music", "gamepad-2", "trophy", "heart", "leaf", "mountain",
    "sun", "coffee", "utensils", "plane", "map", "hourglass", "star", "bookmark", "zap", "shield", "church", "castle"];
  // A collection is shown and changed in one View window (rules M2, M13): its rows on a soft card, what it gathers as a list with
  // an Add line, Done saves it all. Feeds and podcasts are picked in a Find window over it: the kind at the left, the search and
  // the ticks at the right.
  const sourcesNow = () => [...side.shows.map((x) => ({ ...x, podcast: true })), ...side.feeds.map((x) => ({ ...x, podcast: false }))]
    .map((x) => ({ ...x, name: x.title || host(x.url) })).sort((a, b) => a.name.localeCompare(b.name));
  const sourcePicture = (x) => (x.podcast ? cover(x.has_image ? x.uid : "", x.name, "is-side") : tile(x.uid, x.name));
  const knownKeywords = () => [...new Set([...side.feeds, ...side.shows].map((x) => (x.keyword || "").trim().toLowerCase()).filter(Boolean))].sort();
  function collectionWindow(c) {
    let picked = c.sources.slice(), words = (c.keywords || []).slice(), glyph = c.icon || "", gathers = (c.kinds || []).slice();
    const name = h("input", { type: "text", autocomplete: "off", value: c.name });
    const look = cd("look", { label: t("Icon"), icon: glyph, icons: COLLECTION_ICONS.join(","), "default-icon": collectionIcon({ ...c, icon: "" }), "none-icon": t("Default") });
    look.make();
    look.addEventListener("change", () => { glyph = (look.value && look.value.icon) || ""; });
    const keywords = cd("choice", { mode: "names", label: t("Keywords"), empty: t("None"), "allow-new": true, search: "always" });
    const fillKeywords = () => { keywords.options = [...new Set([...words, ...knownKeywords()])].map((k) => ({ value: k, label: k, checked: words.includes(k) })); keywords.summary = words.join(", ") || t("None"); };
    keywords.addEventListener("change", () => { words = keywords.value.map((k) => k.trim().toLowerCase()).filter(Boolean); keywords.summary = words.join(", ") || t("None"); paintGathered(); });
    keywords.addEventListener("cd-open", fillKeywords);
    keywords.make();
    fillKeywords();
    // Kinds gather by themselves too (István 2027-01-02): Videos brings every YouTube feed, Episodes every webcomic, now and later.
    const kinds = cd("choice", { mode: "select", label: t("Kinds"), empty: t("None"),
      options: [...SHAPES, "podcast"].map((k) => ({ value: k, label: kindName(k), checked: gathers.includes(k) })) });
    kinds.addEventListener("change", () => { gathers = kinds.value.slice(); paintGathered(); });
    kinds.make();
    // What it gathers: the ones picked by hand (each with its X), then those its keywords or kinds bring (they leave with them).
    const gatheredRows = h("div", { class: "vi-rows" });
    let showAllMine = false;
    const byWordOf = (x) => words.includes((x.keyword || "").trim().toLowerCase());
    const kindOf = (x) => (x.podcast ? "podcast" : x.shape || "articles");
    const brought = () => sourcesNow().filter((x) => !picked.includes(x.uid) && (byWordOf(x) || gathers.includes(kindOf(x))));
    function paintGathered() {
      const all = sourcesNow();
      const mine = all.filter((x) => picked.includes(x.uid));
      const SHOWN = 8;
      const mineShown = showAllMine || mine.length <= SHOWN + 1 ? mine : mine.slice(0, SHOWN);
      const byWord = {}, byKind = {};
      brought().forEach((x) => {
        if (gathers.includes(kindOf(x))) (byKind[kindOf(x)] = byKind[kindOf(x)] || []).push(x);
        else { const k = (x.keyword || "").trim().toLowerCase(); (byWord[k] = byWord[k] || []).push(x); }
      });
      const rows = [...mineShown.map((x) => h("div", { class: "vi-row cst-gathered" }, h("span", { class: "vi-k" }, sourcePicture(x), h("span", { class: "cst-gathered-name" }, x.name)),
        h("span", { class: "cst-gathered-end" }, h("span", { class: "cst-gathered-sub" }, x.podcast ? t("Podcast") : t("Feed")),
          iconBtn("x", t("Take out"), () => { picked = picked.filter((u) => u !== x.uid); paintGathered(); })))),
        mineShown.length < mine.length ? h("div", { class: "vf-add-detail" }, h("button", { type: "button", class: "action-menu-trigger vf-add-detail-btn", onclick: () => { showAllMine = true; paintGathered(); } },
          icon("chevron-down"), h("span", {}, t("Show all %(num)s", { num: mine.length })))) : null,
        // Those a keyword brings fold into one row each: the keyword, how many, and their names.
        ...Object.keys(byWord).sort().map((k) => h("div", { class: "vi-row cst-gathered" }, h("span", { class: "vi-k" }, h("span", { class: "cst-col-icon" }, icon("hash")),
          h("span", { class: "cst-gathered-name" }, k, h("span", { class: "cst-gathered-sub" }, " · " + byWord[k].map((x) => x.name).join(", ")))),
          h("span", { class: "cst-gathered-end" }, h("span", { class: "cst-gathered-sub" }, t("%(num)s by keyword", { num: byWord[k].length }))))),
        // and those a kind brings, one row each: the kind, their names, how many
        ...gathers.filter((k) => byKind[k]).map((k) => h("div", { class: "vi-row cst-gathered" }, h("span", { class: "vi-k" }, h("span", { class: "cst-col-icon" }, icon(KIND_ICONS[k] || "layers")),
          h("span", { class: "cst-gathered-name" }, kindName(k), h("span", { class: "cst-gathered-sub" }, " · " + byKind[k].map((x) => x.name).join(", ")))),
          h("span", { class: "cst-gathered-end" }, h("span", { class: "cst-gathered-sub" }, t("%(num)s by kind", { num: byKind[k].length })))))].filter(Boolean);
      const add = h("div", { class: "vf-add-detail" }, h("button", { type: "button", class: "action-menu-trigger vf-add-detail-btn" }, icon("plus"), h("span", {}, t("Add feeds and podcasts"))));
      add.firstChild.addEventListener("click", () => findSources(picked, brought().map((x) => x.uid), (chosen) => { picked = chosen; paintGathered(); }));
      gatheredRows.replaceChildren(...rows, add);
    }
    paintGathered();
    const gathered = h("div", { class: "vi-group" }, h("div", { class: "settings-window-title", role: "heading", "aria-level": "2" }, t("What it gathers")), gatheredRows);
    cd.window({ title: c.name, kind: "view", done: t("Done"), cancel: false, className: "cst-collection-window",
      menu: [{ label: t("Open"), icon: "layers", onSelect: () => { location.hash = "#/col/" + encodeURIComponent(c.uid); } },
        { label: t("Delete the collection"), icon: "trash", danger: true, onSelect: () => deleteCollection(c) }],
      body: [cd.rows(t("Collection"), cd.openRow("type", t("Name"), name), cd.openRow("smile", t("Icon"), look), cd.openRow("hash", t("Keywords"), keywords), cd.openRow("shapes", t("Kinds"), kinds)), gathered],
      submit: async () => {
        if (!name.value.trim()) { cd.toast(t("Give the collection a name"), { variant: "error" }); return false; }
        await call("PATCH", "/curocast/data/collections/" + encodeURIComponent(c.uid), { name: name.value.trim(), icon: glyph, keywords: words, kinds: gathers, sources: picked });
        await loadSide();
        render();
        return true;
      } });
  }
  const KINDS = () => [["all", t("Everything")], ["feeds", t("Feeds")], ["podcasts", t("Podcasts")]];
  function findSources(picked, brought, choose) {
    let kind = "all";
    const chosen = new Set(picked);
    const search = cd("search-field", { label: t("Search feeds and podcasts") }).make();
    const kinds = cd("segmented", { label: t("Kind"), value: kind, choices: KINDS() }).make();
    const list = h("div", { class: "find-list", role: "list" });
    const paint = () => {
      const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const shown = sourcesNow().filter((x) => (kind === "all" || (kind === "podcasts") === x.podcast) && words.every((w) => [x.name, x.url, x.keyword].join(" ").toLowerCase().includes(w)));
      if (!shown.length) { list.replaceChildren(emptyLine(sourcesNow().length ? t("Nothing matches.") : t("Follow a feed or a podcast first, with the + above."))); return; }
      list.replaceChildren(...shown.map((x) => {
        const byKeyword = brought.includes(x.uid);
        const box = h("input", { type: "checkbox", checked: byKeyword || chosen.has(x.uid), disabled: byKeyword, "aria-label": x.name });
        box.addEventListener("change", () => { if (box.checked) chosen.add(x.uid); else chosen.delete(x.uid); });
        const sub = [x.podcast ? t("Podcast") : t("Feed"), byKeyword ? t("By keyword %(word)s", { word: x.keyword }) : x.keyword ? "#" + x.keyword : ""].filter(Boolean).join(" · ");
        return h("label", { class: "find-hit" + (byKeyword ? " is-off" : ""), role: "listitem" }, box, sourcePicture(x),
          h("span", { class: "find-hit-text" }, h("span", { class: "find-hit-title" }, x.name), h("span", { class: "find-hit-sub" }, sub)), icon("check"));
      }));
    };
    search.addEventListener("input", paint);
    kinds.addEventListener("change", () => { kind = kinds.value; paint(); });
    paint();
    cd.window({ title: t("Add feeds and podcasts"), kind: "find", size: "large", done: t("Choose"),
      body: [h("div", { class: "find-cols" }, h("div", { class: "find-side" }, cd.field(t("Kind"), kinds)), h("div", { class: "find-search" }, search, list))],
      submit: () => { choose([...chosen]); return true; } });
    setTimeout(() => search.focus(), 50);
  }
  const collectionChoices = () => (side.collections || []).map((c) => ({ uid: c.uid, name: c.name, picture: icon("layers") }));
  const collectionsOfSource = (uid) => (side.collections || []).filter((c) => c.sources.includes(uid)).map((c) => c.uid);
  async function fileSource(uid, chosen) {
    await call("PUT", "/curocast/data/feeds/" + encodeURIComponent(uid) + "/collections", { collections: chosen });
  }
  // A feed's or a podcast's collections, from its ⋯ menu.
  function sourceCollectionsWindow(src) {
    const title = src.title || host(src.url);
    if (!(side.collections || []).length) { newCollectionWindow(src.uid); return; }
    const picked = ticks(collectionChoices(), collectionsOfSource(src.uid));
    let w = null;
    // New collection is an item of its ⋯, as every action of a View (rules M13: no buttons in a window's body).
    w = cd.window({ title: t("Collections of %(name)s", { name: title }), kind: "view", done: t("Done"), cancel: false, className: "cst-collection-window",
      menu: [{ label: t("New collection"), icon: "plus", onSelect: () => { w.close(true); newCollectionWindow(src.uid); } }],
      body: [picked],
      submit: async () => { await fileSource(src.uid, picked.value()); await loadSide(); render(); return true; } });
  }
  document.querySelectorAll("[data-cst-new-collection]").forEach((b) => b.addEventListener("click", () => newCollectionWindow(null)));

  // ---- the + : any address; a feed is followed, any other page is kept as a link ----
  // A podcast is a feed too: whichever way it is followed, it opens on its own page among the podcasts.
  // The header's + opens a window at once (UP-1, István 2026-12-31): Feed | Podcast | Link | Collection as tabs along its top, the
  // one that fits the place first; Import OPML is in the ⋯ of the Feed and Podcast windows (and in Settings).
  function plusKinds(active, from_plus) {
    if (!from_plus) return {};
    const again = (x) => Object.assign({}, x, { tabs: true });
    const kinds = [
      { key: "feed", label: t("Feed"), icon: "rss", open: (x) => addWindow(true, false, again(x)) },
      { key: "podcast", label: t("Podcast"), icon: "mic", open: (x) => addWindow(true, true, again(x)) },
      { key: "link", label: t("Link"), icon: "link", open: (x) => addWindow(false, false, again(x)) },
      { key: "collection", label: t("Collection"), icon: "layers", open: (x) => newCollectionWindow(null, again(x)) }];
    return { kinds: kinds.map((k) => ({ ...k, active: k.key === active })), swapped: !!from_plus.swapped };
  }
  function addWindow(feedOnly, podcast, from_plus) {
    // No hint text and no placeholder (rules M): the title says what goes in.
    const address = h("input", { type: "url", autocomplete: "off", spellcheck: "false", inputmode: "url" });
    const opml = feedOnly && from_plus ? { menu: [{ label: t("Import OPML"), icon: "download", onSelect: () => { w.close(true); importOpml(); } }] } : {};
    const w = cd.window({ title: podcast ? t("Follow a podcast") : feedOnly ? t("Follow a feed") : from_plus ? t("Save a link") : t("Follow a feed or save a link"), kind: "new",
      done: feedOnly ? t("Follow") : from_plus ? t("Save") : t("Add"), ...plusKinds(podcast ? "podcast" : feedOnly ? "feed" : "link", from_plus), ...opml,
      body: [cd.rows(null, cd.openRow("link", t("Address"), address))],
      submit: async () => {
        const url = address.value.trim();
        if (!url) { address.focus(); return false; }
        let feed = null;
        if (feedOnly) {
          feed = await call("POST", "/curocast/data/feeds", { url });
          cd.toast(feed.kind === "podcast" ? t("Followed %(name)s", { name: feed.title }) : t("Followed"), { level: "quiet" });
        } else {
          const got = await call("POST", "/curocast/data/add", { url });
          feed = got.kind === "feed" ? got.feed : null;
          cd.toast(feed ? t("Followed %(name)s", { name: feed.title }) : t("Saved in Links"), { level: "quiet" });
        }
        if (podcast && feed && feed.kind !== "podcast") cd.toast(t("This feed has no episodes to hear; it is with the articles."));
        await loadSide();
        if (feed && feed.kind === "podcast") location.hash = "#/podcast/" + encodeURIComponent(feed.uid); else render();
        return true;
      } });
  }

  async function importOpml() {
    const chooser = h("input", { type: "file", accept: ".opml,.xml,text/xml,text/x-opml", hidden: true });
    chooser.addEventListener("change", async () => {
      const file = chooser.files[0];
      chooser.remove();
      if (!file) return;
      try {
        const done = await call("POST", "/curocast/data/opml", await file.arrayBuffer(), true);
        cd.toast(t("%(num)s feeds added", { num: done.added }) + (done.skipped.length ? " · " + t("%(num)s skipped", { num: done.skipped.length }) : ""));
        await loadSide();
        render();
      } catch (e) { fail(e); }
    });
    document.body.append(chooser);
    chooser.click();
  }

  // ---- saved links ----
  async function linksPage() {
    const mark = ++turn;
    let links = [];
    try { links = (await call("GET", "/curocast/data/links?q=" + encodeURIComponent(query))).items; } catch (e) { if (mark === turn) unreadable(); return; }
    if (mark !== turn) return;
    const head = h("div", { class: "cst-head" }, h("h1", {}, t("Links")));
    const rows = links.map((l) => {
      const link = safeUrl(l.url);
      const del = iconBtn("trash", t("Delete"), async (e) => {
        e.stopPropagation();
        try { await call("DELETE", "/curocast/data/links/" + encodeURIComponent(l.uid)); side.links -= 1; paintSide(); cd.toast(t("Link deleted"), { level: "quiet" }); render(); } catch (err) { fail(err); }
      });
      const row = h("li", { class: "cst-line cst-line-link", tabindex: "0" }, tile(host(l.url), host(l.url)),
        h("div", {}, h("div", { class: "cst-line-title" }, l.title || host(l.url)), h("div", { class: "cst-line-sub" }, [host(l.url), l.note || l.summary].filter(Boolean).join(" · "))), del);
      const open = () => { if (link) window.open(link, "_blank", "noopener,noreferrer"); };
      row.addEventListener("click", open);
      row.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
      return row;
    });
    view.className = "cst-main is-wide";
    view.replaceChildren(head, rows.length ? h("ul", { class: "cst-lines" }, rows) : emptyLine(query ? t("No links match.") : t("No saved links yet.")));
  }

  // ---- Curocast's own settings, rows as in Curo's Settings ----
  const badge = (name) => h("span", { class: "settings-row-badge", "aria-hidden": "true" }, icon(name));
  const label = (text, hint) => h("span", { class: "settings-field-label" }, text, hint ? h("span", { class: "settings-field-hint" }, hint) : null);
  const setRow = (name, text, hint, ...controls) => h("div", { class: "settings-field-row" }, badge(name), label(text, hint), h("span", { class: "spacer" }), ...controls);
  const setLink = (name, text, hint, href, onclick) => h(href ? "a" : "button", { class: "settings-field-row settings-link-row", href, type: href ? null : "button", onclick, download: href && href.endsWith(".opml") ? "" : null },
    badge(name), label(text, hint), h("span", { class: "spacer" }), icon("chevron-right"));
  const setGroup = (title, ...rows) => [h("div", { class: "section-row", role: "heading", "aria-level": "2" }, h("span", { class: "section-row-title" }, title)), h("div", { class: "card" }, ...rows)];
  async function settingsPage() {
    const mark = ++turn;
    view.className = "cst-main is-wide";
    let kept;
    try { kept = await call("GET", "/curocast/data/settings"); } catch (e) { if (mark === turn) unreadable(); return; }
    if (mark !== turn) return;
    const save = async (fields) => { try { kept.new = (await call("POST", "/curocast/data/settings", fields)).new; cd.toast(t("Saved"), { level: "quiet" }); } catch (e) { fail(e); } };
    const importance = pick(t("Importance"), kept.importance, kept.new.importance, importanceName);
    importance.addEventListener("change", () => save({ importance: importance.picked() }));
    const keep = pick(t("Articles kept"), kept.keep, kept.new.keep_limit, keepName);
    keep.addEventListener("change", () => save({ keep_limit: keep.picked() }));
    view.replaceChildren(h("div", { class: "cst-head" }, h("h1", {}, t("Settings"))), h("div", { class: "cst-settings settings-stack" },
      ...setGroup(t("New feeds"),
        setRow("flag", t("Importance"), t("What a feed you follow starts with"), importance),
        setRow("archive", t("Articles kept"), t("The newest ones per feed; saved articles always stay"), keep)),
      ...setGroup(t("Your feeds"),
        setLink("download", t("Import OPML"), t("Follow the feeds another reader exported"), null, importOpml),
        setLink("upload", t("Export OPML"), t("Every feed you follow, with its keyword as a folder"), "/settings/feeds/export.opml")),
      ...setGroup(t("More"),
        setLink("settings", t("Feeds in Curodesk's settings"), t("Its own address and the link in the menu"), "/settings/web-apps/curocast"),
        setLink("palette", t("Theme and mode"), t("Set once in Curodesk, the same in every app"), "/settings/appearance"))));
  }

  // ---- podcasts (podcasts.py): the shows, their episodes and the player at the foot ----
  // A podcast is a feed whose items carry audio: the + follows it like any feed and it lands here, not among the articles.
  // The audio plays through Curo (/curocast/data/episodes/<uid>/audio); where it stopped is kept on the server, so another
  // browser or the phone goes on from there. An episode is heard at its end (or with less than 30 seconds left).
  const SPEEDS = [1, 1.25, 1.5, 1.75, 2, 0.8];
  const LAST = "curocast-last-episode", SPEED = "curocast-speed";
  let resume = null, episodesHere = [], episodesNext = "", showHere = null;
  const cover = (show, title, cls) => {
    const fallback = () => { const el = tile(show, title, cls); el.classList.remove("has-picture"); return el; };
    if (!show) return fallback();
    const img = h("img", { class: "cst-cover" + (cls ? " " + cls : ""), src: "/curocast/data/podcasts/" + encodeURIComponent(show) + "/cover" + (OWN_PICTURE.has(show) ? "?v=" + OWN_PICTURE.get(show) : ""), alt: "", loading: "lazy", decoding: "async" });
    img.addEventListener("error", () => img.replaceWith(fallback()), { once: true });
    return img;
  };
  function clock(seconds) {
    const s = Math.max(0, Math.round(seconds || 0)), hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return (hh ? hh + ":" + String(mm).padStart(2, "0") : String(mm)) + ":" + String(ss).padStart(2, "0");
  }
  function length(seconds) {
    const m = Math.round((seconds || 0) / 60);
    if (!m) return "";
    return m < 60 ? t("%(num)s min", { num: m }) : t("%(h)s h %(m)s min", { h: Math.floor(m / 60), m: m % 60 });
  }
  function episodeState(e) {
    if (e.played) return t("Heard");
    if (e.position > 0 && e.duration) return t("%(time)s left", { time: length(e.duration - e.position) || clock(e.duration - e.position) });
    return length(e.duration);
  }

  // The podcasts read as the feeds (István 2026-12-26, layout B): New episodes and each show are lists like Unread, day by day;
  // an episode opens beside the list like an article, with its one Play there, and the player at the foot plays it.
  const EPSTATE = "curocast-episodes";
  const EPSTATES = ["new", "progress", "saved", "all"];
  let epState = "new";
  try { epState = EPSTATES.includes(localStorage.getItem(EPSTATE)) ? localStorage.getItem(EPSTATE) : "new"; } catch (e) { /* storage blocked */ }
  const isEpisodes = () => place.name === "podcasts" || place.name === "podcast";
  const showOf = (uid) => side.shows.find((s) => s.uid === uid) || (showHere && showHere.uid === uid ? showHere : null);
  const coverOf = (show, title, cls) => { const s = showOf(show); return cover(s && s.has_image ? show : "", title || (s && s.title), cls); };

  async function loadEpisodes(append) {
    const mark = ++turn;
    const params = place.name === "podcast" ? { state: "all", show: place.uid, q: query } : { state: query ? "all" : epState, q: query };
    try {
      const wanted = [call("GET", "/curocast/data/episodes?" + new URLSearchParams({ ...params, before: append ? episodesNext : "" }))];
      if (place.name === "podcast" && !append) wanted.push(call("GET", "/curocast/data/podcasts/" + encodeURIComponent(place.uid)));
      if (place.name === "podcasts" && !append) wanted.push(call("GET", "/curocast/data/podcasts"));
      const [list, more] = await Promise.all(wanted);
      if (mark !== turn) return;
      episodesHere = append ? episodesHere.concat(list.items) : list.items;
      episodesNext = list.next;
      if (place.name === "podcast" && more) showHere = more;
      if (place.name === "podcasts" && more) resume = more.resume;
      paintEpisodes();
    } catch (e) {
      if (mark !== turn) return;
      if (e.status === 404 && place.name === "podcast") { fail(e); location.hash = "#/podcasts"; } else if (append || episodesHere.length) fail(e); else unreadable();
    }
  }
  function episodesTitle() {
    if (place.name === "podcast") { const s = showOf(place.uid); return s ? s.title : t("Podcast"); }
    return { new: t("New episodes"), progress: t("In progress"), saved: t("Saved episodes"), all: t("All episodes") }[epState];
  }
  function episodesHead() {
    const tools = [];
    if (place.name === "podcast") {
      const s = showOf(place.uid);
      if (s && s.new) tools.push(iconBtn("check-check", t("No episode stays new"), () => seen(s.uid)));
      if (showHere) { const more = iconBtn("ellipsis", t("More"), () => cd.menu(more, showItems(showHere), { label: showHere.title })); tools.push(more); }
    } else {
      if (epState === "new" && side.podcasts) tools.push(iconBtn("check-check", t("No episode stays new"), () => seen("all")));
    }
    const s = place.name === "podcast" ? showOf(place.uid) : null;
    const n = place.name === "podcast" ? (s ? s.new : 0) : epState === "new" ? side.podcasts : 0;
    return h("div", { class: "cst-list-head" }, h("h1", {}, episodesTitle(), n ? h("small", {}, String(n)) : null), ...tools);
  }
  async function seen(uid) {
    try { await call("POST", "/curocast/data/podcasts/" + encodeURIComponent(uid) + "/seen"); cd.toast(t("Done"), { level: "quiet" }); await loadSide(); loadEpisodes(); } catch (e) { fail(e); }
  }

  const playingNow = (e) => !!player.episode && player.episode.uid === e.uid && !audio.paused;
  function episodeRow(e) {
    const share = e.duration && e.position && !e.played ? Math.min(100, Math.round(100 * e.position / e.duration)) : 0;
    const bar = share ? h("span", { class: "cst-ep-bar" }, h("span", {})) : null;
    if (bar) bar.firstChild.style.width = share + "%";
    const row = h("li", { class: "cst-row cst-ep-row" + (e.new ? "" : " is-read") + (e.uid === openUid ? " is-open" : "") + (playingNow(e) ? " is-playing" : ""), tabindex: "0", "data-episode": e.uid },
      h("div", { class: "cst-row-src" }, coverOf(e.show, e.show_title, "is-row"), h("span", {}, e.show_title)),
      h("div", { class: "cst-row-time" }, h("span", { class: "cst-row-playing", title: t("Playing") }, icon("audio-lines")),
        e.starred ? h("span", { class: "cst-row-saved", title: t("Saved") }, icon("bookmark-check")) : null, ago(e.published)),
      h("div", { class: "cst-row-title" }, e.title || t("Untitled episode")),
      e.summary ? h("div", { class: "cst-row-text" }, e.summary) : null,
      h("div", { class: "cst-ep-meta" }, e.played ? icon("check") : null, bar, h("span", {}, episodeState(e))));
    row.addEventListener("click", () => openEpisode(e));
    row.addEventListener("keydown", (ev) => { if (ev.key === "Enter") openEpisode(e); });
    return row;
  }
  function paintEpisodes() {
    const list = h("section", { class: "cst-list", "aria-label": t("Episodes") }, episodesHead());
    if (!episodesHere.length) {
      const none = query ? t("No episodes match.") : place.name === "podcast" ? t("No episodes yet.")
        : !side.shows.length ? t("You follow no podcasts yet.")
        : { new: t("No new episodes. You are up to date."), progress: t("No episode is half heard."), saved: t("No saved episodes yet."), all: t("No episodes yet.") }[epState];
      list.append(emptyLine(none));
    }
    let day = null, ul = null;
    episodesHere.forEach((e) => {
      const label = dayLabel(e.published);
      if (label !== day) { day = label; list.append(h("div", { class: "cst-day" }, label)); ul = h("ul", { class: "cst-rows" }); list.append(ul); }
      ul.append(episodeRow(e));
    });
    if (episodesNext) list.append(moreFoot(() => loadEpisodes(true)));
    const open = episodesHere.find((e) => e.uid === openUid) || (resume && resume.uid === openUid ? resume : null);
    view.className = "cst-main" + (open ? " is-reading" : "");
    keepingPlace(() => view.replaceChildren(list, open ? keptPane(open, () => episodePane(open)) : place.name === "podcast" && showHere ? showPane(showHere) : restPane()));
  }
  // The button that plays: Play, Go on where it stopped, Pause while it plays, Play again once heard.
  function playButton(e) {
    const b = h("button", { type: "button", class: "btn primary", "data-ep-play": e.uid, disabled: !e.has_audio, onclick: () => { if (playingNow(e)) audio.pause(); else play(e); } });
    paintPlayButton(b, e);
    return b;
  }
  // A show's Play is the show's play state (as a Curosound album's): Pause while any of its episodes plays, Go on with the one in the
  // player, else the first episode not heard.
  const showTarget = (s, first) => (player.episode && player.episode.show === s.uid ? player.episode : first);
  function showPlayButton(s, first) {
    const b = h("button", { type: "button", class: "btn primary", "data-show-play": s.uid, onclick: () => { const e = showTarget(s, first); if (!e) return; if (playingNow(e)) audio.pause(); else play(e); } });
    b._first = first;
    const e = showTarget(s, first);
    b.disabled = !e || !e.has_audio;
    if (e) paintPlayButton(b, e);
    return b;
  }
  function paintPlayButton(b, e) {
    const on = playingNow(e);
    const words = on ? t("Pause") : e.played ? t("Play again") : e.position ? t("Go on") : t("Play");
    if (b.classList.contains("cst-card-play")) { b.classList.toggle("is-on", on); b.replaceChildren(icon(on ? "pause" : "play")); b.title = words; b.setAttribute("aria-label", words); return; }
    b.replaceChildren(icon(on ? "pause" : "play"), " ", words);
  }
  function episodePane(e) {
    const link = safeUrl(e.link);
    const bar = h("div", { class: "cst-read-bar" },
      iconBtn("arrow-left", t("Back to the list"), closeArticle), h("span", { class: "cst-grow" }),
      iconBtn(e.starred ? "bookmark-check" : "bookmark", e.starred ? t("Saved") : t("Save"), () => setEpisode(e, { starred: !e.starred }), { "aria-pressed": String(!!e.starred) }),
      iconBtn(e.played ? "circle-check" : "circle", e.played ? t("Not heard yet") : t("Mark heard"), () => setEpisode(e, { played: !e.played }), { "aria-pressed": String(!!e.played) }),
      link ? h("a", { class: "icon-btn", href: link, target: "_blank", rel: "noopener noreferrer", title: t("Open the episode's page"), "aria-label": t("Open the episode's page") }, icon("external-link")) : null);
    const facts = [dayLabel(e.published), length(e.duration), e.played ? t("Heard") : e.position && e.duration ? episodeState(e) : ""].filter(Boolean).join(" · ");
    const body = podcastCard(coverOf(e.show, e.show_title, "is-huge"), e.title || t("Untitled episode"),
      h("a", { href: "#/podcast/" + encodeURIComponent(e.show) }, e.show_title), facts, [playButton(e)], e.summary || t("This episode comes with no notes."));
    return h("article", { class: "cst-read", "aria-live": "polite" }, bar, body);
  }
  // One card for a show and for an episode (István 2026-12-26): opening an episode changes the words, not the look. On a wide screen
  // the title, the byline, the facts and the Play stand beside the picture; the words run below.
  function podcastCard(picture, title, by, facts, actions, words) {
    return h("div", { class: "cst-article cst-pod" },
      h("div", { class: "cst-pod-top" }, picture,
        h("div", { class: "cst-pod-text" }, h("h2", {}, title), by ? h("div", { class: "cst-article-by" }, by) : null,
          facts ? h("div", { class: "cst-line-sub" }, facts) : null, actions.length ? h("div", { class: "cst-ep-actions" }, ...actions) : null)),
      words ? h("div", { class: "cst-article-body cst-pod-words" }, words) : null);
  }
  // A show with no episode open: its picture, its words and a Play for the first episode not heard.
  function showPane(s) {
    const first = episodesHere.find((e) => !e.played && e.has_audio) || episodesHere[0];
    const facts = [t("%(num)s episodes", { num: s.episodes }), s.heard ? t("%(num)s heard", { num: s.heard }) : "",
      s.failures >= 3 ? t("Could not be read %(num)s times in a row", { num: s.failures }) : ""].filter(Boolean).join(" · ");
    return h("div", { class: "cst-read" }, h("div", { class: "cst-read-bar" }),
      podcastCard(cover(s.has_image ? s.uid : "", s.title, "is-huge"), s.title, s.author, facts, first || player.episode ? [showPlayButton(s, first)] : [], s.about));
  }
  // New episodes with none open: the episode to go on with, when one waits, or a word on what to do.
  function restPane() {
    if (resume && !resume.played && !query && !(player.episode && player.episode.uid === resume.uid)) {
      const e = resume;
      return h("div", { class: "cst-read" }, h("div", { class: "cst-read-bar" }),
        podcastCard(coverOf(e.show, e.show_title, "is-huge"), e.title, e.show_title, [t("Go on"), episodeState(e)].filter(Boolean).join(" · "),
          [playButton(e), h("button", { type: "button", class: "btn ghost", onclick: () => openEpisode(e) }, t("Notes"))], ""));
    }
    return h("div", { class: "cst-read" }, emptyPane("mic", t("Pick an episode to hear it here.")));
  }
  async function openEpisode(e) {
    const phoneOpen = PHONE.matches && !openUid;
    openUid = e.uid;
    if (phoneOpen) { listPlace = cd.keep.mark(); history.pushState({ ...(history.state || {}), cstRead: e.uid }, ""); }
    repaintEpisodes();
    const pane = view.querySelector(".cst-read");
    if (PHONE.matches) window.scrollTo(0, 0); else if (pane) pane.scrollTop = 0;
    if (e.new) setEpisode(e, { new: false });
  }

  const showItems = (s) => [
    { label: t("Look for new episodes"), icon: "refresh-cw", onSelect: async () => { try { const r = await call("POST", "/curocast/data/feeds/" + encodeURIComponent(s.uid) + "/refresh"); cd.toast(t("%(num)s new", { num: r.new })); await loadSide(); render(); } catch (e) { fail(e); } } },
    { label: t("No episode stays new"), icon: "check-check", onSelect: () => seen(s.uid) },
    { label: t("Collections"), icon: "layers", onSelect: () => sourceCollectionsWindow(s) },
    pinItem(s),
    s.track_uid ? { label: t("Open in Tracker"), icon: "list-checks", onSelect: () => { location.href = "/curotrack#/item/" + encodeURIComponent(s.track_uid); } } : null,
    { label: t("Stop following"), icon: "trash", danger: true, onSelect: () => unfollowShow(s) }].filter(Boolean);
  async function unfollowShow(s) {
    if (!(await cd.confirm(t("Stop following %(name)s? Its saved episodes stay, and Tracker keeps it as dropped.", { name: s.title }), { confirmLabel: t("Stop following"), danger: true }))) return;
    try { await call("DELETE", "/curocast/data/feeds/" + encodeURIComponent(s.uid)); cd.toast(t("No longer followed"), { level: "quiet" }); await loadSide(); location.hash = "#/podcasts"; } catch (e) { fail(e); }
  }

  function episodeItems(e) {
    const link = safeUrl(e.link);
    return [
      { label: playingNow(e) ? t("Pause") : t("Play"), icon: playingNow(e) ? "pause" : "play", onSelect: () => { if (playingNow(e)) audio.pause(); else play(e); } },
      { label: e.played ? t("Not heard yet") : t("Mark heard"), icon: e.played ? "circle" : "circle-check", onSelect: () => setEpisode(e, { played: !e.played }) },
      { label: e.starred ? t("No longer saved") : t("Save"), icon: e.starred ? "bookmark-x" : "bookmark", onSelect: () => setEpisode(e, { starred: !e.starred }) },
      e.new ? { label: t("Not new"), icon: "check", onSelect: () => setEpisode(e, { new: false }) } : { label: t("New again"), icon: "circle-dot", onSelect: () => setEpisode(e, { new: true }) },
      link ? { label: t("Open the episode's page"), icon: "external-link", onSelect: () => window.open(link, "_blank", "noopener,noreferrer") } : null].filter(Boolean);
  }
  function countNew(e, was) {
    if (was === e.new) return;
    const by = e.new ? 1 : -1, s = side.shows.find((x) => x.uid === e.show);
    side.podcasts = Math.max(0, side.podcasts + by);
    if (s) s.new = Math.max(0, s.new + by);
    countCollections(e.show, by);
    paintSide();
  }
  async function setEpisode(e, fields) {
    try {
      const wasNew = e.new;
      Object.assign(e, await call("POST", "/curocast/data/episodes/" + encodeURIComponent(e.uid), fields));
      countNew(e, wasNew);
      if (player.episode && player.episode.uid === e.uid) Object.assign(player.episode, e);
      repaintEpisodes();
    } catch (err) { fail(err); }
  }
  function repaintEpisodes() { if (isEpisodes()) paintEpisodes(); else if (place.name === "col") paintList(); }
  // The episodes the page lists now: a podcast place's, or those in a collection's stream.
  const listedEpisodes = () => (isEpisodes() || place.name === "home" ? episodesHere : place.name === "col" ? items.filter((x) => x.kind === "episode") : []);

  // The player at the foot: one <audio>, the episode's picture and names, back 15 s, play, ahead 30 s, where it is, the speed.
  const audio = new Audio();
  audio.preload = "metadata";
  const player = { episode: null, saved: 0, el: null, queue: [], queueOf: "" };
  try { audio.playbackRate = Number(localStorage.getItem(SPEED)) || 1; } catch (e) { /* storage blocked */ }
  function buildPlayer() {
    const el = h("div", { class: "cst-player", role: "region", "aria-label": t("Player"), hidden: true });
    document.body.append(el);
    player.el = el;
  }
  function paintPlayer() {
    const e = player.episode, el = player.el;
    if (!e) { el.hidden = true; document.body.classList.remove("cst-has-player"); return; }
    el.hidden = false;
    document.body.classList.add("cst-has-player");
    const total = audio.duration && isFinite(audio.duration) ? audio.duration : e.duration;
    const seek = h("input", { type: "range", class: "cst-seek", min: "0", max: String(Math.max(1, Math.round(total || 0))), step: "1", value: String(Math.round(audio.currentTime || e.position || 0)), "aria-label": t("Where in the episode") });
    seek.addEventListener("input", () => { audio.currentTime = Number(seek.value); now.textContent = clock(seek.value); fill(); });
    seek.addEventListener("change", () => report());
    const now = h("span", { class: "cst-time" }, clock(audio.currentTime || e.position));
    const rate = h("button", { type: "button", class: "cst-rate", title: t("Speed"), "aria-label": t("Speed") }, audio.playbackRate + "×");
    rate.addEventListener("click", () => {
      const at = SPEEDS.indexOf(audio.playbackRate);
      audio.playbackRate = SPEEDS[(at + 1) % SPEEDS.length];
      try { localStorage.setItem(SPEED, String(audio.playbackRate)); } catch (err) { /* storage blocked */ }
      rate.textContent = audio.playbackRate + "×";
    });
    const toggle = iconBtn(audio.paused ? "play" : "pause", audio.paused ? t("Play") : t("Pause"), () => { if (audio.paused) play(e); else audio.pause(); }, { class: "icon-btn cst-player-main" });
    const close = iconBtn("x", t("Close the player"), () => { audio.pause(); report(); player.episode = null; audio.removeAttribute("src"); try { localStorage.removeItem(LAST); } catch (err) { /* storage blocked */ } paintPlayer(); markPlaying(); });
    const names = h("a", { class: "cst-player-names", href: "#/podcast/" + encodeURIComponent(e.show) },
      h("span", { class: "cst-player-title" }, e.title), h("span", { class: "cst-line-sub" }, e.show_title));
    el.replaceChildren(cover(e.show, e.show_title, "is-player"), names,
      h("div", { class: "cst-player-keys" }, iconBtn("rotate-ccw", t("Back 15 seconds"), () => skip(-15)), toggle, iconBtn("rotate-cw", t("Ahead 30 seconds"), () => skip(30))),
      h("div", { class: "cst-player-line" }, now, seek, h("span", { class: "cst-time" }, clock(total))), rate, close);
    player.seek = seek; player.now = now;
    fill();
  }
  function fill() {
    const s = player.seek;
    if (s) s.style.setProperty("--fill", (100 * Number(s.value) / (Number(s.max) || 1)).toFixed(2) + "%");
  }
  function skip(by) {
    const end = audio.duration && isFinite(audio.duration) ? audio.duration : Infinity;
    audio.currentTime = Math.max(0, Math.min(end, (audio.currentTime || 0) + by));
    report();
  }
  async function play(e, start, queued) {
    if (!e.has_audio) return;
    if (!queued && start !== false && !(player.episode && player.episode.uid === e.uid)) { player.queue = []; player.queueOf = ""; }  // played by hand: the turn ends
    if (!player.episode || player.episode.uid !== e.uid) {
      if (player.episode) report();
      player.episode = { ...e };
      try { localStorage.setItem(LAST, e.uid); } catch (err) { /* storage blocked */ }
      audio.src = "/curocast/data/episodes/" + encodeURIComponent(e.uid) + "/audio";
      const at = e.played ? 0 : e.position || 0;
      audio.addEventListener("loadedmetadata", () => { if (at && at < (audio.duration || Infinity)) audio.currentTime = at; }, { once: true });
      mediaSession(e);
    }
    paintPlayer();
    if (start === false) return;
    if (player.episode.new) { const listed = listedEpisodes().find((x) => x.uid === e.uid) || e; setEpisode(listed, { new: false }); player.episode.new = false; }
    markPlaying();
    try { await audio.play(); } catch (err) { if (err && err.name !== "AbortError") cd.toast(t("This episode could not be played"), { variant: "error" }); }
    paintPlayer(); markPlaying();  // whatever the browser's events did, the buttons show what the audio does now
  }
  // Where it is goes to the server every 15 seconds while playing, on pause, after a jump and when the page closes.
  function report(ended) {
    const e = player.episode;
    if (!e) return;
    const position = Math.floor(audio.currentTime || 0);
    const duration = audio.duration && isFinite(audio.duration) ? Math.round(audio.duration) : 0;
    if (!ended && !position) return;
    player.saved = Date.now();
    fetch("/curocast/data/episodes/" + encodeURIComponent(e.uid) + "/place", { method: "POST", credentials: "same-origin", keepalive: true,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ position, duration, ended: !!ended }) })
      .then((r) => (r.ok ? r.json() : null)).then((got) => {
        if (!got) return;
        const wasNew = e.new, wasPlayed = e.played;
        Object.assign(e, got);
        [listedEpisodes(), resume ? [resume] : []].forEach((list) => list.forEach((x) => { if (x.uid === got.uid) Object.assign(x, got); }));
        countNew(e, wasNew);
        if (ended || got.played !== wasPlayed) repaintEpisodes();
      }).catch(() => { /* the next report carries it */ });
  }
  audio.addEventListener("timeupdate", () => {
    if (player.seek && document.activeElement !== player.seek) { player.seek.value = String(Math.round(audio.currentTime)); player.now.textContent = clock(audio.currentTime); fill(); }
    if (!audio.paused && Date.now() - player.saved > 15000) report();
  });
  audio.addEventListener("durationchange", () => { if (player.episode) paintPlayer(); });
  audio.addEventListener("play", () => { paintPlayer(); markPlaying(); });
  audio.addEventListener("playing", () => { paintPlayer(); markPlaying(); });
  audio.addEventListener("pause", () => { report(); paintPlayer(); markPlaying(); });
  // Play and pause change only the rows' mark and the Play buttons, so the list keeps where it was scrolled.
  function markPlaying() {
    view.querySelectorAll("[data-episode]").forEach((row) => row.classList.toggle("is-playing", !!player.episode && player.episode.uid === row.dataset.episode && !audio.paused));
    view.querySelectorAll("[data-ep-play]").forEach((b) => {
      const e = listedEpisodes().find((x) => x.uid === b.dataset.epPlay) || (resume && resume.uid === b.dataset.epPlay ? resume : null) || (player.episode && player.episode.uid === b.dataset.epPlay ? player.episode : null);
      if (e) paintPlayButton(b, e);
    });
    view.querySelectorAll("[data-queue-play]").forEach(paintQueueButton);
    view.querySelectorAll("[data-show-play]").forEach((b) => { const s = showOf(b.dataset.showPlay); const e = s && showTarget(s, b._first); if (e) { b.disabled = !e.has_audio; paintPlayButton(b, e); } });
  }
  audio.addEventListener("ended", () => {
    report(true); paintPlayer();
    const following = player.queue.shift();  // Play the new episodes: the next one starts when one ends
    if (following) play(following, true, true); else { player.queueOf = ""; markPlaying(); }
  });
  audio.addEventListener("error", () => { if (player.episode && audio.src) cd.toast(t("This episode could not be played"), { variant: "error" }); });
  window.addEventListener("pagehide", () => { if (!audio.paused) report(); });
  function mediaSession(e) {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: e.title, artist: e.show_title, album: t("Feeds"),
      artwork: [{ src: "/curocast/data/podcasts/" + encodeURIComponent(e.show) + "/cover", sizes: "600x600", type: "image/webp" }] });
    const on = (name, run) => { try { navigator.mediaSession.setActionHandler(name, run); } catch (err) { /* not offered here */ } };
    on("play", () => audio.play()); on("pause", () => audio.pause());
    on("seekbackward", () => skip(-15)); on("seekforward", () => skip(30));
  }
  // The episode heard last on this browser comes back paused where it stopped, unless it was heard to the end since.
  async function restorePlayer() {
    let uid = "";
    try { uid = localStorage.getItem(LAST) || ""; } catch (e) { /* storage blocked */ }
    if (!uid) return;
    try { const e = await call("GET", "/curocast/data/episodes/" + encodeURIComponent(uid)); if (!e.played) play(e, false); } catch (e) { /* gone */ }
  }
  buildPlayer();

  // ---- what to show: the header search's Filters (István 2026-12-27: the search is the filter station, no filter buttons
  // in the page) ----
  const filtersButton = document.querySelector("[data-cst-filters]");
  const filtersPanel = filtersButton && filtersButton.closest(".header-bar").querySelector("[data-header-filters-panel]");
  const fopt = (label, on, pick) => h("button", { type: "button", class: "header-filter-opt", "aria-pressed": on ? "true" : "false",
    onclick: (e) => { e.stopPropagation(); pick(); paintFilters(); drawFilters(); } }, label);
  const fgroup = (label, ...options) => h("div", { class: "header-filters-group" }, h("div", { class: "header-filters-label" }, label), h("div", { class: "header-filters-options" }, ...options));
  const EPWORDS = () => ({ new: t("New episodes"), progress: t("In progress"), saved: t("Saved episodes"), all: t("All episodes") });
  const pickEpisodes = (k) => { epState = k; try { localStorage.setItem(EPSTATE, k); } catch (e) { /* storage blocked */ } openUid = ""; loadEpisodes(); };
  // The one choice of the place: unread or all articles, or which episodes; Saved and a show have none.
  // Following holds every kind followed; the header's Filters keeps one (feeds, podcasts, and any kind to come).
  let followKind = "all";
  function filterNow() {
    if (place.name === "feeds") return { label: t("Show"), value: followKind, options: [["all", t("Everything")], ["feeds", t("Feeds")], ["podcasts", t("Podcasts")]], pick: (v) => { followKind = v; feedsPage(); }, plain: "all" };
    if (isList() && place.name !== "saved") return { label: t("Show"), value: stateNow(), options: [["unread", t("Unread articles")], ["all", t("All articles")]], pick: (v) => show(v === "all"), plain: "unread" };
    if (place.name === "podcasts") return { label: t("Show"), value: epState, options: EPSTATES.map((k) => [k, EPWORDS()[k]]), pick: pickEpisodes, plain: "new" };
    return null;
  }
  function drawFilters() {
    if (!filtersPanel) return;
    const now = filterNow();
    const groups = now ? [fgroup(now.label, ...now.options.map(([v, l]) => fopt(l, now.value === v, () => now.pick(v))))]
      : [h("p", { class: "header-filters-none" }, t("This page has no filters of its own."))];
    const foot = h("div", { class: "header-filters-foot" }, h("span", { class: "spacer" }),
      h("button", { type: "button", class: "btn btn-sm primary btn-keep-label", "data-filters-done": "", onclick: (e) => { e.stopPropagation(); closeFilters(); } }, t("Done")));
    filtersPanel.replaceChildren(...groups, foot);
  }
  // A choice other than the plain one is a pill in the field; its × goes back to the plain one.
  function paintFilters() {
    if (!filtersButton) return;
    const form = filtersButton.closest("[data-header-form]");
    form.querySelectorAll(".cst-field-chip").forEach((el) => el.remove());
    const now = filterNow(), on = now && now.value !== now.plain;
    if (on) {
      const at = field.closest(".search-field, .cc-search-field") || field;
      at.before(h("button", { type: "button", class: "header-filter-chip cst-field-chip", title: t("Remove this filter"),
        onclick: (e) => { e.stopPropagation(); now.pick(now.plain); paintFilters(); } }, (now.options.find(([v]) => v === now.value) || [0, now.value])[1], icon("x")));
    }
    filtersButton.classList.toggle("is-on", !!on);
  }
  let filtersRelease = null;
  function closeFilters() {
    if (!filtersPanel || filtersPanel.hidden) return;
    if (filtersRelease) { filtersRelease(); filtersRelease = null; }
    filtersPanel.hidden = true;
    filtersButton.setAttribute("aria-expanded", "false");
  }
  function openFilters() {
    drawFilters();
    filtersPanel.style.width = Math.min(420, window.innerWidth - 16) + "px";
    filtersPanel.hidden = false;
    cd.place(filtersPanel, { anchor: filtersButton.closest("[data-header-form]") || filtersButton, gap: 6 });  // rule F15
    filtersRelease = cd.floating.open(closeFilters, { panel: filtersPanel, anchor: filtersButton });
    filtersButton.setAttribute("aria-expanded", "true");
  }
  if (filtersButton) {
    filtersButton.setAttribute("aria-haspopup", "dialog");
    filtersButton.setAttribute("aria-expanded", "false");
    filtersButton.addEventListener("click", (e) => { e.stopPropagation(); if (filtersPanel.hidden) openFilters(); else closeFilters(); });
    document.addEventListener("click", (e) => { if (!filtersPanel.hidden && !filtersPanel.contains(e.target) && !filtersButton.closest("[data-header-form]").contains(e.target)) closeFilters(); });
    window.addEventListener("resize", closeFilters);
  }

  // ---- drawing the place ----
  // Drawing the same address again (after Done, a save, a refresh) keeps the list's length and place; arriving at an address
  // puts back where it was left when Back, Forward or a reload brought it, else starts at the top (cd.keep, keep.js).
  let drawnAt = null;
  cd.keep.list("articles", { count: () => (isList() ? items.length : 0), more: () => (isList() && next ? loadItems(true).then(() => true) : false) });
  cd.keep.list("episodes", { count: () => (isEpisodes() ? episodesHere.length : 0), more: () => (isEpisodes() && episodesNext ? loadEpisodes(true).then(() => true) : false) });
  function render() {
    const again = drawnAt === location.hash;
    drawnAt = location.hash;
    if (again) return cd.keep.hold(draw);
    return Promise.resolve(draw()).then(() => cd.keep.restore());
  }
  function draw() {
    markNav();
    closeFilters();
    paintFilters();
    document.body.classList.toggle("cst-on-list", isList() || isEpisodes());
    if (sideState !== "ok" && place.name !== "settings") {
      view.className = "cst-main is-wide";
      if (sideState === "failed") unreadable(retrySide); else view.replaceChildren(cd.loading());
      return;
    }
    if (isList()) { if (items.length) paintList(); else view.replaceChildren(cd.loading()); return loadItems(); }
    if (place.name === "home") return homePage();
    if (place.name === "feeds") return feedsPage();
    if (place.name === "collections") return collectionsPage();
    if (place.name === "links") return linksPage();
    if (place.name === "settings") return settingsPage();
    if (isEpisodes()) { if (episodesHere.length) paintEpisodes(); else view.replaceChildren(cd.loading()); return loadEpisodes(); }
    if (place.name === "track") return fromCurotrack();
    if (place.name === "read") return readerPage();
  }
  async function fromCurotrack() {
    let found = null;
    found = side.shows.find((s) => s.track_uid === place.uid);
    if (!found) cd.toast(t("You no longer follow this podcast. Follow it again with the + above."));
    history.replaceState(null, "", found ? "#/podcast/" + encodeURIComponent(found.uid) : "#/podcasts");
    place = readPlace();
    render();
  }

  // The header's search looks in what the page shows: articles, links, feeds or episodes.
  if (field) {
    let timer = 0;
    field.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => { query = field.value.trim(); if (place.name === "settings" || place.name === "home") location.hash = "#/all"; else { cd.searchKeep.write(query); render(); } }, 250); });
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(timer); query = field.value.trim(); cd.searchKeep.write(query); render(); } });
  }
  // Among the podcasts the header's + follows a podcast (István 2026-12-26: on a phone it is the only way, no buttons under the header).
  const amongPodcasts = () => ["podcasts", "podcast", "track"].includes(place.name);
  // The header's + is Curocast's one place to add (István 2026-12-26: no add buttons in the page's body): what fits the place comes first.
  function addFromPlus() {
    const first = amongPodcasts() ? "podcast" : place.name === "links" ? "link" : ["collections", "col"].includes(place.name) ? "collection" : "feed";
    plusKinds(first, {}).kinds.find((k) => k.key === first).open({});
  }
  document.querySelectorAll("[data-cst-add]").forEach((b) => b.addEventListener("click", addFromPlus));
  document.querySelectorAll("[data-cst-follow]").forEach((b) => b.addEventListener("click", () => addWindow(true)));
  document.querySelectorAll("[data-cst-follow-podcast]").forEach((b) => b.addEventListener("click", () => addWindow(true, true)));

  // ---- the sidebar: folded to the icon rail by the header's sidebar button (kept on this browser), a drawer on a phone ----
  const FOLDED = "curocast-side-folded";
  try { if (localStorage.getItem(FOLDED)) document.body.classList.add("app-rail"); } catch (e) { /* storage blocked */ }
  function drawer(on) {
    document.body.classList.toggle("cst-drawer-open", on);
    scrim.hidden = !on;
    if (drawerButton) drawerButton.setAttribute("aria-expanded", String(on));
  }
  if (drawerButton) drawerButton.addEventListener("click", () => {
    if (window.matchMedia("(min-width:721px)").matches) {
      const flip = () => { const fold = document.body.classList.toggle("app-rail"); try { localStorage.setItem(FOLDED, fold ? "1" : ""); } catch (e) { /* storage blocked */ } };
      if (window.ccMotion) window.ccMotion.glide([view], flip); else flip();
      return;
    }
    drawer(!document.body.classList.contains("cst-drawer-open"));
  });
  scrim.addEventListener("click", () => drawer(false));

  // j and k walk the list, s saves, Escape goes back to the list (none of them while typing or a window is open).
  document.addEventListener("keydown", (e) => {
    if (cd.window.isOpen() || cd.menu.isOpen() || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, textarea, [contenteditable]")) return;
    if (e.key === "Escape") { if (document.body.classList.contains("cst-drawer-open")) drawer(false); else closeArticle(); return; }
    if (e.key === " " && player.episode && !e.target.closest("button, a, [role=button]")) { e.preventDefault(); if (audio.paused) play(player.episode); else audio.pause(); return; }
    if (isEpisodes() && episodesHere.length && (e.key === "j" || e.key === "k")) {
      const at = episodesHere.findIndex((x) => x.uid === openUid);
      const go = episodesHere[Math.min(episodesHere.length - 1, Math.max(0, at + (e.key === "j" ? 1 : -1)))];
      if (go && go.uid !== openUid) openEpisode(go);
      return;
    }
    if (!isList() || !items.length) return;
    const at = items.findIndex((a) => a.uid === openUid);
    if (e.key === "j" || e.key === "k") { const go = items[Math.min(items.length - 1, Math.max(0, at + (e.key === "j" ? 1 : -1)))]; if (go && go.uid !== openUid) openArticle(go); }
    else if (e.key === "s" && at >= 0) toggleSave(items[at]);
  });

  window.addEventListener("hashchange", () => {
    const was = place;
    place = readPlace();
    drawer(false);
    if (was.name !== place.name || was.keyword !== place.keyword || was.uid !== place.uid) { openUid = ""; items = []; next = ""; episodesHere = []; episodesNext = ""; showHere = null; }
    // Back and Forward bring each place's own words back; a click keeps what is typed and writes it into the new address.
    if (cd.keep.traverse()) { query = cd.searchKeep.read(); if (field) field.value = query; } else cd.searchKeep.write(query);
    render();
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadSide().then(() => { if (isList() && !openUid) render(); }); });

  // Right click and long press: the feed's ⋯ menu on a feed, an article's few actions on an article (rules/components.md).
  cd.contextMenu(view, (el) => {
    const epRow = el.closest("[data-episode]");
    if (epRow) { const e = episodesHere.concat(resume ? [resume] : []).find((x) => x.uid === epRow.dataset.episode); return e ? episodeItems(e) : null; }
    const colRow = el.closest("[data-collection]");
    if (colRow) { const c = collectionOf(colRow.dataset.collection); return c ? collectionItems(c) : null; }
    const feedRow = el.closest("[data-feed]");
    if (feedRow) { const f = feedOf(feedRow.dataset.feed); return f ? feedItems(f) : null; }
    const row = el.closest("[data-uid]");
    const a = row && items.find((x) => x.uid === row.dataset.uid);
    if (!a) return null;
    const link = safeUrl(a.link);
    return [a.shape === "videos" ? { label: t("Watch on the site"), icon: "external-link", onSelect: () => watch(a) }
      : a.shape === "pictures" && a.pictures ? { label: t("Look at the picture"), icon: "image", onSelect: () => viewer(picturesOf(a), 0) }
      : { label: t("Read"), icon: "book-open", onSelect: () => openArticle(a) },
      { label: a.starred ? t("No longer saved") : t("Save"), icon: a.starred ? "bookmark-x" : "bookmark", onSelect: () => toggleSave(a) },
      a.read ? null : { label: t("Mark as read"), icon: "check", onSelect: async () => { try { await setItem(a, { read: true }); paintList(); } catch (e) { fail(e); } } },
      quiet(a) ? { label: t("Mark unread"), icon: "circle-dot", onSelect: async () => { try { await setItem(a, { read: false }); paintList(); } catch (e) { fail(e); } } } : null,
      link && a.shape !== "videos" ? { label: t("Open the page"), icon: "external-link", onSelect: () => window.open(link, "_blank", "noopener,noreferrer") } : null].filter(Boolean);
  });

  if (sideCollections) cd.contextMenu(sideCollections, (el) => { const a = el.closest("[data-collection]"); const c = a && collectionOf(a.dataset.collection); return c ? collectionItems(c) : null; });
  if (sideShows) cd.contextMenu(sideShows, (el) => { const a = el.closest("[data-show]"); const s = a && showOf(a.dataset.show); return s ? showItems(s) : null; });

  place = readPlace();
  query = cd.searchKeep.read();  // a reload or Back from another page keeps the search
  if (field) field.value = query;
  if (location.hash && !location.hash.startsWith("#/")) history.replaceState(null, "", "#/" + (place.name === "home" ? "" : place.name));
  view.replaceChildren(cd.loading());
  loadSide().then(render);
  restorePlayer();
})();
