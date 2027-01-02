/** Delay, Ready, surprise rounds, and automatic flat-footed at the start of combat. */

import { actorKey, combatState, conditionOn, int, truthy } from "../helpers/combat-traits.mjs";
import { indexAfterMove, initiativeBefore } from "../helpers/combat-flow.mjs";
import { chatButton, esc, postCard, promptFields, registerGmAction, runGmAction, updateAnyActor } from "./rules-actions.mjs";
import { S, SCOPE, activeCombat, combatSetting, combatantOf, isTurnOf, resolveBurning, rollConfusion, spendAction, warn } from "./combat-actions.mjs";

const C = "system.attributes.combat";
const creature = (a) => a && (a.type === "character" || a.type === "npc");

registerGmAction("combatReorder", async ({ combatId, combatantId, mode }, sender) => {
  const combat = game.combats.get(combatId);
  const me = combat?.combatants.get(combatantId);
  const current = combat?.combatant;
  if (!me || !current) return { ok: false, error: "Combat not found." };
  if (sender && !sender.isGM && !me.actor?.testUserPermission(sender, "OWNER")) return { ok: false, error: "Not allowed." };
  if (me.id === current.id) return { ok: false, error: "It is already this creature's turn." };
  const init = initiativeBefore(combat.turns, current, me);
  const idx = indexAfterMove(combat.turns, me.id, init);
  await me.update({ initiative: init }, { turnEvents: false });
  const at = (id) => { const i = combat.turns.findIndex((c) => c.id === id); return i < 0 ? idx : i; };
  if (mode === "delay") {
    await me.actor.update({ [`${C}.delayed`]: false });
    await combat.update({ turn: at(me.id) }, { direction: 1 });
  } else {
    if (combat.turn !== at(current.id)) await combat.update({ turn: at(current.id) }, { turnEvents: false });
    await me.actor.update({ [`${C}.readied`]: false, [`${S}.readyText`]: "", [`${S}.readyNow`]: `${combat.id}:${combat.round}:${current.id}` });
  }
  return { ok: true };
});

export async function delayTurn(actor) {
  const combat = activeCombat();
  const me = combatantOf(actor, combat);
  if (!me) return warn(`${actor.name} is not in an active combat.`);
  if (!isTurnOf(actor)) return warn("You can only delay on your own turn.");
  await updateAnyActor(actor, { [`${C}.delayed`]: true });
  await postCard(actor, "Delay", `<p>${esc(me.name)} delays.</p>${chatButton("combat-act-now", "Act now", { c: combat.id, id: me.id, a: actor.uuid })}`);
  const r = await runGmAction("combatAdvance", { combatId: combat.id, combatantId: me.id });
  if (!r?.ok) warn(r?.error || "Ask the GM to advance the turn.");
}

registerGmAction("combatAdvance", async ({ combatId, combatantId }, sender) => {
  const combat = game.combats.get(combatId);
  const me = combat?.combatants.get(combatantId);
  if (!me || combat.combatant?.id !== me.id) return { ok: false, error: "The turn has already moved on." };
  if (sender && !sender.isGM && !me.actor?.testUserPermission(sender, "OWNER")) return { ok: false, error: "Not allowed." };
  await combat.nextTurn();
  return { ok: true };
});

export async function actNow(actor) {
  const combat = activeCombat();
  const me = combatantOf(actor, combat);
  if (!me) return warn("No active combat.");
  if (!truthy(actor.system?.attributes?.combat?.delayed)) return warn(`${actor.name} is not delaying.`);
  const r = await runGmAction("combatReorder", { combatId: combat.id, combatantId: me.id, mode: "delay" });
  if (!r?.ok) return warn(r?.error || "Could not change initiative.");
  await postCard(actor, "Delay ends", `<p>${esc(me.name)} acts now and keeps this place in the initiative order.</p>`);
}

export async function readyAction(actor) {
  const combat = activeCombat();
  const me = combatantOf(actor, combat);
  if (!me) return warn(`${actor.name} is not in an active combat.`);
  if (!isTurnOf(actor)) return warn("You can only ready an action on your own turn.");
  const r = await promptFields("Ready an action", [{ name: "text", label: "Trigger and action", value: "" }], { intro: "For example: attack the first enemy through the door.", okLabel: "Ready" });
  if (!r) return;
  await spendAction(actor, "standard");
  await updateAnyActor(actor, { [`${C}.readied`]: true, [`${S}.readyText`]: r.text || "an action" });
  await postCard(actor, "Ready", `<p>${esc(me.name)} readies: ${esc(r.text || "an action")}.</p>${chatButton("combat-trigger", "Trigger readied action", { a: actor.uuid })}`);
}

