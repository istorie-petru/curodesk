// The Upload window: files are listed first, any of them can be taken off the list, and nothing is sent before Upload is pressed.
//
//   <cd-uploads label formats accept multiple folders max field done-url>   inside the form of a modal(kind="upload") window
//       crop ratio current    one picture: a picked one opens the crop editor (cd.crop's kinds) and the cropped one is listed;
//                             `ratio` adds the Pineart tab, `current` shows the picture there is now, with Edit
//       folder-button         a button that asks for a whole folder, beside dropping one
//       done-word             what a file that arrived says ("Imported")
//       once back-url         the window closes by itself when all arrived, or goes back to the window at back-url
//       follow                the answer's redirect is the next window (a preview of what an import holds)
//   Every listed file sends the event cd-file with { file, say(text), refuse(why) }, for a page that can look inside it.
//   cd.window.upload({ title, label, formats, accept, multiple, folders, max, note, fields, word, files, wanted, send, onDone })
//       the same window from a script. send(file, { signal, onprogress }) does the sending and may answer a note for its row; onDone(files that arrived) runs on close.
//   cd.send(url, formData, { method, headers, signal, onprogress })   a fetch that says how much has gone; onprogress(0 to 1)
//   cd.chooseFiles({ accept, folder })   the device's file chooser; cd.sendAll({ files, title, together, send, finish, noRetry })   files
//       sent in the background with one progress row (no window), Stop while they go; the ones that failed stay in a row with Retry
//   cd.window.choose({ title, label, formats, accept, folders, kinds, swapped, onFiles })   the Upload tab of a + window (UP-1): a drop
//       zone (and Choose a folder, with `folders`); choosing closes the window and onFiles(files, skipped) sends them with cd.sendAll
//
// Every file is one request to the form's address, with the form's other fields beside it, so what arrived stays. Cancel stops
// the sending: the files that arrived are ticked, the others stay on the list. A refused file says why and can be tried again.
(function () {
  "use strict";
  const { h, icon, tr } = cd;
  const PART = 32 * 1024 * 1024; // a bigger body goes in parts (static/uploads.js)

  cd.send = async (url, form, { method = "POST", headers = { "X-Requested-With": "fetch" }, signal, onprogress } = {}) => {
    const size = form instanceof FormData ? [...form.values()].reduce((sum, v) => sum + (v instanceof Blob ? v.size : 0), 0) : 0;
    if (size > PART && window.fetch.inParts) return fetch(url, { method, headers, body: form, signal, onprogress });
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const stopped = () => reject(new DOMException("Stopped", "AbortError"));
      if (signal && signal.aborted) { stopped(); return; }
      xhr.open(method, url);
      Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => { if (onprogress && e.lengthComputable && e.total) onprogress(e.loaded / e.total); };
      xhr.onload = () => {
        const answer = new Response(xhr.status === 204 ? null : xhr.responseText, { status: xhr.status, headers: { "Content-Type": xhr.getResponseHeader("Content-Type") || "text/plain" } });
        resolve(Object.defineProperty(answer, "url", { value: xhr.responseURL })); // where a redirect led
      };
      xhr.onerror = () => reject(new TypeError(tr("The server could not be reached")));
      xhr.onabort = stopped;
      if (signal) signal.addEventListener("abort", () => xhr.abort(), { once: true });
      xhr.send(form);
    });
  };

  // The same for a call of the API's client: api.mediaIncoming(params, { file }, cd.send.by({ signal, onprogress })).
  cd.send.by = ({ signal, onprogress } = {}) => ({ signal, fetch: (url, o) => cd.send(url, o.body, { method: o.method, headers: Object.fromEntries(o.headers), signal, onprogress }) });

  const UNITS = ["B", "KB", "MB", "GB"];
  function sizeText(bytes) {
    let n = bytes, unit = 0;
    while (n >= 1000 && unit < UNITS.length - 1) { n /= 1024; unit += 1; }
    return (unit && n < 10 ? Math.round(n * 10) / 10 : Math.round(n)) + " " + UNITS[unit];
  }
  const KINDS = [[/^image\//, "image"], [/^video\//, "film"], [/^audio\//, "music"], [/^text\/|pdf|epub|document/, "file-text"]];
  const iconOf = (file) => (KINDS.find(([type]) => type.test(file.type)) || [null, "file"])[1];
  // Why the server refused: {error}, {detail} or {detail: [{msg}]}.
  async function reason(response) {
    const got = await response.json().catch(() => null);
    const detail = got && (got.error || got.detail);
    if (Array.isArray(detail)) return detail.map((d) => d.msg).join("; ");
    return typeof detail === "string" && detail ? detail : tr("The upload did not work");
  }

  // A small picture of an image file. Drawn on a canvas, since the pages allow no blob: addresses; one at a time, for the memory.
  let drawing = Promise.resolve();
  function thumb(file, side) {
    const canvas = h("canvas", { class: "upload-row-thumb", width: side, height: side, "aria-hidden": "true" });
    drawing = drawing.then(async () => {
      if (!canvas.isConnected) return;
      const picture = await createImageBitmap(file);
      const k = Math.min(side / picture.width, side / picture.height);
      canvas.width = Math.max(1, Math.round(picture.width * k));
      canvas.height = Math.max(1, Math.round(picture.height * k));
      canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
      picture.close();
    }).catch(() => canvas.replaceWith(icon("image")));
    return canvas;
  }
  const THUMBS = 60, THUMB_MOST = 40 * 1024 * 1024;

  cd.define("uploads", class extends cd.Element {
    items = [];
    sending = false;
    send = null;
    wanted = null;
    onFinish = null;
    onStart = null; // runs with every listed file before a round of sending
    onGone = null;
    adding = null; // set by the Add window (add.js): whether files that arrived still wait for their page
    build() {
      const pass = Object.fromEntries(["label", "formats", "accept", "multiple", "folders"].filter((k) => this.hasAttribute(k)).map((k) => [k, this.getAttribute(k) || true]));
      const box = cd("upload", { ...pass, large: true, "data-listed": true }), current = this.getAttribute("current");
      if (current) this.append(this.now = h("div", { class: "upload-preview" }, h("img", { src: current, alt: tr("The picture there is now"), class: "upload-preview-img" }),
        h("button", { type: "button", class: "btn ghost", onclick: () => this.editCurrent(current) }, icon("edit"), " ", tr("Edit"))));
      this.append(this.hasAttribute("ratio") ? cd("picture", { ratio: this.getAttribute("ratio") }, box) : box);
      if (this.hasAttribute("folder-button")) {
        const input = h("input", { type: "file", multiple: true, webkitdirectory: true, hidden: true, "aria-label": tr("Choose a folder"), onchange: () => {
          const all = [...input.files], files = all.filter(this.box.wanted);
          input.value = "";
          this.add(files, all.length - files.length);
        } });
        this.append(this.folder = h("button", { type: "button", class: "btn ghost upload-folder", onclick: () => input.click() }, icon("folder"), " ", tr("Choose a folder"), input));
      }
    }
    wire() {
      this.box = this.querySelector("cd-upload").make();
      this.zone = this.querySelector("cd-picture") || this.box;
      this.box.wanted = (f) => (this.wanted ? this.wanted(f) : !this.hasAttribute("crop") || !f.type || f.type.startsWith("image/"));
      this.box.onFiles = (files, skipped) => (this.hasAttribute("crop") && files.length ? this.cropped(files[0]) : this.add(files, skipped));
      this.heading = h("div", { class: "settings-window-title", role: "status" });
      this.rows = h("div", { class: "vi-rows" });
      this.list = h("div", { class: "vi-group", hidden: true }, this.heading, this.rows);
      this.append(this.list);
      setTimeout(() => this.join()); // the window's footer is there once the window is drawn
    }
    join() {
      const frame = this.closest(".modal, cd-window"), form = this.closest("form");
      if (!frame || !form || this.go) return;
      this.go = frame.querySelector(".modal-footer .btn.primary");
      this.leave = frame.querySelector(".modal-footer .btn.ghost");
      this.word = [...this.go.childNodes].map((n) => n.cloneNode(true));
      form.addEventListener("submit", (e) => { e.preventDefault(); if (this.left().length) this.start(); else if (this.items.length) this.finish(); });
      this.leave.addEventListener("click", (e) => { if (!this.sending) return; e.preventDefault(); e.stopPropagation(); this.stop(); });
      this.paint();
    }
    // The window is gone (closed, or another one took its place).
    disconnectedCallback() { queueMicrotask(() => { if (!this.isConnected && this.onGone) { const gone = this.onGone; this.onGone = null; gone(); } }); }
    left() { return this.items.filter((x) => x.state !== "done" && !x.tooBig); }
    async cropped(source) {
      const file = await cd.crop(source, this.getAttribute("crop"));
      if (!file || !this.isConnected) return;
      this.add([file]);
      const item = this.items[0];
      item.title = source.name;
      item.name.textContent = item.name.title = source.name;
      item.off.before(item.again = h("button", { type: "button", class: "icon-btn", title: tr("Edit"), "aria-label": tr("Edit"), onclick: () => this.cropped(source) }, icon("crop")));
    }
    async editCurrent(url) {
      const got = await fetch(url).catch(() => null);
      if (!got || !got.ok) { cd.toast(tr("The picture could not be read"), { variant: "error" }); return; }
      const blob = await got.blob();
      this.cropped(new File([blob], tr("Current picture"), { type: blob.type }));
    }
    get arrived() { return this.items.filter((x) => x.state === "done").map((x) => x.file); }

    add(files, skipped) {
      if (this.sending) return;
      const max = Number(this.getAttribute("max")) || Infinity;
      const known = new Set(this.items.map((x) => x.key));
      if (!this.hasAttribute("multiple") && files.length) { this.items.forEach((x) => x.el.remove()); this.items = []; known.clear(); files = files.slice(0, 1); }
      for (const file of files) {
        const key = [file.ccPath || file.webkitRelativePath || file.name, file.size, file.lastModified].join("|");
        if (known.has(key)) continue; // chosen twice
        known.add(key);
        const item = { file, key, state: "waiting", tooBig: file.size > max, why: file.size > max ? tr("Too large (at most %(size)s)", { size: sizeText(max) }) : "" };
        this.items.push(item);
        this.rows.append(this.row(item));
        this.dispatchEvent(new CustomEvent("cd-file", { bubbles: true, detail: { file,
          say: (text) => { item.about = text; this.paint(); },
          refuse: (why) => { item.tooBig = true; item.why = why; this.paint(); } } }));
      }
      if (skipped) cd.toast(tr("%(n)s files of another kind were left out", { n: skipped }));
      this.paint();
      if (this.go && !this.go.disabled) this.go.focus({ preventScroll: true });
    }
    row(item) {
      const { name, type, size } = item.file, big = this.hasAttribute("crop"), label = tr("Take %(name)s off the list", { name });
      item.mark = h("span", { class: "upload-row-icon" });
      item.name = h("span", { class: "upload-row-name", title: name }, name);
      if (/^image\/(jpeg|png|gif|webp|avif|bmp)$/.test(type) && size < THUMB_MOST && this.items.length <= THUMBS) item.thumb = thumb(item.file, big ? 192 : 64);
      item.note = h("span", { class: "upload-row-note" });
      item.reason = h("span", { class: "upload-row-why", hidden: true });
      item.fill = h("span");
      item.bar = h("span", { class: "upload-row-bar", role: "progressbar", "aria-label": name, "aria-valuemin": "0", "aria-valuemax": "100", hidden: true }, item.fill);
      item.off = h("button", { type: "button", class: "icon-btn", title: tr("Remove"), "aria-label": label, onclick: () => this.remove(item) }, icon("x"));
      item.el = h("div", { class: "vi-row upload-row" + (big ? " is-big" : "") }, item.mark, item.name, item.note, item.off, item.reason, item.bar);
      return item.el;
    }
    remove(item) {
      if (this.sending) return;
      const next = item.el.nextElementSibling || item.el.previousElementSibling;
      this.items = this.items.filter((x) => x !== item);
      item.el.remove();
      this.paint();
      const to = (next && next.querySelector("button:not([hidden])")) || this.box.input;
      to.focus({ preventScroll: true });
    }
    paintRow(item) {
      const { state } = item, failed = state === "failed" || item.tooBig;
      item.mark.replaceChildren(state === "done" ? icon("check") : failed ? icon("alert-circle") : item.thumb || icon(iconOf(item.file)));
      item.el.classList.toggle("is-done", state === "done");
      item.el.classList.toggle("is-failed", failed);
      const done = item.part || 0;
      item.note.textContent = state === "done" ? (this.send && item.said) || this.getAttribute("done-word") || tr("Uploaded") : state === "sending" ? (item.part == null ? tr("Uploading") : done >= 1 ? tr("Saving…") : Math.round(done * 100) + "%") : this.sending && !failed ? tr("Waiting") : sizeText(item.file.size);
      item.off.hidden = this.sending || state === "done";
      if (item.again) item.again.hidden = item.off.hidden;
      const text = failed ? item.why : state === "done" ? !this.send && item.said : item.about;
      item.reason.hidden = !text;
      item.reason.textContent = text || "";
      item.bar.hidden = state !== "sending" || item.part == null;
      item.bar.setAttribute("aria-valuenow", String(Math.round(done * 100)));
      item.fill.style.setProperty("width", done * 100 + "%");
    }
    paint() {
      const all = this.items, left = this.left(), done = all.length - all.filter((x) => x.state !== "done").length;
      all.forEach((x) => this.paintRow(x));
      this.list.hidden = !all.length;
      this.classList.toggle("has-files", all.length > 0);
      const count = { n: done + (this.sending ? 1 : 0), total: all.filter((x) => !x.tooBig).length };
      const total = sizeText(all.reduce((sum, x) => sum + x.file.size, 0));
      const one = !this.hasAttribute("multiple");
      this.heading.textContent = this.sending ? one ? tr("Uploading") : tr("Uploading %(n)s of %(total)s", count) : done ? one ? this.getAttribute("done-word") || tr("Uploaded") : tr("%(n)s of %(total)s uploaded", count)
        : all.length === 1 ? tr("1 file") + " · " + total : tr("%(n)s files", { n: all.length }) + " · " + total;
      if (this.now) this.now.hidden = all.length > 0;
      if (!this.go) return;
      const over = !this.sending && done > 0 && !left.length;
      this.classList.toggle("is-over", over);
      this.zone.hidden = this.sending || over;
      if (this.folder) this.folder.hidden = this.zone.hidden;
      this.go.disabled = this.sending || (!left.length && !over);
      this.go.classList.toggle("is-loading", this.sending);
      this.go.replaceChildren(...(over ? [this.adding ? tr("Next") : tr("Done")] : !this.sending && left.some((x) => x.state === "failed") && left.every((x) => x.state === "failed") ? [icon("rotate-ccw"), " ", tr("Try again")] : this.word.map((n) => n.cloneNode(true))));
      this.leave.hidden = over;
    }

    async start() {
      if (this.sending) return;
      const queue = this.left();
      this.sending = true;
      this.stopping = new AbortController();
      this.halted = false;
      const { signal } = this.stopping;
      if (this.onStart) this.onStart(this.items.map((x) => x.file));
      queue.forEach((x) => { x.state = "waiting"; x.why = ""; x.part = this.send ? null : 0; });
      this.paint();
      const warn = (e) => e.preventDefault(); // leaving the page would lose what is under way
      window.addEventListener("beforeunload", warn);
      this.leave.focus({ preventScroll: true });
      for (const item of queue) {
        if (this.halted) break;
        item.state = "sending";
        this.paint();
        item.el.scrollIntoView({ block: "nearest" });
        const onprogress = (part) => { item.part = Math.min(1, part); this.paintRow(item); };
        try {
          if (this.send) item.said = await this.send(item.file, { signal, onprogress }) || "";
          else item.said = await this.post(item.file, { signal, onprogress });
          item.state = "done";
          this.changed();
        } catch (err) {
          item.state = signal.aborted ? "waiting" : "failed";
          item.why = signal.aborted ? "" : (err && err.message) || tr("The upload did not work");
        }
      }
      window.removeEventListener("beforeunload", warn);
      this.sending = false;
      this.paint();
      if (!this.isConnected) return;
      if (this.next) { if (this.closest("#modal-overlay")) cd.window.open(this.next); else window.location.href = this.next; return; }
      if (this.hasAttribute("once") && this.items.every((x) => x.state === "done")) { this.finish(); return; }
      if (!this.go.disabled) this.go.focus({ preventScroll: true });
    }
    async post(file, options) {
      const form = this.closest("form"), data = new FormData(form);
      data.append(this.getAttribute("field") || "files", file, file.name);
      const response = await cd.send(form.action, data, options);
      if (!response.ok) throw new Error(await reason(response));
      // A page that answers with a redirect speaks through ?note= or ?error= there.
      const to = new URL(response.url || form.action, window.location.href), refused = to.searchParams.get("error");
      if (refused) throw new Error(refused);
      if (this.hasAttribute("follow") && to.pathname !== new URL(form.action).pathname) this.next = to.pathname + to.search;
      return to.searchParams.get("note") || "";
    }
    changed() {
      if (!this.closest("#modal-overlay")) return;
      const { ccChange: type, ccAction } = this.closest("form").dataset;
      if (type) cd.window.markChangedWith({ type, action: ccAction || "edit" }); else cd.window.markChanged();
    }
    // A file that is all sent and only being saved is let through: the server has it, so it must not look unsent.
    stop() {
      this.halted = true;
      const now = this.items.find((x) => x.state === "sending");
      if (this.stopping && !(now && now.part >= 1)) this.stopping.abort();
    }
    finish() {
      const back = this.getAttribute("back-url");
      if (this.onFinish) this.onFinish();
      else if (back && this.closest("#modal-overlay")) cd.window.open(back);
      else if (this.closest("#modal-overlay")) cd.window.close();
      else window.location.href = back || this.getAttribute("done-url") || "/";
    }
  });

  // Files picked from the device: the system's chooser, files or a whole folder (an empty list when it is closed).
  cd.chooseFiles = ({ accept = "", folder = false } = {}) => new Promise((resolve) => {
    const input = h("input", { type: "file", multiple: true, accept, hidden: true });
    if (folder) input.webkitdirectory = true;
    input.addEventListener("change", () => { resolve([...input.files]); input.remove(); });
    input.addEventListener("cancel", () => { resolve([]); input.remove(); });
    document.body.append(input);
    input.click();
  });

  // Sending in the background (István, 2026-12-29: no window, only a toast with a bar): `together` files at once, one corner
  // toast with the whole round's progress and Stop. send(file, { signal, onprogress }) answers what the file became;
  // finish(arrived [{file, value}], failed [{file, why}], stopped) runs while the toast says the files are being put away.
  cd.sendAll = async ({ files, title, together = 2, send, finish, word, noRetry = false }) => {
    const total = files.reduce((n, f) => n + (f.size || 1), 0), sent = new Map(), arrived = [], failed = [];
    const stopping = new AbortController();
    const count = () => tr("%(n)s of %(total)s", { n: arrived.length + failed.length, total: files.length });
    const bar = () => [...sent.values()].reduce((a, b) => a + b, 0) / total;
    const toast = cd.toast({ title, message: count(), icon: "upload", progress: 0, persistent: true, actions: [{ label: tr("Stop"), onAction: () => stopping.abort() }] });
    const paint = () => toast.set({ title, message: count(), icon: "upload", progress: Math.min(1, bar()) });
    const warn = (e) => e.preventDefault(); // leaving the page would stop what is under way
    window.addEventListener("beforeunload", warn);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(together, files.length) }, async () => {
      while (next < files.length && !stopping.signal.aborted) {
        const file = files[next++], size = file.size || 1;
        try {
          const value = await send(file, { signal: stopping.signal, onprogress: (part) => { sent.set(file, size * Math.min(1, part)); paint(); } });
          arrived.push({ file, value });
        } catch (err) {
          if (!stopping.signal.aborted) failed.push({ file, why: (err && err.message) || tr("The upload did not work") });
        }
        sent.set(file, size);
        paint();
      }
    }));
    window.removeEventListener("beforeunload", warn);
    toast.set({ title, message: word || tr("Saving…"), icon: "upload", progress: null });
    // Files that failed stay in a row of their own with Retry (UP-2), not in a toast that goes away; finish() then hears only of
    // what arrived, so a page does not say the failure a second time.
    const kept = failed.length && !stopping.signal.aborted && !noRetry;
    try {
      await finish(arrived, kept ? [] : failed, stopping.signal.aborted);
    } finally {
      toast.dismiss();
    }
    if (kept) {
      const why = failed.length === 1 ? failed[0].file.name + ": " + failed[0].why : failed[0].why;
      cd.toast({ title: failed.length === 1 ? tr("1 file could not be added") : tr("%(n)s files could not be added", { n: failed.length }),
        message: why, icon: "upload", variant: "error", persistent: true,
        actions: [{ label: tr("Retry"), onAction: () => cd.sendAll({ files: failed.map((f) => f.file), title, together, send, finish, word }) }] }); // its × closes it
    }
  };

  cd.window.choose = (o) => {
    const box = cd("upload", { label: o.label, formats: o.formats, accept: o.accept, multiple: true, folders: o.folders, large: true }).make();
    let w = null;
    const take = (files, skipped) => { if (!files.length && !skipped) return; w.close(true); o.onFiles(files, skipped || 0); };
    box.onFiles = (files, skipped) => take(box.input.ccFiles || files, skipped); // a dropped folder keeps where each file sat
    // No buttons in the body (István 2027-01-02): the drop zone is the body, choosing a whole folder sits in the footer.
    const folder = o.folders ? h("button", { type: "button", class: "btn upload-folder", onclick: async () => {
      const all = await cd.chooseFiles({ accept: o.accept, folder: true });
      if (all.length) take(all, 0);
    } }, icon("folder"), " ", tr("Choose a folder")) : null;
    w = cd.window({ title: o.title, kind: "upload", kinds: o.kinds, swapped: o.swapped, body: [box],
      footer: [h("button", { type: "button", class: "btn ghost", onclick: () => w.close() }, tr("Cancel")), h("span", { class: "spacer" }), folder] });
    requestAnimationFrame(() => box.input.focus({ preventScroll: true }));
    return w;
  };

  cd.window.upload = (o) => {
    const id = cd.id("upload-form");
    const picker = cd("uploads", { label: o.label, formats: o.formats, accept: o.accept, multiple: o.multiple !== false, folders: o.folders, max: o.max, "done-word": o.doneWord, "folder-button": o.folderButton, once: o.once }).make();
    Object.assign(picker, { send: o.send, wanted: o.wanted || null });
    const w = cd.window({ title: o.title, kind: "upload", className: o.className, kinds: o.kinds, swapped: o.swapped, body: h("form", { id }, o.note ? h("p", { class: "text-muted" }, o.note) : null, picker, o.fields),
      canClose: () => cd.window.stopUpload(w.dialog),
      onClose: () => { if (o.onDone) o.onDone(picker.arrived); },
      footer: [h("button", { type: "button", class: "btn ghost", onclick: () => w.close() }, tr("Cancel")), h("span", { class: "spacer" }),
        h("button", { type: "submit", form: id, class: "btn primary", disabled: true }, icon(o.icon || "upload"), " ", o.word || tr("Upload"))] });
    picker.box.input.focus({ preventScroll: true }); // on the box, not on a field under the list
    picker.onFinish = () => w.close(true);
    if (o.files && o.files.length) picker.add([...o.files], o.skipped);
    return { ...w, picker };
  };
})();
