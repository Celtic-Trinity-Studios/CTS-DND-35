/**
 * Pure helpers for 3.5e SRD initiative formulas, tie-breaking, and encounter XP distribution.
 * Kept free of Foundry globals so they can be verified directly in Node.
 */

import { hasExplicitNpcXp, monsterXpForCr } from "./house-rules.mjs";
import { xpToReachNextLevel } from "./open-rules.mjs";
import { actorIsPartyWindowMember } from "./party-window.mjs";

export const DEFAULT_INITIATIVE_FORMULA = "1d20 + @attributes.init.total";

/**
 * Build a safe roll formula for a combatant's initiative.
 * Respects any custom formula configured on `CONFIG.Combat.initiative.formula`.
 * @param {number | null | undefined} initTotal
 * @param {string | null | undefined} configuredFormula
 * @returns {string}
 */
export function buildInitiativeFormula(initTotal, configuredFormula = DEFAULT_INITIATIVE_FORMULA) {
  const custom = String(configuredFormula ?? "").trim();
  if (custom && custom !== DEFAULT_INITIATIVE_FORMULA) return custom;
  const total = Math.trunc(Number(initTotal) || 0);
  if (total === 0) return "1d20";
  return total > 0 ? `1d20 + ${total}` : `1d20 - ${Math.abs(total)}`;
}

/**
 * 3.5e SRD combatant sort order:
 * 1. Rolled initiative (descending; unrolled last)
 * 2. Total initiative modifier (descending)
 * 3. Dexterity modifier (descending)
 * 4. Dexterity score (descending)
 * 5. Combatant id (ascending, deterministic tie-break)
 */
export function compareCombatants(a, b) {
  const ia = Number.isFinite(a?.initiative) ? a.initiative : -Infinity;
  const ib = Number.isFinite(b?.initiative) ? b.initiative : -Infinity;
  if (ia !== ib) return ib - ia;

  const ma = Math.trunc(Number(a?.actor?.system?.attributes?.init?.total) || 0);
  const mb = Math.trunc(Number(b?.actor?.system?.attributes?.init?.total) || 0);
  if (ma !== mb) return mb - ma;

  const da = Math.trunc(Number(a?.actor?.system?.abilities?.dex?.mod) || 0);
  const db = Math.trunc(Number(b?.actor?.system?.abilities?.dex?.mod) || 0);
  if (da !== db) return db - da;

  const sa = Math.trunc(Number(a?.actor?.system?.abilities?.dex?.value) || 0);
  const sb = Math.trunc(Number(b?.actor?.system?.abilities?.dex?.value) || 0);
  if (sa !== sb) return sb - sa;

  return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
}

/**
 * Resolve the XP value of a combatant/actor from its explicit positive xpValue,
 * derived xpAward, or CR using the active XP curve.
 * @param {object | null | undefined} combatantOrActor
 * @param {"d35" | "pf1Fast" | "pf1Medium" | "pf1Slow"} [curve="d35"]
 * @returns {number}
 */
export function xpForCombatant(combatantOrActor, curve = "d35") {
  const actor = combatantOrActor?.actor ?? combatantOrActor;
  const details = actor?.system?.details ?? {};
  const rawExplicit = details.xpValue;
  if (hasExplicitNpcXp(rawExplicit)) {
    return Math.floor(Number(rawExplicit));
  }
  const award = Math.floor(Number(details.xpAward) || 0);
  if (award > 0) return award;
  const cr = details.cr ?? details.challengeRating;
  return monsterXpForCr(cr, curve);
}

/**
 * Determine whether a combatant should be treated as defeated by default for XP.
 * @param {object | null | undefined} combatant
 * @returns {boolean}
 */
export function isCombatantDefeated(combatant) {
  if (!combatant) return false;
  if (combatant.isDefeated || combatant.defeated) return true;
  const hp = combatant.actor?.system?.attributes?.hp;
  if (hp?.max == null || hp?.max === "" || hp?.value == null || hp?.value === "") return false;
  const max = Number(hp.max);
  const val = Number(hp.value);
  return Number.isFinite(max) && max > 0 && Number.isFinite(val) && val <= 0;
}

