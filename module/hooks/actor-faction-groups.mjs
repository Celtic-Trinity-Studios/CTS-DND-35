/**
 * Actor sidebar: filter by faction labels (faction items + legacy data).
 * Keeps actor groups string in sync with embedded faction items.
 */

import { actorFactionFilterTokens, syncActorGroupsFromFactionItems } from "../utils/faction-groups.mjs";
import { getItemAndActorFromHookArgs, getUpdateItemHookContext } from "../utils/item-hook-args.mjs";
import { isFactionBulkPushActive } from "../utils/faction-bulk-push-guard.mjs";
import { propagateFactionSnapshotToAllActors, redrawOpenFactionSheets } from "../utils/faction-propagation.mjs";
import { actorHasRelationFaction, FACTION_RELATIONS_FLAG, FACTION_RELATIONS_SCOPE, isLegacyRelationRow } from "../utils/faction-relations.mjs";

/** Drop stand-in race rows once faction relations handle the same prices. */
async function _clearLegacyRelationRows() {
  const gm = game.users?.activeGM ?? game.user;
  if (!game.user?.isGM || gm?.id !== game.user.id) return;
  const updates = [];
  for (const actor of game.actors ?? []) {
    const rows = actor.system?.details?.raceModsSelling;
    if (!Array.isArray(rows) || !rows.some(isLegacyRelationRow) || !actorHasRelationFaction(actor)) continue;
    updates.push({ _id: actor.id, "system.details.raceModsSelling": rows.filter((r) => !isLegacyRelationRow(r)) });
  }
  if (updates.length) await Actor.implementation.updateDocuments(updates);
}

const _previousFactionNameByUuid = new Map();
let _factionRedrawScheduled = false;

function _scheduleFactionSheetsRedraw() {
  if (_factionRedrawScheduled) return;
  _factionRedrawScheduled = true;
  queueMicrotask(async () => {
    _factionRedrawScheduled = false;
    await redrawOpenFactionSheets();
  });
}

const STORAGE_KEY_BASE = "cts-dnd-35.actorGroupDirectoryFilter";
/** @type {WeakMap<HTMLSelectElement, HTMLElement>} */
const directoryRootByFilterSelect = new WeakMap();

/** @param {HTMLSelectElement} sel */
function _storageKeyForSelect(sel) {
  return sel.dataset.ctsFilterStorageKey || STORAGE_KEY_BASE;
}

function _rootEl(html) {
  if (!html) return null;
  if (html.jquery && html[0]) return html[0];
  if (html instanceof HTMLElement) return html;
  return null;
}

