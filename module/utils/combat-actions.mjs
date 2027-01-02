/**
 * Runtime combat actions: action economy, attacks of opportunity, active feats,
 * coup de grace, splash weapons, massive damage, and confusion.
 */

import {
  collectAvailableAttacks, evaluateAttackRoll, isAttackOutOfReach, isCombatantForAttacker, isCombatantTurnSkipped,
  resolveActorReachFt, tokenDistanceFt,
} from "../helpers/combat-resolution.mjs";
import { attackMatchup, canDeflect, confusionBehavior, massiveDamageThreshold, rollMissChance } from "../helpers/combat-attack-mods.mjs";
import { combatFeats, stunningFistProfile } from "../helpers/combat-feats.mjs";
import { offTurnRounds, planActionSpend, splashAttackBonus, splashDeviation, splashHarms, splashWeaponFor } from "../helpers/combat-flow.mjs";
import { actorKey, canBeFlanked, combatState, conditionOn, int, isHelpless, isUnarmedWeapon, truthy } from "../helpers/combat-traits.mjs";
import { canTakeAoo, dispositionsAreOpponents, reachFtForAoo, sameToken, threatenedByTokens, tokenPose } from "../helpers/aoo-provoke.mjs";
import { creatureTags, isImmune, spendUsePatch, usesSpent } from "../helpers/rules-shared.mjs";
import { applyWindowSneak, sneakAttackEligibility } from "../helpers/sneak-attack.mjs";
import { massiveDamageDc } from "../helpers/open-rules.mjs";
import { applyDamageToTarget } from "./combat-damage.mjs";
import { getHouseRules } from "./house-rules.mjs";
import { bestAttack, dealDamage, quickAttack, rollHitDamage, usableAttacks } from "./quick-attack.mjs";
import {
  applyCondition, chatButton, confirmDialog, esc, postCard, promptFields, rollD20, rollFormula, rollSave, updateAnyActor,
} from "./rules-actions.mjs";

export const SCOPE = "cts-dnd-35";
export const S = "system.rules.combat";

export function combatSetting(key, fallback = true) {
  try { return game.settings.get(SCOPE, key) ?? fallback; } catch { return fallback; }
}
export const warn = (msg) => { globalThis.ui?.notifications?.warn(msg); return null; };
export const setState = (actor, values) => updateAnyActor(actor, Object.fromEntries(Object.entries(values).map(([k, v]) => [`${S}.${k}`, v])));

export async function actorFrom(uuid) {
  if (!uuid) return null;
  try {
    const doc = await fromUuid(uuid);
    return (doc?.documentName === "Token" ? doc.actor : doc) ?? null;
  } catch { return null; }
}

/* ---------------- Tokens ---------------- */

export function grid() {
  return { gridSize: globalThis.canvas?.grid?.size || 100, gridDistanceFt: Number(globalThis.canvas?.scene?.grid?.distance) || 5 };
}
export function tokenOf(actor, hint = null) {
  if (hint) return hint.object ?? hint;
  if (!actor) return null;
  if (actor.token?.object) return actor.token.object;
  const controlled = globalThis.canvas?.tokens?.controlled?.find((t) => t.actor?.uuid === actor.uuid);
  return controlled ?? actor.getActiveTokens?.()?.[0] ?? null;
}
export function distFt(a, b) {
  if (!a || !b) return null;
  const g = grid();
  return tokenDistanceFt(tokenPose(a), tokenPose(b), g.gridSize, g.gridDistanceFt);
}
const disposition = (t) => t?.document?.disposition ?? t?.disposition ?? 0;
const isCreature = (t) => t?.actor && (t.actor.type === "character" || t.actor.type === "npc");
export const isDown = (actor) => isCombatantTurnSkipped({ actor });
const others = (token) => (globalThis.canvas?.tokens?.placeables ?? []).filter((t) => isCreature(t) && !sameToken(t, token));

export function opponentsNear(token, reachFt, { exclude = null } = {}) {
  if (!token) return [];
  return others(token).filter((t) => !sameToken(t, exclude) && !t.document?.hidden && dispositionsAreOpponents(disposition(token), disposition(t))
    && !isDown(t.actor) && distFt(token, t) <= reachFt + 0.01)
    .sort((a, b) => distFt(token, a) - distFt(token, b));
}

