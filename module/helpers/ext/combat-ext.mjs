/** Actor preparation hooks for combat. See ../rules-extensions.mjs. */

import { grappleFeatAlreadyCounted, readCombatFeats } from "../combat-feats.mjs";
import { proficiencyProfile, weaponProficient } from "../combat-proficiency.mjs";
import {
  blindsightFt, combatState, findUncannyDodge, int, isIncorporeal, isUnarmedWeapon,
  normalizeBypassTerm, propsText, sneakDiceFromBiography, truthy,
} from "../combat-traits.mjs";

const ENERGY_PARTS = [
  ["flaming", "fire"], ["frost", "cold"], ["shock", "electricity"], ["corrosive", "acid"],
];
const ALIGN_PARTS = [["unholy", "good"], ["holy", "evil"], ["anarchic", "lawful"], ["axiomatic", "chaotic"]];
const BURST_PARTS = [["flaming burst", "fire"], ["icy burst", "cold"], ["shocking burst", "electricity"]];

/** Extra dice for named weapon properties when no other area supplied them. */
function fallbackExtraDamage(item, derived) {
  const s = item.system || {};
  const text = `${propsText(s)} ${item.name || ""}`.toLowerCase();
  const rows = [];
  const has = (w) => new RegExp(`\\b${w}\\b`).test(text);
  const label = (w) => w[0].toUpperCase() + w.slice(1);
  const burstDice = Math.max(1, int(derived.multiplier) - Math.max(0, int(derived.chargeMultiplier) - 1) - 1);
  for (const [w, type] of ENERGY_PARTS) if (has(w)) rows.push({ formula: "1d6", type, label: label(w) });
  for (const [w, type] of BURST_PARTS) {
    if (!has(w)) continue;
    if (!rows.some((r) => r.type === type)) rows.push({ formula: "1d6", type, label: label(w) });
    rows.push({ formula: `${burstDice}d10`, type, label: label(w), onCrit: true });
  }
  for (const [w, vs] of ALIGN_PARTS) if (has(w)) rows.push({ formula: "2d6", type: "", label: label(w), vs });
  return rows;
}

const gearOff = (s) => s.autoEffects === false || s.autoEffects === "false";