function _collectUsedGroups() {
  const set = new Set();
  for (const a of game.actors ?? []) {
    for (const t of actorFactionFilterTokens(a)) set.add(t);
  }
  return [...set].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function _presetLines() {
  const raw = game.settings?.get?.("cts-dnd-35", "factionGroupPresets") ?? "";
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function _allFilterOptions() {
  const used = _collectUsedGroups();
  const presets = _presetLines();
  const merged = new Set([...presets, ...used]);
  return [...merged].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function _actorMatchesFilter(actor, filterToken) {
  if (!filterToken) return true;
  const tokens = actorFactionFilterTokens(actor);
  const want = filterToken.trim().toLowerCase();
  return tokens.some((g) => g.toLowerCase() === want);
}

function _actorTypeConstraintForRoot(htmlRoot) {
  const fromRoot = htmlRoot?.dataset?.ctsDirectoryActorType;
  if (fromRoot) return fromRoot;
  return htmlRoot?.querySelector(".cts-actor-group-toolbar")?.dataset?.ctsActorType || "";
}

function applyDirectoryGroupFilter(htmlRoot, filterToken) {
  const list = htmlRoot.querySelector(".directory-list");
  if (!list) return;
  const typeWant = _actorTypeConstraintForRoot(htmlRoot);
  for (const li of list.querySelectorAll(
    "li.directory-item[data-entry-id], li.directory-item[data-document-id]",
  )) {
    const id = li.dataset.entryId ?? li.dataset.documentId;
    const actor = game.actors?.get(id);
    if (!actor) continue;
    const typeOk = !typeWant || actor.type === typeWant;
    const show = typeOk && _actorMatchesFilter(actor, filterToken);
    li.style.display = show ? "" : "none";
    const tokens = actorFactionFilterTokens(actor);
    li.dataset.ctsGroups = tokens.join("|");
    li.title = tokens.length ? `${game.i18n.localize("CTSDND35.Groups")}: ${tokens.join(", ")}` : "";
  }
}

/** Re-run actor row visibility (faction filter + optional actor type from directory root). */
export function applyActorFactionDirectoryVisualFilter(htmlRoot, filterToken = "") {
  applyDirectoryGroupFilter(htmlRoot, filterToken);
}

function _repopulateFilterSelect(sel, htmlRoot) {
  const cur = sel.value;
  sel.replaceChildren();
  const optAll = document.createElement("option");
  optAll.value = "";
  optAll.textContent = game.i18n.localize("CTSDND35.GroupFilterAll");
  sel.appendChild(optAll);
  for (const name of _allFilterOptions()) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    sel.appendChild(o);
  }
  const saved = sessionStorage.getItem(_storageKeyForSelect(sel)) ?? "";
  const opts = _allFilterOptions();
  const pick = opts.includes(cur) ? cur : opts.includes(saved) ? saved : "";
  if (pick && [...sel.options].some((o) => o.value === pick)) sel.value = pick;
  else sel.value = "";
  applyDirectoryGroupFilter(htmlRoot, sel.value);
}

function _refreshAllDirectoryGroupFilters() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".cts-actor-group-toolbar select.cts-actor-group-filter").forEach((sel) => {
    const htmlRoot = directoryRootByFilterSelect.get(sel) ?? sel.closest(".directory-sidebar") ?? sel.closest("#actors");
    if (htmlRoot) _repopulateFilterSelect(sel, htmlRoot);
  });
}

/** Call after bulk faction / actor updates so sidebar group filters stay accurate. */
export function refreshActorDirectoryFactionFilters() {
  _refreshAllDirectoryGroupFilters();
}

/**
 * @param {HTMLElement} htmlRoot
 * @param {{ storageKeySuffix?: string; actorTypeConstraint?: string }} [options]
 */
function _injectDirectoryToolbar(htmlRoot, options = {}) {
  const header = htmlRoot.querySelector(".directory-header");
  if (!header || htmlRoot.querySelector(".cts-actor-group-toolbar")) return;

  const wrap = document.createElement("div");
  wrap.className = "cts-actor-group-toolbar flexrow";
  if (options.actorTypeConstraint) wrap.dataset.ctsActorType = options.actorTypeConstraint;
  wrap.innerHTML = `
    <label class="cts-actor-group-filter-label flexrow">
      <span class="cts-actor-group-filter-title">${game.i18n.localize("CTSDND35.GroupFilter")}</span>
      <select class="cts-actor-group-filter" title="${game.i18n.localize("CTSDND35.GroupFilterHint")}">
        <option value="">${game.i18n.localize("CTSDND35.GroupFilterAll")}</option>
      </select>
    </label>`;
  header.insertAdjacentElement("afterend", wrap);

  const sel = wrap.querySelector("select.cts-actor-group-filter");
  directoryRootByFilterSelect.set(sel, htmlRoot);
  const storageKey = options.storageKeySuffix ? `${STORAGE_KEY_BASE}.${options.storageKeySuffix}` : STORAGE_KEY_BASE;
  sel.dataset.ctsFilterStorageKey = storageKey;

  _repopulateFilterSelect(sel, htmlRoot);

  sel.addEventListener("change", () => {
    sessionStorage.setItem(_storageKeyForSelect(sel), sel.value);
    applyDirectoryGroupFilter(htmlRoot, sel.value);
  });
}

/**
 * @param {HTMLElement} htmlRoot
 * @param {{ storageKeySuffix?: string; actorTypeConstraint?: string }} [options]
 */
export function injectActorFactionDirectoryToolbar(htmlRoot, options = {}) {
  _injectDirectoryToolbar(htmlRoot, options);
}

function _scheduleFactionGroupSync(actor) {
  if (!actor) return;
  queueMicrotask(async () => {
    try {
      await syncActorGroupsFromFactionItems(actor);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not sync faction groups:", err);
    }
    _refreshAllDirectoryGroupFilters();
  });
}