/** True when an ally of the attacker is in melee with the target. */
export function targetInMelee(attackerToken, targetToken) {
  if (!attackerToken || !targetToken || !combatSetting("autoShootIntoMelee")) return false;
  if (!globalThis.game?.combat?.started) return false;
  return others(targetToken).some((t) => !sameToken(t, attackerToken) && Number(disposition(t)) === Number(disposition(attackerToken))
    && Number(disposition(t)) !== Number(disposition(targetToken)) && !isDown(t.actor) && distFt(t, targetToken) <= reachFtForAoo(t.actor) + 0.01);
}

export function liveMatchup(attacker, target, attack, { attackerToken = null, targetToken = null, ...opts } = {}) {
  const intoMelee = Boolean(attack?.mode?.isRanged) && targetInMelee(tokenOf(attacker, attackerToken), tokenOf(target, targetToken));
  return attackMatchup(attacker, target, attack, { intoMelee, crittingUndeadConstructs: getHouseRules().crittingUndeadConstructs, ...opts });
}

/* ---------------- Combat state ---------------- */

export function combatantOf(actor, combat = globalThis.game?.combat) {
  if (!actor || !combat) return null;
  const tokenId = actor.token?.id ?? null;
  return [...(combat.combatants ?? [])].find((c) => isCombatantForAttacker(c, { actorId: actor.id, actorUuid: actor.uuid, tokenId })) ?? null;
}
export function activeCombat() {
  const c = globalThis.game?.combat;
  return c?.started ? c : null;
}
export const roundKey = () => { const c = activeCombat(); return c ? `${c.id}:${c.round}` : ""; };
export const turnKey = () => { const c = activeCombat(); return c ? `${c.id}:${c.round}:${c.combatant?.id}` : ""; };
export function isTurnOf(actor) {
  const c = activeCombat();
  const me = combatantOf(actor, c);
  return Boolean(me && c.combatant?.id === me.id);
}
export function surpriseOf(combat = globalThis.game?.combat) {
  const s = combat?.flags?.[SCOPE]?.surprise;
  return s?.active && (combat.round ?? 0) <= 1 ? s : null;
}

/** Spend an action in combat. Warns when none is left but never blocks. */
export async function spendAction(actor, kind = "standard") {
  const combat = activeCombat();
  if (!combat || !combatSetting("autoSpendActions") || !combatantOf(actor, combat)) return;
  try {
    const st = combatState(actor);
    if (!isTurnOf(actor)) {
      if (st.readyNow === turnKey()) return void await setState(actor, { readyNow: "" });
      return void warn(`It is not ${actor.name}'s turn.`);
    }
    const plan = planActionSpend(actor.system?.attributes?.combat || {}, kind, {
      turnKey: turnKey(), lastAttackTurn: st.attackTurn, surprise: Boolean(surpriseOf(combat)),
    });
    if (st.fullTurn === turnKey() && kind === "attack") return;
    if (plan.warning) warn(`${actor.name}: ${plan.warning}`);
    if (Object.keys(plan.patch).length) await updateAnyActor(actor, plan.patch);
  } catch (err) { console.warn("CTS 3.5e SRD | Could not spend action", err); }
}

/* ---------------- Attacks of opportunity ---------------- */

export function threatens(actor) {
  const list = usableAttacks(actor, { meleeOnly: true });
  if (list.some((a) => !isUnarmedAttack(a))) return true;
  return Boolean(combatFeats(actor).improvedUnarmed);
}
export const isUnarmedAttack = (a) => Boolean(a?.isUnarmedFallback || isUnarmedWeapon(a?.item?.system || {}, a?.name));

export function aooAttack(actor, distanceFt = null) {
  const list = usableAttacks(actor, { meleeOnly: true }).filter((a) => (distanceFt == null || !isAttackOutOfReach({ distanceFt, reachFt: a.reachFt ?? 5, minReachFt: a.minReachFt || 0 }))
    && (!isUnarmedAttack(a) || combatFeats(actor).improvedUnarmed));
  return list.sort((a, b) => b.primaryBonus - a.primaryBonus)[0] || null;
}

export function aooCandidates(token, only = null) {
  if (!token || !combatSetting("promptAoo")) return [];
  return threatenedByTokens(tokenPose(token), others(token), null, grid())
    .filter((t) => (!only || sameToken(t, only)) && canTakeAoo(t.actor, token.actor, distFt(t, token)) && threatens(t.actor));
}

