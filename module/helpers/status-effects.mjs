/**
 * Pure D&D 3.5 status effect & HP/nonlethal vitality rules.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

import { xpToReachNextLevel } from "./open-rules.mjs";

export const LEVEL_UP_STATUS_KEY = "levelup";

export const AUTO_VITALITY_KEYS = Object.freeze([
  "dead",
  "dying",
  "unconscious",
  "disabled",
  "staggered",
]);

export const OVERLAY_STATUS_KEYS = new Set(["dead", "unconscious"]);

const VITALITY_LABELS = Object.freeze({
  dead: "Dead",
  dying: "Dying",
  unconscious: "Unconscious",
  disabled: "Disabled",
  staggered: "Staggered",
});

/**
 * Check whether a creature type is immune to nonlethal damage and destroyed at 0 HP
 * (D&D 3.5 undead and construct traits).
 * @param {string} creatureType
 * @returns {boolean}
 */
export function isImmuneToNonlethal(creatureType = "") {
  const normalized = String(creatureType || "").toLowerCase();
  if (!normalized) return false;
  return normalized.includes("undead") || normalized.includes("construct");
}

/**
 * Compute D&D 3.5 vitality state and auto-managed HP/nonlethal conditions.
 *
 * Rules (PHB pp. 145–146):
 * - Fresh 0/0 actors with 0 nonlethal are left normal so new characters aren't flagged.
 * - Undead & constructs ignore nonlethal damage and are destroyed (dead) at 0 HP or below.
 * - Living creatures:
 *   - hp <= -10: dead
 *   - -9 <= hp <= -1: dying + unconscious (or stable + unconscious if already stable and HP did not drop)
 *   - hp === 0:
 *     - nonlethal > 0: unconscious (nonlethal exceeds current HP)
 *     - nonlethal === 0: disabled
 *   - hp > 0:
 *     - nonlethal > hp: unconscious
 *     - nonlethal === hp: staggered
 *     - nonlethal < hp: normal
 *
 * @param {object} params
 * @param {number} params.hpValue
 * @param {number} [params.hpMax]
 * @param {number} [params.nonlethal]
 * @param {string} [params.creatureType]
 * @param {string} [params.currentVitality]
 * @param {boolean} [params.hpDecreased]
 * @returns {{ vitality: string, conditions: string[], immuneToNonlethal: boolean }}
 */
export function computeVitalityFromHp({
  hpValue = 0,
  hpMax = 0,
  nonlethal = 0,
  creatureType = "",
  currentVitality = "normal",
  hpDecreased = false,
  deathThreshold = -10,
} = {}) {
  const hp = Math.floor(Number(hpValue) || 0);
  const max = Math.max(0, Math.floor(Number(hpMax) || 0));
  const nl = Math.max(0, Math.floor(Number(nonlethal) || 0));
  const deadAt = Number.isFinite(Number(deathThreshold)) ? Math.floor(Number(deathThreshold)) : -10;
  const immune = isImmuneToNonlethal(creatureType);

  // Guard against newly created actors with uninitialized 0/0 HP.
  if (max === 0 && hp === 0 && nl === 0) {
    return { vitality: "normal", conditions: [], immuneToNonlethal: immune };
  }

  if (immune) {
    if (hp <= 0) {
      return { vitality: "dead", conditions: ["dead"], immuneToNonlethal: true };
    }
    return { vitality: "normal", conditions: [], immuneToNonlethal: true };
  }

  if (hp <= deadAt) {
    return { vitality: "dead", conditions: ["dead"], immuneToNonlethal: false };
  }

  if (hp < 0) {
    const stayStable = currentVitality === "stable" && !hpDecreased;
    if (stayStable) {
      return { vitality: "stable", conditions: ["unconscious"], immuneToNonlethal: false };
    }
    return { vitality: "dying", conditions: ["dying", "unconscious"], immuneToNonlethal: false };
  }

  if (hp === 0) {
    if (nl > 0) {
      return { vitality: "unconscious", conditions: ["unconscious"], immuneToNonlethal: false };
    }
    return { vitality: "disabled", conditions: ["disabled"], immuneToNonlethal: false };
  }

  // hp > 0
  if (nl > hp) {
    return { vitality: "unconscious", conditions: ["unconscious"], immuneToNonlethal: false };
  }
  if (nl === hp && nl > 0) {
    return { vitality: "normal", conditions: ["staggered"], immuneToNonlethal: false };
  }

  return { vitality: "normal", conditions: [], immuneToNonlethal: false };
}

