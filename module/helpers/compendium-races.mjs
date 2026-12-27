/**
 * Register race Items from compendiums and the world into the playable race list.
 * Character creation already reads CTSDND35.races, so imported and Hero Lab races
 * become selectable once they are registered.
 *
 * The picker only needs names and list metadata. Full writeups load when a race
 * is selected, or when a character already using that race is prepared.
 */

import { CTSDND35 } from "./config.mjs";
import { getAllCompendiumItemChoiceDocs, WIZARD_RACE_INDEX_FIELDS } from "./compendium-packs.mjs";
import { bonusesFromItem, compactBonuses } from "./item-bonuses.mjs";
import { parseFavoredClass, racialAbilityAdjustments } from "./racial-traits.mjs";

const SIZE_KEYS = new Set(["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"]);

const RACE_PARENT_ALIASES = {
  drow: "Elf",
  duergar: "Dwarf",
  "gray dwarf": "Dwarf",
  svirfneblin: "Gnome",
  "deep gnome": "Gnome",
};

function raceSlug(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function abilityMods(system) {
  const abilities = {};
  const source = system?.abilities && typeof system.abilities === "object" ? system.abilities : {};
  for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
    const value = Math.trunc(Number(source[key]) || 0);
    if (value) abilities[key] = value;
  }
  return abilities;
}

function hasAbilityMods(abilities) {
  return Object.values(abilities || {}).some((value) => Math.trunc(Number(value) || 0) !== 0);
}

function raceLabelKey(label) {
  return String(label || "").trim().toLowerCase();
}

function parentLabelMap(races = CTSDND35.races) {
  const labels = new Map();
  for (const race of Object.values(races || {})) {
    const label = String(race?.label || "").trim();
    if (label) labels.set(label.toLowerCase(), label);
  }
  return labels;
}

/**
 * Find the parent race an alternate race nests under.
 * Moon Elf nests under Elf, Gold Dwarf under Dwarf, and Half-moon elf under Half-Elf.
 * @param {string} name
 * @param {Map<string, string>|Record<string, string>} [parents]
 * @param {string} [storedParent]
 * @returns {string}
 */
export function inferRaceParent(name, parents = parentLabelMap(), storedParent = "") {
  const labels = parents instanceof Map
    ? parents
    : new Map(Object.entries(parents || {}).map(([key, value]) => [String(key).toLowerCase(), value]));
  const raw = String(name || "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return "";

  const stored = String(storedParent || "").trim();
  if (stored && labels.has(stored.toLowerCase()) && stored.toLowerCase() !== lower) {
    return labels.get(stored.toLowerCase());
  }

  const alias = RACE_PARENT_ALIASES[lower];
  if (alias && labels.has(alias.toLowerCase()) && alias.toLowerCase() !== lower) {
    return labels.get(alias.toLowerCase());
  }

  const comma = raw.match(/^([^,]+),\s*(.+)$/);
  if (comma) {
    const parentKey = comma[1].trim().toLowerCase();
    if (labels.has(parentKey) && parentKey !== lower) return labels.get(parentKey);
  }

  const paren = raw.match(/^(.+?)\s*\(([^)]+)\)$/);
  if (paren) {
    const parentKey = paren[1].trim().toLowerCase();
    if (labels.has(parentKey) && parentKey !== lower) return labels.get(parentKey);
  }

  let best = "";
  for (const [key, label] of labels) {
    if (!key || key === lower) continue;
    if (lower.endsWith(` ${key}`)) {
      if (key.length > best.length) best = label;
    }
  }

  if (best && /^half[- ]/i.test(raw) && !/^half[- ]?(elf|orc|giant)$/i.test(raw)) {
    const halfKey = `half-${best.toLowerCase()}`;
    if (labels.has(halfKey)) return labels.get(halfKey);
  }
  return best;
}

/**
 * Stamp variantOf / isVariant on every registered race from names and stored parents.
 */
export function annotateRaceParents() {
  const labels = parentLabelMap();
  for (const race of Object.values(CTSDND35.races || {})) {
    if (!race) continue;
    const parent = inferRaceParent(race.label, labels, race.variantOf);
    race.variantOf = parent;
    race.isVariant = Boolean(parent);
  }
}

