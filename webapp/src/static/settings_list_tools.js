// A list on a Settings page that filters and sorts (Settings > Tools, István 2027-01-02). The template writes
//   <div data-list-tools="#group-a, #group-b"> <cd-search-field data-list-filter> <button data-list-sort="used"> </div>
// and gives each row data-name (what the filter reads), data-label, data-used and data-made. Typing hides the rows that do not
// match, in every group at once; the sort button offers Name, Last used and Newest, and the choice is kept on this device.
(function () {
  "use strict";
  const KEY = "cd-settings-list-sort";
  const t = (s) => (window.cd && cd.tr ? cd.tr(s) : s);
  const SORTS = { label: t("Name"), used: t("Last used"), made: t("Newest") };
  const fold = (s) => (s || "").normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();

  function groups(bar) {
    return [...document.querySelectorAll(bar.getAttribute("data-list-tools"))];
  }

  function filter(bar) {
    const field = bar.querySelector("[data-list-filter]");
    const words = fold(field && field.value).split(/\s+/).filter(Boolean);
    groups(bar).forEach((group) => {
      const rows = [...group.querySelectorAll(":scope > [data-name]")];
      let shown = 0;
      rows.forEach((row) => {
        const hit = words.every((w) => fold(row.getAttribute("data-name")).includes(w));
        row.hidden = !hit;
        if (hit) shown += 1;
      });
      const none = group.querySelector(":scope > [data-list-none]");
      if (none) none.hidden = !(rows.length && !shown);
    });
  }

  function sort(bar, by) {
    const button = bar.querySelector("[data-list-sort]");
    button.setAttribute("data-list-sort", by);
    const label = button.querySelector("[data-list-sort-label]");
    if (label) label.textContent = SORTS[by];
    groups(bar).forEach((group) => {
      const rows = [...group.querySelectorAll(":scope > [data-name]")];
      const key = (row) => row.getAttribute("data-" + by) || "";
      rows.sort((a, b) => (by === "label" ? key(a).localeCompare(key(b)) : key(b).localeCompare(key(a))) || key(a).localeCompare(key(b)));
      const end = group.querySelector(":scope > [data-list-none]");
      rows.forEach((row) => group.insertBefore(row, end));
    });
  }

  function kept() {
    try { return localStorage.getItem(KEY + ":" + location.pathname) || ""; } catch (e) { return ""; }
  }

  function setup() {
    document.querySelectorAll("[data-list-tools]").forEach((bar) => {
      if (bar.dataset.listReady) return;
      bar.dataset.listReady = "1";
      const by = kept();
      sort(bar, SORTS[by] ? by : bar.querySelector("[data-list-sort]").getAttribute("data-list-sort"));
      bar.addEventListener("input", () => filter(bar));
      const button = bar.querySelector("[data-list-sort]");
      button.addEventListener("click", () => {
        const now = button.getAttribute("data-list-sort");
        cd.menu(button, Object.keys(SORTS).map((k) => ({ label: SORTS[k], checked: k === now, onSelect: () => {
          sort(bar, k);
          try { localStorage.setItem(KEY + ":" + location.pathname, k); } catch (e) { /* private mode: not kept */ }
        } })));
      });
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
  else setup();
  document.addEventListener("cd-page-swapped", setup);
})();
