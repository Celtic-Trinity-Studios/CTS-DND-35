/**
 * Nested inventory containers (backpack, sack, pouch, bag of holding, handy haversack).
 * Pure helpers stay free of Foundry globals.
 */

import { normalizeItemWeightPercent, scaleItemWeightLb } from "./house-rules.mjs";

const GEAR_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

const CONTAINER_NAME_RE =
  /\b(backpack|knapsack|sack|bag of holding|handy haversack|haversack|portable hole|quiver|scroll case|map or scroll|pouch|chest|barrel|basket|bucket|saddlebags?)\b/i;

export const INVENTORY_SORTS = Object.freeze(["type", "name", "weight"]);

export function isGearItem(item) {
  return GEAR_TYPES.has(item?.type);
}

export function itemDocumentId(item) {
  return String(item?.id || item?._id || "").trim();
}

export function isContainerItem(item) {
  if (!item || item.type !== "equipment") return false;
  const system = item.system ?? {};
  if (system.container === false || system.container === "false") return false;
  if (system.container === true || system.container === "true") return true;
  return CONTAINER_NAME_RE.test(String(item.name || ""));
}

export function isExtradimensionalContainer(item) {
  if (!isContainerItem(item)) return false;
  const name = String(item?.name || "").toLowerCase();
  return name.includes("bag of holding") || name.includes("haversack") || name.includes("portable hole");
}

export function containerCapacityLb(item) {
  const named = String(item?.name || "").toLowerCase();
  const stored = Number(item?.system?.containerCapacity);
  if (Number.isFinite(stored) && stored > 0) return stored;
  if (named.includes("bag of holding")) {
    if (named.includes("type iv") || named.includes(" iv")) return 1500;
    if (named.includes("type iii") || named.includes(" iii")) return 1000;
    if (named.includes("type ii") || named.includes(" ii")) return 500;
    return 250;
  }
  if (named.includes("handy haversack") || named.includes("haversack")) return 120;
  if (named.includes("portable hole")) return 0;
  if (named.includes("backpack") || named.includes("knapsack") || named.includes("sack")) return 30;
  if (named.includes("spell component pouch")) return 2;
  if (named.includes("pouch")) return 6;
  if (named.includes("quiver")) return 3;
  if (named.includes("scroll") || named.includes("map or scroll")) return 1;
  if (named.includes("chest")) return 40;
  if (named.includes("barrel")) return 80;
  if (named.includes("basket")) return 20;
  if (named.includes("bucket")) return 10;
  return 50;
}

export function itemContainerId(item) {
  return String(item?.system?.containerId || "").trim();
}

export function itemListedWeightLb(item) {
  const qtyRaw = item?.system?.quantity;
  const qty = qtyRaw == null || qtyRaw === "" ? 1 : Math.max(0, Math.floor(Number(qtyRaw) || 0));
  return Math.max(0, Number(item?.system?.weight) || 0) * qty;
}

export function itemWeightLb(item, weightPercent = 100) {
  return scaleItemWeightLb(itemListedWeightLb(item), weightPercent);
}

export function containerCreatePatch(item) {
  if (!item || item.type !== "equipment") return null;
  if (item.system?.container === false || item.system?.container === "false") return null;
  if (!isContainerItem(item) && !CONTAINER_NAME_RE.test(String(item.name || ""))) return null;
  const patch = {};
  if (item.system?.container !== true && item.system?.container !== "true") patch["system.container"] = true;
  const stored = Number(item.system?.containerCapacity);
  if (!Number.isFinite(stored) || stored <= 0) {
    const cap = containerCapacityLb({ ...item, system: { ...(item.system ?? {}), container: true } });
    if (cap > 0) patch["system.containerCapacity"] = cap;
  }
  return Object.keys(patch).length ? patch : null;
}

