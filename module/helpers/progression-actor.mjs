/**
 * Glue between the progression helpers and actor preparation.
 */

import { raceHasNaturallyPsionic } from "./racial-traits.mjs";
import { buildCastingPlan, castingAbility, powerPointPool } from "./progression-casting.mjs";
import { epicAdjustment, racialHitDiceHp, racialHitDiceProfile, racialSavesApply, xpPenaltyClasses } from "./progression-advancement.mjs";

export { xpPenaltyClasses };

const int = (v) => Math.trunc(Number(v) || 0);
const SAVES = ["fort", "ref", "will"];
const itemsOf = (actor) => (actor?.items ? Array.from(actor.items) : []);
const classesOf = (actor) => itemsOf(actor).filter((i) => i?.type === "class");
const stash = (actor, key, value) => Object.defineProperty(actor, key, { value, configurable: true, enumerable: false, writable: true });

/** Rewrite the merged caster rows before the summary is built. */
export function applyCastingPlan(actor, system, merged) {
  let plan;
  try {
    plan = buildCastingPlan(classesOf(actor), system);
  } catch (err) {
    console.error("CTS 3.5e SRD | casting plan failed", err);
    stash(actor, "ctsCastingPlan", null);
    return;
  }
  stash(actor, "ctsCastingPlan", plan);
  for (const key of plan.hidden) delete merged[key];
  for (const c of plan.casters) {
    const row = merged[c.key];
    if (!row && !c.psionic && !(int(c.edit.casterLevel) > 0)) continue;
    const out = row || { className: c.name, type: c.type, classLevel: c.classLevel, expended: c.stored.expended || {}, domainExpended: c.stored.domainExpended || {}, hasDomainSlots: false };
    if (c.classLevel > 0 || int(c.edit.casterLevel) > 0) out.casterLevel = c.casterLevel;
    if (c.ability && (castingAbility(c.edit.ability) || !castingAbility(out.ability))) out.ability = c.ability;
    if (c.preparation) out.preparation = c.preparation;
    if (!c.profile.special || c.effectiveLevel !== c.classLevel) {
      out.spellsPerDay = c.spellsPerDay;
      out.spellsKnown = c.spellsKnown;
    }
    merged[c.key] = out;
  }
}

/** Add progression details to summary rows and compute the power point pool. */
export function finishCastingPlan(actor, system, summary) {
  const plan = actor.ctsCastingPlan;
  if (!plan) return;
  const items = itemsOf(actor);
  const anyPsi = plan.casters.some((c) => c.psionic) || items.some((i) => i.type === "feat" && /^wild talent$/i.test(String(i.name).trim()));
  const pool = powerPointPool(plan, system, {
    items,
    naturallyPsionic: anyPsi && raceHasNaturallyPsionic({ race: system.details?.race || "", items }),
  });
  plan.pool = pool;
  for (const row of summary) {
    const c = plan.byKey[row.key];
    if (!c) continue;
    row.classLevel = c.classLevel;
    row.effectiveLevel = c.effectiveLevel;
    row.advancedLevels = c.advanced + c.clOnly;
    row.advancedBy = c.sources.map((s) => ({ ...s }));
    row.autoCasterLevel = c.autoCasterLevel;
    row.spellsKnown = { ...c.spellsKnown };
    row.maxSpellLevel = c.maxSpellLevel;
    row.halfCaster = Boolean(c.profile.half);
    row.knowsAllSpells = Boolean(c.profile.knowsAll);
    if (c.psionic) {
      row.isPsionic = true;
      row.manifesterLevel = row.casterLevel;
      row.powerPoints = c.psionic.total || 0;
      row.powerPointsBase = c.psionic.base;
      row.powerPointsBonus = c.psionic.bonus;
      row.powersKnown = c.psionic.known;
      row.maxPowerLevel = c.psionic.maxLevel;
    }
  }
  system.spellcasting.powerPool = pool;
  if (pool.total > 0) {
    system.spellcasting.powerPoints = pool.total;
    const current = system.spellcasting.powerPointsCurrent;
    system.spellcasting.powerPointsCurrent = current == null || current === "" ? pool.total : Math.max(0, Math.floor(Number(current) || 0));
  }
}

/** Adjust base attack and class saves for epic levels and racial Hit Dice. Returns the new BAB. */
export function adjustBaseProgression(actor, system, bab, classSave, anyClassSave, hr = {}) {
  const state = { epic: null, racial: null };
  system.attributes.progression = state;
  system.attributes.bab.epic = 0;
  try {
    const rules = system.rules?.progression || {};
    const classes = classesOf(actor);
    const gestalt = Boolean(system.details?.gestalt || hr.gestaltCampaign);
    const fractional = Boolean(system.details?.fractional) || Boolean(hr.fractionalBabSaves);
    const epic = epicAdjustment(classes, { gestalt, fractional, order: rules.epic?.order || [] });
    if (epic.levels > 0) {
      state.epic = { ...epic, off: Boolean(rules.epic?.off) };
      if (!rules.epic?.off) {
        bab = Math.max(0, bab + epic.babDelta);
        for (const k of SAVES) classSave[k] = Math.max(0, (classSave[k] || 0) + epic.saveDelta[k]) + epic.save;
        system.attributes.bab.epic = epic.attack;
      }
    }
    const hd = int(system.details?.racialHd);
    if (hd > 0 && actor.type === "character") {
      const choice = rules.racial || {};
      const profile = racialHitDiceProfile({ hd, race: system.details?.race, creatureType: system.details?.creatureType, items: itemsOf(actor), choice });
      const saves = system.attributes.savingThrows || {};
      const { apply, manual } = racialSavesApply(profile, saves, choice.saves || "auto");
      state.racial = { ...profile, applied: apply && anyClassSave, manual, mode: choice.saves || "auto", hp: racialHitDiceHp(profile, system.abilities?.con?.mod), hpApplied: int(choice.hpApplied) };
      // Without class levels the base save fields stay editable, so they are left to the player.
      if (apply && anyClassSave) for (const k of SAVES) classSave[k] = (classSave[k] || 0) + profile.saves[k];
    }
  } catch (err) {
    console.error("CTS 3.5e SRD | progression adjustment failed", err);
  }
  return bab;
}
