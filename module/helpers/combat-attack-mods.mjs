/**
 * Per-target attack adjustments shared by the Combat Window, sheet rolls, and quick attacks.
 */

import { getTargetDefense, resolveIncomingDamage } from "./combat-resolution.mjs";
import { acBucketForChange, favoredEnemyMatches, situationalBonus, totalChanges } from "./item-changes.mjs";
import { creatureTags, extraDamageFor } from "./rules-shared.mjs";
import { combatFeats } from "./combat-feats.mjs";
import { targetImmuneToSneak } from "./sneak-attack.mjs";
import {
  actorKey, blindsightFt, combatState, conditionOn, int, isFeintedBy, isIncorporeal, minimumHitDamage, propsText, truthy, unseenBy,
} from "./combat-traits.mjs";

const PHYSICAL = /bludgeon|pierc|slash/i;
const sign = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

function situationalAc(target, tags, deniedDex) {
  const rows = (target?.system?.attributes?.situational || []).filter((r) => acBucketForChange(r));
  if (!rows.length || !tags.length) return 0;
  const hits = rows.filter((r) => {
    if (deniedDex && acBucketForChange(r) === "dodge") return false;
    if (r.bonusType === "favored enemy") return favoredEnemyMatches(r.condition, tags);
    return String(r.condition).replace(/^vs:/i, "").toLowerCase().split(/[,|]/).map((t) => t.trim()).filter(Boolean)
      .some((t) => tags.some((w) => w === t || w.includes(t)));
  }).map((r) => ({ ...r, key: "ac" }));
  return hits.length ? totalChanges(hits).ac || 0 : 0;
}

/** Creature tags plus the mode of this attack, for rows such as vs:ranged. */
function attackTags(actor, attack, isRanged) {
  const tags = creatureTags(actor).filter((t) => t !== "none");
  tags.push(isRanged ? "ranged" : "melee");
  if (actor?.system?.attributes?.combat?.posture === "charge" && !isRanged) tags.push("charge");
  return tags;
}

/** Miss chance an incorporeal defender imposes on this attack. */
export function incorporealMissChance(attacker, target, attack = {}) {
  if (!target || !isIncorporeal(target) || isIncorporeal(attacker)) return 0;
  const d = attack.derived || {};
  const s = attack.item?.system || {};
  const type = String(attack.damageType || d.damageType || "");
  const bypass = (d.bypass || []).map((b) => String(b).toLowerCase());
  if (d.ghostTouch || d.ignoreIncorporeal || /ghost[ -]?touch/i.test(`${propsText(s)} ${attack.name || ""}`) || bypass.some((b) => /ghost|force/.test(b))) return 0;
  if (/\bforce\b/i.test(type)) return 0;
  if (d.magic || bypass.includes("magic") || bypass.includes("epic")) return 50;
  if (truthy(s.spellLike) || truthy(s.breathWeapon) || attack.mode?.isTouch || d.ignoreDr || attack.ignoreDr || d.multiplyAllDice) return 50;
  if (type && !PHYSICAL.test(type) && /fire|cold|acid|electric|sonic|negative|positive|holy|divine/i.test(type)) return 50;
  // Creatures with DR/magic strike as magic weapons with their natural attacks.
  const natural = truthy(s.natural) || s.weaponType === "natural";
  if (natural && (attacker?.system?.attributes?.dr || []).some((r) => /magic|epic/i.test(String(r?.bypass || "")))) return 50;
  if (attack.item?.type === "attack" && !natural) return 50;
  return 100;
}

/**
 * Everything about one attacker/target pair that changes an attack.
 * @returns {{ defense, attackMod, damageMod, missChance, incorporeal, notes, feinted, blindFight }}
 */
