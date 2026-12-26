/**
 * Repair imported PHB weapons that were stored as equipment without damage.
 * When a real weapon with the same name already exists, the statless equipment
 * copy is removed. Otherwise the equipment copy is converted into a weapon.
 */

import { DEFAULT_ITEM_IMG } from "../importer/document-defaults.mjs";
import { isMisfiledCatalogWeapon, weaponSystemFromGear } from "./weapon-mode.mjs";

function nameKey(name) {
  return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function isWorldItemPack(pack) {
  if (!pack || pack.documentName !== "Item") return false;
  return String(pack.metadata?.packageType || "").toLowerCase() === "world";
}

async function unlockPack(pack) {
  if (pack?.locked) await pack.configure({ locked: false });
}

/**
 * Decide which misfiled equipment copies to convert or drop.
 * Owned actor/world items are converted in place and never deleted.
 *
 * @param {Array<{id: string, name: string, type: string, owned?: boolean}>} entries
 * @returns {{ convert: string[], remove: string[] }}
 */
export function planCatalogWeaponRepair(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const weaponNames = new Set();
  for (const entry of list) {
    if (String(entry?.type || "").toLowerCase() !== "weapon") continue;
    const key = nameKey(entry.name);
    if (key) weaponNames.add(key);
  }

  const convert = [];
  const remove = [];
  for (const entry of list) {
    if (!isMisfiledCatalogWeapon(entry?.name, entry?.type)) continue;
    const id = String(entry?.id || "");
    if (!id) continue;
    const key = nameKey(entry.name);
    if (!entry.owned && key && weaponNames.has(key)) remove.push(id);
    else {
      convert.push(id);
      if (key) weaponNames.add(key);
    }
  }
  return { convert, remove };
}

function weaponCreateData(doc) {
  const img = !doc.img || doc.img === DEFAULT_ITEM_IMG.equipment ? DEFAULT_ITEM_IMG.weapon : doc.img;
  const data = {
    name: doc.name,
    type: "weapon",
    img,
    system: weaponSystemFromGear(doc.name, doc.system || {}),
  };
  if (doc.system?.equipped === true) data.system.equipped = true;
  if (doc.flags && typeof doc.flags === "object") data.flags = doc.flags;
  if (doc.folder) data.folder = doc.folder.id || doc.folder;
  if (Number.isFinite(doc.sort)) data.sort = doc.sort;
  return data;
}

async function repairPack(pack, weaponNames) {
  await unlockPack(pack);
  const docs = await pack.getDocuments();
  const entries = docs.map((doc) => ({
    id: doc.id,
    name: doc.name,
    type: doc.type,
    owned: false,
  }));
  for (const name of weaponNames) {
    entries.push({ id: `existing:${name}`, name, type: "weapon", owned: false });
  }
  const plan = planCatalogWeaponRepair(entries);
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const creates = plan.convert.map((id) => byId.get(id)).filter(Boolean).map(weaponCreateData);
  if (creates.length) await Item.createDocuments(creates, { pack: pack.collection, render: false, keepId: false });
  const removeIds = [...plan.convert, ...plan.remove];
  if (removeIds.length) await Item.deleteDocuments(removeIds, { pack: pack.collection, render: false });
  for (const doc of docs) {
    if (doc.type === "weapon" || plan.convert.includes(doc.id)) weaponNames.add(doc.name);
  }
  return { converted: creates.length, removed: plan.remove.length };
}

async function repairOwnedItems(items, createDocuments, deleteDocuments) {
  const targets = [...(items || [])].filter((item) => isMisfiledCatalogWeapon(item?.name, item?.type));
  if (!targets.length) return 0;
  await createDocuments(targets.map(weaponCreateData));
  await deleteDocuments(targets.map((item) => item.id));
  return targets.length;
}

/**
 * Convert or drop imported equipment copies of catalog weapons.
 * @returns {Promise<{ converted: number, removed: number }>}
 */
export async function repairImportedWeaponEquipment() {
  if (!game.user?.isGM) return { converted: 0, removed: 0 };

  const weaponNames = new Set();
  const worldPacks = [...(game.packs || [])].filter(isWorldItemPack);
  for (const pack of worldPacks) {
    const index = typeof pack.getIndex === "function" ? await pack.getIndex({ fields: ["name", "type"] }) : [];
    for (const entry of index || []) {
      if (String(entry?.type || "").toLowerCase() === "weapon" && entry?.name) weaponNames.add(entry.name);
    }
  }
  for (const item of game.items || []) {
    if (item?.type === "weapon" && item.name) weaponNames.add(item.name);
  }

  let converted = 0;
  let removed = 0;
  for (const pack of worldPacks) {
    const result = await repairPack(pack, weaponNames);
    converted += result.converted;
    removed += result.removed;
  }

  converted += await repairOwnedItems(
    game.items,
    (rows) => Item.createDocuments(rows, { render: false }),
    (ids) => Item.deleteDocuments(ids, { render: false }),
  );
  for (const actor of game.actors || []) {
    converted += await repairOwnedItems(
      actor.items,
      (rows) => actor.createEmbeddedDocuments("Item", rows, { render: false }),
      (ids) => actor.deleteEmbeddedDocuments("Item", ids, { render: false }),
    );
  }

  if (converted || removed) {
    game.ctsdnd35?.invalidateCompendiumSearch?.();
    Hooks.callAll("ctsDnd35CompendiumChanged");
  }
  return { converted, removed };
}
