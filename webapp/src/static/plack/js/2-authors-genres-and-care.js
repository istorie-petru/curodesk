
  // ---- Authors and Genres: pages of their own, as Sound's Artists and Genres (István 2026-12-17) ----
  const initial = (name) => (name.trim()[0] || "?").toUpperCase();
  // A person is a circle, as an artist is in Curosound (István 2026-12-26): the server keeps no picture of a person, so the circle
  // is cropped from the cover of their best rated entry (else their newest), toward its top; with no cover, their initials on a tint.
  const initials = (name) => name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).filter((c) => /\p{L}/u.test(c)).slice(0, 2).join("").toUpperCase() || initial(name);
  const faceOf = (name) => [...byUid.values()].filter((i) => (i.authors || []).includes(name) && i.cover)
    .sort((x, y) => (y.score ?? -1) - (x.score ?? -1) || String(y.added_at || "").localeCompare(String(x.added_at || "")))[0];
  // A person with one entry gets no page while Curotrack's Settings say so (István 2026-12-26, as Curosound's one-song
  // artists): no place among the people, and their name stays plain text. Counted over the whole library, once per load.
  let heldFor = null, held = new Map();
  const heldBy = (name) => {
    if (heldFor !== byUid) {
      heldFor = byUid;
      held = new Map();
      byUid.forEach((i) => new Set(i.authors || []).forEach((n) => held.set(n, (held.get(n) || 0) + 1)));
    }
    return held.get(name) || 0;
  };
  const hasPage = (name) => lib.one_entry_pages !== false || heldBy(name) > 1;
  const personLink = (name, attrs = {}) => (hasPage(name) ? h("a", { href: "#/author/" + encodeURIComponent(name), ...attrs }, name) : h("span", {}, name));
  // A person's own picture (István 2026-12-27, as Curosound's artists): set from their page's ⋯ or a right click on them, and shown
  // wherever their name has a face. Names match whatever their case, as the server keeps one picture per name.
  let picturesFor = null, pictures = new Map();
  const ownPicture = (name) => {
    if (picturesFor !== lib) {
      picturesFor = lib;
      pictures = new Map(Object.entries(lib.people_pictures || {}).map(([n, at]) => [n.toLocaleLowerCase(), at]));
    }
    return pictures.get(String(name).toLocaleLowerCase()) || "";
  };
  const pictureSrc = (name, size, at) => "/api/v1/media/people/picture?" + new URLSearchParams({ name, size, v: at });
  function face(name, size) {
    const best = faceOf(name), own = ownPicture(name), box = h("span", { class: "plk-face " + tintOf(name) + (size ? " is-" + size : "") + (own ? " is-own" : ""), "aria-hidden": "true" });
    if (own) {
      const img = h("img", { src: pictureSrc(name, size === "big" ? 240 : size === "small" ? 64 : 200, own), alt: "", loading: "lazy", decoding: "async" });
      img.addEventListener("error", () => img.replaceWith(h("span", {}, initials(name))));
      box.append(img);
    } else if (best) {
      const img = h("img", { src: `/api/v1/media/items/${encodeURIComponent(best.uid)}/cover?size=300&v=${encodeURIComponent(best.cover)}`, alt: "", loading: "lazy", decoding: "async" });
      img.addEventListener("error", () => img.replaceWith(h("span", {}, initials(name))));
      box.append(img);
    } else box.append(h("span", {}, initials(name)));
    return box;
  }
  async function savePersonPicture(name, file) {
    const form = new FormData();
    form.append("name", name);
    form.append("file", file, "picture.png");
    try {
      await call("mediaSetPersonPicture", undefined, form);
      cd.toast(t("Picture saved"), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }
  async function removePersonPicture(name) {
    const form = new FormData();
    form.append("name", name);
    try {
      await call("mediaSetPersonPicture", undefined, form);
      cd.toast(t("Picture removed"), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }
  // The person's ⋯ (their page's title) and right click on them anywhere they stand as a circle.
  const personEntries = (name) => pictureEntries("picture", "square", (file) => savePersonPicture(name, file), ownPicture(name) ? () => removePersonPicture(name) : null);
  const tintOf = (name) => "plk-tint-" + ([...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 4);
  function counted(key) {
    const count = new Map();
    ofKind(lib.items).forEach((i) => (i[key] || []).forEach((n) => count.set(n, (count.get(n) || 0) + 1)));
    return [...count].filter(([n]) => !query || fold(n).includes(fold(query.trim()))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  function authors() {
    const every = counted("authors"), all = every.filter(([n]) => hasPage(n));
    if (!all.length) return [empty(query ? t("Nothing matches.") : every.length ? t("Only people with more than one entry get a page. Tracker's Settings can give everyone one.") : t("No authors yet. They come with the entries you add."))];
    return [heading(t("Authors")), h("div", { class: "plk-people" }, all.map(([n, c]) => h("a", { class: "plk-person", href: "#/author/" + encodeURIComponent(n) },
      face(n), h("span", { class: "plk-person-name" }, n), h("small", {}, tn("%(num)s entry", "%(num)s entries", c)))))];
  }
  function author(r) {
    const name = r.arg;
    const mine = order(lib.items.filter((i) => i.authors.includes(name) && matches(i, query)), "year");
    const done = mine.filter((i) => i.status === "finished").length;
    const genres = counted("genres").length ? [...new Set(mine.flatMap((i) => i.genres || []))].slice(0, 4) : [];
    const more = h("button", { type: "button", class: "icon-btn", title: t("More"), "aria-label": t("More"), "aria-haspopup": "menu", onclick: (e) => cd.menu(e.currentTarget, personEntries(name, e.currentTarget), { label: t("More") }) }, icon("ellipsis"));
    const head = h("div", { class: "plk-person-head", "data-person": name }, face(name, "big"),
      h("div", {}, h("div", { class: "plk-coll-title" }, h("h1", {}, name), more), h("span", { class: "plk-card-sub" }, [tn("%(num)s in your library", "%(num)s in your library", mine.length), done ? t("%(n)s finished", { n: done }) : "", genres.join(", ")].filter(Boolean).join(" · "))));
    const parts = [head, h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("h2", {}, t("In your library"))), grid(mine, (i) => card(i, { pill: true })))];
    if (mine.some((i) => typeOf(i.type) === "book")) {
      const out = h("section", { class: "plk-shelf" }, h("div", { class: "plk-sec" }, h("h2", {}, t("More by %(a)s", { a: name }))), h("p", { class: "plk-note" }, t("Searching…")));
      parts.push(out);
      const mark = ++turn;
      call("mediaAuthor", { name }).then((found) => {
        if (mark !== turn) return;
        const more = found.items.filter((x) => !x.in_library);
        out.replaceChildren(out.firstChild, more.length ? h("div", { class: "plk-row" }, more.map((x) => foundCard(x, "book"))) : h("p", { class: "plk-note" }, found.note ? t(found.note) : t("Nothing more found.")));
      }).catch(() => { if (mark === turn) out.replaceChildren(out.firstChild, h("p", { class: "plk-note" }, t("The sources could not be reached. Try again in a moment."))); });
    }
    return parts;
  }
  // ---- Library care, as Sound's (István 2026-12-21): Review, Details, Files and History in the header; Review gathers what
  // waits for a yes, the whole-library run writes what is sure by itself (one Undo) and keeps the rest here; static/care/review.js
  // goes through the proposals one at a time.
  const CARE_TABS = [["Review", [""]], ["Details", ["missing", "authors", "articles"]], ["Files", ["duplicates", "seasons", "files"]], ["History", ["history"]]];
  const CARE_NAMES = { "": "Review", missing: "Missing details", authors: "Authors", articles: "Short books", duplicates: "Duplicates", seasons: "Seasons to join", files: "Book files", history: "History" };
  const CARE_OPS = { missing: "mediaCareMissing", authors: "mediaCareAuthors", articles: "mediaCareArticles", duplicates: "mediaCareDuplicates", seasons: "mediaJoinableSeasons", files: "mediaCareFiles", history: "mediaCareHistory" };
  const careKept = new Map();
  let careJob = null, careFollowing = false, careAskedHere = false;  // careAskedHere: this page started the run it follows
  const careContext = document.querySelector("[data-plk-context]");
  // Kept on this device too (István 2026-12-21: local refresh, fast, caching): a list shows at once as it was last time, the
  // server's answer replaces it quietly when it differs, and a decision changes the row in place.
  const CARE_STORE = "plk-care:";
  const careCached = (section) => { if (careKept.has(section)) return careKept.get(section); try { const v = JSON.parse(localStorage.getItem(CARE_STORE + section) || "null"); if (v) careKept.set(section, v); return v; } catch (e) { return null; } };
  const careKeep = (section, value) => { careKept.set(section, value); try { localStorage.setItem(CARE_STORE + section, JSON.stringify(value)); } catch (e) { /* full or blocked */ } };
  let seasonsChecking = false;
  let articlesRule = { on: false, pages: 60 };  // Library care's page rule for articles (articles.py), as the server last said  // AniList is being asked which entries are seasons of one show (seasons_links); the list comes again
  async function careList(section) {
    const answer = section ? await call(CARE_OPS[section]) : null;
    const got = section ? (section === "seasons" ? answer.groups : answer.items) : await call("mediaCareOverview");
    if (section === "seasons") seasonsChecking = !!answer.checking;
    if (section === "articles") articlesRule = answer.rule;
    careKeep(section, got);
    return got;
  }
  // The header while Library care shows: one picker for every view where Books, Comics and Shows are, and the view's
  // action (✦ looks up what the view lists) as Sound has them.
  function careHeader(key) {
    document.body.classList.toggle("plk-in-care", key !== null);
    if (!careContext) return;
    if (key === null) { careContext.replaceChildren(); return; }
    const go = (k) => { location.hash = k ? "#/care/" + k : "#/care"; };
    const ICONS = { "": "eye", missing: "file-question-mark", authors: "user", articles: "file-text", duplicates: "copy", seasons: "tv", files: "folder-tree", history: "rotate-ccw" };
    const entries = (list) => list.map((k) => ({ label: t(CARE_NAMES[k]), onSelect: () => go(k), icon: ICONS[k], checked: k === key }));
    const picker = (cls, list) => {
      const b = h("button", { type: "button", class: "btn ghost btn-sm plk-care-pick " + cls, "aria-haspopup": "true", "aria-label": t("View: %(n)s", { n: t(CARE_NAMES[key]) }),
        onclick: () => cd.menu(b, list(), { label: t("Library care") }) }, h("span", {}, t(CARE_NAMES[key])), icon("chevron-down"));
      return b;
    };
    const round = (label, name, work) => h("button", { type: "button", class: "icon-btn plk-round", title: label, "aria-label": label, onclick: work }, icon(name));
    // One picker for every view, no tabs (István 2026-12-22): the tabs only group its list.
    careContext.replaceChildren(...[
      picker("plk-pick-all", () => CARE_TABS.flatMap(([, list], i) => [...(i ? [null] : []), ...entries(list)])),
      key === "" ? round(t("Tidy the whole library"), "wand-sparkles", () => careRun()) : null,
      key === "missing" ? round(t("Look these up online"), "wand-sparkles", () => careRun(careShown())) : null,
      key === "duplicates" ? round(t("What counts as a double"), "sliders-horizontal", () => doublesWindow()) : null,
      key === "articles" ? round(t("Articles by pages"), "sliders-horizontal", () => articlesWindow()) : null,
      // Going through Review one at a time, and resolving all of it, are here and not in the body (István 2027-01-02); Resolve
      // all stands in every view.
      key === "" ? round(t("Review one by one"), "layers", () => reviewOneByOne()) : null,
      round(t("Resolve all"), "check-check", () => resolveAll())].filter(Boolean));
  }
  let careShown = () => [];
  // What counts as a double, as Sound's "What counts as a copy": the same title always, then each of these unless turned off.
  async function doublesWindow() {
    let rule;
    try { rule = (await call("mediaCareDuplicates")).rule; } catch (e) { failed(); return; }
    const row = (key, text, hint) => {
      const input = cd("switch", { checked: rule[key], label: text, onchange: async () => {
        try { rule = await call("mediaCareDoublesRule", undefined, { [key]: input.checked }); careKept.clear(); again(); } catch (e) { input.checked = !input.checked; failed(); }
      } });
      return setRow(key === "kind" ? "layers" : key === "author" ? "user" : "book-copy", text, hint, input);
    };
    cd.window({ title: t("What counts as a double"), kind: "view", body: [h("p", { class: "plk-note" }, t("Entries with the same title, and:")),
      h("div", { class: "card" }, row("kind", t("The same kind"), t("A book and a film of one title are not doubles")),
        row("author", t("A shared author"), t("Two people's books of one title are not doubles")),
        row("volume", t("The same volume"), t("Volumes of one series are not doubles")))] });
  }
  // Articles by pages (Curo 7, István 2027-01-02), off by default: a dropped PDF shorter than the limit becomes an article, and the
  // books already held that are that short are listed here to move with one Undo. A kind set by hand is never listed.
  const ARTICLE_LIMITS = [10, 20, 30, 40, 50, 60, 80, 100, 150];
  async function articlesWindow() {
    try { articlesRule = (await call("mediaCareArticles")).rule; } catch (e) { failed(); return; }
    const save = async (body) => { try { articlesRule = await call("mediaCareArticlesRule", undefined, body); careKept.delete("articles"); again(); return true; } catch (e) { failed(); return false; } };
    const input = cd("switch", { checked: articlesRule.on, label: t("Short books are articles"), onchange: async () => { if (!(await save({ on: input.checked }))) input.checked = !input.checked; } });
    const limitName = (n) => tn("Under %(num)s page", "Under %(num)s pages", n);
    const limit = h("button", { type: "button", class: "btn plk-select", "aria-haspopup": "true", onclick: (e) => cd.menu(e.currentTarget, ARTICLE_LIMITS.map((n) => ({ label: limitName(n), checked: n === articlesRule.pages,
      onSelect: async () => { if (await save({ pages: n })) limit.firstChild.textContent = limitName(n); } })), { label: t("Page limit") }) }, h("span", {}, limitName(articlesRule.pages)), icon("chevron-down"));
    cd.window({ title: t("Articles by pages"), kind: "view", body: [h("div", { class: "card" },
      setRow("file-text", t("Short books are articles"), t("A PDF added from now on, and the books listed here"), input),
      setRow("hash", t("Page limit"), t("Counted by the reader, or read from the PDF"), limit))] });
  }
  async function makeArticles(rows, kind) {
    try {
      const got = await call("mediaCareMakeArticles", undefined, { uids: rows.map((x) => x.uid), kind: kind || "article-journal" });
      undoToast(kind === "book" ? t("Kept as books") : tn("%(num)s entry moved to Articles", "%(num)s entries moved to Articles", got.moved), got.change_uid);
      careKept.delete("articles");
      again();
    } catch (e) { failed(); }
  }
  function care(r) {
    const key = r.arg in CARE_NAMES ? r.arg : "";
    careHeader(key);
    const body = h("div", { class: "plk-care-body" });  // filled from the kept copy at once, else when the answer comes
    const mark = ++turn;
    let shown = null;
    const paint = (items) => { shown = JSON.stringify(items); body.replaceChildren(...(key === "" ? careReview(items) : careSection(key, items))); };
    const kept = careCached(key);
    if (kept) paint(kept);
    careList(key).then((items) => { if (mark === turn && JSON.stringify(items) !== shown) paint(items); })
      .catch(() => { if (mark === turn && !kept) body.replaceChildren(h("p", { class: "plk-note" }, t("That did not work. Please try again."))); });
    return [body];
  }
  // After a change: the page asks again quietly (what is on screen stays until the answer differs); covers and details
  // of the library follow in the background.
  const again = () => { if (route().name === "care") render(); load().then(() => { if (route().name !== "care") render(); }); };
  async function careDo(operation, body, done, params) {
    try { const got = await call(operation, params, body); if (done) done(got); again(); } catch (e) { failed(); }
  }
  const undoCare = (change, done) => careDo("mediaCareUndo", undefined, done, { change });
  const undoToast = (text, change) => cd.toast(text, { actionLabel: change ? t("Undo") : undefined, onAction: change ? () => undoCare(change) : undefined });

  // ---- the run: on the server, followed here and in the bell
  async function careRun(uids) {
    const whole = !uids;
    if (!whole && !uids.length) { cd.toast(t("Nothing here to look up")); return; }
    const ok = await cd.confirm(whole
      ? t("Tidy the whole library? Sure matches are written at once, the rest wait in Review. One Undo takes it all back.")
      : tn("Look up %(num)s entry? A sure match fills its empty details, the rest wait in Review.", "Look up %(num)s entries? Sure matches fill their empty details, the rest wait in Review.", uids.length),
      { confirmLabel: whole ? t("Tidy") : t("Look up") });
    if (!ok) return;
    try { careJob = await call("mediaCareRun", undefined, whole ? {} : { uids }); } catch (e) { failed(); return; }
    careAskedHere = true;
    careFollow();
    if (route().name === "care") render();
  }
  async function careFollow() {
    if (careFollowing) return;
    careFollowing = true;
    try {
      careJob = await call("mediaCareJob");
      while (careJob.running) {
        paintRun();
        await new Promise((resolve) => setTimeout(resolve, 1500));
        careJob = await call("mediaCareJob").catch(() => careJob);
      }
      // The end of a run is told only to the page that asked for it (István 2026-12-30: "Nothing was sure enough to write"
      // came on pages where he had asked for nothing; a run started by the connector, an import or another tab ends in the bell's
      // Processes). Even then it comes to the corner only when it wrote something or something waits; else it is quiet.
      if (careAskedHere && careJob.message && careJob.total !== undefined && careFollowing === true && careJob.name) {
        const history = await call("mediaCareHistory").catch(() => ({ items: [] }));
        const last = history.items.find((c) => !c.undone_at && !c.undoes);
        const change = last && last.summary.startsWith("Library tidied") && !last.summary.endsWith("nothing written") ? last.uid : "";
        if (change || /Review|skipped|stopped/.test(careJob.message)) undoToast(careJob.message, change);
        else cd.toast(careJob.message, { level: "quiet" });
      }
    } finally { careFollowing = false; careAskedHere = false; }
    if (route().name === "care") again();
  }
  // While the run goes: one thin line under the header with its count and Stop (the bell has it too).
  function runLine() {
    const job = careJob && careJob.running ? careJob : null;
    if (!job) return h("div", { "data-plk-run": "", hidden: true });
    const share = job.total ? Math.round((job.done / job.total) * 100) : 0;
    return h("div", { class: "plk-runline", "data-plk-run": "" }, h("span", {}, t(job.name) + (job.total ? " · " + t("%(a)s of %(b)s", { a: job.done, b: job.total }) : "") + (job.note ? " · " + job.note : "")),
      h("span", { class: "plk-runline-bar" }, styled(h("i"), { width: share + "%" })));
  }
  function paintRun() {
    const now = document.querySelector("[data-plk-run]");
    if (now) now.replaceWith(runLine());
  }

  // ---- Review: figures, the proposals with their own Skip and Apply, and what else is worth a look
  const coverSrc = (uid) => { const i = lib.items.find((x) => x.uid === uid); return i && i.cover ? `/api/v1/media/items/${encodeURIComponent(uid)}/cover?size=300&v=${encodeURIComponent(i.cover)}` : ""; };
  const sourceCover = (url) => (url ? "/api/v1/media/browse/cover?u=" + encodeURIComponent(url) : "");
  const FIELD = { authors: "Authors", year: "Year", publisher: "Publisher", isbn: "ISBN", summary: "Description", genres: "Genres", cover_url: "Cover" };
  const quote = (s) => "“" + s + "”";
  // The first words of the entry's book, read from the file (a scan's OCR copy too), with the title they suggest
  // (István 2026-12-22): shown under a proposal and on an entry's page, so a file with a name like "scan_0042" can be named.
  function firstWords(uid, title, hasAuthors) {
    const box = h("div", { class: "cr-from-book" });
    call("mediaCareFirstWords", { uid }).then((got) => {
      if (!got.words && !got.title) return;
      const use = got.title && fold(got.title) !== fold(title || "")
        ? h("button", { type: "button", class: "btn btn-sm ghost", onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await call("mediaDetails", { uid }, { title: got.title }); cd.toast(t("Title changed to %(a)s", { a: quote(got.title) }), { level: "quiet" }); load(); } catch (err) { failed(); }
        } }, t("Use %(a)s as the title", { a: quote(got.title) })) : null;
      const author = !hasAuthors && got.authors.length
        ? h("button", { type: "button", class: "btn btn-sm ghost", onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { await call("mediaDetails", { uid }, { authors: got.authors }); cd.toast(t("Author set to %(a)s", { a: got.authors.join(", ") }), { level: "quiet" }); load(); } catch (err) { failed(); }
        } }, t("Use %(a)s as the author", { a: got.authors.join(", ") })) : null;
      box.replaceChildren(...[h("div", { class: "cr-words-head" }, h("span", {}, got.read_from === "ocr" ? t("From the book (its OCR copy)") : t("From the book")), h("span", { class: "spacer" }), use, author),
        got.words ? h("p", { class: "cr-words" }, got.words + "…") : null].filter(Boolean));
    }).catch(() => {});
    return box;
  }
  // What each kind of proposal says, does on Apply and Skip, and shows when gone through one at a time.
  function careItem(p) {
    const skip = () => call("mediaCareSkip", undefined, { keys: [p.key] });
    if (p.kind === "authors") {
      const keep = p.names[0].name, all = p.names.map((n) => n.name);
      const entries = p.names.reduce((n, x) => n + x.entries, 0);
      return { key: p.key, icon: "user", title: t("Write %(a)s as %(b)s", { a: all.slice(1).map(quote).join(", "), b: quote(keep) }),
        sub: (p.sure ? t("One author, spelled differently") : t("Probably one author, written %(n)s ways", { n: all.length })) + " · " + tn("%(num)s entry", "%(num)s entries", entries),
        rows: p.names.map((n, i) => ({ label: i ? t("Spelling") : t("Kept"), now: n.name + " · " + tn("%(num)s entry", "%(num)s entries", n.entries), found: i ? keep : keep, edit: i ? undefined : "into" })),
        short: { mark: "user", title: all.slice(1).join(", ") + " → " + keep, adds: [tn("%(num)s entry", "%(num)s entries", entries)] },
        applyLabel: t("Merge"),
        apply: async (_, typed) => { const into = (typed && typed.into) || keep; const got = await call("mediaCareMerge", undefined, { names: all, into }); undoToast(t("Merged into %(a)s", { a: into }), got.change); },
        resolve: () => call("mediaCareMerge", undefined, { names: all, into: keep }), skip };
    }
    if (p.kind === "seasons") {
      const picked = new Set(p.seasons.map((x) => x.uid));
      const films = p.seasons.filter((x) => x.kind === "film").length, later = p.seasons.length - films;
      return { key: p.key, icon: "tv", title: p.show.title,
        sub: [later ? tn("%(num)s entry looks like a later season", "%(num)s entries look like later seasons", later) : "",
          films ? tn("%(num)s film of this show", "%(num)s films of this show", films) : ""].filter(Boolean).join(" · "),
        why: t("Each one becomes a season of this show, or one of its films, with its status, episodes, rating and dates; its collections and notes follow, and the entry itself goes."),
        short: { thumb: coverSrc(p.show.uid), title: p.show.title, sub: p.seasons.map((x) => x.title).join(", "),
          adds: [tn("%(num)s season", "%(num)s seasons", later + 1), films ? tn("%(num)s film", "%(num)s films", films) : ""].filter(Boolean) },
        body: () => h("div", { class: "cr-choices" }, p.seasons.map((x) => h("label", { class: "cr-choice" },
          h("input", { type: "checkbox", checked: true, onchange: (e) => { if (e.target.checked) picked.add(x.uid); else picked.delete(x.uid); } }),
          h("span", {}, h("span", {}, x.title), h("small", {}, [x.kind === "film" ? t("Film") : "", x.year, x.kind !== "film" && x.episodes ? tn("%(num)s episode", "%(num)s episodes", x.episodes) : "",
            x.status ? t(NEUTRAL[x.status] || x.status) : t("No status")].filter(Boolean).join(" · ")))))),
        applyLabel: t("Join"),
        apply: async () => {
          if (!picked.size) throw new Error(t("Pick at least one entry"));
          const got = await call("mediaJoinSeasons", { uid: p.show.uid }, { uids: [...picked] });
          seasonsJoined(p.show.uid, [...picked], got);
        },
        resolve: () => call("mediaJoinSeasons", { uid: p.show.uid }, { uids: p.seasons.map((x) => x.uid) }),
        skip, skipLabel: t("Not its seasons") };
    }
    if (p.kind === "duplicate") {
      const e0 = p.entries[0], group = "keep-" + Math.random().toString(36).slice(2);
      let keep = (p.entries.find((e) => e.files) || e0).uid;
      return { key: p.key, icon: "copy", title: e0.title + (e0.authors.length ? " · " + e0.authors.join(", ") : ""),
        sub: tn("%(num)s entry looks doubled", "%(num)s entries look doubled", p.entries.length),
        why: t("The one kept takes over the others' status, dates, rating, highlights and collections, and any detail it lacks. The others are deleted; their files go to the Bin."),
        short: { thumb: coverSrc(e0.uid), title: e0.title, sub: e0.authors.join(", "), adds: [tn("%(num)s copy", "%(num)s copies", p.entries.length)] },
        body: () => h("div", { class: "cr-choices" }, p.entries.map((e) => h("label", { class: "cr-choice" },
          h("input", { type: "radio", name: group, checked: e.uid === keep, onchange: () => { keep = e.uid; } }),
          h("span", {}, h("span", {}, e.title), h("small", {}, [kindName(e.type), e.year, e.authors.join(", "), e.status ? t(NEUTRAL[e.status] || e.status) : t("No status"), e.files ? tn("%(num)s file", "%(num)s files", e.files) : t("No file")].filter(Boolean).join(" · ")))))),
        applyLabel: t("Keep it, delete the others"),
        apply: async () => {
          const ok = await cd.confirm(t("Delete the other entries? Their files go to the Bin, where you can put them back."), { confirmLabel: t("Keep it, delete the others"), danger: true });
          if (!ok) throw new Error(t("Nothing was deleted"));
          const got = await call("mediaCareMergeDoubles", undefined, { keep, others: p.entries.map((e) => e.uid).filter((u) => u !== keep) });
          cd.toast(tn("%(num)s double merged into the one kept", "%(num)s doubles merged into the one kept", got.merged), { level: "quiet" });
        },
        resolve: () => call("mediaCareMergeDoubles", undefined, { keep: (p.entries.find((e) => e.files) || e0).uid, others: p.entries.map((e) => e.uid).filter((u) => u !== (p.entries.find((e) => e.files) || e0).uid) }),
        skip, skipLabel: t("Not doubles") };
    }
    const names = Object.keys(p.fields).filter((k) => p.fields[k] !== "" && !(Array.isArray(p.fields[k]) && !p.fields[k].length));
    const show = (k, v) => (k === "genres" ? (v || []).map((g) => t(g)) : k === "summary" ? String(v || "") : v);
    return { key: p.key, uid: p.uid, icon: "search", title: p.title + (p.match && p.match !== p.title ? " · " + t("found as %(a)s", { a: quote(p.match) }) : ""),
      sub: [kindName(p.type), p.year, p.authors.join(", "), p.source].filter(Boolean).join(" · ") + " · " + t("would fill %(what)s", { what: names.map((k) => t(FIELD[k] || k)).join(", ") }),
      why: p.why ? t(p.why) : "",
      short: { thumb: names.includes("cover_url") ? sourceCover(p.fields.cover_url) : p.cover ? coverSrc(p.uid) : "", title: p.title, sub: p.authors.join(", "),
        adds: names.map((k) => (k === "cover_url" ? t("Cover") : k === "summary" ? t("Description") : k === "isbn" ? "ISBN" : [].concat(show(k, p.fields[k])).join(", "))) },
      picture: names.includes("cover_url") ? { now: p.cover ? coverSrc(p.uid) : "", found: sourceCover(p.fields.cover_url) } : null,
      rows: names.filter((k) => k !== "cover_url").map((k) => ({ label: t(FIELD[k] || k), name: k, edit: true, long: k === "summary", now: show(k, p.now ? p.now[k] : ""), found: show(k, p.fields[k]) })).concat(names.includes("cover_url") ? [{ label: t("Cover"), name: "cover_url", now: p.cover ? t("Has one") : "", found: t("The one found") }] : []),
      more: [{ label: t("Keep my own details"), icon: "lock", onSelect: async () => { await call("mediaCareOwn", undefined, { uids: [p.uid] }); cd.toast(t("Lookups leave this entry alone")); return true; } }],
      body: () => firstWords(p.uid, p.title, p.authors.length > 0),
      apply: async (picked, typed) => {
        const got = await call("mediaCareApply", undefined, { picks: [{ uid: p.uid, fields: picked || names, values: typed && Object.keys(typed).length ? typed : undefined }] });
        undoToast(tn("Details written to %(num)s entry", "Details written to %(num)s entries", got.applied), got.change);
      }, pick: { uid: p.uid, fields: names }, skip };
  }
  // Proposals as plain rows (Review kept calm, István 2026-12-21): a row opens the one-at-a-time window, a right click applies or skips.
  // A row leaves at once after its answer and the kept copy forgets it, so coming back shows no stale row.
  function quietList(items, title, section) {
    const oneByOne = (start) => cdCareReview.open({ title, items, start, onDone: (n) => { if (n) again(); } });
    const drop = (key) => {
      const kept = careKept.get(section);
      if (!kept) return;
      careKeep(section, section === "" ? { ...kept, proposals: kept.proposals.filter((p) => p.key !== key) } : kept.filter((g) => careKey(section, g) !== key));
    };
    const act = async (p, row, work) => {
      row.classList.add("is-leaving");
      try { await work(); drop(p.key); row.remove(); again(); } catch (e) { row.classList.remove("is-leaving"); failed(); }
    };
    // No buttons in the body (István 2027-01-02): a click goes through them one at a time from this row (its window has Apply and
    // Skip), a right click applies or skips it at once.
    return h("div", { class: "plk-quiet-list" }, items.map((p, i) => {
      const direct = p.apply && !p.body && (p.rows || []).every((r) => !r.name);
      const row = h("div", { class: "plk-quiet-row", tabindex: "0", role: "button", title: t("Review one by one"), onclick: () => oneByOne(i), onkeydown: (e) => { if (e.key === "Enter" && e.target === row) oneByOne(i); } },
        ...(() => {
          const q = p.short || { title: p.title, sub: p.sub, adds: [] };
          return [q.thumb ? h("img", { class: "plk-quiet-thumb", src: q.thumb, alt: "", loading: "lazy" }) : h("span", { class: "plk-quiet-thumb" }, icon(q.mark || "book")),
            h("span", { class: "plk-quiet-text" }, h("span", { class: "plk-quiet-title" }, q.title), q.sub ? h("span", { class: "plk-quiet-sub" }, q.sub) : null),
            h("span", { class: "plk-quiet-adds" }, (q.adds || []).map((a) => h("span", { class: "plk-quiet-add" }, a)))];
        })());
      cd.contextMenu(row, () => ({ entries: [
        { label: t("Review one by one"), icon: "layers", onSelect: () => oneByOne(i) },
        ...(direct || p.resolve || p.pick ? [{ label: p.applyLabel || t("Apply"), icon: "check", onSelect: () => act(p, row, direct ? p.apply : () => resolveOne(p)) }] : []),
        { label: p.skipLabel || t("Skip"), icon: "x", onSelect: () => act(p, row, p.skip) }] }));
      return row;
    }));
  }
  // One proposal as Resolve all takes it: what it found, as found (a double keeps the copy with a file, seasons join all).
  const resolveOne = (p) => (p.pick ? call("mediaCareApply", undefined, { picks: [p.pick] }) : p.resolve());
  // Going through Review from the top bar: the proposals as the page last drew them, else as the server says now.
  async function reviewOneByOne() {
    let o = careCached("");
    try { if (!o) o = await careList(""); } catch (e) { failed(); return; }
    const items = o.proposals.map(careItem);
    if (!items.length) { cd.toast(t("Nothing waits for a yes."), { level: "quiet" }); return; }
    cdCareReview.open({ title: t("Review"), items, start: 0, onDone: (n) => { if (n) again(); } });
  }
  // Resolve all (István 2027-01-02), in every view of Library care: each proposal in Review takes what it found, as its Apply does
  // without a change: details found are written in one go (one Undo), spellings of an author merged, seasons joined, and of each
  // double the entry with a file is kept. History has each.
  let resolving = false;
  async function resolveAll() {
    if (resolving) return;
    let o;
    try { o = await careList(""); } catch (e) { failed(); return; }
    const items = o.proposals.map(careItem);
    if (!items.length) { cd.toast(t("Nothing waits for a yes."), { level: "quiet" }); return; }
    const doubles = o.proposals.filter((p) => p.kind === "duplicate").length;
    const ok = await cd.confirm(tn("Resolve %(num)s proposal? It takes what was found.", "Resolve all %(num)s proposals? Each takes what was found.", items.length)
      + (doubles ? " " + t("Of each double the entry with a file is kept and the others are deleted; their files go to the Bin.") : ""),
      { confirmLabel: t("Resolve all"), danger: !!doubles });
    if (!ok) return;
    resolving = true;
    let done = 0, missed = 0, change = "";
    const picks = items.filter((p) => p.pick), rest = items.filter((p) => !p.pick && p.resolve);
    const bar = cd.toast({ title: t("Resolving all"), message: t("%(a)s of %(b)s", { a: 0, b: items.length }), icon: "check-check", progress: 0, persistent: true });
    const step = () => bar.set({ title: t("Resolving all"), message: t("%(a)s of %(b)s", { a: done + missed, b: items.length }), icon: "check-check", progress: (done + missed) / items.length });
    try {
      if (picks.length) {
        try { const got = await call("mediaCareApply", undefined, { picks: picks.map((p) => p.pick) }); done += picks.length; change = got.change || ""; } catch (e) { missed += picks.length; }
        step();
      }
      for (const p of rest) {
        try { await p.resolve(); done++; } catch (e) { missed++; }
        step();
      }
    } finally { bar.dismiss(); resolving = false; }
    careKept.clear();
    undoToast(tn("%(num)s proposal resolved", "%(num)s proposals resolved", done) + (missed ? " · " + tn("%(num)s could not be", "%(num)s could not be", missed) : ""), rest.length ? "" : change);
    again();
  }
  const careKey = (section, g) => (section === "seasons" ? g.key : section === "authors" ? "authors:" + g.names.map((n) => n.name).sort().join("|") : "dup:" + g.entries.map((e) => e.uid).sort().join(","));
  // Review, kept calm (István 2026-12-21, "too crowded"): one line of where things stand, then the proposals as plain rows.
  function careReview(o) {
    const items = o.proposals.map(careItem);
    const files = o.files.new + o.files.gone + o.files.moved;
    const status = [t("%(a)s of %(b)s complete", { a: o.complete, b: o.total }),
      o.duplicates ? h("a", { href: "#/care/duplicates" }, tn("%(num)s doubled", "%(num)s doubled", o.duplicates)) : null,
      files ? h("a", { href: "#/care/files" }, tn("%(num)s book file to look at", "%(num)s book files to look at", files)) : null].filter(Boolean);
    return [
      runLine(),
      h("p", { class: "plk-quiet-status" }, ...status.flatMap((x, n) => (n ? [" · ", x] : [x]))),
      items.length ? quietList(items, t("Review"), "")
        : empty(t("Nothing waits for a yes.")),
      o.skipped ? h("button", { type: "button", class: "plk-quiet-link", onclick: () => careDo("mediaCareSkip", { keys: [], skip: false }) }, tn("Show %(num)s skipped", "Show %(num)s skipped", o.skipped)) : null,
    ].filter(Boolean);
  }
  // Sound's care table (static/care/table.js): the same ticks, bulk bar, phone layout and keys.
  const careTable = (o) => window.cdCareTable({ page: 200, ...o }, {
    openMenu: (anchor, rows) => cd.menu(anchor, careEntries(rows)), menuItems: (rows) => careEntries(rows), failed: (e) => cd.toast(e.message || t("Something went wrong"), { variant: "error" }) }).el;
  const careEntries = (rows) => rows.map((r) => (r ? { label: r[0], onSelect: r[1], icon: (r[2] || {}).icon } : null));
  const lacks = (x) => h("span", { class: "plk-lacks" }, x.lacks.map((l) => h("span", { class: "plk-lack" }, t(l))));
  // Files (plan step 9): books in Collections/Books with no entry, entries whose book is gone, folders not named after their details.
  function careFiles(items, none) {
    if (!items.length) return none(t("Every book has an entry, every entry's file is there, and every folder is named after its book."));
    const of = (k) => items.filter((x) => x.kind === k);
    const out = [];
    // Each row's own ⋯ (and right click): open the entry, and the same action the ticked rows get.
    const table = (rows, heads, cells, bulk) => careTable({ rows, cols: heads.map((n) => [t(n)]), cells, bulk, open: rows.some((x) => x.uid) ? (x) => x.uid && openItem(x.uid) : undefined,
      menu: bulk || rows.some((x) => x.uid) ? (x) => [x.uid ? [t("Open"), () => openItem(x.uid), { icon: "external-link" }] : null, ...(bulk || []).map(([label, name, work]) => [label, () => work([x]), { icon: name }])].filter(Boolean) : undefined });
    const fresh = of("new");
    if (fresh.length) out.push(h("h3", { class: "plk-sub-head" }, t("Books without an entry")),
      h("p", { class: "plk-note" }, t("Files in Collections/Books that Tracker does not list yet.")),
      table(fresh, ["Title", "Author", "Folder"], (x) => [x.title, x.authors.join(", "), x.path]),
      h("div", { class: "plk-care-bar" }, h("span", {}, tn("%(num)s book", "%(num)s books", fresh.length)),
        h("button", { type: "button", class: "btn btn-sm primary", onclick: () => careDo("mediaCareFilesAdd", undefined, () => cd.toast(t("Adding the books in the background, it can take a few minutes"))) }, icon("plus"), t("Add them"))));
    const moved = of("moved").map((x) => ({ ...x, key: x.book }));
    if (moved.length) {
      const tidy = (rows) => careDo("mediaCareFilesTidy", { books: rows.map((x) => x.key) },
        (g) => cd.toast(tn("%(num)s folder renamed", "%(num)s folders renamed", g.moved), { actionLabel: g.change ? t("Undo") : undefined, onAction: g.change ? () => undoCare(g.change) : undefined }));
      out.push(h("h3", { class: "plk-sub-head" }, t("Folders not named after their book")),
        h("p", { class: "plk-note" }, t("A folder you moved stays where you put it. Tick the ones to move to Author/Title; Undo is in History.")),
        table(moved, ["Title", "Folder now", "Details give"], (x) => [x.title, x.path, x.want], [[t("Name after the details"), "folder-input", tidy]]));
    }
    const gone = of("gone").map((x) => ({ ...x, key: x.edition }));
    if (gone.length) {
      const forget = async (rows) => {
        const ok = await cd.confirm(t("Keep these entries without a file? Their details, tracking and highlights stay; nothing on disk changes."), { confirmLabel: t("Keep without a file") });
        if (ok) careDo("mediaCareFilesForget", { editions: rows.map((x) => x.key) }, (g) => cd.toast(tn("%(num)s entry kept without a file", "%(num)s entries kept without a file", g.forgotten)));
      };
      out.push(h("h3", { class: "plk-sub-head" }, t("Entries whose file is gone")),
        h("p", { class: "plk-note" }, t("Put the file back in its folder, or keep the entry without one. Open an entry to delete it instead.")),
        table(gone, ["Title", "Author", "Folder"], (x) => [x.title, x.authors.join(", "), x.path || "—"], [[t("Keep without a file"), "file-x", forget]]));
    }
    return out;
  }
  function careSection(section, items) {
    const none = (text) => [empty(text)];
    const words = (...xs) => !query || fold(xs.join(" ")).includes(fold(query));
    if (section === "missing") {
      const shown = items.filter((x) => words(x.title, x.authors.join(" ")));
      if (!shown.length) return none(items.length ? t("Nothing matches.") : t("Every entry has an author, a year, a cover and genres."));
      careShown = () => shown.filter((x) => !x.own).map((x) => x.uid);
      return [careTable({ rows: shown, cols: [[t("Title"), "minmax(0,2fr)"], [t("Author")], [t("Kind"), "110px"], [t("Missing"), "minmax(0,1.4fr)"]],
        cells: (x) => [x.own ? h("span", { class: "explorer-item-title" }, x.title, h("span", { class: "plk-own", title: t("Lookups leave this entry alone") }, icon("lock"))) : x.title,
          x.authors.join(", "), kindName(x.type), lacks(x)],
        bulk: [[t("Look up"), "wand-sparkles", (rows) => careRun(rows.map((x) => x.uid))]], open: (x) => openItem(x.uid),
        menu: (x) => [[t("Open"), () => openItem(x.uid), { icon: "external-link" }],
          x.own ? null : [t("Look up online"), () => careRun([x.uid]), { icon: "wand-sparkles" }], null,
          [x.own ? t("Let lookups fill its details") : t("Keep my own details"), async () => { await ownDetails(x, !x.own); again(); }, { icon: x.own ? "lock-open" : "lock" }]].filter((e, i, all) => e || (i && all[i - 1])) })];
    }
    if (section === "seasons") {
      const list = items.filter((g) => words(g.show.title, ...g.seasons.map((x) => x.title))).map((g) => careItem({ ...g, kind: "seasons" }));
      const asking = seasonsChecking ? h("p", { class: "plk-note" }, t("Asking AniList which anime are seasons of one show…")) : null;
      if (seasonsChecking) setTimeout(() => { if (route().name === "care") again(); }, 6000);
      if (!list.length) return asking ? [asking] : none(t("No show has its seasons as entries of their own."));
      return [asking, quietList(list, t(CARE_NAMES[section]), section)].filter(Boolean);
    }
    if (section === "authors" || section === "duplicates") {
      const kind = section === "authors" ? "authors" : "duplicate";
      const list = items.filter((g) => (kind === "authors" ? words(...g.names.map((n) => n.name)) : words(g.entries[0].title)))
        .map((g) => careItem({ ...g, kind, key: careKey(section, g) }));
      if (!list.length) return none(kind === "authors" ? t("Every author is spelled one way.") : t("No entries look doubled."));
      return [quietList(list, t(CARE_NAMES[section]), section)];
    }
    if (section === "files") return careFiles(items, none);
    if (section === "articles") {
      if (!articlesRule.on) return [empty(t("Turn on Articles by pages to list the short books.")), h("p", { class: "plk-note" }, h("button", { type: "button", class: "btn btn-sm", onclick: () => articlesWindow() }, t("Articles by pages")))];
      const shown = items.filter((x) => words(x.title, x.authors.join(" ")));
      if (!shown.length) return none(items.length ? t("Nothing matches.") : tn("No book is under %(num)s page.", "No book is under %(num)s pages.", articlesRule.pages));
      return [careTable({ rows: shown, cols: [[t("Title"), "minmax(0,2fr)"], [t("Author")], [t("Pages"), "90px"]],
        cells: (x) => [x.title, x.authors.join(", "), String(x.pages)],
        bulk: [[t("Make articles"), "file-text", (rows) => makeArticles(rows)]], open: (x) => openItem(x.uid),
        menu: (x) => [[t("Open"), () => openItem(x.uid), { icon: "external-link" }], null,
          [t("Make it an article"), () => makeArticles([x]), { icon: "file-text" }],
          [t("Keep it a book"), async () => { try { await call("mediaDetails", { uid: x.uid }, { type: "book" }); careKept.delete("articles"); again(); } catch (e) { failed(); } }, { icon: "book" }]] })];
    }
    if (!items.length) return none(t("Nothing changed here in the last week."));
    return [h("div", { class: "card plk-proposals" }, items.map((c) => h("div", { class: "settings-field-row plk-hist" }, h("span", { class: "settings-field-label" }, c.summary, h("span", { class: "settings-field-hint" }, day(c.at) + (c.undone_at ? " · " + t("Undone") : ""))), h("span", { class: "spacer" }),
      !c.undone_at && !c.undoes ? h("button", { type: "button", class: "btn btn-sm", onclick: () => undoCare(c.uid, () => cd.toast(t("Undone"), { level: "quiet" })) }, icon("rotate-ccw"), t("Undo")) : null)))];
  }

  // ---- Curotrack's own settings (plan step 8), rows as in Curo's Settings: the genre list, the rating scale, the lookup sources ----
  const badge = (name) => h("span", { class: "settings-row-badge", "aria-hidden": "true" }, icon(name));
  const setRow = (name, text, hint, ...controls) => h("div", { class: "settings-field-row" }, badge(name),
    h("span", { class: "settings-field-label" }, text, hint ? h("span", { class: "settings-field-hint" }, hint) : null), h("span", { class: "spacer" }), ...controls);
  const setLink = (name, text, hint, href, onclick) => h(href ? "a" : "button", { class: "settings-field-row settings-link-row", href, type: href ? null : "button", onclick },
    badge(name), h("span", { class: "settings-field-label" }, text, hint ? h("span", { class: "settings-field-hint" }, hint) : null), h("span", { class: "spacer" }), icon("chevron-right"));
  const setGroup = (title, ...rows) => [h("div", { class: "section-row", role: "heading", "aria-level": "2" }, h("span", { class: "section-row-title" }, title)), h("div", { class: "card" }, ...rows)];
  async function saveSettings(body) {
    try { const got = await call("mediaSaveSettings", undefined, body); await load(); return got; } catch (e) { failed(); return null; }
  }
  function genreWindow(kept) {
    const text = h("textarea", { rows: 14, spellcheck: "false", "aria-label": t("Genres, one per line") });
    text.value = kept.genres.join("\n");
    const names = () => text.value.split("\n").map((n) => n.trim()).filter(Boolean);
    const count = h("p", { class: "plk-note", role: "status" });
    const recount = () => { count.textContent = tn("%(num)s genre", "%(num)s genres", new Set(names()).size); };
    text.addEventListener("input", recount);
    recount();
    const before = text.value;
    let saved = false;
    cd.window({ title: t("Genres"), kind: "action", className: "plk-genre-window", canClose: () => saved || text.value === before || cd.confirm(t("Discard your changes?"), { confirmLabel: t("Discard") }),
      menu: [{ label: t("Use the built-in list"), icon: "rotate-ccw", onSelect: () => { text.value = kept.built_in.join("\n"); recount(); } }],
      body: [h("label", { class: "field" }, h("span", {}, t("Genres, one per line. An entry keeps a genre that leaves the list.")), text), count], done: t("Save"), submit: async () => {
      if (!names().length) { cd.toast(t("Keep at least one genre")); return false; }
      const got = await saveSettings({ genres: names() });
      if (!got) return false;
      saved = true;
      cd.toast(tn("%(num)s genre in the list", "%(num)s genres in the list", got.genres.length), { level: "quiet" });
      render();
      return true;
    } });
    text.focus();
    text.setSelectionRange(0, 0);
    text.scrollTop = 0;
  }
  function settingsPage() {
    const body = h("div", { class: "plk-settings settings-stack" });
    const mark = ++turn;
    // Drawn from the settings kept at the last look, at once; a different answer from the server draws the page again.
    const SETTINGS = "cc-plack-settings";
    let before = null;
    try { before = JSON.parse(localStorage.getItem(SETTINGS) || "null"); } catch (e) { /* blocked */ }
    const asking = call("mediaSettings").then((got) => {
      const text = JSON.stringify(got);
      try { localStorage.setItem(SETTINGS, text); } catch (e) { /* full or blocked */ }
      if (before && text !== JSON.stringify(before) && mark === turn) render();
      return got;
    });
    if (before) asking.catch(() => {});  // drawn from what was kept: a failed look changes nothing
    (before ? Promise.resolve(before) : asking).then((kept) => {
      if (mark !== turn) return;
      const scaleName = (k) => t((kept.scales.find((x) => x.key === k) || kept.scales[0]).label);
      const scaleBtn = h("button", { type: "button", class: "btn plk-select", "aria-haspopup": "true", onclick: (e) => cd.menu(e.currentTarget, kept.scales.map((x) => ({ label: t(x.label), checked: x.key === kept.scale, onSelect: async () => { const got = await saveSettings({ scale: x.key }); if (got) { kept.scale = got.scale; scaleBtn.firstChild.textContent = scaleName(got.scale); } } })), { label: t("Rating scale") }) },
        h("span", {}, scaleName(kept.scale)), icon("chevron-down"));
      const onePages = cd("switch", { checked: kept.one_entry_pages !== false, label: t("Pages for one-entry people"), onchange: async () => { if (!(await saveSettings({ one_entry_pages: onePages.checked }))) onePages.checked = !onePages.checked; } });
      const sourceRow = (x) => {
        const input = cd("switch", { checked: x.on, label: x.name, onchange: async () => { if (!(await saveSettings({ source: { key: x.key, on: input.checked } }))) input.checked = !input.checked; } });
        return setRow("search", x.name, t(x.used_for) + (x.needs_key ? " · " + t("Needs a key, set in Curodesk") : ""), input);
      };
      body.replaceChildren(
        ...setGroup(t("Lists"),  // "Library" names the reading part since Curo 7 (MG-9)
          setLink("tags", t("Genres"), tn("%(num)s genre in the list entries pick from", "%(num)s genres in the list entries pick from", kept.genres.length), null, () => genreWindow(kept)),
          setRow("star", t("Rating scale"), t("How ratings are shown and picked; any rating can still be typed as 8/10 or 85%"), scaleBtn),
          setLink("sliders-horizontal", t("Rating criteria"), t("Story, Art and the rest, for each kind, with how heavy each is"), null, () => criteriaWindow()),
          setRow("user", t("Pages for one-entry people"), t("Off: people with only one entry get no page of their own"), onePages),
          setLink("wand-sparkles", t("Library care"), t("Missing details, authors, duplicates, files"), "#/care")),
        ...setGroup(t("Find details"), ...kept.sources.map(sourceRow)),
        ...setGroup(t("More"),
          setLink("settings", t("Tracker in Curodesk's settings"), t("Address, keys for the sources, the reader, word look-ups"), "/settings/web-apps/plack"),
          setLink("palette", t("Theme and mode"), t("Set once in Curodesk, the same in every app"), "/settings/appearance")));
    }).catch(() => { if (mark === turn) body.replaceChildren(h("p", { class: "plk-note" }, t("That did not work. Please try again."))); });
    return [heading(t("Settings")), body];
  }

  // ---- render ----
  // The same address drawn again (after Done, a save, a reload of the library) keeps the page's length and place; arriving at
  // an address puts back where it was left when Back, Forward or a reload brought it, else starts at the top (cd.keep).
  let drawnAt = null;
  function render() {
    if (!loaded) return;
    const again = drawnAt === location.hash;
    const drawHere = () => { draw(); drawnAt = location.hash; };  // a drawing may move the address (an old one) first
    if (again) return cd.keep.hold(drawHere);
    drawHere();
    return cd.keep.restore();
  }
  function draw() {
    let r = route();
    // Tracker has Home and collections (István 2026-12-26): the old Tracking, Library and Genres addresses, and the players', lead Home.
    if (["library", "tracking", "genres", "genre"].includes(r.name)) { history.replaceState(null, "", "#/"); r = route(); }
    // One place is lit, the deepest one you are in: a status or a kind alone, not its list too; an entry keeps its list lit;
    // Search and Settings light nothing in the places (the phone's bar lights Search).
    let lit = { found: "", author: "", authors: "" }[r.name] ?? (r.arg ? r.name + ":" + r.arg : r.name);
    // The collection you are in; an entry keeps the one you came from, or its kind's.
    if (r.name === "list" || r.name === "collection") cameFrom = lit;
    if (r.name === "item") { const it = byUid.get(r.arg); lit = cameFrom || (it ? "list:" + typeOf(it.type) : ""); }
    else if (r.name !== "list" && r.name !== "collection") cameFrom = "";
    document.querySelectorAll(".plk-nav a[data-nav], .plk-side-head a[data-nav]").forEach((a) => {
      if (a.dataset.nav === lit) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    document.querySelectorAll(".plk-tabbar a[data-nav]").forEach((a) => {
      const on = a.dataset.nav === lit.split(":")[0] || (a.dataset.nav === "search" && r.name === "search")
        || (a.dataset.nav === "collections" && /^(list|collection):/.test(lit));
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const pages = { home, search, list: listPage, series, collection, collections: collectionsPage, authors, author, care, settings: settingsPage, item: itemPage, found: foundPage };
    const draw = pages[r.name] || home;
    if (r.name !== "care") careHeader(null);
    view.replaceChildren(...draw(r).filter(Boolean));
    paintFilters();
  }

  // ---- an entry's page ----
  // An entry is a page of its own (István 2026-12-23, 5a, "AniList-Netflix style"): #/item/<uid>; Back returns where you were.
  function openItem(uid) {
    location.hash = "#/item/" + encodeURIComponent(uid);
  }
  function itemPage(r) {
    const box = h("div", { class: "plk-entry" });
    if (!byUid.has(r.arg)) return loaded ? [empty(t("This entry is not in your library any more."))] : [];
    open = { uid: r.arg };
    drawItem(r.arg, true, box);
    return [box];
  }
  // ---- the item: Curo's view rows (cd-inspector, István 2026-12-17) ----
  // A click edits a detail in place with Curo's own parts (day picker, menus), the row says Saving and then shows a
  // tick, and only the page is drawn again from memory: no reload, no jump.
  const FIELDS = { title: "Title", authors: "Authors", year: "Year", series: "Series", volume: "Volume", publisher: "Publisher", isbn: "ISBN",
    genres: "Genres", keywords: "Keywords", summary: "Description", started_on: "Started", finished_on: "Finished",
    type: "Kind", container_title: "Journal", issue: "Issue", pages: "Pages", doi: "DOI" };
  const PATCH = ["title", "authors", "year", "genres", "series", "volume", "publisher", "isbn", "keywords", "started_on", "finished_on", "type", "container_title", "issue", "pages", "doi"];
  // Books and Articles (Curo 7, István 2027-01-02): the one choice between them is made by hand here, and Library care's page rule
  // never moves it again (articles.py). Other kinds keep theirs.
  const PAPER_KINDS = [["book", "Book"], ["article-journal", "Article"]];
  const ARTICLE_KEYS = ["title", "type", "authors", "year", "container_title", "volume", "issue", "pages", "doi", "keywords", "summary"];
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : !!String(v || "").trim());
  // The item in memory takes what was saved, and the page is drawn again where it was.
  function refresh(uid, after) {
    const item = byUid.get(uid);
    if (item && after) PATCH.forEach((k) => { if (k in after) item[k] = after[k]; });
    if (route().name === "item") return;  // the entry's page keeps its rows; they show what was saved
    render();
  }
  async function saveDetail(uid, fields) {
    const after = await call("mediaDetails", { uid }, fields).catch(() => { throw new Error(t("That did not work. Please try again.")); });
    refresh(uid, after);
    return after;
  }
  async function track(item, body) {
    const got = await call("mediaMark", { uid: item.uid }, body).catch(() => { throw new Error(t("That did not work. Please try again.")); });
    if ("status" in body) item.status = body.status;
    // The server may move the status on a count (done of all = finished, a first one = current) and says what it keeps.
    if (got) ["status", "progress", "progress_total"].forEach((k) => { if (got[k] != null) item[k] = got[k]; });
    if (got && got.rating) item.score = got.rating.overall == null ? null : (got.rating.overall * 100) / lib.scale.top;
    refresh(item.uid);
    return got;
  }
  function ratingChoices(scale) {
    const { top, step } = scale;
    const by = top > 10 ? top / 20 : Math.max(step, 0.5);
    const values = [];
    for (let v = top; v >= by - 1e-9; v -= by) values.push(Math.round(v * 100) / 100);
    const label = (v) => (top === 3 ? t(FACES[v][1]) : top === 5 ? "★".repeat(Math.floor(v)) + (v % 1 ? "½" : "") + "  " + number(v) : number(v) + " / " + top);
    return values.map((v) => [v, label(v)]).concat([[0, t("Not rated")]]);
  }
  // A long list of chips shows its first ones and "+n", which shows the rest in place.
  const someChips = (list, n) => {
    if (list.length <= n + 1) return chips(list);
    const box = chips(list.slice(0, n));
    const rest = h("button", { type: "button", class: "plk-chip plk-chip-more", onclick: () => { box.replaceWith(chips(list)); } }, "+" + (list.length - n));
    box.append(rest);
    return box;
  };
  const chips = (list, cls, link) => h("span", { class: "plk-row-chips" }, list.map((w) => link
    ? h("a", { class: "plk-chip " + cls, href: link(w), onclick: (e) => e.stopPropagation() }, t(w)) : h("span", { class: "plk-chip" }, w)));
  function detailRow(uid, detail, k) {
    const base = { key: k, label: t(FIELDS[k]), value: detail[k], save: async (v) => { const after = await saveDetail(uid, { [k]: v ?? "" }); Object.assign(detail, after); return after[k]; } };
    if (k === "started_on" || k === "finished_on") return { ...base, edit: dateEditor, empty: t("Add a date"), show: (v) => v };
    if (k === "authors") return { ...base, edit: "text", split: ";", join: "; ", show: (v) => h("span", { class: "plk-row-links" }, v.map((n) => personLink(n, { onclick: (e) => e.stopPropagation() }))) };
    if (k === "keywords") return { ...base, edit: "text", split: ",", show: (v) => chips(v) };
    if (k === "genres") return { ...base, edit: "choices", max: 3, choices: () => (lib.genres || []).map((g) => [g, t(g)]), show: (v) => chips(v, "is-genre", null) };
    if (k === "series") return { ...base, edit: "text", show: (v) => h("a", { href: "#/series/" + encodeURIComponent(v), onclick: (e) => e.stopPropagation() }, v) };
    if (k === "summary") return { ...base, edit: "long", show: (v) => h("span", { class: "plk-summary" }, v) };
    if (k === "title") return { ...base, save: async (v) => { const saved = await base.save(v); panelHeading.textContent = saved; return saved; }, edit: "text" };
    if (k === "type") return { ...base, value: detail.type, edit: "choice", choices: PAPER_KINDS.map(([v, label]) => [v, t(label)]),
      show: (v) => t((PAPER_KINDS.find(([x]) => x === v) || [v, v])[1]),
      save: async (v) => { await saveDetail(uid, { type: v }); detail.type = v; const item = byUid.get(uid); if (item) item.type = v; return v; } };
    if (k === "doi") return { ...base, edit: "text", show: (v) => h("a", { href: "https://doi.org/" + encodeURIComponent(v), target: "_blank", rel: "noopener noreferrer", onclick: (e) => e.stopPropagation() }, v) };
    return { ...base, edit: "text" };
  }
  let panelHeading = null;
  // A webcomic still coming out is followed in Feeds and read there, page under page (István 2026-12-31): the entry its feed is
  // listed under gets a way to its next episode (plugins/curocast/comics.py). The episodes stay in Feeds, as a podcast's do.
  async function feedWay(item, way) {
    if (document.body.dataset.feeds !== "on") return;
    let found;
    try {
      const r = await fetch("/curocast/data/tracked/" + encodeURIComponent(item.uid), { credentials: "same-origin" });
      if (!r.ok) return;
      found = await r.json();
    } catch (e) { return; }
    const ep = found.next || found.newest;
    if (!ep || !way.isConnected) return;
    const label = [found.next ? t("Read %(title)s", { title: ep.title || t("the next episode") }) : t("Read the newest episode"),
      found.unread > 1 ? tn("%(num)s episode not read in Feeds", "%(num)s episodes not read in Feeds", found.unread) : ""].filter(Boolean).join(" · ");
    way.append(h("a", { class: "icon-btn plk-entry-go", href: "/curocast#/read/" + encodeURIComponent(ep.uid), title: label, "aria-label": label }, icon("scroll-text")));
  }
  // The two halves of one book point at each other (TR-4): an entry cited in Scholar links to its source, whose window opens the
  // entry. Nothing is made here; an entry nobody cited shows nothing.
  async function sourceLink(item, facts, group, link) {
    if (document.body.dataset.sources !== "on") return;
    let ref = "";
    try {
      const r = await fetch("/notebook/sources/entry/" + encodeURIComponent(item.uid), { credentials: "same-origin" });
      if (r.ok) ref = (await r.json()).ref || "";
    } catch (e) { return; }
    if (!ref || !facts.isConnected) return;
    // One row, so it joins the Details card instead of a heading of its own (István 2027-01-02, one hierarchy).
    const dt = h("dt", {}, t("Source")), dd = h("dd", {}, h("a", { href: "/notebook/sources?open=" + encodeURIComponent(ref) }, t("Open in Sources")));
    const list = facts.querySelector(".plk-facts");
    if (list) list.append(dt, dd); else facts.append(group(t("Details"), [[t("Source"), dd.firstChild]]));
  }
  // An entry's page, Pineart's logic (István 2026-12-23): the cover large on the left with the way to read or watch under
  // it; on the right the title, one line of tracking (status and the stars, a click changes them), the description, calm
  // details as text, then More like this. The data changes only in Edit details; collections and the rest are in ⋯.
  async function drawItem(uid, fresh, box) {
    // Asked again while its page shows (a status changed from a menu): the page is drawn again.
    if (!box) { if (route().name === "item" && route().arg === uid) render(); return; }
    const item = byUid.get(uid);
    if (!item) return;
    const p = progress(item);
    const a = playerLink(item);
    const byline = [item.type ? kindName(item.type) : "", ...item.authors.slice(0, 3).flatMap((n, i) => [i ? ", " : (item.type ? " · " : ""), personLink(n)])];
    const coverBtn = h("button", { type: "button", class: "plk-cover-btn", title: t("Change the cover"), "aria-label": t("Change the cover"), onclick: (e) => coverMenu(e.currentTarget, item) }, cover(item, 0));
    const menuBtn = h("button", { type: "button", class: "icon-btn", title: t("More"), "aria-label": t("More"), "aria-haspopup": "menu", onclick: (e) => moreMenu(e.currentTarget, item) }, icon("more"));
    const editBtn = h("button", { type: "button", class: "icon-btn", title: t("Edit details"), "aria-label": t("Edit details"), onclick: () => detailsWindow(uid) }, icon("pencil"));
    // The way in (István 2027-01-02): a quiet icon at the end of the tracking line, no progress bar; how far it got is in its tooltip.
    const goLabel = a ? [a.label, p ? p.text : ""].filter(Boolean).join(" · ") : "";
    const way = h("span", { class: "plk-entry-way" },
      a ? h("button", { type: "button", class: "icon-btn plk-entry-go", title: goLabel, "aria-label": goLabel, onclick: a.run }, icon(a.icon)) : null);
    // + (one more by hand) stands beside it, next to Edit details and ⋯ (István 2027-01-02).
    const plusBox = h("span", { class: "plk-entry-way" });
    const farBox = h("span", { class: "plk-card-sub plk-entry-far" }, a && p ? p.text : "");
    if (["manga", "comic"].includes(item.type)) feedWay(item, way);
    panelHeading = h("h1", {}, item.title);
    const statusBtn = h("button", { type: "button", class: "plk-status-pill" + (item.status ? "" : " is-empty"), "aria-haspopup": "menu", onclick: (e) => statusMenu(e.currentTarget, item) },
      h("span", {}, item.status ? word(item, item.status) : t("Add to tracking")), icon("chevron-down"));
    const starsBox = h("span", { class: "plk-stars", role: "group", "aria-label": t("Rating") });
    const countBox = h("span", { class: "plk-count", role: "group", "aria-label": t("Progress") });
    const text = h("div", { class: "plk-entry-text-box" });
    const facts = h("div", { class: "plk-facts-groups" });
    const subtitle = h("span", { class: "plk-entry-subtitle", hidden: true });
    const genresLine = h("div", { class: "plk-entry-genres" });
    const formatLine = h("p", { class: "plk-entry-format" });
    const like = h("div", { class: "plk-like" });
    const more = h("div", { class: "plk-more" });
    // The lead (title, tracking, the way in) is one block: on a narrow page the cover stands beside it, as tall as it, and
    // the description and the rest run under both (István 2026-12-27).
    box.replaceChildren(
      h("div", { class: "plk-entry-grid" },
        h("div", { class: "plk-entry-left" }, coverBtn),
        h("div", { class: "plk-entry-right" },
          h("div", { class: "plk-entry-lead" },
            h("div", { class: "plk-entry-titlebar" }, h("div", { class: "plk-entry-heading" }, panelHeading, subtitle, h("span", { class: "plk-entry-byline" }, byline)), plusBox, way, editBtn, menuBtn),
            h("div", { class: "plk-entry-track" }, statusBtn, starsBox, countBox, farBox)),
          text, genresLine, formatLine, facts, more)),
      like);
    if (fresh) window.scrollTo(0, 0);
    fitCover(box);
    let detail = null;
    try { detail = await call("mediaItem", { uid }); } catch (e) { return; }
    if (!open || open.uid !== uid) return;
    // The rating, shown in the scale picked in Settings; a click opens the Rate window: the overall, and the criteria of the
    // entry's kind (István's pick 2026-12-31). "auto" under it says the criteria or the seasons work it out.
    const rating = detail.rating;
    const paintStars = () => {
      const v = rating.overall || 0;
      const b = h("button", { type: "button", class: "plk-status-pill plk-rating-pill" + (v ? "" : " is-empty"), "aria-haspopup": "dialog", title: t("Rate"),
        onclick: () => rateWindow(item, rating, () => { paintStars(); refresh(item.uid); }) },
        v ? ratingMark(v, rating.scale) : h("span", {}, t("Rate")), icon("chevron-down"));
      starsBox.replaceChildren(b);
    };
    paintStars();
    // Pages, chapters or episodes done, counted by hand (audit 2026-12-31): the count opens a window to type it and how many there
    // are; + adds one. A show tracked by season counts in its seasons' table instead, and a film counts nothing.
    const paintCount = () => {
      const bySeason = (detail.seasons || []).some((x) => x.kind !== "film");
      // A book read in Curodesk's reader, or a show played from the server, is counted by Curodesk itself: no hand count
      // (István 2027-01-02); how far it got stands beside its Read or Play icon.
      const selfCounted = !!a && (item.readable || (item.screen && item.screen.count));
      if (!item.unit || item.unit === "none" || bySeason || selfCounted) { countBox.replaceChildren(); plusBox.replaceChildren(); return; }
      // Nothing counted yet shows no pill, only + (István 2027-01-02: what it doesn't have, doesn't show).
      const counted = item.progress || item.progress_total;
      const pill = counted ? h("button", { type: "button", class: "plk-status-pill", onclick: () => countWindow(item, paintAfter) },
        h("span", {}, countText(item)), icon("chevron-down")) : null;
      const full = item.progress_total && item.progress >= item.progress_total;
      const plusLabel = counted ? t("One more") : t("Add progress");
      const plus = full ? null : h("button", { type: "button", class: "icon-btn plk-count-plus", title: plusLabel, "aria-label": plusLabel,
        onclick: async () => { try { paintAfter(await track(item, { progress: (item.progress || 0) + 1 })); } catch (e) { failed(); } } }, icon("plus"));
      countBox.replaceChildren(...[pill].filter(Boolean));
      plusBox.replaceChildren(...[plus].filter(Boolean));
    };
    const paintAfter = (got) => {
      if (!got) return;
      ["status", "progress", "progress_total"].forEach((k) => { if (k in got) item[k] = got[k]; });
      statusBtn.firstChild.textContent = item.status ? word(item, item.status) : t("Add to tracking");
      statusBtn.classList.toggle("is-empty", !item.status);
      paintCount();
    };
    paintCount();
    // A long description shows its first lines and More; opened, the cover keeps the size it had.
    if (filled(detail.summary)) {
      const para = h("p", { class: "plk-entry-text is-clamped" }, String(detail.summary).replace(/\n{3,}/g, "\n\n").trim());
      const moreBtn = h("button", { type: "button", class: "plk-quiet-link plk-entry-more", hidden: true, onclick: () => {
        const opening = para.classList.contains("is-clamped");
        if (opening && coverFit) coverFit.disconnect();
        para.classList.toggle("is-clamped");
        moreBtn.textContent = opening ? t("Less") : t("More");
        if (!opening) fitCover(box);
      } }, t("More"));
      text.replaceChildren(para, moreBtn);
      requestAnimationFrame(() => { moreBtn.hidden = para.scrollHeight <= para.clientHeight + 2; });
    } else text.replaceChildren();  // no description, nothing shown: Edit details adds one
    // The details as Goodreads shows a book, in Curo's way (István 2026-12-23): the genres, one line of pages, files and
    // first publication, then the entry's details as calm rows; the tracking stays in the line under the title (István 2026-12-23). All of it is text.
    if (filled(detail.subtitle)) { subtitle.textContent = detail.subtitle; subtitle.hidden = false; }
    genresLine.replaceChildren(...(filled(detail.genres) ? [chips(detail.genres, "is-genre", null)] : []));
    const formats = [...new Set((item.files || []).map((x) => x.format))];
    const eps = detail.videos.length;
    formatLine.textContent = [filled(detail.pages) && /^\d+$/.test(String(detail.pages).trim()) ? tn("%(num)s page", "%(num)s pages", Number(detail.pages)) : "",
      eps > 1 ? tn("%(num)s episode", "%(num)s episodes", eps) : "", formats.join(", "),
      filled(detail.year) ? t("First published %(y)s", { y: detail.year }) : ""].filter(Boolean).join(" · ");
    const group = (title, rows) => {
      rows = rows.filter(([, v]) => v);
      return rows.length ? h("section", { class: "plk-facts-group" }, h("h2", { class: "plk-facts-title" }, title),
        h("dl", { class: "plk-facts" }, rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))) : null;
    };
    const link = (href, label) => h("a", { href }, label);
    const isbn = filled(detail.isbn) ? String(detail.isbn) : "";
    facts.replaceChildren(...[
      group(t("Details"), [
        [t("Authors"), filled(detail.authors) && detail.authors.length > 3 && h("span", { class: "plk-row-links" }, detail.authors.map((n) => personLink(n)))],  // up to three stand under the title
        [t("Editors"), filled(detail.editors) && detail.editors],
        [t("Series"), filled(detail.series) && link("#/series/" + encodeURIComponent(detail.series), detail.series + (filled(detail.volume) ? " · " + t("volume %(n)s", { n: detail.volume }) : ""))],
        [t("Published"), filled(detail.publisher) && [detail.publisher, detail.place, detail.year].filter(filled).join(", ")],
        [t("Edition"), filled(detail.edition) && detail.edition],
        [t("In"), filled(detail.container_title) && [detail.container_title, item.type === "article-journal" && filled(detail.volume) ? t("volume %(n)s", { n: detail.volume }) : "",
          filled(detail.issue) ? t("no. %(n)s", { n: detail.issue }) : ""].filter(filled).join(", ")],
        [t("Pages"), filled(detail.pages) && !/^\d+$/.test(String(detail.pages).trim()) && detail.pages],
        ["ISBN", isbn],
        ["DOI", filled(detail.doi) && h("a", { href: "https://doi.org/" + encodeURIComponent(detail.doi), target: "_blank", rel: "noopener noreferrer" }, detail.doi)],
        [t("Keywords"), filled(detail.keywords) && someChips(detail.keywords, 8)],
        [t("Editions"), detail.editions > 1 && String(detail.editions)],
        [t("Link"), filled(detail.url) && h("a", { href: detail.url, target: "_blank", rel: "noopener noreferrer" }, detail.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0])],
      ]),
    ].filter(Boolean));
    sourceLink(item, facts, group);
    item.reference = detail.reference;
    item.own_cover = detail.own_cover;
    item.own_details = detail.own_details;
    // A book whose details are thin (no author, or a title like a file name): its first words, and the title they suggest.
    if (["book", "manga", "comic"].includes(item.type) && (!filled(detail.authors) || /[_]|\d{3,}|\.(pdf|epub)$/i.test(detail.title || ""))) more.append(firstWords(uid, detail.title, filled(detail.authors)));
    if (SHOWS.has(item.type)) more.append(seasonsBox(item, detail, (got) => { Object.assign(rating, got.rating || {}); paintStars(); statusBtn.firstChild.textContent = item.status ? word(item, item.status) : t("Add to tracking"); statusBtn.classList.toggle("is-empty", !item.status); }));
    if (detail.videos.length > 1) {
      more.append(h("h3", { class: "plk-sub-head" }, t("Episodes")));
      detail.videos.forEach((v) => {
        const name = [v.season || v.episode ? `S${v.season || 1} · E${v.episode || "?"}` : "", v.title].filter(Boolean).join("  ");
        const state = v.watched ? t("Watched") : v.position > 0 ? t("Stopped at %(m)s", { m: clockTime(v.position) }) : v.duration ? minutes(v.duration) : "";
        more.append(h("button", { type: "button", class: "plk-ep" + (v.watched ? " is-watched" : ""), onclick: () => play(v.uid, item) },
          icon(v.watched ? "check" : "play"), h("span", { class: "plk-ep-name" }, name), h("span", { class: "plk-card-sub" }, state)));
      });
    }
    like.replaceChildren(...moreLikeThis(item, detail));
  }
  // ---- a series' or an anime's seasons (István 2026-12-31): each its own status, episodes and rating; the show's line follows.
  const SHOWS = new Set(["tv", "anime"]);
  // What a season's answer changes in memory: the show's status, episodes and rating as its seasons made them.
  function seasonsAnswered(item, got) {
    item.status = got.status;
    item.progress = got.progress;
    item.progress_total = got.progress_total;
    if (got.rating) item.score = got.rating.overall == null ? null : (got.rating.overall * 100) / lib.scale.top;
    refresh(item.uid);
  }
  // After a join the library is asked again, so the joined entries leave every list and count; the toast's Undo brings them back.
  function seasonsJoined(uid, gone, got) {
    const item = byUid.get(uid);
    if (item && got) seasonsAnswered(item, got);
    undoToast(tn("%(num)s entry joined into the show", "%(num)s entries joined into the show", got ? got.joined : gone.length), got && got.change);
    load().then(() => render());
  }
  function seasonLine(item, s) {
    if (s.kind === "film") return [s.status ? word(item, s.status) : t("No status"), s.year].filter(Boolean).join(" · ");
    const eps = s.episodes ? t("%(n)s of %(m)s", { n: s.progress, m: s.episodes }) : s.progress ? tn("%(num)s episode", "%(num)s episodes", s.progress) : "";
    return [s.status ? word(item, s.status) : t("No status"), eps].filter(Boolean).join(" · ");
  }
  // A show's seasons, then its films, in one compact table (István 2026-12-31): Status and Rating change in the row; a click on a
  // name (or on the episodes) opens the season with the rest. The + in the head adds a season; a film is added from the ⋯ menu.
  function seasonsBox(item, detail, after) {
    const box = h("section", { class: "plk-facts-group plk-seasons" });
    const top = lib.scale.top;
    const scale = (detail.rating && detail.rating.scale) || { top, step: 1 };
    const short = (v) => (top === 3 ? t(moodOf(v)[1]) : top === 5 ? "★ " + number(v) : number(v) + " / " + top);
    const change = async (s, field, value) => {
      try { done(await call("mediaChangeSeason", { uid: item.uid, season: s.uid }, { [field]: value })); } catch (e) { failed(); paint(); }
    };
    const pick = (cls, label, value, choices, onpick) => {
      const sel = h("select", { class: "plk-cell-pick " + cls, "aria-label": label, onchange: (e) => onpick(e.target.value) },
        choices.map(([v, text]) => h("option", { value: String(v) }, text)));
      sel.value = String(value);
      if (sel.selectedIndex < 0) sel.value = choices[choices.length - 1][0] === 0 ? "0" : "";
      return sel;
    };
    const row = (s) => {
      const film = s.kind === "film";
      const open = () => seasonWindow(item, detail, s, done);
      const eps = film ? t("%(n)s of %(m)s", { n: Math.min(s.progress, 1), m: 1 }) : s.episodes ? t("%(n)s of %(m)s", { n: s.progress, m: s.episodes }) : s.progress ? String(s.progress) : "—";
      return h("div", { class: "plk-season-row" + (s.status === "finished" ? " is-done" : "") + (film ? " is-film" : ""), role: "row" },
        h("button", { type: "button", class: "plk-season-name", role: "cell", onclick: open }, s.label, film && s.year ? h("small", {}, s.year) : null),
        pick("plk-season-status", t("Status"), s.status || "", [...STATUSES.map((x) => [x, word(item, x)]), ["", "—"]], (v) => change(s, "status", v)),
        h("span", { class: "plk-season-eps", role: "cell" }, h("button", { type: "button", class: "plk-season-count", onclick: open }, eps),
          film || (s.episodes && s.progress >= s.episodes) ? null : h("button", { type: "button", class: "plk-season-one", title: t("One more"), "aria-label": t("One more"),
            onclick: () => change(s, "progress", (s.progress || 0) + 1) }, "+1")),
        pick("plk-season-rating", t("Rating"), s.rating || 0, ratingChoices(scale).map(([v]) => [v, v ? short(v) : "—"]), (v) => change(s, "rating", Number(v) || 0)));
    };
    const paint = () => {
      const all = detail.seasons || [];
      if (!all.length) {
        box.replaceChildren(h("button", { type: "button", class: "plk-quiet-link plk-season-add", onclick: () => add("season") }, icon("plus"), t("Track it by season")));
        return;
      }
      box.replaceChildren(
        h("div", { class: "plk-season-head" }, h("h2", { class: "plk-facts-title" }, t("Seasons")),
          h("button", { type: "button", class: "icon-btn plk-season-plus", title: t("Add a season"), "aria-label": t("Add a season"), onclick: () => add("season") }, icon("plus"))),
        h("div", { class: "plk-season-table", role: "table" },
          h("div", { class: "plk-season-row is-head", role: "row" }, ...[t("Name"), t("Status"), t("Episodes"), t("Rating")].map((x) => h("span", { role: "columnheader" }, x))),
          ...all.map(row)));
    };
    const done = (got) => { detail.seasons = got.seasons; seasonsAnswered(item, got); paint(); after(got); };
    const add = async (kind) => {
      try {
        const had = new Set((detail.seasons || []).map((x) => x.uid));
        const got = await call("mediaAddSeason", { uid: item.uid }, kind === "film" ? { kind } : {});
        done(got);
        seasonWindow(item, detail, got.seasons.find((x) => !had.has(x.uid)) || got.seasons[got.seasons.length - 1], done);
      } catch (e) { failed(); }
    };
    box.addFilm = () => add("film");
    paint();
    return box;
  }
  // How far an entry got, counted by hand: done and of how many, changed in place (the kit's view window).
  function countWindow(item, done) {
    const words = { pages: [t("Pages read"), t("Pages")], chapters: [t("Chapters read"), t("Chapters")], episodes: [t("Episodes watched"), t("Episodes")],
      hours: [t("Hours played"), t("Hours")], volumes: [t("Volumes read"), t("Volumes")], issues: [t("Issues read"), t("Issues")] }[item.unit] || [t("Done"), t("Of")];
    const save = async (field, value) => {
      const got = await track(item, { [field]: Number(value) || 0 }).catch(() => { throw new Error(t("That did not work. Please try again.")); });
      done(got);
      rows.set("progress", item.progress); rows.set("progress_total", item.progress_total || "");
      return field === "progress" ? item.progress : item.progress_total;
    };
    const rows = cd("inspector").make();
    rows.add({ key: "progress", label: words[0], value: item.progress || 0, edit: "number", save: (v) => save("progress", v) });
    rows.add({ key: "progress_total", label: words[1], value: item.progress_total || "", empty: t("Add how many"), edit: "number", save: (v) => save("progress_total", v) });
    cd.window({ title: item.title, kind: "view", className: "plk-count-window", cancel: false, body: [rows] });
  }
  // One season, its rows changed in place as an entry's details are (the kit's view window).
  function seasonWindow(item, detail, season, done) {
    const save = async (field, value) => {
      const got = await call("mediaChangeSeason", { uid: item.uid, season: season.uid }, { [field]: value ?? "" }).catch(() => { throw new Error(t("That did not work. Please try again.")); });
      done(got);
      const now = got.seasons.find((x) => x.uid === season.uid);
      if (now) Object.assign(season, now);
      ["status", "progress", "started_on", "finished_on", "rating"].forEach((k) => { if (rows.row(k)) rows.set(k, season[k]); });
      return field === "rating" ? season.rating : season[field];
    };
    const scale = (detail.rating && detail.rating.scale) || { top: lib.scale.top, step: 1 };
    const film = season.kind === "film";
    const rows = cd("inspector").make();
    rows.add({ key: "name", label: t("Name"), value: season.name, empty: film ? t("Film") : t("Season %(n)s", { n: season.number }), edit: "text", save: (v) => save("name", v) });
    rows.add({ key: "status", label: t("Status"), value: season.status, edit: "choice", choices: [["", t("No status")], ...STATUSES.map((x) => [x, word(item, x)])],
      show: (v) => (v ? word(item, v) : t("No status")), save: (v) => save("status", v) });
    if (!film) rows.add({ key: "progress", label: t("Watched"), value: season.progress, edit: "number", show: (v) => tn("%(num)s episode", "%(num)s episodes", Number(v) || 0), save: (v) => save("progress", v || 0) });
    if (!film) rows.add({ key: "episodes", label: t("Episodes"), value: season.episodes || "", empty: t("Add how many"), edit: "number", save: (v) => save("episodes", v || 0) });
    rows.add({ key: "rating", label: t("Rating"), value: season.rating || "", empty: t("Rate"), edit: "choice", choices: ratingChoices(scale).map(([v, label]) => [v, label]),
      show: (v) => (v ? stars(Number(v)) : t("Not rated")), save: (v) => save("rating", v || 0) });
    rows.add({ key: "started_on", label: t("Started"), value: season.started_on, edit: dateEditor, empty: t("Add a date"), show: (v) => v, save: (v) => save("started_on", v) });
    rows.add({ key: "finished_on", label: t("Finished"), value: season.finished_on, edit: dateEditor, empty: t("Add a date"), show: (v) => v, save: (v) => save("finished_on", v) });
    const w = cd.window({ title: season.label, kind: "view", className: "plk-season-window", cancel: false, body: [rows],
      // No question first: the toast's Undo brings it back as it was, numbers and all (audit 2026-12-31).
      menu: [{ label: film ? t("Remove this film") : t("Remove this season"), icon: "trash-2", danger: true, onSelect: async () => {
        try {
          const got = await call("mediaRemoveSeason", { uid: item.uid, season: season.uid });
          done(got);
          if (w && w.close) w.close();
          undoToast(t("%(s)s removed from %(t)s", { s: season.label, t: item.title }), got.change);
        } catch (e) { failed(); }
      } }] });
  }
  // Join seasons or films (the ⋯ menu of a series or an anime): other entries of its kind become its seasons, films its films, those whose titles go on
  // from its title ticked already; the rest are found by typing.
  async function joinWindow(item) {
    let groups = [];
    try { groups = (await call("mediaJoinableSeasons")).groups; } catch (e) { /* the list still works without the suggestion */ }
    const group = (groups.find((g) => g.show.uid === item.uid) || { seasons: [] }).seasons;
    const fit = group.map((x) => x.uid), films = new Set(group.filter((x) => x.kind === "film").map((x) => x.uid));
    const picked = new Set(fit);
    const others = (lib.items || []).filter((i) => i.uid !== item.uid && (i.type === item.type || i.type === "film"));
    others.sort((a, b) => (fit.includes(b.uid) - fit.includes(a.uid)) || String(a.title).localeCompare(String(b.title)));
    const list = h("div", { class: "cr-choices plk-join-list" });
    const q = h("input", { class: "input", type: "search", placeholder: t("Find an entry"), "aria-label": t("Find an entry") });
    const paint = () => list.replaceChildren(...others.filter((i) => picked.has(i.uid) || matches(i, q.value)).slice(0, 60).map((i) => h("label", { class: "cr-choice" },
      h("input", { type: "checkbox", checked: picked.has(i.uid), onchange: (e) => { if (e.target.checked) picked.add(i.uid); else picked.delete(i.uid); } }),
      h("span", {}, h("span", {}, i.title), h("small", {}, [i.type === "film" || films.has(i.uid) ? t("Film") : "", i.year, i.status ? word(i, i.status) : t("No status")].filter(Boolean).join(" · "))))));
    q.addEventListener("input", paint);
    paint();
    cd.window({ title: t("Join into %(t)s", { t: item.title }), kind: "new", className: "plk-join-window",
      body: [h("p", { class: "plk-note" }, t("Each entry ticked becomes a season, oldest first, and a film one of the show's films, with its status, episodes, rating and dates. Its collections and notes follow, and the entry itself goes.")), q, list],
      done: t("Join"), submit: async () => {
        if (!picked.size) throw new Error(t("Pick at least one entry"));
        const got = await call("mediaJoinSeasons", { uid: item.uid }, { uids: [...picked] });
        seasonsJoined(item.uid, [...picked], got);
        if (route().name === "item" && route().arg === item.uid) render();
        return true;
      } });
  }
  // The cover is as tall as what stands beside it (István 2026-12-23): the right column sets the height, the cover keeps 2:3.
  // On a narrow page only the lead stands beside it (István 2026-12-27), so the lead sets the height there. Narrow is the
  // entry's own width (the CSS container query, 719px), not the window's.
  const NARROW_ENTRY = 720;
  let coverFit = null;
  function fitCover(box) {
    if (coverFit) coverFit.disconnect();
    const left = box.querySelector(".plk-entry-left"), right = box.querySelector(".plk-entry-right"), lead = box.querySelector(".plk-entry-lead");
    if (!left || !right || !window.ResizeObserver) return;
    coverFit = new ResizeObserver(() => {
      if (!left.isConnected) { coverFit.disconnect(); return; }
      const art = left.querySelector(".plk-cover"), grid = left.parentElement;
      if (box.clientWidth < NARROW_ENTRY) {
        if (!lead) { left.style.width = ""; if (art) art.style.height = ""; return; }
        // As tall as the lead and 2:3 wide, at most two fifths of the page so the title keeps its room (past that the
        // picture is trimmed). A width change under 2px is left, so the lead, narrower as the cover grows, does not swing.
        const tall = lead.offsetHeight;
        const want = Math.round(Math.min(grid.clientWidth * 0.4, Math.max(72, tall * 2 / 3)));
        if (Math.abs((parseFloat(left.style.width) || 0) - want) >= 2) left.style.width = want + "px";
        if (art) art.style.height = Math.max(108, tall) + "px";
        return;
      }
      // The cover's foot meets the column's foot; past 420px wide the picture is trimmed at its sides, not shrunk. The cover
      // never takes more than 38% of the row (2026-12-30): a wider cover made the column narrower, so taller, so the cover
      // wider again, until the details stood one word a line. Held there, it stops at 2:3 plus a fifth instead of the foot.
      const tall = right.offsetHeight, most = Math.min(420, grid.clientWidth * 0.38);
      const wide = Math.round(Math.min(most, Math.max(160, tall * 2 / 3)));
      if (Math.abs((parseFloat(left.style.width) || 0) - wide) >= 2) left.style.width = wide + "px";
      if (art) art.style.height = Math.round(Math.max(240, Math.min(tall, wide * 1.8))) + "px";
    });
    coverFit.observe(right);
    if (lead) coverFit.observe(lead);
    coverFit.observe(box);
  }
  // Related (István 2026-12-23): the same series first, then the same authors, then shared keywords, from this part of the
  // library; when it holds too few, the sources are asked for the series and the first author.
  function moreLikeThis(item, detail) {
    // Both ways (István, 2026-12-27): when this entry lists another, that one lists this one back (ui/related.js).
    const authors = new Set(item.authors || []);
    const related = window.ccRelated.cached(lib.items, "related", { key: (i) => i.uid,
      features: (i) => [...(i.series ? [["s:" + i.series, 8]] : []), ...(i.authors || []).map((a) => ["a:" + a, 4]), ...(i.tags || []).map((x) => ["t:" + x, 1])] });
    const scored = related.of(item, 12).map(([i]) => i);
    const row = h("div", { class: "plk-row" }, scored.map((i) => card(i)));
    // Folded until opened (István 2027-01-02); it shows only when it holds something.
    const section = h("details", { class: "plk-shelf plk-like-shelf", hidden: !scored.length }, h("summary", { class: "plk-sec" }, icon("chevron-right"), h("h2", {}, t("Related"))), row);
    const kind = PART.find.includes(item.type) ? item.type : PART.find[0];
    const asks = [detail.series, (item.authors || [])[0]].filter(Boolean);
    if (scored.length >= 8 || !kind || !asks.length) return [section];
    // The sources: what they find for the series and the author, without this entry and what is already here.
    const have = new Set(lib.items.map((i) => (i.title || "").toLowerCase()));
    const seen = new Set([(item.title || "").toLowerCase()]);
    Promise.all(asks.map((q) => call("mediaSearch", { kind, q }).catch(() => ({ items: [] })))).then((answers) => {
      if (!row.isConnected) return;
      const wanted = new Set([...authors].map((a) => a.toLowerCase()));
      const found = answers.flatMap((x) => x.items || []).filter((x) => {
        const title = (x.title || "").toLowerCase();
        const byAuthor = (x.authors || []).some((a) => wanted.has(String(typeof a === "string" ? a : a.name || "").toLowerCase()));
        const ok = !x.in_library && !have.has(title) && !seen.has(title) && (byAuthor || (detail.series && title.includes(detail.series.toLowerCase())));
        if (ok) seen.add(title);
        return ok;
      }).slice(0, 12 - scored.length);
      row.append(...found.map((x) => foundCard(x, x.type || kind)));
      section.hidden = !row.childElementCount;
    });
    return [section];
  }
  // Edit details: the entry's data, one row each, changed in place (the kit's view window); the page is drawn again on close.
  async function detailsWindow(uid) {
    let detail;
    try { detail = await call("mediaItem", { uid }); } catch (e) { failed(); return; }
    const rows = cd("inspector").make();
    const kept = byUid.get(uid);
    detail.type = detail.type || (kept ? kept.type : "");
    const paper = PAPER_KINDS.some(([k]) => k === detail.type);
    const keys = detail.type === "article-journal" ? ARTICLE_KEYS
      : ["title", ...(paper ? ["type"] : []), "authors", "year", "genres", "series", "volume", "publisher", "isbn", "keywords", "summary"];
    keys.filter((k) => filled(detail[k]) || k === "title" || k === "type").forEach((k) => rows.add(detailRow(uid, detail, k)));
    rows.addDetail(keys.map((k) => ({ key: k, label: t(FIELDS[k]), add: () => detailRow(uid, detail, k) })));
    // The dates read or watched are kept with the tracking but set here, beside the rest, so the page stays text.
    const dates = cd("inspector").make();
    dates.add(detailRow(uid, detail, "started_on"));
    dates.add(detailRow(uid, detail, "finished_on"));
    const item = byUid.get(uid);
    cd.window({ title: t("Edit details"), kind: "view", className: "plk-details-window", cancel: false, body: [h("div", { class: "plk-group-head" }, t("Details")), rows, h("div", { class: "plk-group-head" }, t("Dates")), dates],
      menu: item ? [{ label: t("Find details online"), icon: "search", onSelect: () => findOne(item) }] : null,
      onClose: () => { if (route().name === "item" && route().arg === uid) render(); } });
  }
  // A result from the sources is a page too (#/found/<n>), shaped like an entry's: kept in memory while Curotrack is open.
  const SOURCE_NAMES = { openlibrary: "Open Library", googlebooks: "Google Books", crossref: "Crossref", anilist: "AniList", tvmaze: "TVmaze", tmdb: "TMDB", mangadex: "MangaDex" };
  const foundKept = new Map();
  let foundSeq = 0;
  function openFound(found, kind) {
    const key = String(++foundSeq);
    foundKept.set(key, { found, kind });
    location.hash = "#/found/" + key;
  }
  function foundPage(r) {
    const kept = foundKept.get(r.arg);
    if (!kept) return [cd("empty", { title: t("Search again to see this result."), icon: "search" }, h("a", { class: "btn primary", href: SEARCH_HREF }, icon("search"), t("Search")))];
    const { found, kind } = kept;
    let status = "planned";
    const verb = SCREEN.has(kind) ? "watch" : "read";
    const words = lib.words[verb] || {};
    const byline = [kindLabel(kind), found.year, (found.authors || []).slice(0, 2).map((a) => (typeof a === "string" ? a : a.name || "")).filter(Boolean).join(", ") || found.publisher].filter(Boolean).join(" · ");
    const statusBtn = h("button", { type: "button", class: "btn", "aria-haspopup": "menu" }, h("span", {}, words[status] || t(NEUTRAL[status])), icon("chevron-down"));
    statusBtn.addEventListener("click", () => cd.menu(statusBtn, STATUSES.map((x) => ({ label: words[x] || t(NEUTRAL[x]), checked: x === status,
      onSelect: () => { status = x; statusBtn.firstChild.textContent = words[x] || t(NEUTRAL[x]); } })), { label: t("Status") }));
    const add = h("button", { type: "button", class: "btn primary", onclick: () => addFound(found, kind, status) }, icon("plus"), t("Add"));
    const source = found.url ? h("a", { class: "btn", href: found.url, target: "_blank", rel: "noopener noreferrer" },
      SOURCE_NAMES[found.provider] || found.provider || t("Open"), icon("external-link")) : null;
    // Shaped like an entry's page (2026-12-30): the cover on the left, the lead (title, byline, Add) and below it the
    // description and the details on soft grey rows; on a narrow page the cover stands beside the lead.
    const facts = [];
    if (found.genres && found.genres.length) facts.push([t("Genres"), found.genres.join(", ")]);
    if (found.total) facts.push([kind === "manga" ? t("Chapters") : kind === "comic" ? t("Issues") : t("Episodes"), String(found.total)]);
    if (found.publisher) facts.push([t("Publisher"), found.publisher]);
    if (found.year) facts.push([t("Year"), String(found.year)]);
    const summary = String(found.summary || "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<[^>]+>/g, "")
      .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\n{3,}/g, "\n\n").trim();
    const box = h("div", { class: "plk-entry" },
      h("div", { class: "plk-entry-grid" },
        h("div", { class: "plk-entry-left" }, h("span", { class: "plk-cover-btn plk-found-cover" }, foundCover(found))),
        h("div", { class: "plk-entry-right" },
          h("div", { class: "plk-entry-lead" },
            h("div", { class: "plk-entry-heading" }, h("h1", {}, found.title), h("span", { class: "plk-entry-byline" }, byline)),
            h("div", { class: "plk-entry-actions" }, add, statusBtn, source)),
          summary ? h("p", { class: "plk-entry-text" }, summary) : h("p", { class: "plk-note" }, t("The source gives no description.")),
          facts.length ? h("div", { class: "plk-facts-groups" }, h("section", { class: "plk-facts-group" }, h("h2", { class: "plk-facts-title" }, t("Details")),
            h("dl", { class: "plk-facts" }, facts.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])))) : null)));
    window.scrollTo(0, 0);
    requestAnimationFrame(() => fitCover(box));
    return [box];
  }
  // The status pill on a table row: Curo's menu; an entry's page, when it shows this item, follows.
  function statusEntries(item) {
    const set = (s) => track(item, { status: s }).then(() => { if (open && open.uid === item.uid) drawItem(item.uid, false); }, failed);
    return STATUSES.map((s) => ({ label: word(item, s), checked: item.status === s, onSelect: () => set(s) }))
      .concat([null, { label: t("No status"), checked: !item.status, onSelect: () => set("") }]);
  }
  // A date row takes a year, a month or a day, as yyyy-mm-dd is written (2024, 2024-05, 2024-05-12); the calendar picks a day.
  function dateEditor(row) {
    const before = row.value || "";
    const input = h("input", { class: "vi-input", type: "text", autocomplete: "off", "aria-label": row.opt("label"), placeholder: t("2024, 2024-05 or 2024-05-12") });
    input.value = before;
    const finish = (value) => { row.shut(); if (value !== before) row.commit(value || null); };
    const pick = cd("date-field", { label: row.opt("label"), value: /^\d{4}-\d{2}-\d{2}$/.test(before) ? before : "", onchange: () => { if (pick.value) finish(pick.value); } });
    pick.hidden = true;
    const calendar = h("button", { type: "button", class: "icon-btn", "aria-label": t("Pick a day"), title: t("Pick a day"), onclick: () => { pick.hidden = false; input.hidden = calendar.hidden = true; pick.focus(); if (pick.open) pick.open(); } }, cd.icon("calendar"));
    const box = h("div", { class: "vi-edit plk-date-edit" }, input, calendar, pick);
    row.v.classList.add("is-editing");
    row.display.hidden = true;
    row.v.insertBefore(box, row.display);
    row.leave = (keep) => {
      if (!input.isConnected || input.hidden) { row.shut(); return; }
      const value = typedDate(input.value);
      if (!keep || input.value.trim() === before) { row.shut(); return; }
      if (value === null) { row.shut(); cd.toast(t("A date is a year, a month or a day: 2024, 2024-05 or 2024-05-12"), { variant: "error" }); return; }
      finish(value);
    };
    row.away = (e) => { if (!row.v.contains(e.target) && !(e.target.closest && e.target.closest(".dtf-panel, .toast"))) row.leave(true); };
    document.addEventListener("pointerdown", row.away, true);
    input.focus();
    input.select();
  }
  function statusMenu(anchor, item) {
    cd.menu(anchor, statusEntries(item), { label: t("Status") });
  }
  // The rows of an entry's ⋯ menu; a right click anywhere shows the same, below what the entry opens and its status.
  function itemEntries(item) {
    const entries = [{ label: t("Copy the reference"), icon: "copy", onSelect: async () => {
      try { await navigator.clipboard.writeText(item.reference || (await call("mediaItem", { uid: item.uid })).reference || item.title); cd.toast(t("Reference copied")); } catch (e) { failed(); }
    } }, { label: t("New note about it"), icon: "notebook", onSelect: async () => {
      try { window.location.href = (await call("mediaNewNote", { uid: item.uid })).url; } catch (e) { failed(); }
    } }];
    const going = (item.read_fraction > 0) || (item.screen && item.screen.next && item.screen.next.position > 0);
    entries.push({ label: t("Add to collection"), icon: "layers", items: collectionEntries(item) });
    entries.push({ label: t("Find details online"), icon: "search", onSelect: () => findOne(item) });
    if (SHOWS.has(item.type)) entries.push({ label: t("Join seasons or films…"), icon: "tv", onSelect: () => joinWindow(item) });
    const seasonsHere = SHOWS.has(item.type) && route().name === "item" && route().arg === item.uid && document.querySelector(".plk-seasons");
    if (seasonsHere && seasonsHere.addFilm) entries.push({ label: t("Add a film"), icon: "film", onSelect: () => seasonsHere.addFilm() });
    entries.push(item.own_details
      ? { label: t("Let lookups fill its details"), icon: "lock-open", onSelect: () => ownDetails(item, false) }
      : { label: t("Keep my own details"), icon: "lock", onSelect: () => ownDetails(item, true) });
    entries.push(null, ...coverEntries(item));
    const r = route(), here = r.name === "collection" && collections().find((c) => c.uid === r.arg && !c.rules && c.entries.includes(item.uid));
    if (here) entries.push({ label: t("Remove from %(c)s", { c: here.name }), icon: "x", onSelect: () => removeFromCollection(here, item) });
    if (going) entries.push(null, { label: t("Remove reading progress"), icon: "rotate-ccw", onSelect: () => forgetPlace(item) });
    entries.push(null, { label: t("Delete"), icon: "trash-2", danger: true, onSelect: () => deleteItem(item) });
    return entries;
  }
  async function ownDetails(item, on) {
    try {
      await call("mediaCareOwn", undefined, { uids: [item.uid], own: on });
      item.own_details = on;
      careKept.clear();
      cd.toast(on ? t("Lookups leave this entry alone") : t("Lookups may fill its empty details again"), { level: "quiet" });
    } catch (e) { failed(); }
  }
  const moreMenu = (anchor, item) => cd.menu(anchor, itemEntries(item), { label: t("More") });
  cd.contextMenu(document, (target) => {
    if (target.closest(".plk-player, header")) return null;
    const box = target.closest("[data-uid]"), item = box ? byUid.get(box.dataset.uid) : route().name === "item" && open && open.uid ? byUid.get(open.uid) : null;
    if (item) {
      const a = action(item);
      return [a && { label: a.label, icon: a.icon, onSelect: a.run }, box ? { label: t("Details"), icon: "info", onSelect: () => openItem(item.uid) } : null,
        { label: t("Status"), icon: "list-checks", items: statusEntries(item) }].filter(Boolean).concat([null], itemEntries(item));
    }
    const person = target.closest('.plk-person[href^="#/author/"], [data-person]');
    if (person) {
      const name = person.dataset.person || decodeURIComponent(person.getAttribute("href").slice("#/author/".length));
      return personEntries(name, person.querySelector(".plk-face") || person);
    }
    const link = target.closest('[data-nav^="collection:"]'), c = link && collections().find((x) => "collection:" + x.uid === link.dataset.nav);
    if (c) return ownEntries(c);
    return null; // an empty place: the browser's own menu (right click is for the thing under the pointer, István 2026-12-22)
  });
  // Pictures are changed from ⋯ menus (István 2026-12-29): Upload, From Pineart and, when there is one, Remove; never by a button
  // inside a window. One hidden input serves them all; the last menu opened is the one whose choice arrives, cropped to `shape`.
  let picInput = null, picSave = null, picShape = "square";
  function pictureEntries(what, shape, save, remove) {
    if (!picInput) {
      picInput = h("input", { type: "file", accept: "image/*", hidden: true });
      document.body.append(picInput);
      picInput.addEventListener("change", async () => {
        let file = picInput.files[0];
        const done = picSave;
        picInput.value = "";
        if (!file || !done) return;
        file = await cd.crop(file, picShape);
        if (file) done(file);
      });
    }
    picSave = save; picShape = shape;
    return cd.pictureEntries(picInput, { what, remove });
  }
  const coverEntries = (item) => pictureEntries("cover", "cover", async (file) => {
    try { await call("mediaSetCover", { uid: item.uid }, { file }); cd.toast(t("Cover changed"), { level: "quiet" }); await load(); } catch (e) { failed(); }
  }, item.own_cover ? async () => {
    try { await call("mediaClearCover", { uid: item.uid }); cd.toast(t("Your cover removed"), { level: "quiet" }); await load(); } catch (e) { failed(); }
  } : null);
  const coverMenu = (anchor, item) => cd.menu(anchor, coverEntries(item), { label: t("Cover") });
  // A collection's cover, saved at once; `after` runs once it is saved.
  const collectionCoverEntries = (c, after) => {
    const send = async (file, said) => {
      const form = new FormData();
      if (file) form.append("file", file, "picture.png");
      try { await call("mediaCollectionPicture", { uid: c.uid }, form); cd.toast(said, { level: "quiet" }); await load(); if (after) after(); } catch (e) { failed(); }
    };
    return pictureEntries("cover", "square", (file) => send(file, t("Cover changed")), c.picture ? () => send(null, t("Cover removed")) : null);
  };
  async function findOne(item) {
    try {
      const got = await call("mediaCareFind", undefined, { uids: [item.uid] });
      careKept.clear();
      if (got.found) { cd.toast(t("Details found. Look them over in Review before they are written.")); location.hash = "#/care/review"; }
      else cd.toast(t("The sources found nothing sure for %(t)s.", { t: item.title }), { level: "quiet" });
    } catch (e) { failed(); }
  }
  async function forgetPlace(item) {
    try {
      await call("mediaForgetPlace", { uid: item.uid });
      cd.toast(t("Progress removed from %(t)s", { t: item.title }), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }
  async function deleteItem(item) {
    const withFile = item.files && item.files.length;
    const ok = await cd.confirm(withFile ? t("Delete %(t)s? Its files go to the bin, where you can put them back.", { t: item.title }) : t("Delete %(t)s?", { t: item.title }),
      { confirmLabel: t("Delete"), danger: true });
    if (!ok) return;
    try {
      await call("mediaDelete", { uid: item.uid });
      open = null;
      if (route().name === "item") { if (history.length > 1) history.back(); else location.hash = "#/"; }
      cd.toast(t("%(t)s deleted", { t: item.title }), { level: "quiet" });
      await load();
    } catch (e) { failed(); }
  }

  // ---- the player: films and episodes from the server, full screen ----
  let player = null;
  async function play(videoId, item) {
    let info;
    try { info = await call("videoItem", { video_id: videoId }); } catch (e) { failed(); return; }
    const title = item.type === "film" || !info.episode ? item.title : `${item.title} · S${info.season || 1} E${info.episode}`;
    const stage = h("div", { class: "plk-player", role: "dialog", "aria-modal": "true", "aria-label": title });
    const video = h("video", { playsinline: true, preload: "metadata", crossorigin: "use-credentials" });
    const wait = h("div", { class: "plk-player-wait" }, t("Preparing this video for the browser. It is done once."));
    const btn = (what, name, label) => h("button", { type: "button", class: "icon-btn", "data-video": what, title: label, "aria-label": label }, ...(Array.isArray(name) ? name : [icon(name)]));
    const shows = (a, b) => [h("span", { "data-video-show": a }, icon(a === "paused" ? "play" : "volume-2")), h("span", { "data-video-show": b, hidden: true }, icon(b === "playing" ? "pause" : "volume-x"))];
    const subs = info.subtitles && info.subtitles.length ? h("button", { type: "button", class: "icon-btn", title: t("Subtitles"), "aria-label": t("Subtitles"), onclick: (e) => subMenu(e.currentTarget, video) }, icon("captions")) : null;
    const controls = h("div", { class: "plk-player-bar" },
      btn("toggle", shows("paused", "playing"), t("Play")), btn("back", "rotate-ccw", t("Back 10 seconds")), btn("forward", "rotate-cw", t("Forward 10 seconds")),
      h("span", { class: "plk-player-time", "data-video-time": true }, "0:00"),
      cd("slider", { class: "plk-player-seek", label: t("Position"), "data-video-seek": true }, h("span", { class: "plk-player-fill", "data-fill": true })),
      h("span", { class: "plk-player-time", "data-video-length": true }, "0:00"),
      btn("mute", shows("sound", "muted"), t("Mute")), subs, h("button", { type: "button", class: "btn btn-ghost btn-sm", "data-video": "speed", title: t("Speed"), "aria-label": t("Speed") }, "1×"),
      btn("full", "maximize-2", t("Full screen")));
    const top = h("div", { class: "plk-player-top" }, h("button", { type: "button", class: "icon-btn", title: t("Close"), "aria-label": t("Close"), onclick: () => stop() }, icon("x")), h("strong", {}, title));
    stage.append(video, wait, top, controls);
    document.body.append(stage);
    document.body.classList.add("plk-playing");
    let saved = 0, closed = false;
    const save = (force) => {
      if (!video.duration || (!force && Math.abs(video.currentTime - saved) < 10)) return;
      saved = video.currentTime;
      call("videoPlace", { video_id: videoId }, { position: video.currentTime, duration: video.duration }).catch(() => {});
    };
    const tick = setInterval(() => { if (!video.paused) save(false); }, 15000);
    video.addEventListener("pause", () => save(true));
    video.addEventListener("ended", () => { save(true); setTimeout(() => stop(), 600); });
    const keys = (e) => { if (e.key === "Escape" && !document.fullscreenElement) stop(); };
    document.addEventListener("keydown", keys);
    async function stop() {
      if (closed) return;
      closed = true;
      clearInterval(tick);
      document.removeEventListener("keydown", keys);
      save(true);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      video.pause();
      video.removeAttribute("src");
      video.load();
      stage.remove();
      document.body.classList.remove("plk-playing");
      player = null;
      setTimeout(load, 400);
    }
    player = { stop };
    let state = info.state;
    if (state !== "ready") {
      try { state = (await call("videoPrepare", { video_id: videoId })).state; } catch (e) { state = "failed"; }
      while (!closed && state === "running") {
        await new Promise((ok) => setTimeout(ok, 3000));
        try { state = (await call("videoItem", { video_id: videoId })).state; } catch (e) { state = "failed"; }
      }
      if (closed) return;
      if (state !== "ready") { wait.textContent = t("This video cannot be played in the browser: %(why)s", { why: state }); return; }
    }
    wait.remove();
    (info.subtitles || []).forEach((s) => video.append(h("track", { kind: "subtitles", label: s.label, src: `/api/v1/media/videos/${videoId}/subtitles/${encodeURIComponent(s.id)}` })));
    video.src = `/api/v1/media/videos/${videoId}/file`;
    cd.video(video, { controls, stage, keys: document, active: () => !closed, fullClass: "is-full" });
    video.addEventListener("loadedmetadata", () => {
      if (info.position > 10 && !info.watched && info.position < (video.duration || Infinity) - 30) video.currentTime = info.position;
      video.play().catch(() => {});
    }, { once: true });
  }
  function subMenu(anchor, video) {
    const tracks = [...video.textTracks];
    const on = tracks.find((tr) => tr.mode === "showing");
    cd.menu(anchor, [{ label: t("Off"), checked: !on, onSelect: () => tracks.forEach((tr) => { tr.mode = "disabled"; }) }, null]
      .concat(tracks.map((tr) => ({ label: tr.label, checked: tr === on, onSelect: () => tracks.forEach((x) => { x.mode = x === tr ? "showing" : "disabled"; }) }))), { label: t("Subtitles") });
  }

  // ---- filters (the header's Filters button) and the search field ----
  function change(fields) {
    for (const [k, v] of Object.entries(fields)) { if (v === "" || v == null) delete f[k]; else f[k] = v; }
    try { sessionStorage.setItem(FKEY, JSON.stringify(f)); } catch (e) { /* storage blocked */ }
    render();
    if (filtersPanel && !filtersPanel.hidden) drawFilters();
  }
  const opt = (label, on, onClick) => h("button", { type: "button", class: "header-filter-opt", "aria-pressed": on ? "true" : "false", onclick: (e) => { e.stopPropagation(); onClick(); } }, label);
  const group = (label, ...options) => h("div", { class: "header-filters-group" }, h("div", { class: "header-filters-label" }, label), h("div", { class: "header-filters-options" }, ...options));
  // DL-5: one view menu, the same on every collection: the view as three icons, the sort, what shows, then the row that makes
  // this collection's choice the one for every collection, or drops it to follow that one.
  function viewGroups(key, groups) {
    const s = shows(key), mine = key.startsWith("c:"), c = mine ? collections().find((x) => "c:" + x.uid === key) : null;
    const set = (field, v) => saveView({ [field]: { [key]: v } });
    groups.push(h("div", { class: "header-filters-group" }, h("div", { class: "header-filters-label" }, t("View")),
      h("div", { class: "header-filters-options plk-view-style", role: "group", "aria-label": t("View") },
        ...LAYOUTS.map(([v, n, ic]) => h("button", { type: "button", class: "header-filter-opt plk-view-pick", "aria-pressed": s.layout === v ? "true" : "false", title: t(n), "aria-label": t(n), onclick: (e) => { e.stopPropagation(); set("views", v); } }, icon(ic))))));
    const sorts = (mine ? [["manual", c && c.rules ? "By its rules" : "Your order"]] : []).concat(ORDERS);
    groups.push(group(t("Sort"), ...sorts.map(([v, n]) => opt(t(n), s.order === v, () => set("orders", v)))));
    groups.push(group(t("Show"), opt(t("Status groups"), s.group, () => set("groups", s.group ? "off" : "status"))));
    if (s.layout === "table") groups.push(group(t("Columns"), ...COLUMNS.map(([k, n]) => opt(t(n), s.columns.includes(k), () => set("columns", s.columns.includes(k) ? s.columns.filter((x) => x !== k) : s.columns.concat([k]))))));
    const p = listPrefs(), now = { views: s.layout, orders: s.order, groups: s.group ? "status" : "off", columns: s.columns };
    const everywhere = () => saveView(Object.fromEntries(VIEW_FIELDS.map((field) => [field, Object.assign(Object.fromEntries(Object.keys(p[field] || {}).map((k) => [k, null])), { "*": now[field] })])));
    const follow = () => saveView(Object.fromEntries(VIEW_FIELDS.map((field) => [field, { [key]: null }])));
    const pill = (label, title, onClick) => h("button", { type: "button", class: "btn btn-ghost btn-sm btn-keep-label", title, onclick: (e) => { e.stopPropagation(); onClick(); } }, label);
    groups.push(h("div", { class: "header-filters-group plk-view-defaults" }, h("div", { class: "header-filters-label" }),
      h("div", { class: "header-filters-options" }, pill(t("Use everywhere"), t("Use this view for every collection"), everywhere),
        s.own ? pill(t("Use the default"), t("Show this collection as every collection shows"), follow) : null)));
  }
  function drawFilters() {
    const page = route().name, groups = [];
    const key = viewKey(route());
    if (key) viewGroups(key, groups);
    // The kind first, where the header's Books, Comics and Shows were.
    if (KIND_PAGES.has(page)) {
      const have = KINDS.filter(([k]) => lib.items.some((i) => typeOf(i.type) === k));
      if (have.length > 1 || f.kind) groups.push(group(t("Kind"), opt(t("Any"), !f.kind, () => change({ kind: "" })), ...have.map(([k, n]) => opt(t(n), f.kind === k, () => change({ kind: k })))));
    }
    if (page === "series" || page === "collection" || page === "list") {
      groups.push(group(t("Status"), opt(t("Any"), !f.status, () => change({ status: "" })), ...STATUSES.map((s) => opt(t(NEUTRAL[s]), f.status === s, () => change({ status: s }))),
        opt(t("No status"), f.status === "none", () => change({ status: "none" }))));
    }
    // On the server (MG-9, Library's and Movies' Browse before): only what has its file here, to read or play.
    if ((page === "list" || page === "collection") && lib.items.some(onServer)) {
      groups.push(group(t("Where"), opt(t("Any"), !f.server, () => change({ server: "" })), opt(t("On the server"), !!f.server, () => change({ server: "1" }))));
    }
    // Browse's kind and genre (István 2027-01-02: the filters live in the search bar, not in rows on the page).
    if (page === "search") {
      const kind = FIND_KINDS.some(([k]) => k === f.find) ? f.find : "";
      groups.push(group(t("Kind"), opt(t("Any"), !kind, () => change({ find: "", genre: "", year: "" })), ...FIND_KINDS.map(([k, n]) => opt(t(n), kind === k, () => change({ find: k, genre: "", year: "" })))));
      if (kind === "anime" || kind === "manga") groups.push(group(t("Genre"), opt(t("Any"), !f.genre, () => change({ genre: "" })), ...browseGenres(kind).map((g) => opt(t(g), f.genre === g, () => change({ genre: g })))));
    }
    if (page === "list") {
      const have = counted("genres").map(([g]) => g);
      if (have.length) groups.push(group(t("Genre"), opt(t("Any"), !f.shelf_genre, () => change({ shelf_genre: "" })), ...have.map((g) => opt(t(g), f.shelf_genre === g, () => change({ shelf_genre: g })))));
    }
    if (!groups.length) groups.push(h("p", { class: "header-filters-none" }, t("This page has no filters of its own.")));
    const foot = h("div", { class: "header-filters-foot" });
    if (activeChips().length) foot.append(h("button", { type: "button", class: "btn btn-ghost btn-sm btn-keep-label", onclick: (e) => { e.stopPropagation(); change({ kind: "", find: "", status: "", genre: "", year: "", shelf_genre: "", server: "" }); } }, t("Clear all")));
    foot.append(h("span", { class: "spacer" }), h("button", { type: "button", class: "btn btn-sm primary btn-keep-label", "data-filters-done": "", onclick: (e) => { e.stopPropagation(); closeFilters(); } }, t("Done")));
    filtersPanel.replaceChildren(...groups, foot);
  }
  // Every filter on is a pill in the search field, the kind first; none on: everything.
  function activeChips() {
    const page = route().name, chips = [];
    if (f.kind && KIND_PAGES.has(page)) chips.push([t((KINDS.find(([k]) => k === f.kind) || [f.kind, f.kind])[1]), "kind"]);
    if ((page === "series" || page === "collection" || page === "list") && f.status) chips.push([f.status === "none" ? t("No status") : t(NEUTRAL[f.status]), "status"]);
    if (page === "list" && f.shelf_genre) chips.push([t(f.shelf_genre), "shelf_genre"]);
    if ((page === "list" || page === "collection") && f.server) chips.push([t("On the server"), "server"]);
    const kinds = findKinds(), kind = kinds.length === 1 ? kinds[0] : "";
    if (page === "search" && inView().length > 1 && inView().includes(f.find)) chips.push([kindLabel(f.find), "find"]);
    if (page === "search" && f.genre && ["anime", "manga"].includes(kind)) chips.push([t(f.genre), "genre"]);
    if (page === "search" && f.year && ["anime", "manga"].includes(kind)) chips.push([String(f.year), "year"]);
    return chips;
  }
  function paintFilters() {
    if (!form) return;
    form.querySelectorAll(".plk-field-chip").forEach((el) => el.remove());
    const at = field.closest(".search-field, .cc-search-field") || field;
    const chips = activeChips();
    chips.forEach(([label, key]) => at.before(h("button", { type: "button", class: "header-filter-chip plk-field-chip", title: t("Remove this filter"), onclick: (e) => { e.stopPropagation(); change(key === "find" ? { [key]: "", find: "", genre: "", year: "" } : { [key]: "" }); } }, label, icon("x"))));
    filtersButton.classList.toggle("is-on", chips.length > 0);
    let badge = filtersButton.querySelector("span");
    if (chips.length) { if (!badge) { badge = h("span", { class: "explorer-view-badge" }); filtersButton.append(badge); } badge.textContent = String(chips.length); } else if (badge) badge.remove();
    const page = route().name;
    field.setAttribute("aria-label", page === "search" ? t("Search your library and the sources") : t("Search your library"));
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
    filtersPanel.style.width = Math.min(460, window.innerWidth - 16) + "px";
    filtersPanel.hidden = false;
    // Below its own button, or above it when there is more room (rule F15).
    cd.place(filtersPanel, { anchor: filtersButton, gap: 6 });
    filtersRelease = cd.floating.open(closeFilters, { panel: filtersPanel, anchor: filtersButton });
    filtersButton.setAttribute("aria-expanded", "true");
  }
  if (filtersButton) {
    filtersButton.setAttribute("aria-haspopup", "dialog");
    filtersButton.setAttribute("aria-label", t("View, sort and filter"));
    filtersButton.setAttribute("title", t("View, sort and filter"));
    filtersButton.setAttribute("aria-expanded", "false");
    filtersButton.addEventListener("click", (e) => { e.stopPropagation(); if (filtersPanel.hidden) openFilters(); else closeFilters(); });
    document.addEventListener("click", (e) => { if (!filtersPanel.hidden && !filtersPanel.contains(e.target) && !e.target.closest(".action-menu-panel, [role=menu]")) closeFilters(); });
    window.addEventListener("resize", closeFilters);
  }
  // Typing searches the list in view; on Home it goes to Search, which also asks the sources.
  if (field) {
    field.addEventListener("input", () => {
      query = field.value;
      const r = route();
      if (["home", "item", "found"].includes(r.name) && query.trim()) { carry = true; location.hash = SEARCH_HREF; return; }
      if (SEARCHED.includes(r.name)) cd.searchKeep.write(query);
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, r.name === "search" ? 350 : 80);
    });
    field.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); render(); } });
  }

  // ---- the sidebar: folded to the icon rail by the header's sidebar button (kept on this browser), a drawer on a phone ----
  const FOLDED = "plack-side-folded";
  try { if (localStorage.getItem(FOLDED)) document.body.classList.add("app-rail"); } catch (e) { /* storage blocked */ }
  function drawer(on) {
    document.body.classList.toggle("plk-drawer-open", on);
    scrim.hidden = !on;
    if (drawerButton) drawerButton.setAttribute("aria-expanded", String(on));
  }
  if (drawerButton) drawerButton.addEventListener("click", () => {
    if (window.matchMedia("(min-width:721px)").matches) {
      const flip = () => {
        const fold = document.body.classList.toggle("app-rail");
        try { localStorage.setItem(FOLDED, fold ? "1" : ""); } catch (e) { /* storage blocked */ }
      };
      if (window.ccMotion) window.ccMotion.glide([view], flip); else flip();
      return;
    }
    drawer(!document.body.classList.contains("plk-drawer-open"));
  });
  scrim.addEventListener("click", () => drawer(false));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || player || cd.menu.isOpen() || cd.window.isOpen()) return;
    if (filtersPanel && !filtersPanel.hidden) { closeFilters(); filtersButton.focus(); return; }  // floating panels close on Esc (rules)
    if (document.body.classList.contains("plk-drawer-open")) drawer(false);
  });
  // A searched page reached by Back or Forward takes its words from its address; one reached by a link keeps what is typed
  // (moving from Search to a list narrows that list too, as before) and writes it into its own address.
  function takeQuery() {
    const r = route();
    if (!SEARCHED.includes(r.name)) { query = ""; if (field) field.value = ""; return; }
    if (cd.keep.traverse() || "q" in r.params || !carry && !query) query = cd.searchKeep.read();
    carry = false;
    if (field) field.value = query;
    cd.searchKeep.write(query);
  }
  window.addEventListener("hashchange", () => {
    closeFilters(); drawer(false); if (route().name !== "item") open = null;
    takeQuery();
    view.scrollTop = 0;
    render();
  });
  // Back from the reader: the place read may have moved on.
  window.addEventListener("pageshow", (e) => { if (e.persisted) load(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && loaded && !player) load(); });

  window.ccPlack = { h, icon, route, render, openItem, play };
  view.replaceChildren();  // the kept copy of the library is drawn in a moment, without a "Loading" line
  // An entry asked for by its address (/plack?open=<uid>, where the old Library's links now land) opens on its own page, in its own part.
  asked = new URLSearchParams(location.search).get("open") || "";
  if (asked) history.replaceState(null, "", location.pathname + location.hash);
  if (SEARCHED.includes(route().name)) { query = cd.searchKeep.read(); if (field) field.value = query; }  // a reload keeps the search
  // Library care needs no library to draw its bar and its kept lists (István 2027-01-02: the bar came a few seconds late): it is
  // drawn at once, and again when the library arrives only if something changed.
  if (route().name === "care") { try { draw(); drawnAt = location.hash; } catch (e) { console.error(e); } }
  load();
  careFollow().catch(() => {});  // a run started before this page was opened is followed too
})();
