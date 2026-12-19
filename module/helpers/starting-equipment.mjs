/**
 * Starting-equipment merchant helpers for character creation.
 * Pure functions so wizard shopping can be unit-tested without Foundry.
 */

import { gpToCp } from "../utils/currency.mjs";

export const STARTING_GEAR_TYPES = Object.freeze(["weapon", "armor", "equipment", "consumable"]);

export const STARTING_GEAR_TYPE_LABELS = Object.freeze({
  weapon: "Weapon",
  armor: "Armor",
  equipment: "Gear",
  consumable: "Consumable",
});

export const STARTING_GEAR_MAX_QTY = 999;

function stripHtml(value) {
  return String(value || "").replace(/<[^>]+>/g, " ");
}

/**
 * Enhancement-only magic abilities are packed with fake gp prices such as `6`
 * from `+6 bonus`. Those are not buyable starting gear.
 * @param {string} description
 * @returns {boolean}
 */
export function isEnhancementBonusPrice(description) {
  const text = stripHtml(description).replace(/\s+/g, " ");
  if (!text) return false;
  const market = text.match(/market\s*price\s*:?\s*([^.;]+)/i);
  if (market) {
    const priceText = market[1];
    return /\+\s*\d+/.test(priceText) && !/\d[\d,]*\s*gp\b/i.test(priceText);
  }
  return /\+\s*\d+\s*bonus\b/i.test(text) && !/\d[\d,]*\s*gp\b/i.test(text);
}

/**
 * @param {object} item
 * @returns {number}
 */