export function attackMatchup(attacker, target, attack = {}, opts = {}) {
  const { acMode = "auto", distanceFt = null, aoo = "", intoMelee = false, crittingUndeadConstructs = false } = opts;
  const isRanged = Boolean(attack.mode?.isRanged);
  const isTouch = Boolean(attack.mode?.isTouch);
  const feats = combatFeats(attacker);
  const notes = [];
  let attackMod = 0;
  let damageMod = 0;
  const blind = blindsightFt(attacker);
  const seesWithoutEyes = blind > 0 && (distanceFt == null || distanceFt <= blind);
  const d = attack.derived || {};
  const ignoresConcealment = Boolean(d.ignoreConcealment || d.ignoresConcealment || attacker?.system?.attributes?.traits?.ignoreConcealment);
  const own = ignoresConcealment ? 0 : seesWithoutEyes && conditionOn(attacker, "blinded") ? 0 : Math.max(0, Math.min(100, int(attacker?.system?.attributes?.missChance)));

  if (isRanged && !attack.breathWeapon) {
    const shooting = intoMelee || truthy(combatState(attacker).intoMelee);
    if (shooting && !feats.preciseShot) {
      attackMod -= 4;
      notes.push("Shooting into melee −4");
    }
    if (isRanged && feats.improvedPreciseShot && ["cover", "improved"].includes(attacker?.system?.attributes?.combat?.coverTarget)) {
      const back = attacker.system.attributes.combat.coverTarget === "improved" ? 8 : 4;
      attackMod += back;
      notes.push(`Improved Precise Shot ignores cover +${back}`);
    }
  }

  if (!target) return { defense: null, attackMod, damageMod, missChance: own, incorporeal: 0, notes, feinted: false, blindFight: Boolean(feats.blindFight && !isRanged) };

  const defense = getTargetDefense(target.system || {}, { isRanged, isTouch, acMode, attacker, target, distanceFt, crittingUndeadConstructs });
  const tags = attackTags(target, attack, isRanged);
  const sys = attacker?.system || {};
  const vsAtk = situationalBonus(sys, "attack", tags) + situationalBonus(sys, isRanged ? "rangedAttack" : "meleeAttack", tags);
  const vsDmg = situationalBonus(sys, "damage", tags) + situationalBonus(sys, isRanged ? "rangedDamage" : "meleeDamage", tags);
  if (vsAtk) { attackMod += vsAtk; notes.push(`Situational ${sign(vsAtk)} attack`); }
  if (vsDmg) { damageMod += vsDmg; notes.push(`Situational ${sign(vsDmg)} damage`); }

  if (unseenBy(attacker, target, distanceFt)) {
    attackMod += 2;
    notes.push("Invisible +2");
  }

  let immune = "";
  if (d.brilliantEnergy) {
    if (tags.includes("undead") || tags.includes("construct")) {
      immune = "Brilliant energy cannot harm this creature";
      notes.push(immune);
    } else if (acMode === "auto" && !isTouch) {
      const ac = target.system?.attributes?.ac || {};
      const natural = int(ac.naturalArmor) + int(ac.bonuses?.naturalArmor);
      const ignored = Math.max(0, defense.normal - defense.touch - natural);
      if (ignored) { defense.ac -= ignored; notes.push(`Brilliant energy ignores ${ignored} AC`); }
    }
  }

  const tFeats = combatFeats(target);
  const tState = combatState(target);
  const bump = (n, label) => {
    if (!n) return;
    defense.ac += n;
    notes.push(`${label} ${sign(n)} AC`);
  };
  bump(situationalAc(target, attackTags(attacker, attack, isRanged), defense.deniedDex), "Situational");
  if (!defense.deniedDex) {
    if (tFeats.dodge && tState.dodgeTarget && tState.dodgeTarget === actorKey(attacker)) bump(1, "Dodge");
    if (aoo === "move" && tFeats.mobility) bump(4, "Mobility");
  }

  let conceal = defense.concealment;
  if (seesWithoutEyes && conditionOn(target, "invisible")) conceal = Math.min(100, int(target.system?.attributes?.combat?.concealment));
  if (isRanged && feats.improvedPreciseShot && conceal < 50) conceal = 0;
  if (ignoresConcealment) conceal = 0;
  defense.concealment = conceal;
  const incorporeal = incorporealMissChance(attacker, target, attack);
  if (incorporeal === 100) notes.push("Incorporeal: immune to nonmagical attacks");
  else if (incorporeal) notes.push(`Incorporeal ${incorporeal}% miss chance`);

  return {
    defense, attackMod, damageMod, missChance: Math.max(own, conceal), incorporeal, immune, notes,
    feinted: !isRanged && isFeintedBy(target, attacker),
    blindFight: Boolean(feats.blindFight && !isRanged),
  };
}

/** Roll a d100 miss chance. Blind-Fight rerolls a failure once. */
export function rollMissChance(pct, { reroll = false, rng = Math.random } = {}) {
  if (!pct) return { roll: null, missed: false, rerolled: false };
  let roll = Math.floor(rng() * 100) + 1;
  let rerolled = false;
  if (roll <= pct && reroll) {
    roll = Math.floor(rng() * 100) + 1;
    rerolled = true;
  }
  return { roll, missed: roll <= pct, rerolled };
}

