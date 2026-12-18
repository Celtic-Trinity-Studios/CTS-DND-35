/**
 * Foundry runtime helpers for the `classLevelXp` house rule (per-class XP tracking
 * and percentage-based XP routing).
 */

import {
  XP_CURVE_LABELS,
  computeClassUnlockCost,
  equalPercentages,
  normalizeClassXpSplits,
  splitXpByClassPercentage,
  xpRequiredForCurve,
} from "../helpers/house-rules.mjs";
import { getHouseRules } from "./house-rules.mjs";

export function getClassXpOptions(hr = getHouseRules()) {
  return {
    xpCurve: hr?.xpCurve || "d35",
    classXpCountMultiplier: Boolean(hr?.classXpCountMultiplier),
    classUnlockXpBase: Math.max(0, Math.floor(Number(hr?.classUnlockXpBase) || 0)),
    requireTrainerForNewClass: Boolean(hr?.requireTrainerForNewClass),
  };
}

export function getActorClassItems(actor) {
  return Array.from(actor?.items ?? []).filter((item) => item.type === "class");
}

/**
 * Count how many classes an actor already holds for determining the next additional
 * class unlock cost (ignores Commoner 0 during Zero-to-Hero pending free Level 1).
 */
export function countHeldClassesForUnlock(actor) {
  const isPendingFree = Boolean(actor?.getFlag?.("cts-dnd-35", "level0PendingFreeLevel1"));
  return getActorClassItems(actor).filter((item) => {
    const lvl = Math.max(0, Math.floor(Number(item.system?.level) || 0));
    if (isPendingFree && lvl === 0 && String(item.name || "").trim().toLowerCase() === "commoner") {
      return false;
    }
    return true;
  }).length;
}

export function getNextClassUnlockCost(actor, hr = getHouseRules()) {
  const held = countHeldClassesForUnlock(actor);
  return computeClassUnlockCost(held, hr?.classUnlockXpBase ?? 0);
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
    unlockXp: item.system?.unlockXp,
    trained: Boolean(item.system?.trained),
  }));
}

export function getActorSpellCraftingPool(actor) {
  return Math.max(0, Math.floor(Number(actor?.system?.details?.spellCraftingXpPool) || 0));
}