export function gearPriceGp(item) {
  const n = Number(item?.price ?? item?.system?.price);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * @param {object} item
 * @returns {number}
 */
export function gearPriceCp(item) {
  return gpToCp(gearPriceGp(item));
}

/**
 * Return true if this catalog row can be sold in the starting-equipment merchant.
 * @param {object} item
 * @returns {boolean}
 */
export function isStartingGearItem(item) {
  if (!item) return false;
  const type = String(item.type || "").trim().toLowerCase();
  if (!STARTING_GEAR_TYPES.includes(type)) return false;
  const equipmentType = String(item.equipmentType ?? item.system?.equipmentType ?? "")
    .trim()
    .toLowerCase();
  if (equipmentType === "service") return false;
  const description = item.description ?? item.system?.description ?? "";
  if (isEnhancementBonusPrice(typeof description === "string" ? description : description?.value || "")) {
    return false;
  }
  return gearPriceCp(item) > 0;
}

/**
 * @param {number} gp
 * @returns {number}
 */
export function gpAmountToCp(gp) {
  return gpToCp(gp);
}

/**
 * @param {Array<{ uuid?: string, qty?: number }>} purchases
 * @param {Map<string, object>|Record<string, object>} catalogByUuid
 * @returns {number}
 */
export function cartTotalCp(purchases, catalogByUuid) {
  const lookup = catalogByUuid instanceof Map
    ? (uuid) => catalogByUuid.get(uuid)
    : (uuid) => catalogByUuid?.[uuid];
  let total = 0;
  for (const line of Array.isArray(purchases) ? purchases : []) {
    const item = lookup(line?.uuid);
    if (!item) continue;
    const qty = clampPurchaseQty(line?.qty);
    total += gearPriceCp(item) * qty;
  }
  return total;
}

/**
 * @param {number} qty
 * @returns {number}
 */
export function clampPurchaseQty(qty) {
  const n = Math.floor(Number(qty) || 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(STARTING_GEAR_MAX_QTY, n);
}

/**
 * @param {number} budgetCp
 * @param {Array<{ uuid?: string, qty?: number }>} purchases
 * @param {Map<string, object>|Record<string, object>} catalogByUuid
 * @returns {{ spentCp: number, remainingCp: number, overspent: boolean }}
 */
export function remainingBudgetCp(budgetCp, purchases, catalogByUuid) {
  const budget = Math.max(0, Math.floor(Number(budgetCp) || 0));
  const spentCp = cartTotalCp(purchases, catalogByUuid);
  const remainingCp = budget - spentCp;
  return {
    spentCp,
    remainingCp,
    overspent: remainingCp < 0,
  };
}

/**
 * @param {object} item
 * @param {number} remainingCp
 * @param {number} [qty=1]
 * @returns {boolean}
 */
export function canAffordGear(item, remainingCp, qty = 1) {
  const want = clampPurchaseQty(qty);
  if (!want) return false;
  const price = gearPriceCp(item);
  if (price <= 0) return false;
  return price * want <= Math.max(0, Math.floor(Number(remainingCp) || 0));
}

/**
 * @param {object} item
 * @param {number} remainingCp
 * @returns {number}
 */
export function maxAffordableQty(item, remainingCp) {
  const price = gearPriceCp(item);
  if (price <= 0) return 0;
  const remain = Math.max(0, Math.floor(Number(remainingCp) || 0));
  return Math.min(STARTING_GEAR_MAX_QTY, Math.floor(remain / price));
}

/**
 * Keep only items the buyer can currently afford (at least 1 unit).
 * @param {Array<object>} items
 * @param {number} remainingCp
 * @returns {Array<object>}
 */
export function filterAffordableGear(items, remainingCp) {
  return (Array.isArray(items) ? items : []).filter((item) => canAffordGear(item, remainingCp, 1));
}

/**
 * Filter, search, and sort merchant catalog rows. Affordability is applied first
 * so the list never shows gear the character cannot buy.
 * @param {Array<object>} items
 * @param {object} [options]
 * @param {number} [options.remainingCp=0]
 * @param {string} [options.search=""]
 * @param {string} [options.typeFilter="all"]
 * @param {string} [options.sort="name"]
 * @returns {Array<object>}
 */
export function organizeStartingGear(items, {
  remainingCp = 0,
  search = "",
  typeFilter = "all",
  sort = "name",
} = {}) {
  const query = String(search || "").trim().toLowerCase();
  const type = String(typeFilter || "all").trim().toLowerCase();
  let list = filterAffordableGear(items, remainingCp).filter((item) => {
    if (type !== "all" && String(item.type || "").toLowerCase() !== type) return false;
    if (!query) return true;
    const hay = `${item.name || ""} ${item.typeLabel || ""} ${item.source || ""}`.toLowerCase();
    return hay.includes(query);
  });
  const sortKey = String(sort || "name");
  list = list.slice().sort((a, b) => {
    if (sortKey === "price") {
      const diff = gearPriceCp(a) - gearPriceCp(b);
      if (diff) return diff;
    } else if (sortKey === "price-desc") {
      const diff = gearPriceCp(b) - gearPriceCp(a);
      if (diff) return diff;
    } else if (sortKey === "type") {
      const diff = String(a.typeLabel || a.type || "").localeCompare(String(b.typeLabel || b.type || ""));
      if (diff) return diff;
    }
    return String(a.name || "").localeCompare(String(b.name || ""));
  });
  return list;
}

/**
 * Add quantity to a cart line, creating the line when needed.
 * @param {Array<{ uuid: string, qty: number }>} purchases
 * @param {string} uuid
 * @param {number} qty
 * @returns {Array<{ uuid: string, qty: number }>}
 */
export function addPurchase(purchases, uuid, qty) {
  const id = String(uuid || "");
  const add = clampPurchaseQty(qty);
  if (!id || !add) return Array.isArray(purchases) ? purchases.map((line) => ({ ...line })) : [];
  const next = [];
  let found = false;
  for (const line of Array.isArray(purchases) ? purchases : []) {
    if (line?.uuid === id) {
      next.push({ uuid: id, qty: clampPurchaseQty((Number(line.qty) || 0) + add) });
      found = true;
    } else if (line?.uuid) {
      next.push({ uuid: line.uuid, qty: clampPurchaseQty(line.qty) || 1 });
    }
  }
  if (!found) next.push({ uuid: id, qty: add });
  return next.filter((line) => line.qty > 0);
}

/**
 * Change a cart line quantity. Qty 0 removes the line (refund).
 * @param {Array<{ uuid: string, qty: number }>} purchases
 * @param {string} uuid
 * @param {number} qty
 * @returns {Array<{ uuid: string, qty: number }>}
 */
export function setPurchaseQty(purchases, uuid, qty) {
  const id = String(uuid || "");
  const nextQty = clampPurchaseQty(qty);
  const next = [];
  for (const line of Array.isArray(purchases) ? purchases : []) {
    if (!line?.uuid) continue;
    if (line.uuid === id) {
      if (nextQty > 0) next.push({ uuid: id, qty: nextQty });
    } else {
      next.push({ uuid: line.uuid, qty: clampPurchaseQty(line.qty) || 1 });
    }
  }
  return next;
}

/**
 * @param {Array<{ uuid: string, qty: number }>} purchases
 * @param {string} uuid
 * @returns {Array<{ uuid: string, qty: number }>}
 */
export function removePurchase(purchases, uuid) {
  return setPurchaseQty(purchases, uuid, 0);
}
