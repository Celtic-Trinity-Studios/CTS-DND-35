/** Shared combat rules applied to attack rolls made from a sheet. */

import { collectAvailableAttacks, evaluateAttackRoll, weaponDamageFormula } from "../helpers/combat-resolution.mjs";
import { combinedDamageType, extraRowPart, extraRowsFor, hitDamage, rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { canBeFlanked } from "../helpers/combat-traits.mjs";
import { classifyAttackTargeting } from "../helpers/crit-fumble.mjs";
import { describeDamageRoll, resolveAttackDamage } from "../helpers/damage-breakdown.mjs";
import { emitRulesEvent } from "../helpers/rules-shared.mjs";
import { applyWindowSneak, sneakAttackEligibility } from "../helpers/sneak-attack.mjs";
import { beginAttack, blockHit, fortificationBlocks, lateFollowUp, liveMatchup } from "./combat-actions.mjs";

/** State for one sheet attack. Mutates `derived` when sneak attack is blocked. */
export async function startSheetAttack({ item, actor, target, targetToken, attackerToken, mode, derived, distanceFt, flanking, rolls, lines }) {
  const isRanged = Boolean(mode?.isRanged);
  const base = collectAvailableAttacks(actor, { distanceFt }).find((a) => a.id === item.id) || { id: item.id, item, name: item.name, itemType: item.type };
  const attack = { ...base, derived, mode: { ...mode, isRanged, isTouch: Boolean(mode?.isTouch || classifyAttackTargeting(item.system).isTouch) }, damageType: derived.damageType || "", nonlethal: Boolean(derived.nonlethal) };
  const m = liveMatchup(actor, target, attack, { attackerToken, targetToken, distanceFt });
  const defense = m.defense;
  const flanked = Boolean(flanking) && (!target || canBeFlanked(target, actor));
  if (flanking && !flanked) lines.push(target.system?.attributes?.immunities?.flanking ? "The target cannot be flanked." : "Improved uncanny dodge prevents flanking.");
  lines.push(...m.notes);

  let precisionBlocked = m.missChance > 0;
  if (target && derived.sneakDamageFormula) {
    const el = sneakAttackEligibility({ attacker: actor, target, distanceFt, isRanged, acMode: "flatFooted", concealment: m.missChance });
    if (!el.eligible && (el.immune || el.outOfRange || el.concealed || el.fortification || m.missChance)) {
      Object.assign(derived, applyWindowSneak({ ...attack, damageFormula: derived.damageFormula }, { sneakOn: false }).derived);
      lines.push(`${el.reason || "Sneak attack does not apply"}.`);
    }
  }
  if (defense?.fortification && !precisionBlocked && (derived.sneakDamageFormula || (derived.extraDamage || []).some((r) => r?.precision))) {
    const f = fortificationBlocks(defense);
    lines.push(f.note);
    if (f.blocked) {
      precisionBlocked = true;
      if (derived.sneakDamageFormula) Object.assign(derived, applyWindowSneak({ ...attack, damageFormula: derived.damageFormula }, { sneakOn: false }).derived);
    }
  }

  await beginAttack(actor, target, attack, { full: derived.attackBonuses.length > 1, attackerToken, targetToken });
  const swings = [];
  const result = { damage: 0, critDamage: 0, damageType: derived.damageType || "" };

  return {
    defense, flanked, attackMod: m.attackMod, damageMod: m.damageMod, result,

    /** Judge one d20. Returns { hit, label } and records the swing. */
    async judge(index, total, natural, rawBonus) {
      let ev = evaluateAttackRoll({ total, natural, targetAc: defense ? defense.ac : null, threat: derived.threat });
      let label = "";
      if (defense && ev.hit) {
        const miss = rollMissChance(m.missChance, { reroll: m.blindFight });
        if (m.missChance) lines.push(`Concealment ${m.missChance}%: rolled <strong>${miss.roll}</strong>${miss.rerolled ? " (Blind-Fight reroll)" : ""} — ${miss.missed ? "miss" : "the attack can hit"}`);
        if (miss.missed) { ev = { ...ev, hit: false, isThreat: false }; label = " — miss (concealment)"; }
        else {
          const blocked = await blockHit(target, attack, m);
          if (blocked) { ev = { ...ev, hit: false, isThreat: false }; label = ` — miss (${blocked.note})`; }
        }
      }
      if (defense && !label) label = ev.hit ? " — hit" : natural === 1 ? "" : " — miss";
      swings.push({ index, hit: ev.hit, bonus: rawBonus, natural, crit: false });
      return { hit: ev.hit, label };
    },
    markCrit() { const s = swings.at(-1); if (s) s.crit = true; },
    get anyHit() { return !defense || swings.some((s) => s.hit); },
    get missChance() { return m.missChance; },

    /** Roll damage for a normal or critical hit. Returns a chat line or "". */
    async damage({ bonus = 0, extra = "", crit = false, mult = 1, mode: critMode = "standard", flat = 0, flatLabel = "", ignoreDr = false }) {
      const core = derived.damageFormulaNoSneak || derived.damageFormula;
      const sneak = derived.damageFormulaNoSneak ? derived.sneakDamageFormula : "";
      const formula = weaponDamageFormula(derived, core, bonus, crit ? mult : 1, [sneak, extra].filter(Boolean).join(" + "), critMode);
      const rows = extraRowsFor(derived, target, { crit, distanceFt, isRanged, precisionBlocked });
      if ((!formula || formula === "0") && !rows.length) return "";
      const anchor = { damageType: derived.damageType || "", derived, group: "weapon" };
      const parts = [];
      const RollCls = foundry.dice.Roll;
      if (formula && formula !== "0") {
        const r = await new RollCls(formula).evaluate();
        rolls.push(r);
        const rolled = hitDamage(r.total, formula, derived);
        parts.push({ ...anchor, key: "weapon", formula, rolled, detail: describeDamageRoll(r, { formula, total: r.total }) + (rolled > r.total ? " (minimum 1)" : "") });
      }
      if (flat) parts.push({ ...anchor, key: "crit-extra", formula: String(flat), rolled: flat, detail: flatLabel || `+${flat}` });
      for (const row of rows) {
        let r;
        try { r = await new RollCls(String(row.formula)).evaluate(); } catch (err) { console.warn(`CTS 3.5e SRD | Extra damage "${row.formula}" failed`, err); continue; }
        rolls.push(r);
        parts.push({ ...extraRowPart(row, derived, anchor.damageType), rolled: r.total, detail: describeDamageRoll(r, { formula: row.formula, total: r.total }) });
      }
      const res = resolveAttackDamage({ parts, targetDefense: defense, ignoreDr });
      result[crit ? "critDamage" : "damage"] = res.finalAmount;
      if (crit || !result.critDamage) result.damageType = combinedDamageType(res.groups, anchor.damageType, derived);
      const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
      const typeNote = `${derived.damageType ? ` ${esc(derived.damageType)}` : ""}${derived.nonlethal ? " nonlethal" : ""}`;
      const text = `${ignoreDr ? "DR ignored · " : ""}${res.breakdown}`;
      return `${crit ? `Critical Damage (×${mult})` : "Damage"}${typeNote}: <strong>${res.finalAmount}</strong> <small>(${esc(text)})</small>`;
    },

    cardFlags() {
      return {
        damage: result.damage, critDamage: result.critDamage, nonlethal: Boolean(derived.nonlethal), damageType: result.damageType,
        followUp: lateFollowUp(actor, attack, swings[0]?.bonus ?? derived.attackBonuses[0]),
      };
    },

    async finish({ autoKill = false } = {}) {
      for (const s of swings) {
        await emitRulesEvent("attackResolved", {
          attacker: actor, target, attack, derived, hit: s.hit, crit: s.crit,
          damage: !s.hit ? 0 : s.crit && result.critDamage ? result.critDamage : result.damage,
          dropped: autoKill && s === swings.at(-1), bonus: s.bonus, natural: s.natural, origin: "sheet",
        });
      }
    },
  };
}
