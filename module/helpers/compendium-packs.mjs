/**
 * Dynamic compendium pack discovery helpers for CTS 3.5e SRD.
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

/** Fallback label for classes whose source book is blank. */
export const UNKNOWN_CLASS_SOURCE_BOOK = "Unknown";

/**
 * Book label used by class pickers. Prefers the already-formatted `source`
 * shown on the class row, then `rawSource`.
 *
 * @param {object} [entry]
 * @returns {string}
 */
export function classSourceBook(entry) {
  const formatted = String(entry?.source || "").replace(/\s+/g, " ").trim();
  if (formatted) return formatted;
  const raw = formatSourceLabel(entry?.rawSource, { uuid: entry?.uuid });
  return raw || UNKNOWN_CLASS_SOURCE_BOOK;
}

/**
 * Unique, alphabetized source-book labels from a class list.
 *
 * @param {Array<object>} entries
 * @returns {string[]}
 */
export function listClassSourceBooks(entries) {
  const books = [];
  const seen = new Set();
  for (const entry of entries || []) {
    const book = classSourceBook(entry);
    const key = book.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    books.push(book);
  }
  books.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  return books;
}

/**
 * Keep a saved book filter only when it still matches a listed book.
 *
 * @param {string} raw
 * @param {string[]} [books]
 * @returns {string}
 */
export function normalizeClassBookFilter(raw, books = []) {
  const filter = String(raw || "all").replace(/\s+/g, " ").trim();
  if (!filter || filter.toLowerCase() === "all") return "all";
  const match = (books || []).find((book) => String(book || "").toLowerCase() === filter.toLowerCase());
  return match || "all";
}

/**
 * @param {object} entry
 * @param {string} bookFilter
 * @returns {boolean}
 */
export function classMatchesBookFilter(entry, bookFilter) {
  const filter = String(bookFilter || "all").replace(/\s+/g, " ").trim();
  if (!filter || filter.toLowerCase() === "all") return true;
  return classSourceBook(entry).toLowerCase() === filter.toLowerCase();
}

function normalizeNameKey(name) {
  return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function flattenRulesText(value) {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value === "object") {
    return flattenRulesText(value.value ?? value.content ?? value.html ?? value.text ?? "");
  }
  return "";
}

/**
 * Plain rules text from an item, actor, or compendium index entry.
 * Used so a blank imported copy cannot replace a described SRD entry.
 *
 * @param {object} [doc]
 * @returns {string}
 */