export function registerActorFactionGroupHooks() {
  game.settings.register("cts-dnd-35", "factionGroupPresets", {
    name: game.i18n.localize("CTSDND35.FactionPresetsName"),
    hint: game.i18n.localize("CTSDND35.FactionPresetsHint"),
    scope: "world",
    config: true,
    type: String,
    default: ["Party", "Allies", "Neutral", "Hostiles"].join("\n"),
  });

  Hooks.once("ready", () => {
    _clearLegacyRelationRows().catch((err) => console.warn("CTS 3.5e SRD | Could not clear old race relation rows:", err));
  });

  Hooks.on("renderActorDirectory", (app, html) => {
    const root = app?.element ?? _rootEl(html);
    if (!root) return;
    _injectDirectoryToolbar(root);
  });

  Hooks.on("updateActor", () => {
    queueMicrotask(() => _refreshAllDirectoryGroupFilters());
  });

  Hooks.on("deleteActor", () => {
    queueMicrotask(() => _refreshAllDirectoryGroupFilters());
  });

  Hooks.on("preUpdateItem", (...args) => {
    const { item } = getItemAndActorFromHookArgs(args[0], args[1]);
    if (item?.type === "faction" && item.uuid) {
      _previousFactionNameByUuid.set(item.uuid, item.name ?? "");
    }
  });

  Hooks.on("createItem", (...args) => {
    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    const { item, actor } = getItemAndActorFromHookArgs(args[0], args[1]);
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    if (item?.type !== "faction") return;
    _scheduleFactionSheetsRedraw();
    if (!owner) return;
    if (userId && userId !== game.user?.id) return;
    if (owner.isOwner || game.user?.isGM) _scheduleFactionGroupSync(owner);
  });

  Hooks.on("updateItem", (...args) => {
    const { item, actor, changed } = getUpdateItemHookContext(args[0], args[1], args[2]);
    const previousName = item?.uuid ? _previousFactionNameByUuid.get(item.uuid) : undefined;
    if (item?.uuid) _previousFactionNameByUuid.delete(item.uuid);
    if (isFactionBulkPushActive()) return;
    if (item?.type !== "faction") return;

    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    const isInitiator = !userId || userId === game.user?.id;
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    const c = changed ?? {};
    if (c.flags?.[FACTION_RELATIONS_SCOPE]?.[FACTION_RELATIONS_FLAG]) _scheduleFactionSheetsRedraw();
    const factionFieldChanged = "name" in c || "img" in c || "system" in c;
    if (!factionFieldChanged) return;

    if (!owner) {
      // World faction updated: redraw open sheets & merchant shops on every client immediately,
      // and persist matching embedded copies across all world actors & unlinked tokens from the initiating GM.
      _scheduleFactionSheetsRedraw();
      if (isInitiator && game.user?.isGM) {
        queueMicrotask(async () => {
          try {
            await propagateFactionSnapshotToAllActors(
              item,
              { name: item.name, img: item.img, system: item.system },
              { skipMasterUpdate: true, previousName }
            );
          } catch (err) {
            console.warn("CTS 3.5e SRD | Could not propagate world faction update:", err);
          }
          _scheduleFactionSheetsRedraw();
        });
      }
      return;
    }

    if (isInitiator && (owner.isOwner || game.user?.isGM)) {
      _scheduleFactionGroupSync(owner);
      if (game.user?.isGM) {
        queueMicrotask(async () => {
          try {
            await propagateFactionSnapshotToAllActors(
              item,
              { name: item.name, img: item.img, system: item.system },
              { skipMasterUpdate: true, previousName }
            );
          } catch (err) {
            console.warn("CTS 3.5e SRD | Could not propagate embedded faction update:", err);
          }
          _scheduleFactionSheetsRedraw();
        });
      }
    }
  });

  Hooks.on("deleteItem", (...args) => {
    const userId = typeof args.at(-1) === "string" ? args.at(-1) : null;
    const { item, actor } = getItemAndActorFromHookArgs(args[0], args[1]);
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    if (item?.type !== "faction") return;
    _scheduleFactionSheetsRedraw();
    if (!owner) return;
    if (userId && userId !== game.user?.id) return;
    if (owner.isOwner || game.user?.isGM) _scheduleFactionGroupSync(owner);
  });
}
