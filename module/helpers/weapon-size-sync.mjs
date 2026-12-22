/**
 * Look up a weapon already in the world or compendium and apply a size change
 * to the item being edited.
 */

import {
  baseWeaponName,
  canonicalWeaponSize,
  sameWeaponSize,
  weaponDamageFormula,
  weaponSizeChangePatch,
} from "./item-wizard-data.mjs";

function catalogScore(item, base) {
  const name = String(item?.name || "").trim().toLowerCase();
  let score = 0;
  if (name === base) score += 4;
  const size = canonicalWeaponSize(item?.system?.weaponSize || item?.system?.size || "med") || "med";
  if (size === "med") score += 2;
  if (weaponDamageFormula(item?.system)) score += 1;
  return score;
}

/**
 * Find the matching weapon that still has its damage data.
 * Prefers the ordinary Medium item named without a size prefix.
 * @param {string} name
 * @param {{ excludeUuid?: string }} [options]
 * @returns {Promise<Item|null>}
 */
export async function findBaseWeapon(name, { excludeUuid = "" } = {}) {
  const base = baseWeaponName(name).toLowerCase();
  if (!base) return null;

  const worldHits = [...(game.items ?? [])].filter((item) => (
    item?.type === "weapon"
    && item.uuid !== excludeUuid
    && baseWeaponName(item.name).toLowerCase() === base
    && weaponDamageFormula(item.system)
  ));
  worldHits.sort((a, b) => catalogScore(b, base) - catalogScore(a, base));
  if (worldHits[0]) return worldHits[0];

  try {
    const packs = [...(game.packs ?? [])].filter((pack) => pack?.documentName === "Item" || pack?.metadata?.type === "Item");
    packs.sort((a, b) => Number(String(b.collection || "").includes("srd-equipment")) - Number(String(a.collection || "").includes("srd-equipment")));
    for (const pack of packs) {
      const index = await pack.getIndex();
      const entries = [...index].filter((row) => baseWeaponName(row.name).toLowerCase() === base);
      entries.sort((a, b) => Number(String(b.name || "").trim().toLowerCase() === base) - Number(String(a.name || "").trim().toLowerCase() === base));
      for (const entry of entries) {
        if (!entry?._id) continue;
        const doc = await pack.getDocument(entry._id);
        if (doc?.type === "weapon" && doc.uuid !== excludeUuid && weaponDamageFormula(doc.system)) return doc;
      }
    }
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to look up weapon stats.", err);
  }
  return null;
}

/**
 * Look up several weapons in one pass over the item packs.
 * @param {string[]} names
 * @returns {Promise<Map<string, Item>>}
 */
export async function findBaseWeapons(names = []) {
  const needed = new Set(
    (Array.isArray(names) ? names : [])
      .map((name) => baseWeaponName(name).toLowerCase())
      .filter(Boolean),
  );
  const found = new Map();
  if (!needed.size) return found;

  const consider = (item) => {
    if (item?.type !== "weapon" || !weaponDamageFormula(item.system)) return;
    const base = baseWeaponName(item.name).toLowerCase();
    if (!needed.has(base)) return;
    const previous = found.get(base);
    if (previous && catalogScore(previous, base) >= catalogScore(item, base)) return;
    found.set(base, item);
  };
  for (const item of game.items ?? []) consider(item);

  try {
    const packs = [...(game.packs ?? [])].filter((pack) => pack?.documentName === "Item" || pack?.metadata?.type === "Item");
    packs.sort((a, b) => Number(String(b.collection || "").includes("srd-equipment")) - Number(String(a.collection || "").includes("srd-equipment")));
    for (const pack of packs) {
      const missing = [...needed].filter((base) => !found.has(base) || catalogScore(found.get(base), base) < 6);
      if (!missing.length) break;
      const missingSet = new Set(missing);
      const index = await pack.getIndex();
      const entries = [...index].filter((row) => missingSet.has(baseWeaponName(row.name).toLowerCase()));
      for (const entry of entries) {
        if (!entry?._id) continue;
        const doc = await pack.getDocument(entry._id);
        consider(doc);
      }
    }
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to look up weapon stats.", err);
  }
  return found;
}

/**
 * Build the document update for a weapon size dropdown change.
 * @param {Item} item
 * @param {string} nextSize
 * @param {{ submittedFormula?: string|null, submittedWeight?: number|null }} [submitted]
 */
export async function weaponSizeUpdateData(item, nextSize, submitted = {}) {
  const system = item?.system ?? {};
  let catalog = null;
  if (!weaponDamageFormula(system)) {
    const match = await findBaseWeapon(item?.name, { excludeUuid: item?.uuid || "" });
    catalog = match?.system ?? null;
  }
  return weaponSizeChangePatch(system, nextSize, { ...submitted, catalog });
}

/** Write a size-dropdown patch onto a Foundry update object. */
export function assignWeaponSizePatch(update, patch) {
  if (!update || !patch) return update;
  const set = (path, value) => {
    update[path] = value;
    if (typeof foundry?.utils?.setProperty === "function") foundry.utils.setProperty(update, path, value);
  };
  set("system.weaponSize", patch.weaponSize);
  set("system.damageSize", patch.damageSize);
  if (patch.damageFormula) {
    set("system.damageFormula", patch.damageFormula);
    set("system.damage.parts", [[patch.damageFormula, patch.damageType || ""]]);
  }
  if (patch.damageType) set("system.damageType", patch.damageType);
  if (Number.isFinite(Number(patch.weight))) set("system.weight", Number(patch.weight));
  if (Number.isFinite(Number(patch.critRange))) set("system.critRange", Number(patch.critRange));
  if (Number.isFinite(Number(patch.critMultiplier))) set("system.critMultiplier", Number(patch.critMultiplier));
  return update;
}

export { sameWeaponSize };
