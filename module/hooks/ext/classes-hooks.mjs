/** Foundry hooks for classes. */

import { isActiveGm, onActorSheet, onTurnStart } from "../../utils/rules-actions.mjs";
import * as A from "../../utils/classes-actions.mjs";
import { renderPanels } from "../../utils/classes-panels.mjs";
import { stubReplacement } from "../../helpers/classes-feature-text.mjs";
import { classProfile, weeklyRestPatch } from "../../helpers/classes-rules.mjs";
import { onRulesEvent, overrideGmTool, registerItemUseHandler, registerRestHook } from "../../helpers/rules-shared.mjs";
import { currentWorldTime } from "../../helpers/calendar.mjs";

const stateOf = (a) => a?.system?.rules?.classes || {};
const guard = (fn) => (...args) => Promise.resolve().then(() => fn(...args)).catch((err) => console.error("CTS 3.5e SRD | class feature hook failed", err));

const ITEM_ACTIONS = {
  "rage": (a) => A.startRage(a),
  "bardic knowledge": (a) => A.bardicKnowledge(a),
  "countersong": (a) => A.performSong(a, "countersong"),
  "fascinate": (a) => A.performSong(a, "fascinate"),
  "inspire courage": (a) => A.performSong(a, "courage"),
  "inspire competence": (a) => A.performSong(a, "competence"),
  "inspire greatness": (a) => A.performSong(a, "greatness"),
  "inspire heroics": (a) => A.performSong(a, "heroics"),
  "song of freedom": (a) => A.performSong(a, "freedom"),
  "turn or rebuke undead": (a) => A.turnUndead(a),
  "turn undead": (a) => A.turnUndead(a),
  "wild empathy": (a) => A.wildEmpathy(a),
  "wild shape": (a) => (stateOf(a).wildShape?.name ? A.revertForm(a) : A.wildShape(a)),
  "elemental": (a) => A.wildShape(a, { elemental: true }),
  "wholeness of body": (a) => A.wholeness(a),
  "slow fall": (a) => A.slowFall(a),
  "abundant step": (a) => A.abundantStep(a),
  "quivering palm": (a) => A.quiveringPalm(a),
  "empty body": (a) => A.emptyBody(a),
  "smite evil": (a) => A.smiteEvil(a),
  "lay on hands": (a) => A.layOnHands(a),
  "detect evil": (a) => A.detectEvil(a),
  "remove disease": (a) => A.removeDisease(a),
  "defensive roll": (a) => A.defensiveRoll(a),
  "opportunist": (a) => A.opportunist(a),
  "slippery mind": (a) => A.slipperyMind(a),
};

export async function useFeatureItem(item, actor) {
  if (item?.type !== "feature" || !actor || item.system?.toggleable === true) return false;
  const entry = Object.values(classProfile(actor).named).find((e) => e.items.includes(item));
  const run = entry && !entry.custom && ITEM_ACTIONS[entry.key];
  if (!run) return false;
  await run(actor);
  return true;
}

export function restHook(actorData, plan, options = {}) {
  if (!plan.isLong || options.resetResources === false) return;
  const week = weeklyRestPatch(actorData?.system);
  if (week) {
    Object.assign(plan.actorPatch, week.patch);
    if (week.reset) plan.summaryLines.push("Weekly abilities restored");
  }
  if (stateOf(actorData).rageFatigue) plan.actorPatch["system.rules.classes.rageFatigue"] = false;
  if (stateOf(actorData).smiteArmed) plan.actorPatch["system.rules.classes.smiteArmed"] = false;
}

function liveActors() {
  const out = new Map();
  for (const a of game.actors ?? []) out.set(a.uuid, a);
  for (const t of globalThis.canvas?.scene?.tokens ?? []) if (t.actor && !t.actorLink) out.set(t.actor.uuid, t.actor);
  return [...out.values()];
}