/** Make one attack of opportunity and spend it. */
export async function takeAoo(attacker, target, { kind = "action", attackerToken = null, targetToken = null } = {}) {
  const a = tokenOf(attacker, attackerToken);
  const t = tokenOf(target, targetToken);
  const d = distFt(a, t);
  const attack = aooAttack(attacker, kind === "move" ? null : d) || aooAttack(attacker);
  if (!attack) return warn(`${attacker.name} has no melee attack for an attack of opportunity.`);
  if (activeCombat()) await updateAnyActor(attacker, { "system.attributes.combat.aooSpent": int(attacker.system?.attributes?.combat?.aooSpent) + 1 });
  const res = await quickAttack(attacker, target, attack, { aoo: kind, distanceFt: d, sneak: true, origin: "aoo", showAc: Boolean(game.user?.isGM) });
  await postCard(attacker, `Attack of opportunity: ${attacker.name}`, `<p>${res.text}</p>`, res.rolls);
  return res;
}

/** Offer attacks of opportunity for a provoking action through chat buttons. */
export async function offerAoo(actor, reason, { token = null, only = null } = {}) {
  if (!activeCombat() || !combatSetting("promptActionAoo")) return;
  try {
    const t = tokenOf(actor, token);
    const list = aooCandidates(t, only);
    if (!list.length) return;
    const buttons = list.map((o) => chatButton("combat-aoo", `${o.name} attacks`, { a: o.actor.uuid, t: actor.uuid, k: turnKey() })).join(" ");
    await postCard(actor, "Attack of opportunity", `<p>${esc(t.name || actor.name)} ${esc(reason)} and provokes.</p><div>${buttons}</div>`);
  } catch (err) { console.warn("CTS 3.5e SRD | AoO offer failed", err); }
}

export function requireOwner(actor) {
  if (!actor) { warn("That creature is no longer available."); return false; }
  if (actor.isOwner || game.user?.isGM) return true;
  warn(`You do not control ${actor.name}.`);
  return false;
}

/* ---------------- Attack lifecycle ---------------- */

/** Called once before an attack action from the Combat Window or a sheet. */
export async function beginAttack(attacker, target, attack, { full = false, attackerToken = null, targetToken = null } = {}) {
  try {
    const charging = attacker.system?.attributes?.combat?.posture === "charge";
    await spendAction(attacker, full || charging ? "full" : "attack");
    const feats = combatFeats(attacker);
    if (attack.mode?.isRanged) {
      if (!feats.combatArchery) await offerAoo(attacker, "makes a ranged attack", { token: attackerToken });
    } else if (isUnarmedAttack(attack) && !feats.improvedUnarmed && target) {
      const armed = threatens(target) || combatFeats(target).improvedUnarmed;
      if (armed) await offerAoo(attacker, "attacks unarmed", { token: attackerToken, only: tokenOf(target, targetToken) });
    }
  } catch (err) { console.warn("CTS 3.5e SRD | beginAttack failed", err); }
}

/** Incorporeal and deflection checks after a hit. Returns { missReason, note } or null. */
export async function blockHit(target, attack, matchup) {
  if (!target || !matchup) return null;
  if (matchup.immune) return { missReason: "incorporeal", note: matchup.immune };
  if (attack?.derived?.subBlast && !attack.derived.subBlast.weapon) {
    const resisted = await (await import("./subsystems-warlock.mjs")).blastWindowCheck(target, attack.derived.subBlast);
    if (resisted) return resisted;
  }
  if (matchup.incorporeal) {
    const r = rollMissChance(matchup.incorporeal);
    if (r.missed) return { missReason: "incorporeal", note: matchup.incorporeal >= 100 ? "Incorporeal: immune" : `Incorporeal ${matchup.incorporeal}%: rolled ${r.roll}` };
  }
  const key = roundKey();
  if (key && canDeflect(target, attack, matchup.defense, key)) {
    await setState(target, { deflectUsed: key });
    return { missReason: "deflected", note: combatFeats(target).snatchArrows ? "Snatch Arrows: caught" : "Deflect Arrows" };
  }
  return null;
}

/** Roll partial fortification against precision damage. */
export function fortificationBlocks(defense) {
  const f = int(defense?.fortification);
  if (!f) return { blocked: false, note: "" };
  const r = rollMissChance(f);
  return { blocked: r.missed, note: `Fortification ${f}% ${r.missed ? "negated precision damage" : "bypassed"} (${r.roll})` };
}

export function lateFollowUp(attacker, attack, bonus) {
  if (!attacker || attack?.mode?.isRanged || !combatFeats(attacker).cleave) return null;
  return { a: attacker.uuid, id: attack.id, b: bonus };
}
export async function afterLateDamage(followUp, target, res) {
  if (!res?.ok || !(res.previousHp > 0 && res.nextHp <= 0)) return;
  const attacker = await actorFrom(followUp.a);
  if (attacker) await offerCleave(attacker, target, followUp.id, followUp.b);
}

