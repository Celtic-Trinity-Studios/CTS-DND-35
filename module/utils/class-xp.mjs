/**
 * Foundry runtime helpers for always-on XP splitting (class shares, LA buyoff,
 * and the Spell & Crafting Pool) plus the optional `classLevelXp` house rule.
 */

import {
  XP_CURVE_LABELS,
  computeClassUnlockCost,
  effectiveCharacterLevel,
  equalPercentages,
  normalizeClassXpSplits,
  splitXpByClassPercentage,
  xpLevelFromEcl,
  xpRequiredForCurve,
  xpToReachNextLevelForCurve,
} from "../helpers/house-rules.mjs";
import { getHouseRules } from "./house-rules.mjs";

export const CHARACTER_XP_SPLIT_ID = "__character__";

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

function clampPercent(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function clampXp(value) {
  return Math.max(0, Math.floor(Number(value) || 0));
}

export function getActorLaBuyoffXp(actor) {
  return clampXp(actor?.system?.details?.laBuyoffXp);
}

export function getActorLaBuyoffPercent(actor) {
  return clampPercent(actor?.system?.details?.laBuyoffPercent, 0);
}

export function getActorLevelXpPercent(actor) {
  const raw = actor?.system?.details?.levelXpPercent;
  if (raw === undefined || raw === null || raw === "") return null;
  return clampPercent(raw, 100);
}

function templateSnapshotRecordedLevelAdjustment(item) {
  const snap = item?.system?.snapshot;
  return Boolean(snap && typeof snap === "object" && Object.prototype.hasOwnProperty.call(snap, "system.details.levelAdjustment"));
}

export function templateLevelAdjustmentDelta(item) {
  const delta = Math.max(0, Math.floor(Number(item?.system?.levelAdjustmentDelta) || 0));
  if (delta) return delta;
  const match = String(item?.system?.levelAdjustment || "").match(/\+(\d+)/);
  return match ? Math.max(0, Math.floor(Number(match[1]) || 0)) : 0;
}

/**
 * LA from applied templates that were applied before template LA was written
 * onto the actor. After a repair, those snapshots include `system.details.levelAdjustment`.
 * @param {Actor|object} actor
 * @returns {number}
 */
export function getUnrecordedAppliedTemplateLevelAdjustment(actor) {
  let sum = 0;
  for (const item of actor?.items ?? []) {
    if (item?.type !== "template") continue;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    if (!applied) continue;
    if (templateSnapshotRecordedLevelAdjustment(item)) continue;
    sum += templateLevelAdjustmentDelta(item);
  }
  return sum;
}

export function getActorRacialHd(actor) {
  return clampXp(actor?.system?.details?.racialHd);
}

export function getActorLevelAdjustment(actor) {
  const stored = clampXp(actor?.system?.details?.levelAdjustment);
  if (stored > 0) return stored;
  return getUnrecordedAppliedTemplateLevelAdjustment(actor);
}

export function getActorEffectiveCharacterLevel(actor) {
  const classLevel = Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
  return effectiveCharacterLevel({
    classLevel,
    racialHd: getActorRacialHd(actor),
    levelAdjustment: getActorLevelAdjustment(actor),
  });
}

export function laBuyoffStepCost(level, la, racialHd = 0) {
  const ecl = effectiveCharacterLevel({ classLevel: level, racialHd, levelAdjustment: la });
  return Math.max(0, ecl - 1) * 1000;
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

export function getActorCharacterXpInput(actor) {
  const hr = getHouseRules();
  const level = Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
  const ecl = xpLevelFromEcl(getActorEffectiveCharacterLevel(actor) || level);
  const xp = clampXp(actor?.system?.details?.level?.xp);
  const storedPercent = getActorLevelXpPercent(actor);
  return {
    id: CHARACTER_XP_SPLIT_ID,
    name: "Character XP",
    img: "",
    hitDie: "",
    level,
    ecl,
    xp,
    xpPercent: storedPercent,
    xpNext: xpToReachNextLevelForCurve(ecl, hr.xpCurve, 1),
    isCharacter: true,
  };
}

export function getActorXpSplitInputs(actor, hr = getHouseRules()) {
  if (hr?.classLevelXp) return getActorClassXpInputs(actor);
  return [getActorCharacterXpInput(actor)];
}

export function getActorSpellCraftingPool(actor) {
  return Math.max(0, Math.floor(Number(actor?.system?.details?.spellCraftingXpPool) || 0));
}

function getSplitOpts(actor, hr = getHouseRules()) {
  return {
    ...getClassXpOptions(hr),
    laPercent: getActorLaBuyoffPercent(actor),
    laXp: getActorLaBuyoffXp(actor),
  };
}

export function getActorClassXpSummary(actor) {
  const hr = getHouseRules();
  const classLevelXp = Boolean(hr.classLevelXp);
  const opts = getSplitOpts(actor, hr);
  const inputs = classLevelXp ? getActorClassXpInputs(actor) : [getActorCharacterXpInput(actor)];
  const metaById = new Map(inputs.map((c) => [c.id, c]));
  const { rows, totalPercent, laPercent, allocatedPercent, poolPercent, isBalanced, isOverAllocated, xpCurve, multiplier, activeClassCount } = normalizeClassXpSplits(inputs, opts);
  const enriched = rows.map((r) => {
    const meta = metaById.get(r.id);
    const isCharacter = r.id === CHARACTER_XP_SPLIT_ID;
    const isApprentice = Boolean(r.isApprentice) && !isCharacter;
    const xpCurrent = isCharacter
      ? xpRequiredForCurve(Math.max(1, r.ecl || r.level), xpCurve, 1)
      : (isApprentice ? 0 : xpRequiredForCurve(Math.max(1, r.level), xpCurve, multiplier));
    const nextLevel = isApprentice ? 1 : Math.max(1, r.level) + 1;
    const span = Math.max(1, r.xpNext - xpCurrent);
    const progressPct = isApprentice
      ? (r.xpNext > 0 ? Math.max(0, Math.min(100, Math.round((r.xp / r.xpNext) * 100))) : (r.ready ? 100 : 0))
      : Math.max(0, Math.min(100, Math.round(((r.xp - xpCurrent) / span) * 100)));
    const xpRemaining = Math.max(0, r.xpNext - r.xp);
    return {
      ...r,
      img: meta?.img || "",
      hitDie: meta?.hitDie || (isCharacter ? "" : "d8"),
      tabId: isCharacter ? "features" : `class-${r.id}`,
      nextLevel,
      xpCurrent,
      xpRemaining,
      xpFormatted: r.xp.toLocaleString("en-US"),
      xpNextFormatted: r.xpNext.toLocaleString("en-US"),
      xpRemainingFormatted: xpRemaining.toLocaleString("en-US"),
      progressPct,
      isCharacter,
    };
  });
  const classTotalXp = classLevelXp
    ? enriched.reduce((sum, r) => sum + r.xp, 0)
    : clampXp(actor?.system?.details?.level?.xp);
  const poolXp = getActorSpellCraftingPool(actor);
  const laXp = getActorLaBuyoffXp(actor);
  const la = getActorLevelAdjustment(actor);
  const level = Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
  const racialHd = getActorRacialHd(actor);
  const ecl = effectiveCharacterLevel({ classLevel: level, racialHd, levelAdjustment: la });
  const nextBuyoffCost = la > 0 ? laBuyoffStepCost(level, la, racialHd) : 0;
  const totalXp = classTotalXp + poolXp + laXp;
  const readyClasses = classLevelXp ? enriched.filter((r) => r.ready) : [];
  const multiplierLabel = Number.isInteger(multiplier) ? `${multiplier}×` : `${multiplier}×`;
  const characterRow = classLevelXp ? null : (enriched[0] || null);
  return {
    classLevelXp,
    rows: classLevelXp ? enriched : [],
    characterRow,
    classTotalXp,
    classTotalXpFormatted: classTotalXp.toLocaleString("en-US"),
    poolXp,
    poolXpFormatted: poolXp.toLocaleString("en-US"),
    laXp,
    laXpFormatted: laXp.toLocaleString("en-US"),
    laPercent,
    allocatedPercent,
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
    nextUnlockCost: classLevelXp ? getNextClassUnlockCost(actor) : 0,
    requireTrainerForNewClass: classLevelXp && opts.requireTrainerForNewClass,
    classUnlockXpBase: opts.classUnlockXpBase,
    levelAdjustment: la,
    racialHd,
    ecl,
    nextBuyoffCost,
    nextBuyoffCostFormatted: nextBuyoffCost.toLocaleString("en-US"),
    buyoffReady: nextBuyoffCost > 0 && laXp >= nextBuyoffCost,
  };
}

async function applySplitResult(actor, result, { classLevelXp }) {
  const prevPool = getActorSpellCraftingPool(actor);
  const poolGained = result.poolGained || 0;
  const newPool = prevPool + poolGained;
  const prevLa = getActorLaBuyoffXp(actor);
  const laGained = result.laGained || 0;
  const newLa = prevLa + laGained;

  const actorPatch = {};
  if (poolGained > 0) actorPatch["system.details.spellCraftingXpPool"] = newPool;
  if (laGained > 0) actorPatch["system.details.laBuyoffXp"] = newLa;
  if (Object.keys(actorPatch).length) {
    await actor.update(actorPatch, { ctsClassXpHandled: true });
  }

  if (classLevelXp) {
    const updates = result.allocations
      .filter((a) => a.gained > 0)
      .map((a) => ({ _id: a.id, "system.xp": a.newXp }));
    if (updates.length) {
      await actor.updateEmbeddedDocuments("Item", updates);
    }
    if (result.allocations.length) {
      const classTotalXp = result.allocations.reduce((sum, a) => sum + a.newXp, 0);
      await actor.update(
        { "system.details.level.xp": classTotalXp + newPool },
        { ctsClassXpHandled: true }
      );
      return { ...result, prevPool, newPool, prevLa, newLa, totalXp: classTotalXp + newPool + newLa };
    }
    return { ...result, prevPool, newPool, prevLa, newLa, totalXp: clampXp(actor.system?.details?.level?.xp) + newLa };
  }

  const characterAlloc = result.allocations.find((a) => a.id === CHARACTER_XP_SPLIT_ID) || result.allocations[0];
  const nextLevelXp = characterAlloc ? characterAlloc.newXp : clampXp(actor.system?.details?.level?.xp);
  await actor.update(
    { "system.details.level.xp": nextLevelXp },
    { ctsClassXpHandled: true }
  );
  return {
    ...result,
    prevPool,
    newPool,
    prevLa,
    newLa,
    totalXp: nextLevelXp + newPool + newLa,
    characterGained: characterAlloc?.gained || 0,
    characterPercent: characterAlloc?.percent || 0,
    leveledUp: Boolean(characterAlloc?.leveledUp),
  };
}

/**
 * Distribute an XP gain across leveling destinations, LA buyoff, and the
 * Spell & Crafting Pool, then keep sheet XP fields in sync.
 *
 * @param {Actor} actor
 * @param {number} amount
 */
export async function applyActorXpGain(actor, amount) {
  const gain = Math.max(0, Math.floor(Number(amount) || 0));
  const hr = getHouseRules();
  const classLevelXp = Boolean(hr.classLevelXp);
  const inputs = getActorXpSplitInputs(actor, hr);
  const result = splitXpByClassPercentage(gain, inputs, getSplitOpts(actor, hr));
  if (!actor || gain <= 0 || result.totalAllocated <= 0) {
    return result;
  }
  return applySplitResult(actor, result, { classLevelXp });
}

/**
 * Back-compat alias used by class-level XP call sites.
 * @param {Actor} actor
 * @param {number} amount
 */
export async function applyClassXpGain(actor, amount) {
  return applyActorXpGain(actor, amount);
}

async function lockUnsetSplitPercents(actor, { itemId = "", nextPercent = null, laPercent = null, characterPercent = null } = {}) {
  const hr = getHouseRules();
  const classLevelXp = Boolean(hr.classLevelXp);
  const inputs = getActorXpSplitInputs(actor, hr);
  const currentLa = getActorLaBuyoffPercent(actor);
  const { rows } = normalizeClassXpSplits(inputs, getSplitOpts(actor, hr));
  const updates = [];
  for (const row of rows) {
    if (classLevelXp) {
      if (row.id === itemId && nextPercent != null) {
        updates.push({ _id: row.id, "system.xpPercent": clampPercent(nextPercent, 0) });
      } else if (!row.isExplicit) {
        updates.push({ _id: row.id, "system.xpPercent": row.percent });
      }
    }
  }
  if (updates.length) {
    await actor.updateEmbeddedDocuments("Item", updates);
  }

  const actorPatch = {};
  if (laPercent != null) actorPatch["system.details.laBuyoffPercent"] = clampPercent(laPercent, 0);
  else if (actor?.system?.details?.laBuyoffPercent == null) actorPatch["system.details.laBuyoffPercent"] = currentLa;

  if (!classLevelXp) {
    const characterRow = rows[0];
    if (characterPercent != null) {
      actorPatch["system.details.levelXpPercent"] = clampPercent(characterPercent, 0);
    } else if (characterRow && getActorLevelXpPercent(actor) == null) {
      actorPatch["system.details.levelXpPercent"] = characterRow.percent;
    }
  }

  if (Object.keys(actorPatch).length) {
    await actor.update(actorPatch);
  }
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
  await lockUnsetSplitPercents(actor, { itemId, nextPercent });
}

export async function setCharacterXpPercent(actor, nextPercent) {
  if (!actor) return;
  await lockUnsetSplitPercents(actor, { characterPercent: nextPercent });
}

export async function setLaBuyoffPercent(actor, nextPercent) {
  if (!actor) return;
  const laPercent = clampPercent(nextPercent, 0);
  await lockUnsetSplitPercents(actor, { laPercent });
  const hr = getHouseRules();
  if (!hr.classLevelXp) {
    const current = getActorLevelXpPercent(actor);
    const displayed = current == null ? Math.max(0, 100 - laPercent) : current;
    if (displayed + laPercent > 100) {
      await actor.update({ "system.details.levelXpPercent": Math.max(0, 100 - laPercent) });
    }
    return;
  }

  const classItems = getActorClassItems(actor);
  const explicit = classItems.map((item) => ({
    id: item.id,
    percent: clampPercent(item.system?.xpPercent, 0),
  }));
  const classTotal = explicit.reduce((sum, row) => sum + row.percent, 0);
  if (classTotal + laPercent <= 100 || classTotal <= 0) return;
  const budget = Math.max(0, 100 - laPercent);
  const raw = explicit.map((row) => (row.percent * budget) / classTotal);
  const floored = raw.map((value) => Math.floor(value));
  let remainder = budget - floored.reduce((sum, value) => sum + value, 0);
  const order = raw
    .map((value, index) => ({ index, frac: value - floored[index], percent: explicit[index].percent }))
    .sort((a, b) => (b.frac - a.frac) || (b.percent - a.percent) || (a.index - b.index));
  for (let i = 0; i < remainder && i < order.length; i++) floored[order[i].index] += 1;
  await actor.updateEmbeddedDocuments(
    "Item",
    explicit.map((row, index) => ({ _id: row.id, "system.xpPercent": floored[index] }))
  );
}

/**
 * Set the actor's Spell & Crafting XP pool directly and keep `system.details.level.xp`
 * mirrored to the combined total of class XP and pool XP when class-level XP is on.
 *
 * @param {Actor} actor
 * @param {number} nextPoolXp
 */
export async function setActorSpellCraftingPool(actor, nextPoolXp) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  const poolXp = clampXp(nextPoolXp);
  const hr = getHouseRules();
  if (hr.classLevelXp) {
    const classItems = getActorClassItems(actor);
    const classTotalXp = classItems.reduce((sum, item) => sum + clampXp(item.system?.xp), 0);
    await actor.update(
      {
        "system.details.spellCraftingXpPool": poolXp,
        "system.details.level.xp": classTotalXp + poolXp,
      },
      { ctsClassXpHandled: true }
    );
    return;
  }
  await actor.update(
    { "system.details.spellCraftingXpPool": poolXp },
    { ctsClassXpHandled: true }
  );
}

export async function setActorLaBuyoffXp(actor, nextLaXp) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  await actor.update(
    { "system.details.laBuyoffXp": clampXp(nextLaXp) },
    { ctsClassXpHandled: true }
  );
}

