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

import { applyClassVariantLink, resolveClassVariant } from "./srd-variant-classes.mjs";
import { isFlawType, isTraitType } from "./flaws.mjs";

const DEFAULT_SYSTEM_ID = "cts-dnd-35";

const CLASS_VARIANT_INDEX_FIELDS = ["system.classType", "system.isVariant", "system.variantOf"];

/** Index fields for character / level-up class pickers (list + availability, not full Item docs). */
export const WIZARD_CLASS_INDEX_FIELDS = [
  "system.source",
  "system.classType",
  "system.isVariant",
  "system.variantOf",
  "system.startingGold",
  "system.skillRanksPerLevel",
  "system.classSkills",
  "system.hitDie",
  "system.requirements",
  "system.spellcasting.domainSlots",
  "system.spellcasting.type",
];

/** Index fields for feat / flaw pickers. */
export const WIZARD_FEAT_INDEX_FIELDS = [
  "system.source",
  "system.featType",
  "system.prerequisites",
];

/** Index fields for spell pickers. */
export const WIZARD_SPELL_INDEX_FIELDS = [
  "system.source",
  "system.spellLevel",
  "system.classLevels",
];

/** Index fields used to detect warlock-style invocation features without hydrating every feature. */
export const WIZARD_FEATURE_INDEX_FIELDS = [
  "system.source",
  "system.classSource",
  "system.spellLevel",
  "system.featureType",
];

/** Index fields for the template picker list. Adjustments and writeups load on selection. */
export const WIZARD_TEMPLATE_INDEX_FIELDS = [
  "system.source",
  "system.templateKind",
  "system.levelAdjustment",
  "system.crAdjustment",
  "system.crDelta",
];

/** Index fields for the race picker list. Writeups load when a race is selected. */
export const WIZARD_RACE_INDEX_FIELDS = [
  "system.source",
  "system.size",
  "system.speed",
  "system.levelAdjustment",
  "system.racialHitDice",
  "system.abilities",
  "system.variantOf",
];

/** Index fields for the starting-gear list. */
export const WIZARD_GEAR_INDEX_FIELDS = [
  "system.source",
  "system.price",
  "system.weight",
  "system.equipmentType",
  "system.weaponSize",
  "system.damageSize",
  "system.damageType",
  "system.damageFormula",
  "system.damage",
  "system.size",
];

function carryClassVariantLink(winner, rows) {
  if (!winner) return winner;
  const entry = winner.entry || winner;
  if (String(entry?.type || winner.type || "") !== "class") return winner;
  if (resolveClassVariant(entry).variantOf) {
    applyClassVariantLink(entry);
    return winner;
  }
  for (const row of rows || []) {
    const other = row?.entry || row;
    const link = resolveClassVariant(other);
    if (!link.variantOf) continue;
    applyClassVariantLink(entry, link);
    break;
  }
  return winner;
}

