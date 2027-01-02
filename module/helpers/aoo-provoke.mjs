/**
 * Attacks of opportunity provoked by leaving a threatened square.
 */

import { tokenDistanceFt } from "./combat-resolution.mjs";
import { threateningReachFt } from "./weapon-range.mjs";
import { combatFeats } from "./combat-feats.mjs";
import { concealmentAgainst, truthy } from "./combat-traits.mjs";

const BLOCKING_CONDITIONS = ["dead", "dying", "unconscious", "helpless", "paralyzed", "petrified", "stunned", "dazed", "cowering", "nauseated", "fascinated", "grappled", "pinned", "panicked"];

export function threatensSquare({ attackerReachFt = 5, distanceFt = 5, attackerHelpless = false } = {}) {
  if (attackerHelpless) return false;
  const reach = Math.max(0, Number(attackerReachFt) || 0);
  const dist = Math.max(0, Number(distanceFt) || 0);
  return dist <= reach + 0.01 && dist > 0;
}

export function movementProvokesAoo({
  fromThreatened = false,
  usedWithdraw = false,
  isFiveFootStep = false,
  teleported = false,
} = {}) {
  if (usedWithdraw || isFiveFootStep || teleported) return false;
  // Leaving any threatened square provokes, even into another threatened square.
  return Boolean(fromThreatened);
}

/** Document id for a Token, TokenDocument, or plain pose. Placeable `id` is a getter and is lost by object spread. */
export function tokenDocumentId(token) {
  const id = token?.document?.id ?? token?.id ?? null;
  return id == null || id === "" ? null : String(id);
}

export function sameToken(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const idA = tokenDocumentId(a);
  const idB = tokenDocumentId(b);
  return Boolean(idA && idB && idA === idB);
}

export function reachFtForAoo(actor) {
  return threateningReachFt(actor);
}

export function cannotMakeAoo(actor) {
  if (!actor) return true;
  const conditions = actor.system?.details?.status?.conditions || {};
  if (BLOCKING_CONDITIONS.some((key) => conditions[key] === true || actor.statuses?.has?.(key))) return true;
  if (truthy(actor.system?.attributes?.combat?.flatFooted) && !combatFeats(actor).combatReflexes && !actor.system?.attributes?.featProfile?.combatReflexes) return true;
  if (actor.system?.attributes?.conditionFlags?.cannotAttack || actor.system?.attributes?.round?.cannotAttack) return true;
  const remaining = actor.system?.attributes?.aoo?.remaining;
  if (remaining != null && Number(remaining) <= 0) return true;
  return false;
}

export function dispositionsAreOpponents(moverDisposition, otherDisposition) {
  const a = Number(moverDisposition);
  const b = Number(otherDisposition);
  const left = Number.isFinite(a) ? a : 0;
  const right = Number.isFinite(b) ? b : 0;
  if (left === right) return false;
  return true;
}

/**
 * Top-left pose used by 3.5e edge-to-edge distance.
 * @param {object} token
 * @param {{ x?: number, y?: number, width?: number, height?: number }|null} position
 */
export function tokenPose(token, position = null) {
  const doc = token?.document ?? token ?? {};
  const width = Math.max(1, Number(position?.width ?? doc.width ?? token?.width) || 1);
  const height = Math.max(1, Number(position?.height ?? doc.height ?? token?.height) || width);
  const x = Number(position?.x ?? doc.x ?? token?.x) || 0;
  const y = Number(position?.y ?? doc.y ?? token?.y) || 0;
  const id = tokenDocumentId(token) ?? tokenDocumentId(doc);
  return {
    id,
    x,
    y,
    width,
    height,
    document: { id, x, y, width, height, disposition: doc.disposition ?? token?.disposition },
    actor: token?.actor ?? doc.actor ?? null,
    name: token?.name ?? doc.name ?? "",
    disposition: doc.disposition ?? token?.disposition ?? 0,
  };
}

export function gridDistanceBetween(a, b, gridSize = 100, gridDistanceFt = 5) {
  const dist = tokenDistanceFt(a, b, gridSize, gridDistanceFt);
  return Number.isFinite(dist) ? dist : 999;
}

