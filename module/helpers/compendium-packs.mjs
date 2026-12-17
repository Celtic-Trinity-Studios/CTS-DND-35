/**
 * Dynamic compendium pack discovery helpers for CTS DND 3.5.
 *
 * Allows wizards and sheets to discover Item compendiums provided by the system
 * itself, enabled companion/local modules (matching `systemId`), and world packs,
 * while keeping preferred packs (e.g. `cts-dnd-35.srd-*`) highest priority on
 * exact name collisions.
 *
 * Kept free of Foundry globals so it can be unit-tested directly with Node.
 */

const DEFAULT_SYSTEM_ID = "cts-dnd-35";

/**
 * Clean up a compendium item's `system.source` string into a short, readable book label.
 *
 * @param {string} raw
 * @param {object} [options]
 * @param {string} [options.uuid]
 * @returns {string}
 */
export function formatSourceLabel(raw, { uuid = "" } = {}) {
  let s = String(raw || "").trim();
  if (!s) {
    if (String(uuid || "").includes("cts-dnd-35.srd-")) return "SRD 3.5";
    return "";
  }
  s = s
    .replace(/^3\.[05]\s*-\s*/i, "")
    .replace(/^FR\s*-\s*/i, "FR: ")
    .replace(/^DL\s*-\s*/i, "DL: ")
    .replace(/^Custom\s*-\s*/i, "")
    .replace(/\s+(Spells|Domains)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

function normalizeNameKey(name) {
  return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function packCollectionId(pack) {
  if (!pack) return "";
  if (typeof pack.collection === "string" && pack.collection) return pack.collection;
  const pkg = pack.metadata?.packageName || pack.metadata?.package || "";
  const name = pack.metadata?.name || pack.metadata?.id || "";
  return pkg && name ? `${pkg}.${name}` : String(name || "");
}

function isItemPack(pack) {
  if (!pack) return false;
  if (pack.documentName === "Item") return true;
  if (pack.metadata?.type === "Item") return true;
  return false;
}

function isPackForSystem(pack, systemId, includeWorld) {
  if (!pack) return false;
  if (pack.visible === false) return false;
  const meta = pack.metadata || {};
  const pkgType = String(meta.packageType || "").toLowerCase();
  if (pkgType === "system") {
    return !meta.packageName || meta.packageName === systemId || meta.system === systemId;
  }
  if (pkgType === "world") {
    return includeWorld;
  }
  if (meta.system) {
    return meta.system === systemId;
  }
  return pkgType === "" && packCollectionId(pack).startsWith(`${systemId}.`);
}

function packPriorityTier(pack, preferredIndexMap, systemId) {
  const id = packCollectionId(pack);
  const pkgType = String(pack.metadata?.packageType || "").toLowerCase();
  if (pkgType === "world") return 0;
  if (pkgType === "module") return 1;
  if (preferredIndexMap.has(id)) return 2;
  if (pkgType === "system" || id.startsWith(`${systemId}.`)) return 3;
  return 4;
}

function toPackArray(packs) {
  if (!packs) return [];
  if (Array.isArray(packs)) return packs;
  if (typeof packs.values === "function") return Array.from(packs.values());
  if (typeof packs[Symbol.iterator] === "function") return Array.from(packs);
  return [];
}

/**
 * Return all visible Item packs relevant to `systemId`, ordered with
 * `preferredIds` first, then other system packs, module packs, and world packs.
 *
 * @param {Iterable|Map|Array} packs  Usually `game.packs`.
 * @param {object} [options]
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.excludeIds]
 * @returns {Array}
 */
export function getSystemItemPacks(
  packs,
  { preferredIds = [], systemId = DEFAULT_SYSTEM_ID, includeWorld = true, excludeIds = [] } = {}
) {
  const excluded = new Set(excludeIds);
  const preferredIndex = new Map(preferredIds.map((id, idx) => [id, idx]));
  const seen = new Set();
  const list = [];

  for (const pack of toPackArray(packs)) {
    const id = packCollectionId(pack);
    if (!id || seen.has(id) || excluded.has(id)) continue;
    if (!isItemPack(pack)) continue;
    if (!isPackForSystem(pack, systemId, includeWorld)) continue;
    seen.add(id);
    list.push(pack);
  }

  list.sort((a, b) => {
    const idA = packCollectionId(a);
    const idB = packCollectionId(b);
    const tierA = packPriorityTier(a, preferredIndex, systemId);
    const tierB = packPriorityTier(b, preferredIndex, systemId);
    if (tierA !== tierB) return tierA - tierB;
    if (tierA === 2) return preferredIndex.get(idA) - preferredIndex.get(idB);
    return idA.localeCompare(idB);
  });

  return list;
}

/**
 * Load and deduplicate index entries across all matching system/module/world Item packs.
 * Earlier packs (e.g. `preferredIds`) win on exact normalized name collision.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} [options.itemType]
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.fields]
 * @returns {Promise<Array<{ pack: any, entry: any, uuid: string }>>}
 */
export async function getCompendiumItemIndex(
  packs,
  { itemType = "", preferredIds = [], systemId = DEFAULT_SYSTEM_ID, includeWorld = true, fields = [] } = {}
) {
  const ordered = getSystemItemPacks(packs, { preferredIds, systemId, includeWorld });
  const seenNames = new Set();
  const results = [];
  const wantType = String(itemType || "").trim();

  for (const pack of ordered) {
    if (typeof pack.getIndex !== "function") continue;
    let index;
    try {
      index = await (fields.length ? pack.getIndex({ fields }) : pack.getIndex());
    } catch {
      continue;
    }
    const collection = packCollectionId(pack);
    for (const entry of index ?? []) {
      if (wantType && entry?.type !== wantType) continue;
      const key = normalizeNameKey(entry?.name);
      if (!key || seenNames.has(key)) continue;
      seenNames.add(key);
      const uuid = entry.uuid || (collection && entry._id ? `Compendium.${collection}.Item.${entry._id}` : "");
      results.push({ pack, entry, uuid });
    }
  }

  return results;
}

/**
 * Load and deduplicate full Item documents of `itemType` across all matching packs.
 * Checks each pack's index first so unrelated packs (e.g. thousands of features
 * or equipment items) are never hydrated when searching for a specific type.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} options.itemType
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @returns {Promise<Array>}
 */
export async function getCompendiumItemDocuments(
  packs,
  { itemType, preferredIds = [], systemId = DEFAULT_SYSTEM_ID, includeWorld = true } = {}
) {
  const ordered = getSystemItemPacks(packs, { preferredIds, systemId, includeWorld });
  const wantType = String(itemType || "").trim();
  const seenNames = new Set();
  const docs = [];

  for (const pack of ordered) {
    if (typeof pack.getDocuments !== "function") continue;
    if (wantType && typeof pack.getIndex === "function") {
      let hasAny = false;
      try {
        const index = await pack.getIndex();
        for (const entry of index ?? []) {
          if (entry?.type === wantType && !seenNames.has(normalizeNameKey(entry?.name))) {
            hasAny = true;
            break;
          }
        }
      } catch {
        continue;
      }
      if (!hasAny) continue;
    }

    let loaded;
    try {
      loaded = await (wantType ? pack.getDocuments({ type: wantType }) : pack.getDocuments());
    } catch {
      continue;
    }
    for (const doc of loaded ?? []) {
      if (wantType && doc?.type !== wantType) continue;
      const key = normalizeNameKey(doc?.name);
      if (!key || seenNames.has(key)) continue;
      seenNames.add(key);
      docs.push(doc);
    }
  }

  return docs;
}
