/**
 * Pure 3.5e SRD status effect & HP/nonlethal vitality rules.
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

/**
 * High-contrast tint colors for Foundry's white SVG condition icons so they
 * remain immediately readable on tokens over both light and dark art.
 */
export const DEFAULT_STATUS_TINT = "#fde68a";

export const STATUS_EFFECT_TINTS = Object.freeze({
  blinded: "#f59e0b",
  charmed: "#f472b6",
  confused: "#38bdf8",
  cowering: "#e879f9",
  dazed: "#67e8f9",
  dazzled: "#fde047",
  dead: "#ff4d4f",
  deafened: "#fbbf24",
  disabled: "#fb923c",
  dying: "#ff3b30",
  entangled: "#4ade80",
  exhausted: "#f97316",
  fascinated: "#c084fc",
  fatigued: "#fbbf24",
  frightened: "#e879f9",
  grappled: "#fb923c",
  helpless: "#f87171",
  incorporeal: "#5eead4",
  invisible: "#7dd3fc",
  levelup: "#ffd166",
  nauseated: "#84cc16",
  panicked: "#d946ef",
  paralyzed: "#f87171",
  petrified: "#cbd5e1",
  pinned: "#f97316",
  prone: "#fdba74",
  restrained: "#fb923c",
  shaken: "#c084fc",
  sickened: "#a3e635",
  slowed: "#38bdf8",
  staggered: "#fbbf24",
  stunned: "#facc15",
  turned: "#e879f9",
  unconscious: "#a78bfa",
});

const HEX_COLOR_RE = /^#([0-9a-f]{6})$/i;

/**
 * Convert a `#rrggbb` hex string (or numeric/Color value) to a 24-bit integer.
 * @param {string|number|object} value
 * @param {number|null} [fallback=null]
 * @returns {number|null}
 */
export function colorToHexNumber(value, fallback = null) {
  if (typeof value === "string") {
    const match = HEX_COLOR_RE.exec(value.trim());
    return match ? Number.parseInt(match[1], 16) : fallback;
  }
  if (typeof value === "number" || (value && typeof value.valueOf === "function")) {
    const num = Number(value);
    if (Number.isFinite(num) && num >= 0 && num <= 0xffffff) return Math.floor(num);
  }
  return fallback;
}

/**
 * Resolve the hex tint string for a status condition key.
 * @param {string} key
 * @param {string} [explicitTint]
 * @returns {string}
 */
export function resolveStatusEffectTint(key, explicitTint) {
  if (typeof explicitTint === "string" && HEX_COLOR_RE.test(explicitTint.trim())) {
    const normalized = explicitTint.trim().toLowerCase();
    if (normalized !== "#ffffff") return normalized;
  }
  return STATUS_EFFECT_TINTS[key] || DEFAULT_STATUS_TINT;
}

/**
 * Resolve a high-contrast numeric tint for an existing token effect sprite.
 * Preserves any explicit non-white tint and leaves non-SVG/custom buff icons untouched.
 *
 * @param {{ statuses?: Iterable<string>, img?: string, tint?: unknown }|null} effect
 * @param {unknown} [currentSpriteTint]
 * @returns {number|null}
 */
export function resolveEffectSpriteTint(effect, currentSpriteTint) {
  const spriteNum = colorToHexNumber(currentSpriteTint, null);
  if (spriteNum !== null && spriteNum !== 0xffffff) return null;

  const effectNum = colorToHexNumber(effect?.tint, null);
  if (effectNum !== null && effectNum !== 0xffffff) return effectNum;

  const img = String(effect?.img || "").split("?")[0].trim().toLowerCase();
  if (!img.endsWith(".svg")) return null;

  const statuses = effect?.statuses ? Array.from(effect.statuses) : [];
  for (const statusId of statuses) {
    const tintHex = STATUS_EFFECT_TINTS[statusId];
    if (tintHex) return colorToHexNumber(tintHex, null);
  }
  return null;
}

/**
 * Compute dimensions and grid row count for token status-effect badges.
 * Uses 25px cells at uiScale 1 (4 rows per 100px square) with inner padding
 * so icons sit cleanly inside their high-contrast dark backing.
 *
 * @param {{ tokenHeight?: number, uiScale?: number }} [params]
 */
export function computeStatusBadgeLayout({ tokenHeight = 100, uiScale = 1 } = {}) {
  const scale = Math.max(0.5, Number(uiScale) || 1);
  const cellSize = 25 * scale;
  const inset = 1 * scale;
  const badgeSize = Math.max(4, cellSize - inset * 2);
  const padding = 2 * scale;
  const iconSize = Math.max(4, badgeSize - padding * 2);
  const radius = Math.max(2, 4.5 * scale);
  const height = Math.max(cellSize, Number(tokenHeight) || cellSize);
  const rows = Math.max(1, Math.floor((height / cellSize) + 1e-6));
  return { scale, cellSize, inset, badgeSize, padding, iconSize, radius, rows };
}

const VITALITY_LABELS = Object.freeze({
  dead: "Dead",
  dying: "Dying",
  unconscious: "Unconscious",
  disabled: "Disabled",
  staggered: "Staggered",
});

/**
 * Check whether a creature type is immune to nonlethal damage and destroyed at 0 HP
 * (3.5e SRD undead and construct traits).
 * @param {string} creatureType
 * @returns {boolean}
 */
export function isImmuneToNonlethal(creatureType = "") {
  const normalized = String(creatureType || "").toLowerCase();
  if (!normalized) return false;
  return normalized.includes("undead") || normalized.includes("construct");
}

/**
 * Compute 3.5e SRD vitality state and auto-managed HP/nonlethal conditions.
 *
 * Rules (3.5e SRD pp. 145–146):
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
 * Uses `{ id, name, img, tint }` (Foundry v12+ / v14 schema).
 *
 * @param {Array<{ key: string, label: string, img?: string, tint?: string }>} statusConditions
 * @returns {Array<{ id: string, name: string, img: string, tint: string }>}
 */
export function buildStatusEffectsConfig(statusConditions = []) {
  return statusConditions
    .filter((entry) => entry && typeof entry.key === "string" && entry.key.trim())
    .map((entry) => ({
      id: entry.key,
      name: entry.label || entry.key,
      img: entry.img || "icons/svg/aura.svg",
      tint: resolveStatusEffectTint(entry.key, entry.tint),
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