/**
 * Diff previously auto-applied vitality conditions against newly computed ones.
 * Only clears a condition if it was previously auto-applied, so manually toggled
 * conditions (e.g. unconscious from a Sleep spell) are never wiped by HP updates.
 *
 * @param {object} params
 * @param {string[]} [params.prevAuto]
 * @param {string[]} [params.nextAuto]
 * @param {Record<string, boolean>} [params.currentConditions]
 * @returns {{ changes: Record<string, boolean>, added: string[], removed: string[] }}
 */
export function diffAutoConditions({
  prevAuto = [],
  nextAuto = [],
  currentConditions = {},
} = {}) {
  const prevSet = new Set(Array.isArray(prevAuto) ? prevAuto : []);
  const nextSet = new Set(Array.isArray(nextAuto) ? nextAuto : []);
  const changes = {};
  const added = [];
  const removed = [];

  for (const key of AUTO_VITALITY_KEYS) {
    const want = nextSet.has(key);
    const wasAuto = prevSet.has(key);
    const cur = Boolean(currentConditions?.[key]);

    if (want) {
      if (!cur) {
        changes[key] = true;
        added.push(key);
      }
    } else if (wasAuto && cur) {
      changes[key] = false;
      removed.push(key);
    }
  }

  return { changes, added, removed };
}

/**
 * Check whether a character has enough XP to advance to the next level.
 * Returns false for unfinished level-0 characters (no class levels yet).
 *
 * @param {object} params
 * @param {number} [params.xp]
 * @param {number} [params.level]
 * @param {number} [params.xpNext]
 * @returns {boolean}
 */
export function isReadyToLevelUp({ xp = 0, level = 0, xpNext = 0 } = {}) {
  const lvl = Math.max(0, Math.floor(Number(level) || 0));
  if (lvl < 1) return false;
  const curXp = Math.max(0, Math.floor(Number(xp) || 0));
  const threshold = Math.max(0, Math.floor(Number(xpNext) || 0)) || xpToReachNextLevel(lvl);
  return threshold > 0 && curXp >= threshold;
}

/**
 * Convert CTSDND35.statusConditions into Foundry v14 CONFIG.statusEffects entries.
 * Uses `{ id, name, img }` (Foundry v12+ / v14 schema).
 *
 * @param {Array<{ key: string, label: string, img?: string }>} statusConditions
 * @returns {Array<{ id: string, name: string, img: string }>}
 */
export function buildStatusEffectsConfig(statusConditions = []) {
  return statusConditions
    .filter((entry) => entry && typeof entry.key === "string" && entry.key.trim())
    .map((entry) => ({
      id: entry.key,
      name: entry.label || entry.key,
      img: entry.img || "icons/svg/aura.svg",
    }));
}

/**
 * Format a human-readable label for a vitality condition key.
 * @param {string} key
 * @returns {string}
 */
export function vitalityLabel(key) {
  return VITALITY_LABELS[key] || key;
}

/**
 * Build a concise chat-friendly summary when auto-applied vitality conditions change.
 * Returns an empty string if there are no transitions.
 *
 * @param {object} params
 * @param {string} params.actorName
 * @param {string[]} [params.added]
 * @param {string[]} [params.removed]
 * @param {number} [params.hpValue]
 * @param {number} [params.nonlethal]
 * @param {boolean} [params.immuneToNonlethal]
 * @returns {string}
 */
export function formatVitalityTransition({
  actorName = "Creature",
  added = [],
  removed = [],
  hpValue = 0,
  nonlethal = 0,
  immuneToNonlethal: immune = false,
} = {}) {
  const hp = Math.floor(Number(hpValue) || 0);
  const nl = Math.max(0, Math.floor(Number(nonlethal) || 0));

  if (added.includes("dead")) {
    const why = immune ? "0 HP or lower — destroyed" : `${hp} HP`;
    return `${actorName} is now Dead (${why}).`;
  }
  if (added.includes("dying")) {
    return `${actorName} is Dying and Unconscious (${hp} HP).`;
  }
  if (added.includes("unconscious")) {
    if (hp >= 0 && nl > hp) {
      return `${actorName} falls Unconscious (${nl} nonlethal damage exceeds ${hp} HP).`;
    }
    return `${actorName} falls Unconscious (${hp} HP).`;
  }
  if (added.includes("disabled")) {
    return `${actorName} is Disabled (0 HP).`;
  }
  if (added.includes("staggered")) {
    return `${actorName} is Staggered (${nl} nonlethal damage equals ${hp} HP).`;
  }

  if (removed.length > 0 && added.length === 0) {
    const labels = removed.map(vitalityLabel).join(", ");
    return `${actorName} is no longer ${labels}.`;
  }

  return "";
}
