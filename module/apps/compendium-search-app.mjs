/**
 * CTS 3.5e SRD — Unified Compendium Search
 *
 * Searches across all visible system, companion-module, and world compendiums
 * using lightweight pack indexes loaded in parallel. Entries are deduplicated
 * in priority order (world -> companion module -> SRD system), so companion
 * modules automatically override matching SRD entries without duplicating them.
 */

import {
  COMPENDIUM_GEAR_TYPES,
  COMPENDIUM_SEARCH_CATEGORIES,
  GEAR_ITEM_TYPES,
  appendWorldSearchEntries,
  collapseWeaponEquipmentDuplicates,
  filterCompendiumSearchEntries,
  getCompendiumSearchIndex,
  invalidateCompendiumPackCache,
} from "../helpers/compendium-packs.mjs";
import { buildCompendiumDragData } from "../helpers/compendium-drag.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

const RESULT_LIMIT = 100;
const DEBOUNCE_MS = 80;

const TYPE_LABELS = {
  spell: "Spell",
  feat: "Feat",
  skill: "Skill",
  class: "Class",
  race: "Race",
  template: "Template",
  feature: "Feature",
  weapon: "Weapon",
  armor: "Armor",
  equipment: "Equipment",
  consumable: "Consumable",
  buff: "Buff",
  attack: "Attack",
  faction: "Faction",
  npc: "Monster",
  character: "Character",
};

/** @type {Array<object> | null} */
let _cachedIndex = null;
/** @type {Promise<Array<object>> | null} */
let _loadingPromise = null;
let _loadGeneration = 0;
let _loadError = false;

function withWorldEntries(entries) {
  const items = appendWorldSearchEntries(entries, game.items ?? [], "Item");
  return collapseWeaponEquipmentDuplicates(appendWorldSearchEntries(items, game.actors ?? [], "Actor"));
}

function localize(key, fallback) {
  try {
    const v = game.i18n?.localize?.(key);
    if (v && v !== key) return v;
  } catch {
    /* ignore */
  }
  return fallback;
}

