/**
 * Foundry runtime helpers for the `classLevelXp` house rule (per-class XP tracking
 * and percentage-based XP routing).
 */

import {
  equalPercentages,
  normalizeClassXpSplits,
  splitXpByClassPercentage,
} from "../helpers/house-rules.mjs";
import { xpRequiredForLevel } from "../helpers/open-rules.mjs";

export function getActorClassItems(actor) {
  return Array.from(actor?.items ?? []).filter((item) => item.type === "class");
}

export function getActorClassXpInputs(actor) {
  return getActorClassItems(actor).map((item) => ({
    id: item.id,
    name: item.name,
    img: item.img,
    hitDie: String(item.system?.hitDie || "d8"),
    level: Math.max(0, Math.floor(Number(item.system?.level) || 0)),
    xp: Math.max(0, Math.floor(Number(item.system?.xp) || 0)),
    xpPercent: item.system?.xpPercent,
  }));
}

export function getActorClassXpSummary(actor) {
  const inputs = getActorClassXpInputs(actor);
  const metaById = new Map(inputs.map((c) => [c.id, c]));
  const { rows, totalPercent, isBalanced } = normalizeClassXpSplits(inputs);
  const enriched = rows.map((r) => {
    const meta = metaById.get(r.id);
    const baseLevel = Math.max(1, r.level);
    const xpCurrent = xpRequiredForLevel(baseLevel);
    const nextLevel = baseLevel + 1;
    const span = Math.max(1, r.xpNext - xpCurrent);
    const progressPct = r.level >= 1
      ? Math.max(0, Math.min(100, Math.round(((r.xp - xpCurrent) / span) * 100)))
      : 0;
    const xpRemaining = Math.max(0, r.xpNext - r.xp);
    return {
      ...r,
      img: meta?.img || "",
      hitDie: meta?.hitDie || "d8",
      tabId: `class-${r.id}`,
      nextLevel,
      xpCurrent,
      xpRemaining,
      xpFormatted: r.xp.toLocaleString("en-US"),
      xpNextFormatted: r.xpNext.toLocaleString("en-US"),
      xpRemainingFormatted: xpRemaining.toLocaleString("en-US"),
      progressPct,
    };
  });
  const totalXp = enriched.reduce((sum, r) => sum + r.xp, 0);
  const readyClasses = enriched.filter((r) => r.ready);
  return {
    rows: enriched,
    totalXp,
    totalXpFormatted: totalXp.toLocaleString("en-US"),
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
