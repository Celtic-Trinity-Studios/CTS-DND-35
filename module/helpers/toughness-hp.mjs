/**
 * Keep stored HP in sync with Toughness-family feats.
 * HP max is a stored field, so the feat bonus is applied as a delta and tracked
 * on flags.cts-dnd-35.toughnessHpApplied.
 */

import { toughnessHpFromItems } from "./table-combat.mjs";

function actorHitDice(actor) {
  let hd = Math.max(0, Math.floor(Number(actor?.system?.details?.racialHd) || 0));
  for (const item of actor?.items || []) {
    if (item?.type !== "class") continue;
    hd += Math.max(0, Math.floor(Number(item.system?.level) || 0));
  }
  return hd;
}

export const TOUGHNESS_HP_FLAG = "toughnessHpApplied";

let batchDepth = 0;

export function beginToughnessHpBatch() {
  batchDepth += 1;
}

export function endToughnessHpBatch() {
  batchDepth = Math.max(0, batchDepth - 1);
}

export function toughnessHpBatchActive() {
  return batchDepth > 0;
}

function appliedToughnessHp(actor) {
  const raw = actor?.getFlag?.("cts-dnd-35", TOUGHNESS_HP_FLAG);
  if (raw === undefined || raw === null || raw === "") return null;
  const value = Math.floor(Number(raw));
  return Number.isFinite(value) ? value : 0;
}

/**
 * @param {Actor} actor
 * @param {{ migrate?: boolean, appliedOverride?: number|null }} [options]
 */
export async function syncToughnessHp(actor, { migrate = false, appliedOverride = null } = {}) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return false;
  if (toughnessHpBatchActive() && appliedOverride === null && !migrate) return false;

  const parts = toughnessHpFromItems(actor.items, actorHitDice(actor));
  const flagged = appliedToughnessHp(actor);
  let applied;
  if (appliedOverride !== null && appliedOverride !== undefined) {
    applied = Math.floor(Number(appliedOverride) || 0);
  } else if (flagged === null) {
    // Existing sheets treated basic Toughness as a manual "add once" reminder.
    applied = migrate ? parts.classic : 0;
  } else {
    applied = flagged;
  }

  const desired = parts.total;
  const delta = desired - applied;
  const hp = actor.system?.attributes?.hp ?? {};
  const patch = {};

  if (delta) {
    const max = Math.max(0, Math.floor(Number(hp.max) || 0) + delta);
    let value = Math.floor(Number(hp.value) || 0) + delta;
    if (value > max) value = max;
    patch["system.attributes.hp.max"] = max;
    patch["system.attributes.hp.value"] = value;
  }
  if (flagged !== desired) {
    patch[`flags.cts-dnd-35.${TOUGHNESS_HP_FLAG}`] = desired;
  }
  if (!Object.keys(patch).length) return false;

  await actor.update(patch);
  return delta !== 0;
}

/**
 * Character Wizard rewrites HP from class Hit Dice, which does not include Toughness.
 * Call after that rewrite, once the finished feat list is on the actor.
 * @param {Actor} actor
 */
export async function rebaseToughnessHp(actor) {
  if (actor?.getFlag?.("cts-dnd-35", "hpAdjustApplied")) await actor.update({ "flags.cts-dnd-35.hpAdjustApplied": 0 });
  return syncToughnessHp(actor, { appliedOverride: 0 });
}

export async function migrateAllToughnessHp() {
  const actors = globalThis.game?.actors;
  if (!actors) return;
  for (const actor of actors) {
    try {
      await syncToughnessHp(actor, { migrate: true });
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not apply Toughness hit points:", actor?.name, err);
    }
  }
}
