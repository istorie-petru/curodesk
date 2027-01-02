
  // From a note (István 2026-12-17: notes are copied in, never linked): a note, a tag's notes or a Markdown file becomes Text
  // parts at once, one a note, and is the document's own text from then on.
  function fromNote(anchorEl, where) {
    cd.menu(anchorEl, (choices.sources || []).map((x) => ({ label: x.name, onSelect: async () => {
        let got;
        try { got = await (await api("/documents/doc/note?src=" + encodeURIComponent(x.uid))).json(); } catch (e) { toast(e.message); return; }
        const taken = new Set();
        // the note's title is not printed (István 2026-12-20): the part starts with the note's own text; the title only names it in the tree
        const made = (got.notes || []).map((n) => { const id = newId(taken); taken.add(id); return { id, type: "text", heading: "", from: n.title || "", body: n.body || "" }; });
        if (!made.length) return;
        where.list.splice(where.index, 0, ...made);
        changed(true);
        openPart(made[0].id);
        toast(made.length === 1 ? t("Copied in: it is this document's own text now.") : t("%(a)s notes copied in: they are this document's own text now.", { a: made.length }));
      } })), { find: t("Find"), label: t("From a note") });
  }

  // Every part's layout, under its own fields: width, alignment, the space around it, on which print it shows.
  function layoutFields(m, outer) {
    const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
    const box = { nodes: [], append(...x) { this.nodes.push(...x); } };
    const set = (k) => (v) => { m[k] = v; changed(false); };
    box.append(field(t("Width"), picker(t("Width"), opts([["full", t("Full width")], ["three", t("Three quarters")], ["half", t("Half")], ["third", t("A third")]]), m.width || "full", set("width"))));
    box.append(field(t("Align"), picker(t("Align"), opts([["left", t("Left")], ["center", t("Centre")], ["right", t("Right")]]), m.align || "left", set("align"))));
    box.append(field(t("Space around it"), picker(t("Space around it"), opts([["normal", t("Normal")], ["tight", t("Less")], ["loose", t("More")]]), m.space || "normal", set("space"))));
    box.append(field(t("Show on"), picker(t("Show on"), opts([["both", t("The sheet and the answer sheet")], ["sheet", t("The sheet only")], ["answers", t("The answer sheet only")]]), m.show || "both", set("show"))));
    outer.append(fold("layout", t("Layout"), box.nodes));
  }
  // A picture's numbered marks: a click on the picture adds one, each has the answer the answer sheet prints.
  function labelsField(m) {
    const wrap = el("div", "field field-wide dd-labels");
    wrap.append(el("label", "", t("Marks on the picture")));
    const stage = el("div", "dd-label-stage");
    const img = el("img"); img.alt = ""; img.src = "/explorer/files/open?path=" + encodeURIComponent(m.src);
    stage.append(img);
    const list = el("ol", "dd-label-list");
    const draw = () => {
      $$(".dd-label-dot", stage).forEach((x) => x.remove());
      list.replaceChildren();
      m.labels.forEach((lb, k) => {
        const dot = el("span", "dd-label-dot", String(k + 1)); dot.style.setProperty("left", lb.x + "%"); dot.style.setProperty("top", lb.y + "%");
        stage.append(dot);
        const li = el("li", "dd-label-row");
        const a = text(lb.a, t("Answer for mark %(a)s", { a: k + 1 }), (v) => { lb.a = v; });
        const rm = el("button", "icon-btn"); rm.type = "button"; rm.setAttribute("aria-label", t("Remove mark %(a)s", { a: k + 1 })); rm.append(icon("x"));
        rm.addEventListener("click", () => { m.labels.splice(k, 1); draw(); changed(false); });
        li.append(el("span", "dd-label-n", String(k + 1)), a, rm);
        list.append(li);
      });
    };
    stage.addEventListener("click", (e) => {
      const r = img.getBoundingClientRect();
      if (!r.width) return;
      m.labels = m.labels || [];
      m.labels.push({ x: Math.round(((e.clientX - r.left) / r.width) * 1000) / 10, y: Math.round(((e.clientY - r.top) / r.height) * 1000) / 10, a: "" });
      draw(); changed(false);
    });
    draw();
    wrap.append(el("p", "dd-hint", t("Click the picture to put a numbered mark on it.")), stage, list);
    const sw = el("div", "field field-wide dd-switch-field");
    sw.append(el("label", "", t("A numbered line under it for each mark")), switchInput(m.label_lines !== false, t("A numbered line under it for each mark"), (v) => { m.label_lines = v; changed(false); }));
    return [wrap, sw];
  }

  // One part's own fields, under its row.
  // Styles (2026-12-12): a style belongs to a scope (papers and books, or the classroom); a document is offered the styles of its own.
  // the Theme (look "style", without its print-friendly twin): the one picked, else the kind's own
  function styleOf() {
    const v = String((doc.look || {}).style || "").replace(/-print$/, "");
    if ((choices.themes_look || []).some((x) => x.uid === v)) return v;
    return kindOf() === "worksheet" ? "classroom" : "texign";
  }
  function partLayout(m) { return m.layout || (((choices.styles || []).find((x) => x.uid === styleOf()) || {}).parts || {})[m.type] || ""; }
  function layoutPicker(m, after) {
    const list = ((choices.layouts || {})[m.type] || []).map((x) => (x.uid ? x : { uid: "", name: t("As the style") }));
    return field(t("Layout"), picker(t("Layout"), list, m.layout || "", (v) => { m.layout = v; changed(false); if (after) after(); }));
  }
  // designer.js's own controls, for the parts drawn in designer_parts.js
  const helpers = { el, icon, field, text, rich, picker, switchInput, number: (v, l, on, max) => numberInput(v, l, on, max),
    changed: (r) => changed(r), refreshSummary: (m) => refreshSummary(m), openPart: (id) => openPart(id), choices: () => choices };
  function editor(m) {
    const box = el("div", "field-grid dd-editor");
    switch (m.type) {
      case "appendix":
        box.append(field(t("Heading"), text(m.heading, t("Heading"), (v) => { m.heading = v; refreshSummary(m); })));
        box.append(field(t("Text"), rich(m.body, t("Text"), (v) => { m.body = v; refreshSummary(m); })));
        break;
      case "text": {
        box.append(field(t("Heading"), text(m.heading, t("Heading"), (v) => { m.heading = v; refreshSummary(m); })));
        box.append(field(t("Text"), rich(m.body, t("Text"), (v) => { m.body = v; refreshSummary(m); }, 12)));
        // heading normalisation (István 2026-12-20): only ## and ### print as # and ##; off, the headings as written
        if (m.headings || /^#{1,6} /m.test(m.body || "")) {
          const sw = el("div", "field field-wide dd-switch-field");
          sw.append(el("label", "", t("Normalise the headings")), switchInput(m.headings !== "keep", t("Normalise the headings"), (v) => { m.headings = v ? undefined : "keep"; changed(false); }));
          box.append(sw);
        }
        break;
      }
      case "map":  // removed with Atlas (AT-22): an older part prints one line
        box.append(el("p", "modal-sentence", t("Atlas moved to Cphy, so this map prints as one line. Remove the part, or add a Picture part with the map's file from C: > Maps.")));
        break;
      case "cover": { // its design is the document's (Photo holds a picture); the words are the document's own
        const d = doc.design, list = ((choices.design || {}).cover || []).filter((x) => x.uid !== "none");
        const now = d.cover && d.cover !== "none" ? d.cover : "modern";
        box.append(field(t("Design"), picker(t("Design"), list, now, (v) => { d.cover = v; changed(false); openPart(m.id); })));
        if (now === "photo") {
          box.append(field(t("Picture"), picker(t("Picture"), [{ uid: "", name: t("No picture") }, ...choices.pictures], m.src || "", (v) => { m.src = v; changed(false); })));
        }
        box.append(el("p", "dd-hint", t("The title, author and cover details come from the document.")));
        break;
      }
      case "picture":
        box.append(field(t("Picture"), picker(t("Picture"), choices.pictures, m.src, (v) => { m.src = v; refreshSummary(m); changed(false); openPart(m.id); })));
        box.append(field(t("Caption"), text(m.caption, t("Caption"), (v) => { m.caption = v; })));
        if (m.src) { m.labels = m.labels || []; box.append(...labelsField(m)); }
        break;
      case "quote":
        box.append(field(t("Text"), rich(m.body, t("Text"), (v) => { m.body = v; refreshSummary(m); }, 6)));
        box.append(field(t("Author"), text(m.author, t("Author"), (v) => { m.author = v; refreshSummary(m); })));
        box.append(field(t("Source"), text(m.ref, t("Source"), (v) => { m.ref = v; refreshSummary(m); })));
        box.append(el("p", "dd-hint", t("With a source it prints as a primary source; without, as a quotation.")));
        break;
      case "wordbank": {
        box.append(field(t("Title"), text(m.title, t("Title"), (v) => { m.title = v; refreshSummary(m); })));
        box.append(field(t("Words"), text(m.words, t("Words"), (v) => { m.words = v; refreshSummary(m); }, 3)));
        box.append(el("p", "dd-hint", t("Commas between the words.")));
        const sw = el("div", "field field-wide dd-switch-field");
        sw.append(el("label", "", t("Mix the order")), switchInput(m.shuffle, t("Mix the order"), (v) => { m.shuffle = v; changed(false); }));
        box.append(sw);
        break;
      }
      case "divider": {
        const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
        box.append(field(t("Kind"), picker(t("Kind"), opts([["line", t("A line")], ["dots", t("Dots")], ["stars", t("Three stars")], ["space", t("Some space")]]), m.style, (v) => { m.style = v; refreshSummary(m); changed(false); })));
        box.append(field(t("Size"), picker(t("Size"), opts([["small", t("Small")], ["normal", t("Normal")], ["large", t("Large")]]), m.size, (v) => { m.size = v; changed(false); })));
        break;
      }
      case "table": {
        box.append(field(t("Caption"), text(m.caption, t("Caption"), (v) => { m.caption = v; })));
        const sw = el("div", "field field-wide dd-switch-field");
        sw.append(el("label", "", t("The first row is the headings")), switchInput(m.headings, t("The first row is the headings"), (v) => { m.headings = v; changed(false); }));
        const run = el("div", "field field-wide dd-switch-field");
        run.append(el("label", "", t("Runs over pages")), switchInput(!!m.long, t("Runs over pages"), (v) => { m.long = v; changed(false); }));
        box.append(sw, run);
        const grid = el("div", "dd-grid");
        const draw = () => {
          grid.replaceChildren();
          const width = Math.max(...m.rows.map((r) => r.length), 1);
          grid.style.setProperty("--cols", width);
          m.rows.forEach((r, ri) => {
            for (let ci = 0; ci < width; ci++) {
              const i = el("input"); i.type = "text"; i.value = r[ci] || ""; i.setAttribute("aria-label", t("Row %(a)s, column %(b)s", { a: ri + 1, b: ci + 1 }));
              i.addEventListener("input", () => { while (r.length <= ci) r.push(""); r[ci] = i.value; changed(false); });
              grid.append(i);
            }
          });
        };
        draw();
        const tools = el("div", "dd-row-tools");
        const b = (label, fn) => { const x = el("button", "btn btn-sm ghost", label); x.type = "button"; x.addEventListener("click", () => { fn(); draw(); refreshSummary(m); changed(false); }); tools.append(x); };
        b(t("Add a row"), () => m.rows.push(new Array(Math.max(...m.rows.map((r) => r.length), 1)).fill("")));
        b(t("Add a column"), () => m.rows.forEach((r) => r.push("")));
        b(t("Remove the last row"), () => { if (m.rows.length > 1) m.rows.pop(); });
        b(t("Remove the last column"), () => m.rows.forEach((r) => { if (r.length > 1) r.pop(); }));
        const cells = el("div", "field field-wide");
        cells.append(el("label", "", t("Rows")), grid, tools, el("p", "dd-hint", t("Start a cell with = to make it an answer: blank on the sheet, filled on the answer sheet.")));
        box.append(cells);
        break;
      }
      case "question":
        questionEditor(m, box);
        break;
      case "bank":
        bankEditor(m, box);
        break;
      case "section": {
        const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
        box.append(field(t("Title"), text(m.title, t("Title"), (v) => { m.title = v; refreshSummary(m); })));
        const numbers = [["none", t("None")], ["roman", "I, II, III"], ["arabic", "1, 2, 3"], ["letter", "A, B, C"]];
        if (kindOf() === "worksheet") numbers.unshift(["auto", t("As the worksheet")]);
        box.append(field(t("Numbering"), picker(t("Numbering"), opts(numbers), m.numbering === "auto" && kindOf() !== "worksheet" ? "none" : m.numbering, (v) => { m.numbering = v; changed(false); })));
        const pts = el("input"); pts.type = "text"; pts.inputMode = "numeric"; pts.value = m.points || ""; pts.setAttribute("aria-label", t("Points"));
        pts.addEventListener("input", () => { m.points = Math.max(0, Math.min(1000, parseInt(pts.value, 10) || 0)); refreshSummary(m); changed(false); });
        box.append(field(t("Points"), pts));
        box.append(field(t("Frame"), picker(t("Frame"), opts([["line", t("A line")], ["filled", t("A soft fill")], ["none", t("None")]]), m.frame, (v) => { m.frame = v; changed(false); })));
        box.append(field(t("Colour"), picker(t("Colour"), opts([["accent", t("As the theme")], ["gray", t("Gray")], ["green", t("Green")], ["blue", t("Blue")], ["teal", t("Teal")],
          ["purple", t("Purple")], ["red", t("Red")], ["orange", t("Orange")], ["yellow", t("Yellow")]]), m.color, (v) => { m.color = v; changed(false); })));
        const sw = (label, key) => { const r = el("div", "field field-wide dd-switch-field"); r.append(el("label", "", label), switchInput(m[key], label, (v) => { m[key] = v; changed(false); })); return r; };
        box.append(field(t("Title look"), picker(t("Title look"), opts([["heading", t("A heading")], ["label", t("A small label")]]), m.head || "heading", (v) => { m.head = v; changed(false); })));
        box.append(sw(t("Keep on one page"), "keep"), sw(t("Start on a new page"), "newpage"));
        break;
      }
      case "columns": {
        const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
        box.append(field(t("Kind"), picker(t("Kind"), opts([["side", t("Side by side: each column holds its own parts")], ["flow", t("Flowing: the text runs on into the next column")]]), m.mode,
          (v) => { m.mode = v; refreshSummary(m); changed(false); openPart(m.id); })));
        box.append(field(t("Widths"), picker(t("Widths"), opts(["1:1", "2:1", "1:2", "3:1", "1:3", "1:1:1", "2:1:1", "1:2:1", "1:1:1:1"].map((w) => [w, w.replace(/:/g, " : ")])), m.widths, (v) => {
          const n = v.split(":").length;
          while (m.cols.length < n) m.cols.push([]);
          if (m.cols.length > n) { const extra = m.cols.splice(n).flat(); m.cols[n - 1].push(...extra); }
          m.cell_align = (m.cell_align || []).concat(Array(n).fill("left")).slice(0, n);
          m.widths = v; changed(true); openPart(m.id);
        })));
        box.append(field(t("Gap"), picker(t("Gap"), opts([["narrow", t("Narrow")], ["normal", t("Normal")], ["wide", t("Wide")]]), m.gap, (v) => { m.gap = v; changed(false); })));
        const r = el("div", "field field-wide dd-switch-field"); r.append(el("label", "", t("A line between")), switchInput(m.rule, t("A line between"), (v) => { m.rule = v; changed(false); }));
        box.append(r);
        if (m.mode === "side") {
          box.append(field(t("Line up"), picker(t("Line up"), opts([["top", t("At the top")], ["middle", t("In the middle")], ["bottom", t("At the bottom")]]), m.align, (v) => { m.align = v; changed(false); })));
          // each column's own alignment (István 2026-12-17: logos left, centre and right; a signature centred under its column)
          const n = m.widths.split(":").length;
          m.cell_align = (m.cell_align || []).concat(Array(n).fill("left")).slice(0, n);
          const sides = opts([["left", t("Left")], ["center", t("Centre")], ["right", t("Right")]]);
          m.cell_align.forEach((a, k) => box.append(field(t("Column %(a)s", { a: k + 1 }), picker(t("Column %(a)s", { a: k + 1 }), sides, a, (v) => { m.cell_align[k] = v; changed(false); }))));
        }
        break;
      }
      case "answers": case "grid": case "glossary": case "bibliography": case "contents":
        box.append(field(t("Heading"), text(m.title, t("Heading"), (v) => { m.title = v; refreshSummary(m); })));
        if (m.type === "contents" || m.type === "bibliography") box.append(layoutPicker(m));
        if (m.type === "answers") {  // one answer a line or run on in one paragraph, grouped under each section (István 2026-12-12)
          box.append(field(t("Answers"), picker(t("Answers"), [{ uid: "lines", name: t("One per line") }, { uid: "inline", name: t("On one line") }], m.flow || "lines", (v) => { m.flow = v; changed(false); })));
          const r = el("div", "field field-wide dd-switch-field"); r.append(el("label", "", t("Split by section")), switchInput(!!m.by_section, t("Split by section"), (v) => { m.by_section = v; changed(false); }));
          box.append(r);
        }
        break;
      case "title": {
        box.append(layoutPicker(m, () => openPart(m.id)));
        box.append(field(t("Title"), text(doc.title, t("Title"), (v) => { doc.title = v; refreshSummary(m); })));
        box.append(field(t("Subtitle"), text(doc.subtitle, t("Subtitle"), (v) => { doc.subtitle = v; })));
        // the details line under the title, or the header table above it (István 2026-12-12: titles far more customisable)
        const detail = (k, label) => field(label, text(m[k] || "", label, (v) => { m[k] = v; }));
        const swRow = (label, value, onSet) => field(label, switchInput(value, label, (v) => { onSet(v); changed(false); }));
        box.append(fold("title-details", t("Details line"), [
          detail("school", t("School")), detail("subject", t("Subject")), detail("cls", t("Class")), detail("teacher", t("Teacher")), detail("time", t("Time allowed")),
          swRow(t("The total points"), m.total, (v) => { m.total = v; }),
        ]));
        box.append(field(t("Instructions"), rich(m.instructions || "", t("Instructions"), (v) => { m.instructions = v; }, 3)));
        // a thesis title page (Academic in a book, 2026-12-12): the institution, the supervisor, the place; the year is the document's
        if (doc.design.doc_class === "book" && partLayout(m) === "academic") {
          [["institution", t("Institution")], ["faculty", t("Faculty")], ["programme", t("Programme")], ["kind", t("Kind of work")],
            ["supervisor", t("Supervisor")], ["place", t("Place")]].forEach(([k, label]) => box.append(field(label, text(m[k] || "", label, (v) => { m[k] = v; }))));
        }
        break;
      }
      default:
        if (window.DDParts) window.DDParts.editor(m, box, helpers);
        break;
    }
    if (!NO_LAYOUT.includes(m.type)) layoutFields(m, box);
    return box;
  }

  // ------------------------------------------------------------------ questions (2026-12-12): seven types, the answer, the space, points

  const LINES = { short: 2, long: 8 };
  const QABOUT = { short: "A few lines to answer", long: "Room for a longer answer", choice: "Pick the right option", truefalse: "Say whether it is true",
    cloze: "Write the missing words", matching: "Pair the items of two lists", ordering: "Put things in the right order" };
  const QICONS = { short: "pen-line", long: "align-left", choice: "list-checks", truefalse: "toggle-left", cloze: "text-cursor-input", matching: "link-2", ordering: "list-ordered" };
  function newQuestion(type) {
    const q = { id: "q" + Math.random().toString(36).slice(2, 9), type, q: "", a: "", lines: LINES[type] || 0, space: "lines", points: 0, keywords: [] };
    if (type === "choice") q.choices = [{ t: "", ok: false }, { t: "", ok: false }];
    if (type === "matching") q.pairs = [["", ""], ["", ""]];
    if (type === "ordering") q.order = ["", ""];
    return q;
  }
  const typeName = (type) => ((choices.qtypes || []).find((x) => x.uid === type) || { name: type }).name;
  function numberInput(value, label, onSet, max) {
    const i = el("input"); i.type = "text"; i.inputMode = "decimal"; i.autocomplete = "off"; i.value = value ? String(value) : ""; i.setAttribute("aria-label", label);
    i.addEventListener("input", () => { const n = parseFloat(i.value.replace(",", ".")); onSet(isNaN(n) ? 0 : Math.max(0, Math.min(max || 1000, n))); changed(false); });
    return i;
  }
  // Keywords (István 2026-12-12): a dropdown of the keywords already used (in the bank and in this document), several ticked at
  // once; a word typed in its search that is not there yet can be added.
  function knownKeywords() {
    const seen = new Map();
    const add = (w) => { const k = String(w || "").trim(); if (k && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k); };
    (choices.keywords || []).forEach(add); (doc.keywords || []).forEach(add);
    walk().forEach((m) => { if (m.type === "question" && m.item) (m.item.keywords || []).forEach(add); if (m.type === "bank") (m.keywords || []).forEach(add); });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }
  function wordsInput(list, label, onSet) {
    let picked = [...(list || [])];
    const has = (w) => picked.some((x) => x.toLowerCase() === w.toLowerCase());
    const b = el("button", "dd-pick dd-words"); b.type = "button"; b.setAttribute("aria-label", label); b.setAttribute("aria-haspopup", "true");
    const txt = el("span", "");
    b.append(txt, icon("chevron-down"));
    const show = () => { txt.textContent = picked.length ? picked.join(", ") : t("None"); b.classList.toggle("is-empty", !picked.length); };
    show();
    const set = (next) => { picked = next; show(); onSet(picked.slice()); changed(false); };
    b.addEventListener("click", () => cd.menu(b, null, { matchWidth: true, label: label, className: "dd-words-menu", render: (panel) => {
      const wrap = el("span", "search-field"), find = el("input");
      find.type = "text"; find.autocomplete = "off"; find.setAttribute("aria-label", t("Find or add a keyword"));
      wrap.append(icon("search"), find);
      const rows = el("div", "action-menu-section");
      const draw = () => {
        rows.replaceChildren();
        const q = find.value.trim(), words = knownKeywords();
        picked.forEach((w) => { if (!words.some((x) => x.toLowerCase() === w.toLowerCase())) words.push(w); });
        words.filter((w) => !q || w.toLowerCase().includes(q.toLowerCase())).forEach((w) => {
          const on = has(w), row = el("button", "action-menu-item"); row.type = "button";
          row.setAttribute("role", "menuitemcheckbox"); row.setAttribute("aria-checked", on ? "true" : "false");
          row.append(el("span", "", w));  // the shared menu ticks a checked row at its right
          row.addEventListener("click", () => { set(on ? picked.filter((x) => x.toLowerCase() !== w.toLowerCase()) : picked.concat([w])); draw(); });
          rows.append(row);
        });
        if (q && !words.some((w) => w.toLowerCase() === q.toLowerCase())) {
          const add = el("button", "action-menu-item"); add.type = "button";
          add.append(icon("plus"), el("span", "", t("Add “%(a)s”", { a: q })));
          add.addEventListener("click", () => { set(picked.concat([q])); find.value = ""; draw(); find.focus(); });
          rows.append(add);
        }
        if (!rows.children.length) rows.append(el("p", "dd-words-empty", t("Type a keyword to add it.")));
      };
      find.addEventListener("input", draw);
      find.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); const first = rows.querySelector("button"); if (first) first.click(); } });
      panel.append(wrap, rows);
      draw();
      setTimeout(() => find.focus({ preventScroll: true }), 0);
    } }));
    return b;
  }
  // A list of rows each with one text input (an option, a pair's half, a line to order), a remove button and an Add button.
  function rowList(rows, make, add, addLabel, redraw) {
    const wrap = el("div", "dd-rows");
    rows.forEach((r, k) => {
      const row = el("div", "dd-row");
      row.append(...make(r, k));
      const x = el("button", "icon-btn"); x.type = "button"; x.title = t("Remove"); x.setAttribute("aria-label", t("Remove row %(a)s", { a: k + 1 })); x.append(icon("x"));
      x.addEventListener("click", () => { rows.splice(k, 1); changed(false); redraw(); });
      row.append(x);
      wrap.append(row);
    });
    const b = el("button", "btn btn-sm ghost"); b.type = "button"; b.append(icon("plus"), el("span", "", addLabel));
    b.addEventListener("click", () => { rows.push(add()); changed(false); redraw(); });
    wrap.append(b);
    return wrap;
  }
  function questionCard(m, it, k, redraw) {
    const card = el("li", "dd-qcard");
    card.dataset.question = it.id;
    const head = el("div", "dd-qcard-head");
    const num = el("span", "dd-qcard-num", it.type === "text" ? "¶" : String(m.items.slice(0, k + 1).filter((x) => x.type !== "text").length));
    const kind = picker(t("Type"), choices.qtypes || [], it.type, (v) => {
      const fresh = newQuestion(v);
      Object.keys(fresh).forEach((key) => { if (!(key in it) || key === "type" || (key === "lines" && !it.lines)) it[key] = fresh[key]; });
      it.type = v; changed(false); redraw();
    });
    if (it.bank) kind.disabled = true;
    const menu = el("button", "icon-btn"); menu.type = "button"; menu.title = t("More"); menu.setAttribute("aria-label", t("Question %(a)s actions", { a: k + 1 })); menu.append(icon("more-horizontal"));
    menu.addEventListener("click", () => cd.menu(menu, [
      { label: t("Move up"), icon: "arrow-up", disabled: k === 0, onSelect: () => { m.items.splice(k - 1, 0, m.items.splice(k, 1)[0]); changed(false); redraw(); } },
      { label: t("Move down"), icon: "arrow-down", disabled: k === m.items.length - 1, onSelect: () => { m.items.splice(k + 1, 0, m.items.splice(k, 1)[0]); changed(false); redraw(); } },
      { label: t("Duplicate"), icon: "copy", onSelect: () => { const c = JSON.parse(JSON.stringify(it)); c.id = newQuestion("short").id; delete c.bank; m.items.splice(k + 1, 0, c); changed(false); redraw(); } },
      { label: t("Remove the question"), icon: "trash", danger: true, onSelect: () => { m.items.splice(k, 1); changed(false); redraw(); refreshSummary(m); } },
    ]));
    head.append(num, kind, el("span", "spacer"), menu);
    card.append(head);
    const body = el("div", "dd-qcard-body");
    if (it.bank) {
      body.append(el("p", "dd-qcard-ref", it.q || t("A question of the bank")));
      body.append(el("p", "dd-hint", t("From the question bank: it prints as it is written in its own document, and is changed there.")));
      body.append(field(t("Points"), numberInput(it.points, t("Points"), (v) => { it.points = v; }, 1000)));
      card.append(body);
      return card;
    }
    body.append(...questionFields(m, it, redraw));
    card.append(body);
    return card;
  }
  // A question's own fields: its text, its options or pairs, its answer and criteria; in `more` its room to answer and keywords.
  function questionFields(m, it, redraw, more) {
    const body = { nodes: [], append(...x) { this.nodes.push(...x); } };
    const extra = more || body;
    let pointsInput = null;
    const words = it.type === "text" ? t("Text") : t("Question");
    body.append(field(words, text(it.q, words, (v) => { it.q = v; refreshSummary(m); }, it.type === "text" || it.type === "long" ? 5 : 2)));
    if (it.type === "cloze") body.append(el("p", "dd-hint", t("Put the words to leave blank in [square brackets].")));
    if (it.type === "choice") {
      const opts = el("div", "field field-wide"); opts.append(el("label", "", t("Options, the right ones ticked")));
      const holder = el("div"); opts.append(holder);
      const redrawOpts = () => { holder.replaceChildren(); holder.append(rowList(it.choices, (c, i) => {
        const ok = el("button", "icon-btn dd-tick" + (c.ok ? " is-on" : "")); ok.type = "button"; ok.setAttribute("aria-pressed", c.ok ? "true" : "false");
        ok.title = c.ok ? t("A right answer") : t("Mark as a right answer"); ok.setAttribute("aria-label", t("Option %(a)s is right", { a: i + 1 })); ok.append(icon("check"));
        ok.addEventListener("click", () => { c.ok = !c.ok; changed(false); redrawOpts(); });
        return [ok, text(c.t, t("Option %(a)s", { a: i + 1 }), (v) => { c.t = v; })];
      }, () => ({ t: "", ok: false }), t("Add an option"), redrawOpts)); };
      redrawOpts();
      body.append(opts);
    }
    if (it.type === "truefalse") {
      body.append(field(t("Answer"), picker(t("Answer"), [{ uid: "true", name: t("True") }, { uid: "false", name: t("False") }], it.a, (v) => { it.a = v; changed(false); })));
    }
    if (it.type === "matching") {
      const box = el("div", "field field-wide"); box.append(el("label", "", t("Pairs, as they match")));
      const holder = el("div"); box.append(holder);
      const redrawPairs = () => { holder.replaceChildren(); holder.append(rowList(it.pairs, (p, i) => {
        const pair = el("div", "dd-pair");
        pair.append(text(p[0], t("Pair %(a)s, left", { a: i + 1 }), (v) => { p[0] = v; }), text(p[1], t("Pair %(a)s, right", { a: i + 1 }), (v) => { p[1] = v; }));
        return [el("span", "dd-row-num", String(i + 1)), pair];
      }, () => ["", ""], t("Add a pair"), redrawPairs)); };
      redrawPairs();
      body.append(box, el("p", "dd-hint", t("The right column prints mixed, with letters.")));
    }
    if (it.type === "ordering") {
      const box = el("div", "field field-wide"); box.append(el("label", "", t("In the right order")));
      const holder = el("div"); box.append(holder);
      const redrawOrder = () => { holder.replaceChildren(); holder.append(rowList(it.order, (v, i) => [el("span", "dd-row-num", String(i + 1)),
        text(v, t("Line %(a)s", { a: i + 1 }), (x) => { it.order[i] = x; })], () => "", t("Add a line"), redrawOrder)); };
      redrawOrder();
      body.append(box, el("p", "dd-hint", t("They print mixed; the answer sheet numbers them.")));
    }
    if (it.type === "short" || it.type === "long") {
      body.append(field(t("Answer"), text(it.a, t("Answer"), (v) => { it.a = v; }, 2)));
      // marking criteria, one a line ending with its points ("Two facts presented 4"); the question is worth their sum
      const critText = (it.criteria || []).map((c) => `${c.t} ${c.points}`).join("\n");
      body.append(field(t("Marking criteria"), text(critText, t("Marking criteria"), (v) => {
        it.criteria = v.split("\n").map((line) => line.match(/^(.*?)[\s:—–-]+(\d+(?:[.,]\d+)?)\s*(?:p|pt|pts|points?|puncte?)?\.?\s*$/i))
          .filter((x) => x && x[1].trim()).map((x) => ({ t: x[1].trim(), points: parseFloat(x[2].replace(",", ".")) }));
        if (it.criteria.length) { it.points = it.criteria.reduce((a, c) => a + c.points, 0); if (pointsInput) pointsInput.value = String(it.points); }
      }, 3)));
      body.append(el("p", "dd-hint", t("One a line, ending with its points: Two facts presented 4. The question is worth their sum.")));
      extra.append(field(t("Room to answer"), picker(t("Room to answer"), choices.spaces || [], it.space, (v) => { it.space = v; changed(false); redraw(); })));
      if (it.space !== "none") extra.append(field(it.space === "lines" ? t("Lines") : t("Height in lines"), numberInput(it.lines, t("Lines"), (v) => { it.lines = Math.round(v); }, 40)));
    }
    if (it.type !== "text") {
      const pts = pointsField(it, redraw);
      pointsInput = pts.querySelector("input");
      body.append(field(t("Points"), pts));
    }
    if (choices.teaching && it.type !== "text") extra.append(field(t("Keywords"), wordsInput(it.keywords, t("Keywords"), (v) => { it.keywords = v; })));
    return body.nodes;
  }
  // A question's points: the worksheet's rule gives them ("2, automatic") until typed by hand, which a dot marks and a button undoes.
  function autoPoints(it) {
    const L = doc.look || {}, rule = L.pts_rule || "manual";
    const can = (q) => rule !== "manual" && !q.fixed && !(q.criteria || []).length && !q.bank && q.type !== "text";
    if (kindOf() !== "worksheet" || !can(it)) return null;
    const num = (k, d) => { const n = parseFloat(L[k]); return isNaN(n) ? d : n; };
    if (rule === "each") return num("pts_each", 1);
    if (rule === "type") {
      const per = num("pt_" + it.type, { short: 2, long: 5 }[it.type] || 1);
      if (it.type === "matching") return per * Math.max(1, (it.pairs || []).filter((p) => (p[0] || "").trim() || (p[1] || "").trim()).length);
      if (it.type === "cloze") return per * Math.max(1, ((it.q || "").match(/\[([^[\]\n]{1,80})\](?!\()/g) || []).length);
      return per;
    }
    const all = walk().filter((x) => x.type === "question").map((x) => x.item);
    const auto = all.filter(can), rest = all.filter((q) => !can(q) && q.type !== "text").reduce((a, q) => a + (parseFloat(q.points) || 0), 0);
    return auto.length ? Math.round(Math.max(0, num("pts_total", 100) - num("pts_start", 0) - rest) / auto.length * 100) / 100 : 0;
  }
  function pointsField(it, redraw) {
    const wrap = el("span", "dd-points");
    const auto = autoPoints(it);
    const input = numberInput(auto !== null ? auto : it.points, t("Points"), (v) => { it.points = v; if (autoRuleOn()) it.fixed = true; });
    wrap.append(input);
    if (auto !== null) wrap.append(el("span", "dd-points-auto", t("automatic")));
    else if (it.fixed && autoRuleOn()) {
      const back = el("button", "icon-btn dd-points-reset"); back.type = "button"; back.title = t("Back to automatic"); back.setAttribute("aria-label", t("Back to automatic"));
      back.append(icon("rotate-ccw"));
      back.addEventListener("click", () => { delete it.fixed; changed(false); redraw(); });
      wrap.classList.add("is-changed");
      wrap.append(back);
    }
    return wrap;
  }
  function autoRuleOn() { return kindOf() === "worksheet" && ((doc.look || {}).pts_rule || "manual") !== "manual"; }
  // The Question part: its type, its fields; room to answer and keywords folded under More.
  function questionEditor(m, box) {
    const it = m.item;
    const redraw = () => { refreshSummary(m); openPart(m.id); };
    if (it.bank) {
      box.append(el("p", "dd-qcard-ref", it.q || t("A question of the bank")));
      box.append(el("p", "dd-hint", t("From the question bank: it prints as it is written in its own document, and is changed there.")));
      box.append(field(t("Points"), numberInput(it.points, t("Points"), (v) => { it.points = v; }, 1000)));
      return;
    }
    box.append(field(t("Type"), picker(t("Type"), (choices.qtypes || []).filter((x) => x.uid !== "text"), it.type, (v) => {
      const fresh = newQuestion(v);
      Object.keys(fresh).forEach((key) => { if (!(key in it) || key === "type" || (key === "lines" && !it.lines)) it[key] = fresh[key]; });
      it.type = v; changed(false); redraw();
    })));
    const more = { nodes: [], append(...x) { this.nodes.push(...x); } };
    box.append(...questionFields(m, it, redraw, more));
    if (more.nodes.length) box.append(fold("more", t("Room to answer and keywords"), more.nodes));
  }
  function questionsField(m) {
    const wrap = el("div", "field field-wide");
    const list = el("ol", "dd-qcards");
    const redraw = () => { list.replaceChildren(...m.items.map((it, k) => questionCard(m, it, k, redraw))); refreshSummary(m); };
    redraw();
    const add = el("button", "btn btn-sm"); add.type = "button"; add.append(icon("plus"), el("span", "", t("Add a question")));
    add.addEventListener("click", () => cd.menu(add, (choices.qtypes || []).map((x) => ({ label: x.name, onSelect: () => {
      m.items.push(newQuestion(x.uid)); changed(false); redraw();
      const last = list.lastElementChild; if (last) { last.scrollIntoView({ block: "nearest" }); const f = last.querySelector("textarea, input"); if (f) f.focus(); }
    } })), { label: t("Add a question") }));
    wrap.append(el("label", "", t("Questions")), list, add);
    return wrap;
  }
  let pendingQuestion = root.dataset.question || "";

  // A "Questions from the bank" part: what it draws for every variant, and how many questions of the bank fit it.
  function bankEditor(m, box) {
    const opts = (pairs) => pairs.map(([uid, name]) => ({ uid, name }));
    box.append(field(t("Title"), text(m.title, t("Title"), (v) => { m.title = v; refreshSummary(m); })));
    box.append(field(t("Type"), picker(t("Type"), choices.bank_types || [], m.qtype, (v) => { m.qtype = v; m.lines = LINES[v] || m.lines; changed(false); refreshSummary(m); openPart(m.id); })));
    if (m.qtype === "map") {  // an old blank map, removed with Atlas (AT-22): the sheet prints without it
      box.append(el("p", "dd-hint", t("Blank maps left with Atlas (moved to Cphy): the sheet prints without this one. Pick another type or remove the part.")));
    } else {
      box.append(field(t("How many"), numberInput(m.count, t("How many"), (v) => { m.count = Math.round(v); refreshSummary(m); fetchBank(); }, 100)));
      box.append(field(t("Keywords"), wordsInput(m.keywords, t("Keywords"), (v) => { m.keywords = v; fetchBankSoon(); })));
      box.append(el("p", "dd-hint", t("Only questions with all these keywords are drawn.")));
      const shares = text((m.split || []).map((x) => `${x.keyword} ${x.percent}`).join("\n"), t("Shares"), (v) => {
        m.split = v.split("\n").map((line) => { const g = line.trim().match(/^(.*?)[\s:]+(\d+(?:[.,]\d+)?)\s*%?$/); return g ? { keyword: g[1].trim(), percent: parseFloat(g[2].replace(",", ".")) } : null; }).filter(Boolean);
        fetchBankSoon();
      }, 3);
      box.append(field(t("Shares by keyword"), shares), el("p", "dd-hint", t("One keyword per line with its share, like: easy 50")));
      if (m.qtype === "choice") {
        const r = el("div", "field field-wide dd-switch-field"); r.append(el("label", "", t("Several right answers")), switchInput(m.multi, t("Several right answers"), (v) => { m.multi = v; changed(false); fetchBank(); }));
        box.append(r);
        box.append(field(t("Scoring"), picker(t("Scoring"), choices.scoring || [], m.scoring, (v) => { m.scoring = v; changed(false); })));
      }
      if (m.qtype === "short" || m.qtype === "long") {
        box.append(field(t("Room to answer"), picker(t("Room to answer"), choices.spaces || [], m.room, (v) => { m.room = v; changed(false); })));
        box.append(field(t("Lines"), numberInput(m.lines, t("Lines"), (v) => { m.lines = Math.round(v); }, 40)));
      }
    }
    box.append(field(t("Weight"), numberInput(m.weight, t("Weight"), (v) => { m.weight = v || null; }, 1000)), el("p", "dd-hint", t("The exam's points are shared by weight; 1 when empty.")));
    const facts = el("div", "dd-bank-facts"); facts.dataset.bankFacts = m.id;
    box.append(facts);
    drawBankFacts(m);
    fetchBank();
  }
  function drawBankFacts(m) {
    const box = $(`[data-bank-facts="${m.id}"]`);
    if (!box) return;
    const info = bankInfo.parts[m.id];
    box.replaceChildren();
    if (!choices.teaching) { box.append(el("p", "dd-warn", t("Turn on the Teaching module to draw questions from the bank."))); return; }
    if (!info) return;
    (info.rows || []).forEach((r) => {
      const row = el("div", "dd-fact" + (r.short ? " is-short" : ""));
      row.append(el("span", "", (r.keyword || t("All")) + " · " + t("%(a)s needed", { a: r.need })), el("span", "spacer"), el("span", "", t("%(a)s in the bank", { a: r.available })));
      box.append(row);
    });
    bankInfo.shortages.filter((x) => x.part === m.id).forEach((x) => box.append(el("p", "dd-warn", t("%(a)s more questions needed for every variant to differ%(b)s", { a: x.missing, b: x.keyword ? " (" + x.keyword + ")" : "" }))));
  }
  let bankTimer = null;
  function fetchBankSoon() { clearTimeout(bankTimer); bankTimer = setTimeout(fetchBank, 500); }
  async function fetchBank() {
    if (!choices.teaching || !walk().some((x) => x.type === "bank")) return;
    try { bankInfo = await (await api("/documents/doc/bank/summary", { doc })).json(); } catch (e) { return; }
    walk().filter((x) => x.type === "bank").forEach(drawBankFacts);
    const ex = $("[data-dd-exam-short]"); if (ex) drawExamShort(ex);
  }
  function drawExamShort(box) {
    box.replaceChildren();
    const missing = bankInfo.shortages.reduce((n, x) => n + x.missing, 0);
    if (missing) box.append(el("p", "dd-warn", t("The bank is %(a)s questions short for these variants: they will repeat some questions.", { a: missing })));
  }

  // Under the pages: the answer sheet switch, and the variant shown of an exam (Alpaca 1, Brazil 2...).
  function drawStrip(box) {
    const bar = $("[data-dd-strip]");
    if (!bar) return;
    const dp = $(".dp", box);
    const kind = kindOf();
    const has = walk().filter((x) => (info(x.type).kinds || []).includes(kind)).some((x) => x.type === "exercises" || x.type === "bank" || x.type === "answers" || (x.show && x.show !== "both") || (x.labels && x.labels.length)
      || (x.type === "table" && (x.rows || []).some((r) => r.some((c) => String(c).startsWith("=")))));
    bar.replaceChildren();
    bar.hidden = !has;
    if (!has) { drawTabs(false); return; }
    const names = dp && dp.dataset.examNames ? dp.dataset.examNames.split("|") : [];
    if (names.length > 1) {
      const prev = el("button", "icon-btn"); prev.type = "button"; prev.title = t("Previous variant"); prev.setAttribute("aria-label", t("Previous variant")); prev.append(icon("chevron-left"));
      const next = el("button", "icon-btn"); next.type = "button"; next.title = t("Next variant"); next.setAttribute("aria-label", t("Next variant")); next.append(icon("chevron-right"));
      prev.disabled = variant <= 0; next.disabled = variant >= names.length - 1;
      prev.addEventListener("click", () => { variant = Math.max(0, variant - 1); drawPages(); });
      next.addEventListener("click", () => { variant = Math.min(names.length - 1, variant + 1); drawPages(); });
      const which = picker(t("Variant"), names.map((n, i) => ({ uid: String(i), name: n })), String(Math.min(variant, names.length - 1)), (v) => { variant = parseInt(v, 10); drawPages(); });
      which.classList.add("dd-variant");
      bar.append(prev, which, next);
    }
    if (!bar.childElementCount) bar.hidden = true;
    drawTabs(has);
  }
  // Worksheet | Answer sheet over the pages (István 2026-12-20: "a different tab for the same document"), in place of a switch.
  function drawTabs(has) {
    const tabs = $("[data-dd-tabs]");
    if (!tabs) return;
    tabs.replaceChildren(); tabs.hidden = !has;
    if (!has) { if (answers) { answers = false; drawPages(); } return; }
    const kind = kindOf(), exam = choices.teaching && walk().some((x) => x.type === "bank");
    [[false, exam ? t("Exam") : kind === "worksheet" ? t("Worksheet") : t("The document")], [true, t("Answer sheet")]].forEach(([on, name]) => {
      const b = el("button", "dd-sheet-tab" + (answers === on ? " is-on" : ""), name); b.type = "button";
      b.setAttribute("role", "tab"); b.setAttribute("aria-selected", answers === on ? "true" : "false");
      b.addEventListener("click", () => { if (answers !== on) { answers = on; drawPages(); } });
      tabs.append(b);
    });
  }

  // From the question bank (Teaching): questions written in other documents, dropped into an Exercises part as they are.
  // ------------------------------------------------------------------ Document settings: design and details in one window

  // The look of this document: page, type, colour, header and footer (2026-12-12). Each row saves as it changes.
  // ------------------------------------------------------------------ the Document panel (István 2026-12-12 rework)
  // On top the four choices that make a document: its Kind (what it is and which parts it has), its Style (how dense the pages are),
  // its Theme (how it looks) and its language. Everything else is closed in sections; a section and a row show a dot where they
  // differ from the defaults of this kind, theme and style (Settings > Documents), with Back to the defaults.
  const openSections = new Set();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clone = (v) => JSON.parse(JSON.stringify(v));
  function kindOf() { return (choices.kinds || []).some((k) => k.uid === doc.kind) ? doc.kind : "article"; }
  function densityOf() { const d = (doc.look || {}).density; return (choices.densities || []).some((x) => x.uid === d) ? d : (kindOf() === "worksheet" ? "compact" : "normal"); }
  function defaultsNow() { return (((choices.defaults || {})[kindOf()] || {})[styleOf()] || {})[densityOf()] || {}; }
  // after a switch of kind, theme or style every choice still at the old default takes the new one; changed choices stay
  function follow(before) {
    const after = defaultsNow(), L = doc.look;
    Object.keys(after).forEach((k) => { if (k !== "style" && k !== "density" && same(L[k], before[k])) L[k] = clone(after[k]); });
  }
  function segmented(label, list, current, onPick) {
    const box = el("div", "dd-seg"); box.setAttribute("role", "radiogroup"); box.setAttribute("aria-label", label);
    list.forEach((x) => {
      const b = el("button", "dd-seg-btn" + (x.uid === current ? " is-on" : ""), x.name); b.type = "button";
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", x.uid === current ? "true" : "false");
      b.addEventListener("click", () => { if (x.uid !== current) onPick(x.uid); });
      box.append(b);
    });
    return box;
  }
  // the kinds' own words; the kinds of 2026-12-17 (letter, form, poster, plan, CV, slides) share the general ones
  const NOT_PRINTED = new Proxy({ worksheet: "Not printed in a worksheet", article: "Not printed in an article", book: "Not printed in a book" },
    { get: (o, k) => o[k] || "Not printed in this kind of document" });
  const USE_AS = new Proxy({ worksheet: "Use as the defaults for every worksheet", article: "Use as the defaults for every article", book: "Use as the defaults for every book" },
    { get: (o, k) => o[k] || "Use as the defaults for this kind" });
  const OWN = new Proxy({ worksheet: "Texign's own defaults for worksheets", article: "Texign's own defaults for articles", book: "Texign's own defaults for books" },
    { get: (o, k) => o[k] || "Texign's own defaults for this kind" });
  function redrawPanel() { const sc = insp.body.parentElement.scrollTop; showDocument(); insp.body.parentElement.scrollTop = sc; }
  // a closed section; `keys` are the look choices it holds, counted when they differ from the defaults
  // `extra`: changes counted inside it (More settings counts what its sections hold, and leaves Back to the defaults to them)
  function section(key, title, rows, keys, extra) {
    rows = rows.filter(Boolean);
    if (!rows.length) return null;
    const d = defaultsNow(), L = doc.look || {};
    const dd = choices.design_defaults || {}, D = doc.design || {};
    const designKeys = (keys || []).filter((k) => k.startsWith("design."));
    const diff = (keys || []).filter((k) => !k.startsWith("design.") && k in d && !same(L[k], d[k]));
    const designDiff = designKeys.map((k) => k.slice(7)).filter((k) => k in dd && D[k] !== dd[k]);
    const count = diff.length + designDiff.length + (extra || 0);
    const isOpen = openSections.has(key);
    const box = el("div", "dd-sec" + (isOpen ? " is-open" : ""));
    const head = el("button", "dd-sec-head"); head.type = "button"; head.setAttribute("aria-expanded", isOpen ? "true" : "false");
    head.append(el("span", "dd-sec-title", title), el("span", "spacer"));
    if (count) { const c = el("span", "dd-sec-changed", count === 1 ? t("1 changed") : t("%(a)s changed", { a: count })); c.prepend(el("span", "dd-dot")); head.append(c); }
    head.append(icon(isOpen ? "chevron-down" : "chevron-right"));
    const body = el("div", "dd-sec-body"); body.hidden = !isOpen;
    body.append(...rows);
    if (count && !extra) {
      const back = el("button", "btn btn-sm dd-sec-reset", t("Back to the defaults")); back.type = "button";
      back.addEventListener("click", () => { diff.forEach((k) => { L[k] = clone(d[k]); }); designDiff.forEach((k) => { D[k] = dd[k]; }); changed(false); redrawPanel(); });
      body.append(back);
    }
    head.addEventListener("click", () => { if (openSections.has(key)) openSections.delete(key); else openSections.add(key); redrawPanel(); });
    box.append(head, body);
    return box;
  }
  function lookRow(k, label, list) {
    const L = doc.look, d = defaultsNow();
    const row = settingRow(label, picker(label, list || (choices.look || {})[k] || [], L[k], (v) => { L[k] = v; changed(false); redrawPanel(); }));
    if (k in d && !same(L[k], d[k])) row.classList.add("is-changed");
    return row;
  }
  // a design choice (language, notes, colours...) against what Settings > Documents gives a new document
  function designRow(k, label, list) {
    const d = doc.design, dflt = (choices.design_defaults || {})[k];
    const row = settingRow(label, picker(label, list, d[k], (v) => { d[k] = v; changed(false); redrawPanel(); }));
    if (dflt !== undefined && d[k] !== dflt) row.classList.add("is-changed");
    return row;
  }
  function lookSwitch(k, label) {
    const L = doc.look, d = defaultsNow();
    const row = settingRow(label, switchInput(L[k], label, (v) => { L[k] = v; changed(false); redrawPanel(); }));
    if (k in d && !same(L[k], d[k])) row.classList.add("is-changed");
    return row;
  }
  // An exam from the bank: how many variants, how they may repeat questions, the points, printing on both sides (Teaching).
  function examRows() {
    const ex = doc.exam = doc.exam || { variants: 30, overlap: "questions", shuffle: true, total: 100, duplex: true };
    const short = el("div"); short.dataset.ddExamShort = "1";
    drawExamShort(short);
    const sw = (key, label) => switchInput(ex[key], label, (v) => { ex[key] = v; changed(false); });
    return [
      settingRow(t("Variants"), numberInput(ex.variants, t("Variants"), (v) => { ex.variants = Math.max(1, Math.round(v)); fetchBankSoon(); }, 200)),
      settingRow(t("Questions"), picker(t("Questions"), choices.overlaps || [], ex.overlap, (v) => { ex.overlap = v; changed(false); fetchBank(); })),
      settingRow(t("Mix the options"), sw("shuffle", t("Mix the options"))),
      settingRow(t("Total points"), numberInput(ex.total, t("Total points"), (v) => { ex.total = v; }, 10000)),
      settingRow(t("Print on both sides"), sw("duplex", t("Print on both sides"))),
      short,
    ];
  }
  // A worksheet's own settings (István 2026-12-12): the rule that gives the questions their points, where the points show on the sheet
  // (the answer sheet's barem always has them), and how sections and questions are numbered.
  const PT_TYPES = [["choice", "Multiple choice, each"], ["truefalse", "True or false, each"], ["matching", "Matching, each pair"], ["ordering", "Put in order, each"],
    ["cloze", "Fill in the blanks, each blank"], ["short", "Short answer, each"], ["long", "Long answer, each"]];
  function lookNumber(k, label, max) {
    const L = doc.look, d = defaultsNow();
    const row = settingRow(label, numberInput(L[k], label, (v) => { L[k] = v; }, max || 1000));
    if (k in d && !same(L[k], d[k])) row.classList.add("is-changed");
    return row;
  }
  function worksheetKeys(parts) {
    return ["pts_show", "points", "pts_start", "secnum", "qnumbers", "room", "truefalse"]
      .concat(parts.some((x) => x.type === "bank") ? ["exercise", "questions"] : []);
  }
  function worksheetRows(parts) {
    const bank = parts.some((x) => x.type === "bank");
    return [
      lookNumber("pts_start", t("Points from the start")),
      lookRow("pts_show", t("Show points")),
      lookRow("points", t("Points written as")),
      lookRow("secnum", t("Section numbers")),
      lookRow("qnumbers", t("Question numbers")),
      lookRow("room", t("Room to answer")),
      lookRow("truefalse", t("True or false")),
      bank && lookRow("exercise", t("Bank parts labelled")),
      bank && lookRow("questions", t("Questions in a bank part")),
      choices.teaching && parts.some((x) => x.type === "question") && settingRow(t("Keywords for the bank"), (() => { const i = wordsInput(doc.keywords, t("Keywords"), (v) => { doc.keywords = v; }); i.classList.add("dd-setting-text"); return i; })()),
    ].filter(Boolean);
  }
  function themeList() { return choices.themes.map((th) => ({ uid: th.uid, name: th.name })); }
  function settingsNodes() {
    doc.look = doc.look || {};
    const d = doc.design, opt = choices.design, L = doc.look, kind = kindOf(), book = kind === "book";
    const set = (k) => (v) => { d[k] = v; changed(false); };
    const ruleName = (key, v) => v ? (((choices.rules || {})[key] || []).find((r) => r.uid === v) || { name: v }).name : "";
    const cover = (key, value, label, onSet, inherit, isDate) => window.CoverField({ value, label, inherit, date: isDate,
      rules: (choices.rules || {})[key], presets: (choices.presets || {})[key], onChange: (v) => { onSet(v); changed(false); } });
    const textBox = (value, label, onInput) => { const i = text(value, label, onInput); i.classList.add("dd-setting-text"); return i; };
    const parts = walk();
    const hasQuestions = parts.some((x) => x.type === "question" || x.type === "bank");
    const slot = (key, i, label) => { L[key] = L[key] || ["", "", ""]; return settingRow(label, textBox(L[key][i], label, (v) => { L[key][i] = v; })); };
    const accents = [{ uid: "", name: t("As the colours") }, { uid: "#963A45", name: t("Bordeaux") }, { uid: "#1D4ED8", name: t("Blue") }, { uid: "#15803D", name: t("Green") },
      { uid: "#0F766E", name: t("Teal") }, { uid: "#7E22CE", name: t("Purple") }, { uid: "#C2410C", name: t("Orange") }, { uid: "#374151", name: t("Graphite") }];
    if (L.accent && !accents.some((a) => a.uid === L.accent)) accents.push({ uid: L.accent, name: L.accent });
    const top = el("div", "dd-doc-top");
    const shelf = (label, control) => { const f = el("div", "dd-top-field"); f.append(el("span", "dd-top-label", label), control); return f; };
    const kindRow = settingRow(t("Kind"), picker(t("Kind"), (choices.kinds || []).filter((k) => !k.old || k.uid === kind), kind, (v) => {
      // kinds New no longer offers (letter, form, poster, CV; István 2026-12-20) show only on a document that already is one;
      // the theme and style follow the new kind's when they were the old kind's own; picked ones stay
      const was = (choices.starts || {})[kind] || {}, will = (choices.starts || {})[v] || {};
      const moveTheme = styleOf() === was.style, moveDensity = densityOf() === was.density;
      const before = defaultsNow(); doc.kind = v; d.doc_class = v === "book" ? "book" : "article";
      if (moveTheme && will.style) L.style = will.style;
      L.density = moveDensity && will.density ? will.density : densityOf();
      follow(before); changed(true); redrawPanel();
    }));
    // On top only what a document is mostly decided by (István 2026-12-20, "friendly and simple"): its title, its look (theme tiles
    // and spacing), paper or screen, and a worksheet's points. Everything else waits under More settings.
    top.append(...[
      settingRow(t("Title"), textBox(doc.title, t("Title"), (v) => { doc.title = v; walk().filter((x) => x.type === "title").forEach(refreshSummary); })),
      shelf(t("Look"), themeTiles((v) => { const before = defaultsNow(); L.style = v; follow(before); changed(false); redrawPanel(); })),
      shelf(t("Spacing"), segmented(t("Spacing"), choices.densities || [], densityOf(), (v) => { const before = defaultsNow(); L.density = v; follow(before); changed(false); redrawPanel(); })),
      // what the document is made for (István 2026-12-17 21:16): each theme has a face for paper and one for screens
      shelf(t("For"), segmented(t("For"), (choices.look.face || []), L.face || "print", (v) => { L.face = v; changed(false); redrawPanel(); })),
      // room between questions (István 2026-12-20: "sometimes it's too crowded"), on top of the Spacing
      kind === "worksheet" && shelf(t("Between questions"), segmented(t("Between questions"), (choices.look.qspace || []), L.qspace || "normal", (v) => { L.qspace = v; changed(false); redrawPanel(); })),
      ...(kind === "worksheet" ? pointsRows() : []),
    ].filter(Boolean));
    const chapters = ((choices.layouts || {}).chapter || []).map((x) => (x.uid ? x : { uid: "", name: t("As the theme") }));
    const inner = [
      section("title", t("Title page"), [
        settingRow(t("Subtitle"), textBox(doc.subtitle, t("Subtitle"), (v) => { doc.subtitle = v; })),
        settingRow(t("Author"), cover("author", doc.author, t("Author"), (v) => { doc.author = v; }, choices.front.author || "")),
        settingRow(t("Date"), cover("date", doc.date, t("Date"), (v) => { doc.date = v; }, null, true)),
      ], []),
      kind === "worksheet" && [section("worksheet", t("Worksheet"), worksheetRows(parts), worksheetKeys(parts)), worksheetKeys(parts)],
      book && hasQuestions && [section("questions", t("Questions"), [
        lookRow("points", t("Points written as")), lookRow("room", t("Room to answer")), lookRow("truefalse", t("True or false")),
      ], ["points", "room", "truefalse"]), ["points", "room", "truefalse"]],
      [section("page", t("Page"), [lookRow("paper", t("Paper")), lookRow("orientation", t("Orientation")), lookRow("margins", t("Margins")),
        lookSwitch("fit", t("Fit on one page")),
        book && opt.sides && designRow("sides", t("Sides"), opt.sides)], ["paper", "orientation", "margins", "fit"].concat(book ? ["design.sides"] : [])),
        ["paper", "orientation", "margins", "fit"].concat(book ? ["design.sides"] : [])],
      [section("type", t("Font and spacing"), [lookRow("font", t("Font")), lookRow("size", t("Size")), lookRow("spacing", t("Line spacing")), lookRow("emphasis", t("Emphasis"))],
        ["font", "size", "spacing", "emphasis"]), ["font", "size", "spacing", "emphasis"]],
      [section("headings", t("Headings"), [lookRow("h1", t("Headings")), lookRow("h2", t("Subheadings")), lookRow("h3", t("Small headings")),
        book && lookRow("chapter", t("Chapter openings"), chapters)], ["h1", "h2", "h3", "chapter"]), ["h1", "h2", "h3", "chapter"]],
      kind !== "worksheet" && [section("notes", t("Notes and citations"), [
        opt.notes && designRow("notes", t("Notes as"), opt.notes),
        opt.citations && designRow("citations", t("Citations"), opt.citations),
      ], ["design.notes", "design.citations"]), ["design.notes", "design.citations"]],
      [section("furniture", t("Header and footer"), [
        slot("header", 0, t("Header, left")), slot("header", 1, t("Header, centre")), slot("header", 2, t("Header, right")),
        slot("footer", 0, t("Footer, left")), slot("footer", 1, t("Footer, centre")), slot("footer", 2, t("Footer, right")),
        lookSwitch("first", t("On the first page too")),
        el("p", "dd-hint", t("Write {page}, {pages}, {title}, {author}, {date}, {total} for the points, or {name} for a line to write on.")),
      ], ["header", "footer", "first"]), ["header", "footer", "first"]],
      [section("colour", t("Colour"), [
        designRow("theme", t("Colours"), themeList()),
        lookRow("accent", t("Accent"), accents),
        (L.face || "print") === "print" && lookSwitch("print", t("Ink only")),
        settingRow(t("Watermark"), textBox(L.watermark, t("Watermark"), (v) => { L.watermark = v; })),
      ], ["design.theme", "accent", "print", "watermark", "face"]), ["design.theme", "accent", "print", "watermark"]],
      book && section("cover", t("Cover and last page"), [
        opt.cover && settingRow(t("Cover"), picker(t("Cover"), opt.cover.filter((x) => x.uid !== "none"), d.cover === "none" ? "modern" : d.cover, set("cover"))),
        ...choices.details.filter((f) => f.key !== "author").map((f) =>
          settingRow(t(f.label), cover(f.key, (doc.details || {})[f.key], t(f.label), (v) => { doc.details = doc.details || {}; if (v) doc.details[f.key] = v; else delete doc.details[f.key]; },
            ruleName(f.key, choices.front[f.key])))),
      ], []),
    ].filter(Boolean);
    const sections = inner.map((x) => (Array.isArray(x) ? x[0] : x)).filter(Boolean);
    const moreChanged = inner.filter(Array.isArray).reduce((n, x) => n + changedCount(x[1]), 0);
    return [
      top,
      kind === "worksheet" && choices.teaching && parts.some((x) => x.type === "bank") && section("exam", t("Exam variants"), examRows(), []),
      section("more", t("More settings"), [kindRow, opt.lang && designRow("lang", t("Language"), opt.lang), ...sections], [], moreChanged),
    ].filter(Boolean);
  }
  // How many of these look (or "design.") choices differ from the defaults of this kind, theme and style.
  function changedCount(keys) {
    const d = defaultsNow(), L = doc.look || {}, dd = choices.design_defaults || {}, D = doc.design || {};
    return (keys || []).filter((k) => (k.startsWith("design.") ? (k.slice(7) in dd && D[k.slice(7)] !== dd[k.slice(7)]) : (k in d && !same(L[k], d[k])))).length;
  }
  // The Look (István 2026-12-20): the themes as small tiles, each with a sample in its own face, instead of a dropdown.
  function themeTiles(onPick) {
    const box = el("div", "dd-themes"), now = styleOf().replace(/-print$/, "");
    box.setAttribute("role", "radiogroup"); box.setAttribute("aria-label", t("Look"));
    // Your looks (Settings > TeX engine > Looks, 2027-01-02) follow Texign's own: a built-in look with your colours, font and spacing.
    const d = doc.design || {}, mine = (choices.my_looks || []).find((x) => x.uid === d.theme);
    const tile = (uid, name, face, on, pick) => {
      const b = el("button", "dd-theme" + (on ? " is-on" : "") + " is-" + (face || "sans") + " is-" + uid);
      b.type = "button"; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", on ? "true" : "false");
      const sample = el("span", "dd-theme-sample"); sample.append(el("span", "dd-theme-aa", "Aa"), el("span", "dd-theme-bar"));
      b.append(sample, el("span", "dd-theme-name", name));
      b.addEventListener("click", () => { if (!on) pick(); });
      box.append(b);
      return b;
    };
    (choices.themes_look || []).forEach((th) => {
      const st = (choices.styles || []).find((x) => x.uid === th.uid) || {};
      tile(th.uid, th.name, st.face, th.uid === now && !mine, () => {
        if (mine) d.theme = (choices.design_defaults || {}).theme && !(choices.my_looks || []).some((x) => x.uid === choices.design_defaults.theme) ? choices.design_defaults.theme : "texign";
        onPick(th.uid + (styleOf().endsWith("-print") ? "-print" : ""));
      });
    });
    (choices.my_looks || []).forEach((lk) => {
      const st = (choices.styles || []).find((x) => x.uid === lk.style) || {};
      const b = tile(lk.style, lk.name, st.face, !!mine && mine.uid === lk.uid, () => {
        d.theme = lk.uid;
        if (lk.font) doc.look.font = lk.font;
        if (lk.density) doc.look.density = lk.density;
        onPick(lk.style + (styleOf().endsWith("-print") ? "-print" : ""));
      });
      b.classList.add("is-mine");
      b.style.setProperty("--dd-mine", lk.accent);
    });
    return box;
  }
  // A worksheet's points in one row (István 2026-12-20): one each, by question type, or a total to split; the numbers for each
  // type fold under the row, closed until wanted.
  function pointsRows() {
    const rule = doc.look.pts_rule || "manual";
    return [
      lookRow("pts_rule", t("Points")),
      rule === "each" && lookNumber("pts_each", t("Points for each question")),
      rule === "total" && lookNumber("pts_total", t("Total to split")),
      rule === "type" && section("pts_types", t("Points for each type"), PT_TYPES.map(([k, label]) => lookNumber("pt_" + k, t(label))), PT_TYPES.map(([k]) => "pt_" + k)),
    ];
  }

  // ------------------------------------------------------------------ parts dragged on the pages (István 2026-12-12)

  // A part is dragged on the paper as in the parts list: over the top half of a part it goes before it, over the bottom half after
  // it, over the middle of a section into it. Where it cannot go (a fourth level, a cover in a section) the list refuses it.
  const pagesBox = $("[data-dd-pages]");
  const DRAG = "application/x-dd-part";
  function pageZone(target, e) {
    const at = locate(target.dataset.part);
    const r = target.getBoundingClientRect(), y = (e.clientY - r.top) / r.height;
    if (at && at.m.type === "section" && r.height > 60 && e.clientY - r.top > 24 && r.bottom - e.clientY > 24) return "in";
    return y < 0.5 ? "before" : "after";
  }
  function clearPageDrops() { $$(".is-pdrop-before, .is-pdrop-after, .is-pdrop-in", pagesBox).forEach((x) => x.classList.remove("is-pdrop-before", "is-pdrop-after", "is-pdrop-in")); }
  pagesBox.addEventListener("dragstart", (e) => {
    const p = e.target.closest && e.target.closest("[data-part]");
    if (!p || !locate(p.dataset.part)) return;
    e.dataTransfer.setData(DRAG, dragIds(p.dataset.part)); e.dataTransfer.effectAllowed = "move";
    p.classList.add("is-dragging");
  });
  pagesBox.addEventListener("dragend", () => { $$(".is-dragging", pagesBox).forEach((x) => x.classList.remove("is-dragging")); clearPageDrops(); });
  pagesBox.addEventListener("dragover", (e) => {
    if (!e.dataTransfer.types.includes(DRAG)) return;
    const p = e.target.closest && e.target.closest("[data-part]");
    e.preventDefault(); e.dataTransfer.dropEffect = "move";
    clearPageDrops();
    if (p) p.classList.add("is-pdrop-" + pageZone(p, e));
  });
  pagesBox.addEventListener("dragleave", (e) => { if (!pagesBox.contains(e.relatedTarget)) clearPageDrops(); });
  pagesBox.addEventListener("drop", (e) => {
    const id = e.dataTransfer.getData(DRAG);
    if (!id) return;
    e.preventDefault(); clearPageDrops();
    const p = e.target.closest && e.target.closest("[data-part]");
    if (!p) { put(id, doc.modules, doc.modules.length); return; }
    if (id.split(",").includes(p.dataset.part)) return;
    const z = pageZone(p, e), here = locate(p.dataset.part);
    if (!here) return;
    if (z === "in") put(id, here.m.children, here.m.children.length);
    else put(id, here.list, here.i + (z === "after" ? 1 : 0));
  });

  // ------------------------------------------------------------------ export

  // Export and Print show the work as it goes in a corner toast (István 2026-12-20: "a process showing, not in the background", then
  // "why not a toast?"): the step it is on, a bar and the seconds; when it ends, a toast with Open or Download. The page stays usable.
  const FORMATS = { md: t("Markdown"), docx: t("Word (.docx)"), tex: t("LaTeX source (ZIP)") };
  function exportWindow(title, name) {
    const started = Date.now(), secs = () => Math.max(1, Math.round((Date.now() - started) / 1000));
    let label = "", pct = 0;
    const head = title;
    const tst = cd.toast({ title: head, message: " ", icon: "printer", persistent: true, progress: 0 });
    const show = () => tst.set({ title: head, message: label + " · " + t("%(a)s s", { a: secs() }), icon: "printer", progress: pct / 100 });
    const w = {
      get open() { return tst.isAlive(); },
      close: () => tst.dismiss(),
      step(key, text) { label = text; show(); },
      progress(p) { pct = p; show(); },
      tick() { show(); },
      done(text, buttons) {
        tst.dismiss();
        cd.toast({ title: name, message: text + " · " + t("%(a)s s", { a: secs() }), duration: 15000,
          actions: buttons.filter(([, kind]) => kind !== "ghost").map(([l, , act]) => ({ label: l, onAction: act })) });
      },
      failed(text, buttons) {
        tst.dismiss();
        cd.toast({ message: text, variant: "error", duration: 15000,
          actions: buttons.filter(([, kind]) => kind !== "ghost").map(([l, , act]) => ({ label: l, onAction: act })) });
      },
    };
    return w;
  }
  const download = (href, name) => { const a = document.createElement("a"); a.href = href; a.download = name || ""; document.body.append(a); a.click(); a.remove(); };

  document.querySelectorAll("[data-dd-export]").forEach((a) => a.addEventListener("click", async (e) => {
    e.preventDefault();
    const format = a.dataset.ddExport, label = FORMATS[format] || format;
    const w = exportWindow(t("Exporting %(a)s", { a: doc.title + " · " + label }), doc.title + " · " + label);
    w.step("save", t("Save the document")); w.progress(10); w.tick();
    const timer = setInterval(() => w.open && w.tick(), 1000);
    try {
      clearTimeout(saveTimer);
      await save();
      w.step("make", format === "docx" ? t("Make the Word file with pandoc") : format === "md" ? t("Write the Markdown") : t("Gather the LaTeX source and pictures"));
      w.progress(45);
      const r = await fetch(`/documents/doc/export?format=${format}&path=${encodeURIComponent(path)}`);
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.detail || j.error || "HTTP " + r.status); }
      const blob = await r.blob(), got = (r.headers.get("content-disposition") || "").match(/filename\*=UTF-8''([^;]+)/);
      const file = got ? decodeURIComponent(got[1]) : "document." + format, href = URL.createObjectURL(blob);
      clearInterval(timer);
      download(href, file);
      setTimeout(() => URL.revokeObjectURL(href), 120000);
      if (!w.open) return toast(t("Exported %(file)s", { file }));
      w.done(t("Downloaded %(file)s", { file }), [[t("Download again"), "", () => download(href, file)]]);
    } catch (err) {
      clearInterval(timer);
      if (!w.open) return toast(err.message);
      w.failed(err.message, []);
    }
  }));
  // ⋯ > Save as template: this document as it is now, for New (files in α/Templates/Documents)
  document.querySelectorAll("[data-dd-template]").forEach((b) => b.addEventListener("click", async (e) => {
    e.preventDefault();
    try {
      const j = await (await api("/documents/doc/template", { doc })).json();
      choices.templates = j.templates || choices.templates;
      toast(t("Saved as a template: New offers it now."));
    } catch (err) { toast(err.message); }
  }));
  // A build's steps as texign-build tells them (jobs.py keeps the one it is on): the label and how far along it is
  function buildStep(stage, exam) {
    const [sheet, step, n] = exam ? stage.split(":") : [""].concat(stage.split(":"));
    const half = sheet === "answers" ? 50 : 0, scale = exam ? 0.5 : 1;
    const names = { biber: t("Bibliography"), glossary: t("Glossary"), index: t("Index") };
    let label, pct;
    if (step === "pass" && n === "1") { label = t("Lay out the pages"); pct = 30; }
    else if (step === "pass") { label = t("Check page numbers and references (pass %(a)s)", { a: n }); pct = Math.min(88, 55 + 10 * (+n - 2)); }
    else { label = names[step] || step; pct = 45; }
    if (exam) label = (sheet === "answers" ? t("Answers") : t("Exams")) + ": " + label;
    return { key: stage, label, pct: (exam ? 5 : 0) + half + pct * scale };
  }
  async function print(what) {
    if (!root.dataset.ready) { cd.toast({ message: t("TeX Live is not installed on the server, so the document cannot be printed yet."), variant: "error" }); return; }
    clearTimeout(saveTimer);
    if (what !== "answers") what = choices.teaching && walk().some((x) => x.type === "bank") ? "exam" : "";
    const exam = what === "exam";
    const name = doc.title + (what === "answers" ? " · " + t("answer sheet") : exam ? " · " + t("every variant") : "");
    const w = exportWindow(t("Printing %(a)s", { a: name }), name);
    w.step("save", t("Save the document")); w.progress(4); w.tick();
    const timer = setInterval(() => w.open && w.tick(), 1000);
    const stop = () => clearInterval(timer);
    let job;
    try {
      const out = await (await api("/documents/doc/build", { path, doc, what })).json();
      job = out.job; doc.printed = out.printed;
    } catch (e) {
      stop();
      if (!w.open) return toast(e.message);
      return w.failed(e.message, []);
    }
    w.step("queue", t("Send it to the printer")); w.progress(8);
    let seen = "";
    for (let i = 0; i < 1200; i++) {
      await new Promise((r) => setTimeout(r, w.open ? 600 : 1500 + Math.min(i, 60) * 100));
      let j;
      try { j = await (await fetch(`/documents/jobs/${job}`)).json(); } catch (e) { continue; }
      if (j.state === "queued" && j.ahead) w.step("queue", t("Wait for the printer: %(a)s before this one", { a: j.ahead }));
      if (j.stage && j.stage !== seen && j.state === "running") {
        seen = j.stage;
        if (j.stage === "keep") { w.step("keep", exam ? t("Keep the ZIP in Files") : t("Keep the PDF in Files")); w.progress(95); }
        else { const s = buildStep(j.stage, exam); w.step(s.key, s.label); w.progress(s.pct); }
      } else if (j.state === "running" && !seen) { const s = buildStep(exam ? "exams:pass:1" : "pass:1", exam); w.step(s.key, s.label); w.progress(s.pct); seen = s.key; }
      if (j.state === "done") {
        stop();
        const file = `/documents/jobs/${job}/file`, where = j.file || "";
        if (!w.open) {
          cd.toast({ message: t("%(a)s is printed.", { a: name }), duration: 12000,
            actionLabel: exam ? t("Download the ZIP") : t("Open the PDF"), onAction: () => window.open(file, "_blank", "noopener") });
          return;
        }
        w.step("keep", exam ? t("Keep the ZIP in Files") : t("Keep the PDF in Files"));
        const saved = t("Kept in Files: %(file)s", { file: where.split("/").pop() || where });
        return w.done(saved, exam
          ? [[t("Close"), "ghost", w.close], [t("Download the ZIP"), "primary", () => download(file)]]
          : [[t("Close"), "ghost", w.close], [t("Download"), "", () => download(file)], [t("Open the PDF"), "primary", () => window.open(file, "_blank", "noopener")]]);
      }
      if (j.state === "failed") {
        stop();
        const why = j.error || t("see Builds");
        if (!w.open) {
          cd.toast({ message: t("%(a)s could not be printed: %(b)s", { a: name, b: why }), variant: "error", duration: 12000 });
          return;
        }
        return w.failed(t("%(a)s could not be printed: %(b)s", { a: name, b: why }),
          [[t("Try again"), "primary", () => print(what)]]);
      }
    }
    stop();
  }
  document.querySelectorAll("[data-dd-print]").forEach((b) => b.addEventListener("click", () => print(b.dataset.ddPrint)));

  // ------------------------------------------------------------------ start

  function drawAll() {
    [...picked].forEach((x) => { if (!locate(x)) picked.delete(x); });
    if (picked.size === 1) { open = [...picked][0]; picked.clear(); }
    drawModules(); drawPages();
    if (picked.size) showPicked(); else if (open && locate(open)) openPart(open); else showDocument();
  }
  const placeRoot = () => root.style.setProperty("--dd-top", Math.max(0, root.getBoundingClientRect().top + window.scrollY) + "px");
  placeRoot();
  window.addEventListener("resize", placeRoot);
  // On a narrow screen the pages start at the width there is.
  const roomy = $("[data-dd-pages]").clientWidth;
  if (roomy && roomy < 620) zoom = Math.max(0.5, Math.round(((roomy - 32) / 560) * 100) / 100);
  // Both side panels fold with their chevrons; the choice is kept in this browser.
  $$("[data-dd-fold]").forEach((b) => {
    const side = b.dataset.ddFold, key = "dd-fold-" + side, label = b.getAttribute("aria-label");
    const unfold = side === "left" ? t("Show the parts") : t("Show the settings");
    const set = (shut) => {
      root.classList.toggle("is-" + side + "-folded", shut);
      b.setAttribute("aria-expanded", shut ? "false" : "true");
      b.title = shut ? unfold : label; b.setAttribute("aria-label", shut ? unfold : label);
      try { localStorage.setItem(key, shut ? "1" : ""); } catch (e) { /* private mode */ }
    };
    let saved = "";
    try { saved = localStorage.getItem(key) || ""; } catch (e) { /* private mode */ }
    set(saved === "1");
    b.addEventListener("click", () => set(!root.classList.contains("is-" + side + "-folded")));
  });
  (async function start() {
    try { choices = await (await api("/documents/doc/choices")).json(); } catch (e) { toast(e.message); }
    if (pendingQuestion) {
      const holder = walk().find((x) => x.type === "question" && x.item.id === pendingQuestion);
      if (holder) open = holder.id;
    }
    drawAll();
    // A document just made in the New window opens ready to type (István 2026-12-20): its first part to write in is picked.
    const url = new URL(location.href);
    if (url.searchParams.get("new")) {
      url.searchParams.delete("new"); window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      const first = walk().find((x) => ["text", "question", "bigtext", "callout", "quote", "table", "dated"].includes(x.type)) || walk().find((x) => x.type === "title");
      if (first) openPart(first.id, true);
    }
    fetchBank();
    drawUndo();
    if (pendingQuestion) setTimeout(() => { pendingQuestion = ""; }, 400);
    $("[data-dd-saved]").textContent = t("Saved in %(a)s", { a: path.split("/").slice(-1)[0] });
  })();
})();
