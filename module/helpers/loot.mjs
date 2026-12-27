/**
 * Pure loot container helpers for dead actors (NPCs & Characters).
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

export const LOOT_FLAG_SCOPE = "cts-dnd-35";
export const LOOT_FLAG_KEY = "lootable";
export const LOOT_FROM_DEATH_KEY = "lootableFromDeath";
export const RIGHT_CLICK_DRAG_THRESHOLD_PX = 8;

/** Item document types that represent physical, lootable gear. */
export const LOOTABLE_ITEM_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

/** Item types that can safely stack together when transferred to a looter. */
const STACKABLE_ITEM_TYPES = new Set(["equipment", "consumable"]);

const TYPE_SORT_ORDER = Object.freeze({
  weapon: 0,
  armor: 1,
  equipment: 2,
  consumable: 3,
});

const COIN_KEYS = Object.freeze(["pp", "gp", "sp", "cp"]);

function _truthy(val) {
  return val === true || val === "true";
}

/**
 * Return true if the actor is currently Dead (via status condition or active effect status).
 * @param {object} actor
 * @returns {boolean}
 */
export function isActorDead(actor) {
  if (!actor) return false;
  if (_truthy(actor.system?.details?.status?.conditions?.dead)) return true;
  if (actor.statuses && typeof actor.statuses.has === "function" && actor.statuses.has("dead")) {
    return true;
  }
  return false;
}

/**
 * Return true if the actor should be treated as a lootable container.
 * Dead characters and NPCs are automatically lootable; a GM can also set the flag explicitly.
 * @param {object} actor
 * @returns {boolean}
 */
export function isActorLootable(actor) {
  if (!actor) return false;
  if (actor.type && actor.type !== "npc" && actor.type !== "character") return false;
  if (isActorDead(actor)) return true;
  const flag =
    typeof actor.getFlag === "function"
      ? actor.getFlag(LOOT_FLAG_SCOPE, LOOT_FLAG_KEY)
      : actor.flags?.[LOOT_FLAG_SCOPE]?.[LOOT_FLAG_KEY];
  return _truthy(flag);
}

/**
 * Return true if an embedded item can be looted from a corpse.
 * Excludes natural/unarmed weapons, non-physical items (spells, feats, classes, attacks, buffs),
 * and items explicitly flagged `nonLootable`.
 * @param {object} item
 * @returns {boolean}
 */
export function isItemLootable(item) {
  if (!item || !LOOTABLE_ITEM_TYPES.has(item.type)) return false;
  if (item.type === "weapon") {
    const wt = String(item.system?.weaponType || "").toLowerCase();
    if (wt === "natural" || wt === "unarmed") return false;
    if (_truthy(item.system?.natural)) return false;
  }
  const nonLootable =
    typeof item.getFlag === "function"
      ? item.getFlag(LOOT_FLAG_SCOPE, "nonLootable")
      : item.flags?.[LOOT_FLAG_SCOPE]?.nonLootable;
  if (_truthy(nonLootable)) return false;
  return true;
}

/**
 * Collect sorted display rows for all lootable items on an actor.
 * @param {object} actor
 * @returns {Array<object>}
 */