/* ---------------- Feats ---------------- */

const cleaveKey = () => roundKey() || "none";
const cleavesLeft = (actor, attack, key) => {
  const st = combatState(actor);
  return (attack?.derived?.mightyCleaving ? 2 : 1) - (st.cleaveUsed === key ? Math.max(1, int(st.cleaveCount)) : 0);
};

export async function offerCleave(attacker, dropped, attackId, bonus) {
  const feats = combatFeats(attacker);
  if (!feats.cleave) return;
  const key = cleaveKey();
  const token = tokenOf(attacker);
  const attack = usableAttacks(attacker).find((a) => a.id === attackId) || bestAttack(attacker, { meleeOnly: true });
  if (!attack || (!feats.greatCleave && key !== "none" && cleavesLeft(attacker, attack, key) <= 0)) return;
  const near = opponentsNear(token, attack?.reachFt ?? resolveActorReachFt(attacker), { exclude: tokenOf(dropped) });
  if (!near.length) return;
  const buttons = near.map((t) => chatButton("combat-cleave", t.name, { a: attacker.uuid, t: t.actor.uuid, id: attack.id, b: bonus, k: key })).join(" ");
  await postCard(attacker, feats.greatCleave ? "Great Cleave" : "Cleave", `<p>${esc(attacker.name)} may make an extra attack.</p><div>${buttons}</div>`);
}

export async function runCleave({ a, t, id, b, k }) {
  const attacker = await actorFrom(a);
  if (!requireOwner(attacker)) return false;
  const target = await actorFrom(t);
  if (!target) return warn("That creature is no longer available.");
  const feats = combatFeats(attacker);
  if (k !== "none" && k !== cleaveKey()) return warn("That Cleave opportunity has passed.");
  const attack = usableAttacks(attacker).find((x) => x.id === id) || bestAttack(attacker, { meleeOnly: true });
  if (!feats.greatCleave && k !== "none") {
    if (cleavesLeft(attacker, attack, k) <= 0) return warn("Cleave was already used this round.");
    const st = combatState(attacker);
    await setState(attacker, { cleaveUsed: k, cleaveCount: st.cleaveUsed === k ? Math.max(1, int(st.cleaveCount)) + 1 : 1 });
  }
  const res = await quickAttack(attacker, target, attack, { bonus: b, sneak: true, origin: "cleave", distanceFt: distFt(tokenOf(attacker), tokenOf(target)), showAc: Boolean(game.user?.isGM) });
  await postCard(attacker, feats.greatCleave ? "Great Cleave" : "Cleave", `<p>${res.text}</p>`, res.rolls);
  return true;
}

export function stunningLeft(actor) {
  const p = stunningFistProfile(actor);
  return p ? { ...p, left: Math.max(0, p.max - usesSpent(actor, "stunningFist")) } : null;
}

export async function toggleStunningFist(actor) {
  const p = stunningLeft(actor);
  if (!p) return;
  const on = truthy(combatState(actor).stunArmed);
  if (!on && p.left <= 0) return warn("No Stunning Fist uses left today.");
  await setState(actor, { stunArmed: !on });
}

async function resolveStun(attacker, target, hit) {
  const p = stunningLeft(attacker);
  if (!p) return;
  if (p.left <= 0) return void await setState(attacker, { stunArmed: false });
  await updateAnyActor(attacker, { ...spendUsePatch(attacker, "stunningFist"), [`${S}.stunArmed`]: false, [`${S}.stunRound`]: roundKey() });
  const left = `<p><small>${p.left - 1} of ${p.max} uses left today.</small></p>`;
  if (!hit || !target) return postCard(attacker, "Stunning Fist", `<p>The attack missed, so the use is spent.</p>${left}`);
  const tags = creatureTags(target);
  const def = attackMatchup(attacker, target, {}).defense;
  if (isImmune(target, "stun") || def.critImmune || tags.some((t) => ["construct", "ooze", "plant", "undead"].includes(t))) {
    return postCard(attacker, "Stunning Fist", `<p>${esc(target.name)} is immune to stunning.</p>${left}`);
  }
  const s = await rollSave(target, "fort", p.dc, 0, ["stun"]);
  if (!s.success) await applyCondition(target, "stunned", offTurnRounds(1, isTurnOf(target)));
  return postCard(attacker, "Stunning Fist", `<p>${esc(target.name)}: ${s.text}${s.success ? "." : ". <strong>Stunned</strong> for 1 round."}</p>${left}`, [s]);
}

