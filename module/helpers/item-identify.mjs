/**
 * Identified / unidentified magic items.
 */

const GEAR_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

export function itemCanBeIdentified(item) {
  return GEAR_TYPES.has(String(item?.type || ""));
}

export function itemLooksMagical(item) {
  const system = item?.system ?? {};
  if (system.magic === true || system.magic === "true") return true;
  if (Math.floor(Number(system.enhancement) || 0) > 0) return true;
  const name = String(item?.name || "");
  if (/\+\d/.test(name)) return true;
  const type = String(system.equipmentType || system.consumableType || "").toLowerCase();
  return ["wondrous", "ring", "rod", "staff", "wand", "potion", "scroll", "oil"].includes(type);
}

export function isItemIdentified(item, { gmSeesAll = false, isGM = false } = {}) {
  if (!itemCanBeIdentified(item)) return true;
  if (gmSeesAll && isGM) return true;
  const flag = item?.system?.identified;
  if (flag === false || flag === "false") return false;
  if (flag === true || flag === "true") return true;
  return !itemLooksMagical(item);
}

export function unidentifiedLabel(item) {
  const type = String(item?.type || "item");
  if (type === "weapon") return "Unidentified weapon";
  if (type === "armor") return "Unidentified armor";
  if (type === "consumable") return "Unidentified consumable";
  return "Unidentified magic item";
}

export function displayItemName(item, options = {}) {
  if (isItemIdentified(item, options)) return String(item?.name || "");
  return unidentifiedLabel(item);
}

export function identifyItemPatch(identified = true) {
  return { "system.identified": Boolean(identified) };
}
