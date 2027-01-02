// Tables on a Settings page that filter and sort together (Settings > Tools, István 2027-01-02). The template writes
//   <div data-list-tools="#group-a, #group-b" data-list-sort="used"> <cd-search-field data-list-filter> </div>
// and in each group a table whose column heads are <button data-list-sort-key="label|kind|used">, and whose rows carry data-name
// (what the filter reads) and one data-<key> per sortable column. Typing hides the rows that do not match, in every group at
// once; a column head sorts every group by that column (again: the other way), and the choice is kept on this device.
(function () {
  "use strict";
  const KEY = "cd-settings-list-sort";
  const fold = (s) => (s || "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
  const rowsOf = (group) => [...group.querySelectorAll("tbody > tr[data-name]")];

  function groups(bar) {
    return [...document.querySelectorAll(bar.getAttribute("data-list-tools"))];
  }

  function filter(bar) {
    const field = bar.querySelector("[data-list-filter]");
    const words = fold(field && field.value).split(/\s+/).filter(Boolean);
    groups(bar).forEach((group) => {
      const rows = rowsOf(group);
      let shown = 0;
      rows.forEach((row) => {
        const hit = words.every((w) => fold(row.getAttribute("data-name")).includes(w));
        row.hidden = !hit;
        if (hit) shown += 1;
      });
      const none = group.querySelector("[data-list-none]");
      if (none) none.hidden = !(rows.length && !shown);
      const table = group.querySelector("table");
      if (table) table.hidden = !!(rows.length && !shown);
    });
  }

  // Names go A to Z first, dates newest first; the same head again turns the order round.
  function sort(bar, by, way) {
    bar.setAttribute("data-list-sort", by + ":" + way);
    groups(bar).forEach((group) => {
      const body = group.querySelector("tbody");
      if (!body) return;
      const key = (row) => row.getAttribute("data-" + by) || "";
      const rows = rowsOf(group).sort((a, b) => (way === "asc" ? 1 : -1) * key(a).localeCompare(key(b)) || key(a).localeCompare(key(b)));
      rows.forEach((row) => body.appendChild(row));
      group.querySelectorAll("th").forEach((th) => {
        const head = th.querySelector("[data-list-sort-key]");
        if (head) th.setAttribute("aria-sort", head.getAttribute("data-list-sort-key") === by ? (way === "asc" ? "ascending" : "descending") : "none");
      });
    });
  }

  const first = (by) => (by === "used" || by === "made" ? "desc" : "asc");

  function kept() {
    try { return (localStorage.getItem(KEY + ":" + location.pathname) || "").split(":"); } catch (e) { return []; }
  }

  function setup() {
    document.querySelectorAll("[data-list-tools]").forEach((bar) => {
      if (bar.dataset.listReady) return;
      bar.dataset.listReady = "1";
      const [by, way] = kept();
      const start = by || bar.getAttribute("data-list-sort") || "label";
      sort(bar, start, way === "asc" || way === "desc" ? way : first(start));
      bar.addEventListener("input", () => filter(bar));
      groups(bar).forEach((group) => group.querySelectorAll("[data-list-sort-key]").forEach((head) => head.addEventListener("click", () => {
        const next = head.getAttribute("data-list-sort-key");
        const [now, nowWay] = (bar.getAttribute("data-list-sort") || "").split(":");
        const way = now === next ? (nowWay === "asc" ? "desc" : "asc") : first(next);
        sort(bar, next, way);
        try { localStorage.setItem(KEY + ":" + location.pathname, next + ":" + way); } catch (e) { /* private mode: not kept */ }
      })));
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
  document.addEventListener("cd-page-swapped", setup);
})();