function unionSpellClassLevels(...values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    for (const part of String(value || "").split(",")) {
      const cleaned = part.replace(/\s+/g, " ").trim();
      const key = cleaned.toLowerCase();
      if (!cleaned || seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out.join(", ");
}

function carrySpellClassLevels(winner, rows) {
  if (!winner) return winner;
  const entry = winner.entry || winner;
  if (String(entry?.type || winner.type || "") !== "spell") return winner;
  const merged = unionSpellClassLevels(...(rows || []).map((row) => (row?.entry || row)?.system?.classLevels));
  if (!merged) return winner;
  entry.system ??= {};
  entry.system.classLevels = merged;
  return winner;
}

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

const THIRD_EDITION_30_SOURCE_RX = /\b3\.0\b|master(?:s)? of the wild|deities and demigods|epic level handbook|defenders of the faith|song and silence|sword and fist|tome and blood|oriental adventures|^(?:the )?psionics handbook\b/i;

function duplicateSourceText(doc) {
  const entry = doc?.entry || doc;
  return String(
    entry?.system?.source
    || entry?.source
    || entry?.rawSource
    || doc?.system?.source
    || doc?.source
    || ""
  ).trim();
}

function duplicateItemType(doc) {
  const entry = doc?.entry || doc;
  return String(entry?.type || doc?.type || "").trim().toLowerCase();
}

/**
 * 3.0 reprints stay available when they are the only copy. When a 3.5 copy of
 * the same feat exists, the 3.5 copy wins so obsolete prerequisites such as
 * Ambidexterity do not hide the feat.
 * @param {object} [doc]
 * @returns {number}
 */
export function featEditionRank(doc) {
  const source = duplicateSourceText(doc);
  const uuid = String(doc?.uuid || doc?.entry?.uuid || "");
  if (/\b3\.5\b|v\.3\.5|\bsrd\b/i.test(source) || uuid.includes("cts-dnd-35.srd-")) return 2;
  if (THIRD_EDITION_30_SOURCE_RX.test(source)) return 0;
  return 1;
}

/**
 * Prefer a described copy, then a 3.5 feat over a 3.0 reprint of the same name.
 * Non-feat items keep the described-copy rule and pack order.
 *
 * @param {object|undefined} current
 * @param {object} incoming
 * @param {object} [options]
 * @param {boolean} [options.incomingWinsTies]
 * @returns {object}
 */
export function preferFeatDuplicate(current, incoming, options = {}) {
  if (!current) return incoming;
  const currentType = duplicateItemType(current);
  const incomingType = duplicateItemType(incoming);
  if (currentType && currentType !== "feat" && incomingType && incomingType !== "feat") {
    return preferDescribedDuplicate(current, incoming, options);
  }
  const described = preferDescribedDuplicate(current, incoming, options);
  const currentHas = hasRulesText(current);
  const incomingHas = hasRulesText(incoming);
  if (currentHas !== incomingHas) return described;
  const currentRank = featEditionRank(current);
  const incomingRank = featEditionRank(incoming);
  if (incomingRank !== currentRank) return incomingRank > currentRank ? incoming : current;
  return described;
}

let packIndexGeneration = 0;
const packIndexCache = new WeakMap();
const itemDocumentCache = new Map();

/**
 * Drop cached pack indexes and hydrated item lists after imports or pack edits.
 */
export function invalidateCompendiumPackCache() {
  packIndexGeneration += 1;
  itemDocumentCache.clear();
}

function indexFieldsKey(fields) {
  return [...new Set((fields || []).filter(Boolean))].sort().join(",");
}

const PACK_INDEX_TIMEOUT_MS = 15000;
const RULES_TEXT_COLLISION_LIMIT = 200;

function withPackIndexTimeout(promise, pack, timeoutMs = PACK_INDEX_TIMEOUT_MS) {
  let timer = 0;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const id = packCollectionId(pack) || "unknown";
      reject(new Error(`Timed out indexing ${id}`));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function getCachedPackIndex(pack, fields) {
  if (!pack || typeof pack.getIndex !== "function") return [];
  let cached = packIndexCache.get(pack);
  if (!cached || cached.generation !== packIndexGeneration) {
    cached = { generation: packIndexGeneration, byKey: new Map() };
    packIndexCache.set(pack, cached);
  }
  const key = indexFieldsKey(fields);
  if (!cached.byKey.has(key)) {
    const pending = withPackIndexTimeout(
      Promise.resolve(pack.getIndex({ fields: [...new Set(fields)] })),
      pack
    )
      .then((index) => index ?? [])
      .catch((err) => {
        cached.byKey.delete(key);
        throw err;
      });
    cached.byKey.set(key, pending);
  }
  return cached.byKey.get(key);
}

function mergeRulesText(entry, rulesEntry) {
  if (!entry || !rulesEntry) return entry;
  const description = rulesEntry.system?.description ?? rulesEntry.description;
  const biography = rulesEntry.system?.details?.biography ?? rulesEntry.biography;
  return {
    ...entry,
    description: entry.description ?? description,
    biography: entry.biography ?? biography,
    system: {
      ...(entry.system || {}),
      description: entry.system?.description ?? description,
      details: {
        ...(entry.system?.details || {}),
        biography: entry.system?.details?.biography ?? biography,
      },
    },
  };
}

const DOCUMENT_BATCH = 100;

// Use Foundry's multi-ID query for large catalogs. One socket request per
// feature at ready can queue thousands of requests ahead of a wizard render.
// Each ID query scans the pack, so a filtered subset goes in fewer, larger requests.
const FILTERED_DOCUMENT_BATCH = 1000;

async function loadDocumentsById(pack, ids, batchSize = DOCUMENT_BATCH) {
  const idList = [...ids].filter(Boolean);
  const docs = [];
  for (let i = 0; i < idList.length; i += batchSize) {
    const chunk = idList.slice(i, i + batchSize);
    if (typeof pack.getDocuments === "function" && (chunk.length > 4 || !pack.getDocument)) {
      try {
        const loaded = await pack.getDocuments({ _id__in: chunk });
        const byId = new Map(loaded.map((doc) => [doc.id || doc._id, doc]));
        for (const id of chunk) if (byId.has(id)) docs.push(byId.get(id));
        continue;
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Failed to load a batch from ${packCollectionId(pack)}.`, err);
      }
    }
    if (typeof pack.getDocument !== "function") continue;
    for (let j = 0; j < chunk.length; j += 8) {
      const loaded = await Promise.all(chunk.slice(j, j + 8).map(async (id) => {
        try { return await pack.getDocument(id); } catch { return null; }
      }));
      docs.push(...loaded.filter(Boolean));
    }
  }
  return docs;
}

async function attachRulesText(rows, idKey = "entry") {
  const idsByPack = new Map();
  for (const row of rows || []) {
    if (!row?.pack) continue;
    const source = idKey === "row" ? row : row?.[idKey] ?? row;
    const id = source?._id || source?.id;
    if (!id) continue;
    if (!idsByPack.has(row.pack)) idsByPack.set(row.pack, new Set());
    idsByPack.get(row.pack).add(id);
  }
  if (!idsByPack.size) return;
  const maps = new Map();
  await Promise.all([...idsByPack.entries()].map(async ([pack, ids]) => {
    const map = new Map();
    try {
      // Comparing duplicate writeups is optional. Never block a picker on it.
      for (const doc of await withPackIndexTimeout(loadDocumentsById(pack, ids), pack, 1000)) {
        const id = doc?.id || doc?._id;
        if (id) map.set(id, doc);
      }
    } catch {
      /* leave this pack without rules text */
    }
    maps.set(pack, map);
  }));
  for (const row of rows || []) {
    const source = idKey === "row" ? row : row?.[idKey] ?? row;
    const id = source?._id || source?.id;
    const rules = maps.get(row.pack)?.get(id);
    if (!rules) continue;
    if (idKey === "row") Object.assign(row, mergeRulesText(row, rules));
    else row[idKey] = mergeRulesText(row[idKey], rules);
  }
}

function residentIndex(pack) {
  // Foundry provides the basic name/type index with the world data.
  const index = pack.index;
  return (index?.size ?? index?.length) ? index : null;
}

async function packMayContainItemType(pack, wantType) {
  if (!wantType) return true;
  const index = residentIndex(pack) ?? await getCachedPackIndex(pack, ["name", "type"]);
  for (const entry of index.values()) {
    if (!entry?.type || entry.type === wantType) return true;
  }
  return false;
}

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
  const candidates = new Map();
  const results = [];
  const wantType = String(itemType || "").trim();
  const indexFields = [...new Set([
    ...(fields || []),
    "name",
    "type",
    "system.source",
    ...(wantType === "class" ? CLASS_VARIANT_INDEX_FIELDS : []),
    ...(wantType === "spell" ? ["system.classLevels"] : []),
  ])];

  const loaded = await Promise.all(ordered.map(async (pack) => {
    if (typeof pack.getIndex !== "function") return { pack, index: [] };
    try {
      if (!(await packMayContainItemType(pack, wantType))) return { pack, index: [] };
      return { pack, index: await getCachedPackIndex(pack, indexFields) };
    } catch {
      return { pack, index: [] };
    }
  }));

  for (const { pack, index } of loaded) {
    const collection = packCollectionId(pack);
    for (const entry of index ?? []) {
      if (wantType && entry?.type && entry.type !== wantType) continue;
      const nameKey = normalizeNameKey(entry?.name);
      const key = nameKey ? `${String(entry?.type || "").toLowerCase()}:${nameKey}` : "";
      if (!key) continue;
      const uuid = entry.uuid || (collection && entry._id ? `Compendium.${collection}.Item.${entry._id}` : "");
      const row = { pack, entry, uuid };
      if (!candidates.has(key)) candidates.set(key, []);
      candidates.get(key).push(row);
    }
  }

  const collisions = [];
  for (const rows of candidates.values()) {
    if (rows.length > 1) collisions.push(...rows);
  }
  // A full import duplicates thousands of names. Hydrating every collision
  // leaves the Character Wizard and feat pickers waiting on document loads.
  if (collisions.length && collisions.length <= RULES_TEXT_COLLISION_LIMIT) {
    await attachRulesText(collisions);
  }

  for (const rows of candidates.values()) {
    let winner = null;
    for (const row of rows) winner = preferFeatDuplicate(winner, row);
    if (winner) results.push(carrySpellClassLevels(carryClassVariantLink(winner, rows), rows));
  }

  return results;
}

/**
 * Lightweight Item-shaped stubs from pack indexes for wizard / picker UIs.
 * Prefer this over `getCompendiumItemDocuments` when only list fields are needed;
 * hydrate a selected row with `fromUuid` when full system data is required.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} [options.itemType]
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.fields]
 * @returns {Promise<Array<{ uuid: string, id: string, name: string, type: string, img: string, system: object }>>}
 */
export async function getCompendiumItemChoiceDocs(
  packs,
  { itemType = "", preferredIds = [], systemId = DEFAULT_SYSTEM_ID, includeWorld = true, fields = [] } = {}
) {
  const wantType = String(itemType || "").trim();
  const indexed = await getCompendiumItemIndex(packs, {
    itemType: wantType,
    preferredIds,
    systemId,
    includeWorld,
    fields,
  });
  return indexed.map(({ entry, uuid }) => ({
    uuid,
    id: String(entry?._id || entry?.id || ""),
    name: String(entry?.name || ""),
    type: String(entry?.type || wantType || ""),
    img: String(entry?.img || ""),
    system: entry?.system && typeof entry.system === "object" ? entry.system : {},
  }));
}

async function loadPackWinnerDocuments(pack, ids, wantType, batchSize) {
  const docs = await loadDocumentsById(pack, ids, batchSize);
  return wantType ? docs.filter((doc) => doc.type === wantType) : docs;
}

/**
 * Load and deduplicate full Item documents of `itemType` across all matching packs.
 * Checks each pack's index first so unrelated packs (e.g. thousands of features
 * or equipment items) are never hydrated when searching for a specific type.
 * Large sets of winner IDs are fetched in batches, preserving index order.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} options.itemType
 * @param {string[]} [options.preferredIds]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.fields]  Extra index fields read by `filter`.
 * @param {(entry: object) => boolean} [options.filter]  Hydrate only matching index entries.
 * @param {string} [options.filterKey]  Cache name for `filter`.
 * @returns {Promise<Array>}
 */
export async function getCompendiumItemDocuments(
  packs,
  {
    itemType, preferredIds = [], systemId = DEFAULT_SYSTEM_ID, includeWorld = true,
    fields = [], filter = null, filterKey = "",
  } = {}
) {
  const wantType = String(itemType || "").trim();
  const runtimeCache = typeof game !== "undefined" && packs === game.packs && (!filter || Boolean(filterKey));
  const cacheKey = runtimeCache
    ? `${wantType}|${preferredIds.join(",")}|${systemId}|${includeWorld ? 1 : 0}|${filter ? filterKey : ""}|${packIndexGeneration}`
    : "";
  if (cacheKey && itemDocumentCache.has(cacheKey)) return itemDocumentCache.get(cacheKey);


  const load = (async () => {
    const indexed = await getCompendiumItemIndex(packs, {
      itemType: wantType,
      preferredIds,
      systemId,
      includeWorld,
      fields,
    });
    const winnersByPack = new Map();
    for (const row of indexed) {
      if (!row?.pack) continue;
      if (filter && !filter(row.entry)) continue;
      if (!winnersByPack.has(row.pack)) winnersByPack.set(row.pack, new Set());
      const id = row.entry?._id || row.entry?.id;
      if (id) winnersByPack.get(row.pack).add(id);
    }

    const docs = [];
    const loadedPacks = await Promise.all(
      [...winnersByPack.entries()].map(([pack, ids]) => loadPackWinnerDocuments(
        pack, ids, wantType, filter ? FILTERED_DOCUMENT_BATCH : DOCUMENT_BATCH
      ))
    );

    const chosen = new Map();
    for (const loaded of loadedPacks) {
      for (const doc of loaded) {
        const nameKey = normalizeNameKey(doc?.name);
        const key = nameKey ? `${String(doc?.type || "").toLowerCase()}:${nameKey}` : "";
        if (!key) continue;
        const current = chosen.get(key);
        const winner = preferFeatDuplicate(current, doc);
        if (winner?.type === "class") {
          const link = resolveClassVariant(winner);
          const other = winner === doc ? current : doc;
          applyClassVariantLink(winner, link.variantOf ? link : resolveClassVariant(other));
        }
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
  })();

  if (cacheKey) {
    itemDocumentCache.set(cacheKey, load);
    load.catch(() => itemDocumentCache.delete(cacheKey));
  }
  return load;
}

/**
 * Load every Item document of `itemType` from matching packs.
 * Unlike `getCompendiumItemDocuments`, duplicate names from different packs are kept
 * so a later copy can fill mechanics an earlier import left blank.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} options.itemType
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @returns {Promise<Array>}
 */
/**
 * Index stubs for every matching Item copy. Duplicate names are kept so a later
 * pack can fill mechanics an earlier import left blank. Does not hydrate documents.
 *
 * @param {Iterable|Map|Array} packs
 * @param {object} [options]
 * @param {string} [options.itemType]
 * @param {string} [options.systemId]
 * @param {boolean} [options.includeWorld]
 * @param {string[]} [options.fields]
 * @returns {Promise<Array<{ uuid: string, id: string, name: string, type: string, img: string, flags: object, system: object }>>}
 */
export async function getAllCompendiumItemChoiceDocs(
  packs,
  { itemType = "", systemId = DEFAULT_SYSTEM_ID, includeWorld = true, fields = [] } = {}
) {
  const wantType = String(itemType || "").trim();
  const ordered = getSystemItemPacks(packs, { systemId, includeWorld });
  const indexFields = [...new Set(["name", "type", "img", ...(fields || [])])];
  const docs = [];

  const loaded = await Promise.all(ordered.map(async (pack) => {
    if (typeof pack.getIndex !== "function") return { pack, index: [] };
    try {
      if (!(await packMayContainItemType(pack, wantType))) return { pack, index: [] };
      return { pack, index: await getCachedPackIndex(pack, indexFields) };
    } catch {
      return { pack, index: [] };
    }
  }));

  for (const { pack, index } of loaded) {
    const collection = packCollectionId(pack);
    for (const entry of index ?? []) {
      if (wantType && entry?.type && entry.type !== wantType) continue;
      const id = String(entry?._id || entry?.id || "");
      const uuid = entry.uuid || (collection && id ? `Compendium.${collection}.Item.${id}` : "");
      docs.push({
        uuid,
        id,
        name: String(entry?.name || ""),
        type: String(entry?.type || wantType || ""),
        img: String(entry?.img || ""),
        flags: entry?.flags && typeof entry.flags === "object" ? entry.flags : {},
        system: entry?.system && typeof entry.system === "object" ? entry.system : {},
      });
    }
  }
  return docs;
}

export async function getAllCompendiumItemDocuments(
  packs,
  { itemType, systemId = DEFAULT_SYSTEM_ID, includeWorld = true } = {}
) {
  const wantType = String(itemType || "").trim();
  const runtimeCache = typeof game !== "undefined" && packs === game.packs;
  const cacheKey = runtimeCache
    ? `all|${wantType}|${systemId}|${includeWorld ? 1 : 0}|${packIndexGeneration}`
    : "";
  if (cacheKey && itemDocumentCache.has(cacheKey)) return itemDocumentCache.get(cacheKey);

  const load = (async () => {
    const ordered = getSystemItemPacks(packs, { systemId, includeWorld });
    const docs = [];
    for (const pack of ordered) {
      let index = [];
      try {
        index = typeof pack.getIndex === "function" ? await pack.getIndex() : [];
      } catch {
        continue;
      }
      const ids = [];
      for (const entry of index ?? []) {
        if (wantType && entry?.type && entry.type !== wantType) continue;
        const id = entry?._id || entry?.id;
        if (id) ids.push(id);
      }
      if (!ids.length) continue;
      const loaded = await loadPackWinnerDocuments(pack, ids, wantType);
      docs.push(...loaded);
    }
    return docs;
  })();

  if (cacheKey) {
    itemDocumentCache.set(cacheKey, load);
    load.catch(() => itemDocumentCache.delete(cacheKey));
  }
  return load;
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
  { key: "spell", label: "Spells" },
  { key: "feat", label: "Feats" },
  { key: "flaw", label: "Flaws" },
  { key: "trait", label: "Traits" },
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
  if (type === "feat") {
    const featType = String(entry?.featType ?? entry?.system?.featType ?? "").trim();
    if (isFlawType(featType)) return "flaw";
    if (isTraitType(featType) || /\(trait\)\s*$/i.test(String(entry?.name || ""))) return "trait";
    return "feat";
  }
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
 * @param {Iterable<object>} [options.worldItems]
 * @param {Iterable<object>} [options.worldActors]
 * @param {(entries: object[]) => void} [options.onProgress] Searchable snapshots during slow loads.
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
    worldItems = [],
    worldActors = [],
    onProgress,
  } = {}
) {
  const ordered = getSystemCompendiumPacks(packs, {
    documentTypes,
    preferredIds,
    systemId,
    includeWorld,
  });

  // Keep pack priority independent of network completion order. Coalesce
  // bursts of responses, and avoid building two lists on a fast connection.
  const loaded = ordered.map((pack) => ({ pack, index: residentIndex(pack) ?? [] }));
  let previewTimer;
  function schedulePreview(delay) {
    if (!onProgress || previewTimer) return;
    previewTimer = setTimeout(() => {
      previewTimer = null;
      onProgress(searchResults(searchCandidates(loaded)));
    }, delay);
  }
  schedulePreview(60);
  try {
    await Promise.all(loaded.map(async (row) => {
      if (typeof row.pack.getIndex !== "function") return;
      try {
        row.index = await getCachedPackIndex(row.pack, fields);
        schedulePreview(350);
      } catch (err) {
        // Keep the basic index searchable if a pack cannot provide extra fields.
        console.warn(`CTS 3.5e SRD | Unable to index ${packCollectionId(row.pack)}.`, err);
      }
    }));
    const candidates = searchCandidates(loaded);
    await compareSearchDuplicates(candidates, worldItems, worldActors);
    return searchResults(candidates);
  } finally {
    clearTimeout(previewTimer);
  }
}

function searchCandidates(loaded) {
  const candidates = new Map();
  for (const { pack, index } of loaded) {
    const packId = packCollectionId(pack);
    const documentName = getPackDocumentName(pack) || "Item";
    const packLabel = String(pack.metadata?.label || pack.title || packId);
    const packageType = String(pack.metadata?.packageType || "").toLowerCase();

    for (const entry of index.values()) {
      const name = String(entry?.name || "").trim();
      const nameKey = normalizeNameKey(name);
      if (!nameKey) continue;
      const type = String(entry?.type || "").trim();
      const dedupeKey = `${documentName}:${type.toLowerCase()}:${nameKey}`;
      const id = String(entry._id || "");
      const uuid =
        entry.uuid || (packId && id ? `Compendium.${packId}.${documentName}.${id}` : "");
      if (!candidates.has(dedupeKey)) candidates.set(dedupeKey, []);
      candidates.get(dedupeKey).push({
        pack,
        entry,
        packId,
        documentName,
        packLabel,
        packageType,
        id,
        uuid,
        name,
        nameKey,
        type,
      });
    }
  }

  return candidates;
}

async function compareSearchDuplicates(candidates, worldItems, worldActors) {
  const worldKeys = new Set();
  for (const doc of worldItems || []) {
    const nameKey = normalizeNameKey(doc?.name);
    if (nameKey) worldKeys.add(`Item:${String(doc?.type || "").toLowerCase()}:${nameKey}`);
  }
  for (const doc of worldActors || []) {
    const nameKey = normalizeNameKey(doc?.name);
    if (nameKey) worldKeys.add(`Actor:${String(doc?.type || "").toLowerCase()}:${nameKey}`);
  }

  const needRules = [];
  for (const [key, rows] of candidates) {
    if (rows.length > 1 || worldKeys.has(key)) needRules.push(...rows);
  }
  // A full import duplicates thousands of SRD names. Loading every colliding
  // document just to compare writeups leaves search stuck on "Indexing".
  // Pack order already prefers the imported copy; only compare writeups when
  // the collision set is small enough to load quickly.
  if (needRules.length && needRules.length <= RULES_TEXT_COLLISION_LIMIT) await attachRulesText(needRules);
}

function searchResults(candidates) {
  const results = [];
  for (const rows of candidates.values()) {
    let winner = null;
    for (const row of rows) winner = preferFeatDuplicate(winner, row);
    if (!winner) continue;
    carryClassVariantLink(winner, rows);
    const { pack, entry, packId, documentName, packLabel, packageType, id, uuid, name, nameKey, type } = winner;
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
    const classType = type === "class" ? String(readNested(entry, ["system", "classType"]) || entry?.classType || "").trim() : "";
    const classLink = type === "class"
      ? resolveClassVariant({
        name,
        classType,
        isVariant: readNested(entry, ["system", "isVariant"]) === true || entry?.isVariant === true,
        variantOf: readNested(entry, ["system", "variantOf"]) || entry?.variantOf || "",
        description: readNested(entry, ["system", "description"]) || "",
        system: entry?.system,
      })
      : { isVariant: false, variantOf: "" };
    const isVariant = classLink.isVariant;
    const variantOf = classLink.variantOf;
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
    results.push(item);
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  return collapseWeaponEquipmentDuplicates(results);
}

/**
 * Hide an equipment copy when the same gear name already exists as a weapon.
 * Imported PHB weapons sometimes land as equipment with no damage, beside the
 * real weapon entry.
 *
 * @param {Array<object>} entries
 * @returns {Array<object>}
 */
export function collapseWeaponEquipmentDuplicates(entries) {
  const list = Array.isArray(entries) ? entries : [];
  const weaponNames = new Set();
  for (const entry of list) {
    if (entry?.documentName && entry.documentName !== "Item") continue;
    if (String(entry?.type || "").toLowerCase() !== "weapon") continue;
    const key = entry.nameLower || normalizeNameKey(entry.name);
    if (key) weaponNames.add(key);
  }
  if (!weaponNames.size) return list;
  return list.filter((entry) => {
    if (entry?.documentName && entry.documentName !== "Item") return true;
    if (String(entry?.type || "").toLowerCase() !== "equipment") return true;
    const key = entry.nameLower || normalizeNameKey(entry.name);
    return !key || !weaponNames.has(key);
  });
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
    if (current && preferFeatDuplicate(current, doc) === current) {
      if (type === "class" && !String(current.variantOf || "").trim()) {
        const link = resolveClassVariant(doc);
        if (link.variantOf) {
          current.variantOf = link.variantOf;
          current.isVariant = true;
        }
      }
      continue;
    }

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
    if (type === "class") {
      const link = resolveClassVariant({
        name,
        classType: item.classType,
        isVariant: item.isVariant,
        variantOf: item.variantOf || current?.variantOf || "",
        description: doc?.system?.description || "",
        system: doc?.system,
      });
      item.isVariant = link.isVariant;
      item.variantOf = link.variantOf;
    }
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
  return collapseWeaponEquipmentDuplicates(results);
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
  const rawCategory = String(category || "all").toLowerCase() || "all";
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
