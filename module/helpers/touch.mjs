/**
 * Pure touch-input, unowned-token tap classification, and Combat Bar visibility helpers.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

import { isActorLootable } from "./loot.mjs";
import { isActorMerchant } from "../utils/merchant-trade.mjs";

export const MOUSE_TAP_THRESHOLD_PX = 8;
export const PEN_TAP_THRESHOLD_PX = 10;
export const TOUCH_TAP_THRESHOLD_PX = 16;

/**
 * Return true if a PointerEvent originated from a finger touch.
 * @param {PointerEvent | { pointerType?: string } | null | undefined} ev
 * @returns {boolean}
 */
export function isTouchPointer(ev) {
  return ev?.pointerType === "touch";
}

/**
 * Return the maximum pointer travel distance (in client pixels) that still
 * counts as a tap/click rather than a drag.
 * @param {PointerEvent | { pointerType?: string } | null | undefined} ev
 * @returns {number}
 */
export function tapThresholdForEvent(ev) {
  if (ev?.pointerType === "touch") return TOUCH_TAP_THRESHOLD_PX;
  if (ev?.pointerType === "pen") return PEN_TAP_THRESHOLD_PX;
  return MOUSE_TAP_THRESHOLD_PX;
}

/**
 * Return true if two client-space positions are close enough to count as a tap.
 * @param {{ x: number, y: number } | null | undefined} start
 * @param {{ x: number, y: number } | null | undefined} end
 * @param {number | PointerEvent | { pointerType?: string }} [thresholdOrEvent]
 * @returns {boolean}
 */
export function isWithinTapThreshold(start, end, thresholdOrEvent = MOUSE_TAP_THRESHOLD_PX) {
  if (!start || !end) return false;
  const maxPx =
    typeof thresholdOrEvent === "number"
      ? thresholdOrEvent
      : tapThresholdForEvent(thresholdOrEvent);
  const dx = Number(end.x) - Number(start.x);
  const dy = Number(end.y) - Number(start.y);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  return Math.hypot(dx, dy) <= maxPx;
}

/**
 * Read coarse-pointer / touch-capability hints from the browser environment.
 * @returns {{ hasCoarsePointer: boolean, hasNoHover: boolean, maxTouchPoints: number }}
 */
export function detectTouchEnvironment() {
  const win = globalThis.window;
  const nav = globalThis.navigator;
  let hasCoarsePointer = false;
  let hasNoHover = false;
  try {
    hasCoarsePointer = Boolean(win?.matchMedia?.("(pointer: coarse)")?.matches);
    hasNoHover = Boolean(win?.matchMedia?.("(hover: none)")?.matches);
  } catch {
    hasCoarsePointer = false;
    hasNoHover = false;
  }
  const maxTouchPoints = Math.max(0, Number(nav?.maxTouchPoints) || 0);
  return { hasCoarsePointer, hasNoHover, maxTouchPoints };
}

/**
 * Resolve whether touch conveniences should be active for a given client setting.
 * @param {"auto" | "on" | "off" | string} mode
 * @param {{ hasCoarsePointer?: boolean, hasNoHover?: boolean, maxTouchPoints?: number, pointerType?: string }} [env]
 * @returns {boolean}
 */
export function isTouchModeActive(mode, env = {}) {
  if (mode === "on") return true;
  if (mode === "off") return false;
  if (env?.pointerType === "touch") return true;
  if (env?.hasCoarsePointer) return true;
  return Boolean((Number(env?.maxTouchPoints) || 0) > 0 && env?.hasNoHover);
}

/**
 * Find the topmost visible token whose bounding box contains `point` (canvas coordinates).
 * @param {Array<object> | null | undefined} tokens
 * @param {{ x: number, y: number } | null | undefined} point
 * @returns {object | null}
 */
export function findTopmostTokenAt(tokens, point) {
  if (!Array.isArray(tokens) || !point) return null;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const token = tokens[i];
    if (!token?.visible) continue;
    const b = token.bounds;
    if (!b) continue;
    if (x < b.x || x > b.x + b.width || y < b.y || y > b.y + b.height) continue;
    return token;
  }
  return null;
}

/**
 * Classify a player's tap on an unowned token.
 * Returns `null` for GMs, empty canvas, or when an owned token is topmost.
 * @param {Array<object> | null | undefined} tokens
 * @param {{ x: number, y: number } | null | undefined} point
 * @param {{ isGM?: boolean, allowTarget?: boolean }} [opts]
 * @returns {{ action: "loot" | "merchant" | "target", token: object } | null}
 */
export function classifyUnownedTokenTap(tokens, point, { isGM = false, allowTarget = false } = {}) {
  if (isGM) return null;
  const token = findTopmostTokenAt(tokens, point);
  if (!token) return null;
  const actor = token.actor;
  if (token.isOwner || actor?.isOwner) return null;
  if (!actor) return null;
  if (isActorLootable(actor)) return { action: "loot", token };
  if (isActorMerchant(actor)) return { action: "merchant", token };
  if (allowTarget) return { action: "target", token };
  return null;
}

/**
 * Decide whether the Combat Bar should be displayed based on the client setting and state.
 * @param {{ visibility?: string, hasCombat?: boolean, isTouch?: boolean, isReady?: boolean }} opts
 * @returns {boolean}
 */
export function shouldShowCombatBar({
  visibility = "always",
  hasCombat = false,
  isTouch = false,
  isReady = true,
} = {}) {
  if (!isReady || visibility === "off") return false;
  if (visibility === "combat") return Boolean(hasCombat);
  if (visibility === "touch") return Boolean(isTouch);
  return true;
}

/**
 * Track active pointer IDs so pinch-zoom and two-finger pan gestures never
 * fire single-tap handlers when the second finger lifts.
 */
export function createMultiTouchGuard() {
  const active = new Set();
  let multi = false;

  return {
    down(pointerId) {
      if (pointerId === undefined || pointerId === null) return;
      active.add(pointerId);
      if (active.size > 1) multi = true;
    },
    up(pointerId) {
      const wasMulti = multi;
      if (pointerId !== undefined && pointerId !== null) {
        active.delete(pointerId);
      }
      if (active.size === 0) multi = false;
      return !wasMulti;
    },
    isMultiTouch() {
      return multi || active.size > 1;
    },
    reset() {
      active.clear();
      multi = false;
    },
  };
}
