/**
 * Resolve attacks and targeted effects outside the Combat Window
 * (attacks of opportunity, Cleave, Whirlwind Attack, full attacks, monster abilities).
 */

import {
  collectAvailableAttacks, evaluateAttackRoll, getTargetDefense, resolveIncomingDamage, weaponDamageFormula,
} from "../helpers/combat-resolution.mjs";
import { emitRulesEvent, savedDamage } from "../helpers/rules-shared.mjs";
import { attackMatchup, combinedDamageType, extraRowPart, extraRowsFor, hitDamage, rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { resolveAttackDamage } from "../helpers/damage-breakdown.mjs";
import { applyWindowSneak, sneakAttackEligibility } from "../helpers/sneak-attack.mjs";
import { getHouseRules } from "./house-rules.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { esc, rollD20, rollFormula, rollSave } from "./rules-actions.mjs";

export function usableAttacks(actor, { meleeOnly = false } = {}) {
  return collectAvailableAttacks(actor).filter((a) => !a.breathWeapon && (!meleeOnly || !a.mode?.isRanged));
}

/** Best default attack: highest bonus among real weapons, falling back to unarmed. */
export function bestAttack(actor, opts = {}) {
  const list = usableAttacks(actor, opts);
  const real = list.filter((a) => !a.isUnarmedFallback);
  return (real.length ? real : list).sort((a, b) => b.primaryBonus - a.primaryBonus)[0] || null;
}

/** Apply damage after DR and resistance. */
export async function dealDamage(target, amount, { damageType = "", derived = {}, nonlethal = false, source = null, label = "" } = {}) {
  const defense = getTargetDefense(target?.system || {});
  const res = resolveIncomingDamage({ rawAmount: amount, damageType, derived, targetDefense: defense });
  let applied = null;
  if (res.finalAmount > 0) {
    applied = await applyDamageToTarget(target, { amount: res.finalAmount, nonlethal, sourceActorName: source?.name || "", attackName: label, damageType });
  }
  return { ...res, applied };
}

/**
 * Resolve an effect with a save and optional damage.
 * Returns { saved, damage, text, rolls }.
 */
export async function resolveSaveEffect(target, { save = "ref", dc = 10, formula = "", damageType = "", half = true, tags = [], derived = {}, nonlethal = false, source = null, label = "", amount = null } = {}) {
  const rolls = [];
  const s = await rollSave(target, save, dc, 0, tags);
  rolls.push(s);
  let raw = amount;
  if (raw == null && formula) {
    const r = await rollFormula(formula);
    rolls.push(r);
    raw = r.total;
  }
  let damage = 0;
  let text = `<strong>${esc(target.name)}</strong>: ${s.text}`;
  if (raw != null) {
    const taken = savedDamage(target.system, raw, { save, saved: s.success, half });
    const res = await dealDamage(target, taken, { damageType, derived, nonlethal, source, label });
    damage = res.finalAmount;
    text += `. ${damage} damage${res.notes.length ? ` (${esc(res.notes.join(", "))})` : ""}`;
  }
  return { saved: s.success, damage, text, rolls };
}

/** Roll every damage part of one hit and mitigate it. */
export async function rollHitDamage(attack, target, defense, { crit = false, bonus = 0, distanceFt = null, precisionBlocked = false, multiplier = null } = {}) {
  const derived = attack.derived || {};
  const rolls = [];
  const parts = [];
  const base = derived.damageFormulaNoSneak || attack.baseDamageFormula || "0";
  const mult = multiplier ?? (crit ? attack.multiplier || 2 : 1);
  const formula = weaponDamageFormula(derived, base, bonus, mult);
  const anchor = { damageType: attack.damageType || "", derived, group: "weapon" };
  if (formula && formula !== "0") {
    const d = await rollFormula(formula);
    rolls.push(d);
    parts.push({ ...anchor, key: "weapon", formula, rolled: hitDamage(d.total, formula, derived) });
  }
  if (derived.sneakDamageFormula) {
    const r = await rollFormula(derived.sneakDamageFormula);
    rolls.push(r);
    parts.push({ ...anchor, key: "sneak", label: "Sneak attack", formula: derived.sneakDamageFormula, rolled: r.total });
  }
  for (const row of extraRowsFor(derived, target, { crit, distanceFt, isRanged: Boolean(attack.mode?.isRanged), precisionBlocked })) {
    const r = await rollFormula(row.formula);
    rolls.push(r);
    parts.push({ ...extraRowPart(row, derived, attack.damageType || ""), rolled: r.total });
  }
  const res = resolveAttackDamage({ parts, targetDefense: defense, nonlethal: Boolean(attack.nonlethal) });
  const notes = [...parts.filter((p) => p.label).map((p) => `${p.label} ${p.rolled}`), ...res.notes];
  return { damage: res.finalAmount, damageType: combinedDamageType(res.groups, attack.damageType, derived), notes, rolls, breakdown: res.breakdown };
}

/**
 * One attack roll against a target, with crit confirmation and damage.
 * @returns {Promise<{hit, crit, damage, text, rolls, dropped}>}
 */
export async function quickAttack(attacker, target, attack, { bonus = null, mod = 0, acMode = "auto", apply = true, aoo = "", distanceFt = null, sneak = false, flanking = false, origin = "quick", showAc = true } = {}) {
  attack ??= bestAttack(attacker);
  if (!attack) return { hit: false, crit: false, damage: 0, text: "No attack available.", rolls: [], dropped: false };
  const isRanged = Boolean(attack.mode?.isRanged);
  const hr = getHouseRules() || {};
  const m = attackMatchup(attacker, target, attack, { acMode, distanceFt, aoo, crittingUndeadConstructs: hr.crittingUndeadConstructs });
  const defense = m.defense;
  let precisionBlocked = m.missChance > 0;
  if (sneak) {
    const el = sneakAttackEligibility({ attacker, target, flanking, distanceFt, isRanged, acMode, concealment: m.missChance });
    let on = el.eligible;
    if (on && el.fortification && Math.random() * 100 < el.fortification) { on = false; precisionBlocked = true; }
    attack = applyWindowSneak(attack, { sneakOn: on, sneakDice: el.sneakDice });
  }
  const derived = attack.derived || {};
  const total = (bonus ?? attack.primaryBonus ?? 0) + mod + m.attackMod;
  const miss = rollMissChance(m.missChance, { reroll: m.blindFight });
  const r = await rollD20(total);
  const rolls = [r];
  const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: defense.ac, threat: attack.threat, critImmune: defense.critImmune, concealmentPct: m.missChance, concealmentRoll: miss.roll });
  if (ev.hit && m.immune) Object.assign(ev, { hit: false, isThreat: false, missReason: "incorporeal" });
  if (ev.hit && m.incorporeal && rollMissChance(m.incorporeal).missed) Object.assign(ev, { hit: false, isThreat: false, missReason: "incorporeal" });
  const head = `${esc(attack.name)} vs ${esc(target.name)}: <strong>${r.total}</strong> (${esc(defense.acLabel)}${showAc ? ` ${defense.ac}` : ""})`;
  let crit = false;
  let damage = 0;
  let text = `${head} misses${ev.missReason === "concealment" ? " (concealment)" : ev.missReason === "incorporeal" ? (m.immune ? " (no effect)" : " (incorporeal)") : ""}.`;
  let dropped = false;
  if (ev.hit) {
    if (ev.isThreat) {
      const c = await rollD20(total);
      rolls.push(c);
      crit = evaluateAttackRoll({ total: c.total, natural: c.natural, targetAc: defense.ac }).hit;
      if (crit && defense.fortification && Math.random() * 100 < defense.fortification) crit = false;
    }
    const d = await rollHitDamage(attack, target, defense, { crit, bonus: m.damageMod, distanceFt, precisionBlocked });
    rolls.push(...d.rolls);
    damage = d.damage;
    if (apply && damage > 0) {
      const res = await applyDamageToTarget(target, { amount: damage, nonlethal: attack.nonlethal, sourceActorName: attacker.name, attackName: attack.name, damageType: d.damageType });
      dropped = Boolean(res?.ok && res.previousHp > 0 && res.nextHp <= 0);
    }
    const notes = [...m.notes, ...d.notes];
    text = `${head} ${crit ? "<strong>critical hit</strong>" : "hits"} for <strong>${damage}</strong>${attack.nonlethal ? " nonlethal" : ""}${notes.length ? ` (${esc(notes.join(", "))})` : ""}.`;
  } else if (m.notes.length) text += ` (${esc(m.notes.join(", "))})`;
  const result = { hit: ev.hit, crit, damage, text, rolls, dropped };
  await emitRulesEvent("attackResolved", { attacker, target, attack, derived, ...result, bonus: bonus ?? attack.primaryBonus ?? 0, origin });
  return result;
}
