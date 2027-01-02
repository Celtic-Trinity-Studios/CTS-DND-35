/**
 * Apply or undo combat damage on a target actor (linked or synthetic token actor).
 * Players without owner permission on the target route the update through the active GM via socket.
 */

import { computeDamageApplication } from "../helpers/combat-resolution.mjs";
import { computeHealingApplication } from "../helpers/spell-automation.mjs";
import { AUTO_VITALITY_KEYS, vitalityLabel } from "../helpers/status-effects.mjs";
import { actorForPersist } from "./persist-actor.mjs";
import { emitRulesEvent, filterDamage } from "../helpers/rules-shared.mjs";

/** @type {Map<string, (result: object) => void>} */
export const pendingCombatRequests = new Map();

/**
 * Execute a damage update locally (must be called on a client with permission to update target).
 * @param {{ targetActorUuid: string, amount: number, nonlethal?: boolean }} params
 */
export async function executeApplyDamage({ targetActorUuid, amount, nonlethal = false, damageType = "" }) {
  try {
    const doc = await fromUuid(targetActorUuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") {
      return { ok: false, error: "Target actor could not be found." };
    }
    const target = actorForPersist(actor) ?? actor;
    const hp = target.system?.attributes?.hp || {};
    const undoState = {
      hpValue: Math.floor(Number(hp.value) || 0),
      hpTemp: Math.max(0, Math.floor(Number(hp.temp) || 0)),
      hpNonlethal: Math.max(0, Math.floor(Number(hp.nonlethal) || 0)),
      tempSources: Array.isArray(hp.tempSources) ? foundry.utils.deepClone(hp.tempSources) : [],
    };
    const beforeConds = {};
    for (const key of AUTO_VITALITY_KEYS) {
      beforeConds[key] = Boolean(target.system?.details?.status?.conditions?.[key]);
    }
    const hit = filterDamage(target, { amount, nonlethal, damageType });
    const calc = computeDamageApplication({ hp, amount: hit.amount, nonlethal: hit.nonlethal });
    if (Object.keys(calc.patch).length) {
      await target.update(calc.patch);
    }
    const statusAdded = [];
    for (const key of AUTO_VITALITY_KEYS) {
      if (!beforeConds[key] && Boolean(target.system?.details?.status?.conditions?.[key])) {
        statusAdded.push(vitalityLabel(key));
      }
    }
    await emitRulesEvent("damageApplied", { actor: target, amount: hit.amount, nonlethal: hit.nonlethal, damageType, previousHp: calc.previousHp, nextHp: calc.nextHp });
    return {
      ok: true,
      targetName: target.name,
      previousHp: calc.previousHp,
      nextHp: calc.nextHp,
      tempAbsorbed: calc.tempAbsorbed,
      hpLost: calc.hpLost,
      nonlethalAdded: calc.nonlethalAdded,
      statusAdded,
      undoState,
    };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to apply combat damage.", err);
    return { ok: false, error: err?.message || "Failed to apply damage." };
  }
}

/**
 * Apply magical healing locally (must be called on a client with permission to update target).
 * @param {{ targetActorUuid: string, amount: number }} params
 */
export async function executeApplyHealing({ targetActorUuid, amount }) {
  try {
    const doc = await fromUuid(targetActorUuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") {
      return { ok: false, error: "Target actor could not be found." };
    }
    const target = actorForPersist(actor) ?? actor;
    const hp = target.system?.attributes?.hp || {};
    const calc = computeHealingApplication({ hp, amount });
    if (Object.keys(calc.patch).length) await target.update(calc.patch);
    return {
      ok: true,
      targetName: target.name,
      previousHp: calc.previousHp,
      nextHp: calc.nextHp,
      healed: calc.healed,
      nonlethalRemoved: calc.nonlethalRemoved,
    };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to apply healing.", err);
    return { ok: false, error: err?.message || "Failed to apply healing." };
  }
}

/**
 * Restore a target's HP snapshot (for undoing a damage application).
 * @param {{ targetActorUuid: string, undoState: object }} params
 */