export function getLootableItems(actor) {
  const rows = [];
  const containerNames = new Map(
    [...(actor?.items ?? [])].map((item) => [String(item.id ?? item._id), String(item.name || "")]),
  );
  for (const item of actor?.items ?? []) {
    if (!isItemLootable(item)) continue;
    const rawQty = item.system?.quantity;
    const qty = rawQty === undefined || rawQty === null || rawQty === "" ? 1 : Math.floor(Number(rawQty));
    if (!Number.isFinite(qty) || qty <= 0) continue;
    const weight = Math.max(0, Number(item.system?.weight) || 0);
    const price = Math.max(0, Number(item.system?.price) || 0);
    rows.push({
      id: item.id ?? item._id,
      name: String(item.name || "Unnamed Item"),
      img: item.img || "icons/svg/item-bag.svg",
      type: item.type,
      typeLabel:
        item.type === "weapon"
          ? "Weapon"
          : item.type === "armor"
            ? "Armor"
            : item.type === "consumable"
              ? "Consumable"
              : "Equipment",
      quantity: qty,
      multi: qty > 1,
      weight,
      totalWeight: Math.round(weight * qty * 100) / 100,
      price,
      equipped: _truthy(item.system?.equipped),
      containerId: String(item.system?.containerId || "").trim(),
      containerName: containerNames.get(String(item.system?.containerId || "").trim()) || "",
    });
  }
  rows.sort((a, b) => {
    const ta = TYPE_SORT_ORDER[a.type] ?? 99;
    const tb = TYPE_SORT_ORDER[b.type] ?? 99;
    if (ta !== tb) return ta - tb;
    return a.name.localeCompare(b.name);
  });
  return rows;
}

/**
 * Read sanitized coin counts from an actor's currency object.
 * @param {object} actor
 * @returns {{ pp: number, gp: number, sp: number, cp: number, totalCp: number }}
 */
export function getLootableCurrency(actor) {
  const raw = actor?.system?.currency ?? {};
  const pp = Math.max(0, Math.floor(Number(raw.pp) || 0));
  const gp = Math.max(0, Math.floor(Number(raw.gp) || 0));
  const sp = Math.max(0, Math.floor(Number(raw.sp) || 0));
  const cp = Math.max(0, Math.floor(Number(raw.cp) || 0));
  const totalCp = cp + sp * 10 + gp * 100 + pp * 1000;
  return { pp, gp, sp, cp, totalCp };
}

/**
 * Return true if a lootable actor has neither lootable items nor coins remaining.
 * @param {object} actor
 * @returns {boolean}
 */
export function isLootEmpty(actor) {
  if (getLootableCurrency(actor).totalCp > 0) return false;
  return getLootableItems(actor).length === 0;
}

/**
 * Clamp a requested transfer quantity to `[1, available]`.
 * @param {number} requested
 * @param {number} available
 * @returns {number}
 */
export function clampTransferQuantity(requested, available) {
  const max = Math.floor(Number(available));
  if (!Number.isFinite(max) || max <= 0) return 0;
  const req = Math.floor(Number(requested) || 1);
  return Math.min(Math.max(req, 1), max);
}

/**
 * Build a clean plain-object copy of an item ready to be embedded on the receiving actor.
 * Unequips gear so looted armor/weapons don't auto-equip on the looter.
 * @param {object} itemObj
 * @param {number} quantity
 * @returns {object}
 */
export function buildTransferredItemData(itemObj, quantity) {
  const clone = structuredClone(itemObj ?? {});
  delete clone._id;
  clone.system = clone.system && typeof clone.system === "object" ? clone.system : {};
  clone.system.quantity = Math.max(1, Math.floor(Number(quantity) || 1));
  clone.system.containerId = "";
  if ("equipped" in clone.system || clone.type === "armor" || clone.type === "weapon") {
    clone.system.equipped = false;
  }
  if (Array.isArray(clone.effects)) {
    clone.effects = [];
  }
  return clone;
}

/**
 * Find an existing item on the destination actor that can be stacked with `sourceItem`.
 * Only merges stackable gear (`equipment`, `consumable`) with identical type, name, price, and weight.
 * @param {Iterable<object>} targetItems
 * @param {object} sourceItem
 * @returns {object | null}
 */