/**
 * Group race picker rows so alternate races nest under their parent.
 * @param {Array<object>} races
 * @param {object} [options]
 * @returns {Array<object>}
 */
export function groupRacesWithAlternates(
  races,
  { searchQuery = "", expandedParents = null, activeKey = "", selectedKeys = null } = {}
) {
  const q = String(searchQuery || "").trim().toLowerCase();
  const isExpanded = (key) => {
    if (!expandedParents || !key) return false;
    return expandedParents instanceof Set ? expandedParents.has(key) : Boolean(expandedParents[key]);
  };
  const isSelected = (key) => Boolean(key && selectedKeys instanceof Set && selectedKeys.has(key));
  const matches = (race) => raceChoiceMatchesSearch(race, q);

  const mains = [];
  const mainsByName = new Map();
  const variants = [];

  for (const race of races || []) {
    if (!race) continue;
    const parent = String(race.variantOf || "").trim();
    if (race.isVariant && parent) {
      variants.push({ race, parentKey: parent.toLowerCase() });
    } else {
      mains.push(race);
      const key = String(race.label || "").trim().toLowerCase();
      if (key && !mainsByName.has(key)) mainsByName.set(key, race);
    }
  }

  const variantsByParentKey = new Map();
  const orphans = [];
  for (const { race, parentKey } of variants) {
    const parent = mainsByName.get(parentKey);
    if (parent) {
      const list = variantsByParentKey.get(parent.key) || [];
      list.push(race);
      variantsByParentKey.set(parent.key, list);
    } else {
      orphans.push(race);
    }
  }

  const grouped = [];
  for (const main of mains) {
    const allSubs = (variantsByParentKey.get(main.key) || []).sort((a, b) =>
      String(a.label || "").localeCompare(String(b.label || ""))
    );
    const mainMatches = !q || matches(main);
    const matchingSubs = q ? allSubs.filter((sub) => matches(sub)) : allSubs;
    if (q && !mainMatches && matchingSubs.length === 0 && !main.selected) continue;

    const visibleSubs = q && !mainMatches ? matchingSubs : allSubs;
    const hasActiveOrSelectedSub = visibleSubs.some(
      (sub) => (activeKey && sub.key === activeKey) || sub.selected || isSelected(sub.key)
    );
    const expanded =
      visibleSubs.length > 0 &&
      (isExpanded(main.key) || hasActiveOrSelectedSub || main.selected || (Boolean(q) && matchingSubs.length > 0));

    grouped.push({
      ...main,
      variants: visibleSubs,
      variantCount: allSubs.length,
      hasVariants: allSubs.length > 0,
      expanded,
    });
  }

  for (const orphan of orphans) {
    if (q && !matches(orphan) && !orphan.selected) continue;
    grouped.push({
      ...orphan,
      variants: [],
      variantCount: 0,
      hasVariants: false,
      expanded: false,
      isOrphanVariant: true,
    });
  }

  return grouped;
}

/**
 * @param {object} doc
 * @param {{ listOnly?: boolean }} [options]
 * @returns {object | null}
 */
export function raceDefinitionFromDocument(doc, { listOnly = false } = {}) {
  const label = String(doc?.name || "").trim();
  if (!label) return null;
  const system = doc.system || {};
  const size = String(system.size || "med").trim().toLowerCase();
  const la = Math.max(0, Math.floor(Number(system.levelAdjustment) || 0));
  const rhd = Math.max(0, Math.floor(Number(system.racialHitDice) || 0));
  const description = listOnly ? "" : String(system.description || "");
  const storedAbilities = abilityMods(system);
  const parsedAbilities = listOnly ? {} : racialAbilityAdjustments(description);
  const abilities = hasAbilityMods(storedAbilities) ? storedAbilities : parsedAbilities;
  const uuid = doc.uuid || "";
  return {
    label,
    size: SIZE_KEYS.has(size) ? size : "med",
    speed: Math.max(5, Math.floor(Number(system.speed) || 30)),
    la,
    rhd,
    category: "nonstandard",
    source: String(system.source || "").trim(),
    abilities,
    abilitiesFromText: !listOnly && !hasAbilityMods(storedAbilities) && hasAbilityMods(parsedAbilities),
    favoredClass: listOnly ? "" : (String(system.favoredClass || "").trim() || parseFavoredClass(description)),
    automaticLanguages: listOnly ? "" : String(system.automaticLanguages || "").trim(),
    bonusLanguages: listOnly ? "" : String(system.bonusLanguages || "").trim(),
    description,
    modifiers: listOnly ? {} : compactBonuses(bonusesFromItem(doc)),
    uuid,
    uuids: uuid ? [uuid] : [],
    variantOf: String(system.variantOf || "").trim(),
    hydrated: !listOnly,
  };
}

