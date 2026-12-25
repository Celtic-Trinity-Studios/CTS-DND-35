/**
 * Nested inventory containers (backpack, bag of holding, handy haversack).
 */

const GEAR_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

export function isContainerItem(item) {
  if (!item || item.type !== "equipment") return false;
  const system = item.system ?? {};
  if (system.container === true || system.container === "true") return true;
  const name = String(item.name || "").toLowerCase();
  return /\b(backpack|sack|bag of holding|handy haversack|portable hole|quiver|scroll case|pouch)\b/.test(name);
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
  if (named.includes("handy haversack")) return 120;
  if (named.includes("portable hole")) return 0;
  if (named.includes("backpack")) return 40;
  if (named.includes("sack")) return 20;
  return 50;
}

export function itemContainerId(item) {
  return String(item?.system?.containerId || "").trim();
}

export function organizeContainerInventory(items) {
  const list = [...(items ?? [])].filter((item) => GEAR_TYPES.has(item?.type));
  const containers = list.filter(isContainerItem).map((item) => ({
    item,
    id: item.id || item._id,
    children: [],
    capacityLb: containerCapacityLb(item),
    weightLb: 0,
  }));
  const byId = new Map(containers.map((row) => [String(row.id), row]));
  const loose = [];
  for (const item of list) {
    if (isContainerItem(item)) continue;
    const parent = byId.get(itemContainerId(item));
    if (parent) parent.children.push(item);
    else loose.push(item);
  }
  for (const row of containers) {
    row.weightLb = row.children.reduce((sum, child) => {
      const qty = Math.max(0, Math.floor(Number(child.system?.quantity) || 1));
      return sum + Math.max(0, Number(child.system?.weight) || 0) * qty;
    }, 0);
  }
  return { containers, loose };
}

export function canPlaceInContainer(item, container, currentWeightLb = 0) {
  if (!item || !container || !isContainerItem(container)) return { ok: false, reason: "Not a container." };
  if ((item.id || item._id) === (container.id || container._id)) return { ok: false, reason: "A container cannot hold itself." };
  if (isContainerItem(item)) return { ok: false, reason: "Containers stay in the main inventory." };
  const qty = Math.max(0, Math.floor(Number(item.system?.quantity) || 1));
  const add = Math.max(0, Number(item.system?.weight) || 0) * qty;
  const cap = containerCapacityLb(container);
  if (cap > 0 && currentWeightLb + add > cap) {
    return { ok: false, reason: `That container holds ${cap} lb.` };
  }
  return { ok: true, reason: "" };
}
