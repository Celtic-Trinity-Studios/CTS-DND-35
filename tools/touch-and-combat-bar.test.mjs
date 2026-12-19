import test from "node:test";
import assert from "node:assert/strict";

import {
  MOUSE_TAP_THRESHOLD_PX,
  PEN_TAP_THRESHOLD_PX,
  TOUCH_TAP_THRESHOLD_PX,
  classifyUnownedTokenTap,
  createMultiTouchGuard,
  isTouchModeActive,
  isTouchPointer,
  isWithinTapThreshold,
  shouldShowCombatBar,
  tapThresholdForEvent,
} from "../module/helpers/touch.mjs";

function makeToken({
  id = "t1",
  x = 100,
  y = 100,
  w = 100,
  h = 100,
  visible = true,
  isOwner = false,
  dead = false,
  merchant = false,
} = {}) {
  return {
    id,
    visible,
    isOwner,
    bounds: { x, y, width: w, height: h },
    actor: {
      id: `a-${id}`,
      type: "npc",
      isOwner,
      system: {
        details: {
          status: { conditions: { dead } },
        },
        merchant: { enabled: merchant },
      },
      flags: merchant ? { "cts-dnd-35": { merchant: true } } : {},
      getFlag(scope, key) {
        return this.flags?.[scope]?.[key];
      },
    },
  };
}

test("tap thresholds scale for touch vs pen vs mouse", () => {
  assert.equal(isTouchPointer({ pointerType: "touch" }), true);
  assert.equal(isTouchPointer({ pointerType: "mouse" }), false);
  assert.equal(tapThresholdForEvent({ pointerType: "touch" }), TOUCH_TAP_THRESHOLD_PX);
  assert.equal(tapThresholdForEvent({ pointerType: "pen" }), PEN_TAP_THRESHOLD_PX);
  assert.equal(tapThresholdForEvent({ pointerType: "mouse" }), MOUSE_TAP_THRESHOLD_PX);

  assert.equal(isWithinTapThreshold({ x: 0, y: 0 }, { x: 12, y: 0 }, { pointerType: "touch" }), true);
  assert.equal(isWithinTapThreshold({ x: 0, y: 0 }, { x: 12, y: 0 }, { pointerType: "mouse" }), false);
  assert.equal(isWithinTapThreshold({ x: 0, y: 0 }, { x: 25, y: 0 }, { pointerType: "touch" }), false);
});

test("isTouchModeActive respects explicit overrides and auto environment", () => {
  assert.equal(isTouchModeActive("on", { hasCoarsePointer: false }), true);
  assert.equal(isTouchModeActive("off", { hasCoarsePointer: true, pointerType: "touch" }), false);
  assert.equal(isTouchModeActive("auto", { hasCoarsePointer: true }), true);
  assert.equal(isTouchModeActive("auto", { pointerType: "touch" }), true);
  assert.equal(isTouchModeActive("auto", { maxTouchPoints: 5, hasNoHover: true }), true);
  assert.equal(isTouchModeActive("auto", { maxTouchPoints: 5, hasNoHover: false, hasCoarsePointer: false }), false);
});

test("classifyUnownedTokenTap distinguishes loot, merchant, enemy target, and owned/GM", () => {
  const corpse = makeToken({ id: "corpse", dead: true });
  const merchant = makeToken({ id: "shop", merchant: true });
  const enemy = makeToken({ id: "goblin" });
  const owned = makeToken({ id: "hero", isOwner: true });
  const hidden = makeToken({ id: "rogue", visible: false });

  assert.equal(classifyUnownedTokenTap([corpse], { x: 150, y: 150 }, { isGM: true }), null);
  assert.equal(classifyUnownedTokenTap([owned], { x: 150, y: 150 }, { allowTarget: true }), null);
  assert.equal(classifyUnownedTokenTap([hidden], { x: 150, y: 150 }, { allowTarget: true }), null);

  // Owned token on top of corpse blocks unowned interaction
  assert.equal(classifyUnownedTokenTap([corpse, owned], { x: 150, y: 150 }, { allowTarget: true }), null);

  assert.deepEqual(classifyUnownedTokenTap([corpse], { x: 150, y: 150 })?.action, "loot");
  assert.deepEqual(classifyUnownedTokenTap([merchant], { x: 150, y: 150 })?.action, "merchant");
  assert.equal(classifyUnownedTokenTap([enemy], { x: 150, y: 150 }, { allowTarget: false }), null);
  assert.equal(classifyUnownedTokenTap([enemy], { x: 150, y: 150 }, { allowTarget: true })?.action, "target");
});

test("shouldShowCombatBar honors visibility modes", () => {
  assert.equal(shouldShowCombatBar({ visibility: "always", isReady: true }), true);
  assert.equal(shouldShowCombatBar({ visibility: "always", isReady: false }), false);
  assert.equal(shouldShowCombatBar({ visibility: "off", isReady: true, hasCombat: true, isTouch: true }), false);
  assert.equal(shouldShowCombatBar({ visibility: "combat", hasCombat: false }), false);
  assert.equal(shouldShowCombatBar({ visibility: "combat", hasCombat: true }), true);
  assert.equal(shouldShowCombatBar({ visibility: "touch", isTouch: false }), false);
  assert.equal(shouldShowCombatBar({ visibility: "touch", isTouch: true }), true);
});

test("createMultiTouchGuard suppresses taps during pinch/two-finger gestures", () => {
  const guard = createMultiTouchGuard();
  guard.down(1);
  assert.equal(guard.isMultiTouch(), false);
  assert.equal(guard.up(1), true);

  guard.down(1);
  guard.down(2);
  assert.equal(guard.isMultiTouch(), true);
  assert.equal(guard.up(2), false);
  assert.equal(guard.up(1), false);

  // Next single tap works cleanly
  assert.equal(guard.isMultiTouch(), false);
  guard.down(3);
  assert.equal(guard.up(3), true);
});