function descriptionHasRacialTraits(description) {
  const text = String(description || "");
  return /racial traits/i.test(text) || /<li[\s>]/i.test(text);
}

function modifierCount(modifiers) {
  if (!modifiers || typeof modifiers !== "object") return 0;
  let count = 0;
  for (const [key, value] of Object.entries(modifiers)) {
    if (key === "skills" || key === "abilities") {
      count += Object.values(value || {}).filter((amount) => Number(amount)).length;
    } else if (value) {
      count += 1;
    }
  }
  return count;
}

function rememberRaceUuid(current, uuid) {
  if (!current || !uuid) return;
  current.uuids = Array.isArray(current.uuids) ? current.uuids : [];
  if (!current.uuids.includes(uuid)) current.uuids.push(uuid);
  if (!current.uuid) current.uuid = uuid;
}

function enrichRaceDefinition(current, incoming) {
  if (!current || !incoming) return current;
  rememberRaceUuid(current, incoming.uuid);
  for (const uuid of incoming.uuids || []) rememberRaceUuid(current, uuid);
  if (!hasAbilityMods(current.abilities) && hasAbilityMods(incoming.abilities)) {
    current.abilities = { ...incoming.abilities };
    current.abilitiesFromText = incoming.abilitiesFromText === true;
  }
  if (!String(current.favoredClass || "").trim() && incoming.favoredClass) current.favoredClass = incoming.favoredClass;
  if (!String(current.description || "").trim() && incoming.description) current.description = incoming.description;
  if (!descriptionHasRacialTraits(current.description) && descriptionHasRacialTraits(incoming.description)) {
    current.description = incoming.description;
  }
  if (modifierCount(incoming.modifiers) > modifierCount(current.modifiers)) {
    current.modifiers = { ...(incoming.modifiers || {}) };
  }
  if (!String(current.automaticLanguages || "").trim() && incoming.automaticLanguages) {
    current.automaticLanguages = incoming.automaticLanguages;
  }
  if (!String(current.bonusLanguages || "").trim() && incoming.bonusLanguages) {
    current.bonusLanguages = incoming.bonusLanguages;
  }
  if (!String(current.source || "").trim() && incoming.source) current.source = incoming.source;
  if (!String(current.variantOf || "").trim() && incoming.variantOf) current.variantOf = incoming.variantOf;
  if (!Number(current.la) && Number(incoming.la)) current.la = incoming.la;
  if (!Number(current.speed) && Number(incoming.speed)) current.speed = incoming.speed;
  if (incoming.hydrated) current.hydrated = true;
  return current;
}

/**
 * True when a wizard race row matches the Race-step search box.
 * Empty query matches every race. Selected races stay listed by the caller.
 * @param {{ label?: string, tag?: string, source?: string, key?: string }} choice
 * @param {string} query
 */
export function raceChoiceMatchesSearch(choice = {}, query = "") {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return [choice.label, choice.tag, choice.source, choice.key, choice.variantOf]
    .some((part) => String(part || "").toLowerCase().includes(needle));
}

function existingRaceLabels() {
  const labels = new Set();
  for (const race of Object.values(CTSDND35.races || {})) {
    const label = String(race?.label || "").trim().toLowerCase();
    if (label) labels.add(label);
  }
  return labels;
}

