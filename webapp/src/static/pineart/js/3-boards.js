  // src/components/searchBar.ts
  var SWATCHES = [
    { name: "red", hex: "#e63946" },
    { name: "orange", hex: "#f4a261" },
    { name: "gold", hex: "#e9c46a" },
    { name: "green", hex: "#588157" },
    { name: "teal", hex: "#2a9d8f" },
    { name: "blue", hex: "#457b9d" },
    { name: "purple", hex: "#6d597a" },
    { name: "black", hex: "#2b2b2b" }
  ];
  var ORIENTATIONS = ["portrait", "landscape", "square", "wide", "skyscraper"];
  var TOKEN_PATTERN = /-?(tag|color|orientation):!?("[^"]+"|\S+)/gi;
  var SORT_LABELS = {
    random: "Random",
    added_at: "Date added",
    dimensions: "Dimensions",
    filesize: "File size",
    title: "Alphabetical"
  };
  // The header's sort remembers the last choice, the Feed's and the boards' apart (it replaced "Default sort", 2026-12-13).
  function rememberedSort(where, fallback) {
    try {
      const v = localStorage.getItem(`pineart.sort.${where}`);
      return v && v in SORT_LABELS ? v : fallback;
    } catch {
      return fallback;
    }
  }
  function rememberSort(where, value) {
    try {
      localStorage.setItem(`pineart.sort.${where}`, value);
    } catch {
    }
  }
  var SearchBar = class {
    constructor(options) {
      this.options = options;
      this.sort = options.initialSort ?? "added_at";
      this.input = el("input", {
        type: "search",
        placeholder: "Search your collection\u2026 try tag:landscape"
      });
      if (options.initialValue) this.input.value = options.initialValue;
      const inputWrap = el("span", { class: "search-field" });
      inputWrap.append(cd.icon("search"), this.input);
      const sortSelect = createSelect(
        Object.entries(SORT_LABELS).map(([value, label]) => ({ value, label })),
        this.sort,
        (value) => {
          this.sort = value;
          this.emit();
        },
        { ariaLabel: window.t("Sort") }
      );
      this.sortSelect = sortSelect;
      const row = el("div", { class: "search-row" });
      row.append(inputWrap);
      // The sort sits in the header bar when the width allows it (István 2026-12-13); narrower, the Filters menu offers it.
      const sortSlot = document.querySelector("[data-pa-sort]");
      if (sortSlot) sortSlot.replaceChildren(sortSelect.element);
      else row.append(sortSelect.element);
      const sortRow = el("div", { class: "chip-row" });
      for (const [value, label] of Object.entries(SORT_LABELS)) {
        const chip = el("span", { class: "chip" });
        chip.dataset.sort = value;
        chip.textContent = window.t(label);
        chip.addEventListener("click", () => {
          this.setSort(value);
          this.emit();
        });
        sortRow.append(chip);
      }
      this.sortRow = sortRow;
      this.tagFilter = el("input", {
        type: "text",
        class: "dropdown-search",
        placeholder: "Filter keywords\u2026"
      });
      this.tagList = el("div", { class: "dropdown-tags" });
      const swatchRow = el("div", { class: "swatch-row" });
      for (const swatch of SWATCHES) {
        const dot = el("span", { class: "swatch", title: swatch.name });
        dot.dataset.color = swatch.name;
        dot.style.background = swatch.hex;
        dot.addEventListener("click", () => this.toggleToken("color", swatch.name));
        swatchRow.append(dot);
      }
      this.swatchRow = swatchRow;
      const orientRow = el("div", { class: "chip-row" });
      for (const orientation2 of ORIENTATIONS) {
        const chip = el("span", { class: "chip" });
        chip.dataset.orientation = orientation2;
        chip.textContent = window.t(orientation2[0].toUpperCase() + orientation2.slice(1));
        chip.addEventListener("click", () => this.toggleToken("orientation", orientation2));
        orientRow.append(chip);
      }
      this.orientRow = orientRow;
      this.dropdown = el("div", { class: "filter-dropdown" });
      const colorSection = el("div", { class: "dropdown-section" }, '<span class="fg-label">Color</span>');
      colorSection.append(swatchRow);
      const orientSection = el(
        "div",
        { class: "dropdown-section", style: "margin-bottom:0;" },
        '<span class="fg-label">Orientation</span>'
      );
      orientSection.append(orientRow);
      const sortSection = el("div", { class: "dropdown-section sort-section" }, `<span class="fg-label">${window.t("Sort")}</span>`);
      sortSection.append(sortRow);
      this.dropdown.append(
        this.tagFilter,
        this.tagList,
        el("div", { class: "dropdown-divider" }),
        sortSection,
        colorSection,
        orientSection
      );
      const container = el("div", { class: "search-filter-container" });
      container.append(row, this.dropdown);
      this.element = el("div", { class: "filterbar" });
      this.element.append(container);
      let release = null;
      const closeDropdown = () => {
        if (release) { const r = release; release = null; r(); }
        this.dropdown.classList.remove("open");
        const btn = document.querySelector(".header-bar [data-header-mirror-filters]");
        if (btn && mine()) btn.setAttribute("aria-expanded", "false");
      };
      const openDropdown = () => {
        if (this.dropdown.classList.contains("open")) return;
        // Over the page, not inside the view: the sidebar would cover the part of it left of the view.
        if (this.dropdown.parentNode !== document.body) document.body.append(this.dropdown);
        this.dropdown.classList.add("open");
        const btn = document.querySelector(".header-bar [data-header-mirror-filters]");
        if (btn) btn.setAttribute("aria-expanded", "true");
        this.renderTags();
        // Under the header's search field like every app's Filters panel, or above it when there is more room (rule F15).
        const field = document.querySelector(".header-bar [data-header-form]");
        this.dropdown.style.width = `${Math.min(440, window.innerWidth - 16)}px`;
        cd.place(this.dropdown, { anchor: field && field.getClientRects().length ? field : container, gap: 6 });
        if (!release) release = cd.floating.open(closeDropdown, { panel: this.dropdown, anchor: this.input });
      };
      this.input.addEventListener("focus", openDropdown);
      window.addEventListener("hashchange", closeDropdown);
      // The header's search is the filter station (István 2026-12-27): its Filters button, or a click into it, opens this
      // menu when this bar's view is the one in front; clicks in the header field keep it open.
      const header = () => document.querySelector(".header-bar [data-header-form]");
      const mine = () => container.isConnected && container.closest("section.view.active") && !container.closest(".subview:not(.active)");
      document.addEventListener("click", (event) => {
        const form = header();
        if (form && form.contains(event.target)) {
          if (!mine()) return;
          if (event.target.closest("[data-header-mirror-filters]") && this.dropdown.classList.contains("open")) closeDropdown();
          else if (event.target.closest("[data-header-mirror-filters], [data-header-search]")) openDropdown();
          return;
        }
        if (!container.contains(event.target) && !this.dropdown.contains(event.target)) closeDropdown();
      });
      this.tagFilter.addEventListener("input", () => this.renderTags());
      let debounceTimer;
      this.input.addEventListener("input", () => {
        window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(() => this.emit(), 250);
      });
      this.input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          window.clearTimeout(debounceTimer);
          this.emit();
        }
      });
      this.syncChipStates();
    }
    element;
    input;
    dropdown;
    tagList;
    tagFilter;
    swatchRow;
    orientRow;
    /** Guards against an older suggestion response overwriting a newer one. */
    suggestRequest = 0;
    sort;
    sortSelect;
    sortRow;
    get value() {
      return this.input.value;
    }
    setValue(query) {
      this.input.value = query;
      this.emit();
    }
    /** Programmatic sort change (e.g. "Surprise me" forcing Random) — updates
     * the dropdown to match but, like `initialValue`, does not itself fire
     * `onChange`; the caller decides when to reload. */
    setSort(sort) {
      this.sort = sort;
      this.sortSelect.setValue(sort);
      this.syncChipStates();
    }
    emit() {
      cd.searchKeep.write(this.input.value.trim());  // Back, Forward and a reload bring the search back
      this.options.onChange(this.input.value.trim(), this.sort);
      this.syncChipStates();
    }
    /** True only for a *positive* match — a negated token (excluding this
     * value) is not "this value is selected", which is what every current
     * caller (chip/swatch highlighting) means by "active". */
    hasToken(key, value) {
      return this.tokens(key).some((t) => !t.negated && t.value === value.toLowerCase());
    }
    tokens(key) {
      const matches2 = this.input.value.matchAll(new RegExp(`(-)?${key}:(!)?("[^"]+"|\\S+)`, "gi"));
      return Array.from(matches2, (m) => ({
        value: m[3].replace(/"/g, "").toLowerCase(),
        negated: Boolean(m[1] || m[2])
      }));
    }
    /**
     * Toggle a token and rewrite the bar canonically: tokens first, free text
     * last, no duplicates.
     *
     * Appending and string-replacing in place (the obvious approach) drifts —
     * `tag:a foo tag:b` and `foo tag:a tag:b` are the same filter but look
     * different, and removing a token by substring can eat part of another one.
     * Rebuilding from the parsed state means the bar always reads the same way for
     * the same filter.
     */
    toggleToken(key, value) {
      const state = {
        tag: this.tokens("tag"),
        color: this.tokens("color"),
        orientation: this.tokens("orientation")
      };
      const list = state[key];
      const needle = value.toLowerCase();
      const index = list.findIndex((t) => !t.negated && t.value === needle);
      if (index >= 0) list.splice(index, 1);
      else list.push({ value: needle, negated: false });
      const freeText = this.input.value.replace(TOKEN_PATTERN, " ").split(/\s+/).filter(Boolean).join(" ");
      const format = (tokenKey, t) => {
        const prefix = t.negated ? "-" : "";
        const val = t.value.includes(" ") ? `"${t.value}"` : t.value;
        return `${prefix}${tokenKey}:${val}`;
      };
      const tokens = [
        ...state.tag.map((t) => format("tag", t)),
        ...state.color.map((t) => format("color", t)),
        ...state.orientation.map((t) => format("orientation", t))
      ];
      this.input.value = [...tokens, freeText].filter(Boolean).join(" ");
      this.emit();
    }
    /** Keeps every chip and swatch in step with whatever the bar currently says. */
    syncChipStates() {
      this.sortRow?.querySelectorAll(".chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.sort === this.sort);
      });
      this.tagList.querySelectorAll(".chip[data-tag]").forEach((chip) => {
        chip.classList.toggle("active", this.hasToken("tag", chip.dataset.tag ?? ""));
      });
      this.swatchRow?.querySelectorAll(".swatch").forEach((dot) => {
        dot.classList.toggle("active", this.hasToken("color", dot.dataset.color ?? ""));
      });
      this.orientRow?.querySelectorAll(".chip").forEach((chip) => {
        chip.classList.toggle("active", this.hasToken("orientation", chip.dataset.orientation ?? ""));
      });
    }
    /**
     * Filtering goes through the suggestion endpoint rather than a substring test
     * over the cached list, so the dropdown tolerates typos, accents and word
     * order exactly like every other tag field — "hinata" and "shoyo" both surface
     * "Shōyō Hinata", and neither would have matched a naive `includes`.
     */
    renderTags() {
      const needle = this.tagFilter.value.trim();
      const requestId = ++this.suggestRequest;
      void api.suggestTags(needle, 60).then((matching) => {
        if (requestId !== this.suggestRequest) return;
        this.paintTags(matching);
      }).catch(() => this.paintTags(store.tags.map((tag2) => ({ ...tag2, usage_count: 0 }))));
    }
    /**
     * Once a keyword is in the search, only the keywords that share a picture with every picked one are offered (pick Haikyuu and
     * its players are left), so a pick never leads to an empty page. This took the place of the graph rules (István 2026-12-30).
     */
    applyGraphGating(matching) {
      const selectedTags = this.tokens("tag").filter((t) => !t.negated).map((t) => store.tags.find((tag2) => tag2.slug === t.value)).filter((t) => Boolean(t));
      if (!selectedTags.length) return matching;
      return matching.filter((tag2) => selectedTags.some((s) => s.id === tag2.id) || selectedTags.every((s) => store.isConnected(s.id, tag2.id)));
    }
    /**
     * Grouped by supercategory (Character, Show, Media type, …) rather than one
     * flat list, so a collection with a few hundred tags stays scannable. Tags
     * with no category fall into "Uncategorized", kept last so it reads as the
     * leftover bucket rather than competing with named categories for attention.
     */
    paintTags(rawMatching) {
      const matching = this.applyGraphGating(rawMatching);
      this.tagList.replaceChildren();
      if (!matching.length) {
        const empty = el("span", { class: "hint" });
        empty.textContent = !store.tags.length ? window.t("No keywords yet.") : rawMatching.length ? window.t("No other keyword shares a picture with the ones picked.") : "No keywords match.";
        this.tagList.append(empty);
        return;
      }
      const UNCATEGORIZED = "\uFFFF:uncategorized";
      const groups = /* @__PURE__ */ new Map();
      for (const tag2 of matching) {
        const key = tag2.category ? `${tag2.category.position}:${tag2.category.slug}` : UNCATEGORIZED;
        const label = tag2.category?.name ?? window.t("No group");
        if (!groups.has(key)) groups.set(key, { label, tags: [] });
        groups.get(key).tags.push(tag2);
      }
      for (const key of [...groups.keys()].sort()) {
        const group = groups.get(key);
        const header = el("span", { class: "dropdown-tag-group-label" });
        header.textContent = group.label;
        const row = el("div", { class: "chip-row" });
        for (const tag2 of group.tags) {
          const chip = el("span", { class: "chip" });
          chip.dataset.tag = tag2.slug;
          chip.textContent = tag2.name;
          chip.classList.toggle("active", this.hasToken("tag", tag2.slug));
          chip.addEventListener("click", () => this.toggleToken("tag", tag2.slug));
          row.append(chip);
        }
        this.tagList.append(header, row);
      }
    }
  };

  // Several tags to pick from: Curodav's dropdown with "Keywords (2)" on its button.
  function createTagsCheckboxDropdown(items, values, onChange2, opts = {}) {
    const box = cd("choice", { mode: "filter", count: true, label: window.t("Keywords"), search: "always" });
    const fill = (list, on) => { box.options = list.map((tag2) => ({ value: String(tag2.id), label: tag2.name, checked: on.includes(tag2.id) })); };
    const ids = () => box.value.map(Number);
    fill(items, [...values]);
    box.addEventListener("change", () => onChange2?.(ids()));
    box.make();
    return { element: box, getValues: ids, setValues: (on) => { box.value = on; }, setItems: (list) => fill(list, ids()) };
  }

  // src/views/boardDetail.ts
  function renderBoardDetail(root, boardId) {
    const section = el("section", { class: "view active" });
    const header = el("div", { class: "board-header" });
    const titleBlock = el("div");
    const title = el("h2", { class: "view-title", style: "margin-bottom:2px;" });
    const subtitle = el("p", { class: "view-desc", style: "margin-bottom:0;" });
    titleBlock.append(title, subtitle);
    const printBtn = el(
      "button",
      { class: "icon-btn print-keep", title: window.t("Print board index"), "aria-label": "Print board index" },
      icon("quote", true)
    );
    const settingsBtn = el(
      "button",
      { class: "icon-btn", title: window.t("Board settings"), "aria-label": "Board settings" },
      icon("sliders", true)
    );
    const headerActions = el("div", { class: "row-actions" });
    headerActions.append(printBtn, settingsBtn);
    header.append(titleBlock, headerActions);
    const subboardTabs = el("div", { class: "subboard-tabs" });
    const bulkBar = el("div", { class: "bulk-toolbar", role: "toolbar", "aria-label": window.t("Selected") });
    const bulkCount = el("span", { class: "bulk-toolbar-count" });
    const bulkTag = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Add keywords"), "aria-label": window.t("Add keywords") }, cd.icon("tag"));
    const bulkBoard = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Add to board"), "aria-label": window.t("Add to board") }, cd.icon("layout-grid"));
    const bulkDelete = cd.h("button", { type: "button", class: "icon-btn is-danger", title: window.t("Delete"), "aria-label": window.t("Delete") }, cd.icon("trash"));
    const bulkClear = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Clear the selection"), "aria-label": window.t("Clear the selection") }, cd.icon("x"));
    bulkBar.append(bulkCount, bulkTag, bulkBoard, bulkDelete, el("span", { class: "bulk-sep" }), bulkClear);
    let query = cd.searchKeep.read();
    let sort = rememberedSort("board", "added_at");
    const searchBar = new SearchBar({
      initialSort: sort,
      initialValue: query,
      onChange: (nextQuery, nextSort) => {
        query = nextQuery;
        sort = nextSort;
        rememberSort("board", nextSort);
        void grid.reload();
      }
    });
    section.append(header, subboardTabs, searchBar.element, bulkBar);
    root.replaceChildren(section);
    let board2 = null;
    let activeSubboard = null;
    let sortable = null;
    const selected = /* @__PURE__ */ new Set();
    function syncBulk() {
      bulkCount.textContent = `${selected.size} selected`;
      bulkBar.classList.toggle("active", selected.size > 0);
      grid.gridElement.classList.toggle("selecting", selected.size > 0);
    }
    function clearSelection() {
      selected.clear();
      grid.gridElement.querySelectorAll(".card.selected").forEach((c) => c.classList.remove("selected"));
      syncBulk();
    }
    const grid = new Grid({
      minColumnWidth: 190,
      withSelect: true,
      isSelecting: () => selected.size > 0,
      infiniteScroll: true,
      emptyMessage: window.t("This board is empty"),
      emptyText: window.t("Add pictures to it from their menu."),
      menuActions: [
        { action: "avatar", label: window.t("Set as avatar") },
        { action: "banner", label: window.t("Set as banner") },
        { action: "board_cover", label: window.t("Set as this board's cover") },
        { action: "tags", label: window.t("Edit keywords"), icon: "tag", dividerBefore: true },
        { action: "add_to_board", label: window.t("Add to board"), icon: "square-plus" },
        { action: "delete", label: window.t("Delete photo"), icon: "trash", danger: true }
      ],
      fetchPage: (cursor) => api.listItems({
        board: boardId,
        q: query,
        sort,
        cursor,
        ...activeSubboard ? { subboard_tag: [activeSubboard] } : {}
      }),
      onOpen: (item2) => openItemModal(item2, { siblings: grid.items, onDeleted: (i) => grid.removeItem(i.id) }),
      onToggleSelect: (item2, isSelected) => {
        if (isSelected) selected.add(item2.id);
        else selected.delete(item2.id);
        syncBulk();
      },
      onMenuAction: (action, item2) => {
        if (action === "avatar" || action === "banner" || action === "board_cover") {
          openCropModal({
            item: item2,
            target: action,
            ...action === "board_cover" ? { boardId } : {},
            onDone: guard(async () => {
              if (action === "board_cover") toast("Board cover updated");
              else {
                await store.loadSettings();
                toast(action === "avatar" ? "Avatar updated" : "Banner updated");
              }
              await refreshHeader();
            })
          });
          return;
        }
        if (action === "tags") {
          openTagsEditorModal(item2, (updated) => {
            const index = grid.items.findIndex((i) => i.id === updated.id);
            if (index >= 0) grid.items[index] = updated;
          });
          return;
        }
        if (action === "add_to_board") {
          void guard(async () => {
            const target = await pickBoard({ excludeDynamic: true });
            if (!target) return;
            await api.bulk({ item_ids: [item2.id], action: "add_to_board", board_id: target.id });
            toast(`Added to ${target.name}`);
          })();
          return;
        }
        if (action === "delete") {
          void guard(async () => {
            if (!await confirmDialog(`Move "${item2.title ?? "this photo"}" to the trash?`, "Move to trash")) return;
            await api.deleteItem(item2.id);
            grid.removeItem(item2.id);
            toast("Moved to trash", "info", {
              label: window.t("Undo"),
              onClick: guard(async () => {
                await api.restoreItem(item2.id);
                void grid.refresh();
                toast("Restored");
              })
            });
          })();
        }
      }
    });
    section.append(grid.element);
    bulkClear.addEventListener("click", clearSelection);
    bulkTag.addEventListener(
      "click",
      guard(async () => {
        const tags = await promptTags("Add keywords to the selected pictures");
        if (!tags) return;
        await api.bulk({ item_ids: [...selected], action: "tag", tags });
        await store.loadTags();
        clearSelection();
        await grid.refresh();
        toast("Keywords added");
      })
    );
    bulkBoard.addEventListener(
      "click",
      guard(async () => {
        const target = await pickBoard({ excludeDynamic: true });
        if (!target) return;
        await api.bulk({ item_ids: [...selected], action: "add_to_board", board_id: target.id });
        clearSelection();
        toast(`Added to ${target.name}`);
      })
    );
    bulkDelete.addEventListener(
      "click",
      guard(async () => {
        if (!await confirmDialog(`Move ${selected.size} item(s) to the trash?`, "Move to trash")) return;
        const ids = [...selected];
        await api.bulk({ item_ids: ids, action: "delete" });
        ids.forEach((id2) => grid.removeItem(id2));
        clearSelection();
        toast(`Moved ${ids.length} item(s) to trash`, "info", {
          label: window.t("Undo"),
          onClick: guard(async () => {
            await api.bulk({ item_ids: ids, action: "restore" });
            void grid.refresh();
            toast("Restored");
          })
        });
      })
    );
    async function refreshHeader() {
      board2 = await api.getBoard(boardId);
      title.textContent = board2.name;
      subtitle.textContent = `${board2.description ? `${board2.description} \xB7 ` : ""}${board2.item_count} pins \xB7 ${board2.is_dynamic ? "dynamic" : "hand-picked"}`;
      renderSubboardTabs();
      setupDragging();
    }
    function renderSubboardTabs() {
      subboardTabs.replaceChildren();
      const all = el("span", { class: `chip${activeSubboard === null ? " active" : ""}` });
      all.textContent = window.t("All");
      all.addEventListener("click", () => {
        activeSubboard = null;
        renderSubboardTabs();
        void grid.reload();
      });
      subboardTabs.append(all);
      for (const tag2 of board2?.subboard_tags ?? []) {
        const chip = el("span", { class: `chip${activeSubboard === tag2.id ? " active" : ""}` });
        chip.textContent = tag2.name;
        chip.addEventListener("click", () => {
          activeSubboard = activeSubboard === tag2.id ? null : tag2.id;
          renderSubboardTabs();
          void grid.reload();
        });
        subboardTabs.append(chip);
      }
      const add = el("span", {
        class: "chip",
        style: "opacity:.6;",
        title: window.t("Activate a keyword as a subboard"),
        "aria-label": "Activate a keyword as a subboard"
      });
      add.textContent = "+";
      add.addEventListener("click", () => openSubboardPicker());
      subboardTabs.append(add);
    }
    function openSubboardPicker() {
      void api.boardTags(boardId).then((tags) => {
        const active = new Set((board2?.subboard_tags ?? []).map((t) => t.id));
        openTagToggleModal(tags, active, async (tag2, enabled) => {
          await api.setSubboardTag(boardId, tag2.id, enabled);
          await refreshHeader();
        });
      });
    }
    function setupDragging() {
      sortable?.();
      sortable = null;
      if (!board2 || board2.is_dynamic) return;
      sortable = sortableGrid(grid.gridElement, {
        onStart: () => grid.gridElement.classList.add("dragging"),
        onEnd: guard(async (moved) => {
          grid.gridElement.classList.remove("dragging");
          const order = grid.syncOrderFromDom();
          if (!moved) return;
          await api.setBoardItems(boardId, order);
          toast("Arrangement saved");
        })
      });
    }
    settingsBtn.addEventListener("click", () => {
      if (board2) openBoardSettingsModal(board2, refreshHeader, () => navigate({ view: "boards", sub: "organized" }));
    });
    printBtn.addEventListener(
      "click",
      guard(async () => {
        const citation = await api.boardCitation(boardId);
        const byId = new Map(citation.entries.map((entry) => [entry.item_id, entry]));
        const blocks = [];
        for (const card of Array.from(grid.gridElement.children)) {
          const id2 = Number(card.dataset.itemId);
          const entry = byId.get(id2);
          if (!entry) continue;
          const block = el("div", { class: "print-citation-block" });
          const lines = [entry.title || "Untitled"];
          if (entry.artist) lines.push(`Artist/Creator: ${entry.artist}`);
          if (entry.creation_date) lines.push(`Added: ${entry.creation_date}`);
          if (entry.source) lines.push(`Source: ${entry.source}`);
          block.innerHTML = lines.map((line) => `<div>${line}</div>`).join("");
          card.append(block);
          blocks.push(block);
        }
        grid.gridElement.classList.add("print-citations");
        const cleanup = () => {
          grid.gridElement.classList.remove("print-citations");
          blocks.forEach((b) => b.remove());
          window.removeEventListener("afterprint", cleanup);
        };
        window.addEventListener("afterprint", cleanup);
        window.print();
      })
    );
    void refreshHeader().then(() => grid.reload()).catch((error) => {
      if (error instanceof ApiError && error.status === 404) {
        renderErrorView(section, {
          title: window.t("Board not found"),
          message: "This board doesn't exist \u2014 it may have been deleted.",
          action: { label: window.t("Back to boards"), onClick: () => navigate({ view: "boards", sub: "organized" }) }
        });
        return;
      }
      toast(error instanceof Error ? error.message : String(error), "error");
    });
    return () => {
      sortable?.();
      grid.destroy();
    };
  }
  function openTagToggleModal(tags, active, onToggle) {
    const modal = openModal({ kind: "view", title: window.t("Subboard keywords") });
    const hint = el("p", { class: "hint" });
    hint.textContent = window.t("Activating a keyword adds a tab that filters this board down to items carrying it.");
    const list = el("div", { class: "checkbox-list", style: "margin-top:12px;" });
    for (const tag2 of tags) {
      const row = el("div", { style: "display:flex; align-items:center; gap:8px;" });
      const onToggleChange = guard(async (checked) => {
        await onToggle(tag2, checked);
      });
      const rowSwitch = toggleSwitch(active.has(tag2.id), onToggleChange, tag2.name);
      row.append(rowSwitch.element, document.createTextNode(tag2.name));
      list.append(row);
    }
    if (!tags.length) {
      const empty = el("p", { class: "hint" });
      empty.textContent = window.t("No keywords on this board's items yet.");
      list.append(empty);
    }
    modal.body.append(hint, list);
    appendDone(modal, cd.h("button", { type: "button", class: "btn primary", onclick: () => modal.close() }, window.t("Done")));
  }
  function openBoardSettingsModal(board2, onSaved, onDeleted) {
    const modal = openModal({ className: "rows-modal-body", kind: "view", maxWidth: "440px", title: window.t("Board settings"), menu: deleteEntry(() => remove()) });
    let current2 = board2;
    const nameInput = el("input", { type: "text" });
    nameInput.value = current2.name;
    const descInput = el("textarea", { rows: "1" });
    descInput.value = current2.description ?? "";
    const saveDetails = guard(async () => {
      const name = nameInput.value.trim();
      if (!name) {
        toast("A board needs a name", "error");
        nameInput.value = current2.name;
        return;
      }
      current2 = await api.patchBoard(current2.id, { name, description: descInput.value.trim() || null });
      await onSaved();
      toast("Saved");
    });
    nameInput.addEventListener("change", saveDetails);
    descInput.addEventListener("change", saveDetails);
    let queryBlock = null;
    if (board2.is_dynamic) {
      const checkedIds = new Set(board2.query_tags.map((t) => t.id));
      const tagsDropdown = createTagsCheckboxDropdown(
        store.tags.map((tag2) => ({ id: tag2.id, name: tag2.name })),
        [...checkedIds],
        () => void saveQuery(),
        { emptyMessage: "No keywords exist yet." }
      );
      const saveQuery = guard(async () => {
        const tagIds = tagsDropdown.getValues();
        if (!tagIds.length) {
          toast("Pick at least one keyword \u2014 a saved-search board with no keywords matches nothing", "error");
          return;
        }
        const matchMode = modeSelect.getValue();
        current2 = await api.patchBoard(current2.id, {
          query_tags: tagIds.map((id2) => ({ tag_id: id2, match_mode: matchMode }))
        });
        await onSaved();
        toast("Saved");
      });
      const modeSelect = createSelect(
        [
          { value: "any", label: window.t("Any of these keywords (OR)") },
          { value: "all", label: window.t("All of these keywords (AND)") }
        ],
        board2.match_mode,
        () => void saveQuery(),
        { ariaLabel: window.t("Match") }
      );
      queryBlock = cd.rows(window.t("Saved-search filters"), cd.openRow("filter", window.t("Match"), modeSelect.element), cd.openRow("tag", window.t("Keywords"), tagsDropdown.element));
      void store.loadTags().then(() => {
        tagsDropdown.setItems(store.tags.map((tag2) => ({ id: tag2.id, name: tag2.name })));
      });
    }
    modal.body.append(cd.rows(window.t("Board"), cd.openRow("type", window.t("Name"), nameInput), cd.openRow("align-left", window.t("Description"), descInput)));
    if (queryBlock) modal.body.append(queryBlock);
    const remove = guard(async () => {
        const confirmed = await confirmDialog(
          `Delete the board "${current2.name}"? The images in it are not deleted \u2014 only the board.`,
          "Delete board"
        );
        if (!confirmed) return;
        await api.deleteBoard(current2.id);
        modal.close();
        onDeleted();
        toast("Board deleted");
      });
    const done = el("button", { class: "btn primary", type: "button" });
    done.textContent = window.t("Done");
    done.addEventListener("click", () => modal.close());
    appendDone(modal, done);
  }

  // src/components/boardModal.ts
  function openBoardCreateModal(onCreated) {
    const nameInput = el("input", { type: "text", name: "name", autocomplete: "off", "aria-label": window.t("Name") });
    const descInput = el("textarea", { name: "description", rows: "2", "aria-label": window.t("Description") });
    const dynamicSwitch = toggleSwitch(false, void 0, "Fill by rules");
    const dynamicToggle = dynamicSwitch.input;
    const modal = openModal({ kind: "new", className: "rows-modal-body", title: window.t("New board") });
    const dynamicHint = el("p", { class: "hint" });
    dynamicHint.textContent = window.t("A saved-search board has no fixed contents: it always shows every picture carrying the keywords you pick, and updates itself as you add keywords.");
    const modeSelect = createSelect(
      [
        { value: "any", label: window.t("Any of these keywords (OR)") },
        { value: "all", label: window.t("All of these keywords (AND)") }
      ],
      "any",
      void 0,
      { ariaLabel: window.t("Match") }
    );
    const tagsDropdown = createTagsCheckboxDropdown(
      store.tags.map((tag2) => ({ id: tag2.id, name: tag2.name })),
      [],
      void 0,
      { emptyMessage: "No keywords exist yet, so a saved-search board would be empty." }
    );
    const queryBlock = cd.rows(window.t("Rules"), cd.openRow("list-checks", window.t("Match"), modeSelect.element), cd.openRow("tag", window.t("Keywords"), tagsDropdown.element));
    queryBlock.append(dynamicHint);
    queryBlock.hidden = true;
    dynamicToggle.addEventListener("change", () => {
      queryBlock.hidden = !dynamicToggle.checked;
    });
    const create = createButton("Create");
    modal.body.append(cd.rows(window.t("Board"), cd.openRow("type", window.t("Name"), nameInput), cd.openRow("align-left", window.t("Description"), descInput),
      cd.openRow("wand-sparkles", window.t("Fill by rules"), dynamicSwitch.element)), queryBlock);
    appendModalActions(modal, create);
    nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); create.click(); } });
    nameInput.focus();
    void store.loadTags().then(() => {
      tagsDropdown.setItems(store.tags.map((tag2) => ({ id: tag2.id, name: tag2.name })));
    });
    create.addEventListener(
      "click",
      guardForm(modal.body, async () => {
        const name = nameInput.value.trim();
        if (!name) {
          toast("A board needs a name", "error");
          return;
        }
        const isDynamic = dynamicToggle.checked;
        const tagIds = tagsDropdown.getValues();
        if (isDynamic && !tagIds.length) {
          toast("Pick at least one keyword \u2014 a saved-search board with no keywords matches nothing", "error");
          return;
        }
        create.disabled = true;
        try {
          await api.createBoard({
            name,
            description: descInput.value.trim() || null,
            is_dynamic: isDynamic,
            query_tags: isDynamic ? tagIds.map((id2) => ({ tag_id: id2, match_mode: modeSelect.getValue() })) : []
          });
          modal.close();
          onCreated();
          toast("Board created");
        } finally {
          create.disabled = false;
        }
      })
    );
  }

  // src/views/boards.ts
  // Under a collection's name: what puts pictures in it.
  function collectionLine(c) {
    const parts = [...c.groups, ...c.keywords];
    if (c.uid === NSFW) parts.unshift(window.t("Sensitive pictures"));
    if (c.uid === PHOTOS) parts.unshift(window.t("Your photos"));
    return parts.length ? parts.join(" \u00b7 ") : window.t("Nothing yet: give it a group or a keyword in Settings, General.");
  }
  function renderBoardsView(root, sub) {
    const section = el("section", { class: "view active" });
    const header = el("div", { class: "profile-header" });
    const banner = el("div", { class: "profile-banner" });
    const avatarWrap = el("div", { class: "profile-avatar-wrap" });
    const avatar = el("div", { class: "profile-avatar" });
    avatarWrap.append(avatar);
    const name = el("h2", { class: "profile-name" });
    const description = el("p", { class: "profile-desc" });
    header.append(banner, avatarWrap, name, description);
    const unorganized = el("div", { class: "subview" });
    const organized = el("div", { class: "subview" });
    // A collection's page: its name, its boards (when it has any), then its feed, all on one page.
    const inCollection = currentCollection();
    const boardsTitle = el("h2", { class: "view-title pa-collection-part", hidden: "" }, window.t("Boards"));
    const feedTitle = el("h2", { class: "view-title pa-collection-part", hidden: "" }, window.t("Pictures"));
    if (inCollection) section.append(header, boardsTitle, organized, feedTitle, unorganized);
    else section.append(header, unorganized, organized);
    root.replaceChildren(section);
    function applySub(next) {
      if (inCollection) next = "both";
      unorganized.classList.toggle("active", next === "unorganized" || next === "both");
      organized.classList.toggle("active", next === "organized" || next === "both");
      if (next === "unorganized" || next === "both") void grid.reload().catch((error) => toast(String(error), "error"));
    }
    function renderProfile() {
      const settings = store.settings;
      name.textContent = inCollection ? inCollection.name : settings?.["profile.display_name"] || "Art";
      description.textContent = inCollection ? collectionLine(inCollection) : settings?.["profile.description"] || "";
      banner.style.background = settings?.["profile.banner_url"] ? `url(${settings["profile.banner_url"]}) center/cover` : "linear-gradient(120deg, #6d597a, #457b9d, #264653)";
      avatar.style.background = settings?.["profile.avatar_url"] ? `url(${settings["profile.avatar_url"]}) center/cover` : "linear-gradient(135deg, #3a5a40, #588157)";
    }
    const pendingQuery = sessionStorage.getItem("artboard.pendingQuery") ?? "";
    sessionStorage.removeItem("artboard.pendingQuery");
    const initialQuery = pendingQuery || cd.searchKeep.read() || store.lastUnorganizedQuery;
    let query = initialQuery;
    let sort = rememberedSort("feed", "random");
    const searchBar = new SearchBar({
      initialSort: sort,
      initialValue: initialQuery,
      onChange: (nextQuery, nextSort) => {
        query = nextQuery;
        sort = nextSort;
        rememberSort("feed", nextSort);
        store.lastUnorganizedQuery = nextQuery;
        void grid.reload().catch((error) => toast(String(error), "error"));
      }
    });
    const bulkBar = el("div", { class: "bulk-toolbar", role: "toolbar", "aria-label": window.t("Selected") });
    const bulkCount = el("span", { class: "bulk-toolbar-count" });
    const bulkTag = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Add keywords"), "aria-label": window.t("Add keywords") }, cd.icon("tag"));
    const bulkBoard = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Add to board"), "aria-label": window.t("Add to board") }, cd.icon("layout-grid"));
    const bulkDelete = cd.h("button", { type: "button", class: "icon-btn is-danger", title: window.t("Delete"), "aria-label": window.t("Delete") }, cd.icon("trash"));
    const bulkClear = cd.h("button", { type: "button", class: "icon-btn", title: window.t("Clear the selection"), "aria-label": window.t("Clear the selection") }, cd.icon("x"));
    bulkBar.append(bulkCount, bulkTag, bulkBoard, bulkDelete, el("span", { class: "bulk-sep" }), bulkClear);
    const BULK_MODE_KEY = "pineart.bulkSelectMode.unorganized";
    let bulkMode = sessionStorage.getItem(BULK_MODE_KEY) === "1";
    function setBulkMode(active) {
      bulkMode = active;
      try {
        if (active) sessionStorage.setItem(BULK_MODE_KEY, "1");
        else sessionStorage.removeItem(BULK_MODE_KEY);
      } catch {
      }
    }
    const selected = /* @__PURE__ */ new Set();
    function syncBulk() {
      bulkCount.textContent = `${selected.size} selected`;
      bulkBar.classList.toggle("active", bulkMode);
      grid.gridElement.classList.toggle("selecting", bulkMode);
    }
    function clearSelection() {
      selected.clear();
      grid.gridElement.querySelectorAll(".card.selected").forEach((c) => c.classList.remove("selected"));
      setBulkMode(false);
      syncBulk();
    }
    const grid = new Grid({
      minColumnWidth: 190,
      withSelect: true,
      infiniteScroll: true,
      // Bulk mode itself gates opening an image, not merely "something is
      // selected" — otherwise deselecting the last item (or restoring the mode
      // after a refresh, before anything is re-selected) would let a plain
      // click open the photo instead of selecting it.
      isSelecting: () => bulkMode,
      emptyMessage: currentCollection() && !initialQuery ? window.t("Nothing in %(name)s yet", { name: currentCollection().name }) : (local()["feed.only"] || []).length && !initialQuery ? window.t("No picture has the keywords the Feed shows") : window.t("No picture matches"),
      emptyText: currentCollection() && !initialQuery ? window.t("Pictures with a keyword of this collection show here. Settings, General lists what it holds.") : (local()["feed.only"] || []).length && !initialQuery ? window.t("Settings, Feed shows only: %(tags)s", { tags: local()["feed.only"].join(", ") }) : window.t("Try another word or fewer filters."),
      // Same action set as the board detail's ⋮ menu (minus "set as this
      // board's cover", which only makes sense inside one) — one menu learned
      // once and found everywhere, rather than the Feed's cards offering fewer
      // per-item actions than a board's do.
      menuActions: [
        { action: "avatar", label: window.t("Set as avatar") },
        { action: "banner", label: window.t("Set as banner") },
        { action: "tags", label: window.t("Edit keywords"), icon: "tag", dividerBefore: true },
        { action: "add_to_board", label: window.t("Add to board"), icon: "square-plus" },
        { action: "delete", label: window.t("Delete photo"), icon: "trash", danger: true }
      ],
      // Random isn't a real backend sort key — it's the separate `random` flag.
      // The backend hands back a seeded shuffle whose `next_cursor` carries that
      // seed forward, so passing `cursor` through here (not omitting it) is
      // what makes "load more"/infinite scroll continue the same shuffle
      // instead of drawing a brand new one — and therefore repeating items —
      // on every page.
      fetchPage: (cursor) => sort === "random" ? api.listItems({ q: query, random: true, cursor, feed: true }) : api.listItems({ q: query, sort, cursor, feed: true }),
      onOpen: (item2) => openItemModal(item2, { siblings: grid.items, onDeleted: (i) => grid.removeItem(i.id) }),
      onToggleSelect: (item2, isSelected) => {
        if (isSelected) {
          selected.add(item2.id);
          setBulkMode(true);
        } else {
          selected.delete(item2.id);
        }
        syncBulk();
      },
      onMenuAction: (action, item2) => {
        if (action === "add_to_board") {
          void guard(async () => {
            const board2 = await pickBoard({ excludeDynamic: true });
            if (!board2) return;
            await api.bulk({ item_ids: [item2.id], action: "add_to_board", board_id: board2.id });
            toast(`Added to ${board2.name}`);
          })();
          return;
        }
        if (action === "tags") {
          openTagsEditorModal(item2, (updated) => {
            const index = grid.items.findIndex((i) => i.id === updated.id);
            if (index >= 0) grid.items[index] = updated;
          });
          return;
        }
        if (action === "delete") {
          void guard(async () => {
            if (!await confirmDialog(`Move "${item2.title ?? "this photo"}" to the trash?`, "Move to trash")) return;
            await api.deleteItem(item2.id);
            grid.removeItem(item2.id);
            toast("Moved to trash", "info", {
              label: window.t("Undo"),
              onClick: guard(async () => {
                await api.restoreItem(item2.id);
                void grid.refresh();
                toast("Restored");
              })
            });
          })();
          return;
        }
        openCropModal({
          item: item2,
          target: action,
          onDone: guard(async () => {
            await store.loadSettings();
            renderProfile();
            toast(action === "avatar" ? "Avatar updated" : "Banner updated");
          })
        });
      }
    });
    syncBulk();
    bulkClear.addEventListener("click", clearSelection);
    bulkTag.addEventListener(
      "click",
      guard(async () => {
        const tags = await promptTags("Add keywords to the selected pictures");
        if (!tags) return;
        await api.bulk({ item_ids: [...selected], action: "tag", tags });
        await store.loadTags();
        clearSelection();
        await grid.refresh();
        toast("Keywords added");
      })
    );
    bulkBoard.addEventListener(
      "click",
      guard(async () => {
        const board2 = await pickBoard({ excludeDynamic: true });
        if (!board2) return;
        await api.bulk({ item_ids: [...selected], action: "add_to_board", board_id: board2.id });
        clearSelection();
        toast(`Added to ${board2.name}`);
      })
    );
    bulkDelete.addEventListener(
      "click",
      guard(async () => {
        if (!await confirmDialog(`Move ${selected.size} item(s) to the trash?`, "Move to trash")) return;
        const ids = [...selected];
        await api.bulk({ item_ids: ids, action: "delete" });
        ids.forEach((id2) => grid.removeItem(id2));
        clearSelection();
        toast(`Moved ${ids.length} item(s) to trash`, "info", {
          label: window.t("Undo"),
          onClick: guard(async () => {
            await api.bulk({ item_ids: ids, action: "restore" });
            void grid.refresh();
            toast("Restored");
          })
        });
      })
    );
    const surprise = el("button", { class: "btn tonal" }, `${icon("shuffle", true)} Surprise me`);
    surprise.addEventListener(
      "click",
      guard(async () => {
        sort = "random";
        searchBar.setSort("random");
        await grid.reload();
      })
    );
    grid.addFooterAction(surprise);
    unorganized.append(searchBar.element, bulkBar, grid.element);
    const boardsGrid = el("div", { class: "board-grid" });
    organized.append(boardsGrid);
    const untaggedDivider = el("hr", { class: "section-divider" });
    const untaggedTitle = el("h2", { class: "view-title", style: "margin:20px 0;" }, "Untagged");
    const untaggedGrid = new Grid({
      minColumnWidth: 190,
      infiniteScroll: true,
      emptyMessage: window.t("Every picture has a keyword"),
      menuActions: [
        { action: "tags", label: window.t("Edit keywords"), icon: "tag" },
        { action: "add_to_board", label: window.t("Add to board"), icon: "square-plus" },
        { action: "delete", label: window.t("Delete photo"), icon: "trash", danger: true }
      ],
      fetchPage: (cursor) => api.untagged(cursor),
      onOpen: (item2) => openItemModal(item2, { siblings: untaggedGrid.items, onDeleted: (i) => untaggedGrid.removeItem(i.id) }),
      onMenuAction: (action, item2) => {
        if (action === "add_to_board") {
          void guard(async () => {
            const board2 = await pickBoard({ excludeDynamic: true });
            if (!board2) return;
            await api.bulk({ item_ids: [item2.id], action: "add_to_board", board_id: board2.id });
            toast(`Added to ${board2.name}`);
          })();
          return;
        }
        if (action === "tags") {
          openTagsEditorModal(item2, (updated) => {
            if (updated.tags.length > 0) untaggedGrid.removeItem(updated.id);
            else {
              const index = untaggedGrid.items.findIndex((i) => i.id === updated.id);
              if (index >= 0) untaggedGrid.items[index] = updated;
            }
          });
          return;
        }
        if (action === "delete") {
          void guard(async () => {
            if (!await confirmDialog(`Move "${item2.title ?? "this photo"}" to the trash?`, "Move to trash")) return;
            await api.deleteItem(item2.id);
            untaggedGrid.removeItem(item2.id);
            toast("Moved to trash", "info", {
              label: window.t("Undo"),
              onClick: guard(async () => {
                await api.restoreItem(item2.id);
                void untaggedGrid.refresh();
                toast("Restored");
              })
            });
          })();
        }
      }
    });
    organized.append(untaggedDivider, untaggedTitle, untaggedGrid.element);
    const showUntagged = () => {
      const none = untaggedGrid.items.length === 0 || Boolean(inCollection);
      for (const node of [untaggedDivider, untaggedTitle, untaggedGrid.element]) node.hidden = none;
    };
    const renderBoards = guard(async () => {
      const boards = await api.listBoards();
      boardsGrid.replaceChildren();
      for (const [index, board2] of boards.entries()) {
        const card = el("div", { class: "board-card" });
        card.style.setProperty("--card-delay", `${Math.min(index, 10) * 25}ms`);
        const cover = el("div", { class: "board-cover" });
        if (board2.cover_url) cover.style.backgroundImage = `url(${board2.cover_url})`;
        const title = el("div", { class: "board-name" });
        title.textContent = board2.name;
        if (board2.is_dynamic) {
          const badge = el("span", { class: "badge" });
          badge.textContent = "dynamic";
          title.append(badge);
        }
        const count = el("span", { class: "badge" });
        count.textContent = String(board2.item_count);
        title.append(count);
        const desc = el("div", { class: "board-desc" });
        desc.textContent = board2.description ?? "";
        card.append(cover, title, desc);
        card.addEventListener("click", () => navigate({ view: "board", id: board2.id }));
        cd.contextMenu(card, () => [
          { label: window.t("Open"), icon: "layout-grid", onSelect: () => navigate({ view: "board", id: board2.id }) },
          { label: window.t("Board settings"), icon: "settings", onSelect: () => openBoardSettingsModal(board2, () => renderBoards(), () => renderBoards()) },
        ]);
        boardsGrid.append(card);
      }
      if (inCollection) {
        const any = boards.some((b) => b.item_count > 0);
        for (const card of boardsGrid.children) if (card.querySelector(".badge:last-child")?.textContent === "0") card.remove();
        organized.hidden = boardsTitle.hidden = feedTitle.hidden = !any;
        return;
      }
      const add = el("button", { class: "new-board-card" }, `${icon("plus")}<span>${window.t("New board")}</span>`);
      add.addEventListener("click", () => openBoardCreateModal(() => renderBoards()));
      boardsGrid.append(add);
    });
    renderProfile();
    void renderBoards();
    void untaggedGrid.reload().then(showUntagged).catch((error) => toast(String(error), "error"));
    applySub(pendingQuery ? "unorganized" : sub);
    const unsubscribe = store.subscribe(renderProfile);
    return {
      setSub: applySub,
      destroy: () => {
        unsubscribe();
        grid.destroy();
        untaggedGrid.destroy();
      }
    };
  }