/** Listener for every resolved attack. */
export async function onAttackResolved({ attacker, target, attack, hit, dropped, bonus, origin }) {
  if (!attacker || !attack) return;
  const st = combatState(attacker);
  if (target && !attack.mode?.isRanged && combatState(target).feintedBy === actorKey(attacker)) {
    await setState(target, { feintedBy: "", feintedName: "", feintRound: 0 });
  }
  if (truthy(st.stunArmed) && (isUnarmedAttack(attack) || attack.derived?.kiFocus) && origin !== "aoo") await resolveStun(attacker, target, hit);
  if (dropped && target && !attack.mode?.isRanged) await offerCleave(attacker, target, attack.id, bonus ?? attack.primaryBonus);
}

export async function chooseAttack(actor, title, filter = () => true, distanceFt = null) {
  const list = collectAvailableAttacks(actor, { distanceFt }).filter((a) => !a.breathWeapon && !a.outOfAmmo && filter(a));
  if (!list.length) return warn(`${actor.name} has no suitable attack.`);
  list.sort((a, b) => (isUnarmedAttack(a) - isUnarmedAttack(b)) || b.primaryBonus - a.primaryBonus);
  if (list.length === 1) return list[0];
  const r = await promptFields(title, [{ name: "id", label: "Attack", type: "select", value: list[0].id, options: list.map((a) => ({ value: a.id, label: `${a.name} (${a.primaryBonusLabel}, ${a.damageFormula})` })) }], { okLabel: "Attack" });
  return r ? list.find((a) => a.id === r.id) : null;
}

export function pickTarget(actor, target = null) {
  if (target) return target;
  const t = [...(game.user?.targets ?? [])].map((x) => x.actor).find((x) => x && x.uuid !== actor.uuid);
  return t || warn("Target a creature first.");
}

async function flankingNow(actor, target) {
  if (!canBeFlanked(target, actor)) return false;
  const { detectFlanking } = await import("../hooks/token-combat.mjs");
  return Boolean(detectFlanking(actor, tokenOf(actor), tokenOf(target)));
}

export async function singleAttack(actor, target, attack, origin = "feat") {
  const d = distFt(tokenOf(actor), tokenOf(target));
  const flanking = !attack.mode?.isRanged && await flankingNow(actor, target);
  const baked = (attack.notes || []).some((n) => String(n).includes("Flanking"));
  const mod = flanking && !baked ? getHouseRules().flankingBonus ?? 2 : 0;
  const res = await quickAttack(actor, target, attack, { mod, distanceFt: d, sneak: true, flanking, origin, showAc: Boolean(game.user?.isGM) });
  await consumeAmmo(attack);
  return res;
}
async function consumeAmmo(attack) {
  if (attack.consumeAmmo && attack.item?.update) await attack.item.update({ "system.quantity": Math.max(0, int(attack.item.system.quantity) - 1) });
}

export async function whirlwindAttack(actor) {
  const token = tokenOf(actor);
  if (!token) return warn("Place this creature's token on the scene first.");
  const attack = await chooseAttack(actor, "Whirlwind Attack", (a) => !a.mode?.isRanged);
  if (!attack) return;
  const foes = opponentsNear(token, attack.reachFt ?? 5).filter((t) => !isAttackOutOfReach({ distanceFt: distFt(token, t), reachFt: attack.reachFt ?? 5, minReachFt: attack.minReachFt || 0 }));
  if (!foes.length) return warn("No opponents within reach.");
  await spendAction(actor, "full");
  const lines = [];
  const rolls = [];
  for (const f of foes) {
    const r = await singleAttack(actor, f.actor, attack);
    lines.push(`<p>${r.text}</p>`);
    rolls.push(...r.rolls);
  }
  await postCard(actor, "Whirlwind Attack", lines.join(""), rolls);
}

export async function mobileAttack(actor, kind, target = null) {
  target = pickTarget(actor, target);
  if (!target) return;
  const ranged = kind === "shot";
  const title = ranged ? "Shot on the Run" : "Spring Attack";
  const d = distFt(tokenOf(actor), tokenOf(target));
  const attack = await chooseAttack(actor, title, (a) => Boolean(a.mode?.isRanged) === ranged, d);
  if (!attack) return;
  await spendAction(actor, "full");
  if (!ranged) await setState(actor, { springExempt: tokenOf(target)?.id || "", springTurn: turnKey() });
  else if (!combatFeats(actor).combatArchery) await offerAoo(actor, "makes a ranged attack");
  const r = await singleAttack(actor, target, attack);
  const note = ranged ? "You may move before and after this attack." : `Moving away from ${esc(target.name)} this turn does not provoke from that opponent.`;
  await postCard(actor, title, `<p>${r.text}</p><p><small>${note}</small></p>`, r.rolls);
}

