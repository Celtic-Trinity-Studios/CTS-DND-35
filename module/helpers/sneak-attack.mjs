/**
 * Token facing, rear blind-spot geometry, and sneak-attack eligibility.
 * Foundry rotation 0 faces south; auto-rotate uses movement direction.
 * Pure helpers so Node tests can cover the rules without Foundry.
 */

import { sneakDiceForClasses } from "./open-rules.mjs";
import { critImmuneType } from "./phb-rest.mjs";

export const SNEAK_RANGE_FT = 30;
export const BLIND_SPOT_RANGE_SQUARES = 6;

const DENIED_DEX_CONDITIONS = [
  "blinded",
  "stunned",
  "cowering",
  "helpless",
  "unconscious",
  "paralyzed",
  "petrified",
  "dead",
  "dying",
];

function truthy(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function finiteNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Unit vector for Foundry token rotation.
 * Rotation 0 faces south (+Y); 90 faces west (−X).
 * @param {number} rotationDeg
 * @returns {{ x: number, y: number }}
 */
export function facingVector(rotationDeg = 0) {
  const rot = (finiteNumber(rotationDeg) * Math.PI) / 180;
  return { x: -Math.sin(rot), y: Math.cos(rot) };
}

/**
 * True when `from` sits in the rear 180° of a token facing `rotationDeg`.
 * Directly beside the token (90° off facing) is not in the blind spot.
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} targetCenter
 * @param {number} rotationDeg
 * @returns {boolean}
 */
export function isInBlindSpot(from, targetCenter, rotationDeg = 0) {
  if (!from || !targetCenter) return false;
  const vx = finiteNumber(from.x) - finiteNumber(targetCenter.x);
  const vy = finiteNumber(from.y) - finiteNumber(targetCenter.y);
  const len = Math.hypot(vx, vy);
  if (!len) return false;
  const facing = facingVector(rotationDeg);
  return (facing.x * vx + facing.y * vy) / len < -1e-9;
}

export function tokenCenterPoint(token, gridSize = 100) {
  if (token?.center && Number.isFinite(token.center.x) && Number.isFinite(token.center.y)) {
    return { x: token.center.x, y: token.center.y };
  }
  const doc = token?.document ?? token ?? {};
  const grid = finiteNumber(gridSize, 100) || 100;
  const width = Math.max(1, finiteNumber(doc.width, 1));
  const height = Math.max(1, finiteNumber(doc.height, width));
  return {
    x: finiteNumber(doc.x) + (width * grid) / 2,
    y: finiteNumber(doc.y) + (height * grid) / 2,
  };
}

export function tokenRotationDeg(token) {
  const doc = token?.document ?? token ?? {};
  return finiteNumber(doc.rotation ?? token?.rotation, 0);
}

/**
 * Grid squares around a token that lie in its rear blind spot.
 * Offsets are relative to the token's top-left square.
 * @param {object} token
 * @param {{ gridSize?: number, rangeSquares?: number, allAround?: boolean }} [opts]
 * @returns {Array<[number, number]>}
 */
export function blindSpotSquares(token, opts = {}) {
  const doc = token?.document ?? token ?? {};
  const grid = finiteNumber(opts.gridSize, 100) || 100;
  const width = Math.max(1, Math.round(finiteNumber(doc.width, 1)));
  const height = Math.max(1, Math.round(finiteNumber(doc.height, width)));
  const range = Math.max(1, Math.floor(finiteNumber(opts.rangeSquares, BLIND_SPOT_RANGE_SQUARES)));
  const originGx = Math.round(finiteNumber(doc.x) / grid);
  const originGy = Math.round(finiteNumber(doc.y) / grid);
  const center = tokenCenterPoint(token, grid);
  const rotation = tokenRotationDeg(token);
  const cells = [];

  for (let gx = -range; gx < width + range; gx++) {
    for (let gy = -range; gy < height + range; gy++) {
      if (gx >= 0 && gx < width && gy >= 0 && gy < height) continue;
      const dx = gx < 0 ? -gx : gx >= width ? gx - width + 1 : 0;
      const dy = gy < 0 ? -gy : gy >= height ? gy - height + 1 : 0;
      const steps = Math.max(dx, dy);
      if (steps <= 0 || steps > range) continue;
      if (opts.allAround) {
        cells.push([gx, gy]);
        continue;
      }
      const squareCenter = {
        x: (originGx + gx + 0.5) * grid,
        y: (originGy + gy + 0.5) * grid,
      };
      if (isInBlindSpot(squareCenter, center, rotation)) cells.push([gx, gy]);
    }
  }
  return cells;
}

export function sneakDiceForActor(actor) {
  const items = actor?.items ? [...actor.items] : [];
  return sneakDiceForClasses(items);
}

export function targetDeniedDex(targetSystem = {}) {
  const attrs = targetSystem.attributes || {};
  const ac = attrs.ac || {};
  if (truthy(attrs.combat?.flatFooted)) return true;
  if (ac.dexMode === "loseBonus" || ac.dexMode === "helpless") return true;
  const conditions = targetSystem.details?.status?.conditions || {};
  return DENIED_DEX_CONDITIONS.some((key) => truthy(conditions[key]));
}

export function targetImmuneToSneak(targetSystem = {}) {
  const creatureType = String(targetSystem.details?.creatureType || targetSystem.traits?.type || "");
  if (critImmuneType(creatureType)) return true;
  if (/\b(plant|incorporeal)\b/i.test(creatureType)) return true;
  if (truthy(targetSystem.attributes?.critImmune)) return true;
  const conditions = targetSystem.details?.status?.conditions || {};
  if (truthy(conditions.incorporeal)) return true;
  return false;
}

export function attackAllowsSneak(attack = {}) {
  if (attack.healingBlast) return false;
  if (attack.mode?.key === "rangedTouch") return false;
  return true;
}

/**
 * @param {object} params
 * @returns {{ eligible: boolean, reason: string, deniedDex: boolean, inBlindSpot: boolean, flanking: boolean, immune: boolean, outOfRange: boolean }}
 */
export function sneakAttackEligibility({
  attacker = null,
  target = null,
  attackerToken = null,
  targetToken = null,
  flanking = false,
  distanceFt = null,
  isRanged = false,
  acMode = "auto",
  gridSize = 100,
} = {}) {
  const sneakDice = sneakDiceForActor(attacker);
  const deniedDex = Boolean(target && (targetDeniedDex(target.system || target) || acMode === "flatFooted"));
  const immune = Boolean(target && targetImmuneToSneak(target.system || target));
  const inBlindSpot = Boolean(
    attackerToken &&
      targetToken &&
      isInBlindSpot(tokenCenterPoint(attackerToken, gridSize), tokenCenterPoint(targetToken, gridSize), tokenRotationDeg(targetToken)),
  );
  const rangedTooFar = Boolean(isRanged && distanceFt != null && Number(distanceFt) > SNEAK_RANGE_FT);
  const reasons = [];
  if (deniedDex) reasons.push("denied Dex");
  if (flanking) reasons.push("flanking");
  if (inBlindSpot) reasons.push("blind spot");

  if (!sneakDice) {
    return { eligible: false, reason: "", deniedDex, inBlindSpot, flanking: Boolean(flanking), immune, outOfRange: rangedTooFar, sneakDice: 0 };
  }
  if (!target) {
    return { eligible: false, reason: "Pick a target", deniedDex, inBlindSpot, flanking: Boolean(flanking), immune, outOfRange: rangedTooFar, sneakDice };
  }
  if (immune) {
    return { eligible: false, reason: "Target is immune to sneak attack", deniedDex, inBlindSpot, flanking: Boolean(flanking), immune, outOfRange: rangedTooFar, sneakDice };
  }
  if (rangedTooFar) {
    return { eligible: false, reason: "Ranged sneak attack needs 30 ft or closer", deniedDex, inBlindSpot, flanking: Boolean(flanking), immune, outOfRange: true, sneakDice };
  }
  if (deniedDex || flanking || inBlindSpot) {
    return {
      eligible: true,
      reason: reasons.join(", "),
      deniedDex,
      inBlindSpot,
      flanking: Boolean(flanking),
      immune,
      outOfRange: false,
      sneakDice,
    };
  }
  return {
    eligible: false,
    reason: "Need blind spot, flanking, or denied Dex",
    deniedDex,
    inBlindSpot,
    flanking: Boolean(flanking),
    immune,
    outOfRange: false,
    sneakDice,
  };
}

function stripSneakNotes(notes = []) {
  return (notes || []).filter((note) => !/sneak attack/i.test(String(note)));
}

function baseDamageWithoutSneak(attack = {}) {
  const derived = attack.derived || {};
  if (derived.damageFormulaNoSneak) return String(derived.damageFormulaNoSneak);
  const formula = String(attack.damageFormula || derived.damageFormula || "0");
  const sneak = String(derived.sneakDamageFormula || attack.sneakDamageFormula || "");
  if (sneak && formula.endsWith(` + ${sneak}`)) return formula.slice(0, -(sneak.length + 3)) || "0";
  return formula;
}

/**
 * Rebuild an attack so sneak dice follow the combat-window toggle, not the sheet flag.
 * @param {object} attack
 * @param {{ sneakOn?: boolean, sneakDice?: number }} [opts]
 */
export function applyWindowSneak(attack, { sneakOn = false, sneakDice = 0 } = {}) {
  if (!attack) return attack;
  const dice = sneakOn && attackAllowsSneak(attack) ? Math.max(0, Math.floor(Number(sneakDice) || 0)) : 0;
  const sneakFormula = dice ? `${dice}d6` : "";
  const noSneak = baseDamageWithoutSneak(attack);
  const damageFormula = sneakFormula ? `${noSneak} + ${sneakFormula}` : noSneak;
  const notes = stripSneakNotes(attack.notes);
  if (sneakFormula) {
    notes.push(attack.mode?.isRanged ? `Sneak attack +${dice}d6 (within 30 ft)` : `Sneak attack +${dice}d6`);
  }
  const derived = {
    ...(attack.derived || {}),
    damageFormulaNoSneak: noSneak,
    sneakDamageFormula: sneakFormula,
    damageFormula,
    notes,
  };
  const next = {
    ...attack,
    damageFormula,
    sneakDamageFormula: sneakFormula,
    notes,
    derived,
  };
  if (Array.isArray(attack.damageParts) && attack.damageParts.length) {
    next.damageParts = attack.damageParts.map((part, index) => ({
      ...part,
      sneakFormula: index === 0 ? sneakFormula : "",
    }));
  }
  return next;
}
