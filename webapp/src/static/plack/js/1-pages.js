/* Curotrack in the browser: Home (what to go on with, then shelves), Search (your library and the lookup sources in one
   place, AniList-like), Tracking (the list by status) and Library (every cover); an entry and a source's result open as pages
   of their own (István 2026-12-23). Since Curo 7 (MG-9) it is the web's one page for books, comics, films and series too: Library and
   Movies are Tracker's options, and an entry reads in the reader or plays here, full screen, while its option is on.
   Tracking is never finer than what the server holds: a book shows how far it was read, a film or series the episodes played
   from the server, everything else its status. Status and rating are the only things changed here.
   Data comes from /api/v1/media through the generated client (static/api), covers and videos from there too, opened by the media cookie. */
(function () {
  "use strict";
  const view = document.getElementById("view");
  const scrim = document.querySelector("[data-scrim]"), drawerButton = document.querySelector("[data-drawer]");
  const sideCollections = document.querySelector("[data-side-collections]");
  const field = document.querySelector("[data-search]"), filtersButton = document.querySelector("[data-plk-filters]");
  const form = filtersButton && filtersButton.closest(".header-bar").querySelector("[data-header-form]");
  const filtersPanel = filtersButton && filtersButton.closest(".header-bar").querySelector("[data-header-filters-panel]");
  const t = (s, v) => (window.t ? window.t(s, v) : s.replace(/%\((\w+)\)s/g, (_, k) => (v || {})[k]));
  const tn = (one, many, n) => (window.tn ? window.tn(one, many, n) : (n === 1 ? one : many).replace("%(num)s", n));
  const STATUSES = ["current", "planned", "finished", "paused", "dropped"];
  const NEUTRAL = { current: "In progress", planned: "Planned", finished: "Finished", paused: "On hold", dropped: "Dropped" };
  // What Tracker holds (`kinds`) and what Search asks the sources for (`find`). Library and Movies (Curoread, Curofinn) were pages of
  // their own until Curo 7 (MG-9, István 2026-12-31 "Tracker takes them in"); they are Tracker's options now, named in the body's
  // data-parts (read, finn) while they are on: their entries then read or play from here.
  const PART = { kinds: ["book", "article", "comic", "manga", "anime", "film", "tv", "game", "podcast"], find: ["book", "article-journal", "manga", "comic", "anime", "tv", "film", "game"], headings: { current: t("In progress"), planned: t("Planned") }, plan: t("Plan it"), going: t("In progress"), none: t("Nothing tracked yet"), drop: t("Books, comics, films and episodes") };
  const SEARCH_HREF = "#/browse";
  const PLAYERS = new Set((document.body.dataset.parts || "").split(",").filter(Boolean));
  // A podcast is listed here and heard in Curocast, which keeps its episodes (podcasts.py).
  const PART_OF = { book: "read", article: "read", comic: "read", manga: "read", anime: "finn", film: "finn", tv: "finn", game: "track", podcast: "track" };
  const HEADINGS = { current: "Watching and reading", planned: "To watch or read", finished: "Finished", paused: "On hold", dropped: "Dropped", ...PART.headings };
  // The kinds the tabs offer, in this order, when the library holds any; Search asks the sources for these six.
  const KINDS = [["book", "Books"], ["article", "Articles"], ["manga", "Manga"], ["comic", "Comics"], ["tv", "Series"], ["anime", "Anime"], ["film", "Films"], ["game", "Games"], ["podcast", "Podcasts"]];
  // Curotrack's built-in collections, one per kind (István 2026-12-26, "like AniList"): made from the kind, not stored; the
  // server keeps which are hidden, shown while empty, their order and each one's view (lib.lists).
  const LIST_ICON = { book: "book", manga: "book-open", comic: "book-image", article: "file-text", "article-journal": "file-text", anime: "clapperboard", tv: "tv", film: "film", game: "gamepad-2", podcast: "mic" };
  const FIND_KINDS = [["book", "Books"], ["article-journal", "Articles"], ["manga", "Manga"], ["comic", "Comics"], ["anime", "Anime"], ["tv", "Series"], ["film", "Films"], ["game", "Games"]].filter(([k]) => PART.find.includes(k));
  const ORDERS = [["recent", "Last opened"], ["added", "Newest added"], ["title", "Title"], ["author", "Author"], ["year", "Year"], ["rating", "Rating"], ["started", "Started"], ["finished", "Finished"]];
  // Tracking and Library show as a list, a table or a grid, picked in the header's View, sort and filter panel (István 2026-12-17).
  const LAYOUTS = [["list", "List", "list"], ["table", "Table", "table"], ["grid", "Grid", "layout-grid"]];
  const COLUMNS = [["author", "Author"], ["kind", "Kind"], ["year", "Year"], ["progress", "Progress"], ["rating", "Rating"], ["started", "Started"], ["finished", "Finished"], ["status", "Status"]];
  const SCREEN = new Set(["film", "tv", "anime"]);
  const FKEY = "cc-plack-filters-track";

  let lib = { items: [], words: {}, scale: { top: 5, step: 1 } }, byUid = new Map(), loaded = false;
  let open = null; // {uid} of the entry whose page shows
  let cameFrom = "";  // Curotrack: the collection an entry was opened from, which stays lit on its page
  let asked = "";  // an entry asked for by the address (?open=<uid>), opened once the library is read
  let query = "", searchTimer = 0, turn = 0, carry = false;
  // The pages whose list the search field narrows; their words live in the address (cd.searchKeep), so Back brings them back.
  const SEARCHED = ["search", "list", "series", "collection", "authors", "care"];
  const browseKept = new Map();
  let f = {};
  try { f = JSON.parse(sessionStorage.getItem(FKEY) || "{}") || {}; } catch (e) { f = {}; }
  delete f.view;  // the header's old Books, Comics and Shows views, kept from before 2026-12-23

  // ---- small helpers ----
  const h = cd.h, icon = cd.icon;
  const empty = (text) => cd("empty", { title: text, size: "compact" });
  const fold = (s) => (s || "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
  const failed = () => cd.toast(t("That did not work. Please try again."), { variant: "error" });
  const api = window.CurodavApi.open("plack", { media: true });
  // One call of the API, named as in static/api/curo-api.js; signed out meanwhile, the page reloads to sign in.
  const call = (operation, params, body) => api.call(operation, params, body).catch((e) => { if (e.signedOut) window.location.reload(); throw e; });
  const route = () => {
    const [path, search = ""] = location.hash.replace(/^#\/?/, "").split("?");
    const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    // Browse (István 2026-12-26) is the sources' search, at #/browse.
    return { name: (parts[0] === "browse" ? "search" : parts[0]) || "home", arg: parts.slice(1).join("/"), params: Object.fromEntries(new URLSearchParams(search)) };
  };
  const clockTime = (s) => { s = Math.max(0, Math.floor(s || 0)); const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60); return (hh ? hh + ":" + String(mm).padStart(2, "0") : mm) + ":" + String(s % 60).padStart(2, "0"); };
  const minutes = (s) => { const m = Math.round((s || 0) / 60); return m >= 60 ? t("%(h)s h %(m)s min", { h: Math.floor(m / 60), m: m % 60 }) : t("%(m)s min", { m }); };
  const day = (iso) => window.cd.dates.fmtShort(iso, true) || iso; // the hub's dates
  // A started or finished date is as sure as the user is, written as the app writes dates: 2024, 2024-05 or 2024-05-12 (István 2026-12-30).
  // typedDate: what a typed one means ("2024", "2024-5", "2024-05-12"); null when it is not a date.
  const typedDate = (text) => {
    const s = String(text || "").trim();
    if (!s) return "";
    const m = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(s);
    if (!m) return null;
    if (!m[2]) return m[1];
    if (+m[2] < 1 || +m[2] > 12) return null;
    const month = `${m[1]}-${m[2].padStart(2, "0")}`;
    if (!m[3]) return month;
    const full = `${month}-${m[3].padStart(2, "0")}`;
    return window.cd.dates.fmtShort(full, true) ? full : null; // a day the calendar has
  };
  const word = (item, status) => ((lib.words[item.verb] || lib.words.read || {})[status]) || t(NEUTRAL[status] || "No status");
  const kindName = (key) => t((KINDS.find(([k]) => k === key) || KINDS.find(([k]) => k === typeOf(key)) || [key, key])[1]);  // article-journal: Articles
  const number = (v) => (Math.round(v * 10) / 10).toString();
  const stars = (v) => {
    if (v == null || v === "") return "";
    const { top } = lib.scale;
    if (top === 3) return t(FACES[Math.max(1, Math.min(3, Math.round(v)))][1]);  // 3 faces (2026-12-31): their words where only text fits
    return top === 5 ? "★".repeat(Math.floor(v)) + (v % 1 ? "½" : "") : number(v) + " / " + top;
  };
  const rated = (item) => (item.score == null ? null : (item.score * lib.scale.top) / 100);

  // ---- loading ----
  // The library is kept in the browser (Cache API, as Sound keeps its own) and drawn from that copy at once on the next
  // open; the server's answer follows quietly and is drawn again only when it differs (István 2026-12-27: pages open with
  // their content, never a "Loading" line).
  const LIB_BOX = "cc-plack-library", LIB_URL = "/plack/library";
  let libText = "";
  async function keptLibrary() {
    try {
      const copy = await (await caches.open(LIB_BOX)).match(LIB_URL);
      return copy ? await copy.text() : "";
    } catch (e) { return ""; }
  }
  async function load() {
    if (!loaded && !libText) {
      const kept = await keptLibrary();
      if (kept && !loaded) {
        try { libText = kept; take(JSON.parse(kept)); } catch (e) { libText = ""; }
      }
    }
    let fresh;
    try {
      fresh = await call("mediaLibrary");
    } catch (e) {
      if (!loaded) view.replaceChildren(cd.unreadable(() => { view.replaceChildren(); load(); }, t("The library could not be read")));
      return;
    }
    const text = JSON.stringify(fresh);
    if (text === libText) return;  // what is drawn is what the server has
    libText = text;
    caches.open(LIB_BOX).then((box) => box.put(LIB_URL, new Response(text, { headers: { "Content-Type": "application/json" } }))).catch(() => {});
    take(fresh);
  }
  function take(found) {
    // A web page is read in Feeds (TR-3): rows kept from before stay in the database and MCP still reads them, this page leaves
    // them out. Journal articles are Tracker's own kind beside Books (Curo 7, István 2027-01-02).
    lib = { ...found, items: found.items.filter((i) => i.type !== "webpage") };
    // The status words (Reading, Watching...) come from the server in English; they are fixed words, so they read in the page's language (SM-7)
    lib.words = Object.fromEntries(Object.entries(lib.words || {}).map(([verb, w]) => [verb, Object.fromEntries(Object.entries(w).map(([k, v]) => [k, t(v)]))]));
    byUid = new Map(lib.items.map((i) => [i.uid, i]));
    const first = !loaded;
    loaded = true;
    paintKinds();
    paintCollections();
    if (asked) {  // ?open=<uid>: its page
      const uid = asked;
      asked = "";
      history.replaceState(null, "", location.pathname + "#/item/" + encodeURIComponent(uid));
    }
    render();  // the first drawing puts back where Back or a reload left the list (cd.keep)
  }

  // ---- covers and cards ----
  const snapSize = (n) => [96, 300, 600, 1200].find((s) => s >= n) || 1200;
  function cover(item, size) {
    const box = h("span", { class: "plk-cover plk-tint-" + ((item.title || "").length % 4) });
    if (item.cover) {
      // A sharp cover on every screen (István 2026-12-30): the smaller copy at the size asked and at twice it for dense screens;
      // size 0 (the item page) takes the cover as kept, at its best.
      // Sizes snap to the few the server keeps ready (images.SIZES, 2026-12-30), so every list and page shares one copy of
      // each cover in the browser's cache too; one that does not come is asked again (ui/kit/picture_retry.js).
      const at = (n) => `/api/v1/media/items/${encodeURIComponent(item.uid)}/cover?${n ? "size=" + n + "&" : ""}v=${encodeURIComponent(item.cover || item.updated_at || "")}`;
      const n = size === 0 ? 0 : snapSize(size || 360);
      const img = h("img", { src: at(n), srcset: n ? `${at(n)} 1x, ${at(snapSize(n * 2))} 2x` : null, alt: "", loading: "lazy", decoding: "async" });
      img.addEventListener("error", () => { img.remove(); box.append(h("span", { class: "plk-cover-title" }, item.title)); });
      box.append(img);
    } else box.append(h("span", { class: "plk-cover-title" }, item.title));
    return box;
  }
  function foundCover(found) {
    const box = h("span", { class: "plk-cover plk-tint-" + ((found.title || "").length % 4) });
    if (found.cover_url) {
      const img = h("img", { src: "/api/v1/media/browse/cover?u=" + encodeURIComponent(found.cover_url), alt: "", loading: "lazy", decoding: "async" });
      img.addEventListener("error", () => { img.remove(); box.append(h("span", { class: "plk-cover-title" }, found.title)); });
      box.append(img);
    } else box.append(h("span", { class: "plk-cover-title" }, found.title));
    return box;
  }
  // How far, as the server knows it: a book's reading, a series' episodes played from the server.
  function progress(item) {
    if (item.read_fraction > 0 && item.readable) return { value: item.read_fraction, text: t("%(n)s% read", { n: Math.round(item.read_fraction * 100) }) };
    const s = item.screen;
    if (s && s.count > 1) return { value: s.watched / s.count, text: t("%(a)s of %(b)s watched", { a: s.watched, b: s.count }) };
    if (s && s.count === 1 && s.next && s.next.position > 0) return { value: s.next.duration ? s.next.position / s.next.duration : 0, text: t("Stopped at %(m)s", { m: clockTime(s.next.position) }) };
    // Counted by hand or brought by an import (audit 2026-12-31): pages, chapters or episodes done of how many.
    if (item.progress > 0 && !item.season_now && item.status !== "finished") return { value: item.progress_total ? item.progress / item.progress_total : 0, text: countText(item) };
    return null;
  }
  // "40 of 121 episodes", "22 chapters", by what the kind counts.
  const UNIT_WORDS = { pages: ["%(num)s page", "%(num)s pages"], chapters: ["%(num)s chapter", "%(num)s chapters"], episodes: ["%(num)s episode", "%(num)s episodes"],
    hours: ["%(num)s hour", "%(num)s hours"], volumes: ["%(num)s volume", "%(num)s volumes"], issues: ["%(num)s issue", "%(num)s issues"] };
  function countText(item, done, total) {
    const d = done ?? item.progress ?? 0, all = total ?? item.progress_total ?? 0;
    const words = UNIT_WORDS[item.unit] || UNIT_WORDS.pages;
    return all ? t("%(n)s of %(m)s", { n: d, m: tn(words[0], words[1], all) }) : tn(words[0], words[1], d);
  }
  function sub(item) {
    const p = progress(item);
    if (p) return p.text;
    const s = item.season_now;  // a show tracked by season: the season it is on (2026-12-31)
    if (s) return [s.label, s.episodes ? t("%(n)s of %(m)s", { n: s.progress, m: s.episodes }) : ""].filter(Boolean).join(" · ");
    return [kindName(item.type), item.year].filter(Boolean).join(" · ");
  }
  function scoreDot(item) {
    if (!item.score) return null;
    const top = lib.scale.top, v = Math.round(((item.score * top) / 100) * 10) / 10;
    const said = t("Rated %(n)s of %(m)s", { n: number(v), m: top });
    if (top === 3) return h("span", { class: "plk-score-dot is-face", title: said, "aria-label": said }, icon(moodOf(v)[0], ""));
    return h("span", { class: "plk-score-dot", title: said, "aria-label": said }, top > 10 ? String(Math.round(v)) : number(v));
  }
  function card(item, opts) {
    const o = opts || {};
    // No progress bars on covers (István 2027-01-02): how far it got is said in words under the title, and the rating given
    // sits in a small see-through circle in the cover's corner.
    const art = h("span", { class: "plk-card-art" }, cover(item), o.pill && item.status ? h("span", { class: "plk-pill" }, word(item, item.status)) : null, scoreDot(item));
    return h("button", { type: "button", class: "plk-card", "data-uid": item.uid, draggable: "true", onclick: () => openItem(item.uid),
      ondragstart: (e) => { e.dataTransfer.setData("application/x-plack-entry", item.uid); e.dataTransfer.effectAllowed = "copy"; } },
      art, h("span", { class: "plk-card-title" }, item.title), h("span", { class: "plk-card-sub" }, o.sub ? o.sub(item) : sub(item)));
  }
  function foundCard(found, kind) {
    const owned = found.in_library && byUid.get(found.in_library);
    const add = owned ? null : h("span", { class: "plk-quick", role: "button", tabindex: "0", title: t("Add as planned"), "aria-label": t("Add %(t)s as planned", { t: found.title }),
      onclick: (e) => { e.stopPropagation(); addFound(found, kind, "planned"); },
      onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); addFound(found, kind, "planned"); } } }, icon("plus"));
    const art = h("span", { class: "plk-card-art" }, foundCover(found), owned && owned.status ? h("span", { class: "plk-pill" }, word(owned, owned.status)) : owned ? h("span", { class: "plk-pill" }, t("In your library")) : null, add);
    return h("button", { type: "button", class: "plk-card", onclick: () => (owned ? openItem(owned.uid) : openFound(found, kind)) },
      art, h("span", { class: "plk-card-title" }, found.title), h("span", { class: "plk-card-sub" }, [found.year, found.total ? (kind === "manga" ? t("%(n)s ch.", { n: found.total }) : kind === "comic" ? tn("%(num)s issue", "%(num)s issues", found.total) : kind === "book" ? "" : t("%(n)s ep.", { n: found.total })) : ""].filter(Boolean).join(" · ")));
  }
  // Long lists are drawn in steps (Curo 7, TR-1): the first rows at once, the next ones as the page scrolls near them, so
  // switching the view, the sort or the filter of a collection of thousands stays quick. Search and filters work on the
  // library itself (matches, order), never on what is drawn, so nothing is missed.
  const STEP = 80;
  function drawn(box, items, make) {
    let at = 0;
    const put = (n) => { const next = items.slice(at, at + n); at += next.length; box.append(...next.map(make)); };
    put(STEP);
    if (at < items.length && "IntersectionObserver" in window) {
      const watch = new IntersectionObserver((seen) => {
        // Near the screen, or already scrolled past it (a quick fling can jump over the margin before the browser looks).
        if (!seen.some((e) => e.isIntersecting || e.boundingClientRect.top < (e.rootBounds ? e.rootBounds.bottom : innerHeight))) return;
        watch.disconnect();
        put(STEP * 2);
        if (at < items.length) watch.observe(box.lastElementChild);
      }, { rootMargin: "1600px 0px" });
      watch.observe(box.lastElementChild);
    } else put(items.length);
    return box;
  }
  const grid = (items, make) => drawn(h("div", { class: "plk-grid" }), items, make);
  const rowList = (items) => drawn(h("div", { class: "plk-list", role: "list" }), items, trackRow);
  const shelf = (title, items, more) => (items.length ? h("section", { class: "plk-shelf" },
    h("div", { class: "plk-sec" }, h("h2", {}, title), more ? h("a", { href: more }, t("See all")) : null),
    h("div", { class: "plk-row" }, items.map((i) => card(i)))) : null);
  const heading = (title, extra) => h("div", { class: "plk-head" }, h("h1", {}, title), extra || null);

  // ---- what an entry does ----
  function action(item) {
    if (item.type === "podcast") return { label: t("Listen in Feeds"), icon: "mic", run: () => { location.href = "/curocast#/track/" + encodeURIComponent(item.uid); } };
    if (item.readable) return { label: item.read_fraction > 0 ? t("Continue reading") : t("Read"), icon: "book-open", run: () => { location.href = `/plack/read/${encodeURIComponent(item.uid)}`; } };
    const s = item.screen;
    if (s && s.next) {
      const going = s.next.position > 0;
      const label = item.type === "film" || s.count === 1 ? (going ? t("Continue watching") : t("Play"))
        : (going ? t("Continue episode %(n)s", { n: s.next.episode || "" }) : t("Play episode %(n)s", { n: s.next.episode || "" }));
      return { label, icon: "play", run: () => play(s.next.uid, item) };
    }
    if (s && s.count) return { label: t("Watch again"), icon: "play", run: () => openItem(item.uid) };
    return null;
  }

  // An entry's one button (MG-9): a book, comic or manga reads in the reader while Library is on, a film or series plays here while
  // Movies is on; a game, an article or a podcast has none (a podcast is heard in Feeds, from its row's menu).
  function playerLink(item) {
    const own = PART_OF[typeOf(item.type)];
    return own && own !== "track" && PLAYERS.has(own) ? action(item) : null;
  }

  // ---- the kind and the order ----
  // The kind is a filter like the others (István 2026-12-23, the header's three views gone): on the pages whose Filters offer
  // it, never on Home or Search, which show every kind.
  const KIND_PAGES = new Set(["authors"]);
  // Journal articles, web pages, theses and reports are Articles; a book chapter and anything else unknown is a book.
  const ARTICLES = new Set(["article-journal", "conference-paper", "report", "thesis", "webpage"]);
  const typeOf = (type) => (ARTICLES.has(type) ? "article" : KINDS.some(([k]) => k === type) ? type : "book");
  const ofKind = (items) => (f.kind && KIND_PAGES.has(route().name) ? items.filter((i) => typeOf(i.type) === f.kind) : items);
  const matches = (item, q) => !q || fold([item.title, item.authors.join(" "), item.series, item.year, item.tags.join(" ")].join(" ")).includes(fold(q));
  const collate = new Intl.Collator(undefined, { numeric: true }).compare;  // one collator: far quicker than localeCompare per pair
  function order(items, how) {
    // Dates and stamps are ISO text, compared as text; titles and names through the one collator.
    const text = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
    const by = {
      title: (a, b) => collate(a.title, b.title),
      year: (a, b) => collate(String(b.year), String(a.year)) || collate(a.title, b.title),
      rating: (a, b) => (b.score ?? -1) - (a.score ?? -1),
      recent: (a, b) => text(String(b.read_at || (b.screen && b.screen.played_at) || ""), String(a.read_at || (a.screen && a.screen.played_at) || "")),
      added: (a, b) => text(String(b.added_at), String(a.added_at)),
      author: (a, b) => collate(String(a.authors[0] || "\uffff"), String(b.authors[0] || "\uffff")) || collate(a.title, b.title),
      started: (a, b) => text(String(b.started_on || ""), String(a.started_on || "")),
      finished: (a, b) => text(String(b.finished_on || ""), String(a.finished_on || "")),
    }[how] || ((a, b) => text(String(b.added_at), String(a.added_at)));
    return items.slice().sort(by);
  }

  // ---- Home ----
  function continuing(items) {
    const reading = items.filter((i) => i.readable && i.read_fraction > 0 && i.read_fraction < 0.995 && i.status !== "finished" && i.status !== "dropped").map((i) => [i.read_at || "", i]);
    const watching = items.filter((i) => i.screen && i.screen.next && i.screen.played_at && i.status !== "dropped").map((i) => [i.screen.played_at, i]);
    return reading.concat(watching).sort((a, b) => String(b[0]).localeCompare(String(a[0]))).map(([, i]) => i);
  }
  function continueCard(item) {
    const a = playerLink(item), p = progress(item);
    const playBtn = a ? h("button", { type: "button", class: "plk-play", title: a.label, "aria-label": a.label + ": " + item.title, onclick: (e) => { e.stopPropagation(); a.run(); } }, icon(a.icon)) : null;
    let line = p ? p.text : sub(item);
    if (item.screen && item.screen.next && item.type !== "film" && item.screen.count > 1) line = t("S%(s)s · E%(e)s next", { s: item.screen.next.season || 1, e: item.screen.next.episode || "" });
    return h("div", { class: "plk-cont", role: "button", tabindex: "0", "data-uid": item.uid, onclick: () => openItem(item.uid), onkeydown: (e) => { if (e.key === "Enter") openItem(item.uid); } },
      cover(item, 200), h("span", { class: "plk-cont-text" }, h("strong", {}, item.title), h("span", { class: "plk-card-sub" }, line)), playBtn);
  }
  // The book or show in hand (István 2027-01-02, his pick C): its cover, blurred and darkened, is the card's background; one
  // round button as the next ones have, lined up with theirs; the card opens the entry.
  function heroCard(item, next) {
    const a = playerLink(item), p = progress(item);
    let line = p ? p.text : sub(item);
    if (item.screen && item.screen.next && item.type !== "film" && item.screen.count > 1) line = t("S%(s)s · E%(e)s next", { s: item.screen.next.season || 1, e: item.screen.next.episode || "" });
    const label = item.readable ? t("Continue reading") : SCREEN.has(item.type) ? t("Continue watching") : t("Go on with");
    const playBtn = a ? h("button", { type: "button", class: "plk-play", title: a.label, "aria-label": a.label + ": " + item.title, onclick: (e) => { e.stopPropagation(); a.run(); } }, icon(a.icon)) : null;
    return h("section", { class: "plk-hero", onclick: () => openItem(item.uid) },
      h("span", { class: "plk-hero-bg", "aria-hidden": "true" }, cover(item, 200)),
      h("div", { class: "plk-hero-main" },
        h("button", { type: "button", class: "plk-hero-cover", "aria-label": item.title, onclick: (e) => { e.stopPropagation(); openItem(item.uid); } }, cover(item, 360)),
        h("div", { class: "plk-hero-text" }, h("span", { class: "plk-hero-label" }, label), h("h2", {}, item.title),
          h("span", { class: "plk-hero-sub" }, [item.authors.slice(0, 2).join(", "), line].filter(Boolean).join(" · "))),
        playBtn),
      next.length ? h("div", { class: "plk-hero-next" }, next.map(continueCard)) : null);
  }
  function home() {
    // No empty pages (István 2026-12-23): an empty Tracker says what goes in it and leads to Browse.
    if (!lib.items.length) return [cd("empty", { title: PART.none, icon: "list-checks", text: t("Add something you read or watch, or pick from what the sources suggest below.") },
      h("button", { type: "button", class: "btn primary", onclick: (e) => addWindow(null, 0, e.currentTarget) }, icon("plus"), t("Add")),
      h("a", { class: "btn", href: SEARCH_HREF }, icon("compass"), t("Browse")))];
    return trackHome(ofKind(lib.items));
  }
  // Curotrack's Home (István 2026-12-26, "take some notes from AniList"): each block once, hidden without data. Figures, what is
  // in progress, the genres, what happened lately, the favourites. Only what the server holds: no made-up counts.
  const TONES = ["blue", "green", "orange", "purple", "red", "teal"];
  const STARTED = { read: "Started reading %(t)s", watch: "Started watching %(t)s", play: "Started playing %(t)s", listen: "Started listening to %(t)s" };
  const FINISHED = { read: "Finished reading %(t)s", watch: "Finished watching %(t)s", play: "Finished playing %(t)s", listen: "Finished listening to %(t)s" };
  const ago = (iso) => {
    const s = String(iso), then = new Date(s.length === 4 ? s + "-07-01T12:00:00" : s.length === 7 ? s + "-15T12:00:00" : s.length === 10 ? s + "T12:00:00" : s), days = Math.round((Date.now() - then) / 86400000);
    const rtf = new Intl.RelativeTimeFormat(document.documentElement.lang || "en", { numeric: "auto" });
    if (Math.abs(days) < 1) return rtf.format(0, "day");
    if (days < 30) return rtf.format(-days, "day");
    if (days < 365) return rtf.format(-Math.round(days / 30), "month");
    return rtf.format(-Math.round(days / 365), "year");
  };
  let activityShown = 12;
  // Sizes set through the style object: the page's policy refuses style="" attributes.
  const styled = (el, css) => { Object.assign(el.style, css); return el; };
  function trackHome(items) {
    const parts = [];
    // 0. What is in hand (Library's and Movies' Home before MG-9): the book being read or the show being watched, with its button,
    //    and the next two beside it. Only while their option is on, as the buttons read and play.
    const inHand = continuing(items).filter((i) => playerLink(i)).slice(0, 3);
    if (inHand.length) parts.push(heroCard(inHand[0], inHand.slice(1)));
    // 1. A card per kind: how many, how many finished, the mean score; time read for books and episodes watched or chapters read
    //    by hand. A show tracked by season counts each season and film as one, as before they were joined, so a join changes
    //    no figure (audit 2026-12-31). No bar under them (István 2027-01-02: no progress bars in Tracker).
    const kinds = shownLists().filter((k) => kindCount(k));
    if (kinds.length) {
      const band = h("section", { class: "plk-stats", "aria-label": t("Figures") }, kinds.map((k) => {
        const mine = items.filter((i) => typeOf(i.type) === k);
        const units = mine.flatMap((i) => (i.seasons && i.seasons.length ? i.seasons : [i]));
        const rated = units.filter((u) => u.score != null);
        const mean = rated.length ? rated.reduce((n, u) => n + (u.score * lib.scale.top) / 100, 0) / rated.length : null;
        const finished = units.filter((u) => u.status === "finished").length, going = units.filter((u) => u.status === "current").length;
        const figs = [[String(units.length), t("Total")], [String(finished), t("Finished")]];
        if (mean != null) figs.push([number(mean), t("Mean score")]);
        const counted = mine.reduce((n, i) => n + Math.max((i.screen && i.screen.watched) || 0, i.progress || 0), 0);
        const unit = (mine.find((i) => i.unit && i.unit !== "none") || {}).unit;
        const COUNTED = { episodes: t("Episodes watched"), chapters: t("Chapters read"), volumes: t("Volumes read"), issues: t("Issues read"), hours: t("Hours played") };
        if (counted && COUNTED[unit]) figs.push([String(counted), COUNTED[unit]]);
        const card = h("a", { class: "plk-stat", href: "#/list/" + k },
          h("span", { class: "plk-stat-head" }, icon(LIST_ICON[k]), h("span", {}, kindName(k))),
          h("span", { class: "plk-stat-figs" }, figs.map(([v, l]) => h("span", { class: "plk-stat-fig" }, h("strong", {}, v), h("small", {}, l)))));
        if (k === "book") call("mediaStats", { range: "all" }).then((st) => {
          if (st.seconds >= 3600) card.querySelector(".plk-stat-figs").append(h("span", { class: "plk-stat-fig" }, h("strong", {}, String(Math.round(st.seconds / 3600))), h("small", {}, t("Hours read"))));
        }).catch(() => {});
        return card;
      }));
      parts.push(band);
    }
    // 2. What is in hand, every kind in one row, each with how far it got.
    const going = order(items.filter((i) => i.status === "current"), "recent");
    parts.push(shelf(t("In progress"), going.slice(0, 24), null));
    // 3. The genres: the six most held, tinted, and one bar of their shares.
    const counts = new Map();
    items.forEach((i) => (i.genres || []).forEach((g) => counts.set(g, (counts.get(g) || 0) + 1)));
    const top = [...counts].sort((x, y) => y[1] - x[1]).slice(0, 6), sum = top.reduce((n, [, c]) => n + c, 0);
    if (top.length) parts.push(h("section", { class: "plk-shelf plk-genres-box" }, h("div", { class: "plk-sec" }, h("h2", {}, t("Genres"))),
      h("div", { class: "plk-genre-pills" }, top.map(([g, c], n) => h("span", { class: "plk-genre-pill" }, h("span", { class: "cell-tag tag-" + TONES[n] }, t(g)), h("small", {}, tn("%(num)s entry", "%(num)s entries", c))))),
      h("div", { class: "plk-genre-bar", role: "img", "aria-label": top.map(([g, c]) => t(g) + " " + Math.round((c / sum) * 100) + "%").join(", ") },
        top.map(([g, c], n) => styled(h("span", { title: t(g) }), { width: (c / sum) * 100 + "%", background: "var(--cal-accent-" + TONES[n] + ")" })))));
    // 3b. The authors held most (István 2026-12-26, after AniList's Staff row), a circle each (face()); ties go to the higher mean score.
    const people = new Map();
    items.forEach((i) => (i.authors || []).forEach((n) => { const p = people.get(n) || { name: n, items: [] }; p.items.push(i); people.set(n, p); }));
    const meanOf = (l) => { const r = l.filter((i) => i.score != null); return r.length ? r.reduce((n, i) => n + i.score, 0) / r.length : -1; };
    const paged = [...people.values()].filter((p) => hasPage(p.name));
    const best = paged.map((p) => ({ ...p, mean: meanOf(p.items) }))
      .sort((x, y) => y.items.length - x.items.length || y.mean - x.mean || x.name.localeCompare(y.name)).slice(0, 10);
    if (best.length) parts.push(h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("h2", {}, t("Authors")), paged.length > best.length ? h("a", { href: "#/authors" }, t("See all")) : null),
      h("div", { class: "plk-authors" }, best.map((p) => h("a", { class: "plk-person", href: "#/author/" + encodeURIComponent(p.name), title: p.name }, face(p.name),
        h("span", { class: "plk-person-name" }, p.name), h("small", {}, tn("%(num)s entry", "%(num)s entries", p.items.length)))))));
    // 4. What happened, from the entries' own dates: added, started, finished (no rating or status history is kept with a date).
    const events = [];
    items.forEach((i) => {
      if (i.added_at) events.push([i.added_at, i, t("Added %(t)s", { t: i.title })]);
      // A show tracked by season: each season's and film's own start and finish (audit 2026-12-31), not the show's span.
      const dated = i.seasons && i.seasons.length ? i.seasons.map((x) => ({ ...x, name: i.title + " · " + x.label })) : [{ ...i, name: i.title }];
      dated.forEach((x) => {
        if (x.started_on) events.push([x.started_on, i, t(STARTED[i.verb] || STARTED.read, { t: x.name })]);
        if (x.finished_on) events.push([x.finished_on, i, t(FINISHED[i.verb] || FINISHED.read, { t: x.name })]);
      });
    });
    events.sort((x, y) => (String(y[0]) > String(x[0]) ? 1 : String(y[0]) < String(x[0]) ? -1 : 0));
    if (events.length) {
      const list = h("div", { class: "plk-activity", role: "list" });
      const fill = () => list.replaceChildren(...events.slice(0, activityShown).map(([when, i, line]) => h("button", { type: "button", class: "plk-activity-card", role: "listitem", onclick: () => openItem(i.uid) },
        cover(i, 80), h("span", { class: "plk-activity-line" }, line), h("small", { class: "plk-card-sub" }, ago(when)))));
      fill();
      const grow = () => { activityShown += 12; fill(); more.hidden = events.length <= activityShown; };
      const more = h("button", { type: "button", class: "btn btn-ghost btn-sm plk-list-more", hidden: events.length <= activityShown, onclick: grow }, t("Load more"));
      cd.keep.list("activity", { count: () => (list.isConnected ? Math.min(activityShown, events.length) : 0), more: () => (list.isConnected && events.length > activityShown ? (grow(), true) : false) });
      parts.push(h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("h2", {}, t("Activity"))), list, more));
    }
    // 5. The favourites: the best rated, a small grid per kind.
    const loved = items.filter((i) => i.score != null && i.score >= 80).sort((x, y) => y.score - x.score);
    const byKind = kinds.map((k) => [k, loved.filter((i) => typeOf(i.type) === k).slice(0, 12)]).filter(([, l]) => l.length);
    if (byKind.length) parts.push(h("section", { class: "plk-shelf plk-favourites" }, h("div", { class: "plk-sec" }, h("h2", {}, t("Favourites"))),
      ...byKind.map(([k, l]) => h("div", { class: "plk-fav-kind" }, h("h3", {}, kindName(k)), h("div", { class: "plk-fav-grid" }, l.map((i) => h("button", { type: "button", class: "plk-fav", title: i.title, "aria-label": i.title, onclick: () => openItem(i.uid) }, cover(i, 160))))))));
    if (!parts.some(Boolean)) parts.push(h("p", { class: "plk-note" }, t("Nothing in progress. Find something in Browse."), " ", h("a", { href: SEARCH_HREF }, t("Browse"))));
    return parts;
  }

  // ---- Search: your library and the sources ----
  // With no kind picked every kind in view is asked at once, a shelf each (István 2026-12-17). Before anything is typed the
  // server's kept starter shelves show at once, so Search is never empty; one kind picked browses that kind's lists.
  let starterKept = null;
  const starterShelves = () => (starterKept = starterKept || call("mediaStarter").catch(() => { starterKept = null; return { sections: [] }; }));
  const kindLabel = (k) => t((FIND_KINDS.find(([x]) => x === k) || [k, k])[1]);
  function foundShelf(title, sub, items, kind, more) {
    return h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("span", { class: "plk-sec-title" }, h("h2", {}, title), sub ? h("span", { class: "plk-card-sub" }, sub) : null),
      more ? h("a", { href: SEARCH_HREF, onclick: (e) => { e.preventDefault(); more(); } }, t("See all")) : null),
    h("div", { class: "plk-row" }, items.map((x) => foundCard(x, x.type || kind))));
  }
  // Browse's top (István 2026-12-26, after TMDB): the first trending work large, its cover beside a line of its summary.
  function banner(found, kind, label) {
    if (!found) return null;
    const owned = found.in_library && byUid.get(found.in_library);
    const text = (found.summary || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const line = text.length > 180 ? text.slice(0, text.lastIndexOf(" ", 176)) + "…" : text;
    return h("section", { class: "plk-banner" }, h("button", { type: "button", class: "plk-fav", "aria-label": found.title, onclick: () => (owned ? openItem(owned.uid) : openFound(found, kind)) }, foundCover(found)),
      h("div", {}, h("span", { class: "plk-banner-label" }, label), h("h2", {}, found.title), line ? h("p", {}, line) : null,
        owned ? h("button", { type: "button", class: "btn btn-sm", onclick: () => openItem(owned.uid) }, t("Open")) : h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => addFound(found, kind, "planned") }, t("Add as planned"))));
  }
  // Trending lists the source gives per period (Open Library: today, this week, this year) become one shelf with a switch.
  const PERIODS = [["daily", "Today"], ["weekly", "This week"], ["yearly", "This year"]];
  function trendingShelf(sections, kind) {
    const have = PERIODS.filter(([k]) => sections.some((x) => x.key === k));
    if (have.length < 2) return null;
    let on = f.trend && have.some(([k]) => k === f.trend) ? f.trend : have[0][0];
    const row = h("div", { class: "plk-row" });
    const paint = () => row.replaceChildren(...sections.find((x) => x.key === on).items.map((x) => foundCard(x, kind)));
    const seg = cd("segmented", { label: t("Trending"), value: on }, ...have.map(([k, n]) => h("button", { type: "button", value: k }, t(n))));
    seg.addEventListener("change", () => { on = seg.value; f.trend = on; paint(); });
    paint();
    return h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("span", { class: "plk-sec-title" }, h("h2", {}, t("Trending")), seg)), row);
  }
  // The sources' answers are kept for this visit, so Back to a search draws its results at once and finds its place again.
  const answers = new Map();
  function answered(operation, params) {
    const key = operation + JSON.stringify(params);
    if (!answers.has(key)) {
      if (answers.size > 30) answers.delete(answers.keys().next().value);
      answers.set(key, call(operation, params).catch((e) => { answers.delete(key); throw e; }));
    }
    return answers.get(key);
  }
  function search(r) {
    const kinds = findKinds(), kind = kinds.length === 1 ? kinds[0] : "";
    const q = query.trim();
    const box = h("div", { class: "plk-found" });
    const parts = [box];
    // Browse: discovery from the sources. The kind and, for anime and manga, the genre are picked in the search bar's Filters
    // and stand as chips in the field (István 2027-01-02), no chip rows on the page.
    parts.unshift(heading(t("Browse")));
    // What you have, as cover cards, a plain line, then what the sources offer, leaving out what you already have (István
    // 2026-12-23: "just have a divider line between them", "keep them all in grid").
    const mine = q ? order(lib.items.filter((i) => matches(i, q)), "title") : [];
    // Authors are found here now, not on a page of their own in the sidebar (István 2026-12-24).
    const people = q && PART.kinds.some((k) => BOOK_KINDS.has(k)) ? counted("authors").filter(([n]) => hasPage(n) && fold(n).includes(fold(q))).slice(0, 12) : [];
    if (people.length) box.append(h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("span", { class: "plk-sec-title" }, h("h2", {}, t("Authors")), h("span", { class: "plk-card-sub" }, String(people.length)))),
      h("div", { class: "plk-people" }, people.map(([n, c]) => h("a", { class: "plk-person", href: "#/author/" + encodeURIComponent(n) },
        face(n), h("span", { class: "plk-person-name" }, n), h("small", {}, tn("%(num)s entry", "%(num)s entries", c)))))));
    if (mine.length) box.append(h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("span", { class: "plk-sec-title" }, h("h2", {}, t("In your library")), h("span", { class: "plk-card-sub" }, String(mine.length)))),
      grid(mine.slice(0, 21), (i) => card(i, { pill: true }))), h("hr", { class: "plk-divider" }));
    const out = h("div", { class: "plk-found-out" }, h("p", { class: "plk-note" }, t("Searching…")));
    box.append(out);
    // A match you already have shows above, not again among the new ones.
    const fresh = (items) => items.filter((x) => !(x.in_library && byUid.get(x.in_library)));
    if (!inView().length) {  // Games: no source to ask yet (LB-13), only your library
      out.replaceChildren(q ? "" : h("p", { class: "plk-note" }, t("Type to search your library.")));
      if (q && !mine.length) out.replaceChildren(h("p", { class: "plk-note" }, t("Nothing matches.")));
      return parts;
    }
    const mark = ++turn;
    const unreachable = () => { if (mark === turn) out.replaceChildren(h("p", { class: "plk-note" }, t("The sources could not be reached. Try again in a moment."))); };
    if (q && kind) {
      answered("mediaSearch", { kind, q }).then((found) => {
        if (mark !== turn) return;
        const items = fresh(found.items);
        out.replaceChildren(found.note ? h("p", { class: "plk-note" }, found.note) : "", items.length ? grid(items, (x) => foundCard(x, kind)) : h("p", { class: "plk-note" }, t("Nothing new found.")));
      }).catch(unreachable);
    } else if (q) {
      answered("mediaSearchKinds", { kinds: kinds.join(","), q }).then((found) => {
        if (mark !== turn) return;
        const shelves = found.sections.map((s) => [s, fresh(s.items)]).filter(([, items]) => items.length)
          .map(([s, items]) => foundShelf(kindLabel(s.key), String(items.length), items, s.key, () => change({ find: s.key, genre: "", year: "" })));
        if (found.failed.length) shelves.push(h("p", { class: "plk-note" }, t("Not reached: %(what)s. Try again in a moment.", { what: found.failed.map(kindLabel).join(", ") })));
        out.replaceChildren(...(shelves.length ? shelves : [h("p", { class: "plk-note" }, t("Nothing new found."))]));
      }).catch(unreachable);
    } else if (!kind) {
      starterShelves().then((found) => {
        if (mark !== turn) return;
        const shown = found.sections.filter((s) => kinds.includes(s.key));
        const shelves = shown.map((s) => foundShelf(kindLabel(s.key), t(s.list || ""), s.items, s.key, () => change({ find: s.key, genre: "", year: "" })));
        const top = shown.find((s) => s.items.some((x) => x.summary)) || shown[0];
        if (top) shelves.unshift(banner(top.items.find((x) => x.summary) || top.items[0], top.key, t("Trending in %(kind)s", { kind: kindLabel(top.key).toLowerCase() })));
        out.replaceChildren(...(shelves.length ? shelves.filter(Boolean) : [h("p", { class: "plk-note" }, t(found.note || "Nothing to show."))]));
      });
    } else {
      const key = kind + "|" + (f.genre || "") + "|" + (f.year || "");
      const draw = (lists) => {
        if (mark !== turn) return;
        const trend = trendingShelf(lists.sections, kind), periods = new Set(PERIODS.map(([k]) => k));
        const sections = lists.sections.filter((s) => !(trend && periods.has(s.key))).map((s) => foundShelf(t(s.title), "", s.items, kind));
        if (trend) sections.unshift(trend);
        const first = lists.sections[0];
        if (first && first.items.length) sections.unshift(banner(first.items.find((x) => x.summary) || first.items[0], kind, t(first.title)));
        out.replaceChildren(...(sections.length ? sections.filter(Boolean) : [h("p", { class: "plk-note" }, lists.note || t("Nothing to show."))]));
      };
      if (browseKept.has(key)) draw(browseKept.get(key));
      else {
        // The kept starter shelf of this kind shows while its lists come.
        if (!f.genre && !f.year) starterShelves().then((found) => {
          const s = found.sections.find((x) => x.key === kind);
          if (s && mark === turn && !browseKept.has(key)) out.replaceChildren(foundShelf(t(s.list || ""), "", s.items, kind), h("p", { class: "plk-note" }, t("Loading more…")));
        });
        const p = { kind };
        if (f.genre && (kind === "anime" || kind === "manga")) p.genre = f.genre;
        if (f.year && (kind === "anime" || kind === "manga")) p.year = f.year;
        call("mediaBrowse", p).then((lists) => { browseKept.set(key, lists); draw(lists); }).catch(unreachable);
      }
    }
    return parts;
  }
  // The genres Browse offers for anime and manga: the source's own list once it answered.
  const browseGenres = (kind) => (browseKept.get(kind + "||") || {}).genres || ["Action", "Adventure", "Comedy", "Drama", "Fantasy", "Horror", "Mystery", "Romance", "Sci-Fi", "Slice of Life", "Sports", "Thriller"];
  // The kinds the sources are asked for: the one picked in Filters, else all five.
  const inView = () => FIND_KINDS.map(([k]) => k);
  function findKinds() {
    const offered = inView();
    return offered.includes(f.find) ? [f.find] : offered.filter((k) => k !== "article-journal");  // articles only when picked: Crossref answers any words
  }
  async function addFound(found, kind, status) {
    try {
      const made = await call("mediaAdd", undefined, { ...found, type: found.type || kind, status });
      cd.toast(t("Added %(t)s", { t: found.title }), { level: "quiet" });
      browseKept.clear();
      starterKept = null;
      await load();
      // From a result's page its entry takes that page's place, so Back does not offer Add again.
      if (route().name === "found") { history.replaceState(null, "", location.pathname + "#/item/" + encodeURIComponent(made.uid)); render(); } else openItem(made.uid);
    } catch (e) { failed(); }
  }

  // ---- Add: the shared Add window (ui/kit/add.js). Every file is an entry of its own; the episodes of one show share a page and
  // their entry, and a manga's chapters become one file. Books and comics keep their file; films and episodes go into Videos.
  // "Add without a file" tracks a work that has none. ----
  // The kinds Add makes.
  const ADD_KINDS = [["book", "Book"], ["article-journal", "Article"], ["manga", "Manga"], ["comic", "Comic"], ["film", "Film"], ["tv", "Series"], ["anime", "Anime"]];
  const BOOK_KINDS = new Set(["book", "article-journal", "manga", "comic"]);
  const personName = (a) => (typeof a === "string" ? a : [a.given, a.family].filter(Boolean).join(" "));
  const SOURCE_KEEP = ["provider", "id", "cover_url", "summary", "publisher", "isbn", "total", "url", "subtitle", "container_title", "volume", "issue", "pages", "doi"];
  // One manga from a folder (István 2026-12-17): its chapter files, details.json and cover share one page and become one
  // entry; the server joins the chapters into one .cbz (1 entry = 1 file). A folder is a manga when it holds a
  // details.json, or two or more .cbz files; chapters in volume folders ("Volume 2/") belong to the folder above.
  // Loose chapter files, chosen or dropped without a folder, are one manga when two or more share a name apart from their
  // chapter number ("Frieren Chapter 1", "Frieren Chapter 2"); files named only by volume stay entries of their own.
  function mangaFolders(all) {
    const parts = (file) => String(file.ccPath || file.webkitRelativePath || "").replace(/^\/+/, "").split("/").slice(0, -1);
    const lower = (file) => file.name.toLowerCase();
    const isVolume = (name) => /^(?:volume|vol|tome|v)[\s._-]*\d{1,3}\b/i.test(name.replace(/\[[^\]]*\]/g, "").trim());
    const roots = new Map(); // folder path -> {chapters, details, cover}
    const at = (key) => { if (!roots.has(key)) roots.set(key, { key, chapters: [], details: null, cover: null }); return roots.get(key); };
    all.filter((file) => lower(file) === "details.json").forEach((file) => { at(parts(file).join("/")).details = file; });
    const homeOf = (file) => {
      const p = parts(file);
      for (let n = p.length; n >= 0; n--) if (roots.has(p.slice(0, n).join("/")) && roots.get(p.slice(0, n).join("/")).details) return p.slice(0, n);
      return p.length && isVolume(p[p.length - 1]) ? p.slice(0, -1) : p;
    };
    const comics = all.filter((file) => /\.cbz$/i.test(file.name));
    const count = new Map();
    comics.forEach((file) => { const k = homeOf(file).join("/"); count.set(k, (count.get(k) || 0) + 1); });
    const taken = new Set();
    comics.forEach((file) => {
      const home = homeOf(file), k = home.join("/");
      const known = roots.has(k) && roots.get(k).details;
      if (!known && (!k || count.get(k) < 2)) return; // a loose comic stays a comic of its own
      at(k).chapters.push({ file, folders: parts(file).slice(home.length) });
      taken.add(file);
    });
    all.filter((file) => /^cover\.(png|jpe?g|webp)$/i.test(file.name)).forEach((file) => {
      const k = parts(file).join("/");
      if (roots.has(k)) { roots.get(k).cover = file; taken.add(file); }
    });
    const CHAPTER = /(?:^|[^a-z])(?:chapter|chap|ch|c)[\s.#:_-]*\d{1,4}(?:\.\d{1,2})?(?!\d)/i;
    const series = new Map();
    comics.filter((file) => !taken.has(file) && CHAPTER.test(file.name.replace(/_/g, " "))).forEach((file) => {
      const plain = file.name.replace(/\.cbz$/i, "").replace(/_/g, " ").replace(/\[[^\]]*\]|\{[^}]*\}/g, " ");
      const stem = plain.split(CHAPTER)[0].replace(/(?:^|[^a-z])(?:volume|vol|tome|v)[\s.#:-]*\d{1,3}(?!\d)/gi, " ").replace(/[\s\-–_.,:]+$/, "").replace(/^[\s\-–_.,:]+/, "").trim();
      const k = fold(stem);
      if (!series.has(k)) series.set(k, { title: stem, files: [] });
      series.get(k).files.push(file);
    });
    for (const [k, group] of series) {
      if (group.files.length < 2) continue;
      const r = at("name:" + k);
      r.title = group.title;
      group.files.forEach((file) => { r.chapters.push({ file, folders: [] }); taken.add(file); });
    }
    const mangas = [...roots.values()].filter((r) => r.chapters.length);
    mangas.forEach((r) => { if (r.details) taken.add(r.details); });
    // details.json and cover images that belong to no manga are left out; everything else goes as before.
    const rest = all.filter((file) => !taken.has(file) && lower(file) !== "details.json" && !/^cover\.(png|jpe?g|webp)$/i.test(file.name));
    return { mangas, rest };
  }
  // One manga's page: its chapters, details.json and cover, sent before, become one entry.
  async function mangaPage(r, reads) {
    const name = r.title !== undefined ? r.title : r.key.split("/").filter(Boolean).pop() || "";
    let about = {};
    if (r.details) { try { about = JSON.parse(await r.details.text()) || {}; } catch (e) { about = {}; } }
    const token = (file) => (file && reads.get(file) ? reads.get(file).token : "");
    const folder = { chapters: r.chapters.map((c) => ({ token: token(c.file), folders: c.folders })) };
    if (token(r.details)) folder.details = token(r.details);
    if (token(r.cover)) folder.cover = token(r.cover);
    const read = { kind: "manga", year: "", title: String(about.title || name).trim(),
      authors: [...new Set([about.author, about.artist].flatMap((x) => String(x || "").split(/\s*[,;&]\s*/)).filter((x) => x && !/^(unknown|n\/a)$/i.test(x)))],
      genres: Array.isArray(about.genre) ? about.genre.map(String) : typeof about.genre === "string" ? about.genre.split(/\s*,\s*/) : [] };
    // A manga of that title already joined from chapters takes the new ones into its file.
    const into = (lib.items || []).find((i) => i.type === "manga" && fold(i.title) === fold(read.title)) || null;
    if (into) folder.into = into.uid;
    return { files: r.chapters.map((c) => c.file), tokens: [...folder.chapters.map((c) => c.token), folder.details, folder.cover].filter(Boolean), read, folder, into };
  }
  // Adding (István, 2026-12-29): files are imported in the background as they are, with the details they carry, and changed
  // afterwards in Library care; no window, a toast with a bar, two files at a time. The parts of a manga folder become one entry and the
  // episodes of one show join one, as before. Without a file an entry is found by search (bareWindow).
  const addWords = () => ({ title: t("Add to Tracker"), label: t("Drop books, comics, films or episodes here, or choose them"), done: t("Added to Tracker") });
  const acceptList = () => document.querySelector("[data-plk-add]").dataset.accept;
  function addWindow(files, skipped, from) {
    const reads = new Map(); // file -> what the server read in it, with the token it waits under
    let parts = new Set();
    const dropToken = (token) => call("mediaIncomingDrop", { waiting: token }).catch(() => {});
    const known = acceptList(), exts = known.split(",").map((x) => x.trim().toLowerCase()), words = addWords();
    const plan = async (arrived) => {
      const { mangas, rest } = mangaFolders(arrived), pages = [], shows = new Map();
      for (const r of mangas) pages.push(await mangaPage(r, reads));
      for (const file of rest) {
        const read = reads.get(file);
        if (!read.kind) Object.assign(read, { kind: "manga", title: file.name.replace(/\.[^.]+$/, ""), authors: [], year: "" }); // sent as a chapter whose fellows were taken off the list
        const show = read.kind === "tv" ? read.title.toLowerCase() : "";
        if (show && shows.has(show)) { shows.get(show).tokens.push(read.token); continue; }
        const p = { files: [file], tokens: [read.token], read };
        if (show) shows.set(show, p);
        pages.push(p);
      }
      const used = new Set(pages.flatMap((p) => p.tokens));
      reads.forEach((r) => { if (!used.has(r.token)) dropToken(r.token); }); // a cover or details.json of no manga
      return pages;
    };
    // One entry from what its file says: episodes of a show already in the library join its entry.
    const bring = async (p) => {
      const read = p.read, twin = read.kind === "tv" ? [...byUid.values()].find((i) => (i.type === "tv" || i.type === "anime") && fold(i.title) === fold(read.title || "")) : null;
      const kind = twin ? twin.type : read.kind;
      const chosen = { title: String(read.title || "").trim() || p.files[0].name.replace(/\.[^.]+$/, ""), authors: BOOK_KINDS.has(kind) ? read.authors || [] : [], year: read.year || "",
        genres: (read.genres || []).filter((g) => (lib.genres || []).includes(g)).slice(0, 3) };
      // A PDF's pages, and an article's journal, issue and page range from its DOI (articles.read_pdf)
      ["total", "doi", "container_title", "volume", "issue", "pages", "summary"].forEach((k) => { if (read[k]) chosen[k] = read[k]; });
      const send = (token, folder) => call("mediaAddEntry", undefined, { chosen, kind, status: "planned", token: token || "", folder: folder || null });
      if (p.folder) {
        const got = await send("", p.folder);
        if (p.into) cd.toast(t("%(n)s new chapters in %(title)s", { n: got.added, title: p.into.title }), { level: "quiet" });
        if (got.placed) cd.toast(t("MangaDex placed %(n)s chapters in their volumes", { n: got.placed }), { level: "quiet" });
        return [got];
      }
      const made = [];
      for (const token of p.tokens) made.push(await send(token));
      return made;
    };
    const wanted = (f) => exts.some((x) => f.name.toLowerCase().endsWith(x)) || /^(details\.json|cover\.(png|jpe?g|webp))$/i.test(f.name);
    // Without files, + opens the Upload window (UP-1): files or a folder, chosen or dropped, close it and go in the background;
    // its other tab adds an entry without a file.
    if (!files) { uploadWindow(); return; }
    const sent = files.filter(wanted), left = (skipped || 0) + files.length - sent.length;
    if (left) cd.toast(t("%(n)s files of another kind were left out", { n: left }));
    if (!sent.length) return;
    parts = new Set(mangaFolders(sent).mangas.flatMap((r) => [...r.chapters.map((c) => c.file), r.details, r.cover]));
    cd.sendAll({ files: sent, title: words.title, word: t("Putting them in their places"),
      send: async (file, how) => { reads.set(file, await api.mediaIncoming(parts.has(file) ? { part: true } : undefined, { file }, cd.send.by(how))); },
      finish: async (arrived, failedSends) => {
        const made = [];
        let failed = failedSends.length ? new Error(failedSends[0].file.name + ": " + failedSends[0].why) : null;
        for (const p of arrived.length ? await plan(arrived.map((x) => x.file)) : []) {
          try { made.push(...await bring(p)); } catch (e) { failed = failed || e; p.tokens.forEach(dropToken); }
        }
        const same = made.filter((x) => x.same).length;
        await finish([...new Set(made.filter((x) => !x.same).map((x) => x.uid))], words, same);
        if (failed) cd.toast(failed.message, { variant: "error" });
      } });
  }
  // One entry: its page. More: Recently added.
  async function finish(uids, words, same = 0) {
    browseKept.clear();
    starterKept = null;
    await load();
    const again = same ? t(same === 1 ? "1 file was in your library already" : "%(n)s files were in your library already", { n: same }) : "";
    if (!uids.length) { if (again) cd.toast(again); return; }
    if (again) cd.toast(again, { level: "quiet" });
    if (uids.length === 1) cd.toast(words.done, { actionLabel: t("Open"), onAction: () => openItem(uids[0]) });
    else cd.toast(t("Added %(n)s entries", { n: uids.length }), { actionLabel: t("Recently added"), onAction: () => recentlyAdded(uids) });
  }
  // The kind most of them are, newest added first.
  function recentlyAdded(uids) {
    const counts = new Map();
    uids.map((u) => byUid.get(u)).filter(Boolean).forEach((i) => { const k = typeOf(i.type); counts.set(k, (counts.get(k) || 0) + 1); });
    const kind = [...counts].sort((a, b) => b[1] - a[1]).map(([k]) => k)[0];
    if (!kind) return;
    change({ order: "added" });
    location.hash = "#/list/" + kind;
  }
  const addKinds = (active) => [
    { key: "upload", label: t("Upload"), icon: "upload", open: (x) => uploadWindow(x) },
    { key: "bare", label: t("Without a file"), icon: "search", open: (x) => bareWindow(x) }].map((k) => ({ ...k, active: k.key === active }));
  function uploadWindow(x) {
    const words = addWords();
    cd.window.choose({ title: words.title, label: words.label, accept: acceptList(), folders: true, kinds: addKinds("upload"), swapped: !!(x && x.swapped),
      onFiles: (files, skipped) => addWindow(files, skipped) });
  }
  // An entry without a file: found by search, as before.
  function bareWindow(x) {
    const words = addWords();
    cd.window.add({ title: words.title, label: words.label, accept: acceptList(), startBare: true, kinds: addKinds("bare"), swapped: !!(x && x.swapped), files: [], plan: async () => [], page: addPage, drop: () => {}, forget: () => {},
      done: (added) => finish([...new Set(added)], words).catch((e) => cd.toast(e.message, { variant: "error" })) });
  }
  // One entry's page: its details on the left, the sources for its kind on the right.
  function addPage() {
    const read = { kind: ADD_KINDS[0][0], title: "", authors: [], year: "" };
    const allowed = (list) => (list || []).filter((g) => (lib.genres || []).includes(g)).slice(0, 3);
    let kind = read.kind, status = "planned", genres = allowed(read.genres), genresFromHit = true, hit = null, typed = true;
    const title = cd.add.text("title", read.title), authors = cd.add.text("authors", (read.authors || []).join(", ")), year = cd.add.text("year", read.year, true);
    title.addEventListener("input", () => { typed = false; });
    const authorsRow = cd.openRow("user", t("Authors"), authors);
    const paintKind = () => { kindBtn.paint(); authorsRow.hidden = !BOOK_KINDS.has(kind); }; // films, series and anime have no authors here
    const kindBtn = cd.add.pick(t("Kind"), () => t(ADD_KINDS.find(([k]) => k === kind)[1]), () => ADD_KINDS.map(([k, label]) => ({ label: t(label), checked: k === kind, onSelect: () => { kind = k; paintKind(); find.look(); } })));
    const statusBtn = cd.add.pick(t("Status"), () => t(NEUTRAL[status]), () => STATUSES.map((s) => ({ label: t(NEUTRAL[s]), checked: s === status, onSelect: () => { status = s; statusBtn.paint(); } })));
    const genreBtn = cd.add.pick(t("Genres"), () => (genres.length ? genres.map((g) => t(g)).join(", ") : t("None")), () => (lib.genres || []).map((g) => ({ label: t(g), checked: genres.includes(g), onSelect: () => {
      genresFromHit = false;
      if (genres.includes(g)) genres = genres.filter((x) => x !== g);
      else if (genres.length >= 3) { cd.toast(t("An entry has at most three genres")); return; }
      else genres = [...genres, g];
      genreBtn.paint();
    } })));
    const genreRow = { el: cd.openRow("tag", t("Genres"), genreBtn), name: t("Genres"), icon: "tag", on: genres.length > 0 };
    const find = cd.add.find({ label: t("Search the sources"),
      ask: async (q) => {
        const got = await call("mediaSearch", { kind, q });
        return { note: got.items.length ? "" : got.note ? t(got.note) : t("The sources know no such title"), items: got.items.slice(0, 12).map((r) => ({ title: r.title, cover: cd.add.cover(r.cover_url ? "/api/v1/media/browse/cover?u=" + encodeURIComponent(r.cover_url) : ""), found: r,
          badge: r.in_library && byUid.get(r.in_library) ? t("In your library") : "", sub: [(r.authors || []).map(personName).filter(Boolean).slice(0, 2).join(", "), r.year].filter(Boolean).join(" · ") })) };
      },
      pick: ({ found }) => {
        hit = found;
        typed = false;
        title.value = found.title || title.value;
        const names = (found.authors || []).map(personName).filter(Boolean);
        if (names.length) authors.value = names.join(", ");
        if (found.year) year.value = String(found.year).slice(0, 4);
        // Genres from an earlier pick follow the new one; genres picked by hand stay.
        if (!genres.length || genresFromHit) { genres = allowed(found.genres); genresFromHit = true; genreBtn.paint(); if (genres.length) genreRow.el.hidden = false; }
      },
      typed: (q) => { if (typed) title.value = q; } });
    paintKind();
    const uids = [];
    return {
      title: "",
      el: cd.add.page({ find, rows: [cd.openRow("shapes", t("Kind"), kindBtn), cd.openRow("type", t("Title"), title), authorsRow,
        cd.openRow("calendar", t("Year"), year), cd.openRow("flag", t("Status"), statusBtn), genreRow] }),
      focus: () => find.focus(),
      made: () => uids,
      add: async () => {
        const name = title.value.trim();
        if (!name) throw new Error(t("The entry needs a title"));
        const chosen = { title: name, authors: BOOK_KINDS.has(kind) ? authors.value.split(",").map((x) => x.trim()).filter(Boolean) : [], year: year.value.trim(), genres };
        if (hit) for (const k of SOURCE_KEEP) if (hit[k]) chosen[k] = hit[k];
        const send = () => call("mediaAddEntry", undefined, { chosen, kind, status, token: "", folder: null });
        uids.push((await send()).uid);
        return uids;
      } };
  }
  const newCollection = document.querySelector("[data-plk-new-collection]");
  if (newCollection) newCollection.addEventListener("click", () => collectionWindow(null));
  const addButton = document.querySelector("[data-plk-add]");
  if (addButton) {
    addButton.addEventListener("click", () => addWindow(null, 0, addButton));
  }
  // Files dragged over any Curotrack page show Curo's drop overlay (cd-page-drop); dropped, they open the Add window with
  // them, or join the one that is open. Another window open (a collection's) leaves the drop alone.
  document.body.append(cd("page-drop", { title: t("Drop to add to %(name)s", { name: document.title.split(" ·")[0] || "Tracker" }), note: PART.drop, folders: true,
    when: () => !cd.window.isOpen(),
    onFiles: (files, skipped) => { if (files.length) addWindow(files, skipped); } }));

  // ---- Tracking ----
  const ofGenre = (i) => !f.shelf_genre || (i.genres || []).includes(f.shelf_genre);
  // A book or comic with its file, a film or show with a video: what the reader and the player can open.
  const onServer = (i) => (i.files && i.files.length > 0) || Boolean(i.screen && i.screen.count);
  const statusPill = (item) => h("button", { type: "button", class: "plk-status", "aria-haspopup": "menu", title: t("Change the status"),
    onclick: (e) => { e.stopPropagation(); statusMenu(e.currentTarget, item); } }, item.status ? word(item, item.status) : t("No status"), icon("chevron-down"));
  function trackRow(item) {
    const p = progress(item);
    return h("div", { class: "plk-line", role: "listitem", tabindex: "0", "data-uid": item.uid, onclick: () => openItem(item.uid), onkeydown: (e) => { if (e.key === "Enter") openItem(item.uid); } },
      cover(item, 120),
      h("span", { class: "plk-line-text" }, h("strong", {}, item.title), h("span", { class: "plk-card-sub" }, [kindName(item.type), item.year, item.authors.slice(0, 2).join(", ")].filter(Boolean).join(" · "))),
      h("span", { class: "plk-line-rating" }, stars(rated(item))),
      h("span", { class: "plk-line-progress" }, p ? p.text : ""),
      statusPill(item));
  }
  // The compact view: one row per entry, a column per detail, the status changed in place.
  // Its columns are the collection's own pick (DL-5), in this order; the cover and the title always show.
  const CELLS = {
    author: (item) => h("td", {}, item.authors.slice(0, 2).join(", ")),
    kind: (item) => h("td", {}, kindName(item.type)),
    year: (item) => h("td", {}, item.year || ""),
    progress: (item) => { const p = progress(item); return h("td", { class: "plk-td-progress" }, p ? h("small", {}, p.text) : ""); },
    rating: (item) => h("td", { class: "plk-line-rating" }, stars(rated(item))),
    started: (item) => h("td", {}, item.started_on || ""),
    finished: (item) => h("td", {}, item.finished_on || ""),
    status: (item) => h("td", {}, statusPill(item)),
  };
  function table(items, columns = COLUMNS.map(([k]) => k)) {
    const shown = COLUMNS.filter(([k]) => columns.includes(k));
    const body = drawn(h("tbody"), items, (item) => h("tr", { class: "is-link", tabindex: "0", "data-uid": item.uid, onclick: () => openItem(item.uid), onkeydown: (e) => { if (e.key === "Enter") openItem(item.uid); } },
      h("td", { class: "plk-td-cover" }, cover(item, 80)), h("td", { class: "plk-td-title cd-table-main" }, item.title), ...shown.map(([k]) => CELLS[k](item))));
    const head = h("thead", {}, h("tr", {}, ["", t("Title"), ...shown.map(([, n]) => t(n))].map((n) => h("th", {}, n))));
    return h("div", { class: "plk-table-box" }, h("table", { class: "cd-table plk-table" }, head, body), h("p", { class: "plk-count is-foot" }, tn("%(num)s entry", "%(num)s entries", items.length)));
  }

  // ---- Curotrack's collections: entries grouped by status, as AniList's lists (István 2026-12-26) ----
  const listPrefs = () => lib.lists || { hidden: [], pinned: [], order: KINDS.map(([k]) => k), views: {}, orders: {}, groups: {}, columns: {} };
  const kindCount = (k) => lib.items.filter((i) => typeOf(i.type) === k).length;
  // The built-in collections the sidebar shows: in their order, not hidden, holding something or pinned.
  const shownLists = () => listPrefs().order.filter((k) => PART.kinds.includes(k) && !listPrefs().hidden.includes(k) && (kindCount(k) || listPrefs().pinned.includes(k)));
  async function saveLists(change) {
    await saveSettings({ lists: change });  // reads the library again, which paints the sidebar and the page
  }
  // The status groups: each a heading with its count that folds, then its entries in the collection's view.
  // Not tracked always starts folded (István 2026-12-27): it opens only while asked to (f.opened), the rest fold when asked (f.folded).
  const folded = () => new Set(f.folded || []), opened = () => new Set(f.opened || []);
  function grouped(items, key, { layout, order: how, group: grouping, columns }) {
    if (how === "manual") how = "";
    const draw = (some) => (layout === "table" ? table(some, columns) : layout === "grid" ? grid(some, (i) => card(i, { pill: !grouping })) : rowList(some));
    if (!grouping) return [draw(how ? order(items, how) : items), layout === "table" ? null : h("p", { class: "plk-count is-foot" }, tn("%(num)s entry", "%(num)s entries", items.length))];
    const shut = folded(), wide = opened(), out = [];
    for (const s of STATUSES.concat(["none"])) {
      let some = items.filter((i) => (s === "none" ? !i.status : i.status === s));
      if (!some.length) continue;
      if (how) some = order(some, how);
      const id = key + ":" + s, open = s === "none" ? wide.has(id) : !shut.has(id);
      const verbs = new Set(some.map((i) => i.verb));
      const name = s === "none" ? t("Not tracked") : verbs.size === 1 ? word(some[0], s) : t(NEUTRAL[s]);
      out.push(h("section", { class: "plk-status-group" + (open ? "" : " is-folded") },
        h("button", { type: "button", class: "plk-status-head", "aria-expanded": open ? "true" : "false", onclick: () => {
          const which = s === "none" ? "opened" : "folded", now = which === "opened" ? opened() : folded();
          if (now.has(id)) now.delete(id); else now.add(id); change({ [which]: [...now] }); } },
          icon("chevron-right"), h("span", {}, name), h("small", {}, String(some.length))),
        open ? draw(some) : null));
    }
    return out;
  }
  function listPage(r) {
    const k = r.arg;
    if (!KINDS.some(([x]) => x === k)) return [empty(t("This collection is not here any more."))];
    const items = lib.items.filter((i) => typeOf(i.type) === k && matches(i, query) && ofGenre(i) && (!f.server || onServer(i)) && (!f.status || (f.status === "none" ? !i.status : i.status === f.status)));
    const prefs = listPrefs(), hidden = prefs.hidden.includes(k), pinned = prefs.pinned.includes(k);
    const at = prefs.order.indexOf(k);
    const move = (by) => { const o = prefs.order.slice(); o.splice(at, 1); o.splice(Math.max(0, Math.min(o.length, at + by)), 0, k); saveLists({ order: o }); };
    const menu = [
      { label: hidden ? t("Show in the sidebar") : t("Hide from the sidebar"), icon: hidden ? "eye" : "eye-off", onSelect: () => saveLists({ hidden: hidden ? prefs.hidden.filter((x) => x !== k) : prefs.hidden.concat([k]) }) },
      { label: t("Show while empty"), icon: "pin", checked: pinned, onSelect: () => saveLists({ pinned: pinned ? prefs.pinned.filter((x) => x !== k) : prefs.pinned.concat([k]) }) },
      null,
      { label: t("Move up"), icon: "arrow-up", disabled: at <= 0, onSelect: () => move(-1) },
      { label: t("Move down"), icon: "arrow-down", disabled: at >= prefs.order.length - 1, onSelect: () => move(1) }];
    const more = h("button", { type: "button", class: "icon-btn", title: t("More"), "aria-label": t("More"), onclick: (e) => cd.menu(e.currentTarget, menu, { label: t("More") }) }, icon("ellipsis"));
    const all = kindCount(k);
    const head = h("div", { class: "plk-coll-head" }, h("span", { class: "plk-coll-art" }, icon(LIST_ICON[k])),
      h("div", { class: "plk-coll-text" }, h("span", { class: "plk-coll-kind" }, t("Collection")),
        h("div", { class: "plk-coll-title" }, h("h1", {}, kindName(k)), more),
        h("span", { class: "plk-card-sub" }, tn("%(num)s entry", "%(num)s entries", all))));
    if (!items.length) return [head, empty(query || f.status || f.shelf_genre || f.server ? t("Nothing matches.") : t("Nothing here yet. Add something with + or from Browse."))];
    return [head, ...grouped(items, "list:" + k, shows(k))];
  }
  // A view never picked follows the size (István 2026-12-26): a grid for a few entries, a list for many.
  const SMALL = 24;
  const fits = (n) => (n <= SMALL ? "grid" : "list");
  // ---- how a collection shows (DL-5, Curo 7): view, sort, status groups and the table's columns ----
  // Each collection, a kind ("book") or one of yours ("c:<uid>"), keeps its own choice on the server; one without follows the
  // choice for every collection ("*"), and one without that its built-in default: a kind by last opened, yours in its own order.
  const VIEW_FIELDS = ["views", "orders", "groups", "columns"];
  const viewKey = (r) => (r.name === "list" ? r.arg : r.name === "collection" ? "c:" + r.arg : "");
  function shows(key) {
    const p = listPrefs(), pick = (field) => ((p[field] || {})[key] != null ? p[field][key] : (p[field] || {})["*"]);
    const mine = key.startsWith("c:"), c = mine ? collections().find((x) => "c:" + x.uid === key) : null;
    let how = pick("orders") || (mine ? "manual" : "recent");
    if (!mine && how === "manual") how = "recent";
    return { layout: pick("views") || fits(mine ? (c ? c.entries.length : 0) : kindCount(key)), order: how, group: pick("groups") !== "off",
      columns: pick("columns") || COLUMNS.map(([k]) => k), own: VIEW_FIELDS.some((field) => (p[field] || {})[key] != null) };
  }
  // A pick shows at once and is kept quietly (a large library is not read again); if keeping fails, the library is read again.
  function saveView(change) {
    const p = lib.lists = lib.lists || listPrefs();
    for (const [field, values] of Object.entries(change)) {
      p[field] = Object.assign({}, p[field]);
      for (const [k, v] of Object.entries(values)) { if (v == null) delete p[field][k]; else p[field][k] = v; }
    }
    render();
    if (filtersPanel && !filtersPanel.hidden) drawFilters();
    call("mediaSaveSettings", undefined, { lists: change }).catch(() => { failed(); load(); });
  }

  // ---- Collections (István 2026-12-17): hand-picked in the order they were put there, or filled by rules each time ----
  // Every collection is Tracker's: the players' own came over in Curo 7 (MG-9, Curotrack migration).
  const collections = () => lib.collections || [];
  const collectionIcon = (c) => c.icon || (c.rules ? "sparkles" : "layers");
  // The collection's icon: the kit's one look picker (cd-look, as tags, spaces and habits; István 2026-12-26 "standardized"),
  // icons only, the well-fitting ones as its Suggested group, any Lucide icon by its categories or a search.
  const COLLECTION_ICONS = ["layers", "sparkles", "star", "heart", "bookmark", "book", "book-open", "library", "notebook-pen", "scroll", "feather",
    "film", "tv", "clapperboard", "popcorn", "drama", "ghost", "skull", "sword", "swords", "shield", "crown", "castle", "landmark", "flame",
    "moon", "sun", "snowflake", "leaf", "flower", "trees", "mountain", "globe", "compass", "map", "rocket", "orbit", "atom", "brain",
    "graduation-cap", "hourglass", "coffee", "cat", "dog", "music", "palette", "gem", "trophy", "zap", "baby", "plane", "train-front"];
  function iconPicker(current, chosen) {
    const look = cd("look", { label: t("Icon"), icon: current || "", icons: COLLECTION_ICONS.join(","), "default-icon": "layers", "none-icon": t("Default"), class: "plk-look" });
    look.make();
    look.addEventListener("change", () => chosen((look.value && look.value.icon) || ""));
    return { el: look };
  }
  const ENTRY_DRAG = "application/x-plack-entry";
  // The part's kinds under Library in its sidebar (Books, Comics, Series…), when it holds more than one.
  const sideKinds = document.querySelector("[data-side-kinds]");
  function paintKinds() {  // the built-in collections, one per kind, above the user's own
    if (!sideKinds) return;
    const have = shownLists();
    sideKinds.hidden = !have.length;
    sideKinds.replaceChildren(...have.map((k) => h("a", { href: "#/list/" + k, "data-nav": "list:" + k, title: kindName(k) },
      icon(LIST_ICON[k]), h("span", {}, kindName(k)), h("small", {}, String(kindCount(k))))));
  }
  // The sidebar holds the five newest collections and a link to all of them (István 2026-12-24).
  const SIDE_COLLECTIONS = 5;
  function paintCollections() {
    const all = collections(), newest = all.slice().sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))).slice(0, SIDE_COLLECTIONS);
    const more = all.length > SIDE_COLLECTIONS ? [h("a", { href: "#/collections", "data-nav": "collections", title: t("All collections") }, icon("list"), h("span", {}, t("All collections")))] : [];
    sideCollections.replaceChildren(...newest.map((c) => {
      const a = h("a", { href: "#/collection/" + encodeURIComponent(c.uid), "data-nav": "collection:" + c.uid, title: c.name }, icon(collectionIcon(c)), h("span", {}, c.name));
      if (!c.rules) {  // an entry dragged onto a hand-picked one joins it
        a.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes(ENTRY_DRAG)) { e.preventDefault(); a.classList.add("is-drop"); } });
        a.addEventListener("dragleave", () => a.classList.remove("is-drop"));
        a.addEventListener("drop", (e) => {
          a.classList.remove("is-drop");
          const uid = e.dataTransfer.getData(ENTRY_DRAG);
          if (!uid) return;
          e.preventDefault();
          addToCollection(c, [uid]);
        });
      }
      return a;
    }), ...more);
  }
  // Every collection, for when the sidebar shows only the newest.
  function collectionsPage() {
    const all = collections().filter((c) => !query || fold(c.name).includes(fold(query.trim())));
    // The built-in ones first, hidden ones too (marked), so a hidden one can be shown again.
    const builtIn = listPrefs().order.filter((k) => PART.kinds.includes(k) && (kindCount(k) || listPrefs().pinned.includes(k) || listPrefs().hidden.includes(k)) && (!query || fold(kindName(k)).includes(fold(query.trim()))));
    const builtBox = builtIn.length ? h("div", { class: "plk-words" }, builtIn.map((k, n) => h("a", { class: "plk-word plk-tint-" + (n % 4) + (listPrefs().hidden.includes(k) ? " is-hidden" : ""), href: "#/list/" + k, title: listPrefs().hidden.includes(k) ? t("Hidden from the sidebar") : kindName(k) },
      icon(LIST_ICON[k]), h("span", {}, kindName(k)), h("small", {}, String(kindCount(k)))))) : null;
    if (!all.length && !builtBox) return [empty(query ? t("Nothing matches.") : t("No collections yet."))];
    return [heading(t("Collections"), h("button", { type: "button", class: "btn btn-sm", onclick: () => collectionWindow(null) }, icon("plus"), t("New collection"))), builtBox,
      all.length ? h("h2", { class: "plk-sub-head" }, t("Your collections")) : null,
      all.length ? h("div", { class: "plk-words" }, all.map((c, n) => h("a", { class: "plk-word plk-tint-" + (n % 4), href: "#/collection/" + encodeURIComponent(c.uid) },
        icon(collectionIcon(c)), h("span", {}, c.name), h("small", {}, String(c.entries.length))))) : null];
  }
  async function addToCollection(c, uids) {
    try {
      const done = await call("mediaAddToCollection", { uid: c.uid }, { entries: uids });
      const one = byUid.get(uids[0]);
      cd.toast(done.added ? (uids.length === 1 && one ? t("%(t)s added to %(c)s", { t: one.title, c: c.name }) : t("Added to %(c)s", { c: c.name })) : t("Already in %(c)s", { c: c.name }), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }
  async function removeFromCollection(c, item) {
    try {
      await call("mediaRemoveFromCollection", { uid: c.uid }, { entries: [item.uid] });
      cd.toast(t("%(t)s removed from %(c)s", { t: item.title, c: c.name }), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }
  // The ⋯ menu's "Add to collection": the hand-picked ones, then a new one holding the entry.
  function collectionEntries(item) {
    const made = collections().filter((c) => !c.rules);
    const entries = made.map((c) => ({ label: c.name, icon: "layers", checked: c.entries.includes(item.uid), onSelect: () => (c.entries.includes(item.uid) ? removeFromCollection(c, item) : addToCollection(c, [item.uid])) }));
    if (entries.length) entries.push(null);
    entries.push({ label: t("New collection"), icon: "plus", onSelect: () => collectionWindow(null, [item.uid]) });
    return entries;
  }
  const COLLECTION_ORDERS = [["added", "Recently added"], ["recent", "Recently read or watched"], ["title", "Title"], ["year", "Year"], ["rating", "Rating"]];
  const COLLECTION_VIEWS = [["", "Everything"], ["books", "Books"], ["comics", "Comics"], ["shows", "Shows"]];
  // One window makes and changes every collection, as Sound's playlist window. With `entries`, the new one holds them.
  function collectionWindow(c, entries) {
    const rules = Object.assign({}, (c && c.rules) || {});
    let byRules = !!(c && c.rules), sending = false, madeUid = "", made = false;
    const typed = () => name.value.trim() || about.value.trim() || iconValue || byRules;
    const menu = c ? [] : null;
    if (c) fillMenu();
    const m = cd.window({ title: c ? t("Edit collection") : t("New collection"), kind: c ? "view" : "new", canClose: () => c || made || !typed() || cd.confirm(t("Discard your changes?"), { confirmLabel: t("Discard") }), className: "plk-collection-window",
      menu });
    // The ⋯ holds the cover (Upload, From Pineart, Remove) and Delete, drawn again once a cover is saved so Remove follows.
    function fillMenu() {
      const now = collections().find((x) => x.uid === c.uid) || c;
      menu.splice(0, menu.length, ...collectionCoverEntries(now, fillMenu), null,
        { label: t("Delete"), icon: "trash", danger: true, onSelect: () => deleteCollection(now).then((gone) => { if (gone) m.close(); }) });
    }
    const text = (value, numeric) => { const x = h("input", { type: "text", autocomplete: "off", spellcheck: "false", inputmode: numeric ? "numeric" : null }); x.value = value == null ? "" : String(value); return x; };
    const pick = (label, paintText, list) => {
      const value = h("span", {});
      const b = h("button", { type: "button", class: "btn plk-select", "aria-haspopup": "true", "aria-label": label, onclick: () => cd.menu(b, list(), { label: label }) }, value, icon("chevron-down"));
      b.paint = () => { value.textContent = paintText(); };
      b.paint();
      return b;
    };
    const name = text(c ? c.name : ""), about = h("textarea", { rows: 2, maxlength: 2000 });
    about.value = (c && c.description) || "";
    let iconValue = (c && c.icon) || "";
    const iconPick = iconPicker(iconValue, (v) => { iconValue = v; });
    // The calm window (canon, István 2026-12-26): only filled rows; "Add a detail" brings the icon, cover and about, "Add a rule"
    // the rules. A hand-picked collection has no Rules at all until a first rule is added. The order is the page's Sort.
    const iconRow = cd.openRow("sparkles", t("Icon"), iconPick.el), aboutRow = cd.openRow("align-left", t("About"), about);
    const details = [[iconRow, t("Icon"), "sparkles", !!iconValue], [aboutRow, t("About"), "align-left", !!about.value]];
    details.forEach(([row, , , on]) => { row.hidden = !on; });
    // The Add lines are rows of their card, as the kit's inspector draws them (vf-add-detail): the card's last row, quiet + and words.
    const addLine = (label) => { const b = h("button", { type: "button", class: "action-menu-trigger vf-add-detail-btn", "aria-haspopup": "menu" }, icon("plus"), h("span", {}, label)); return [b, h("div", { class: "vf-add-detail" }, b)]; };
    const [moreDetail, moreDetailLine] = addLine(t("Add a detail"));
    const reveal = (row) => { row.hidden = false; paintAdds(); const to = row.querySelector("input, textarea, button.plk-select"); if (to) { to.focus(); if (to.nodeName === "BUTTON") to.click(); } };

    // Rules: a row each for the ones set, each with its own remove; the value reads as plain words.
    const OLD_VIEW = { books: ["book", "article"], comics: ["comic", "manga"], shows: ["film", "tv", "anime"] };  // the old Books, Comics, Shows rule
    const kinds = new Set(rules.kinds || OLD_VIEW[rules.view] || []);
    const offered = KINDS.filter(([k]) => PART.kinds.includes(k));
    const kindWords = () => offered.filter(([k]) => kinds.has(k)).map(([, n]) => t(n)).join(", ") || t("Choose");
    const kindsBtn = pick(t("Kinds"), kindWords, () => offered.map(([k, n]) => ({ label: t(n), icon: LIST_ICON[k], checked: kinds.has(k), stay: true,
      onSelect: () => { if (kinds.has(k)) kinds.delete(k); else kinds.add(k); kindsBtn.paint(); return kinds.has(k); } })));
    const genreBtn = pick(t("Genre"), () => (rules.genre ? t(rules.genre) : t("Choose")), () => (lib.genres || []).map((g) => ({ label: t(g), checked: rules.genre === g, onSelect: () => { rules.genre = g; genreBtn.paint(); } })));
    const keyword = text(rules.tag || "");
    const ratingBtn = pick(t("Rated at least"), () => (rules.score_from ? t("%(r)s or more", { r: stars((rules.score_from * lib.scale.top) / 100) }) : t("Choose")),
      () => ratingChoices(lib.scale).filter(([x]) => x > 0).map(([x, label]) => { const sc = Math.round((x * 100) / lib.scale.top); return { label, checked: rules.score_from === sc, onSelect: () => { rules.score_from = sc; ratingBtn.paint(); } }; }));
    const statusBtn = pick(t("Status"), () => (rules.status ? (rules.status === "none" ? t("No status") : t(NEUTRAL[rules.status])) : t("Choose")),
      () => [...STATUSES.map((s) => ({ label: t(NEUTRAL[s]), checked: rules.status === s, onSelect: () => { rules.status = s; statusBtn.paint(); } })),
        { label: t("No status"), checked: rules.status === "none", onSelect: () => { rules.status = "none"; statusBtn.paint(); } }]);
    const author = text(rules.author || ""), from = text(rules.year_from || "", true), to = text(rules.year_to || "", true), limit = text(rules.limit || "", true);
    from.classList.add("plk-year-in"); to.classList.add("plk-year-in");
    from.setAttribute("aria-label", t("From year")); to.setAttribute("aria-label", t("To year"));
    const years = h("span", { class: "plk-years" }, from, h("span", { "aria-hidden": "true" }, "–"), to);
    const RULES = [
      ["kinds", t("Kinds"), "layers", kindsBtn, kinds.size > 0, () => kinds.clear()],
      ["genre", t("Genre"), "tag", genreBtn, !!rules.genre, () => { rules.genre = ""; }],
      ["tag", t("Keyword"), "hash", keyword, !!rules.tag, () => { keyword.value = ""; }],
      ["score_from", t("Rated at least"), "star", ratingBtn, !!rules.score_from, () => { rules.score_from = 0; }],
      ["status", t("Status"), "flag", statusBtn, !!rules.status, () => { rules.status = ""; }],
      ["author", t("Author"), "user", author, !!rules.author, () => { author.value = ""; }],
      ["years", t("Years"), "calendar", years, !!(rules.year_from || rules.year_to), () => { from.value = ""; to.value = ""; }],
      ["limit", t("At most"), "list", limit, !!rules.limit, () => { limit.value = ""; }],
    ].map(([key, label, ic, control, on, clear]) => {
      // A set rule is taken away from its row's menu (right-click), or the × that shows while the row is pointed at.
      const drop = h("button", { type: "button", class: "icon-btn plk-rule-drop", title: t("Remove this rule"), "aria-label": t("Remove this rule") }, icon("x"));
      const row = cd.openRow(ic, label, control, drop);
      row.hidden = !on;
      const rule = { key, label, ic, row, clear };
      const remove = () => { clear(); row.hidden = true; paintAdds(); };
      drop.addEventListener("click", remove);
      cd.contextMenu(row, [{ label: t("Remove this rule"), icon: "x", onSelect: remove }]);  // right click and long press (kit)
      return rule;
    });
    // A collection made from an entry, or one already hand-picked, stays hand-picked (its entries would be lost): no rules offered.
    const rulesOffered = !((!c && entries && entries.length) || (c && !c.rules));
    const [addRule, addRuleLine] = addLine(t("Add a rule"));
    const ruleBox = cd.rows(t("Rules"), ...RULES.map((r) => r.row), addRuleLine);
    const ruleEntries = () => (rulesOffered ? RULES.filter((r) => r.row.hidden).map((r) => ({ label: r.label, icon: r.ic, onSelect: () => reveal(r.row) })) : []);
    // "Add a detail" holds the details not shown and, while no rule is set, the rules; once one is, its own card has "Add a rule".
    const detailEntries = () => details.filter(([row]) => row.hidden).map(([row, label, ic]) => ({ label, icon: ic, onSelect: () => reveal(row) }));
    function paintAdds() {
      byRules = !!(c && c.rules) || RULES.some((r) => !r.row.hidden);  // a smart one stays smart with its last rule removed
      const noRules = RULES.every((r) => r.row.hidden);
      ruleBox.hidden = noRules;
      addRuleLine.hidden = !ruleEntries().length;
      moreDetailLine.hidden = !detailEntries().length && !(noRules && ruleEntries().length);
    }
    moreDetail.addEventListener("click", () => {
      const rest = RULES.every((r) => r.row.hidden) ? ruleEntries() : [];
      cd.menu(moreDetail, [...detailEntries(), ...(rest.length ? [null, ...rest] : [])], { label: t("Add a detail"), align: "left" });
    });
    addRule.addEventListener("click", () => cd.menu(addRule, ruleEntries(), { label: t("Add a rule"), align: "left" }));
    paintAdds();
    const go = h("button", { type: "button", class: "btn primary" }, c ? null : icon("plus"), c ? t("Done") : " " + t("Create"));
    about.rows = 2;
    m.body.append(cd.rows(t("Collection"), cd.openRow("type", t("Name"), name), iconRow, aboutRow, moreDetailLine), ruleBox);
    m.footer.append(...(c ? [] : [h("button", { type: "button", class: "btn ghost", onclick: () => m.close() }, t("Cancel"))]), h("span", { class: "spacer" }), go);
    const ruled = () => {
      const out = { order: rules.order || "added" };  // never empty: an empty rule set would make it hand-picked
      const on = (key) => !RULES.find((r) => r.key === key).row.hidden;
      for (const k of ["genre", "status", "score_from"]) if (on(k) && rules[k]) out[k] = rules[k];
      if (on("kinds") && kinds.size) out.kinds = [...kinds];
      if (on("tag") && keyword.value.trim()) out.tag = keyword.value.trim();
      if (on("author") && author.value.trim()) out.author = author.value.trim();
      for (const [k, x, key] of [["year_from", from, "years"], ["year_to", to, "years"], ["limit", limit, "limit"]]) {
        const v = on(key) ? x.value.trim() : "";
        if (v && !/^\d+$/.test(v)) throw new Error(t("Years and At most are whole numbers"));
        if (v) out[k] = Number(v);
      }
      return out;
    };
    go.addEventListener("click", async () => {
      if (sending) return;
      const body = { name: name.value.trim(), description: about.value, icon: iconValue };
      if (!body.name) { cd.toast(t("A collection needs a name"), { variant: "error" }); name.focus(); return; }
      try { if (byRules) body.rules = ruled(); else if (c && c.rules) body.rules = null; } catch (e) { cd.toast(e.message, { variant: "error" }); return; }
      if (!c && entries && entries.length) body.entries = entries;
      sending = true; go.disabled = true;
      try {
        // Made once: a retry after a failure changes the one already made instead of making another.
        if (!c && !madeUid) madeUid = (await call("mediaNewCollection", undefined, body)).uid;
        else await call("mediaChangeCollection", { uid: c ? c.uid : madeUid }, { name: body.name, description: body.description, icon: body.icon, ...("rules" in body ? { rules: body.rules } : {}) });
        const uid = c ? c.uid : madeUid;
        made = true;
        m.close();
        await load();
        if (entries && entries.length) cd.toast(t("Added to %(c)s", { c: body.name }), { level: "quiet" });
        else if (location.hash !== "#/collection/" + encodeURIComponent(uid)) location.hash = "#/collection/" + encodeURIComponent(uid);
      } catch (e) { failed(); sending = false; go.disabled = false; }
    });
    m.body.querySelectorAll('input[type="text"]').forEach((x) => x.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go.click(); } }));
    name.focus();
  }
  async function deleteCollection(c) {
    const ok = await cd.confirm(t("Delete the collection %(c)s? Its entries stay in your library.", { c: c.name }), { confirmLabel: t("Delete"), danger: true });
    if (!ok) return false;
    try {
      await call("mediaDeleteCollection", { uid: c.uid });
      cd.toast(t("%(c)s deleted", { c: c.name }), { level: "quiet" });
      location.hash = "#/collections";
      await load();
      return true;
    } catch (e) { failed(); return false; }
  }
  // Its cover, else its icon on a soft tint (István 2026-12-17: an icon and a cover of its own).
  function collectionArt(c) {
    if (c.picture) return h("span", { class: "plk-coll-art has-cover" }, h("img", { src: c.picture, alt: "" }));
    return h("span", { class: "plk-coll-art" }, icon(collectionIcon(c)));
  }
  const ownEntries = (c) => [{ label: t("Edit collection"), icon: "pencil", onSelect: () => collectionWindow(c) },
    null, ...collectionCoverEntries(c), null, { label: t("Delete collection"), icon: "trash-2", danger: true, onSelect: () => deleteCollection(c) }];
  function collection(r) {
    const c = collections().find((x) => x.uid === r.arg);
    if (!c) return [empty(t("This collection is not here any more."))];
    const all = c.entries.map((u) => byUid.get(u)).filter(Boolean);
    let items = all.filter((i) => matches(i, query));
    if (f.status) items = items.filter((i) => (f.status === "none" ? !i.status : i.status === f.status));
    if (f.server) items = items.filter(onServer);
    const more = h("button", { type: "button", class: "icon-btn", title: t("More"), "aria-label": t("More"), onclick: (e) => cd.menu(e.currentTarget, ownEntries(c), { label: t("More") }) }, icon("ellipsis"));
    const head = h("div", { class: "plk-coll-head" }, collectionArt(c),
      h("div", { class: "plk-coll-text" }, h("span", { class: "plk-coll-kind" }, c.rules ? t("Smart collection") : t("Collection")),
        h("div", { class: "plk-coll-title" }, h("h1", {}, c.name), more),
        h("span", { class: "plk-card-sub" }, [tn("%(num)s entry", "%(num)s entries", all.length), c.rules ? t("fills itself") : ""].filter(Boolean).join(" · ")),
        c.description ? h("p", { class: "plk-coll-about" }, c.description) : null));
    if (!items.length) return [head, empty(query || f.status || f.server ? t("Nothing matches.") : c.rules ? t("No entry fits the rules yet.") : (window.matchMedia("(max-width: 720px)").matches ? t("Nothing here yet. Add entries from their ⋯ menu.") : t("Nothing here yet. Add entries from their ⋯ menu, or drag them onto the collection in the sidebar.")))];
    return [head, ...grouped(items, "collection:" + c.uid, shows("c:" + c.uid))];
  }
  function series(r) {
    const items = lib.items.filter((i) => i.series === r.arg && matches(i, query))
      .sort((a, b) => (parseFloat(a.volume) || 0) - (parseFloat(b.volume) || 0) || a.title.localeCompare(b.title));
    return [heading(r.arg, h("span", { class: "plk-card-sub" }, tn("%(num)s volume", "%(num)s volumes", items.length))),
      grid(items, (i) => card(i, { sub: (x) => (progress(x) ? progress(x).text : x.volume ? t("Volume %(n)s", { n: x.volume }) : x.year) }))];
  }
