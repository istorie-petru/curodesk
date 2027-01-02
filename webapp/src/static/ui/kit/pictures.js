// Pictures from Pineart, for any field that takes a picture. The chosen one is fetched, put into the field's own file input and
// sent through `change`, so the crop editor and the form work exactly as for a file from the computer.
//   cd.picture(input, anchor, options)   asks "From this computer" or "From Pineart". options.after: the element to open the
//     pictures under (default: the field itself inside a window; elsewhere they get a window of their own)
//   <cd-picture ratio="1"><cd-upload ...></cd-upload></cd-picture>   an upload with a second tab holding the collection; it shows
//     the pictures that suit the shape of the crop that follows (ratio)
//   <cd-upload pineart>                  a press on the box asks where the picture comes from
// Pictures marked sensitive never show here.
(function () {
  "use strict";
  const { h, icon, tr } = cd;
  const STEP = 60;
  const fold = (text) => String(text || "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
  const failed = (text) => cd.toast(text, { variant: "error" });

  // Hands a downloaded picture to a file input as if it had been picked from the disk.
  async function take(input, url, title) {
    const resp = await fetch(url, { credentials: "same-origin" });
    if (!resp.ok) throw new Error(resp.status);
    const blob = await resp.blob(), type = blob.type || "image/jpeg";
    const name = (title || "picture").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "picture";
    const data = new DataTransfer();
    data.items.add(new File([blob], name + "." + (type.split("/")[1] || "jpg").replace("jpeg", "jpg"), { type }));
    input.files = data.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // The collection, read once a page, newest first.
  let pictures = null;
  function collection() {
    if (!pictures) {
      // The web apps (Music, Library...) read it through their API client; the hub's pages have none and ask /pineart/pictures, behind
      // the normal sign-in, which leaves the sensitive pictures out itself.
      const read = window.CurodavApi ? window.CurodavApi.open("pineart").artCollection()
        : fetch("/pineart/pictures", { credentials: "same-origin" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      pictures = read.then((raw) => {
        const sensitive = new Set((raw.keywords || []).filter((k) => k.sensitive).map((k) => k.name.toLowerCase()));
        return (raw.items || []).filter((i) => !(i.tags || []).some((tag) => sensitive.has(tag.toLowerCase())))
          .sort((a, b) => String(b.added_at || "").localeCompare(String(a.added_at || "")));
      });
      pictures.catch(() => { pictures = null; });
    }
    return pictures;
  }
  // One picture of the list: a plain scrolling grid in columns, each picture whole in its own shape (between 0.7 and 1.4),
  // one click or tap picks it (István 2026-12-22, "the deck doesn't work nice with mobile. Just make it scroll").
  function card(item, cls, src, pick, attrs) {
    const ratio = item.width && item.height ? Math.min(1.4, Math.max(0.7, item.width / item.height)) : 1;
    const b = h("button", { type: "button", class: cls + " pic-card", title: item.title || "", "aria-label": item.title || tr("Picture"), ...attrs,
      onclick: (e) => pick(e.currentTarget) }, h("img", { alt: "", loading: "lazy", decoding: "async", src }));
    b.style.setProperty("--ar", ratio.toFixed(3)); // through the style object: the page's rules allow no style attribute
    if (item.color) b.style.setProperty("--c", item.color);
    return b;
  }
  // The columns: the grid has 4px rows and each picture spans as many as its height needs, so the columns fill without holes.
  const ROW = 4, GAP = 10;
  function lay(grid) {
    const col = parseFloat(getComputedStyle(grid).gridTemplateColumns) || 0;
    if (!col) return;
    grid.querySelectorAll(".pic-card").forEach((b) => { b.style.gridRowEnd = "span " + Math.ceil((col / parseFloat(b.style.getPropertyValue("--ar") || 1) + GAP) / ROW); });
  }
  function columns(grid) {
    new ResizeObserver(() => lay(grid)).observe(grid);
    new MutationObserver(() => lay(grid)).observe(grid, { childList: true });
  }
  const imageUrl = (i, size) => "/pineart/image/" + encodeURIComponent(i.uid) + "?size=" + size + "&v=" + encodeURIComponent(i.version || "");

  // A search field and a grid that fills in as it scrolls; done() runs once a picture is in the input.
  function browser(input, done) {
    const search = cd("search-field", { label: tr("Search Art") }).make();
    const grid = h("div", { class: "pa-pick-grid pic-deck", role: "list" });
    const note = h("p", { class: "pa-pick-note" }, tr("Loading…"));
    const end = h("div", { class: "pa-pick-end" });
    columns(grid);
    let all = [], shown = [], drawn = 0, watch = null;
    const chosen = async (item, button) => {
      button.disabled = true;
      try { await take(input, imageUrl(item, 1600), item.title); done(); } catch (e) { failed(tr("The picture could not be read")); } finally { button.disabled = false; }
    };
    const more = () => {
      shown.slice(drawn, drawn + STEP).forEach((i) => end.before(card(i, "pa-pick-item", imageUrl(i, 480), (b) => chosen(i, b), { role: "listitem" })));
      drawn += STEP;
      if (drawn >= shown.length && watch) watch.disconnect();
    };
    const draw = () => {
      const words = fold(search.value).split(/\s+/).filter(Boolean);
      shown = words.length ? all.filter((i) => { const text = fold([i.title, ...(i.tags || [])].join(" ")); return words.every((w) => text.includes(w)); }) : all;
      grid.replaceChildren(end);
      drawn = 0;
      note.hidden = !!shown.length;
      note.textContent = all.length ? tr("No pictures fit this search") : tr("No pictures in Art yet");
      if (watch) watch.disconnect();
      watch = new IntersectionObserver((entries) => { if (entries[0].isIntersecting) more(); }, { root: grid, rootMargin: "300px" });
      more();
      if (drawn < shown.length) watch.observe(end);
    };
    search.addEventListener("input", draw);
    search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
    collection().then((list) => { all = list; draw(); }).catch(() => { note.textContent = tr("Art could not be opened"); });
    requestAnimationFrame(() => { const box = search.querySelector("input"); if (box) box.focus(); });
    return h("div", { class: "pa-pick" }, search, note, grid);
  }

  let direct = null; // the input whose next click comes from "From this computer"
  cd.picture = function picture(input, anchor, options) {
    const o = options || {};
    const after = o.after || (anchor.closest(".modal-body") && (anchor.closest(".field") || anchor));
    cd.menu(anchor, [
      { label: tr("From this computer"), icon: "upload", onSelect: () => { direct = input; input.click(); direct = null; } },
      { label: tr("From Art"), icon: "image", onSelect: () => {
        if (!after) { const w = cd.window({ title: tr("From Art"), kind: "find", size: "large", cancel: tr("Cancel"), body: [browser(input, () => w.close(true))] }); return; }
        const shown = after.nextElementSibling;
        if (shown && shown.classList.contains("pa-pick-inline")) { shown.remove(); return; }
        const wrap = h("div", { class: "pa-pick-inline" });
        wrap.append(browser(input, () => wrap.remove()));
        after.after(wrap);
      } },
    ], { label: tr("Picture"), align: "left" });
  };
  // The same choices as rows of a ⋯ menu (István 2026-12-29: a picture or a cover is changed from the menu, never by a button in
  // the window): Upload, From Pineart, and Remove when `remove` is given. `what` is "cover" or "picture", for the words.
  //   menu: [...entries, null, ...cd.pictureEntries(input, { what: "cover", remove: has ? () => drop() : null })]
  cd.pictureEntries = function pictureEntries(input, options) {
    const o = options || {}, cover = o.what === "cover";
    return [
      { label: cover ? tr("Upload a cover…") : tr("Upload a picture…"), icon: "upload", onSelect: () => { direct = input; input.click(); direct = null; } },
      { label: tr("Choose from Art…"), icon: "image", onSelect: () => {
        const w = cd.window({ title: tr("From Art"), kind: "find", size: "large", cancel: tr("Cancel"), body: [browser(input, () => w.close(true))] });
      } },
      o.remove ? { label: cover ? tr("Remove the cover") : tr("Remove the picture"), icon: "x", onSelect: o.remove } : null,
    ].filter(Boolean);
  };
  document.addEventListener("click", (e) => {
    const zone = e.target.closest && e.target.closest("cd-upload[pineart] [data-upload-zone]");
    const input = zone && zone.querySelector('input[type="file"]');
    if (!input || direct === input) return;
    e.preventDefault();
    cd.picture(input, zone);
  }, true);

  cd.define("picture", class extends cd.Element {
    build() {
      const upload = h("div", { "data-picker-upload": "" }, [...this.childNodes]);
      const tab = (name, glyph, label, on) => h("button", { type: "button", class: "btn ghost btn-sm", role: "tab", "aria-selected": String(on), "data-picker-tab": name }, icon(glyph), " ", label);
      this.replaceChildren(
        h("div", { class: "picker-tabs", role: "tablist", "aria-label": tr("Where the picture comes from") }, tab("upload", "upload", tr("Upload"), true), tab("pineart", "image", tr("Art"), false)),
        upload,
        h("div", { class: "picker", "data-picker": "", hidden: true },
          h("div", { class: "picker-bar" }, cd("search-field", { label: tr("Search Art") }),
            h("button", { type: "button", class: "btn ghost btn-sm", "aria-pressed": "true", "data-picker-fit": "", title: tr("Only pictures that suit this shape") }, icon("crop"), " ", tr("Fits this shape"))),
          h("div", { class: "picker-grid pic-deck", role: "listbox", "aria-label": tr("Pictures in Art") }),
          h("div", { class: "picker-empty", hidden: true }, tr("No pictures here. Try another word, or turn off the shape filter.")),
          h("button", { type: "button", class: "btn ghost", "data-picker-more": "", hidden: true }, tr("Show more"))));
    }
    wire() {
      const at = (s) => this.querySelector(s);
      const upload = at("[data-picker-upload]"), box = at("[data-picker]"), grid = at(".picker-grid"), empty = at(".picker-empty"), moreBtn = at("[data-picker-more]"), fit = at("[data-picker-fit]"), search = at("cd-search-field");
      const ratio = parseFloat(this.getAttribute("ratio")) || 0;
      columns(grid);
      // The pictures come from the collection read once a page (as for the ⋯ menu's "Choose from Art…"), searched and filtered by
      // shape here: the old /picker/list route did not come over from Curodav, so every press of the Art tab failed.
      let all = null, shown = [], drawn = 0, timer = 0;
      const show = (name) => {
        this.querySelectorAll("[data-picker-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.pickerTab === name)));
        upload.hidden = name !== "upload";
        box.hidden = name === "upload";
        if (name === "pineart") { load(); search.querySelector("input").focus(); }
      };
      const pick = async (p, button) => {
        button.disabled = true;
        try { await take(upload.querySelector('input[type="file"]'), imageUrl(p, 1600), p.title); show("upload"); } catch (e) { failed(tr("That picture could not be loaded")); } finally { button.disabled = false; }
      };
      // A picture suits the shape when it crops to it without losing most of it: within half as much again either way, and for a very
      // wide shape (a banner) any picture clearly wider than tall (old Curodav's art_images.fitting).
      const suits = (p) => {
        if (!p.width || !p.height) return true;
        const r = p.width / p.height;
        return ratio >= 2 ? r >= 1.3 : r >= ratio / 1.5 && r <= ratio * 1.5;
      };
      const more = () => {
        shown.slice(drawn, drawn + STEP).forEach((p) => moreBtn.before(card(p, "picker-tile", imageUrl(p, 480), (b) => pick(p, b), { role: "option" })));
        drawn += STEP;
        moreBtn.hidden = drawn >= shown.length;
      };
      const draw = () => {
        const words = fold(search.value).split(/\s+/).filter(Boolean);
        const shape = ratio && fit.getAttribute("aria-pressed") === "true";
        shown = (all || []).filter((p) => (!shape || suits(p)) && (!words.length || words.every((w) => fold([p.title, ...(p.tags || [])].join(" ")).includes(w))));
        grid.replaceChildren(moreBtn);
        drawn = 0;
        empty.hidden = shown.length > 0;
        more();
      };
      const load = async () => {
        if (all) { draw(); return; }
        try { all = await collection(); draw(); } catch (e) { failed(tr("Your pictures could not be loaded")); }
      };
      this.querySelectorAll("[data-picker-tab]").forEach((b) => b.addEventListener("click", () => show(b.dataset.pickerTab)));
      fit.addEventListener("click", () => { fit.setAttribute("aria-pressed", String(fit.getAttribute("aria-pressed") !== "true")); draw(); });
      moreBtn.addEventListener("click", more);
      new IntersectionObserver((seen) => { if (seen[0].isIntersecting && !moreBtn.hidden) more(); }, { root: grid, rootMargin: "200px" }).observe(moreBtn); // more come as the list scrolls
      search.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(draw, 150); });
      search.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
    }
  });
})();