export async function setDodge(actor, target = null) {
  const st = combatState(actor);
  const t = target || [...(game.user?.targets ?? [])].map((x) => x.actor).find((x) => x && x.uuid !== actor.uuid);
  if (!t || actorKey(t) === st.dodgeTarget) {
    if (st.dodgeTarget) return setState(actor, { dodgeTarget: "", dodgeName: "" });
    return warn("Target the opponent you want to dodge.");
  }
  return setState(actor, { dodgeTarget: actorKey(t), dodgeName: tokenOf(t)?.name || t.name });
}

export async function setMoveMode(actor, mode) {
  const on = combatState(actor).moveMode === mode;
  if (!on && mode === "withdraw") await spendAction(actor, "full");
  await setState(actor, { moveMode: on ? "" : mode });
}

/* ---------------- Coup de grace ---------------- */

const COUP = "coup de grace";

async function slay(target) {
  const { applyAutoKill } = await import("./crit-fumble-effects.mjs");
  const r = await applyAutoKill(target, tokenOf(target));
  return r?.ok ? `<strong>${esc(target.name)} dies.</strong>` : `${esc(target.name)} dies. ${esc(r?.error || "Apply this manually.")}`;
}

export async function coupDeGrace(actor, target = null) {
  target = pickTarget(actor, target);
  if (!target) return;
  if (!isHelpless(target) && !isDown(target) && !(await confirmDialog("Coup de grace", `<p>${esc(target.name)} is not marked helpless. Continue anyway?</p>`))) return;
  const d = distFt(tokenOf(actor), tokenOf(target));
  const attack = await chooseAttack(actor, "Coup de grace", (a) => !a.mode?.isRanged || (/bow/i.test(a.name) && (d == null || d <= 5)), d);
  if (!attack) return;
  const m = attackMatchup(actor, target, attack, { distanceFt: d, crittingUndeadConstructs: getHouseRules().crittingUndeadConstructs });
  if (m.immune) return warn(m.immune);
  if (m.defense.critImmune) return warn(`${target.name} is immune to critical hits and cannot be the target of a coup de grace.`);
  await spendAction(actor, "full");
  await offerAoo(actor, "delivers a coup de grace");
  await consumeAmmo(attack);
  const fort = fortificationBlocks(m.defense);
  const el = sneakAttackEligibility({ attacker: actor, target, distanceFt: d, isRanged: Boolean(attack.mode?.isRanged), acMode: "flatFooted" });
  const strike = applyWindowSneak(attack, { sneakOn: el.eligible && !fort.blocked, sneakDice: el.sneakDice });
  const dmg = await rollHitDamage(strike, target, m.defense, { crit: !fort.blocked, bonus: m.damageMod, distanceFt: d, precisionBlocked: fort.blocked });
  const rolls = [...dmg.rolls];
  const lines = [`<p>${esc(actor.name)} uses ${esc(attack.name)} on ${esc(target.name)} for <strong>${dmg.damage}</strong> damage.</p><p><small>${esc([fort.note, dmg.breakdown].filter(Boolean).join(" · "))}</small></p>`];
  let res = null;
  if (dmg.damage > 0) res = await applyDamageToTarget(target, { amount: dmg.damage, nonlethal: Boolean(attack.nonlethal), sourceActorName: actor.name, attackName: "Coup de grace", damageType: [dmg.damageType, COUP].filter(Boolean).join(", ") });
  if (conditionOn(target, "dead") || (res?.ok && res.nextHp <= -10 && !attack.nonlethal)) lines.push(`<p><strong>${esc(target.name)} dies.</strong></p>`);
  else if (isImmune(target, "death")) lines.push(`<p>${esc(target.name)} is immune to death effects.</p>`);
  else {
    const s = await rollSave(target, "fort", 10 + dmg.damage, 0, ["death"]);
    rolls.push(s);
    lines.push(`<p>${s.text}. ${s.success ? "Survives." : await slay(target)}</p>`);
  }
  await postCard(actor, "Coup de grace", lines.join(""), rolls);
}

/* ---------------- Massive damage ---------------- */

