/** Actor preparation hooks for world. See ../rules-extensions.mjs. */

import { bonusesFromItem } from "../item-bonuses.mjs";
import { registerDamageFilter, registerRestHook } from "../rules-shared.mjs";
import { DROMITE_ENERGIES, psionicRace } from "../srd-racial-traits.mjs";
import { hardnessFilter, healthAdjustments, regenerationFilter, worldRestHook } from "../world-health.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const creature = (actor) => actor?.type === "character" || actor?.type === "npc";

registerDamageFilter(hardnessFilter);
registerDamageFilter(regenerationFilter);
registerRestHook(worldRestHook);

function stackAll() {
  try { return Boolean(globalThis.game?.settings?.get("cts-dnd-35", "houseRules")?.stackAllBonuses); } catch { return false; }
}

/** Racial mechanics apply to characters; monster stat blocks already include them. */
function raceOf(actor, system) {
  if (actor?.type !== "character") return null;
  const race = psionicRace(system?.details?.race);
  return race && !system.rules?.world?.noRaceBonuses ? race : null;
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);

export function raceChanges(actor, system) {
  const race = raceOf(actor, system);
  if (!race) return [];
  const source = system.details.race;
  const src = actor._source?.system || {};
  let given = {};
  for (const item of actor.items ?? []) {
    if (item?.type === "race" && String(item.name).trim().toLowerCase() === race.key) given = bonusesFromItem(item) || {};
  }
  const rows = [];
  const add = (key, value, extra = {}) => { if (value > 0) rows.push({ key, formula: String(value), source, ...extra }); };
  // Values typed into the sheet by hand are assumed to be these same bonuses.
  const owed = (want, stored, fromItem) => (n(stored) >= want ? 0 : Math.max(0, want - Math.max(0, n(fromItem))));
  if (race.darkvision) add("darkvision", race.darkvision);
  if (race.naturalArmor) add("naturalArmor", owed(race.naturalArmor, src.attributes?.ac?.naturalArmor, given.naturalArmor));
  for (const [k, v] of Object.entries(race.skills || {})) add(`skill:${k}`, owed(v, src.skills?.[k]?.misc, given.skills?.[k]), { bonusType: "racial" });
  const energy = system.rules?.world?.raceEnergy;
  if (race.resist && DROMITE_ENERGIES.includes(energy)) add(`resist${cap(energy)}`, race.resist);
  return rows;
}

export default {
  changes: raceChanges,

  beforeCombatStats(actor, system) {
    if (!creature(actor)) return;
    const at = system.attributes;
    const applied = n(actor.flags?.["cts-dnd-35"]?.hpAdjustApplied);
    Object.assign(at.hp.adjustments, healthAdjustments(actor, system, { stackAll: stackAll(), applied }));
    const race = raceOf(actor, system);
    if (race?.scent && system.traits?.senses) system.traits.senses.scent = true;
    if (race?.key === "dromite" && at.combatFeats) at.combatFeats.blindFight = true;
  },

  afterCombatStats(actor, system) {
    // Initiative and skills already subtract negative levels, so add them after those totals.
    const at = system.attributes;
    // A value typed below what the stat block grants wins.
    const capd = system.rules?.world?.recoveryCap || {};
    for (const k of ["fastHealing", "regeneration"]) if (capd[k] != null && capd[k] !== "") at[k] = Math.max(0, n(capd[k]));
    const nl = Math.max(0, n(at.negativeLevels));
    if (nl) at.abilityCheckPenalty = n(at.abilityCheckPenalty) + nl;
  },

  afterSpellcasting(actor, system) {
    const race = psionicRace(system.details?.race);
    const pool = system.spellcasting?.powerPool;
    if (!race || !pool?.racial || pool.racial === race.powerPoints) return;
    const delta = race.powerPoints - pool.racial;
    pool.racial = race.powerPoints;
    pool.total = Math.max(0, pool.total + delta);
    system.spellcasting.powerPoints = pool.total;
    const stored = actor._source?.system?.spellcasting?.powerPointsCurrent;
    if (stored == null || stored === "") system.spellcasting.powerPointsCurrent = pool.total;
  },
};