export function sortInventoryItems(items, sortBy = "name", weightPercent = 100) {
  const list = [...(items ?? [])];
  const mode = INVENTORY_SORTS.includes(sortBy) ? sortBy : "name";
  const percent = normalizeItemWeightPercent(weightPercent);
  list.sort((a, b) => {
    if (mode === "weight") {
      const dw = itemWeightLb(b, percent) - itemWeightLb(a, percent);
      if (dw) return dw;
    }
    if (mode === "type") {
      const order = { weapon: 0, armor: 1, equipment: 2, consumable: 3 };
      const dt = (order[a?.type] ?? 9) - (order[b?.type] ?? 9);
      if (dt) return dt;
    }
    return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, { sensitivity: "base" });
  });
  return list;
}

export function organizeContainerInventory(items, weightPercent = 100) {
  const percent = normalizeItemWeightPercent(weightPercent);
  const list = [...(items ?? [])].filter((item) => GEAR_TYPES.has(item?.type));
  const containers = list.filter(isContainerItem).map((item) => ({
    item,
    id: itemDocumentId(item),
    children: [],
    capacityLb: containerCapacityLb(item),
    weightLb: 0,
    extradimensional: isExtradimensionalContainer(item),
  }));
  const byId = new Map(containers.map((row) => [String(row.id), row]));
  const packedIds = new Set();
  const loose = [];
  for (const item of list) {
    if (isContainerItem(item)) continue;
    const parent = byId.get(itemContainerId(item));
    if (parent) {
      parent.children.push(item);
      packedIds.add(itemDocumentId(item));
    } else {
      loose.push(item);
    }
  }
  for (const row of containers) {
    row.children = sortInventoryItems(row.children, "name");
    row.weightLb = Math.round(row.children.reduce((sum, child) => sum + itemWeightLb(child, percent), 0) * 10) / 10;
    row.overCapacity = row.capacityLb > 0 && row.weightLb > row.capacityLb;
    row.capacityLabel = row.capacityLb > 0 ? `${row.weightLb}/${row.capacityLb} lb` : `${row.weightLb} lb`;
  }
  containers.sort((a, b) => String(a.item?.name || "").localeCompare(String(b.item?.name || ""), undefined, { sensitivity: "base" }));
  return { containers, loose, packedIds };
}

export function canPlaceInContainer(item, container, currentWeightLb = 0, weightPercent = 100) {
  if (!item || !container || !isContainerItem(container)) return { ok: false, reason: "Not a container." };
  if (itemDocumentId(item) === itemDocumentId(container)) return { ok: false, reason: "A container cannot hold itself." };
  if (isContainerItem(item)) return { ok: false, reason: "Containers stay in the main inventory." };
  if (!isGearItem(item)) return { ok: false, reason: "Only gear can go in a container." };
  const add = itemWeightLb(item, weightPercent);
  const cap = containerCapacityLb(container);
  if (cap > 0 && currentWeightLb + add > cap) {
    return { ok: false, reason: `That container holds ${cap} lb.` };
  }
  return { ok: true, reason: "" };
}

export function packItemPatch(containerId) {
  return {
    "system.containerId": String(containerId || ""),
    "system.equipped": false,
  };
}

export function unpackItemPatch() {
  return { "system.containerId": "" };
}

/**
 * Carried weight. Contents of a bag of holding, handy haversack, or portable hole
 * do not add to the load; the container's own weight still counts.
 */
export function inventoryCarriedWeightLb(items, weightPercent = 100) {
  const percent = normalizeItemWeightPercent(weightPercent);
  const list = [...(items ?? [])].filter(isGearItem);
  const extradimensionalIds = new Set(
    list.filter(isExtradimensionalContainer).map((item) => itemDocumentId(item)),
  );
  let sum = 0;
  for (const item of list) {
    if (extradimensionalIds.has(itemContainerId(item))) continue;
    sum += itemWeightLb(item, percent);
  }
  return Math.round(sum * 10) / 10;
}

export function containerContents(items, containerId) {
  const id = String(containerId || "").trim();
  if (!id) return [];
  return [...(items ?? [])].filter((item) => itemContainerId(item) === id && !isContainerItem(item));
}
