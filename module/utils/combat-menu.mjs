/** Combat action buttons shared by the actor sheet and the Combat Window. */

import { combatFeats } from "../helpers/combat-feats.mjs";
import { actorKey, combatState, conditionOn, isHelpless, truthy } from "../helpers/combat-traits.mjs";
import { postManeuverChat } from "../helpers/combat-maneuvers.mjs";
import * as act from "./combat-actions.mjs";
import { actNow, delayTurn, readyAction, triggerReady } from "./combat-initiative.mjs";

/** @returns {Array<{id, label, title, active?, disabled?, run}>} */
export function combatMenu(actor, { target = null, inWindow = false } = {}) {
  const out = [];
  const add = (id, label, title, run, extra = {}) => out.push({ id, label, title, run, ...extra });
  const st = combatState(actor);
  const cb = actor.system?.attributes?.combat || {};
  const feats = combatFeats(actor);
  const combat = act.activeCombat();
  const fighting = Boolean(combat && act.combatantOf(actor, combat));
  const myTurn = fighting && act.isTurnOf(actor);

  if (truthy(st.burning)) add("douse", "Extinguish flames", "Full-round action, Reflex DC 15", () => act.douseFlames(actor), { active: true });
  if (fighting) {
    if (myTurn) {
      add("delay", "Delay", "Hold your turn and act later", () => delayTurn(actor));
      if (!truthy(cb.readied)) add("ready", "Ready", "Spend a standard action to ready an action", () => readyAction(actor));
      add("step", "5-foot step", "Your movement this turn does not provoke", () => act.setMoveMode(actor, "step"), { active: st.moveMode === "step" });
      add("withdraw", "Withdraw", "Full-round action. Leaving your starting square does not provoke", () => act.setMoveMode(actor, "withdraw"), { active: st.moveMode === "withdraw" });
    } else {
      if (truthy(cb.delayed)) add("act-now", "Act now", "End your delay and take your turn", () => actNow(actor), { active: true });
      if (truthy(cb.readied)) add("trigger", "Trigger readied action", st.readyText || "Take the readied action", () => triggerReady(actor), { active: true });
    }
  }

  const stun = act.stunningLeft(actor);
  if (stun) {
    const used = act.roundKey() && st.stunRound === act.roundKey();
    add("stun", `Stunning Fist (${stun.left}/${stun.max})`, `Next unarmed attack stuns on a hit (Fort DC ${stun.dc})`, () => act.toggleStunningFist(actor),
      { active: truthy(st.stunArmed), disabled: !truthy(st.stunArmed) && (stun.left <= 0 || Boolean(used)) });
  }
  if (feats.dodge) {
    const same = target && st.dodgeTarget === actorKey(target);
    add("dodge", st.dodgeTarget ? `Dodging ${st.dodgeName}` : "Dodge target", same || !st.dodgeTarget ? "+1 AC against the targeted opponent" : "Pick another opponent, or click again to clear", () => act.setDodge(actor, target), { active: Boolean(st.dodgeTarget) });
  }
  if (feats.whirlwind) add("whirlwind", "Whirlwind Attack", "One melee attack against each opponent in reach", () => act.whirlwindAttack(actor));
  if (feats.springAttack) add("spring", "Spring Attack", "One melee attack; moving away from that target does not provoke", () => act.mobileAttack(actor, "spring", target));
  if (feats.shotOnTheRun) add("shot", "Shot on the Run", "One ranged attack while moving", () => act.mobileAttack(actor, "shot", target));
  if (feats.improvedUnarmed && !inWindow) add("nonlethal", "Nonlethal unarmed", "Deal nonlethal damage with unarmed strikes", () => act.setState(actor, { unarmedNonlethal: !truthy(st.unarmedNonlethal) }), { active: truthy(st.unarmedNonlethal) });
  if (!feats.preciseShot && [...(actor.items ?? [])].some((i) => (i.type === "weapon" || i.type === "attack") && /ranged|thrown/i.test(`${i.system?.weaponSubtype || ""} ${i.system?.attackType || ""} ${i.system?.actionType || ""}`))) {
    add("into-melee", "Shooting into melee", "−4 on ranged attacks (no Precise Shot)", () => act.setState(actor, { intoMelee: !truthy(st.intoMelee) }), { active: truthy(st.intoMelee) });
  }
  if (act.splashItems(actor).length) add("splash", "Throw splash weapon", "Alchemist's fire, acid, holy water, tanglefoot bag, or thunderstone", () => act.chooseSplash(actor, target));
  if (!inWindow || (target && (isHelpless(target) || act.isDown(target)))) add("coup", "Coup de grace", "Automatic critical hit on a helpless target", () => act.coupDeGrace(actor, target));
  if (conditionOn(actor, "confused")) add("confused", "Roll confusion", "Roll d% for this turn's behavior", () => act.rollConfusion(actor));
  return out;
}

/** Route sheet procedures to the live action when it applies. Returns true when handled. */
export async function runCombatProcedure(id, actor) {
  const target = [...(game.user?.targets ?? [])].find((t) => t.actor && t.actor.uuid !== actor.uuid);
  if (["grapple", "overrun", "feint"].includes(id) && target) {
    await postManeuverChat(id, actor, { targetToken: target, targetActor: target.actor });
    return true;
  }
  if (id === "coup-de-grace" && target) { await act.coupDeGrace(actor, target.actor); return true; }
  if (id === "splash" && target && act.splashItems(actor).length) { await act.chooseSplash(actor, target.actor); return true; }
  if ((id === "withdraw" || id === "five-foot") && act.isTurnOf(actor)) {
    await act.setMoveMode(actor, id === "withdraw" ? "withdraw" : "step");
  }
  return false;
}