export async function executeUndoDamage({ targetActorUuid, undoState }) {
  try {
    if (!undoState || typeof undoState !== "object") {
      return { ok: false, error: "Invalid undo state." };
    }
    const hpValue = Number(undoState.hpValue);
    const hpTemp = Number(undoState.hpTemp);
    const hpNonlethal = Number(undoState.hpNonlethal);
    if (!Number.isFinite(hpValue) || !Number.isFinite(hpTemp) || !Number.isFinite(hpNonlethal)) {
      return { ok: false, error: "Invalid undo HP values." };
    }
    const doc = await fromUuid(targetActorUuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") {
      return { ok: false, error: "Target actor could not be found." };
    }
    const target = actorForPersist(actor) ?? actor;
    const patch = {
      "system.attributes.hp.value": Math.floor(hpValue),
      "system.attributes.hp.temp": Math.max(0, Math.floor(hpTemp)),
      "system.attributes.hp.nonlethal": Math.max(0, Math.floor(hpNonlethal)),
      "system.attributes.hp.tempSources": Array.isArray(undoState.tempSources) ? foundry.utils.deepClone(undoState.tempSources) : [],
    };
    await target.update(patch);
    return { ok: true, targetName: target.name, nextHp: Math.floor(hpValue) };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to undo combat damage.", err);
    return { ok: false, error: err?.message || "Failed to undo damage." };
  }
}

function _sendSocketRequest(payload) {
  const activeGm = game.users?.activeGM ?? game.users?.find((u) => u.active && u.isGM);
  if (!activeGm) {
    return Promise.resolve({ ok: false, error: "No active GM connected to apply damage to that target." });
  }
  const requestId = foundry.utils.randomID();
  return new Promise((resolve) => {
    pendingCombatRequests.set(requestId, resolve);
    game.socket.emit("system.cts-dnd-35", {
      ...payload,
      requestId,
      userId: game.user.id,
      gmUserId: activeGm.id,
    });
    window.setTimeout(() => {
      if (pendingCombatRequests.has(requestId)) {
        pendingCombatRequests.delete(requestId);
        resolve({ ok: false, error: "Timed out waiting for GM to apply damage." });
      }
    }, 10000);
  });
}

/**
 * Apply combat damage to a target actor, using the GM socket if the current user doesn't own it.
 * @param {Actor} targetActor
 * @param {{ amount: number, nonlethal?: boolean, sourceActorName?: string, attackName?: string }} opts
 */
export async function applyDamageToTarget(targetActor, { amount, nonlethal = false, sourceActorName = "", attackName = "", damageType = "" }) {
  if (!targetActor) return { ok: false, error: "No target selected." };
  const targetActorUuid = targetActor.uuid;
  if (targetActor.isOwner || game.user?.isGM) {
    return executeApplyDamage({ targetActorUuid, amount, nonlethal, damageType });
  }
  return _sendSocketRequest({
    action: "combatApplyDamage",
    damageType,
    targetActorUuid,
    amount,
    nonlethal,
    sourceActorName,
    attackName,
  });
}

/**
 * Apply healing to a target actor, using the GM socket if the current user doesn't own it.
 * @param {Actor} targetActor
 * @param {{ amount: number }} opts
 */
export async function applyHealingToTarget(targetActor, { amount } = {}) {
  if (!targetActor) return { ok: false, error: "No target selected." };
  const targetActorUuid = targetActor.uuid;
  if (targetActor.isOwner || game.user?.isGM) {
    return executeApplyHealing({ targetActorUuid, amount });
  }
  return _sendSocketRequest({
    action: "combatApplyHealing",
    targetActorUuid,
    amount,
  });
}

/**
 * Undo a previously applied damage entry.
 * @param {Actor} targetActor
 * @param {object} undoState
 */
export async function undoDamageOnTarget(targetActor, undoState) {
  if (!targetActor || !undoState) return { ok: false, error: "Cannot undo." };
  const targetActorUuid = targetActor.uuid;
  if (targetActor.isOwner || game.user?.isGM) {
    return executeUndoDamage({ targetActorUuid, undoState });
  }
  return _sendSocketRequest({
    action: "combatUndoDamage",
    targetActorUuid,
    undoState,
  });
}