export function findStackableTargetItem(targetItems, sourceItem) {
  if (!sourceItem || !STACKABLE_ITEM_TYPES.has(sourceItem.type)) return null;
  const srcName = String(sourceItem.name || "").trim().toLowerCase();
  const srcPrice = Number(sourceItem.system?.price) || 0;
  const srcWeight = Number(sourceItem.system?.weight) || 0;
  const srcContainer = String(sourceItem.system?.containerId || "").trim();
  for (const item of targetItems ?? []) {
    if (item.type !== sourceItem.type) continue;
    if (String(item.name || "").trim().toLowerCase() !== srcName) continue;
    if ((Number(item.system?.price) || 0) !== srcPrice) continue;
    if ((Number(item.system?.weight) || 0) !== srcWeight) continue;
    if (String(item.system?.containerId || "").trim() !== srcContainer) continue;
    if (_truthy(item.system?.equipped)) continue;
    return item;
  }
  return null;
}

/**
 * Compute exact coin transfer (no automatic denomination conversion).
 * @param {{ pp?: number, gp?: number, sp?: number, cp?: number }} sourceCurrency
 * @param {{ pp?: number, gp?: number, sp?: number, cp?: number }} requestedCurrency
 * @returns {{ transfer: { pp: number, gp: number, sp: number, cp: number }, nextSource: { pp: number, gp: number, sp: number, cp: number }, any: boolean }}
 */
export function computeCurrencyTransfer(sourceCurrency = {}, requestedCurrency = {}) {
  const transfer = { pp: 0, gp: 0, sp: 0, cp: 0 };
  const nextSource = { pp: 0, gp: 0, sp: 0, cp: 0 };
  let any = false;
  for (const key of COIN_KEYS) {
    const avail = Math.max(0, Math.floor(Number(sourceCurrency?.[key]) || 0));
    const req = Math.max(0, Math.floor(Number(requestedCurrency?.[key]) || 0));
    const take = Math.min(avail, req);
    transfer[key] = take;
    nextSource[key] = avail - take;
    if (take > 0) any = true;
  }
  return { transfer, nextSource, any };
}

/**
 * Add transferred coins directly into a wallet without forcing denomination conversion.
 * @param {{ pp?: number, gp?: number, sp?: number, cp?: number }} targetCurrency
 * @param {{ pp?: number, gp?: number, sp?: number, cp?: number }} transfer
 * @returns {{ pp: number, gp: number, sp: number, cp: number }}
 */
export function addCurrencyToWallet(targetCurrency = {}, transfer = {}) {
  const out = { pp: 0, gp: 0, sp: 0, cp: 0 };
  for (const key of COIN_KEYS) {
    out[key] =
      Math.max(0, Math.floor(Number(targetCurrency?.[key]) || 0)) +
      Math.max(0, Math.floor(Number(transfer?.[key]) || 0));
  }
  return out;
}

/**
 * Return true if two client-space pointer positions are close enough to count as a click
 * rather than a drag (e.g. right-click canvas panning).
 * @param {{ x: number, y: number } | null} start
 * @param {{ x: number, y: number } | null} end
 * @param {number} [maxDistancePx]
 * @returns {boolean}
 */
export function isWithinClickDragThreshold(start, end, maxDistancePx = RIGHT_CLICK_DRAG_THRESHOLD_PX) {
  if (!start || !end) return false;
  const dx = Number(end.x) - Number(start.x);
  const dy = Number(end.y) - Number(start.y);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  return Math.hypot(dx, dy) <= maxDistancePx;
}

/**
 * Find the topmost visible, unowned, lootable token at a canvas-space point.
 * Returns `null` if an owned token covers the point above any lootable corpse so
 * normal owner interactions (e.g. opening the Token HUD or sheet) are not shadowed.
 * @param {Array<object>} [tokens]
 * @param {{ x: number, y: number } | null} point
 * @returns {object | null}
 */
export function findUnownedLootableTokenAt(tokens, point) {
  if (!Array.isArray(tokens) || !point) return null;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i];
    if (!token?.visible) continue;
    const b = token.bounds;
    if (!b) continue;
    if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) continue;
    const actor = token.actor;
    if (token.isOwner || actor?.isOwner) return null;
    if (actor && isActorLootable(actor)) return token;
  }
  return null;
}