/**
 * Tokens that threaten the mover at the given pose.
 * The mover is never a threatener, even when a caller passes a spread copy that lost `id`.
 */
export function threatenedByTokens(mover, tokens, distanceFn, { gridSize = 100, gridDistanceFt = 5 } = {}) {
  const list = [];
  const measure = typeof distanceFn === "function"
    ? distanceFn
    : (a, b) => gridDistanceBetween(a, b, gridSize, gridDistanceFt);
  const moverPose = tokenPose(mover);
  for (const token of tokens ?? []) {
    if (!token || sameToken(token, mover) || sameToken(token, moverPose)) continue;
    if (cannotMakeAoo(token.actor)) continue;
    if (!dispositionsAreOpponents(moverPose.disposition, token.document?.disposition ?? token.disposition)) continue;
    const dist = measure(moverPose, tokenPose(token));
    const reach = reachFtForAoo(token.actor);
    if (threatensSquare({
      attackerReachFt: reach,
      distanceFt: dist,
      attackerHelpless: cannotMakeAoo(token.actor),
    })) list.push(token);
  }
  return list;
}

export function tokensLeavingThreat(before, after) {
  const afterIds = new Set((after ?? []).map((token) => tokenDocumentId(token)).filter(Boolean));
  return (before ?? []).filter((token) => {
    const id = tokenDocumentId(token);
    return Boolean(id) && !afterIds.has(id);
  });
}

/** Whether `threatener` can take an attack of opportunity against `provoker`. */
export function canTakeAoo(threatener, provoker, distanceFt = null) {
  if (cannotMakeAoo(threatener)) return false;
  if (!provoker) return true;
  const cover = String(provoker.system?.attributes?.combat?.coverSelf || "none");
  if (cover !== "none" && cover !== "") return false;
  if (concealmentAgainst(provoker, threatener, distanceFt) >= 50) return false;
  return !(Number(threatener.system?.attributes?.missChance) >= 50);
}

/** Poses along a move, one per grid square. */
export function pathPoses(points, gridSize = 100) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const steps = Math.max(1, Math.min(60, Math.round(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / gridSize)));
    for (let k = 0; k < steps; k++) out.push({ x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps });
  }
  return out;
}

/**
 * Opponents provoked by a move: each one whose threatened square is left, once.
 * Withdrawing spares only the opponents that threaten the starting square.
 */
export function tokensProvokedByMove(mover, points, tokens, { gridSize = 100, gridDistanceFt = 5, withdraw = false, exemptId = "" } = {}) {
  const opts = { gridSize, gridDistanceFt };
  const poses = pathPoses(points, gridSize);
  const spared = new Set(exemptId ? [exemptId] : []);
  if (withdraw && poses[0]) for (const t of threatenedByTokens(tokenPose(mover, poses[0]), tokens, null, opts)) spared.add(tokenDocumentId(t));
  const out = [];
  for (const p of poses) {
    for (const t of threatenedByTokens(tokenPose(mover, p), tokens, null, opts)) {
      const id = tokenDocumentId(t);
      if (spared.has(id)) continue;
      if (!canTakeAoo(t.actor, mover.actor, gridDistanceBetween(tokenPose(mover, p), tokenPose(t), gridSize, gridDistanceFt))) continue;
      spared.add(id);
      out.push(t);
    }
  }
  return out;
}

export function movementIgnoresAoo(movement, operation = {}, actor = null) {
  if (actor?.system?.attributes?.combat?.teleported === true) return true;
  if (operation?.ctsTeleport || operation?.teleport) return true;
  const waypoints = movement?.passed?.waypoints;
  if (!Array.isArray(waypoints) || !waypoints.length) {
    const origin = movement?.origin;
    const destination = movement?.destination;
    if (origin && destination && origin.x === destination.x && origin.y === destination.y) return true;
    return false;
  }
  return waypoints.some((waypoint) => waypoint?.action === "displace" || waypoint?.teleport === true);
}
