// The Documents workshop (templates/documents_designer.html, texign/designer.py). The document is one JSON object: its parts
// (modules) on the left; its pages drawn by the server (/documents/doc/preview) in the middle; on the right the settings of the part
// picked in the list or on the pages, or the whole document's design and details while none is. Notes from the Notebook are dragged
// onto the pages. Every change is saved to its file (/documents/doc) and drawn again. Undo and Redo are the header bar's.
(function () {
  "use strict";
  const root = document.querySelector("[data-designer]");
  if (!root) return;
  const t = (s, v) => (window.t ? window.t(s, v) : s);
  const $ = (sel, box) => (box || root).querySelector(sel);
  const $$ = (sel, box) => Array.from((box || root).querySelectorAll(sel));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const icon = (name) => cd.icon(name);
  const toast = (m) => cd.toast(m);
  const path = root.dataset.path;

  let doc = JSON.parse($("[data-dd-doc]").textContent);
  let choices = { sources: [], maps: [], pictures: [], themes: [], modules: [], design: {}, details: [], front: {} };
  let open = null; // the id of the part being edited
  const picked = new Set(); // the parts picked together (two or more), with Ctrl/Cmd or Shift; empty while one or none is
  let anchor = null; // where a Shift-click range starts: the part clicked last
  let zoom = 1;
  let answers = false; // the pages show the answer sheet
  let variant = 0; // which variant of an exam the pages show
  let bankInfo = { parts: {}, shortages: [] }; // how many questions of the bank fit each bank part (Teaching)
  const history = { stack: [JSON.stringify(doc)], pos: 0 };

  async function api(url, body) {
    const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || j.detail || "HTTP " + r.status);
    }
    return r;
  }

  // ------------------------------------------------------------------ saving, drawing, undo

  let saveTimer = null, drawTimer = null, drawSeq = 0;
  function changed(redraw) {
    const snap = JSON.stringify(doc);
    if (history.stack[history.pos] !== snap) {
      history.stack = history.stack.slice(0, history.pos + 1);
      history.stack.push(snap);
      if (history.stack.length > 200) history.stack.shift();
      history.pos = history.stack.length - 1;
      drawUndo();
    }
    $("[data-dd-saved]").textContent = t("Saving…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 600);
    clearTimeout(drawTimer);
    drawTimer = setTimeout(drawPages, 350);
    if (redraw) drawModules();
    fetchBankSoon();
  }
  async function save() {
    try {
      const r = await api("/documents/doc", { path, doc });
      const j = await r.json();
      if (j.doc) { document.title = j.doc.title + " · " + t("Documents"); const tt = $("[data-dd-title]"); if (tt) tt.textContent = j.doc.title; }
      $("[data-dd-saved]").textContent = t("Saved in %(a)s", { a: path.split("/").slice(-1)[0] });
    } catch (e) { $("[data-dd-saved]").textContent = t("Not saved: %(a)s", { a: e.message }); }
  }
  // capitals only for a single word (István 2026-12-12): a heading, a strong word or a label of one word is marked for them
  function markSingleWords(root) {
    root.querySelectorAll(".dp-em-case :is(.dp-h1, .dp-body h3, .dp-body strong, .dp-body b), .dp-band-line > span, .dp-thesis-kind, .dp-chapter-word, .dp-cover-org").forEach((n) => {
      const words = (n.textContent || "").trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
      n.classList.toggle("is-word", words.length === 1);
    });
  }
  async function drawPages() {
    const mine = ++drawSeq;
    try {
      const r = await api("/documents/doc/preview", { doc, answers, variant, hyphens: true });
      const html = await r.text();
      if (mine !== drawSeq) return;
      const box = $("[data-dd-pages]");
      const top = box.scrollTop;
      box.innerHTML = html;
      applyZoom();
      markSingleWords(box);  // before the pages are laid out: binding a short word to the next can carry a line over
      await picturesIn(box);
      if (document.fonts) await document.fonts.ready;  // and with the paper's own fonts, or lines measure short
      if (mine !== drawSeq) return;
      layOut(box);
      box.scrollTop = top;
      furnish(box);
      drawStrip(box);
      if (pendingQuestion) { const q = $(`[data-question="${pendingQuestion}"]`, box); if (q) q.scrollIntoView({ block: "center" }); }
      $$("[data-part]", box).forEach((p) => {
        p.draggable = !!locate(p.dataset.part);
        p.classList.toggle("is-on", p.dataset.part === open || picked.has(p.dataset.part));
        p.addEventListener("click", (e) => { e.stopPropagation(); pick(p.dataset.part, e); });
      });
      applyZoom();
    } catch (e) { toast(e.message); }
  }
  // Pages true to their paper (István 2026-12-17 21:16): a sheet is as large as its page; parts that run over go on to the next sheet,
  // split between their own pieces (a section's parts, a text's paragraphs, a list's questions) where one part is longer than a page.
  // With Fit on one page each page's parts grow or shrink together to fill it instead, as they print.
  async function picturesIn(box) {
    const imgs = $$("img", box);
    imgs.forEach((i) => { i.loading = "eager"; });
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((ok) => { i.addEventListener("load", ok, { once: true }); i.addEventListener("error", ok, { once: true }); setTimeout(ok, 2500); }))));
  }
  const FIXED = ".dp-cover, .dp-thesis, .dp-bandpage";
  const HEADS = "h1, h2, h3, h4, h5, h6, .dp-caption, caption, figcaption";
  const SPLITS = ".dp-part, .dp-section, .dp-body, .dp-exercise, ol, ul, .dp-col, .dp-dated, .dp-fields, .dp-glossary, .dp-timeline";
  // Footnotes print at the foot of the page that holds their mark, numbered through the document: each sheet keeps a box of
  // its own notes at its foot, and its text stops above it.
  function footnotes(sheet, upto) {
    // `upto`: only the notes marked before it (what TeX has put on the page when it gets there)
    const refs = $$(".dp-fn", sheet).filter((r) => !r.closest(".dp-fnbox") && (!(upto instanceof Node) || r.compareDocumentPosition(upto) & Node.DOCUMENT_POSITION_FOLLOWING));
    let box = sheet.querySelector(":scope > .dp-fnbox");
    if (!refs.length) { if (box) box.remove(); return null; }
    if (!box) box = el("div", "dp-fnbox");
    // the box stays after the page's last piece, so that a part moved onto the page later still follows the one before it
    const foot = sheet.querySelector(":scope > .dp-colophon-foot, :scope > .dp-foot");
    if (box.nextElementSibling !== foot || box.parentElement !== sheet) sheet.insertBefore(box, foot);
    box.replaceChildren(...refs.map((r) => { const n = el("p"); n.append(el("span", "dp-fn-num", r.textContent)); n.insertAdjacentHTML("beforeend", r.dataset.note || ""); return n; }));
    return box;
  }
  function pageBottom(sheet, upto) {
    const box = footnotes(sheet, upto), cs = getComputedStyle(sheet);
    return sheet.getBoundingClientRect().bottom - parseFloat(cs.paddingBottom || 0) - (box ? box.offsetHeight + parseFloat(getComputedStyle(box).marginTop || 0) : 0);
  }
  const lastPiece = (sheet) => [...sheet.children].filter((k) => !k.matches(".dp-fnbox, .dp-colophon-foot")).pop();
  // TeX fills a page to its last baseline and lets that line's depth hang up to \maxdepth (5pt) below: a line box may too.
  // And every gap between blocks may shrink by a twentieth of a line when a page is a little too full, so a page holds
  // that much more before it breaks.
  // a part that prints nothing yet: only its hint for the editor (a picture or map not chosen, text not written)
  const unprinted = (k) => {
    if (k.matches(".dp-part[data-unprinted]")) return true;
    // a part shown only for the other sheet (the answer key on the worksheet) is greyed here and prints nothing on this one
    if (k.matches(".dp-part.dp-show-answers") && !k.closest(".is-answers")) return true;
    if (k.matches(".dp-part.dp-show-sheet") && k.closest(".is-answers")) return true;
    if (!k.matches(".dp-part") || !k.querySelector(".dp-empty, :scope > .dp-figure > .dp-placeholder")) return false;
    const c = k.cloneNode(true);
    $$(".dp-empty, .dp-placeholder, figcaption, .dp-only", c).forEach((x) => x.remove());
    return !c.textContent.trim() && !c.querySelector("img, svg:not(.icon), table, hr, .dp-line, i");
  };
  const hang = (sheet) => {
    const gaps = $$(":scope > .dp-part, :scope > * > .dp-part, .dp-body > * + *", sheet).length;
    // a picture or map not chosen yet prints nothing (not even its caption): its bar does not count against the page
    const unprintedHeight = $$(":scope > .dp-part", sheet).filter(unprinted)
      .reduce((n, k) => n + k.getBoundingClientRect().height + parseFloat(getComputedStyle(k).marginTop || 0), 0);
    return 5 * 0.9408 * zoom + 0.05 * (parseFloat(getComputedStyle(sheet).lineHeight) || 0) * gaps + unprintedHeight;
  };
  // \needspace{5\baselineskip} before every exercise (texign-exercises): a question that starts with less than five lines of room
  // left on the page begins the next page instead
  const needsRoom = (k, sheet) => {
    if (!k || !k.matches(".dp-part") || !k.querySelector(":scope > .dp-exercise")) return false;
    const line = parseFloat(getComputedStyle(sheet).lineHeight) || 0, room = pageBottom(sheet, k) - k.getBoundingClientRect().top;
    return room > 0 && room < 5 * line - 1;
  };
  // texign-layout's \__texign_need: a section heading that starts with less than nine lines of room left on the page (a subsection six,
  // a subsubsection five) begins the next page instead, unless it follows another heading straight away or already opens the page
  const HEADING = "h3, h4, h5, .dp-h1";
  function linesNeeded(h) {
    if (h.matches(".dp-h1")) return h.querySelector(".dp-chapter") ? 0 : 9;
    const under = !!h.closest(".dp-part:has(> .dp-h1 > .dp-num)");  // a note under its own numbered title: its headings one level lower
    const level = { H3: 1, H4: 2, H5: 3 }[h.tagName] + (under ? 1 : 0);
    return [0, 9, 6, 5][Math.min(level, 3)];
  }
  const afterHeading = (h) => {
    for (let k = h; k && !k.matches(".dp-sheet"); k = k.parentElement) {
      const prev = k.previousElementSibling;
      if (prev) return prev.matches(HEADING);
    }
    return true;  // nothing before it on the page
  };
  function needyHeading(p, sheet) {
    const line = parseFloat(getComputedStyle(sheet).lineHeight) || 0, first = sheet.firstElementChild;
    const top0 = first ? first.getBoundingClientRect().top : 0;
    for (const h of [...(p.matches(HEADING) ? [p] : []), ...$$(HEADING, p)]) {
      const n = linesNeeded(h);
      if (!n || h.closest(".dp-contents, .dp-fit, .dp-exercise, .dp-section-head, .dp-col")) continue;
      const top = h.getBoundingClientRect().top, room = pageBottom(sheet, h) - top;
      if (room <= 0) return null;
      if (top - top0 < 4 || afterHeading(h)) continue;
      if (room < n * line - 1) return h;
    }
    return null;
  }
  // `target` and all that follows it inside `top` move to a twin of `top` (for the next sheet), the parts it sits in copied around it;
  // null when nothing comes before it inside `top`
  function cutBefore(top, target) {
    let any = false;
    for (let k = target; k && k !== top; k = k.parentElement) if (k.previousElementSibling) any = true;
    if (!any) return null;
    let twin = null, child = target;
    for (let at = target.parentElement; ; at = at.parentElement) {
      const copy = at.cloneNode(false);
      if (twin) copy.append(twin);
      let k = twin ? child.nextElementSibling : child;
      while (k) { const next = k.nextElementSibling; copy.append(k); k = next; }
      twin = copy;
      if (at === top) break;
      child = at;
    }
    return twin;
  }
  function overflows(sheet) { const last = lastPiece(sheet); return !!last && last.getBoundingClientRect().bottom > pageBottom(sheet) + hang(sheet); }
  // A paragraph running over the foot breaks between two lines, as in print: at least three lines stay and three go over (\clubpenalties, \widowpenalties in texign-layout)
  // (otherwise it goes whole). The lines that go over become a paragraph of their own, marked as the same one going on.
  function splitPara(p, sheet) {
    const limit = pageBottom(sheet) + hang(sheet), starts = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode;
      for (let i = 0; i < n.data.length; i++) if (n.data[i] !== " " && (i === 0 || n.data[i - 1] === " ")) starts.push([n, i]);
    }
    const r = document.createRange(), box = ([n, i]) => { r.setStart(n, i); r.setEnd(n, i + 1); return r.getBoundingClientRect(); };
    const lines = [];
    starts.forEach((w) => { const b = box(w); if (!lines.length || b.top > lines[lines.length - 1].top + 2) lines.push({ top: b.top, bottom: b.bottom, at: w }); });
    let cut = lines.findIndex((l) => l.bottom > limit);
    if (cut < 0) return null;
    if (lines.length - cut < 3) cut = lines.length - 3;
    if (cut < 3) return null;
    const rest = document.createRange();
    rest.setStart(lines[cut].at[0], lines[cut].at[1]); rest.setEndAfter(p.lastChild);
    const twin = p.cloneNode(false);
    twin.classList.add("is-cont");
    twin.append(rest.extractContents());
    return twin;
  }
  function newSheet(after, like) {
    const next = like.cloneNode(false); next.removeAttribute("data-part"); next.removeAttribute("data-opens"); next.classList.remove("is-on", "is-long");
    after.after(next);
    return next;
  }
  // `node` is the last thing on `sheet` and runs over: its last pieces move to a twin of it (for the next sheet) until it fits; when
  // its one piece left is still too long, that piece is split in turn. Returns the twin, or null when nothing could move.
  function split(node, sheet) {
    if (node.matches(".dp-body > p")) return splitPara(node, sheet);
    if (!node.matches(SPLITS) || node.matches(".dp-columns")) return null;
    const pieces = () => [...node.children].filter((k) => !k.matches(".dp-only"));
    if (!pieces().length) return null;
    const twin = node.cloneNode(false);
    const straddles = (k) => k.matches(".dp-body > p, " + SPLITS) && !k.matches(".dp-columns") && k.getBoundingClientRect().top < pageBottom(sheet);
    for (let guard = 0; guard < 200; guard++) {
      while (overflows(sheet) && pieces().length > 1 && !straddles(node.lastElementChild)) twin.prepend(node.lastElementChild);
      while (pieces().length > 1 && needsRoom(node.lastElementChild, sheet)) twin.prepend(node.lastElementChild);
      if (!overflows(sheet)) break;
      const inner = split(node.lastElementChild, sheet);  // the piece at the foot breaks in its turn (a paragraph between lines)
      if (inner) twin.prepend(inner);
      if (!overflows(sheet) || pieces().length < 2) break;
      twin.prepend(node.lastElementChild);  // it could not break: it goes over whole
    }
    if (!twin.children.length) return null;
    // a heading never stays alone at the foot of a page: it goes over with its text (as LaTeX keeps a heading with what follows),
    // unless it already stands at the top of this page
    // (a piece whose words all went over, such as a question that left only its hidden number behind, does not count)
    const kept = pieces().filter((k) => k.innerText.trim());
    const first = sheet.firstElementChild;
    if (kept.length && kept.every((k) => k.matches(HEADS)) && first && kept[0].getBoundingClientRect().top - first.getBoundingClientRect().top > 4) {
      pieces().filter((k) => !kept.includes(k)).forEach((k) => k.remove());
      twin.prepend(...kept);
      node.remove();
    }
    // nor does a heading stay last on the page while all its text went over
    for (let words = pieces().filter((k) => k.innerText.trim()); node.isConnected && words.length > 1 && words[words.length - 1].matches(HEADS); words.pop()) {
      twin.prepend(words[words.length - 1]);
    }
    if (node.tagName === "OL") twin.start = (node.start || 1) + node.children.length;
    return twin;
  }
  function paginate(dp) {
    $$(".dp-sheet", dp).filter((x) => !x.matches(FIXED)).forEach((first) => {
      const startsPage = (p) => p.matches(".dp-break.is-soft") || !!p.querySelector(":scope > .dp-break.is-soft");
      const soft = [...first.children].slice(1).some(startsPage);
      if (!overflows(first) && !soft) return;
      const pieces = [...first.children];
      first.replaceChildren();
      let cur = first;
      pieces.forEach((p) => {
        if (startsPage(p)) {  // a section that starts on a new page (Start on a new page) begins a new sheet
          if (cur.children.length) cur = newSheet(cur, first);
          if (p.matches(".dp-break")) return;
        }
        cur.append(p);
        if (cur.children.length > 1 && needsRoom(p, cur)) { p.remove(); cur = newSheet(cur, first); cur.append(p); }
        for (let h, guard = 0; (h = needyHeading(p, cur)) && guard < 40; guard++) {
          const twin = cutBefore(p, h);
          if (twin) { cur = newSheet(cur, first); cur.append(twin); p = twin; continue; }
          if (cur.children.length > 1) { p.remove(); cur = newSheet(cur, first); cur.append(p); continue; }
          break;
        }
        let guard = 0;
        while (overflows(cur) && guard++ < 80) {
          const twin = split(p, cur);
          if (twin) { cur = newSheet(cur, first); cur.append(twin); p = twin; continue; }
          if (cur.children.length > 1) { p.remove(); cur = newSheet(cur, first); cur.append(p); continue; }  // it goes whole on to the next page
          cur.classList.add("is-long"); cur.dataset.long = t("Longer than a page");
          break;
        }
      });
    });
  }
  function fitSheets(dp) {
    $$(".dp-sheet", dp).filter((x) => !x.matches(FIXED)).forEach((sheet) => {
      let box = sheet.querySelector(":scope > .dp-fit");
      if (!box) { box = el("div", "dp-fit"); box.append(...[...sheet.childNodes]); sheet.append(box); }
      ["--dp-fit-w", "--dp-fit-s", "--dp-fit-x", "--dp-fit-y"].forEach((k) => box.style.removeProperty(k));
      const cs = getComputedStyle(sheet);
      const W = sheet.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const H = sheet.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      // as in print (pages.FIT_LATEX): the largest scale at which the parts, set at the width W / scale, fit the page
      const at = (scale) => { box.style.setProperty("--dp-fit-w", W / scale + "px"); return box.offsetHeight || 1; };
      const room = H - 4 * (parseFloat(cs.lineHeight) || 0);  // \textheight - 4\baselineskip, as the print leaves
      let hi = Math.min(2.5, Math.max(0.35, room / at(1)));
      let lo = Math.min(hi, room / at(hi));
      for (let k = 0; k < 5; k++) {
        const mid = (lo + hi) / 2;
        if (mid * at(mid) <= room) lo = mid; else hi = mid;
      }
      const f = lo, h2 = at(f);
      box.style.setProperty("--dp-fit-s", String(f));
      box.style.setProperty("--dp-fit-x", "0px");
      box.style.setProperty("--dp-fit-y", Math.max(0, (H - h2 * f) / 2) + "px");
      let badge = sheet.querySelector(":scope > .dp-fit-badge");
      if (!badge) { badge = el("span", "dp-fit-badge"); sheet.append(badge); }
      badge.textContent = t("Fitted to the page") + " · " + Math.round(f * 100) + " %";
    });
  }
  // Heading numbers as LaTeX counts them: one section counter through an article (part headings and headings in the text alike), sections
  // within chapters in a book ("2.1"), subsections below; Roman when the document asks for it. Returns the headings the contents may list.
  const ROMAN = [["M", 1000], ["CM", 900], ["D", 500], ["CD", 400], ["C", 100], ["XC", 90], ["L", 50], ["XL", 40], ["X", 10], ["IX", 9], ["V", 5], ["IV", 4], ["I", 1]];
  const roman = (n) => ROMAN.reduce((out, [r, v]) => { while (n >= v) { out += r; n -= v; } return out; }, "");
  function numberHeadings(dp) {
    if (dp.classList.contains("dp-kind-worksheet")) return [];
    const book = dp.classList.contains("dp-kind-book"), big = (n) => (dp.classList.contains("dp-sections-roman") ? roman(n) : String(n));
    let c = 0, s = 0, ss = 0;
    const out = [];
    $$(".dp-h1, .dp-body h3, .dp-body h4", dp).forEach((h) => {
      if (h.closest(".dp-contents, .dp-exercise, .dp-section-head, .dp-fnbox, .dp-col")) return;
      let level, num;
      if (h.matches(".dp-h1")) {
        const chap = h.querySelector(".dp-chapter"), own = h.querySelector(":scope > .dp-num");
        if (book && chap) {
          c += 1; s = ss = 0; level = 0; num = big(c);
          const last = chap.lastChild;
          if (last && last.nodeType === 3) last.textContent = " " + num;
        } else if (!book && own) {
          s += 1; ss = 0; level = 1; num = big(s); own.textContent = num;
        } else return;  // unnumbered: the contents, the bibliography, an answer key
      } else {
        level = (h.tagName === "H3" ? 1 : 2) + (!book && h.closest(".dp-part:has(> .dp-h1 > .dp-num)") ? 1 : 0);
        if (level === 1) { s += 1; ss = 0; num = book ? `${big(c)}.${s}` : big(s); }
        else if (level === 2) { ss += 1; num = `${book ? big(c) + "." + s : big(s)}.${ss}`; }
        else return;
        h.dataset.n = num;
      }
      out.push({ h, level, num });
    });
    return out;
  }
  // The contents as LaTeX writes them (texign-layout, texign-styles): chapters, sections and subsections (Chapters only, large: chapters in a
  // book, sections in an article), each with its number when its heading shows one; the page numbers come once the pages are laid out.
  function contents(dp, heads) {
    const book = dp.classList.contains("dp-kind-book");
    const label = (h) => { const c = h.cloneNode(true); $$(".dp-num, .dp-chapter", c).forEach((x) => x.remove()); return c.textContent.trim(); };
    const shown = (x) => x.level === 0 || (x.h.matches(".dp-h1") ? getComputedStyle(x.h.querySelector(".dp-num")).display !== "none" : getComputedStyle(x.h, "::before").content !== "none");
    $$(".dp-toc", dp).forEach((ol) => {
      const depth = ol.classList.contains("is-chapters") ? (book ? 0 : 1) : 2;
      const rows = heads.filter((x) => x.level <= depth);
      if (!rows.length) return;  // nothing to list yet: the hint stays
      ol.replaceChildren(...rows.map((x) => {
        const li = el("li", "dp-toc-l" + x.level), name = el("span", "dp-toc-name");
        if (shown(x)) name.append(el("span", "dp-num", x.num));
        name.append(label(x.h));
        li.append(name, el("span", "dp-toc-dots"), el("span", "dp-toc-pg"));
        li.dpHeading = x.h;
        return li;
      }));
    });
  }
  function layOut(box) {
    const dp = $(".dp", box);
    if (!dp || !dp.hasAttribute("data-paged")) return;
    $$(".dp-fn", dp).forEach((r, k) => { r.textContent = String(k + 1); });
    $$(".dp-sheet", dp).forEach((s) => { s.dataset.opens = "1"; });  // each page the document itself starts (a chapter, the contents...)
    // a part still empty prints nothing, so in a book it opens no page of its own either: it joins the page before
    $$(".dp-sheet", dp).forEach((s) => {
      const prev = s.previousElementSibling, kids = [...s.children];
      if (!prev || !prev.matches(".dp-sheet") || prev.matches(FIXED) || !kids.length || !kids.every(unprinted)) return;
      prev.append(...kids); s.remove();
    });
    contents(dp, numberHeadings(dp));
    if (dp.hasAttribute("data-fit")) fitSheets(dp); else paginate(dp);
    // the colophon prints at the foot of the page it comes to (\null\vfill), not on a page of its own, when there is room left
    $$(".dp-sheet.dp-colophon", dp).forEach((c) => {
      const prev = c.previousElementSibling, foot = c.firstElementChild, last = prev && lastPiece(prev);
      if (!foot || !prev || !prev.matches(".dp-sheet") || prev.matches(FIXED) || prev.matches(".dp-colophon") || !last) return;
      prev.append(foot);
      if (last.getBoundingClientRect().bottom > foot.getBoundingClientRect().top) { c.append(foot); return; }
      c.remove();
    });
    // a book printed on both sides opens its title page, contents and chapters on a right-hand page: a blank page before when needed
    if (dp.classList.contains("is-twoside")) {
      let page = 0;
      $$(".dp-sheet", dp).forEach((s) => {
        page += 1;
        if (page % 2 === 0 && s.dataset.opens && !s.matches(".dp-cover, .dp-colophon")) { s.before(el("div", "dp-sheet dp-blank")); page += 1; }
      });
      // a left-hand page has its wide margin on the left (texign-layout: inner 26 mm, outer 34 mm)
      $$(".dp-sheet", dp).forEach((s, k) => s.classList.toggle("is-verso", k % 2 === 1));
    }
    $$(".dp-sheet", dp).forEach(footnotes);
  }
  // Header and footer on every sheet but the cover (and the first, unless asked), each with its page number.
  function furnish(box) {
    const tpl = box.querySelector("template[data-dp-furniture]");
    const mark = ($(".dp", box) || {}).dataset ? $(".dp", box).dataset.watermark : "";
    // every page counts, the cover too (it is page 1 in print, only without a header or footer)
    const all = $$(".dp-sheet", box), sheets = all.filter((x) => !x.classList.contains("dp-cover"));
    const label = (h) => { const c = h.cloneNode(true); $$(".dp-num, .dp-chapter", c).forEach((x) => x.remove()); return c.textContent.trim(); };
    all.forEach((sheet, k) => { sheet.dataset.page = String(k + 1); });
    sheets.forEach((sheet, k) => {
      const page = sheet.dataset.page;
      if (mark) sheet.dataset.watermark = mark;
      if (!tpl || sheet.classList.contains("dp-blank")) return;  // a blank left-hand page prints nothing
      // a page a chapter opens prints neither head nor number (\chapterpagestyle empty)
      if (tpl.content.querySelector(".is-texign") && sheet.dataset.opens && box.querySelector(".dp-kind-book")) return;
      const [head, foot] = tpl.content.cloneNode(true).children;
      [head, foot].forEach((bar) => {
        if (k === 0 && bar.classList.contains("skip-first")) return;
        $$(".dp-pg", bar).forEach((x) => { x.textContent = page; });
        $$(".dp-pgs", bar).forEach((x) => { x.textContent = String(all.length); });
        // texign-layout's running head (\headmark): a book's left-hand page names the chapter in force, its right-hand page the first section
        // begun on it (or the one in force, within the chapter); an article's page the first section begun on it, or the one in force
        $$(".dp-run-mark", bar).forEach((x) => {
          const verso = sheet.classList.contains("is-verso");
          const on = (h) => { const i = all.indexOf(h.closest(".dp-sheet")); return i < 0 ? Infinity : i; }, here = all.indexOf(sheet);
          const book = box.querySelector(".dp-kind-book");
          const chapters = $$(".dp-h1", box).filter((h) => h.querySelector(".dp-chapter") || (book && !h.closest(".dp-part.dp-contents") && !h.querySelector(".dp-num")));
          const sections = $$(book ? ".dp-body h3[data-n]" : ".dp-h1:has(> .dp-num), .dp-body h3[data-n]:not(.dp-part:has(> .dp-h1 > .dp-num) h3)", box);
          const inForce = (list) => list.filter((h) => on(h) <= here).pop();
          let h;
          if (book && verso) h = inForce(chapters);
          else {
            h = sections.find((y) => on(y) === here) || inForce(sections);
            const chap = book && inForce(chapters);
            if (h && chap && on(h) < here && chap.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING) h = null;  // a section of an earlier chapter
          }
          x.textContent = h ? label(h) : "";
        });
        // a book's running head names the chapter in force on that page (the last one begun on it or before)
        $$(".dp-chap-mark", bar).forEach((x) => {
          const before = $$(".dp-h1", box).filter((h) => !h.closest(".dp-contents") && sheets.indexOf(h.closest(".dp-sheet")) > -1 && sheets.indexOf(h.closest(".dp-sheet")) <= k);
          const h = before[before.length - 1];
          x.textContent = h ? label(h) : "";
        });
        if (bar === head) sheet.prepend(bar); else sheet.append(bar);
      });
    });
    // Contents: each entry shows the page its heading landed on, as the printed contents does.
    $$(".dp-toc li", box).forEach((li) => {
      const sheet = li.dpHeading && li.dpHeading.closest(".dp-sheet"), pg = li.querySelector(".dp-toc-pg");
      if (sheet && pg) pg.textContent = sheet.dataset.page || "";
    });
  }
  function drawUndo() {
    const u = document.querySelector('[data-dd-history="undo"]'), r = document.querySelector('[data-dd-history="redo"]');
    if (u) u.disabled = history.pos <= 0;
    if (r) r.disabled = history.pos >= history.stack.length - 1;
  }
  function travel(step) {
    const to = history.pos + step;
    if (to < 0 || to >= history.stack.length) return;
    history.pos = to;
    doc = JSON.parse(history.stack[to]);
    drawAll();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
    drawUndo();
  }
  document.querySelectorAll("[data-dd-history]").forEach((b) => b.addEventListener("click", () => travel(b.dataset.ddHistory === "undo" ? -1 : 1)));
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest && e.target.closest("input, textarea, [contenteditable]");
    if ((e.ctrlKey || e.metaKey) && !typing && e.key.toLowerCase() === "z") { e.preventDefault(); travel(e.shiftKey ? 1 : -1); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") { e.preventDefault(); print(""); }
    if (e.key === "Escape" && (open || picked.size) && !typing && !cd.window.isOpen()) showDocument();
    if ((e.key === "Delete" || e.key === "Backspace") && picked.size && !typing && !cd.window.isOpen()) { e.preventDefault(); removePicked(); }
  });

  function applyZoom() {
    const dp = $(".dp");
    if (dp) dp.style.setProperty("--dp-zoom", zoom);
    if (dp && dp.hasAttribute("data-fit")) fitSheets(dp);
  }
  $$("[data-dd-zoom]").forEach((b) => b.addEventListener("click", () => {
    zoom = Math.min(1.6, Math.max(0.5, zoom + (b.dataset.ddZoom === "1" ? 0.1 : -0.1)));
    applyZoom();
  }));

  // ------------------------------------------------------------------ small controls

  // A field of a part (István 2026-12-12: as the Document panel): its name at the left and its control at the right; text written
  // over several lines, and lists, stack under their name.
  function field(label, input) {
    const inline = input.matches("input, .dd-pick, .switch, .dd-points");
    const row = el("div", inline ? "settings-field-row dd-row-field" : "field field-wide dd-stack-field");
    const head = el("label", inline ? "settings-field-label" : "", label);
    if (input.id || input.matches("input, textarea")) { input.id = input.id || "dd-f-" + (++fieldSeq); head.htmlFor = input.id; }
    row.append(head, input);
    return row;
  }
  // Rarer options of a part folded under a heading (Layout, More), open or shut as last left.
  const openFolds = new Set();
  function fold(key, title, nodes) {
    const box = el("div", "dd-sec dd-pfold" + (openFolds.has(key) ? " is-open" : ""));
    const head = el("button", "dd-sec-head"); head.type = "button"; head.setAttribute("aria-expanded", openFolds.has(key) ? "true" : "false");
    const chev = icon(openFolds.has(key) ? "chevron-down" : "chevron-right");
    head.append(el("span", "dd-sec-title", title), el("span", "spacer"), chev);
    const body = el("div", "dd-sec-body"); body.hidden = !openFolds.has(key);
    body.append(...nodes.filter(Boolean));
    head.addEventListener("click", () => {
      const on = !openFolds.has(key);
      if (on) openFolds.add(key); else openFolds.delete(key);
      body.hidden = !on; box.classList.toggle("is-open", on); head.setAttribute("aria-expanded", on ? "true" : "false");
      head.replaceChild(icon(on ? "chevron-down" : "chevron-right"), head.lastChild);
    });
    box.append(head, body);
    return box;
  }
  let fieldSeq = 0;
  // A row of the Document settings window: its name (and a hint) at the left, its control at the right.
  function settingRow(label, control, hint) {
    const row = el("div", "settings-field-row");
    const name = el("span", "settings-field-label", label);
    if (hint) name.append(el("span", "settings-field-hint", hint));
    row.append(name, el("span", "spacer"), control);
    return row;
  }
  function switchInput(checked, label, onChange) {
    const sw = el("span", "switch"), cb = el("input");
    cb.type = "checkbox"; cb.setAttribute("role", "switch"); cb.checked = !!checked; cb.setAttribute("aria-label", label);
    cb.addEventListener("change", () => onChange(cb.checked));
    sw.append(cb, el("span", "slider"));
    return sw;
  }
  function text(value, label, onInput, multi) {
    const i = el(multi ? "textarea" : "input");
    if (!multi) i.type = "text"; else i.rows = multi;
    i.value = value || ""; i.autocomplete = "off"; i.setAttribute("aria-label", label);
    i.addEventListener("input", () => { onInput(i.value); changed(false); });
    return i;
  }
  // A document's own text (István 2026-12-17, "a rich editor in the right panel"): the note editor in its larger size with a
  // small row of tools (static/md_field.js); it keeps Markdown, so the file and the print are as before.
  function rich(value, label, onInput, rows) {
    const i = text(value, label, onInput, rows || 8);
    i.dataset.md = "block"; i.dataset.mdTools = "";
    return i;
  }
  function picker(label, list, current, onPick) {
    const b = el("button", "dd-pick");
    const txt = el("span", "", (list.find((x) => x.uid === current) || {}).name || t("Choose"));
    b.type = "button"; b.setAttribute("aria-label", label); b.append(txt, icon("chevron-down"));
    b.addEventListener("click", () => cd.menu(b, list.map((x) => ({ label: x.name, checked: x.uid === current, onSelect: () => { current = x.uid; txt.textContent = x.name; onPick(x.uid); } })), { matchWidth: true, find: list.length > 8 ? t("Find") : undefined }));
    return b;
  }

  // ------------------------------------------------------------------ the parts (left)

  const info = (type) => choices.modules.find((m) => m.type === type) || { label: type, icon: "file", about: "" };
  // a part's summary is plain text: no Markdown signs (criterion 12)
  const plain = (md) => String(md || "").replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "").replace(/\[!\w+\]\s*/g, "").replace(/[*_`]/g, "").replace(/\s+/g, " ").trim();
  function summary(m) {
    const name = (uid, list) => (list.find((x) => x.uid === uid) || {}).name || uid.replace(/^[a-z]+:/, "");
    switch (m.type) {
      case "appendix": return plain(m.heading) || plain(m.body).slice(0, 60) || t("Empty");
      case "text": return m.heading || m.from || plain(m.body).slice(0, 60) || t("Empty");
      case "map": return t("Map (Atlas moved to Cphy)");
      case "picture": return m.src ? m.src.split("/").pop() : t("No picture chosen yet");
      case "table": return t("%(a)s rows", { a: m.rows.length });
      case "question": return plain(m.item.q).slice(0, 60) || typeName(m.item.type);
      case "exercises": {
        const qs = m.items.filter((x) => x.type !== "text");
        if (qs.length === 1 && !m.title) return qs[0].q || t("1 question");  // an exercise of one question reads as that question
        return (m.title ? m.title + " · " : "") + (qs.length === 1 ? t("1 question") : t("%(a)s questions", { a: qs.length }));
      }
      case "bank": return (m.title ? m.title + " · " : "") + m.count + " × " + ((choices.bank_types || []).find((x) => x.uid === m.qtype) || { name: m.qtype }).name;
      case "quote": return m.ref || m.author || plain(m.body).slice(0, 60) || t("Empty");
      case "wordbank": return m.title || m.words || t("Empty");
      case "divider": return { line: t("A line"), dots: t("Dots"), stars: t("Three stars"), space: t("Some space") }[m.style] || "";
      case "section": return [m.title, m.points ? t("%(a)s points", { a: m.points }) : "", t("%(a)s parts", { a: m.children.length })].filter(Boolean).join(" · ");
      case "columns": return (m.mode === "flow" ? t("Flowing") : t("Side by side")) + " · " + m.widths.replace(/:/g, " : ");
      default: return window.DDParts && window.DDParts.TYPES.includes(m.type) ? window.DDParts.summary(m) : m.title || info(m.type).about;
    }
  }

  // What you wrote in a part, when its summary is your own words (a heading, a question, a first line), not a count or a placeholder.
  const OWN_WORDS = ["title", "text", "appendix", "question", "quote", "wordbank", "section", "callout", "bigtext", "terms", "dated"];
  function ownWords(m) {
    if (!OWN_WORDS.includes(m.type)) return "";
    if (m.type === "section") return plain(m.title);
    if (m.type === "title") return plain(doc.title);
    const s = summary(m), kindName = m.type === "question" && m.item ? typeName(m.item.type) : info(m.type).label;
    return s && s !== t("Empty") && s !== kindName ? s : "";
  }

  // ------------------------------------------------------------------ the tree: sections and columns hold parts (2026-12-12)

  const INSIDE = ["text", "map", "picture", "table", "question", "bank", "quote", "wordbank", "divider", "section", "columns", "pagebreak",
    "callout", "signature", "placedate", "fields", "addresses", "logo", "terms", "bigtext", "dated", "nameline"];
  const NO_LAYOUT = ["cover", "contents", "colophon", "pagebreak", "grid", "title", "section", "columns", "bibliography", "glossary", "chapters"];
  const MAX_DEPTH = 3;
  const collapsed = new Set();
  // Where a part lives: its list (the document's, a section's or a column's), its place, its container and how deep that list is.
  function locate(id, list, parent, depth) {
    list = list || doc.modules; depth = depth || 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m.id === id) return { list, i, m, parent: parent || null, depth };
      for (const sub of kids(m)) { const r = locate(id, sub, m, depth + 1); if (r) return r; }
    }
    return null;
  }
  // a part offered in the Add menu is only {type}: no children or columns yet
  function kids(m) { return m.type === "section" ? [m.children || []] : m.type === "columns" ? (m.cols || []) : []; }
  function walk(list) { const out = []; (list || doc.modules).forEach((m) => { out.push(m); kids(m).forEach((k) => out.push(...walk(k))); }); return out; }
  function height(m) { return kids(m).length ? 1 + Math.max(0, ...kids(m).map((k) => Math.max(0, ...k.map(height)))) : 0; }
  function within(m, list) { return kids(m).some((k) => k === list || k.some((x) => within(x, list))); }
  function depthOfList(list) {
    if (list === doc.modules) return 0;
    for (const m of walk()) { if (kids(m).includes(list)) { const at = locate(m.id); return at.depth + 1; } }
    return 0;
  }
  function fits(m, list) {
    const depth = depthOfList(list);
    if (depth && !INSIDE.includes(m.type)) return false;
    if (m.type === "pagebreak" && list !== doc.modules && walk().some((c) => c.type === "columns" && c.cols.includes(list))) return false;
    if (within(m, list)) return false;
    return depth + height(m) <= MAX_DEPTH;
  }
  // Moves a part to `list` at `index`; refuses where it cannot go (a cover in a section, a fourth level, a section into itself).
  // `id` may name several parts, comma separated (the picked ones dragged together): they land together, in their order.
  function put(id, list, index) {
    const ids = String(id).split(",").filter(Boolean);
    const all = ids.map((x) => locate(x));
    if (!all.length || all.some((at) => !at || !fits(at.m, list))) { toast(ids.length > 1 ? t("Those parts cannot go there.") : t("That part cannot go there.")); return false; }
    const moving = [];
    for (const x of ids) {
      const at = locate(x);
      at.list.splice(at.i, 1);
      if (at.list === list && at.i < index) index--;
      moving.push(at.m);
    }
    list.splice(Math.max(0, Math.min(index, list.length)), 0, ...moving);
    changed(true);
    return true;
  }

  function moduleRow(m) {
    const off = !((info(m.type).kinds || []).includes(kindOf()));  // kept in the file, not printed in this kind (switching kind deletes nothing)
    const li = el("li", "dd-module" + (open === m.id || picked.has(m.id) ? " is-open" : "") + (picked.has(m.id) ? " is-picked" : "") + (kids(m).length ? " is-box" : "") + (off ? " is-off" : ""));
    li.dataset.id = m.id;
    li.draggable = true;
    const head = el("div", "dd-module-head");
    const grip = el("span", "dd-grip"); grip.append(icon("grip-vertical")); grip.setAttribute("aria-hidden", "true");
    head.append(grip);
    if (kids(m).length) {
      const fold = el("button", "icon-btn dd-fold"); fold.type = "button";
      const shut = collapsed.has(m.id);
      fold.setAttribute("aria-expanded", shut ? "false" : "true"); fold.setAttribute("aria-label", shut ? t("Show what it holds") : t("Hide what it holds"));
      fold.append(icon(shut ? "chevron-right" : "chevron-down"));
      fold.addEventListener("click", () => { if (shut) collapsed.delete(m.id); else collapsed.add(m.id); drawModules(); });
      head.append(fold);
    }
    const btn = el("button", "dd-module-btn");
    btn.type = "button";
    const ic = el("span", "dd-module-icon"); ic.append(icon(m.type === "question" && m.item ? (QICONS[m.item.type] || info(m.type).icon) : info(m.type).icon));
    // Your words first (István 2026-12-20): the part's heading or first line as its name, what kind of part it is under it; a part
    // with nothing written yet shows its kind as its name and "Empty" under it.
    const words = el("span", "dd-module-words"), kindName = m.type === "question" && m.item ? typeName(m.item.type) : info(m.type).label;
    const said = off ? "" : ownWords(m);
    words.append(el("span", "dd-module-name", said || kindName), el("span", "dd-module-sum", off ? t(NOT_PRINTED[kindOf()]) : said ? kindName : summary(m)));
    btn.append(ic, words);
    btn.addEventListener("click", (e) => pick(m.id, e));
    if (picked.has(m.id)) btn.setAttribute("aria-pressed", "true");
    const more = el("button", "icon-btn dd-module-more");
    more.type = "button"; more.setAttribute("aria-label", t("Actions for %(a)s", { a: info(m.type).label })); more.setAttribute("aria-haspopup", "true");
    more.append(icon("more"));
    more.addEventListener("click", () => cd.menu(more, partMenu(m), { align: "right", label: more.getAttribute("aria-label") }));
    head.append(btn, more);
    li.append(head);
    li.addEventListener("dragstart", (e) => { e.stopPropagation(); e.dataTransfer.setData("application/x-dd-part", dragIds(m.id)); e.dataTransfer.effectAllowed = "move"; li.classList.add("is-dragging"); });
    li.addEventListener("dragend", () => li.classList.remove("is-dragging"));
    // Over the top half of a row the part goes before it, over the bottom half after it; over the middle of a section, inside it.
    const zone = (e) => {
      const r = head.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
      return m.type === "section" && y > 0.3 && y < 0.7 ? "in" : y < 0.5 ? "before" : "after";
    };
    head.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("application/x-dd-part")) return;
      e.preventDefault(); e.stopPropagation();
      clearDrops(); li.classList.add("is-drop-" + zone(e));
    });
    head.addEventListener("dragleave", () => li.classList.remove("is-drop-before", "is-drop-after", "is-drop-in"));
    head.addEventListener("drop", (e) => {
      const id = e.dataTransfer.getData("application/x-dd-part");
      if (!id) return;
      e.preventDefault(); e.stopPropagation(); clearDrops();
      if (id.split(",").includes(m.id)) return;
      const z = zone(e), here = locate(m.id);
      if (z === "in") put(id, m.children, m.children.length);
      else put(id, here.list, here.i + (z === "after" ? 1 : 0));
    });
    if (kids(m).length && !collapsed.has(m.id)) {
      if (m.type === "section") li.append(listOf(m.children, t("Drag parts here")));
      else m.cols.forEach((col, k) => {
        const box = el("div", "dd-col");
        box.append(el("div", "dd-col-head", t("Column %(a)s", { a: k + 1 })));
        box.append(listOf(col, t("Drag parts here")));
        li.append(box);
      });
    }
    return li;
  }
  function clearDrops() { $$(".is-drop-before, .is-drop-after, .is-drop-in").forEach((x) => x.classList.remove("is-drop-before", "is-drop-after", "is-drop-in")); }
  function listOf(list, emptyText) {
    const ol = el("ol", "dd-modules dd-children");
    list.forEach((m) => ol.append(moduleRow(m)));
    ol.append(endOf(list, list.length ? "" : emptyText));
    return ol;
  }
  // The end of every list takes a drop too, so an empty section or column can be filled.
  function endOf(list, text) {
    const end = el("li", "dd-drop-end", text);
    end.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("application/x-dd-part")) { e.preventDefault(); e.stopPropagation(); clearDrops(); end.classList.add("is-drop-in"); } });
    end.addEventListener("dragleave", () => end.classList.remove("is-drop-in"));
    end.addEventListener("drop", (e) => { const id = e.dataTransfer.getData("application/x-dd-part"); if (!id) return; e.preventDefault(); e.stopPropagation(); clearDrops(); put(id, list, list.length); });
    return end;
  }
  function drawModules() {
    const list = $("[data-dd-modules]");
    list.replaceChildren();
    doc.modules.forEach((m) => list.append(moduleRow(m)));
    if (!doc.modules.length) list.append(el("li", "dd-empty", t("No parts yet: add one.")));
    else list.append(endOf(doc.modules, ""));
  }
  function move(id, way) {
    const at = locate(id);
    if (!at) return;
    const to = at.i + way;
    if (to < 0 || to >= at.list.length) return;
    [at.list[at.i], at.list[to]] = [at.list[to], at.list[at.i]];
    changed(true);
  }
  function mark(id) {
    open = id;
    if (id) picked.clear();
    const on = (x) => x === id || picked.has(x);
    $$(".dd-module").forEach((li) => { li.classList.toggle("is-open", on(li.dataset.id)); li.classList.toggle("is-picked", picked.has(li.dataset.id)); });
    $$(".dd-module-btn").forEach((b) => { if (picked.has(b.closest(".dd-module").dataset.id)) b.setAttribute("aria-pressed", "true"); else b.removeAttribute("aria-pressed"); });
    $$("[data-dd-pages] [data-part]").forEach((p) => p.classList.toggle("is-on", on(p.dataset.part)));
    drawSelBar();
  }
  function removePart(id) {
    const at = locate(id);
    if (!at) return;
    at.list.splice(at.i, 1);
    changed(true);
    if (open === id) showDocument();
  }
  function unwrap(id) {
    const at = locate(id);
    if (!at) return;
    const inner = kids(at.m).flat().filter((x) => at.list === doc.modules || INSIDE.includes(x.type));
    at.list.splice(at.i, 1, ...inner);
    changed(true);
    if (open === id) showDocument();
  }
  // The inspector (right): the picked part's own fields, saved as they change; its ⋯ menu moves, copies or removes it.
  const insp = { title: $("[data-dd-insp-title]"), sub: $("[data-dd-insp-sub]"), tools: $("[data-dd-insp-tools]"), body: $("[data-dd-insp-body]") };
  function inspect(title, sub, nodes, menu) {
    insp.title.textContent = title;
    insp.sub.textContent = sub || "";
    insp.sub.hidden = !sub;
    insp.tools.replaceChildren();
    if (menu) {
      const more = el("button", "icon-btn"); more.type = "button"; more.setAttribute("aria-label", t("Actions for %(a)s", { a: title })); more.setAttribute("aria-haspopup", "true");
      more.append(icon("more"));
      more.addEventListener("click", () => cd.menu(more, menu, { align: "right", label: more.getAttribute("aria-label") }));
      insp.tools.append(more);
    }
    insp.body.replaceChildren(...nodes);
    insp.body.parentElement.scrollTop = 0;
  }
  function partMenu(m) {
    const at = locate(m.id);
    if (!at) return [];
    const out = at.parent ? locate(at.parent.id) : null;
    return [
      { label: t("Move up"), icon: "arrow-up", hidden: at.i === 0, onSelect: () => { move(m.id, -1); openPart(m.id); } },
      { label: t("Move down"), icon: "arrow-down", hidden: at.i === at.list.length - 1, onSelect: () => { move(m.id, 1); openPart(m.id); } },
      { label: t("Move out of %(a)s", { a: at.parent ? info(at.parent.type).label : "" }), icon: "arrow-left", hidden: !out,
        onSelect: () => { if (put(m.id, out.list, out.i + 1)) openPart(m.id); } },
      { label: t("Duplicate"), icon: "copy", onSelect: () => { const c = renumber(JSON.parse(JSON.stringify(m))); at.list.splice(at.i + 1, 0, c); changed(true); openPart(c.id); } },
      { label: t("Unwrap (keep what it holds)"), icon: "layout", hidden: !kids(m).length, onSelect: () => unwrap(m.id) },
      null,
      { label: t("Remove"), icon: "trash", danger: true, onSelect: () => removePart(m.id) },
    ];
  }
  // a copy's parts get fresh ids, none of them used twice (the copy is not in the document yet, so newId cannot see them)
  function renumber(m, taken) { taken = taken || new Set(); m.id = newId(taken); taken.add(m.id); kids(m).forEach((k) => k.forEach((x, i) => { k[i] = renumber(x, taken); })); return m; }
  // `ready`: the cursor goes into its first box to write in (a part just added, a document just made)
  function openPart(id, ready) {
    const m = (locate(id) || {}).m;
    if (!m) return showDocument();
    anchor = id;
    mark(id);
    const li = $(`.dd-module[data-id="${id}"]`);
    if (li) li.scrollIntoView({ block: "nearest" });
    const page = $(`[data-dd-pages] [data-part="${id}"]`);
    if (page) page.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const at = locate(id);
    inspect(info(m.type).label, at.parent ? t("Inside %(a)s", { a: info(at.parent.type).label + (at.parent.title ? " · " + at.parent.title : "") }) : info(m.type).about, [editor(m)], partMenu(m));
    if (ready) setTimeout(() => {
      const box = insp.body.querySelector("textarea, input[type=text], input:not([type]), [contenteditable=true]");
      if (box) box.focus({ preventScroll: true });
    }, 60);
  }
  // ------------------------------------------------------------------ several parts picked together (István 2026-12-13)

  // As in a file manager: a click picks one part (and opens it), Ctrl or Cmd and a click adds or drops one, Shift and a click picks
  // every part from the one clicked last to this one, in the document's order. Picked parts move, drag, copy and go together, and the
  // right panel shows only the settings they share. The floating bar over the pages carries the rest; nothing new in the header.
  function pick(id, e) {
    const add = e && (e.ctrlKey || e.metaKey), range = e && e.shiftKey;
    if (!add && !range) return openPart(id);
    if (open && !picked.size) picked.add(open);
    if (range && anchor && locate(anchor)) {
      const order = walk().map((x) => x.id), a = order.indexOf(anchor), b = order.indexOf(id);
      if (!add) picked.clear();
      order.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => picked.add(x));
    } else {
      if (picked.has(id)) picked.delete(id); else picked.add(id);
      anchor = id;
    }
    if (window.getSelection) window.getSelection().removeAllRanges();  // Shift-click would select the page's words too
    if (picked.size === 1) { const only = [...picked][0]; picked.clear(); return openPart(only); }
    if (!picked.size) return showDocument();
    showPicked();
  }
  // The picked parts that are not inside another picked one, in the document's order: what moves, copies or goes.
  function topPicks() {
    const out = [];
    const visit = (list) => list.forEach((m) => { if (picked.has(m.id)) out.push(m); else kids(m).forEach(visit); });
    visit(doc.modules);
    return out;
  }
  // What a drag carries: the picked parts when the dragged one is among them, else that one alone.
  function dragIds(id) { return picked.has(id) ? topPicks().map((m) => m.id).join(",") : id; }
  function drawSelBar() {
    const bar = $("[data-dd-selbar]");
    if (!bar) return;
    bar.hidden = picked.size < 2;
    $("[data-dd-sel-count]").textContent = picked.size >= 2 ? t("%(a)s parts", { a: picked.size }) : "";
  }
  function showPicked() {
    mark(null);
    const parts = [...picked].map((x) => locate(x).m);
    const types = new Set(parts.map((m) => (m.type === "question" && m.item ? "question:" + m.item.type : m.type)));
    const one = types.size === 1 ? parts[0] : null;
    const sub = one ? (one.type === "question" && one.item ? typeName(one.item.type) : info(one.type).label) : t("Parts of several kinds");
    inspect(t("%(a)s parts", { a: parts.length }), sub, sharedNodes(parts));
  }
  // A shared setting shows its value when the picked parts agree on it, and "Mixed" when they do not; a pick sets it on all of them.
  const MIXED = "~mixed";
  function sharedNodes(parts) {
    const box = el("div", "field-grid dd-editor");
    const same = (get) => { const v = parts.map(get); return v.every((x) => x === v[0]) ? v[0] : null; };
    const shared = (label, list, get, set, after) => {
      const now = same(get);
      const opts = now === null ? [{ uid: MIXED, name: t("Mixed") }, ...list] : list;
      return field(label, picker(label, opts, now === null ? MIXED : now, (v) => {
        if (v === MIXED) return;
        parts.forEach((m) => set(m, v)); changed(false); parts.forEach(refreshSummary);
        if (after) after();
      }));
    };
    const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
    const kinds = new Set(parts.map((m) => m.type));
    const one = kinds.size === 1 ? parts[0].type : "";
    // the part's layout among the style's, where they are all the same kind of part
    if (one && ((choices.layouts || {})[one] || []).length > 1) {
      const list = choices.layouts[one].map((x) => (x.uid ? x : { uid: "", name: t("As the style") }));
      box.append(shared(t("Layout"), list, (m) => m.layout || "", (m, v) => { m.layout = v; }, showPicked));
    }
    // the questions' points and room to answer, where every picked part is a question written here
    const qs = parts.every((m) => m.type === "question" && m.item && !m.item.bank && m.item.type !== "text") ? parts.map((m) => m.item) : [];
    if (qs.length) {
      const now = same((m) => (autoPoints(m.item) === null ? String(parseFloat(m.item.points) || 0) : "auto"));
      const n = numberInput(now === null || now === "auto" ? "" : now, t("Points"), (v) => { qs.forEach((it) => { it.points = v; if (autoRuleOn()) it.fixed = true; }); });
      box.append(field(t("Points"), withNote(n, now === null ? t("Mixed") : now === "auto" ? t("automatic") : "")));
      if (qs.every((it) => it.type === "short" || it.type === "long")) {
        box.append(shared(t("Room to answer"), choices.spaces || [], (m) => m.item.space, (m, v) => { m.item.space = v; }, showPicked));
        const sp = same((m) => m.item.space);
        if (sp && sp !== "none") {
          const ln = same((m) => String(m.item.lines || ""));
          const li = numberInput(ln === null ? "" : ln, t("Lines"), (v) => { qs.forEach((it) => { it.lines = Math.round(v); }); }, 40);
          box.append(field(sp === "lines" ? t("Lines") : t("Height in lines"), withNote(li, ln === null ? t("Mixed") : "")));
        }
      }
    }
    // where every picked part has the layout fields: width, alignment, the space around it, which print shows it
    if (parts.every((m) => !NO_LAYOUT.includes(m.type))) {
      box.append(shared(t("Width"), opts([["full", t("Full width")], ["three", t("Three quarters")], ["half", t("Half")], ["third", t("A third")]]), (m) => m.width || "full", (m, v) => { m.width = v; }));
      box.append(shared(t("Align"), opts([["left", t("Left")], ["center", t("Centre")], ["right", t("Right")]]), (m) => m.align || "left", (m, v) => { m.align = v; }));
      box.append(shared(t("Space around it"), opts([["normal", t("Normal")], ["tight", t("Less")], ["loose", t("More")]]), (m) => m.space || "normal", (m, v) => { m.space = v; }));
      box.append(shared(t("Show on"), opts([["both", t("The sheet and the answer sheet")], ["sheet", t("The sheet only")], ["answers", t("The answer sheet only")]]), (m) => m.show || "both", (m, v) => { m.show = v; }));
    }
    if (!box.children.length) box.append(el("p", "dd-hint", t("These parts share no settings. Pick parts of one kind to change them together.")));
    return [box];
  }
  // a number the picked parts do not agree on stays empty, with a quiet word beside it, as a question's "automatic" points
  function withNote(input, note) {
    const wrap = el("span", "dd-points");
    wrap.append(input);
    if (note) { wrap.append(el("span", "dd-points-auto", note)); input.addEventListener("input", () => wrap.lastChild.remove(), { once: true }); }
    return wrap;
  }
  // Up or down by one place inside their own lists; a part already at the edge, or held back by a picked neighbour, stays.
  function movePicked(way) {
    const list = topPicks();
    if (way > 0) list.reverse();
    let moved = false;
    list.forEach((m) => {
      const at = locate(m.id), to = at.i + way;
      if (to < 0 || to >= at.list.length || picked.has(at.list[to].id)) return;
      [at.list[at.i], at.list[to]] = [at.list[to], at.list[at.i]];
      moved = true;
    });
    if (moved) { changed(true); drawSelBar(); }
  }
  // Picked parts side by side are copied as one run, after its last part (1 2 3 -> 1 2 3 1' 2' 3'); the copies become the pick.
  function duplicatePicked() {
    const runs = [];
    topPicks().forEach((m) => {
      const at = locate(m.id), last = runs[runs.length - 1];
      if (last && last.list === at.list && locate(last.parts[last.parts.length - 1].id).i === at.i - 1) last.parts.push(m);
      else runs.push({ list: at.list, parts: [m] });
    });
    const copies = [];
    runs.forEach((run) => {
      const end = locate(run.parts[run.parts.length - 1].id).i;
      const taken = new Set(), made = run.parts.map((m) => renumber(JSON.parse(JSON.stringify(m)), taken));
      run.list.splice(end + 1, 0, ...made);
      made.forEach((c) => copies.push(c.id));
    });
    picked.clear(); copies.forEach((x) => picked.add(x));
    changed(true);
    if (picked.size === 1) openPart(copies[0]); else showPicked();
  }
  // Removed at once, with Undo in the toast (the header's Undo and Ctrl+Z bring them back too).
  function removePicked() {
    const list = topPicks();
    if (!list.length) return;
    list.forEach((m) => { const at = locate(m.id); if (at) at.list.splice(at.i, 1); });
    picked.clear();
    changed(true);
    showDocument();
    const after = history.pos;
    const msg = list.length === 1 ? t("1 part removed.") : t("%(a)s parts removed.", { a: list.length });
    cd.toast({ message: msg, actionLabel: t("Undo"), onAction: () => { if (history.pos === after) travel(-1); } });
  }
  $$("[data-dd-sel]").forEach((b) => b.addEventListener("click", () => {
    const what = b.dataset.ddSel;
    if (what === "clear") showDocument();
    else if (what === "up") movePicked(-1);
    else if (what === "down") movePicked(1);
    else if (what === "copy") duplicatePicked();
    else if (what === "remove") removePicked();
  }));

  // With no part picked the inspector holds the whole document: its design, title page, cover and colophon.
  function showDocument() {
    picked.clear();
    mark(null);
    const saveDefaults = async (body, done) => {
      try { const r = await api("/documents/doc/look-default", body); const j = await r.json(); choices.defaults = j.defaults || choices.defaults; choices.starts = j.starts || choices.starts; toast(done); redrawPanel(); } catch (e) { toast(e.message); }
    };
    inspect(t("Document"), path.split("/").pop(), settingsNodes(), [
      { label: t(USE_AS[kindOf()]), icon: "check",
        onSelect: () => saveDefaults({ look: doc.look || {}, kind: kindOf() }, t("New documents of this kind start like this one.")) },
      { label: t(OWN[kindOf()]), icon: "rotate-ccw",
        onSelect: () => saveDefaults({ reset: true, kind: kindOf() }, t("Back to Texign's own defaults.")) },
      { label: t("Defaults in Settings"), icon: "settings", onSelect: () => { location.href = "/settings/pdf-engine"; } },
    ]);
  }
  $("[data-dd-pages]").addEventListener("click", (e) => { if (!e.target.closest("[data-part]")) showDocument(); });
  function refreshSummary(m) {
    if (!m.id) return;
    const row = $(`.dd-module[data-id="${m.id}"]`);
    if (!row) return;
    const kindName = m.type === "question" && m.item ? typeName(m.item.type) : info(m.type).label, said = ownWords(m);
    const n = $(".dd-module-name", row), s = $(".dd-module-sum", row);
    if (n) n.textContent = said || kindName;
    if (s) s.textContent = said ? kindName : summary(m);
  }

  function newId(taken) {
    const all = walk();
    let n = all.length + 1;
    while (all.some((m) => m.id === "m" + n) || (taken && taken.has("m" + n))) n++;
    return "m" + n;
  }
  const BLANK = {
    ...((window.DDParts || {}).BLANK || {}),
    appendix: () => ({ sources: [], heading: "", body: "" }), text: () => ({ heading: "", body: "" }),
    map: () => ({ src: "", caption: "" }), picture: () => ({ src: "", caption: "" }),
    table: () => ({ caption: "", headings: true, long: false, rows: [["", ""], ["", ""]] }), exercises: () => ({ title: "", items: [newQuestion("short")] }),
    bank: () => ({ title: "", qtype: "choice", count: 5, multi: false, scoring: "partial", weight: null, keywords: [], split: [], lines: 2, room: "lines", map: "" }),
    quote: () => ({ body: "", author: "", ref: "" }), wordbank: () => ({ title: "", words: "", shuffle: false }), divider: () => ({ style: "line", size: "normal" }),
    section: () => ({ title: "", numbering: kindOf() === "worksheet" ? "auto" : "none", points: 0, frame: "line", color: "accent", keep: false, newpage: false, head: "heading", children: [] }),
    columns: () => ({ mode: "side", widths: "1:1", gap: "normal", rule: false, align: "top", cell_align: ["left", "left"], cols: [[], []] }),
    title: () => ({ layout: "" }), contents: () => ({ title: "", layout: "" }), bibliography: () => ({ title: "", layout: "" }),
  };
  // Add: inside the picked section or columns (its first column), else after the picked part, else at the end.
  function addTarget() {
    const at = open ? locate(open) : null;
    if (at && at.m.type === "section") return { list: at.m.children, index: at.m.children.length };
    if (at && at.m.type === "columns") return { list: at.m.cols[0], index: at.m.cols[0].length };
    if (at) return { list: at.list, index: at.i + 1 };
    return { list: doc.modules, index: doc.modules.length };
  }
  // Add a part (István 2026-12-12): a panel grouped like All apps, offering only the parts this kind prints and that fit where they go.
  const EVERYDAY = {
    worksheet: ["text", "section", "q:choice", "q:truefalse", "q:matching", "q:cloze", "q:short", "q:long", "picture"],
    article: ["text", "notes", "quote", "picture", "table", "callout"],
    book: ["text", "notes", "quote", "picture", "table", "callout", "pagebreak"],
    plan: ["table", "text", "dated", "section"],
    slides: ["block:slide", "text", "bigtext", "picture", "table"],
  };
  // + opens the All parts window straight away (István 2026-12-20), the kind's everyday parts first
  $("[data-dd-add]").addEventListener("click", (e) => {
    const btn = e.currentTarget, where = addTarget(), kind = kindOf();
    const usable = choices.modules.filter((m) => (m.kinds || []).includes(kind) && fits({ type: m.type }, where.list));
    const blocks = (choices.blocks || []).filter((b) => (b.kinds || []).includes(kind) && b.parts.every((p) => fits(p, where.list)));
    // what adding one does: a part, a question of one type, or a block (ready-made parts, István 2026-12-17 21:16: adding one
    // simply adds its parts)
    const addIt = (m) => {
      if (m.parts) {
        const taken = new Set(), made = m.parts.map((p) => renumber(clone(p), taken));
        where.list.splice(where.index, 0, ...made);
        changed(true); openPart(made[0].id, true); return;
      }
      if (m.type === "notes") { fromNote(btn, where); return; }
      const part = { id: newId(), type: m.type, ...((BLANK[m.type] || (() => ({})))()) };
      if (m.qtype) part.item = newQuestion(m.qtype);
      if (m.type === "cover") doc.modules.unshift(part); // a cover is the first page, wherever it was added from
      else where.list.splice(where.index, 0, part);
      changed(true);
      openPart(part.id, true);
    };
    const asQuestion = (m, q) => ({ ...m, label: q.name, icon: QICONS[q.uid] || m.icon, qtype: q.uid, about: QABOUT[q.uid] ? t(QABOUT[q.uid]) : m.about });
    // Everyday parts first (István 2026-12-20, "friendly and simple"): the few a kind is mostly made of; every part is in the
    // All parts window (István 2026-12-20: "if there are that many, a modal, not a menu").
    const everyday = (EVERYDAY[kind] || []).map((key) => {
      if (key.startsWith("q:")) { const m = usable.find((x) => x.type === "question"), q = (choices.qtypes || []).find((x) => x.uid === key.slice(2)); return m && q ? asQuestion(m, q) : null; }
      if (key.startsWith("block:")) return blocks.find((x) => x.key === key.slice(6)) || null;
      return usable.find((x) => x.type === key) || null;
    }).filter(Boolean);
    const groups = [[t("Ready-made"), blocks]].concat((choices.groups || []).map((g) => [g.name,
      g.types.map((ty) => usable.find((m) => m.type === ty)).filter(Boolean).flatMap((m) => m.type !== "question" ? [m]
        : (choices.qtypes || []).filter((q) => q.uid !== "text").map((q) => asQuestion(m, q)))])).filter(([, items]) => items.length);
    allParts((everyday.length ? [[t("Most used"), everyday]] : []).concat(groups), addIt);
  });

  // All parts (István 2026-12-20): every part this kind prints, in a window of its own with a search, grouped, each with what it is.
  function allParts(groups, addIt) {
    const m = cd.window({ title: t("Add a part"), kind: "find", size: "large", cancel: t("Cancel"), className: "dd-parts-window" });
    const find = el("input", "dd-parts-find"); find.type = "search"; find.autocomplete = "off"; find.setAttribute("aria-label", t("Find a part"));
    const findBox = el("label", "dd-parts-findbox"); findBox.append(icon("search"), find);
    const list = el("div", "dd-parts-list");
    const none = el("p", "dd-parts-none", t("No part is called that.")); none.hidden = true;
    const tiles = [];
    groups.forEach(([name, items]) => {
      const grp = el("section", "dd-parts-group" + (name === t("Most used") ? " is-most" : "")), grid = el("div", "dd-parts-grid");
      grp.append(el("h2", "dd-parts-title", name), grid);
      items.forEach((x) => {
        const b = el("button", "dd-parts-tile"); b.type = "button";
        const ic = el("span", "dd-parts-icon"); ic.append(icon(x.icon));
        const words = el("span", "dd-parts-words");
        words.append(el("span", "dd-parts-name", x.label || x.name), el("span", "dd-parts-about", x.about || ""));
        b.append(ic, words);
        b.addEventListener("click", () => { m.close(true); addIt(x); });
        grid.append(b); tiles.push([b, ((x.label || x.name) + " " + (x.about || "")).toLowerCase(), grp]);
      });
      list.append(grp);
    });
    find.addEventListener("input", () => {
      const q = find.value.trim().toLowerCase();
      tiles.forEach(([b, words]) => { b.hidden = !!q && !words.includes(q); });
      // a search shows each part once: the Most used group repeats parts of the others
      list.querySelectorAll(".dd-parts-group").forEach((g) => { g.hidden = (!!q && g.classList.contains("is-most")) || ![...g.querySelectorAll(".dd-parts-tile")].some((b) => !b.hidden); });
      none.hidden = tiles.some(([b, , g]) => !b.hidden && !g.hidden);
    });
    m.body.append(findBox, list, none);
    setTimeout(() => find.focus(), 60);
  }
