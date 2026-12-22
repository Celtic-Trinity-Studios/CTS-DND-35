/**
 * Starting-equipment merchant helpers for character creation.
 * Pure functions so wizard shopping can be unit-tested without Foundry.
 */

import { gpToCp } from "../utils/currency.mjs";
import { canonicalWeaponSize, resizeWeaponStats, weaponDamageFormula } from "./item-wizard-data.mjs";
import { getSizeIndex, getSizeLabel } from "./size-rules.mjs";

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
    total += gearPriceCp(pricedStartingGear(item, line?.size)) * qty;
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

/** Size stored on a starting-gear purchase, or "" when the line uses the catalog item as-is. */
export function purchaseSize(value) {
  return canonicalWeaponSize(value) || "";
}

function samePurchase(line, uuid, size = "") {
  return String(line?.uuid || "") === String(uuid || "")
    && purchaseSize(line?.size) === purchaseSize(size);
}

function copyPurchase(line, qty = null) {
  const next = {
    uuid: String(line?.uuid || ""),
    qty: qty == null ? (clampPurchaseQty(line?.qty) || 1) : clampPurchaseQty(qty),
  };
  const size = purchaseSize(line?.size);
  if (size) next.size = size;
  return next;
}

/**
 * Add quantity to a cart line, creating the line when needed.
 * Weapons and armor bought at different sizes stay on separate lines.
 * @param {Array<{ uuid: string, qty: number, size?: string }>} purchases
 * @param {string} uuid
 * @param {number} qty
 * @param {string} [size=""]
 * @returns {Array<{ uuid: string, qty: number, size?: string }>}
 */
export function addPurchase(purchases, uuid, qty, size = "") {
  const id = String(uuid || "");
  const add = clampPurchaseQty(qty);
  const lineSize = purchaseSize(size);
  if (!id || !add) return Array.isArray(purchases) ? purchases.map((line) => copyPurchase(line)) : [];
  const next = [];
  let found = false;
  for (const line of Array.isArray(purchases) ? purchases : []) {
    if (samePurchase(line, id, lineSize)) {
      next.push(copyPurchase({ ...line, size: lineSize }, (Number(line.qty) || 0) + add));
      found = true;
    } else if (line?.uuid) {
      next.push(copyPurchase(line));
    }
  }
  if (!found) next.push(copyPurchase({ uuid: id, size: lineSize }, add));
  return next.filter((line) => line.qty > 0);
}

/**
 * Change a cart line quantity. Qty 0 removes the line (refund).
 * @param {Array<{ uuid: string, qty: number, size?: string }>} purchases
 * @param {string} uuid
 * @param {number} qty
 * @param {string} [size=""]
 * @returns {Array<{ uuid: string, qty: number, size?: string }>}
 */
export function setPurchaseQty(purchases, uuid, qty, size = "") {
  const id = String(uuid || "");
  const nextQty = clampPurchaseQty(qty);
  const next = [];
  for (const line of Array.isArray(purchases) ? purchases : []) {
    if (!line?.uuid) continue;
    if (samePurchase(line, id, size)) {
      if (nextQty > 0) next.push(copyPurchase(line, nextQty));
    } else {
      next.push(copyPurchase(line));
    }
  }
  return next;
}

/**
 * @param {Array<{ uuid: string, qty: number, size?: string }>} purchases
 * @param {string} uuid
 * @param {string} [size=""]
 * @returns {Array<{ uuid: string, qty: number, size?: string }>}
 */
export function removePurchase(purchases, uuid, size = "") {
  return setPurchaseQty(purchases, uuid, 0, size);
}

/** True for weapons and armor, which can be bought in a chosen size. */
export function isSizedStartingGear(item) {
  const type = String(item?.type || "").trim().toLowerCase();
  return type === "weapon" || type === "armor";
}

const SIZE_NAME_PREFIX = /^(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal(?:\s*\+\s*\d+)?)\s+/i;

/** Humanoid armor cost and weight multipliers from the PHB table. */
const ARMOR_SIZE_MULTIPLIERS = Object.freeze({
  fine: { cost: 0.5, weight: 0.1 },
  dim: { cost: 0.5, weight: 0.1 },
  tiny: { cost: 0.5, weight: 0.1 },
  sm: { cost: 1, weight: 0.5 },
  med: { cost: 1, weight: 1 },
  lg: { cost: 2, weight: 2 },
  huge: { cost: 4, weight: 5 },
  grg: { cost: 8, weight: 8 },
  col: { cost: 16, weight: 12 },
});

