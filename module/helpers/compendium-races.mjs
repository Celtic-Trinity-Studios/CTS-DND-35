/**
 * Register race Items from compendiums and the world into the playable race list.
 * Character creation already reads CTSDND35.races, so imported and Hero Lab races
 * become selectable once they are registered.
 */

import { CTSDND35 } from "./config.mjs";
import { getCompendiumItemDocuments } from "./compendium-packs.mjs";
import { mergeChoiceListsWithWorld } from "./spell-list.mjs";
import { bonusesFromItem, compactBonuses } from "./item-bonuses.mjs";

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
  return {
    label,
    size: SIZE_KEYS.has(size) ? size : "med",
    speed: Math.max(5, Math.floor(Number(system.speed) || 30)),
    la,
    rhd,
    category: "nonstandard",
    source: String(system.source || "").trim(),
    abilities: abilityMods(system),
    automaticLanguages: String(system.automaticLanguages || "").trim(),
    bonusLanguages: String(system.bonusLanguages || "").trim(),
    description: String(system.description || ""),
    modifiers: compactBonuses(bonusesFromItem(doc)),
    uuid: doc.uuid || "",
  };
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
export function registerRaceDocuments(docs) {
  const labels = existingRaceLabels();
  let added = 0;
  for (const doc of docs || []) {
    if (doc?.type && doc.type !== "race") continue;
    const def = raceDefinitionFromDocument(doc);
    if (!def) continue;
    const labelKey = def.label.toLowerCase();
    if (labels.has(labelKey)) continue;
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

/**
 * Load race Items from compendiums and the world, then register any new races.
 *
 * @returns {Promise<number>}
 */
export async function registerCompendiumRaces() {
  const packDocs = await getCompendiumItemDocuments(game.packs, { itemType: "race" });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "race");
  return registerRaceDocuments(mergeChoiceListsWithWorld(packDocs, worldDocs));
}
