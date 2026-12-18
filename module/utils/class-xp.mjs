/**
 * Foundry runtime helpers for the `classLevelXp` house rule (per-class XP tracking
 * and percentage-based XP routing).
 */

import {
  equalPercentages,
  normalizeClassXpSplits,
  splitXpByClassPercentage,
} from "../helpers/house-rules.mjs";

export function getActorClassItems(actor) {
  return Array.from(actor?.items ?? []).filter((item) => item.type === "class");
}

export function getActorClassXpInputs(actor) {
  return getActorClassItems(actor).map((item) => ({
    id: item.id,
    name: item.name,
    img: item.img,
    level: Math.max(0, Math.floor(Number(item.system?.level) || 0)),
    xp: Math.max(0, Math.floor(Number(item.system?.xp) || 0)),
    xpPercent: item.system?.xpPercent,
  }));
}

export function getActorClassXpSummary(actor) {
  const inputs = getActorClassXpInputs(actor);
  const imgById = new Map(inputs.map((c) => [c.id, c.img]));
  const { rows, totalPercent, isBalanced } = normalizeClassXpSplits(inputs);
  const enriched = rows.map((r) => ({
    ...r,
    img: imgById.get(r.id) || "",
    progressPct: r.xpNext > 0 ? Math.min(100, Math.round((r.xp / r.xpNext) * 100)) : 0,
  }));
  const totalXp = enriched.reduce((sum, r) => sum + r.xp, 0);
  const readyClasses = enriched.filter((r) => r.ready);
  return {
    rows: enriched,
    totalXp,
    totalPercent,
    isBalanced,
    readyClasses,
    anyReady: readyClasses.length > 0,
  };
}

/**
 * Distribute an XP gain across an actor's class items by their configured percentages,
 * then keep `system.details.level.xp` mirrored to the sum of class XP.
 *
 * @param {Actor} actor
 * @param {number} amount
 */
export async function applyClassXpGain(actor, amount) {
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const inputs = getActorClassXpInputs(actor);
  const result = splitXpByClassPercentage(gain, inputs);
  if (!actor || gain <= 0 || !inputs.length || result.totalAllocated <= 0) {
    return result;
  }

  const updates = result.allocations
    .filter((a) => a.gained > 0)
    .map((a) => ({ _id: a.id, "system.xp": a.newXp }));

  if (updates.length) {
    await actor.updateEmbeddedDocuments("Item", updates);
  }

  const totalXp = result.allocations.reduce((sum, a) => sum + a.newXp, 0);
  await actor.update(
    { "system.details.level.xp": totalXp },
    { ctsClassXpHandled: true }
  );

  return { ...result, totalXp };
}

/**
 * Set every class item's `system.xpPercent` evenly summing to 100%.
 * @param {Actor} actor
 */
export async function distributeEqualClassXpSplits(actor) {
  const classItems = getActorClassItems(actor);
  if (!classItems.length) return;
  const pcts = equalPercentages(classItems.length);
  const updates = classItems.map((item, idx) => ({
    _id: item.id,
    "system.xpPercent": pcts[idx],
  }));
  await actor.updateEmbeddedDocuments("Item", updates);
}

/**
 * Mirror the sum of class item XP back to `system.details.level.xp`.
 * @param {Actor} actor
 */
export async function syncActorTotalXpFromClasses(actor) {
  if (!actor || actor.type !== "character") return;
  const classItems = getActorClassItems(actor);
  const totalXp = classItems.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.system?.xp) || 0)), 0);
  const current = Math.max(0, Math.floor(Number(actor.system?.details?.level?.xp) || 0));
  if (totalXp !== current) {
    await actor.update(
      { "system.details.level.xp": totalXp },
      { ctsClassXpHandled: true }
    );
  }
}
