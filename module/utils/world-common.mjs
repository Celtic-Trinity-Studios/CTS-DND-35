/** Runtime helpers shared by the world rules features. */

import { computeDeathThreshold, evaluateSkillNaturalRoll } from "../helpers/house-rules.mjs";
import { actorHitDice } from "../helpers/rules-shared.mjs";
import { getHouseRules } from "./house-rules.mjs";
import { actorForPersist } from "./persist-actor.mjs";
import { esc, postCard, registerGmAction, rollD20, runGmAction, selectedActor, targetedActors, updateAnyActor } from "./rules-actions.mjs";

export const int = (v) => Math.trunc(Number(v) || 0);
export const worldTime = () => Number(globalThis.game?.time?.worldTime) || 0;
export const newId = () => Math.random().toString(36).slice(2, 10);
export const warn = (msg) => globalThis.ui?.notifications?.warn(msg);
export const info = (msg) => globalThis.ui?.notifications?.info(msg);
export const worldState = (actor) => actor?.system?.rules?.world || {};
export const isCreature = (actor) => actor?.type === "character" || actor?.type === "npc";
export const canEdit = (actor) => Boolean(actor?.isOwner || globalThis.game?.user?.isGM);
export const actorName = (actor) => actor?.token?.name || actor?.name || "Creature";
export const para = (lines) => lines.filter(Boolean).map((l) => `<p>${l}</p>`).join("");

export const selectedOrNull = () => selectedActor();

export function houseRules() {
  try { return getHouseRules() || {}; } catch { return {}; }
}

export function deathThreshold(actor) {
  const s = actor?.system || {};
  return computeDeathThreshold({
    conScore: Number(s.abilities?.con?.effective ?? s.abilities?.con?.value ?? 10),
    level: actorHitDice(actor) || 1,
    hpMax: int(s.attributes?.hp?.max),
    rule: houseRules().deathThreshold,
  });
}

export function isDead(actor) {
  const st = actor?.system?.details?.status || {};
  return Boolean(st.conditions?.dead) || st.vitality === "dead";
}

export async function actorFromUuid(uuid) {
  if (!uuid) return null;
  const doc = await fromUuid(uuid);
  return (doc?.documentName === "Token" ? doc.actor : doc) || null;
}

registerGmAction("worldSetHp", async ({ uuid, value, kill }) => {
  const actor = await actorFromUuid(uuid);
  if (!actor) return { ok: false };
  const patch = {};
  if (kill) {
    patch["system.attributes.hp.value"] = Math.min(int(actor.system?.attributes?.hp?.value), deathThreshold(actor));
    patch["system.details.status.vitality"] = "dead";
    patch["system.details.status.conditions.dead"] = true;
  } else if (Number.isFinite(Number(value))) {
    patch["system.attributes.hp.value"] = int(value);
  }
  await (actorForPersist(actor) ?? actor).update(patch);
  return { ok: true };
});

/** Set current HP directly (no damage filters), routing through the GM when needed. */
export async function setHp(actor, value, extra = {}) {
  if (canEdit(actor)) return updateAnyActor(actor, { "system.attributes.hp.value": int(value), ...extra });
  const res = await runGmAction("worldSetHp", { uuid: actor.uuid, value: int(value) });
  if (Object.keys(extra).length) await updateAnyActor(actor, extra);
  return res;
}

export async function killActor(actor) {
  if (!canEdit(actor)) return runGmAction("worldSetHp", { uuid: actor.uuid, kill: true });
  return updateAnyActor(actor, {
    "system.attributes.hp.value": Math.min(int(actor.system?.attributes?.hp?.value), deathThreshold(actor)),
    "system.details.status.vitality": "dead",
    "system.details.status.conditions.dead": true,
  });
}

function isHidden(actor) {
  if (!actor) return false;
  if (actor.isToken) return Boolean(actor.token?.hidden);
  const tokens = actor.getActiveTokens?.(false, true) ?? [];
  return tokens.length > 0 && tokens.every((t) => t.hidden);
}

/** Chat card that stays private to GMs for hidden tokens or when asked. */
export async function worldCard(actor, title, body, rolls = [], { gmOnly = false } = {}) {
  if (!gmOnly && !isHidden(actor)) return postCard(actor, title, body, rolls);
  const Doc = globalThis.foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  return Doc.create({
    speaker: actor ? Doc.getSpeaker({ actor }) : Doc.getSpeaker(),
    content: `<div class="cts-rules-card"><h3>${esc(title)}</h3>${body}</div>`,
    rolls: rolls.map((r) => (r?.roll && typeof r.roll === "object" ? r.roll : r)).filter(Boolean),
    whisper: Doc.getWhisperRecipients("GM").map((u) => u.id ?? u),
  });
}

export const abilityCheckMod = (actor, key) => int(actor?.system?.abilities?.[key]?.mod) - int(actor?.system?.attributes?.abilityCheckPenalty);
export const skillMod = (actor, key) => int(actor?.system?.skills?.[key]?.total);

/** A d20 check honoring the natural 20/1 house rule. */
export async function rollCheck(mod, dc = null) {
  const r = await rollD20(mod);
  const nat = evaluateSkillNaturalRoll(r.natural, houseRules().nat20Nat1Skills);
  const total = r.total + nat.bonus;
  let success = dc == null ? null : total >= dc;
  if (dc != null && houseRules().nat20Nat1Skills === "auto") {
    if (r.natural === 20) success = true;
    if (r.natural === 1) success = false;
  }
  return { ...r, total, mod, success, text: `<strong>${total}</strong>${dc == null ? "" : ` vs DC ${dc}: ${success ? "success" : "failure"}`}` };
}

/** Targeted actors, falling back to selected tokens. */
export function chosenActors({ fallbackSelected = true } = {}) {
  const t = targetedActors();
  if (t.length || !fallbackSelected) return t;
  const sel = (globalThis.canvas?.tokens?.controlled ?? []).map((x) => x.actor).filter(Boolean);
  if (sel.length) return sel;
  const one = selectedActor();
  return one ? [one] : [];
}

/** Every actor that may carry running state: world actors plus unlinked tokens. */
export function allLiveActors() {
  const seen = new Map();
  for (const a of globalThis.game?.actors ?? []) if (isCreature(a)) seen.set(a.uuid, a);
  for (const scene of globalThis.game?.scenes ?? []) {
    if (!scene.active && scene.id !== globalThis.canvas?.scene?.id) continue;
    for (const t of scene.tokens ?? []) {
      if (!t.actorLink && t.actor && isCreature(t.actor)) seen.set(t.actor.uuid, t.actor);
    }
  }
  return [...seen.values()];
}

const queues = new Map();
/** Run work for one actor in order so overlapping updates do not overwrite each other. */
export function serial(key, fn) {
  const prev = queues.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  queues.set(key, next);
  next.finally(() => { if (queues.get(key) === next) queues.delete(key); }).catch(() => {});
  return next;
}
