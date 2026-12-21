/**
 * Runtime resolution for warlock eldritch blast, healing blast, and Hideous Blow.
 */

import {
  composeDamageFormula,
  evaluateAttackRoll,
  formatSigned,
  getTargetDefense,
  tokenDistanceFt,
} from "../helpers/combat-resolution.mjs";
import {
  damagePartsForAttack,
  describeDamageRoll,
  resolveAttackDamage,
} from "../helpers/damage-breakdown.mjs";
import { resolveKnowledgeDevotion } from "../helpers/knowledge-devotion.mjs";
import { healingBlastEffect, warlockEldritchBlast } from "../helpers/special-classes.mjs";
import {
  buildWarlockAttackRows,
  ELDRITCH_BLAST_ATTACK_ID,
  HEALING_BLAST_ATTACK_ID,
  HIDEOUS_BLOW_ATTACK_ID,
  warlockBlastRangeFt,
  warlockLevelOf,
  warlockSpellCastKind,
} from "../helpers/warlock-blast.mjs";
import { applyDamageToTarget, applyHealingToTarget } from "../utils/combat-damage.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";

function esc(str) {
  const fn = foundry?.utils?.escapeHTML;
  if (typeof fn === "function") return fn(String(str ?? ""));
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function naturalFromRoll(roll) {
  return roll?.terms?.find((t) => t.faces === 20)?.results?.[0]?.result ?? roll?.total ?? 0;
}

async function rollFormula(formula) {
  const roll = new Roll(String(formula || "0"));
  await roll.evaluate();
  return roll;
}

function firstTargetToken(explicit = null) {
  if (explicit?.actor) return explicit;
  const targeted = [...(game.user?.targets ?? [])];
  return targeted.find((t) => t?.actor) ?? null;
}

async function applyHealingBlast(targetActor, amount, sourceName, attackName = "Eldritch Heal") {
  const creatureType = targetActor.system?.details?.creatureType || targetActor.system?.traits?.type || "";
  const effect = healingBlastEffect(creatureType);
  const label = attackName || "Eldritch Heal";
  if (effect === "none") {
    return { applied: false, line: `${esc(label)} has no effect on ${esc(targetActor.name)}.` };
  }
  if (effect === "damage") {
    const applied = await applyDamageToTarget(targetActor, {
      amount,
      sourceActorName: sourceName,
      attackName: label,
    });
    if (!applied?.ok) return { applied: false, line: applied?.error || `Could not apply ${esc(label)} damage.` };
    return { applied: true, line: `${esc(label)} deals <strong>${amount}</strong> damage to undead ${esc(targetActor.name)}.` };
  }
  const applied = await applyHealingToTarget(targetActor, { amount });
  if (!applied?.ok) {
    return { applied: false, line: applied?.error || `Could not apply ${esc(label)}.` };
  }
  const healed = Math.max(0, Math.floor(Number(applied.healed) || 0));
  const nonlethalRemoved = Math.max(0, Math.floor(Number(applied.nonlethalRemoved) || 0));
  if (healed <= 0 && nonlethalRemoved <= 0) {
    return { applied: true, line: `${esc(targetActor.name)} is already at full hit points.` };
  }
  const parts = [];
  if (healed > 0) parts.push(`restores <strong>${healed}</strong> HP to ${esc(targetActor.name)}`);
  if (nonlethalRemoved > 0) parts.push(`removes <strong>${nonlethalRemoved}</strong> nonlethal`);
  return { applied: true, line: `${esc(label)} ${parts.join(" and ")}.` };
}

/**
 * Roll and apply a warlock blast attack.
 * @returns {Promise<{ ok: boolean, hit: boolean, lines: string[], notes: string[], rolls: Roll[], amount: number }>}
 */
export async function resolveWarlockBlastCast({
  caster,
  casterToken = null,
  targetToken = null,
  kind = "blast",
  spellName = "",
  asInvocation = false,
  spellLevel = 1,
} = {}) {
  const empty = { ok: false, hit: false, lines: [], notes: [], rolls: [], amount: 0 };
  if (!caster) return empty;
  const level = warlockLevelOf(caster);
  const blast = warlockEldritchBlast(level);
  if (!blast) {
    ui.notifications?.warn("This character has no eldritch blast.");
    return empty;
  }

  const rows = buildWarlockAttackRows(caster);
  const attackId =
    kind === "hideous" ? HIDEOUS_BLOW_ATTACK_ID : ELDRITCH_BLAST_ATTACK_ID;
  const attack = rows.find((row) => row.id === attackId)
    || (kind === "heal" ? rows.find((row) => row.id === HEALING_BLAST_ATTACK_ID) : null)
    || rows.find((row) => row.id === ELDRITCH_BLAST_ATTACK_ID);
  if (!attack) {
    ui.notifications?.warn(`${rows[0]?.name || "Eldritch blast"} is not available.`);
    return empty;
  }

  const token = casterToken || caster.getActiveTokens?.()?.[0] || null;
  const target = firstTargetToken(targetToken);
  const targetActor = target?.actor ?? null;
  const gridSize = canvas?.grid?.size || 100;
  const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
  const distanceFt = token && target ? tokenDistanceFt(token, target, gridSize, gridDist) : null;
  const rangeFt = kind === "hideous" ? Math.max(5, Math.floor(Number(caster.system?.traits?.reachFt) || 5)) : warlockBlastRangeFt(caster);
  if (distanceFt != null && distanceFt > rangeFt) {
    ui.notifications?.warn(`${attack.name} is out of range (${distanceFt} ft away, range ${rangeFt} ft).`);
    return empty;
  }

  const rolls = [];
  const lines = [];
  const notes = [];
  const label = spellName || attack.name;
  const healingBlast = kind === "heal" || attack.healingBlast === true;
  const knowledgeDevotion = healingBlast
    ? { bonus: 0, note: "" }
    : await resolveKnowledgeDevotion(caster, targetActor, { rolls });
  const knowledgeDevotionBonus = Math.max(0, Math.floor(Number(knowledgeDevotion.bonus) || 0));
  const bonus = Math.floor(Number(attack.attackBonuses?.[0]) || 0) + knowledgeDevotionBonus;
  if (knowledgeDevotion.note) lines.push(knowledgeDevotion.note);

  const failureChance = Math.max(0, Math.floor(Number(caster.system?.spellcasting?.arcaneSpellFailureTotal) || 0));
  const divine = caster.system?.specialClasses?.warlock?.divine === true;
  if (asInvocation && !divine && failureChance > 0) {
    const check = await rollFormula("1d100");
    rolls.push(check);
    const failed = check.total <= failureChance;
    lines.push(`Failure chance ${failureChance}%: rolled <strong>${check.total}</strong> — ${failed ? "invocation fails" : "invocation succeeds"}`);
    notes.push(`ASF ${check.total}/${failureChance}%`);
    if (failed) return { ok: true, hit: false, lines, notes, rolls, amount: 0 };
  }

  const castDefensively = caster.system?.attributes?.combat?.castDefensively === true
    || caster.system?.attributes?.combat?.castDefensively === "true";
  if (asInvocation && castDefensively) {
    const skill = Math.floor(Number(caster.system?.skills?.con?.total) || 0);
    const dc = 15 + Math.max(1, Math.floor(Number(spellLevel) || 1));
    const conc = await rollFormula(`1d20 ${skill >= 0 ? "+" : "-"} ${Math.abs(skill)}`);
    rolls.push(conc);
    const ok = conc.total >= dc;
    lines.push(`Defensive casting: <strong>${conc.total}</strong> vs DC ${dc} — ${ok ? "maintained" : "invocation lost"}`);
    notes.push(`Conc ${conc.total} vs ${dc}`);
    if (!ok) return { ok: true, hit: false, lines, notes, rolls, amount: 0 };
  }

  const healing = kind === "heal" || attack.healingBlast === true;
  const targetLabel = targetActor ? esc(target?.name || targetActor.name) : "no target";
  let confirmedCrit = false;
  let defense = null;

  if (!healing) {
    const atkRoll = await rollFormula(`1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`);
    rolls.push(atkRoll);
    const natural = naturalFromRoll(atkRoll);
    defense = targetActor
      ? getTargetDefense(targetActor.system, {
          isRanged: Boolean(attack.mode?.isRanged),
          isTouch: Boolean(attack.mode?.isTouch),
          acMode: attack.mode?.isTouch ? "touch" : "auto",
        })
      : null;
    const evalRes = evaluateAttackRoll({
      total: atkRoll.total,
      natural,
      targetAc: defense ? defense.ac : null,
      threat: attack.threat,
      critImmune: defense?.critImmune ?? false,
    });

    const acText = defense ? ` vs ${defense.ac} ${defense.acLabel}` : "";
    lines.push(
      `${esc(label)}: <strong>${atkRoll.total}</strong> (d20: ${natural}, ${formatSigned(bonus)})${acText}` +
        (targetActor ? ` against <strong>${targetLabel}</strong>` : ""),
    );

    if (!evalRes.hit) {
      lines.push(targetActor ? "<strong>MISS</strong>" : "Attack rolled. Target a creature to resolve the hit.");
      notes.push("Miss");
      return { ok: true, hit: false, lines, notes, rolls, amount: 0 };
    }

    if (evalRes.isThreat && targetActor && !defense?.critImmune) {
      const conf = await rollFormula(`1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`);
      rolls.push(conf);
      const confNat = naturalFromRoll(conf);
      confirmedCrit = confNat !== 1 && (confNat === 20 || conf.total >= defense.ac);
      lines.push(`Critical confirmation: <strong>${conf.total}</strong> — ${confirmedCrit ? `crit ×${attack.multiplier}` : "not confirmed"}`);
    }
  } else if (targetActor) {
    lines.push(`${esc(label)} automatically affects <strong>${targetLabel}</strong>.`);
  }

  const dmgMult = confirmedCrit ? attack.multiplier : 1;
  const sourceParts = damagePartsForAttack(attack);
  const rolledParts = [];
  let devotionDamageApplied = false;
  for (const part of sourceParts) {
    const partBonus = !devotionDamageApplied && !healingBlast ? knowledgeDevotionBonus : 0;
    devotionDamageApplied = true;
    const formula = composeDamageFormula(part.formula, partBonus, dmgMult, "", "standard");
    if (formula && formula !== "0") {
      const partRoll = await rollFormula(formula);
      rolls.push(partRoll);
      rolledParts.push({
        ...part,
        formula,
        detail: describeDamageRoll(partRoll, { formula, total: partRoll.total }),
        rolled: Math.max(0, Math.floor(Number(partRoll.total) || 0)),
      });
    }
    if (part.sneakFormula && part.sneakFormula !== "0") {
      const sneakRoll = await rollFormula(part.sneakFormula);
      rolls.push(sneakRoll);
      rolledParts.push({
        key: "sneak",
        label: "Sneak attack",
        formula: part.sneakFormula,
        detail: describeDamageRoll(sneakRoll, { formula: part.sneakFormula, total: sneakRoll.total }),
        rolled: Math.max(0, Math.floor(Number(sneakRoll.total) || 0)),
        damageType: part.damageType || "",
        derived: part.derived || {},
        ignoreDr: Boolean(part.ignoreDr),
        group: part.group || "weapon",
      });
    }
  }

  const resolvedDamage = resolveAttackDamage({
    parts: rolledParts,
    targetDefense: healing ? null : defense,
    healing,
    nonlethal: false,
  });
  const amount = resolvedDamage.finalAmount;
  const breakdown = resolvedDamage.breakdown;

  if (healing) {
    lines.push(`${esc(label)}: <strong>${amount}</strong> <small>(${esc(breakdown || attack.damageFormula)})</small>`);
    notes.push(breakdown || `Heal ${amount}`);
    if (targetActor && getHouseRules().autoApplySpellEffects !== false) {
      const healRes = await applyHealingBlast(targetActor, amount, caster.name, label);
      lines.push(healRes.line);
    } else if (!targetActor) {
      lines.push(`Target a creature to apply ${esc(label)}.`);
    }
    return { ok: true, hit: true, lines, notes, rolls, amount, breakdown };
  }

  const typeLabel = resolvedDamage.summary.replace(String(amount), "").trim();
  lines.push(
    `<strong>${confirmedCrit ? `CRIT ×${dmgMult}` : "HIT"}</strong> — damage <strong>${amount}</strong>` +
      (typeLabel ? ` ${esc(typeLabel)}` : "") +
      (breakdown ? ` <small>(${esc(breakdown)})</small>` : ""),
  );
  notes.push(breakdown || `Dmg ${amount}`);

  if (targetActor && amount > 0) {
    const applied = await applyDamageToTarget(targetActor, {
      amount,
      sourceActorName: caster.name,
      attackName: label,
    });
    if (applied?.ok) lines.push(`Applied <strong>${amount}</strong> damage to ${esc(targetActor.name)}.`);
    else if (applied?.error) lines.push(esc(applied.error));
  } else if (!targetActor) {
    lines.push("Target a creature to apply the damage.");
  }

  return { ok: true, hit: true, lines, notes, rolls, amount, breakdown };
}

export async function postWarlockBlastChat({ caster, casterToken = null, title, result }) {
  const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  const rendered = (result?.lines || []).map((line) => `<p>${line}</p>`).join("");
  return ChatMessageDoc.create({
    speaker: ChatMessageDoc.getSpeaker({ actor: caster, token: casterToken?.document ?? casterToken }),
    rolls: result?.rolls || [],
    content: `<div class="cts-dnd-35 chat-card"><h3>${esc(title)}</h3>${rendered}</div>`,
  });
}

export { warlockSpellCastKind };