/**
 * Resolve the world actor behind a combatant. Unlinked tokens map back to their base actor.
 * @param {object | null | undefined} combatant
 * @param {{ get?: (id: string) => object | undefined } | null} [worldActors]
 * @returns {object | null}
 */
export function worldActorForCombatant(combatant, worldActors = null) {
  const actor = combatant?.actor ?? null;
  const token = combatant?.token ?? actor?.token ?? null;
  const actorId = combatant?.actorId ?? token?.actorId ?? actor?.id;
  const worldActor = actorId ? worldActors?.get?.(actorId) : null;
  if (worldActor) return worldActor;
  if (actor?.isToken) return token?.baseActor ?? actor.token?.baseActor ?? null;
  return actor;
}

/**
 * Classify a combatant as "recipient" (party window member), "enemy", or "neutral".
 * Only party window members receive XP, whatever their token disposition.
 * Foundry token dispositions: -1 HOSTILE, 0 NEUTRAL, 1 FRIENDLY, -2 SECRET.
 * @param {object | null | undefined} combatant
 * @param {{ get?: (id: string) => object | undefined } | null} [worldActors]
 * @returns {"recipient" | "enemy" | "neutral"}
 */
export function classifyCombatant(combatant, worldActors = null) {
  if (actorIsPartyWindowMember(worldActorForCombatant(combatant, worldActors))) return "recipient";

  const actor = combatant?.actor;
  const disposition = combatant?.token?.disposition ?? actor?.prototypeToken?.disposition ?? 0;
  const hasPlayerOwner = Boolean(actor?.hasPlayerOwner);

  // Characters and player-owned allies outside the party are never auto-counted as foes.
  if (actor?.type === "character" && disposition !== -1) return "neutral";
  if (hasPlayerOwner && disposition !== -1) return "neutral";
  if (disposition === -1) return "enemy";
  if (actor?.type === "npc" && disposition !== 1) return "enemy";
  return "neutral";
}

/**
 * Calculate per-recipient XP awards from selected enemies and bonus XP.
 * @param {object} params
 * @param {Array<{id: string, xp: number, included: boolean}>} params.enemies
 * @param {Array<{id: string, currentXp?: number, level?: number, xpNext?: number, multiclassPenaltyPct?: number, included: boolean}>} params.recipients
 * @param {number} [params.bonusXp=0]
 * @param {"even" | "full"} [params.mode="even"]
 * @param {boolean} [params.applyMulticlassPenalty=true]
 */
export function calculateXpDistribution({
  enemies = [],
  recipients = [],
  bonusXp = 0,
  mode = "even",
  applyMulticlassPenalty = true,
} = {}) {
  const enemyXp = enemies.reduce((sum, row) => {
    if (!row?.included) return sum;
    return sum + Math.max(0, Math.floor(Number(row.xp) || 0));
  }, 0);
  const bonus = Math.floor(Number(bonusXp) || 0);
  const totalPool = Math.max(0, enemyXp + bonus);
  const includedCount = recipients.filter((r) => r?.included).length;
  const baseShare = includedCount === 0
    ? 0
    : mode === "full"
      ? totalPool
      : Math.floor(totalPool / includedCount);

  const rows = recipients.map((r) => {
    const included = Boolean(r?.included);
    const currentXp = Math.max(0, Math.floor(Number(r?.currentXp) || 0));
    const level = Math.max(1, Math.floor(Number(r?.level) || 1));
    const xpNext = Math.max(0, Math.floor(Number(r?.xpNext) || 0)) || xpToReachNextLevel(level);
    const penaltyPct = applyMulticlassPenalty
      ? Math.min(80, Math.max(0, Math.floor(Number(r?.multiclassPenaltyPct) || 0)))
      : 0;
    const awarded = included ? Math.floor((baseShare * (100 - penaltyPct)) / 100) : 0;
    const newXp = currentXp + awarded;
    const leveledUp = included && awarded > 0 && xpNext > 0 && newXp >= xpNext;
    return {
      id: r.id,
      included,
      currentXp,
      xpNext,
      penaltyPct,
      awarded,
      newXp,
      leveledUp,
    };
  });

  return {
    enemyXp,
    bonusXp: bonus,
    totalPool,
    recipientCount: includedCount,
    baseShare,
    rows,
  };
}