/** Extra damage rows for this hit. */
export function extraRowsFor(derived, target, { crit = false, distanceFt = null, isRanged = false, precisionBlocked = false } = {}) {
  let source = derived;
  if (target && Array.isArray(derived?.extraDamage) && derived.extraDamage.some((r) => /[(\s]/.test(String(r?.vs || "")))) {
    const tags = creatureTags(target);
    source = { ...derived, extraDamage: derived.extraDamage.map((r) => (r?.vs && String(r.vs).split(/[,|]/).some((t) => /\(/.test(t) && favoredEnemyMatches(t, tags)) ? { ...r, vs: "" } : r)) };
  }
  return extraDamageFor(source, target, { crit }).filter((row) => {
    if (!row.precision) return true;
    if (precisionBlocked) return false;
    if (target && targetImmuneToSneak(target.system || {})) return false;
    return !(isRanged && distanceFt != null && distanceFt > 30);
  });
}

/** How an extra damage row is mitigated: physical precision joins the weapon, the rest ignores DR. */
export function extraRowPart(row, derived, weaponType = "") {
  const type = /^(untyped|weapon|physical|nonlethal)$/i.test(String(row.type || "")) ? "" : String(row.type || "");
  // Untyped extra dice from a weapon (bane, vicious, merciful) are weapon damage. Holy-style rows are not.
  const aligned = /holy|anarchic|axiomatic|power|divine/i.test(String(row.label || ""));
  const joins = (!type && (row.precision || !aligned)) || (type && PHYSICAL.test(type));
  return {
    key: `extra-${row.label || type || "damage"}`,
    label: row.label || (type ? `Extra ${type}` : "Extra damage"),
    formula: String(row.formula),
    damageType: joins ? weaponType : type,
    derived: joins ? derived : { ignoreDr: true },
    ignoreDr: !joins,
    group: joins ? "weapon" : `extra-${type || row.label || "damage"}`,
  };
}

export function describeExtraRows(rows = []) {
  return rows.map((r) => `+${r.formula}${r.type ? ` ${r.type}` : ""}${r.label ? ` ${r.label}` : ""}${r.onCrit ? " on crit" : ""}`).join(", ");
}

/** Damage types that landed, so filters keyed on a type (regeneration) see them. */
export function combinedDamageType(groups = [], fallback = "", derived = null) {
  const types = groups.filter((g) => g.finalAmount > 0 && g.damageType).map((g) => g.damageType);
  if (!types.length && fallback) types.push(String(fallback));
  if (derived) {
    const extra = [derived.material, derived.alignment, ...(Array.isArray(derived.bypass) ? derived.bypass : []), derived.magic ? "magic" : ""];
    for (const t of extra) if (t && typeof t === "string" && !/^(none|-)$/i.test(t)) types.push(t);
  }
  return [...new Set(types)].join(", ");
}

export function resolveExtraRow(row, amount, derived, weaponType, defense) {
  const part = extraRowPart(row, derived, weaponType);
  return resolveIncomingDamage({ rawAmount: amount, damageType: part.damageType, derived: part.derived, targetDefense: defense || {} });
}

export function hitDamage(total, formula, derived = {}) {
  if (derived.baseDamageFormula === "0") return Math.max(0, int(total));
  return minimumHitDamage(total, formula);
}

/** Whether a defender can turn aside this ranged hit with Deflect or Snatch Arrows. */
export function canDeflect(target, attack, defense, roundKey) {
  if (!target || !attack?.mode?.isRanged || attack.mode.isTouch || attack.breathWeapon) return false;
  const feats = combatFeats(target);
  if (!(feats.deflectArrows || target.system?.attributes?.traits?.arrowDeflection) || defense?.deniedDex) return false;
  if (target.system?.attributes?.conditionFlags?.cannotAttack) return false;
  const s = attack.item?.system || {};
  if (truthy(s.spellLike) || attack.derived?.multiplyAllDice || /\b(rock|boulder|siege|ballista|catapult)\b/i.test(attack.name || "")) return false;
  return !roundKey || combatState(target).deflectUsed !== roundKey;
}

export const CONFUSION_TABLE = [
  [10, "attackSource", "Attacks the caster with melee or ranged weapons (or closes in if it cannot attack)."],
  [20, "normal", "Acts normally."],
  [50, "babble", "Does nothing but babble incoherently."],
  [70, "flee", "Flees from the caster at top speed."],
  [100, "attackNearest", "Attacks the nearest creature."],
];
export function confusionBehavior(roll) {
  const [, key, text] = CONFUSION_TABLE.find(([max]) => roll <= max) || CONFUSION_TABLE.at(-1);
  return { key, text };
}

/** Damage from one blow that calls for a massive damage save, or 0 when off. */
export function massiveDamageThreshold(rule, maxHp) {
  if (rule === "disabled") return 0;
  if (rule === "halfMaxHp") return Math.max(15, Math.ceil(int(maxHp) / 2));
  return 50;
}
