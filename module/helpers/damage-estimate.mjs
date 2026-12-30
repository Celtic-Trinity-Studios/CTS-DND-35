/**
 * Qualitative damage/health estimate shared by token hover and the party window.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

import { describeHealthState } from "./combat-resolution.mjs";

/**
 * @param {object | null | undefined} hp
 * @returns {{ label: string, cssClass: string, pct: number }}
 */
export function describeDamageEstimate(hp = {}) {
  const value = hp?.value;
  const max = hp?.max;
  const nonlethal = hp?.nonlethal;
  return describeHealthState(value, max, nonlethal);
}

/**
 * Whether this viewer should be shown a token's damage estimate.
 * Exact HP stays on owned sheets; the estimate follows the same people who can already see the token bars.
 * @param {{ isGM?: boolean, isOwner?: boolean, barsVisible?: boolean, isSecret?: boolean }} [opts]
 * @returns {boolean}
 */
export function canObserveTokenDamageEstimate(opts = {}) {
  if (opts.isSecret) return false;
  if (opts.isGM || opts.isOwner) return true;
  return Boolean(opts.barsVisible);
}

/**
 * @param {object | null | undefined} actor
 * @returns {boolean}
 */
export function actorHasDamageEstimate(actor) {
  const hp = actor?.system?.attributes?.hp;
  if (!hp || typeof hp !== "object") return false;
  return hp.value !== undefined || hp.max !== undefined;
}