export async function onDamageApplied({ actor, amount, nonlethal, nextHp, damageType = "" }) {
  if (!actor || nonlethal || (actor.type !== "character" && actor.type !== "npc")) return;
  // A coup de grace already forces its own save.
  if (String(damageType).includes(COUP) || isImmune(actor, "massive-damage")) return;
  const limit = massiveDamageThreshold(getHouseRules().massiveDamageRule, actor.system?.attributes?.hp?.max);
  if (!limit || amount < limit) return;
  if (conditionOn(actor, "dead") || nextHp <= -10) return;
  const tags = creatureTags(actor);
  if (isImmune(actor, "death") || tags.includes("undead") || tags.includes("construct")) return;
  const s = await rollSave(actor, "fort", massiveDamageDc(), 0, ["death", "massive damage"]);
  await postCard(actor, "Massive damage", `<p>${esc(actor.name)} takes ${amount} damage from one blow. ${s.text}. ${s.success ? "" : await slay(actor)}</p>`, [s]);
}

/* ---------------- Splash weapons ---------------- */

export function splashItems(actor) {
  return [...(actor?.items ?? [])].filter((i) => splashWeaponFor(i) && (i.system?.quantity == null || int(i.system.quantity) > 0));
}

export async function chooseSplash(actor, target = null) {
  const items = splashItems(actor);
  if (!items.length) return warn("No splash weapons in the inventory.");
  target = pickTarget(actor, target);
  if (!target) return;
  let item = items[0];
  if (items.length > 1) {
    const r = await promptFields("Throw splash weapon", [{ name: "id", label: "Item", type: "select", value: item.id, options: items.map((i) => ({ value: i.id, label: `${i.name} (${i.system.quantity ?? 1})` })) }], { okLabel: "Throw" });
    if (!r) return;
    item = actor.items.get(r.id);
  }
  return throwSplash(actor, item, target);
}

export async function throwSplash(actor, item, target = null) {
  const w = splashWeaponFor(item);
  if (!w) return;
  target = pickTarget(actor, target);
  if (!target) return;
  const qty = item.system?.quantity == null ? 1 : int(item.system.quantity);
  if (qty <= 0) return warn(`No ${item.name} left.`);
  const a = tokenOf(actor);
  const t = tokenOf(target);
  const d = distFt(a, t) ?? 10;
  const { bonus, increments, pbs } = splashAttackBonus(actor, d);
  if (increments > 5) return warn(`${target.name} is ${d} ft away. Splash weapons reach 50 ft at most.`);
  await spendAction(actor, "standard");
  await offerAoo(actor, `throws ${item.name}`);
  await item.update({ "system.quantity": qty - 1 });

  const attack = { name: item.name, mode: { isRanged: true, isTouch: true }, damageType: w.type, derived: { ignoreDr: true } };
  const m = liveMatchup(actor, target, attack, { distanceFt: d, acMode: w.burst ? "normal" : "auto" });
  const ac = w.burst ? 5 : m.defense.ac;
  const r = await rollD20(bonus + m.attackMod);
  const rolls = [r];
  const miss = w.burst ? { roll: null } : rollMissChance(m.missChance);
  const ev = evaluateAttackRoll({ total: r.total, natural: r.natural, targetAc: ac, concealmentPct: w.burst ? 0 : m.missChance, concealmentRoll: miss.roll });
  const lines = [`Ranged touch attack <strong>${r.total}</strong>${game.user?.isGM ? ` vs ${ac}` : ""}: ${ev.hit ? "<strong>hit</strong>" : "miss"}.`];
  const hurt = async (who, amount) => {
    if (!splashHarms(w, who)) return `${esc(who.name)} is unaffected.`;
    const res = await dealDamage(who, amount, { damageType: w.type, derived: { ignoreDr: true }, source: actor, label: w.label });
    return `${esc(who.name)} takes <strong>${res.finalAmount}</strong> ${w.type} damage${res.notes.length ? ` (${esc(res.notes.join(", "))})` : ""}.`;
  };
  const around = (ft) => (t ? [t, ...others(t)].filter((x) => distFt(t, x) <= ft + 0.01 && !conditionOn(x.actor, "dead")) : []);

  if (w.burst) {
    if (ev.hit) {
      for (const x of t ? around(w.burst) : [{ actor: target }]) {
        if (["deafened", "deaf", "deafness"].some((k) => isImmune(x.actor, k)) || x.actor.system?.attributes?.energy?.immune?.sonic) { lines.push(`${esc(x.actor.name)} is unaffected.`); continue; }
        const s = await rollSave(x.actor, "fort", 15, 0, ["sonic"]);
        rolls.push(s);
        if (!s.success) await applyCondition(x.actor, "deafened", 600);
        lines.push(`${esc(x.actor.name)}: ${s.text}${s.success ? "." : ". Deafened for 1 hour."}`);
      }
    }
  } else if (ev.hit) {
    if (w.entangle) {
      const size = target.system?.traits?.effectiveSize || target.system?.traits?.size || "med";
      if (["huge", "grg", "col"].includes(size)) lines.push(`${esc(target.name)} is too large to be entangled.`);
      else if (["entangle", "entangled", "entanglement"].some((k) => isImmune(target, k))) lines.push(`${esc(target.name)} cannot be entangled.`);
      else {
        const dur = await rollFormula("2d4");
        const s = await rollSave(target, "ref", 15);
        rolls.push(dur, s);
        await applyCondition(target, "entangled", offTurnRounds(dur.total, isTurnOf(target)));
        if (!s.success) await applyCondition(target, "restrained", offTurnRounds(dur.total, isTurnOf(target)));
        lines.push(`${esc(target.name)} is entangled for ${dur.total} rounds. ${s.text}${s.success ? "." : ". Glued to the floor (DC 17 Strength check to break free)."}`);
      }
    } else {
      const dmg = await rollFormula(w.direct);
      rolls.push(dmg);
      lines.push(await hurt(target, dmg.total + pbs));
      if (w.burn) {
        await setState(target, { burning: true });
        lines.push(`${esc(target.name)} burns for another 1d6 fire next round unless the flames are put out (Reflex DC 15).`);
      }
      for (const x of around(5)) if (!sameToken(x, t) && splashHarms(w, x.actor)) lines.push(`Splash: ${await hurt(x.actor, w.splash)}`);
    }
  }
  if (!ev.hit) {
    const dir = await rollFormula("1d8");
    rolls.push(dir);
    const dev = splashDeviation(dir.total, increments);
    lines.push(`It lands ${dev.squares} square${dev.squares > 1 ? "s" : ""} ${dev.direction} of the target (d8: ${dir.total}).${w.splash ? " Creatures within 5 ft of that point take 1 splash damage." : w.burst ? " Creatures within 10 ft of that point make a DC 15 Fortitude save." : ""}`);
    if (w.splash || w.burst) lines.push(chatButton("combat-splash", w.burst ? "Save for targeted creatures" : "Apply splash to targeted creatures", { a: actor.uuid, k: w.key }));
  }
  return postCard(actor, item.name, lines.map((l) => `<p>${l}</p>`).join(""), rolls);
}