function escapeHtml(value) {
  const s = String(value ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(s);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTypeBadge(item) {
  const typeKey = String(item.type || "").toLowerCase();
  const base = TYPE_LABELS[typeKey] || (item.documentName === "Actor" ? "Monster" : "Item");
  if (typeKey === "spell" && item.spellLevel !== null && Number.isFinite(item.spellLevel)) {
    return `${base} ${item.spellLevel}`;
  }
  if (item.documentName === "Actor" && item.cr) {
    return `CR ${item.cr}`;
  }
  if (typeKey === "feat" && item.featType && item.featType.toLowerCase() !== "general") {
    return item.featType;
  }
  return base;
}

function defaultIconFor(item) {
  if (item.documentName === "Actor") return "icons/svg/mystery-man.svg";
  switch (String(item.type || "").toLowerCase()) {
    case "spell":
      return "icons/svg/book.svg";
    case "feat":
    case "feature":
      return "icons/svg/aura.svg";
    case "skill":
      return "icons/svg/book.svg";
    case "weapon":
      return "icons/svg/sword.svg";
    case "armor":
      return "icons/svg/shield.svg";
    case "consumable":
      return "icons/svg/potion.svg";
    case "template":
      return "icons/svg/upgrade.svg";
    default:
      return "icons/svg/item-bag.svg";
  }
}

export class CompendiumSearchApp extends BaseApplication {
  /** @type {CompendiumSearchApp | null} */
  static _instance = null;

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-compendium-search",
      classes: ["cts-dnd-35", "cts-compendium-search"],
      template: "systems/cts-dnd-35/templates/apps/compendium-search.hbs",
      width: 640,
      height: 680,
      resizable: true,
    });
  }

  constructor(options = {}) {
    super(options);
    this.query = String(options.query || "");
    this.category = "";
    this.gearType = "all";
    this._applyFilterOptions({ category: options.category, gearType: options.gearType });
    this._debounceTimer = null;
    this._rootEl = null;
  }

  _applyFilterOptions({ category, gearType } = {}) {
    if (category !== undefined) {
      const normalized = String(category || "").toLowerCase();
      if (!normalized || normalized === "all") {
        this.category = "";
      } else if (GEAR_ITEM_TYPES.has(normalized)) {
        this.category = "gear";
        this.gearType = normalized;
      } else {
        this.category = normalized;
      }
    }
    if (gearType !== undefined) {
      const normalizedGear = String(gearType || "all").toLowerCase();
      this.gearType = GEAR_ITEM_TYPES.has(normalizedGear) ? normalizedGear : "all";
    }
  }

  get title() {
    return localize("CTSDND35.CompendiumSearch.Title", "Compendium Search");
  }

  static invalidateCache({ refresh = true } = {}) {
    _loadGeneration += 1;
    _cachedIndex = null;
    _loadingPromise = null;
    _loadError = false;
    invalidateCompendiumPackCache();
    import("../helpers/compendium-races.mjs").then(({ invalidateRegisteredRaces }) => invalidateRegisteredRaces()).catch(() => {});
    const app = this._instance;
    if (refresh && app?.rendered) {
      app._ensureIndexLoaded();
    }
  }

  static async loadIndex({ force = false } = {}) {
    if (force) this.invalidateCache({ refresh: false });
    if (_loadingPromise) return _loadingPromise;
    if (_cachedIndex) return _cachedIndex;

    const gen = _loadGeneration;
    _loadError = false;
    const promise = getCompendiumSearchIndex(game.packs, {
      documentTypes: ["Item", "Actor"],
      includeWorld: true,
      worldItems: game.items ?? [],
      worldActors: game.actors ?? [],
      onProgress: (entries) => {
        if (gen !== _loadGeneration) return;
        _cachedIndex = withWorldEntries(entries);
        const app = this._instance;
        if (app?.rendered) app._updateResults({ preserveScroll: true });
      },
    })
      .then(withWorldEntries)
      .then((entries) => {
        if (gen === _loadGeneration) _cachedIndex = entries;
        return entries;
      })
      .catch((err) => {
        console.warn("CTS 3.5e SRD | Failed to build compendium search index.", err);
        if (gen === _loadGeneration) _loadError = true;
        return [];
      })
      .finally(() => {
        if (_loadingPromise === promise) _loadingPromise = null;
      });
    _loadingPromise = promise;

    return promise;
  }

  static open({ query, category, gearType } = {}) {
    if (!this._instance) {
      this._instance = new CompendiumSearchApp({ query, category, gearType });
    } else {
      if (query !== undefined) this._instance.query = String(query);
      this._instance._applyFilterOptions({ category, gearType });
    }

    const app = this._instance;
    if (app.rendered && app._rootEl) {
      app.bringToTop?.();
      app._syncControlsFromState();
      app._updateResults();
      app._focusInput(true);
    } else {
      app.render(true, { focus: true });
    }
    return app;
  }

  getData() {
    return {
      query: this.query,
      category: this.category,
      gearType: this.gearType,
      showGearTypes: this.category === "gear",
      categories: COMPENDIUM_SEARCH_CATEGORIES.map((c) => ({
        key: c.key,
        label: localize(`CTSDND35.CompendiumSearch.Cat.${c.key}`, c.label),
        active: c.key === this.category,
      })),
      gearTypes: COMPENDIUM_GEAR_TYPES.map((g) => ({
        key: g.key,
        label: localize(`CTSDND35.CompendiumSearch.Gear.${g.key}`, g.label),
        active: g.key === this.gearType,
      })),
      placeholder: localize(
        "CTSDND35.CompendiumSearch.Placeholder",
        "Search spells, feats, skills, classes, items, monsters..."
      ),
      refreshTitle: localize("CTSDND35.CompendiumSearch.Refresh", "Refresh compendium index"),
      loading: !_cachedIndex,
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!(root instanceof HTMLElement)) return;
    this._rootEl = root;

    const input = root.querySelector(".cts-cs-input");
    const clearBtn = root.querySelector(".cts-cs-clear");
    const refreshBtn = root.querySelector(".cts-cs-refresh");
    const listEl = root.querySelector(".cts-cs-results");

    if (input instanceof HTMLInputElement) {
      input.addEventListener("input", () => {
        this.query = input.value;
        this._toggleClearButton();
        clearTimeout(this._debounceTimer);
        this._debounceTimer = setTimeout(() => this._updateResults(), DEBOUNCE_MS);
      });

      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape" && input.value) {
          ev.preventDefault();
          ev.stopPropagation();
          this.query = "";
          input.value = "";
          this._toggleClearButton();
          this._updateResults();
        }
      });
    }

    if (clearBtn instanceof HTMLButtonElement) {
      clearBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        this.query = "";
        if (input instanceof HTMLInputElement) input.value = "";
        this._toggleClearButton();
        this._updateResults();
        this._focusInput(false);
      });
    }

    if (refreshBtn instanceof HTMLButtonElement) {
      refreshBtn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        refreshBtn.disabled = true;
        refreshBtn.classList.add("is-spinning");
        this._renderLoading();
        await CompendiumSearchApp.loadIndex({ force: true });
        refreshBtn.disabled = false;
        refreshBtn.classList.remove("is-spinning");
        this._updateResults();
      });
    }

    root.querySelectorAll(".cts-cs-cat").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        const nextCat = btn.getAttribute("data-category") || "";
        this.category = this.category === nextCat ? "" : nextCat;
        this._syncCategoryButtons();
        this._updateResults();
      });
    });

    root.querySelectorAll(".cts-cs-subcat").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        const nextType = btn.getAttribute("data-gear-type") || "all";
        this.gearType = GEAR_ITEM_TYPES.has(nextType) ? nextType : "all";
        this._syncCategoryButtons();
        this._updateResults();
      });
    });

    if (listEl instanceof HTMLElement) {
      let draggedRow = false;
      listEl.addEventListener("click", async (ev) => {
        if (draggedRow) {
          draggedRow = false;
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        const row = ev.target instanceof Element ? ev.target.closest(".cts-cs-row") : null;
        if (!(row instanceof HTMLElement)) return;
        const uuid = row.getAttribute("data-uuid");
        if (!uuid) return;
        ev.preventDefault();
        try {
          const doc = await fromUuid(uuid);
          doc?.sheet?.render(true);
        } catch (err) {
          console.warn(`CTS 3.5e SRD | Unable to open compendium document ${uuid}.`, err);
        }
      });

      listEl.addEventListener("dragstart", (ev) => {
        const row = ev.target instanceof Element ? ev.target.closest(".cts-cs-row") : null;
        if (!(row instanceof HTMLElement) || !ev.dataTransfer) return;
        const dragData = buildCompendiumDragData({
          uuid: row.getAttribute("data-uuid"),
          documentName: row.getAttribute("data-document-name") || "Item",
        });
        if (!dragData) return;
        draggedRow = true;
        row.classList.add("is-dragging");
        try {
          ev.dataTransfer.effectAllowed = "copy";
        } catch {
          /* ignore */
        }
        const payload = JSON.stringify(dragData);
        ev.dataTransfer.setData("text/plain", payload);
        try {
          ev.dataTransfer.setData("application/json", payload);
        } catch {
          /* some browsers only allow text/plain */
        }
        const img = row.querySelector(".cts-cs-img");
        if (img instanceof HTMLImageElement && ev.dataTransfer.setDragImage) {
          try {
            ev.dataTransfer.setDragImage(img, 12, 12);
          } catch {
            /* ignore */
          }
        }
      });

      listEl.addEventListener("dragend", (ev) => {
        const row = ev.target instanceof Element ? ev.target.closest(".cts-cs-row") : null;
        row?.classList.remove("is-dragging");
        window.setTimeout(() => {
          draggedRow = false;
        }, 0);
      });
    }

    this._toggleClearButton();
    this._focusInput(Boolean(this.query));

    if (_cachedIndex) this._updateResults();
    else this._renderLoading();
    if (!_cachedIndex || _loadingPromise) this._ensureIndexLoaded();
  }

  _ensureIndexLoaded() {
    const gen = _loadGeneration;
    return CompendiumSearchApp.loadIndex().then(() => {
      if (!this.rendered || gen !== _loadGeneration) return;
      this._updateResults({ preserveScroll: true });
    });
  }

  async close(options) {
    clearTimeout(this._debounceTimer);
    this._rootEl = null;
    if (CompendiumSearchApp._instance === this) CompendiumSearchApp._instance = null;
    return super.close(options);
  }

  _syncCategoryButtons() {
    const root = this._rootEl;
    if (!root) return;
    root.querySelectorAll(".cts-cs-cat").forEach((el) => {
      const isActive = el.getAttribute("data-category") === this.category;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-selected", String(isActive));
    });
    const subBar = root.querySelector(".cts-cs-subcategories");
    if (subBar instanceof HTMLElement) {
      subBar.hidden = this.category !== "gear";
    }
    root.querySelectorAll(".cts-cs-subcat").forEach((el) => {
      const isActive = el.getAttribute("data-gear-type") === this.gearType;
      el.classList.toggle("active", isActive);
      el.setAttribute("aria-selected", String(isActive));
    });
  }

  _syncControlsFromState() {
    const root = this._rootEl;
    if (!root) return;
    const input = root.querySelector(".cts-cs-input");
    if (input instanceof HTMLInputElement && input.value !== this.query) {
      input.value = this.query;
    }
    this._syncCategoryButtons();
    this._toggleClearButton();
  }

  _toggleClearButton() {
    const btn = this._rootEl?.querySelector(".cts-cs-clear");
    if (btn instanceof HTMLElement) {
      btn.hidden = !this.query.length;
    }
  }

  _focusInput(select) {
    queueMicrotask(() => {
      const input = this._rootEl?.querySelector(".cts-cs-input");
      if (!(input instanceof HTMLInputElement)) return;
      input.focus();
      if (select && input.value) input.select();
    });
  }

  _renderLoading() {
    const listEl = this._rootEl?.querySelector(".cts-cs-results");
    const statusEl = this._rootEl?.querySelector(".cts-cs-status");
    if (listEl) {
      listEl.innerHTML = `<li class="cts-cs-empty"><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> ${escapeHtml(
        localize("CTSDND35.CompendiumSearch.Loading", "Indexing compendiums...")
      )}</li>`;
    }
    if (statusEl) statusEl.textContent = "";
  }

  _updateResults({ preserveScroll = false } = {}) {
    const listEl = this._rootEl?.querySelector(".cts-cs-results");
    const statusEl = this._rootEl?.querySelector(".cts-cs-status");
    if (!listEl) return;

    if (!_cachedIndex) {
      if (_loadError) {
        listEl.innerHTML = `<li class="cts-cs-empty">Failed to index compendiums. Click Refresh to try again.</li>`;
        if (statusEl) statusEl.textContent = "Index error";
        return;
      }
      this._renderLoading();
      return;
    }

    const progress = _loadingPromise ? " · Updating index…" : "";
    const trimmed = this.query.trim();
    if (!trimmed && !this.category) {
      listEl.innerHTML = `<li class="cts-cs-empty">${escapeHtml(
        localize(
          "CTSDND35.CompendiumSearch.Prompt",
          "Type a name above to search, or pick a category. Click a result to open it, or drag it onto a sheet or scene."
        )
      )}</li>`;
      if (statusEl) {
        statusEl.textContent = `${_cachedIndex.length.toLocaleString()} entries indexed${progress}`;
      }
      return;
    }

    const { items, total, truncated } = filterCompendiumSearchEntries(_cachedIndex, {
      query: trimmed,
      category: this.category || "all",
      gearType: this.category === "gear" ? this.gearType : "all",
      limit: RESULT_LIMIT,
    });

    const scrollTop = preserveScroll ? listEl.scrollTop : 0;
    if (!items.length) {
      listEl.innerHTML = `<li class="cts-cs-empty">${escapeHtml(
        localize("CTSDND35.CompendiumSearch.NoResults", "No matching entries found.")
      )}</li>`;
    } else {
      listEl.innerHTML = items
        .map((item) => {
          const img = escapeHtml(item.img || defaultIconFor(item));
          const name = escapeHtml(item.name);
          const badge = escapeHtml(formatTypeBadge(item));
          const source = item.source ? `<span class="cts-cs-source" title="${escapeHtml(item.packLabel)}">${escapeHtml(item.source)}</span>` : "";
          const uuid = escapeHtml(item.uuid);
          const docName = escapeHtml(item.documentName);
          return (
            `<li class="cts-cs-row" draggable="true" data-uuid="${uuid}" data-document-name="${docName}" data-item-type="${escapeHtml(item.type)}">` +
            `<img class="cts-cs-img" src="${img}" alt="" loading="lazy" draggable="false" />` +
            `<span class="cts-cs-name">${name}</span>` +
            `<span class="cts-cs-meta"><span class="cts-cs-type">${badge}</span>${source}</span>` +
            `</li>`
          );
        })
        .join("");
      listEl.scrollTop = scrollTop;
    }

    if (statusEl) {
      if (truncated) {
        statusEl.textContent = `Showing ${items.length} of ${total.toLocaleString()} matches — narrow your search to see more`;
      } else {
        statusEl.textContent = `${total.toLocaleString()} ${total === 1 ? "match" : "matches"}`;
      }
      statusEl.textContent += progress;
    }
  }
}