export async function setActorCharacterXp(actor, nextXp) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  await actor.update(
    { "system.details.level.xp": clampXp(nextXp) },
    { ctsClassXpHandled: true }
  );
}

/**
 * Set every class item's `system.xpPercent` evenly summing to 100%.
 * @param {Actor} actor
 */
export async function distributeEqualClassXpSplits(actor) {
  if (!actor) return;
  const hr = getHouseRules();
  if (!hr.classLevelXp) {
    await actor.update({
      "system.details.levelXpPercent": 100,
      "system.details.laBuyoffPercent": 0,
    });
    return;
  }
  const classItems = getActorClassItems(actor);
  if (!classItems.length) {
    await actor.update({ "system.details.laBuyoffPercent": 0 });
    return;
  }
  const pcts = equalPercentages(classItems.length);
  const updates = classItems.map((item, idx) => ({
    _id: item.id,
    "system.xpPercent": pcts[idx],
  }));
  await actor.updateEmbeddedDocuments("Item", updates);
  await actor.update({ "system.details.laBuyoffPercent": 0 });
}

/**
 * Mirror the sum of class item XP plus the Spell & Crafting Pool back to `system.details.level.xp`.
 * @param {Actor} actor
 */
export async function syncActorTotalXpFromClasses(actor) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  if (!getHouseRules().classLevelXp) return;
  const classItems = getActorClassItems(actor);
  const classTotalXp = classItems.reduce((sum, item) => sum + clampXp(item.system?.xp), 0);
  const totalXp = classTotalXp + getActorSpellCraftingPool(actor);
  const current = clampXp(actor.system?.details?.level?.xp);
  if (totalXp !== current) {
    await actor.update(
      { "system.details.level.xp": totalXp },
      { ctsClassXpHandled: true }
    );
  }
}
