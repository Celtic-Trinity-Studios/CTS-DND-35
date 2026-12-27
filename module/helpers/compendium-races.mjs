/**
 * Register race Items from compendiums and the world into the playable race list.
 * Character creation already reads CTSDND35.races, so imported and Hero Lab races
 * become selectable once they are registered.
 */

import { CTSDND35 } from "./config.mjs";
import { getAllCompendiumItemChoiceDocs, WIZARD_RACE_INDEX_FIELDS } from "./compendium-packs.mjs";
import { bonusesFromItem, compactBonuses } from "./item-bonuses.mjs";
import { parseFavoredClass, racialAbilityAdjustments } from "./racial-traits.mjs";

const SIZE_KEYS = new Set(["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"]);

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

/**
 * @param {object} doc
 * @returns {object | null}
 */
export function raceDefinitionFromDocument(doc) {
  const label = String(doc?.name || "").trim();
  if (!label) return null;
  const system = doc.system || {};
  const size = String(system.size || "med").trim().toLowerCase();
  const la = Math.max(0, Math.floor(Number(system.levelAdjustment) || 0));
  const rhd = Math.max(0, Math.floor(Number(system.racialHitDice) || 0));
  const description = String(system.description || "");
  const storedAbilities = abilityMods(system);
  const parsedAbilities = racialAbilityAdjustments(description);
  const abilities = hasAbilityMods(storedAbilities) ? storedAbilities : parsedAbilities;
  return {
    label,
    size: SIZE_KEYS.has(size) ? size : "med",
    speed: Math.max(5, Math.floor(Number(system.speed) || 30)),
    la,
    rhd,
    category: "nonstandard",
    source: String(system.source || "").trim(),
    abilities,
    abilitiesFromText: !hasAbilityMods(storedAbilities) && hasAbilityMods(parsedAbilities),
    favoredClass: String(system.favoredClass || "").trim() || parseFavoredClass(description),
    automaticLanguages: String(system.automaticLanguages || "").trim(),
    bonusLanguages: String(system.bonusLanguages || "").trim(),
    description,
    modifiers: compactBonuses(bonusesFromItem(doc)),
    uuid: doc.uuid || "",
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

function enrichRaceDefinition(current, incoming) {
  if (!current || !incoming) return current;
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
  if (!current.uuid && incoming.uuid) current.uuid = incoming.uuid;
  if (!Number(current.la) && Number(incoming.la)) current.la = incoming.la;
  if (!Number(current.speed) && Number(incoming.speed)) current.speed = incoming.speed;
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
  return [choice.label, choice.tag, choice.source, choice.key]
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

/**
 * Add race documents that are not already in the configured race list.
 *
 * @param {Iterable<object>} docs
 * @returns {number} Number of races added.
 */
export function registerRaceDocuments(docs, { enrichOnly = false } = {}) {
  const labels = existingRaceLabels();
  let added = 0;
  for (const doc of docs || []) {
    if (doc?.type && doc.type !== "race") continue;
    const def = raceDefinitionFromDocument(doc);
    if (!def) continue;
    const labelKey = def.label.toLowerCase();
    if (labels.has(labelKey)) {
      const existingKey = Object.keys(CTSDND35.races || {}).find((key) => (
        String(CTSDND35.races[key]?.label || "").trim().toLowerCase() === labelKey
      ));
      if (existingKey && String(existingKey).startsWith("pack-")) {
        enrichRaceDefinition(CTSDND35.races[existingKey], def);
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
  return added;
}

let inactiveRaceDocsPromise = null;

/**
 * Race documents from an installed companion module that is currently inactive.
 * World race imports often omit ability adjustments that the companion pack still has.
 * These copies only fill gaps on races that are already registered.
 * @returns {Promise<object[]>}
 */
async function loadInactiveCompanionRaceDocuments() {
  if (inactiveRaceDocsPromise) return inactiveRaceDocsPromise;
  inactiveRaceDocsPromise = (async () => {
    if (typeof game === "undefined" || typeof foundry === "undefined") return [];
    const docs = [];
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
          const index = await pack.getIndex({ fields: [...WIZARD_RACE_INDEX_FIELDS] });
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
  inactiveRaceDocsPromise.catch(() => {
    inactiveRaceDocsPromise = null;
  });
  return inactiveRaceDocsPromise;
}

/**
 * Load race Items from compendiums and the world, then register any new races.
 *
 * @returns {Promise<number>}
 */
export async function registerCompendiumRaces() {
  const packDocs = await getAllCompendiumItemChoiceDocs(game.packs, {
    itemType: "race",
    fields: WIZARD_RACE_INDEX_FIELDS,
  });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "race");
  // Register every copy so a later race document can fill gaps, such as ability
  // adjustments that one import left blank.
  const added = registerRaceDocuments([...(packDocs || []), ...worldDocs]);
  const companionDocs = await loadInactiveCompanionRaceDocuments();
  registerRaceDocuments(companionDocs, { enrichOnly: true });
  return added;
}
