/**
 * Skills that appear after they are imported.
 * The shipped skill list stays SRD-only; extra skill names come from skill items.
 */

import { CTSDND35 } from "./config.mjs";
import { getCompendiumItemDocuments } from "./compendium-packs.mjs";
import { mergeChoiceListsWithWorld } from "./spell-list.mjs";

const ABILITY_ALIASES = {
  str: "str",
  strength: "str",
  dex: "dex",
  dexterity: "dex",
  con: "con",
  constitution: "con",
  int: "int",
  intelligence: "int",
  wis: "wis",
  wisdom: "wis",
  cha: "cha",
  charisma: "cha",
};

function normalizeLabel(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function slugSkillKey(name) {
  return normalizeLabel(name)
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function srdSkillKeyForLabel(label) {
  const needle = normalizeLabel(label).toLowerCase();
  if (!needle) return "";
  for (const [key, def] of Object.entries(CTSDND35.skills || {})) {
    if (String(def?.label || "").trim().toLowerCase() === needle) return key;
  }
  return "";
}

export function importedSkillKey(doc) {
  const explicit = String(doc?.system?.skillKey || doc?.skillKey || "").trim();
  if (explicit) return explicit;
  const label = normalizeLabel(doc?.name);
  return srdSkillKeyForLabel(label) || slugSkillKey(label);
}

function importedAbility(doc) {
  const raw = String(doc?.system?.ability || doc?.ability || "").trim().toLowerCase();
  return ABILITY_ALIASES[raw] || "int";
}

export function skillDefinitionFromDocument(doc) {
  if (!doc || (doc.type && doc.type !== "skill")) return null;
  const label = normalizeLabel(doc.name);
  if (!label) return null;
  const key = importedSkillKey(doc);
  if (!key || key.includes("--")) return null;
  if (CTSDND35.skills?.[key] && srdSkillKeyForLabel(label) === key) return null;
  const trainedOnly = doc.system?.trainedOnly === true || doc.system?.trainedOnly === "true" || doc.trainedOnly === true;
  return {
    key,
    label,
    ability: importedAbility(doc),
    untrained: !trainedOnly,
    armorCheck: doc.system?.armorCheck === true || doc.system?.armorCheck === "true",
    noCheck: doc.system?.noCheck === true || doc.system?.noCheck === "true",
  };
}

function actorSkillHasProgress(data) {
  if (!data || typeof data !== "object") return false;
  return (Number(data.ranks) || 0) !== 0 || (Number(data.misc) || 0) !== 0;
}

function actorOnlySkillDefinition(key, data) {
  if (!key || String(key).includes("--") || !actorSkillHasProgress(data)) return undefined;
  return {
    label: normalizeLabel(data.label) || key,
    ability: ABILITY_ALIASES[String(data.ability || "").toLowerCase()] || "int",
    untrained: data.untrained !== false,
  };
}

/**
 * Look up one skill from the same catalog `characterSkillCatalog` builds,
 * without rebuilding the whole catalog. Actor preparation calls this in loops.
 * @param {string} key
 * @param {Record<string, object>} [actorSkills]
 * @returns {object|undefined}
 */
export function catalogSkillDefinition(key, actorSkills = {}) {
  const srd = CTSDND35.skills?.[key];
  if (srd) return srd;
  if (!key) return undefined;
  const imported = CTSDND35.importedSkills?.[key];
  if (imported) return imported;
  return actorOnlySkillDefinition(key, actorSkills?.[key]);
}

/**
 * SRD skills plus imported skills, and any extra skill already used on the actor.
 * @param {Record<string, object>} [actorSkills]
 * @returns {Record<string, object>}
 */
export function characterSkillCatalog(actorSkills = {}) {
  const catalog = { ...(CTSDND35.skills || {}) };
  for (const [key, def] of Object.entries(CTSDND35.importedSkills || {})) {
    if (!key || catalog[key]) continue;
    catalog[key] = def;
  }
  if (actorSkills) {
    for (const key of Object.keys(actorSkills)) {
      if (catalog[key]) continue;
      const def = actorOnlySkillDefinition(key, actorSkills[key]);
      if (def) catalog[key] = def;
    }
  }
  return catalog;
}

export function skillLabelForKey(key, actorSkills = {}) {
  return catalogSkillDefinition(key, actorSkills)?.label || "";
}

/**
 * @param {Iterable<object>} docs
 * @returns {number}
 */
export function registerImportedSkillDocuments(docs) {
  CTSDND35.importedSkills ??= {};
  let added = 0;
  for (const doc of docs || []) {
    const def = skillDefinitionFromDocument(doc);
    if (!def) continue;
    if (CTSDND35.skills?.[def.key]) continue;
    if (!CTSDND35.importedSkills[def.key]) added += 1;
    CTSDND35.importedSkills[def.key] = {
      label: def.label,
      ability: def.ability,
      untrained: def.untrained,
      noCheck: def.noCheck,
    };
    if (def.armorCheck) CTSDND35.skillsArmorCheck?.add?.(def.key);
  }
  return added;
}

/**
 * @returns {Promise<number>}
 */
export async function registerImportedSkills() {
  const packDocs = await getCompendiumItemDocuments(game.packs, { itemType: "skill" });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "skill");
  return registerImportedSkillDocuments(mergeChoiceListsWithWorld(packDocs, worldDocs));
}