export async function resolveBurning(actor) {
  if (!truthy(combatState(actor).burning)) return;
  await setState(actor, { burning: false });
  if (conditionOn(actor, "dead")) return;
  const r = await rollFormula("1d6");
  const res = await dealDamage(actor, r.total, { damageType: "fire", derived: { ignoreDr: true }, label: "Alchemist's fire" });
  await postCard(actor, "Alchemist's fire", `<p>${esc(actor.name)} burns for <strong>${res.finalAmount}</strong> fire damage.</p>`, [r]);
}

export async function douseFlames(actor) {
  await spendAction(actor, "full");
  const s = await rollSave(actor, "ref", 15, 0, ["fire"]);
  if (s.success) await setState(actor, { burning: false });
  await postCard(actor, "Extinguish flames", `<p>${s.text}. ${s.success ? "The flames are out." : "The flames keep burning."}</p>`, [s]);
}

/* ---------------- Confusion ---------------- */

export async function rollConfusion(actor) {
  const r = await rollFormula("1d100");
  const b = confusionBehavior(r.total);
  let extra = "";
  const token = tokenOf(actor);
  if (b.key === "attackNearest" && token) {
    const near = others(token).filter((t) => !isDown(t.actor) && !t.document?.hidden).sort((x, y) => distFt(token, x) - distFt(token, y))[0];
    if (near) extra = `<p>Nearest creature: <strong>${esc(near.name)}</strong>.</p>${chatButton("combat-confused", `Attack ${near.name}`, { a: actor.uuid, t: near.actor.uuid })}`;
  }
  if (b.key === "babble" || b.key === "flee") {
    await updateAnyActor(actor, { "system.attributes.combat.standardLeft": false, ...(b.key === "babble" ? { "system.attributes.combat.moveLeft": false } : {}) });
  }
  await postCard(actor, `${actor.name} is confused`, `<p>d%: <strong>${r.total}</strong>. ${b.text}</p>${extra}`, [r]);
}