async function onBuffGone(item, userId) {
  const actor = item.parent;
  if (item.type !== "buff" || !actor || userId !== game.user?.id) return;
  const flags = item.flags?.["cts-dnd-35"] || {};
  if (flags.classFeature === "rage") await A.afterRage(actor, flags.classData?.fatigue !== false);
  else if (item.name === "Inspire Greatness") {
    await new Promise((r) => setTimeout(r, 500));
    if ([...actor.items].some((i) => i.type === "buff" && i.name === item.name)) return;
    const src = actor.system.attributes?.hp?.tempSources || [];
    if (src.some((s) => s.label === item.name)) await actor.update({ "system.attributes.hp.tempSources": src.filter((s) => s.label !== item.name) });
  }
}

let auraTimer = null;
function queueAuras() {
  if (!isActiveGm() || auraTimer) return;
  auraTimer = setTimeout(guard(async () => {
    auraTimer = null;
    for (const t of globalThis.canvas?.scene?.tokens ?? []) {
      const a = t.actor;
      if (a && [...a.items].some((i) => (i.type === "class" && /paladin/i.test(i.name)) || (i.type === "feature" && /aura of courage/i.test(i.name)))) await A.syncAura(a);
    }
  }), 400);
}

export function register() {
  onActorSheet((actor, root) => renderPanels(actor, root));
  A.registerClassChatActions();
  overrideGmTool("create-familiar", A.gmCreateFamiliar);
  registerItemUseHandler(useFeatureItem);
  registerRestHook(restHook);
  onRulesEvent("attackResolved", A.onAttackResolved);
  onRulesEvent("damageApplied", A.onDamageApplied);

  Hooks.on("preCreateItem", (item) => {
    const text = stubReplacement({ type: item.type, name: item.name, system: item._source?.system ?? item.system });
    if (text) item.updateSource({ "system.description": text });
  });
  Hooks.on("deleteItem", guard((item, _o, userId) => onBuffGone(item, userId)));

  Hooks.on("deleteCombat", guard(async (combat) => {
    if (!isActiveGm()) return;
    for (const c of combat.combatants ?? []) {
      const a = c.actor;
      if (!a) continue;
      const rage = [...a.items].find((i) => i.flags?.["cts-dnd-35"]?.classFeature === "rage");
      if (rage) await rage.delete();
      await A.clearRageFatigue(a);
      if (stateOf(a).song?.key) await A.endSong(a, { quiet: true });
    }
  }));

  Hooks.on("updateWorldTime", guard(async () => {
    if (!isActiveGm()) return;
    const now = currentWorldTime();
    for (const a of liveActors()) {
      const w = stateOf(a).wildShape;
      if (w?.name && w.expires && now >= w.expires) await A.revertForm(a);
    }
  }));

  Hooks.on("updateToken", (_t, changed) => { if ("x" in changed || "y" in changed) queueAuras(); });
  onTurnStart(() => queueAuras());

  Hooks.on("updateItem", guard(async (item, changed, _o, userId) => {
    if (item.type !== "class" || changed.system?.level === undefined || userId !== game.user?.id || !item.parent) return;
    const kinds = Object.keys(stateOf(item.parent).companions || {});
    if (!kinds.length) return;
    await new Promise((r) => setTimeout(r, 1500));
    for (const kind of kinds) {
      const comp = A.linkedCompanion(item.parent, kind);
      if (comp?.isOwner && A.companionStale(item.parent, kind)) await A.updateCompanion(item.parent, kind);
    }
  }));

  Hooks.on("deleteActor", guard(async (actor) => {
    const c = stateOf(actor).companion;
    const master = c?.master?.id && game.actors.get(c.master.id);
    if (!master || !isActiveGm() || stateOf(master).companions?.[c.kind]?.id !== actor.id) return;
    await master.update({ [`system.rules.classes.companions.${c.kind}`]: { id: "", key: "", away: false, forced: false } });
  }));
}