function findRaceKeyByLabel(label) {
  const needle = raceLabelKey(label);
  if (!needle) return "";
  return Object.keys(CTSDND35.races || {}).find((key) => raceLabelKey(CTSDND35.races[key]?.label) === needle) || "";
}

/**
 * Add race documents that are not already in the configured race list.
 *
 * @param {Iterable<object>} docs
 * @returns {number} Number of races added.
 */
export function registerRaceDocuments(docs, { enrichOnly = false, listOnly = false } = {}) {
  const labels = existingRaceLabels();
  let added = 0;
  for (const doc of docs || []) {
    if (doc?.type && doc.type !== "race") continue;
    const def = raceDefinitionFromDocument(doc, { listOnly });
    if (!def) continue;
    const labelKey = def.label.toLowerCase();
    if (labels.has(labelKey)) {
      const existingKey = findRaceKeyByLabel(def.label);
      if (existingKey) {
        rememberRaceUuid(CTSDND35.races[existingKey], def.uuid);
        if (String(existingKey).startsWith("pack-") || CTSDND35.races[existingKey]?.hydrated === false) {
          enrichRaceDefinition(CTSDND35.races[existingKey], def);
        }
      }
      continue;
    }
    if (enrichOnly) continue;
    let key = `pack-${raceSlug(def.label) || "race"}`;
    let suffix = 2;
    while (CTSDND35.races[key]) {
      key = `pack-${raceSlug(def.label) || "race"}-${suffix}`;
      suffix += 1;
    }
    CTSDND35.races[key] = def;
    labels.add(labelKey);
    added += 1;
  }
  annotateRaceParents();
  return added;
}

let inactiveRaceDocsPromise = null;
let registerRacesPromise = null;
const hydrateRacePromises = new Map();

/**
 * Race documents from an installed companion module that is currently inactive.
 * World race imports often omit ability adjustments that the companion pack still has.
 * These copies only fill gaps on races that are already registered.
 * @returns {Promise<object[]>}
 */
async function loadInactiveCompanionRaceDocuments({ listOnly = true } = {}) {
  if (listOnly && inactiveRaceDocsPromise) return inactiveRaceDocsPromise;
  const load = (async () => {
    if (typeof game === "undefined" || typeof foundry === "undefined") return [];
    const docs = [];
    const fields = listOnly
      ? [...WIZARD_RACE_INDEX_FIELDS]
      : [...WIZARD_RACE_INDEX_FIELDS, "system.description", "system.favoredClass", "system.automaticLanguages", "system.bonusLanguages", "system.modifiers", "flags"];
    for (const mod of game.modules ?? []) {
      if (mod?.active) continue;
      const moduleId = String(mod?.id || "");
      if (!moduleId.startsWith("cts-dnd-35")) continue;
      for (const meta of mod.packs ?? []) {
        const packName = String(meta?.name || meta?.id || "");
        if (String(meta?.type || "") !== "Item" || !/race/i.test(`${packName} ${meta?.label || ""}`)) continue;
        const collectionId = `${moduleId}.${packName}`;
        try {
          const pack = game.packs?.get(collectionId);
          if (!pack) continue;
          const index = await pack.getIndex({ fields });
          for (const entry of index ?? []) {
            if (entry?.type && entry.type !== "race") continue;
            docs.push({
              uuid: entry.uuid || `Compendium.${collectionId}.Item.${entry._id}`,
              name: entry.name,
              type: "race",
              flags: entry.flags || {},
              system: entry.system || {},
            });
          }
        } catch (err) {
          console.warn(`CTS 3.5e SRD | Unable to read race pack ${collectionId}.`, err);
        }
      }
    }
    return docs;
  })();
  if (listOnly) {
    inactiveRaceDocsPromise = load;
    inactiveRaceDocsPromise.catch(() => {
      inactiveRaceDocsPromise = null;
    });
  }
  return load;
}