export function getActorClassXpSummary(actor) {
  const opts = getClassXpOptions();
  const inputs = getActorClassXpInputs(actor);
  const metaById = new Map(inputs.map((c) => [c.id, c]));
  const { rows, totalPercent, poolPercent, isBalanced, isOverAllocated, xpCurve, multiplier, activeClassCount } = normalizeClassXpSplits(inputs, opts);
  const enriched = rows.map((r) => {
    const meta = metaById.get(r.id);
    const isApprentice = Boolean(r.isApprentice);
    const xpCurrent = isApprentice ? 0 : xpRequiredForCurve(Math.max(1, r.level), xpCurve, multiplier);
    const nextLevel = isApprentice ? 1 : Math.max(1, r.level) + 1;
    const span = Math.max(1, r.xpNext - xpCurrent);
    const progressPct = isApprentice
      ? (r.xpNext > 0 ? Math.max(0, Math.min(100, Math.round((r.xp / r.xpNext) * 100))) : (r.ready ? 100 : 0))
      : Math.max(0, Math.min(100, Math.round(((r.xp - xpCurrent) / span) * 100)));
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
  const classTotalXp = enriched.reduce((sum, r) => sum + r.xp, 0);
  const poolXp = getActorSpellCraftingPool(actor);
  const totalXp = classTotalXp + poolXp;
  const readyClasses = enriched.filter((r) => r.ready);
  const multiplierLabel = Number.isInteger(multiplier) ? `${multiplier}×` : `${multiplier}×`;
  return {
    rows: enriched,
    classTotalXp,
    classTotalXpFormatted: classTotalXp.toLocaleString("en-US"),
    poolXp,
    poolXpFormatted: poolXp.toLocaleString("en-US"),
    totalXp,
    totalXpFormatted: totalXp.toLocaleString("en-US"),
    totalPercent,
    poolPercent,
    isBalanced,
    isOverAllocated,
    readyClasses,
    anyReady: readyClasses.length > 0,
    xpCurve,
    xpCurveLabel: XP_CURVE_LABELS[xpCurve] || XP_CURVE_LABELS.d35,
    multiplier,
    multiplierLabel,
    hasMultiplier: multiplier > 1,
    activeClassCount,
    nextUnlockCost: getNextClassUnlockCost(actor),
    requireTrainerForNewClass: opts.requireTrainerForNewClass,
    classUnlockXpBase: opts.classUnlockXpBase,
  };
}

/**
 * Distribute an XP gain across an actor's class items by their configured percentages,
 * route any unallocated percentage into `system.details.spellCraftingXpPool`,
 * and keep `system.details.level.xp` mirrored to the sum of class XP plus the pool.
 *
 * @param {Actor} actor
 * @param {number} amount
 */
export async function applyClassXpGain(actor, amount) {
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const inputs = getActorClassXpInputs(actor);
  const result = splitXpByClassPercentage(gain, inputs, getClassXpOptions());
  if (!actor || gain <= 0 || !inputs.length || result.totalAllocated <= 0) {
    return result;
  }

  const prevPool = getActorSpellCraftingPool(actor);
  const poolGained = result.poolGained || 0;
  const newPool = prevPool + poolGained;

  // Update the pool before embedded class items so any async updateItem total-XP sync sees newPool.
  if (poolGained > 0) {
    await actor.update(
      { "system.details.spellCraftingXpPool": newPool },
      { ctsClassXpHandled: true }
    );
  }

  const updates = result.allocations
    .filter((a) => a.gained > 0)
    .map((a) => ({ _id: a.id, "system.xp": a.newXp }));

  if (updates.length) {
    await actor.updateEmbeddedDocuments("Item", updates);
  }

  const classTotalXp = result.allocations.reduce((sum, a) => sum + a.newXp, 0);
  const totalXp = classTotalXp + newPool;
  await actor.update(
    { "system.details.level.xp": totalXp },
    { ctsClassXpHandled: true }
  );

  return { ...result, prevPool, newPool, totalXp };
}

/**
 * Update a single class item's `system.xpPercent` while locking in any previously
 * unset sibling classes at their currently displayed normalized percentages so
 * lowering one class sends the remainder into the Spell & Crafting Pool instead
 * of silently shifting it onto an unset sibling.
 *
 * @param {Actor} actor
 * @param {string} itemId
 * @param {number} nextPercent
 */
export async function setClassXpPercent(actor, itemId, nextPercent) {
  if (!actor || !itemId) return;
  const clamped = Math.max(0, Math.min(100, Math.round(Number(nextPercent) || 0)));
  const inputs = getActorClassXpInputs(actor);
  if (!inputs.some((c) => c.id === itemId)) return;
  const { rows } = normalizeClassXpSplits(inputs, getClassXpOptions());
  const updates = [];
  for (const row of rows) {
    if (row.id === itemId) {
      updates.push({ _id: row.id, "system.xpPercent": clamped });
    } else if (!row.isExplicit) {
      updates.push({ _id: row.id, "system.xpPercent": row.percent });
    }
  }
  if (updates.length) {
    await actor.updateEmbeddedDocuments("Item", updates);
  }
}

/**
 * Set the actor's Spell & Crafting XP pool directly and keep `system.details.level.xp`
 * mirrored to the combined total of class XP and pool XP.
 *
 * @param {Actor} actor
 * @param {number} nextPoolXp
 */
export async function setActorSpellCraftingPool(actor, nextPoolXp) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  const poolXp = Math.max(0, Math.floor(Number(nextPoolXp) || 0));
  const classItems = getActorClassItems(actor);
  const classTotalXp = classItems.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.system?.xp) || 0)), 0);
  await actor.update(
    {
      "system.details.spellCraftingXpPool": poolXp,
      "system.details.level.xp": classTotalXp + poolXp,
    },
    { ctsClassXpHandled: true }
  );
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
 * Mirror the sum of class item XP plus the Spell & Crafting Pool back to `system.details.level.xp`.
 * @param {Actor} actor
 */
export async function syncActorTotalXpFromClasses(actor) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  const classItems = getActorClassItems(actor);
  const classTotalXp = classItems.reduce((sum, item) => sum + Math.max(0, Math.floor(Number(item.system?.xp) || 0)), 0);
  const totalXp = classTotalXp + getActorSpellCraftingPool(actor);
  const current = Math.max(0, Math.floor(Number(actor.system?.details?.level?.xp) || 0));
  if (totalXp !== current) {
    await actor.update(
      { "system.details.level.xp": totalXp },
      { ctsClassXpHandled: true }
    );
  }
}