export default {
  beforePrepare(actor, system) {
    const at = system.attributes;
    if (at.combatMissChance && int(at.missChance) === at.combatMissChance) at.missChance = 0;
    at.combatMissChance = 0;
    const t = system.attributes.traits;
    if (t && !t.uncannyDodge && actor.flags?.["cts-dnd-35"]?.critFumbleEffects?.length) Object.assign(t, findUncannyDodge(actor));
  },

  beforeCombatStats(actor, system) {
    const at = system.attributes;
    const feats = readCombatFeats(actor);
    at.combatFeats = feats;
    const t = at.traits;
    if (!t.uncannyDodge && !t.improvedUncannyDodge) Object.assign(t, findUncannyDodge(actor));
    else {
      t.uncannyDodge = true;
      if (!int(t.uncannyDodgeLevel)) t.uncannyDodgeLevel = findUncannyDodge(actor).uncannyDodgeLevel;
    }
    t.uncannyChecked = true;
    if (isIncorporeal(system)) t.incorporeal = true;

    const flags = at.conditionFlags || {};
    if (flags.initPenalty && at.init) at.init.effectBonus = int(at.init.effectBonus) - flags.initPenalty;
    if (feats.improvedGrapple && at.grapple && !grappleFeatAlreadyCounted(actor)) at.grapple.effectBonus = int(at.grapple.effectBonus) + 4;
    if (feats.improvedCombatReflexes && at.aoo) {
      at.aoo.pool = 99;
      at.aoo.remaining = Math.max(0, 99 - int(at.aoo.spent));
    }
  },

  afterCombatStats(actor, system) {
    const at = system.attributes;
    const state = combatState(system);
    if (at.combatFeats?.dodge && state.dodgeTarget) {
      at.featNotes = (at.featNotes || []).filter((n) => !/^Dodge \+1 AC/.test(n));
      at.featNotes.push(`Dodge +1 AC against ${state.dodgeName || "the chosen opponent"}`);
    }
    if (state.feintedBy) at.conditionNotes = [...(at.conditionNotes || []), `Feinted: loses Dex to AC against ${state.feintedName || "an opponent"}'s next melee attack`];
  },

  attackContext(actor, system, ctx) {
    const at = system.attributes;
    const flags = at.conditionFlags || {};
    ctx.within30 = Boolean(at.round?.within30);
    if (flags.meleeAttackPenalty) {
      ctx.meleeAttackPenalty = int(ctx.meleeAttackPenalty) + flags.meleeAttackPenalty;
      ctx.proneAttack = true;
    }
    if (actor.type === "npc" && !int(ctx.sneakDice)) ctx.sneakDice = sneakDiceFromBiography(system);
    const prof = proficiencyProfile(actor, system);
    if (ctx.gearArchery && prof.active) {
      prof.gearArchery = true;
      prof.missing = prof.missing.filter((name) => !/bow/i.test(name) || /crossbow/i.test(name));
    }
    at.proficiency = prof;
    ctx.combatNotes = [];
    if (prof.armorPenalty) {
      ctx.attackPenalty = int(ctx.attackPenalty) + prof.armorPenalty;
      at.attackRollPenalty = int(at.attackRollPenalty) + prof.armorPenalty;
      ctx.combatNotes.push(`Armor nonproficiency −${prof.armorPenalty}`);
      at.featNotes = [...(at.featNotes || []), `Not proficient with worn armor: −${prof.armorPenalty} on attack rolls`];
    }
  },

  itemAttackContext(actor, system, ctx) {
    if (ctx.item && !weaponProficient(system.attributes.proficiency, ctx.item)) ctx.nonproficient = true;
  },

  afterWeapon(actor, system, item) {
    const s = item?.system;
    const d = s?.derived;
    if (!d) return;
    const feats = system.attributes.combatFeats || {};
    if (feats.improvedUnarmed && isUnarmedWeapon(s, item.name)) d.nonlethal = truthy(combatState(system).unarmedNonlethal);
    if (item.type === "weapon" && !truthy(s.natural) && s.weaponType !== "natural" && !gearOff(s)) {
      const text = `${propsText(s)} ${item.name || ""}`.toLowerCase();
      if (!d.material) {
        const mat = /\b(alchemical silver|silvered|silver|cold iron|adamantine)\b/.exec(text)?.[1];
        if (mat) d.material = normalizeBypassTerm(mat);
      }
      if (!Array.isArray(d.extraDamage) && /\bghost[ -]touch\b/.test(text)) {
        d.ghostTouch = true;
        d.magic = true;
      }
    }
  },

  afterPrepare(actor, system) {
    const at = system.attributes;
    const t = at.traits;
    if (t && (t.uncannyDodge || t.improvedUncannyDodge)) {
      t.uncannyDodge = true;
      if (!int(t.uncannyDodgeLevel)) t.uncannyDodgeLevel = findUncannyDodge(actor).uncannyDodgeLevel || int(at.hitDice);
    }
    const own = blindsightFt(system) > 0 ? 0 : int(at.conditionFlags?.missChance);
    if (own > int(at.missChance)) at.combatMissChance = own;
    at.missChance = Math.max(0, Math.min(100, Math.max(int(at.missChance), own)));
    for (const item of actor.items ?? []) {
      const s = item?.system;
      const d = s?.derived;
      if (item?.type !== "weapon" || !d || truthy(s.natural) || s.weaponType === "natural") continue;
      const ki = system.attributes.classRules?.kiStrike || [];
      if (d.kiFocus && ki.length) {
        d.bypass = [...new Set([...(d.bypass || []), ...ki])];
        d.magic = true;
      }
      if (Array.isArray(d.extraDamage) || Array.isArray(s.gearIgnored) || gearOff(s) || /\+\s*\d*d\d/i.test(String(d.damageFormulaNoSneak || ""))) continue;
      const rows = fallbackExtraDamage(item, d);
      if (rows.length) {
        d.extraDamage = rows;
        d.magic = true;
      }
    }
  },
};