async function loadRaceDocument(uuid) {
  const id = String(uuid || "").trim();
  if (!id) return null;
  try {
    if (typeof fromUuid === "function") {
      const doc = await fromUuid(id);
      if (doc) return doc;
    }
  } catch {
    // Fall through to world and pack lookups.
  }
  if (typeof game === "undefined") return null;
  const world = Array.from(game.items ?? []).find((doc) => doc?.uuid === id || doc?.id === id);
  if (world) return world;
  const match = id.match(/^Compendium\.([^.]+(?:\.[^.]+)?)\.Item\.(.+)$/);
  if (!match) return null;
  try {
    const pack = game.packs?.get(match[1]);
    return pack ? await pack.getDocument(match[2]) : null;
  } catch {
    return null;
  }
}

function worldRaceDocumentsByLabel(label) {
  if (typeof game === "undefined") return [];
  const needle = raceLabelKey(label);
  return Array.from(game.items ?? []).filter((doc) => doc?.type === "race" && raceLabelKey(doc.name) === needle);
}

/**
 * Load the full writeup and mechanics for one registered race.
 * @param {string} keyOrLabel
 * @returns {Promise<object | null>}
 */
export async function hydrateRegisteredRace(keyOrLabel) {
  const raw = String(keyOrLabel || "").trim();
  if (!raw || raw === "custom") return null;
  const key = CTSDND35.races?.[raw] ? raw : findRaceKeyByLabel(raw);
  const current = key ? CTSDND35.races[key] : null;
  if (!current) return null;
  if (current.hydrated !== false && (current.description || !String(key).startsWith("pack-"))) return current;
  if (hydrateRacePromises.has(key)) return hydrateRacePromises.get(key);

  const pending = (async () => {
    const docs = [];
    for (const uuid of current.uuids || (current.uuid ? [current.uuid] : [])) {
      const doc = await loadRaceDocument(uuid);
      if (doc) docs.push(doc);
    }
    docs.push(...worldRaceDocumentsByLabel(current.label));
    if (!docs.length) {
      const companionDocs = await loadInactiveCompanionRaceDocuments({ listOnly: false });
      docs.push(...companionDocs.filter((doc) => raceLabelKey(doc.name) === raceLabelKey(current.label)));
    }
    for (const doc of docs) {
      enrichRaceDefinition(current, raceDefinitionFromDocument(doc));
    }
    current.hydrated = true;
    annotateRaceParents();
    return current;
  })();

  hydrateRacePromises.set(key, pending);
  try {
    return await pending;
  } finally {
    hydrateRacePromises.delete(key);
  }
}

/**
 * Hydrate races already used by world actors so sheet bonuses and traits stay complete.
 * @param {Iterable<object>} actors
 */
export async function hydrateRacesUsedByActors(actors) {
  const labels = new Set();
  for (const actor of actors || []) {
    const label = String(actor?.system?.details?.race || "").trim();
    if (label) labels.add(label);
  }
  await Promise.all([...labels].map((label) => hydrateRegisteredRace(label)));
}

/**
 * Drop the race-list cache after an import or pack edit.
 */
export function invalidateRegisteredRaces() {
  registerRacesPromise = null;
  inactiveRaceDocsPromise = null;
  hydrateRacePromises.clear();
}

/**
 * Load race names from compendiums and the world, then register any new races.
 * Full writeups stay unloaded until a race is selected.
 *
 * @returns {Promise<number>}
 */
export async function registerCompendiumRaces() {
  if (registerRacesPromise) return registerRacesPromise;
  registerRacesPromise = (async () => {
    const packDocs = typeof game === "undefined"
      ? []
      : await getAllCompendiumItemChoiceDocs(game.packs, {
        itemType: "race",
        fields: WIZARD_RACE_INDEX_FIELDS,
      });
    const worldDocs = typeof game === "undefined"
      ? []
      : Array.from(game.items ?? []).filter((doc) => doc?.type === "race");
    // Register every copy so a later race document can fill gaps, such as ability
    // adjustments that one import left blank.
    const added = registerRaceDocuments(packDocs || [], { listOnly: true });
    registerRaceDocuments(worldDocs);
    const companionDocs = await loadInactiveCompanionRaceDocuments({ listOnly: true });
    registerRaceDocuments(companionDocs, { enrichOnly: true, listOnly: true });
    annotateRaceParents();
    return added;
  })();
  registerRacesPromise.catch(() => {
    registerRacesPromise = null;
  });
  return registerRacesPromise;
}