export async function triggerReady(actor) {
  const combat = activeCombat();
  const me = combatantOf(actor, combat);
  if (!me) return warn("No active combat.");
  if (!truthy(actor.system?.attributes?.combat?.readied)) return warn(`${actor.name} has no readied action.`);
  const text = combatState(actor).readyText || "an action";
  const r = await runGmAction("combatReorder", { combatId: combat.id, combatantId: me.id, mode: "ready" });
  if (!r?.ok) return warn(r?.error || "Could not change initiative.");
  await postCard(actor, "Readied action", `<p>${esc(me.name)} acts before ${esc(combat.combatant?.name || "the current combatant")}: ${esc(text)}. Initiative moves to just before ${esc(combat.combatant?.name || "them")}.</p>`);
}

/* ---------------- Surprise ---------------- */

export async function startSurpriseRound(combat = game.combat) {
  if (!game.user?.isGM) return;
  if (!combat) return warn("Create a combat first.");
  if (combat.started) return warn("A surprise round must be set up before combat begins.");
  const list = [...combat.combatants];
  if (!list.length) return warn("Add combatants first.");
  const selected = new Set((canvas?.tokens?.controlled ?? []).map((t) => t.id));
  const r = await promptFields("Surprise round", list.map((c) => ({ name: `c${c.id}`, label: c.name, type: "checkbox", value: selected.has(c.tokenId) })), {
    intro: "Check everyone who is aware. Each aware creature takes one standard or move action. The rest stay flat-footed.", okLabel: "Start surprise round",
  });
  if (!r) return;
  const aware = list.filter((c) => r[`c${c.id}`]).map((c) => c.id);
  if (!aware.length || aware.length === list.length) return warn("A surprise round needs at least one aware and one surprised creature.");
  await combat.setFlag(SCOPE, "surprise", { active: true, aware });
  await combat.startCombat();
  await postCard(null, "Surprise round", `<p>Acting: ${esc(list.filter((c) => aware.includes(c.id) && !c.hidden).map((c) => c.name).join(", ") || "unseen foes")}. Everyone else is surprised.</p>`);
}

/* ---------------- Lifecycle ---------------- */

export async function onCombatStart(combat) {
  const auto = combatSetting("autoFlatFooted");
  const first = combat.combatant?.id;
  for (const c of combat.combatants) {
    const a = c.actor;
    if (!creature(a)) continue;
    const patch = { [`${C}.aooSpent`]: 0, [`${C}.standardLeft`]: true, [`${C}.moveLeft`]: true, [`${C}.swiftLeft`]: true };
    if (auto && c.id !== first && !truthy(a.system?.attributes?.combat?.flatFooted)) {
      patch[`${C}.flatFooted`] = true;
      patch[`${S}.autoFlat`] = true;
    }
    try { await updateAnyActor(a, patch); } catch (err) { console.warn(err); }
  }
}

export async function onCombatEnd(combat) {
  for (const c of combat.combatants ?? []) {
    const a = c.actor;
    if (!creature(a)) continue;
    const st = combatState(a);
    const cb = a.system?.attributes?.combat || {};
    const patch = {};
    if (truthy(st.autoFlat)) Object.assign(patch, { [`${C}.flatFooted`]: false, [`${S}.autoFlat`]: false });
    for (const k of ["feintedBy", "feintedName", "moveMode", "readyText", "readyNow", "springExempt", "dodgeTarget", "dodgeName"]) if (st[k]) patch[`${S}.${k}`] = "";
    for (const k of ["stunArmed", "burning", "intoMelee"]) if (truthy(st[k])) patch[`${S}.${k}`] = false;
    for (const k of ["delayed", "readied"]) if (truthy(cb[k])) patch[`${C}.${k}`] = false;
    if (int(cb.aooSpent)) patch[`${C}.aooSpent`] = 0;
    for (const k of ["standardLeft", "moveLeft", "swiftLeft"]) if (cb[k] === false) patch[`${C}.${k}`] = true;
    if (Object.keys(patch).length) try { await updateAnyActor(a, patch); } catch (err) { console.warn(err); }
  }
}

/** Runs after the turn's actions and condition durations are refreshed. */
export async function onCombatTurn(combat, actor) {
  if (!creature(actor)) return;
  const st = combatState(actor);
  const patch = {};
  if (truthy(st.autoFlat)) Object.assign(patch, { [`${C}.flatFooted`]: false, [`${S}.autoFlat`]: false });
  for (const k of ["moveMode", "readyText", "readyNow", "springExempt"]) if (st[k]) patch[`${S}.${k}`] = "";
  if (Object.keys(patch).length) await updateAnyActor(actor, patch);
  for (const c of combat.combatants) {
    const o = c.actor && combatState(c.actor);
    if (o?.feintedBy === actorKey(actor) && combat.round > int(o.feintRound) + 1) {
      await updateAnyActor(c.actor, { [`${S}.feintedBy`]: "", [`${S}.feintedName`]: "" });
    }
  }
  const surprise = combat.flags?.[SCOPE]?.surprise;
  if (surprise?.active && combat.round > 1) {
    await combat.setFlag(SCOPE, "surprise", { active: false, aware: [] });
    await postCard(null, "Surprise round over", "<p>Everyone may now act.</p>");
  }
  await resolveBurning(actor);
  if (conditionOn(actor, "confused")) await rollConfusion(actor);
}
