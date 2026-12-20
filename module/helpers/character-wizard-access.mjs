/**
 * Character Wizard access: players may reopen creation until the character
 * gains a level past the level they finished the wizard at.
 */

export const CHARACTER_WIZARD_FLAG = "characterWizard";

export function actorCharacterLevel(actor) {
  return Math.max(0, Math.floor(Number(actor?.system?.details?.level?.value) || 0));
}

export function getCharacterWizardFlag(actor) {
  const raw = actor?.getFlag?.("cts-dnd-35", CHARACTER_WIZARD_FLAG);
  return raw && typeof raw === "object" ? raw : null;
}

export function actorLooksCreated(actor) {
  if (!actor) return false;
  if (getCharacterWizardFlag(actor)?.applied) return true;
  if (String(actor.system?.details?.race || "").trim()) return true;
  const items = actor.items;
  if (!items) return false;
  const list = typeof items.some === "function" ? items : Array.from(items);
  return Array.from(list).some((item) => item?.type === "class");
}

/**
 * @param {Actor|object} actor
 * @returns {boolean}
 */
export function canOpenCharacterWizard(actor) {
  if (!actor) return false;
  const flag = getCharacterWizardFlag(actor);
  if (flag?.locked === true) return false;
  const level = actorCharacterLevel(actor);
  if (level <= 0) return true;
  if (flag && flag.locked === false) {
    const starting = Number(flag.startingLevel);
    if (Number.isFinite(starting) && starting >= 0) return level <= starting;
    return true;
  }
  // Characters created before this flag existed can still tweak at 1st level.
  return level <= 1;
}

export function characterWizardStartingLevelAfterApply(actor, { isLevel0 = false, startingLevel } = {}) {
  if (isLevel0) return 0;
  const explicit = Number(startingLevel);
  if (Number.isFinite(explicit) && explicit > 0) return Math.floor(explicit);
  return Math.max(1, actorCharacterLevel(actor) || 1);
}

export function nextCharacterWizardFlagAfterApply(actor, snapshot = {}, options = {}) {
  return {
    ...snapshot,
    applied: true,
    locked: false,
    startingLevel: characterWizardStartingLevelAfterApply(actor, options),
  };
}

export function nextCharacterWizardFlagAfterLevelUp(actor, { isFreeLevel1 = false } = {}) {
  const prev = getCharacterWizardFlag(actor) || {};
  if (isFreeLevel1) {
    return {
      ...prev,
      applied: prev.applied === true || actorLooksCreated(actor),
      locked: false,
      startingLevel: 1,
    };
  }
  return {
    ...prev,
    applied: prev.applied === true || actorLooksCreated(actor),
    locked: true,
    startingLevel: Number.isFinite(Number(prev.startingLevel))
      ? Number(prev.startingLevel)
      : Math.max(1, actorCharacterLevel(actor)),
  };
}

export function preservedHitPoints(actor, nextMax) {
  const max = Math.max(0, Math.floor(Number(nextMax) || 0));
  const oldMax = Math.max(0, Math.floor(Number(actor?.system?.attributes?.hp?.max) || 0));
  const oldVal = Math.floor(Number(actor?.system?.attributes?.hp?.value) || 0);
  if (oldMax <= 0) return { max, value: max };
  const missing = Math.max(0, oldMax - oldVal);
  return { max, value: Math.max(0, max - missing) };
}