function armorSizeMultipliers(size) {
  const key = purchaseSize(size) || "med";
  if (ARMOR_SIZE_MULTIPLIERS[key]) return ARMOR_SIZE_MULTIPLIERS[key];
  const idx = getSizeIndex(key);
  if (idx > getSizeIndex("col")) return ARMOR_SIZE_MULTIPLIERS.col;
  return ARMOR_SIZE_MULTIPLIERS.med;
}

function roundGearNumber(value) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Drop a leading size word so "Large Greatsword" can be renamed for another size. */
export function unsizedGearName(name) {
  return String(name || "").replace(SIZE_NAME_PREFIX, "").replace(/\s+/g, " ").trim();
}

/** Medium keeps the catalog name. Other sizes are prefixed, as on the weapon tables. */
export function sizedGearName(name, size) {
  const base = unsizedGearName(name) || String(name || "").trim();
  const key = purchaseSize(size) || "med";
  if (!base || key === "med") return base;
  return `${getSizeLabel(key)} ${base}`;
}

function catalogGearSize(item) {
  if (String(item?.type || "") === "armor") {
    return purchaseSize(item?.itemSize || item?.size || item?.system?.size) || "med";
  }
  return purchaseSize(item?.damageSize || item?.weaponSize || item?.system?.damageSize || item?.system?.weaponSize) || "med";
}

/**
 * Price a catalog row. A blank size leaves the catalog price unchanged so older
 * purchases keep the amount they were bought at.
 */
export function pricedStartingGear(item, size = "") {
  const target = purchaseSize(size);
  if (!item || !target || !isSizedStartingGear(item)) return item;
  return sizeStartingGear(item, target);
}

/**
 * Rewrite a starting-merchant row for a chosen size.
 * Weapons keep their price and change damage and weight.
 * Armor changes cost and weight with the humanoid size table.
 * @param {object} item
 * @param {string} size
 */
export function sizeStartingGear(item, size = "") {
  if (!item) return item;
  const target = purchaseSize(size);
  if (!target || !isSizedStartingGear(item)) {
    return { ...item, gearSize: "", sizeLabel: "" };
  }
  const from = catalogGearSize(item);
  if (String(item.type) === "weapon") {
    const resized = resizeWeaponStats({
      weaponSize: item.weaponSize || from,
      damageSize: item.damageSize || from,
      damageFormula: item.damageFormula || weaponDamageFormula(item.system || item),
      weight: item.weight,
      damage: item.damage || item.system?.damage,
    }, target);
    return {
      ...item,
      name: sizedGearName(item.name, target),
      price: Number(item.price) || 0,
      weight: resized.weight,
      weaponSize: resized.weaponSize,
      damageSize: resized.damageSize,
      damageFormula: resized.damageFormula,
      gearSize: target,
      sizeLabel: getSizeLabel(target),
    };
  }

  const fromMul = armorSizeMultipliers(from);
  const toMul = armorSizeMultipliers(target);
  const price = fromMul.cost ? roundGearNumber((Number(item.price) || 0) * toMul.cost / fromMul.cost) : (Number(item.price) || 0);
  const weight = fromMul.weight ? roundGearNumber((Number(item.weight) || 0) * toMul.weight / fromMul.weight) : (Number(item.weight) || 0);
  return {
    ...item,
    name: sizedGearName(item.name, target),
    price,
    weight,
    itemSize: target,
    gearSize: target,
    sizeLabel: getSizeLabel(target),
  };
}

/**
 * Write a chosen size onto item data created for a starting character.
 * @param {object} data plain item data
 * @param {string} size
 */
export function applyStartingGearSize(data, size = "") {
  if (!data || !purchaseSize(size) || !isSizedStartingGear(data)) return data;
  const system = data.system || {};
  const sized = sizeStartingGear({
    type: data.type,
    name: data.name,
    price: system.price,
    weight: system.weight,
    weaponSize: system.weaponSize,
    damageSize: system.damageSize,
    damageFormula: weaponDamageFormula(system),
    damage: system.damage,
    itemSize: system.size,
  }, size);
  data.name = sized.name;
  data.system = system;
  data.system.price = sized.price;
  data.system.weight = sized.weight;
  if (data.type === "weapon") {
    data.system.weaponSize = sized.weaponSize;
    data.system.damageSize = sized.damageSize;
    data.system.size = sized.weaponSize;
    if (sized.damageFormula) {
      data.system.damageFormula = sized.damageFormula;
      data.system.damage = {
        ...(system.damage || {}),
        parts: [[sized.damageFormula, String(system.damageType || system.damage?.parts?.[0]?.[1] || "")]],
      };
    }
  } else if (data.type === "armor") {
    data.system.size = sized.itemSize;
  }
  return data;
}