export function rulesTextFromDocument(doc) {
  const description = flattenRulesText(doc?.system?.description ?? doc?.description);
  const biography = flattenRulesText(doc?.system?.details?.biography ?? doc?.biography);
  return `${description} ${biography}`
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {object} [doc]
 * @returns {boolean}
 */
export function hasRulesText(doc) {
  if (!doc) return false;
  if (doc.entry) return hasRulesText(doc.entry);
  if (typeof doc.hasRulesText === "boolean" && doc.system == null && doc.description == null) {
    return doc.hasRulesText;
  }
  return rulesTextFromDocument(doc).length > 0;
}

/**
 * Keep a described copy over a blank one. When both copies have text, or
 * neither does, `incomingWinsTies` decides whether the later copy replaces
 * the current winner.
 *
 * @param {object|undefined} current
 * @param {object} incoming
 * @param {object} [options]
 * @param {boolean} [options.incomingWinsTies]
 * @returns {object}
 */
export function preferDescribedDuplicate(current, incoming, { incomingWinsTies = false } = {}) {
  if (!current) return incoming;
  const currentHas = hasRulesText(current);
  const incomingHas = hasRulesText(incoming);
  if (!currentHas && incomingHas) return incoming;
  if (currentHas && !incomingHas) return current;
  return incomingWinsTies ? incoming : current;
}

const RULES_TEXT_INDEX_FIELDS = ["system.description", "system.details.biography"];

function packCollectionId(pack) {
  if (!pack) return "";
  if (typeof pack.collection === "string" && pack.collection) return pack.collection;
  if (typeof pack.metadata?.id === "string" && pack.metadata.id.includes(".")) return pack.metadata.id;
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

function getPackDocumentName(pack) {
  if (!pack) return "";
  if (typeof pack.documentName === "string" && pack.documentName) return pack.documentName;
  if (typeof pack.metadata?.type === "string" && pack.metadata.type) return pack.metadata.type;
  return "";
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
  const chosen = new Map();
  const results = [];
  const wantType = String(itemType || "").trim();
  const indexFields = [...new Set([...(fields || []), "name", "type", ...RULES_TEXT_INDEX_FIELDS])];

  for (const pack of ordered) {
    if (typeof pack.getIndex !== "function") continue;
    let index;
    try {
      index = await pack.getIndex({ fields: indexFields });
    } catch {
      continue;
    }
    const collection = packCollectionId(pack);
    for (const entry of index ?? []) {
      if (wantType && entry?.type && entry.type !== wantType) continue;
      const nameKey = normalizeNameKey(entry?.name);
      const key = nameKey ? `${String(entry?.type || "").toLowerCase()}:${nameKey}` : "";
      if (!key) continue;
      const uuid = entry.uuid || (collection && entry._id ? `Compendium.${collection}.Item.${entry._id}` : "");
      const row = { pack, entry, uuid };
      const current = chosen.get(key);
      const winner = preferDescribedDuplicate(current, row);
      if (current === winner) continue;
      chosen.set(key, winner);
      if (current) {
        const idx = results.indexOf(current);
        if (idx >= 0) results[idx] = winner;
      } else {
        results.push(winner);
      }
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
  const chosen = new Map();
  const docs = [];

  for (const pack of ordered) {
    if (typeof pack.getDocuments !== "function") continue;
    if (wantType && typeof pack.getIndex === "function") {
      let hasAny = false;
      try {
        const index = await pack.getIndex({ fields: ["name", "type", ...RULES_TEXT_INDEX_FIELDS] });
        for (const entry of index ?? []) {
          const entryType = String(entry?.type || "").trim();
          if (entryType && entryType !== wantType) continue;
          const nameKey = normalizeNameKey(entry?.name);
          const key = nameKey ? `${String(entry?.type || wantType || "").toLowerCase()}:${nameKey}` : "";
          if (!key) continue;
          const current = chosen.get(key);
          if (!current || (!hasRulesText(current) && hasRulesText(entry))) {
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
      const nameKey = normalizeNameKey(doc?.name);
      const key = nameKey ? `${String(doc?.type || "").toLowerCase()}:${nameKey}` : "";
      if (!key) continue;
      const current = chosen.get(key);
      const winner = preferDescribedDuplicate(current, doc);
      if (current === winner) continue;
      chosen.set(key, winner);
      if (current) {
        const idx = docs.indexOf(current);
        if (idx >= 0) docs[idx] = winner;
      } else {
        docs.push(winner);
      }
    }
  }

  return docs;
}

/**
 * Return all visible compendium packs relevant to `systemId` for the requested
 * document types (default: Item and Actor), ordered by priority tier:
 * world -> module -> preferredIds -> system -> other.
 *
 * @param {Iterable|Map|Array} packs  Usually `game.packs`.
 * @param {object} [options]
 * @param {string[]} [options.documentTypes]
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.excludeIds]
 * @returns {Array}
 */
export function getSystemCompendiumPacks(
  packs,
  {
    documentTypes = ["Item", "Actor"],
    preferredIds = [],
    systemId = DEFAULT_SYSTEM_ID,
    includeWorld = true,
    excludeIds = [],
  } = {}
) {
  const allowedTypes = new Set(documentTypes.filter(Boolean));
  const excluded = new Set(excludeIds);
  const preferredIndex = new Map(preferredIds.map((id, idx) => [id, idx]));
  const seen = new Set();
  const list = [];

  for (const pack of toPackArray(packs)) {
    const id = packCollectionId(pack);
    if (!id || seen.has(id) || excluded.has(id)) continue;
    const docName = getPackDocumentName(pack);
    if (allowedTypes.size && !allowedTypes.has(docName)) continue;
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
 * Returns true if `pack` is a system or companion-module pack belonging to
 * `systemId` (excludes world packs and unrelated module packs).
 *
 * @param {any} pack
 * @param {string} [systemId]
 * @returns {boolean}
 */
export function isManagedSystemPack(pack, systemId = DEFAULT_SYSTEM_ID) {
  if (!pack) return false;
  const meta = pack.metadata || {};
  const pkgType = String(meta.packageType || "").toLowerCase();
  if (pkgType === "world") return false;
  if (pkgType === "system") {
    return !meta.packageName || meta.packageName === systemId || meta.system === systemId;
  }
  if (pkgType === "module") {
    return meta.system === systemId;
  }
  return packCollectionId(pack).startsWith(`${systemId}.`);
}

/**
 * Packs the compendium sidebar hides behind Search Compendiums.
 * Includes system and companion-module packs, plus CTS world packs created by import.
 *
 * @param {any} pack
 * @param {string} [systemId]
 * @returns {boolean}
 */
export function isSidebarHiddenPack(pack, systemId = DEFAULT_SYSTEM_ID) {
  if (isManagedSystemPack(pack, systemId)) return true;
  if (!pack) return false;
  const meta = pack.metadata || {};
  if (String(meta.packageType || "").toLowerCase() !== "world") return false;
  if (meta.system === systemId) return true;
  const name = String(meta.name || packCollectionId(pack).replace(/^world\./, ""));
  return /^(cts-35e-|json-import-)/.test(name);
}

export const COMPENDIUM_SEARCH_CATEGORIES = [
  { key: "all", label: "All" },
  { key: "spell", label: "Spells" },
  { key: "feat", label: "Feats" },
  { key: "skill", label: "Skills" },
  { key: "class", label: "Classes" },
  { key: "domain", label: "Domains" },
  { key: "race", label: "Races" },
  { key: "template", label: "Templates" },
  { key: "gear", label: "Gear" },
  { key: "feature", label: "Features" },
  { key: "monster", label: "Monsters" },
];

export const COMPENDIUM_GEAR_TYPES = [
  { key: "all", label: "All Gear" },
  { key: "weapon", label: "Weapons" },
  { key: "armor", label: "Armor" },
  { key: "equipment", label: "Equipment" },
  { key: "consumable", label: "Consumables" },
];

export const GEAR_ITEM_TYPES = new Set(["weapon", "armor", "equipment", "consumable"]);

/**
 * Map a normalized search entry to its filter category key.
 *
 * @param {{ documentName?: string, type?: string }} entry
 * @returns {string}
 */
export function getCompendiumEntryCategory(entry) {
  const docName = String(entry?.documentName || "");
  const type = String(entry?.type || "").toLowerCase();
  if (docName === "Actor" || type === "npc" || type === "character") return "monster";
  if (type === "spell") return "spell";
  if (type === "feat") return "feat";
  if (type === "skill") return "skill";
  if (type === "class") return "class";
  if (type === "race") return "race";
  if (type === "template") return "template";
  if (type === "feature") {
    const ft = String(entry?.featureType ?? entry?.system?.featureType ?? "").trim().toLowerCase();
    return ft === "domain" ? "domain" : "feature";
  }
  if (GEAR_ITEM_TYPES.has(type)) return "gear";
  return "other";
}

function readNested(obj, path) {
  let cur = obj;
  for (const part of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return cur;
}

const DEFAULT_SEARCH_INDEX_FIELDS = [
  "name",
  "type",
  "img",
  "system.source",
  "system.spellLevel",
  "system.featType",
  "system.featureType",
  "system.equipmentType",
  "system.classType",
  "system.isVariant",
  "system.variantOf",
  "system.details.cr",
  "system.details.challengeRating",
  "system.description",
  "system.details.biography",
];

/**
 * Load all matching compendium pack indexes in parallel and deduplicate by
 * `(documentName, type, normalizedName)` in priority order
 * (world -> module -> preferred -> system). Earlier packs win on collision
 * unless the earlier copy has no rules text and a later copy does, so a blank
 * import cannot replace a described SRD entry.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string[]} [options.documentTypes]
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.fields]
 * @returns {Promise<Array<object>>}
 */
export async function getCompendiumSearchIndex(
  packs,
  {
    documentTypes = ["Item", "Actor"],
    preferredIds = [],
    systemId = DEFAULT_SYSTEM_ID,
    includeWorld = true,
    fields = DEFAULT_SEARCH_INDEX_FIELDS,
  } = {}
) {
  const ordered = getSystemCompendiumPacks(packs, {
    documentTypes,
    preferredIds,
    systemId,
    includeWorld,
  });

  const settled = await Promise.allSettled(
    ordered.map(async (pack) => {
      if (typeof pack.getIndex !== "function") return { pack, index: [] };
      const indexFields = [...new Set([...(fields || []), ...RULES_TEXT_INDEX_FIELDS])];
      const index = await pack.getIndex({ fields: indexFields });
      return { pack, index: index ?? [] };
    })
  );

  const chosen = new Map();
  const results = [];

  for (const outcome of settled) {
    if (outcome.status !== "fulfilled") continue;
    const { pack, index } = outcome.value;
    const packId = packCollectionId(pack);
    const documentName = getPackDocumentName(pack) || "Item";
    const packLabel = String(pack.metadata?.label || pack.title || packId);
    const packageType = String(pack.metadata?.packageType || "").toLowerCase();

    for (const entry of index) {
      const name = String(entry?.name || "").trim();
      const nameKey = normalizeNameKey(name);
      if (!nameKey) continue;
      const type = String(entry?.type || "").trim();
      const dedupeKey = `${documentName}:${type.toLowerCase()}:${nameKey}`;
      const current = chosen.get(dedupeKey);
      if (current && preferDescribedDuplicate(current, entry) === current) continue;

      const id = String(entry._id || "");
      const uuid =
        entry.uuid || (packId && id ? `Compendium.${packId}.${documentName}.${id}` : "");
      const rawSource = readNested(entry, ["system", "source"]);
      const source = formatSourceLabel(rawSource, { uuid });
      const rawSpellLevel = readNested(entry, ["system", "spellLevel"]);
      const spellLevel =
        type === "spell" && rawSpellLevel !== undefined && rawSpellLevel !== null && rawSpellLevel !== ""
          ? Number(rawSpellLevel)
          : null;
      const featType = type === "feat" ? String(readNested(entry, ["system", "featType"]) || "").trim() : "";
      const featureType = type === "feature" ? String(readNested(entry, ["system", "featureType"]) || "").trim() : "";
      const equipmentType = type === "equipment" ? String(readNested(entry, ["system", "equipmentType"]) || "").trim() : "";
      const classType = type === "class" ? String(readNested(entry, ["system", "classType"]) || "").trim() : "";
      const isVariant = type === "class" && (readNested(entry, ["system", "isVariant"]) === true || /\bvariant\b/i.test(classType));
      const variantOf = type === "class" ? String(readNested(entry, ["system", "variantOf"]) || "").trim() : "";
      const rawCr =
        readNested(entry, ["system", "details", "cr"]) ??
        readNested(entry, ["system", "details", "challengeRating"]);
      const cr = documentName === "Actor" && rawCr !== undefined && rawCr !== null && rawCr !== "" ? String(rawCr) : "";

      const item = {
        uuid,
        id,
        name,
        nameLower: nameKey,
        documentName,
        type,
        img: String(entry?.img || ""),
        source,
        sourceLower: source.toLowerCase(),
        packId,
        packLabel,
        packageType,
        spellLevel: Number.isFinite(spellLevel) ? spellLevel : null,
        featType,
        featureType,
        equipmentType,
        classType,
        isVariant,
        variantOf,
        cr,
      };
      item.category = getCompendiumEntryCategory(item);
      item.hasRulesText = hasRulesText(entry);
      chosen.set(dedupeKey, item);
      if (current) {
        const idx = results.indexOf(current);
        if (idx >= 0) results[idx] = item;
      } else {
        results.push(item);
      }
    }
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

/**
 * Add world Items and Actors that are not already represented in a compendium
 * search index. Compendium entries win when the same type and name already exist,
 * unless the compendium copy has no rules text and the world copy does.
 *
 * @param {Array<object>} entries
 * @param {Iterable<object>} documents
 * @param {string} documentName
 * @returns {Array<object>}
 */
export function appendWorldSearchEntries(entries, documents, documentName = "Item") {
  const results = Array.isArray(entries) ? entries.slice() : [];
  const chosen = new Map(
    results.map((entry) => [
      `${entry.documentName}:${String(entry.type || "").toLowerCase()}:${entry.nameLower || normalizeNameKey(entry.name)}`,
      entry,
    ])
  );

  for (const doc of documents || []) {
    const name = String(doc?.name || "").trim();
    const nameKey = normalizeNameKey(name);
    if (!nameKey) continue;
    const type = String(doc?.type || "").trim();
    const dedupeKey = `${documentName}:${type.toLowerCase()}:${nameKey}`;
    const current = chosen.get(dedupeKey);
    if (current && preferDescribedDuplicate(current, doc) === current) continue;

    const rawSource = documentName === "Actor"
      ? (doc?.system?.details?.source || doc?.system?.source || "")
      : (doc?.system?.source || "");
    const uuid = String(doc?.uuid || "");
    const source = formatSourceLabel(rawSource, { uuid });
    const rawSpellLevel = doc?.system?.spellLevel;
    const spellLevel =
      type === "spell" && rawSpellLevel !== undefined && rawSpellLevel !== null && rawSpellLevel !== ""
        ? Number(rawSpellLevel)
        : null;
    const featureType = type === "feature" ? String(doc?.system?.featureType || "").trim() : "";
    const classType = type === "class" ? String(doc?.system?.classType || "").trim() : "";
    const rawCr = doc?.system?.details?.cr ?? doc?.system?.details?.challengeRating;
    const item = {
      uuid,
      id: String(doc?.id || doc?._id || ""),
      name,
      nameLower: nameKey,
      documentName,
      type,
      img: String(doc?.img || ""),
      source,
      sourceLower: source.toLowerCase(),
      packId: "",
      packLabel: "World",
      packageType: "world",
      spellLevel: Number.isFinite(spellLevel) ? spellLevel : null,
      featType: type === "feat" ? String(doc?.system?.featType || "").trim() : "",
      featureType,
      equipmentType: type === "equipment" ? String(doc?.system?.equipmentType || "").trim() : "",
      classType,
      isVariant: type === "class" && (doc?.system?.isVariant === true || /\bvariant\b/i.test(classType)),
      variantOf: type === "class" ? String(doc?.system?.variantOf || "").trim() : "",
      cr: documentName === "Actor" && rawCr !== undefined && rawCr !== null && rawCr !== "" ? String(rawCr) : "",
    };
    item.category = getCompendiumEntryCategory(item);
    item.hasRulesText = hasRulesText(doc);
    chosen.set(dedupeKey, item);
    if (current) {
      const idx = results.indexOf(current);
      if (idx >= 0) results[idx] = item;
    } else {
      results.push(item);
    }
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return results;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function scoreNameMatch(nameLower, queryLower, tokens, wordRegex) {
  if (!queryLower) return 0;
  if (nameLower === queryLower) return 0;
  if (nameLower.startsWith(queryLower)) return 1;
  if (wordRegex && wordRegex.test(nameLower)) return 2;
  if (nameLower.includes(queryLower)) return 3;
  for (const token of tokens) {
    if (!nameLower.includes(token)) return -1;
  }
  return 4;
}

/**
 * Filter and rank cached compendium search entries by query, category, and optional gear subtype.
 *
 * @param {Array<object>} entries
 * @param {object} [options]
 * @param {string} [options.query]
 * @param {string} [options.category]
 * @param {string} [options.gearType]
 * @param {number} [options.limit]
 * @returns {{ items: Array<object>, total: number, truncated: boolean }}
 */
export function filterCompendiumSearchEntries(
  entries,
  { query = "", category = "all", gearType = "all", limit = 100 } = {}
) {
  const list = Array.isArray(entries) ? entries : [];
  const rawCategory = String(category || "all").toLowerCase();
  const isDirectGearType = GEAR_ITEM_TYPES.has(rawCategory);
  const wantCategory = isDirectGearType ? "gear" : rawCategory;
  const wantGearType = isDirectGearType
    ? rawCategory
    : wantCategory === "gear"
      ? String(gearType || "all").toLowerCase()
      : "all";
  const queryLower = normalizeNameKey(query);
  const tokens = queryLower ? queryLower.split(" ").filter(Boolean) : [];
  const wordRegex = queryLower ? new RegExp(`\\b${escapeRegExp(queryLower)}`) : null;

  const matched = [];
  for (const item of list) {
    if (wantCategory !== "all" && item.category !== wantCategory) continue;
    if (wantGearType !== "all" && String(item.type || "").toLowerCase() !== wantGearType) continue;
    const score = scoreNameMatch(item.nameLower, queryLower, tokens, wordRegex);
    if (score < 0) continue;
    matched.push({ item, score });
  }

  if (queryLower) {
    matched.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name));
  }

  const total = matched.length;
  const max = Number.isFinite(limit) && limit > 0 ? limit : total;
  const items = matched.slice(0, max).map((m) => m.item);
  return { items, total, truncated: total > items.length };
}
