import assert from "node:assert/strict";
import {
  DEFAULT_PAD_COLORS,
  buildTransferredTokenData,
  computeDestinationTokenPosition,
  getPadBoundsPx,
  getPadCenterPx,
  getPadDisplayLabel,
  getPadGridSize,
  getPadStatusColor,
  getTeleportCooldownKey,
  hexCssToNumber,
  isCooldownActive,
  isPadOnLevel,
  isPointInPad,
  isTokenCenterOnPad,
  normalizeTeleportPad,
  normalizeTeleportPadList,
  padRectFromSquares,
  padsUseRelativeArrival,
  pairPadsPatch,
  recordCooldown,
  resolveDestinationElevation,
  resolveLocalFocusAction,
  resolveOwningPlayerIds,
  resolvePadDestination,
  resolveSceneLevel,
  sanitizeHexColor,
  unlinkReferencesToPad,
  validatePadTriggerForUser,
} from "../module/helpers/teleport-pads.mjs";

// --- Color helpers ---
{
  assert.equal(sanitizeHexColor("#38BDF8"), "#38bdf8");
  assert.equal(sanitizeHexColor("  #a78bfa "), "#a78bfa");
  assert.equal(sanitizeHexColor("red"), "");
  assert.equal(sanitizeHexColor("#123"), "");
  assert.equal(hexCssToNumber("#ff0088"), 0xff0088);
  assert.equal(hexCssToNumber("invalid", 0x112233), 0x112233);
}

// --- Normalization ---
{
  const def = normalizeTeleportPad({}, { fallbackId: "p1" });
  assert.equal(def.id, "p1");
  assert.equal(def.name, "Teleport Pad");
  assert.equal(def.gx, 0);
  assert.equal(def.gy, 0);
  assert.equal(def.size, 1);
  assert.equal(def.gw, 1);
  assert.equal(def.gh, 1);
  assert.equal(def.trigger, "auto");
  assert.equal(def.oneWay, false);
  assert.equal(def.locked, false);
  assert.equal(def.hidden, false);
  assert.equal(def.confirm, false);
  assert.equal(def.pullUsers, true);
  assert.equal(def.snap, true);
  assert.equal(def.targetSceneId, "");
  assert.equal(def.targetPadId, "");

  const custom = normalizeTeleportPad({
    id: "p2",
    name: "  Stairs Up ",
    gx: 4.9,
    gy: -2.2,
    size: 99,
    trigger: "BOTH",
    targetSceneId: "s2",
    targetPadId: "",
    pullUsers: false,
    snap: false,
    color: "#ABCDEF",
  });
  assert.equal(custom.name, "Stairs Up");
  assert.equal(custom.gx, 4);
  assert.equal(custom.gy, -3);
  assert.equal(custom.size, 20);
  assert.equal(custom.gw, 20);
  assert.equal(custom.gh, 20);

  const rect = normalizeTeleportPad({ id: "r1", gx: 1, gy: 2, gw: 3, gh: 1 });
  assert.equal(rect.gw, 3);
  assert.equal(rect.gh, 1);
  assert.equal(rect.size, 3);
  assert.deepEqual(getPadGridSize({ size: 2 }), { gw: 2, gh: 2 });
  assert.deepEqual(padRectFromSquares({ gx: 4, gy: 5 }, { gx: 6, gy: 5 }), { gx: 4, gy: 5, gw: 3, gh: 1, size: 3 });
  assert.deepEqual(padRectFromSquares({ gx: 6, gy: 7 }, { gx: 5, gy: 5 }), { gx: 5, gy: 5, gw: 2, gh: 3, size: 3 });
  assert.equal(custom.trigger, "both");
  // targetSceneId clears if targetPadId is blank
  assert.equal(custom.targetSceneId, "");
  assert.equal(custom.targetPadId, "");
  assert.equal(custom.pullUsers, false);
  assert.equal(custom.snap, false);
  assert.equal(custom.color, "#abcdef");

  const list = normalizeTeleportPadList([
    { id: "a", name: "A" },
    { id: "", name: "No ID" },
    { id: "a", name: "Duplicate" },
    { id: "b", name: "B" },
  ]);
  assert.deepEqual(list.map((p) => p.id), ["a", "b"]);
}

// --- Geometry & hit-testing ---
{
  const pad = normalizeTeleportPad({ id: "p1", gx: 2, gy: 3, size: 2 });
  assert.deepEqual(getPadBoundsPx(pad, 100), { x: 200, y: 300, width: 200, height: 200 });
  const hall = normalizeTeleportPad({ id: "hall", gx: 2, gy: 3, gw: 1, gh: 3 });
  assert.deepEqual(getPadBoundsPx(hall, 100), { x: 200, y: 300, width: 100, height: 300 });
  assert.equal(isPointInPad(250, 550, hall, 100), true);
  assert.equal(isPointInPad(350, 350, hall, 100), false);
  assert.deepEqual(getPadCenterPx(pad, 100), { x: 300, y: 400 });

  assert.equal(isPointInPad(200, 300, pad, 100), true);
  assert.equal(isPointInPad(399, 499, pad, 100), true);
  assert.equal(isPointInPad(400, 400, pad, 100), false);
  assert.equal(isPointInPad(199, 300, pad, 100), false);

  const token = { x: 0, y: 0, width: 1, height: 1 };
  assert.equal(isTokenCenterOnPad(token, pad, 100), false);
  assert.equal(isTokenCenterOnPad(token, pad, 100, { xOverride: 200, yOverride: 300 }), true);
  assert.equal(isTokenCenterOnPad(token, pad, 100, { xOverride: 300, yOverride: 400 }), true);
  assert.equal(isTokenCenterOnPad(token, pad, 100, { xOverride: 400, yOverride: 400 }), false);
}

// --- Destination placement & multi-token fan-out ---
{
  const pad1 = normalizeTeleportPad({ id: "d1", gx: 5, gy: 5, size: 1 });
  const medium = { width: 1, height: 1 };
  assert.deepEqual(computeDestinationTokenPosition(medium, pad1, 100), { x: 500, y: 500 });
  // Second token fans out to adjacent square
  assert.deepEqual(computeDestinationTokenPosition(medium, pad1, 100, { slotIndex: 1 }), { x: 600, y: 500 });
  assert.deepEqual(computeDestinationTokenPosition(medium, pad1, 100, { slotIndex: 2 }), { x: 500, y: 600 });

  // Multi-square pad fills interior squares for additional tokens
  const pad2 = normalizeTeleportPad({ id: "d2", gx: 10, gy: 10, size: 2 });
  assert.deepEqual(computeDestinationTokenPosition(medium, pad2, 100, { slotIndex: 0 }), { x: 1100, y: 1100 });
  assert.deepEqual(computeDestinationTokenPosition(medium, pad2, 100, { slotIndex: 0, snap: false }), { x: 1050, y: 1050 });
  assert.deepEqual(computeDestinationTokenPosition(medium, pad2, 100, { slotIndex: 1 }), { x: 1100, y: 1000 });

  // Large (2x2) token centered on a 2x2 pad
  const large = { width: 2, height: 2 };
  assert.deepEqual(computeDestinationTokenPosition(large, pad2, 100), { x: 1000, y: 1000 });
}

// --- Same-size relative arrival ---
{
  const source = normalizeTeleportPad({ id: "s", gx: 2, gy: 3, size: 3, targetSceneId: "s1", targetPadId: "d" });
  const dest = normalizeTeleportPad({ id: "d", gx: 10, gy: 8, size: 3 });
  assert.equal(padsUseRelativeArrival(source, dest), true);
  assert.equal(padsUseRelativeArrival(source, normalizeTeleportPad({ id: "d2", size: 2 })), false);

  // Entering the northwest square of a 3x3 pad arrives on the matching dest square.
  const nw = { x: 200, y: 300, width: 1, height: 1 };
  assert.deepEqual(
    computeDestinationTokenPosition(nw, dest, 100, { sourcePad: source, sourceGridSize: 100 }),
    { x: 1000, y: 800 },
  );

  // Entering the southeast square keeps that same relative square.
  const se = { x: 400, y: 500, width: 1, height: 1 };
  assert.deepEqual(
    computeDestinationTokenPosition(se, dest, 100, { sourcePad: source, sourceGridSize: 100 }),
    { x: 1200, y: 1000 },
  );

  // A token that is not standing on the source pad still arrives at the dest center.
  const elsewhere = { x: 0, y: 0, width: 1, height: 1 };
  assert.deepEqual(
    computeDestinationTokenPosition(elsewhere, dest, 100, { sourcePad: source, sourceGridSize: 100 }),
    computeDestinationTokenPosition(elsewhere, dest, 100),
  );

  // Different pad sizes keep the old centered arrival.
  const smallDest = normalizeTeleportPad({ id: "d3", gx: 10, gy: 8, size: 1 });
  assert.deepEqual(
    computeDestinationTokenPosition(se, smallDest, 100, { sourcePad: source, sourceGridSize: 100 }),
    { x: 1000, y: 800 },
  );

  // Different scene grid sizes scale the relative offset in squares.
  assert.deepEqual(
    computeDestinationTokenPosition(se, dest, 50, { sourcePad: source, sourceGridSize: 100 }),
    { x: 600, y: 500 },
  );

  // Same-size 2x2 pads keep a 2x2 token's top-left offset.
  const src2 = normalizeTeleportPad({ id: "s2", gx: 0, gy: 0, size: 2 });
  const dst2 = normalizeTeleportPad({ id: "d4", gx: 4, gy: 4, size: 2 });
  const largeOnPad = { x: 0, y: 0, width: 2, height: 2 };
  assert.deepEqual(
    computeDestinationTokenPosition(largeOnPad, dst2, 100, { sourcePad: src2 }),
    { x: 400, y: 400 },
  );

  // Same 1x3 hallway pads keep the entered square, including the far end.
  const srcHall = normalizeTeleportPad({ id: "sh", gx: 1, gy: 1, gw: 1, gh: 3 });
  const dstHall = normalizeTeleportPad({ id: "dh", gx: 8, gy: 4, gw: 1, gh: 3 });
  assert.equal(padsUseRelativeArrival(srcHall, dstHall), true);
  assert.equal(padsUseRelativeArrival(srcHall, normalizeTeleportPad({ id: "wide", gw: 3, gh: 1 })), false);
  const hallEnd = { x: 100, y: 300, width: 1, height: 1 };
  assert.deepEqual(
    computeDestinationTokenPosition(hallEnd, dstHall, 100, { sourcePad: srcHall }),
    { x: 800, y: 600 },
  );
}

// --- Status colors & labels ---
{
  const unlinked = normalizeTeleportPad({ id: "u" });
  assert.equal(getPadStatusColor(unlinked, "s1").status, "unlinked");
  assert.equal(getPadStatusColor(unlinked, "s1").css, DEFAULT_PAD_COLORS.unlinked);

  const locked = normalizeTeleportPad({ id: "l", locked: true, targetSceneId: "s2", targetPadId: "x" });
  assert.equal(getPadStatusColor(locked, "s1").status, "locked");

  const same = normalizeTeleportPad({ id: "s", targetSceneId: "s1", targetPadId: "x" });
  assert.equal(getPadStatusColor(same, "s1").status, "same-scene");
  assert.equal(getPadStatusColor(same, "s1").css, DEFAULT_PAD_COLORS.sameScene);

  const cross = normalizeTeleportPad({ id: "c", targetSceneId: "s2", targetPadId: "x" });
  assert.equal(getPadStatusColor(cross, "s1").status, "cross-scene");
  assert.equal(getPadStatusColor(cross, "s1").css, DEFAULT_PAD_COLORS.crossScene);

  const custom = normalizeTeleportPad({ id: "k", targetSceneId: "s2", targetPadId: "x", color: "#00ff00" });
  assert.equal(getPadStatusColor(custom, "s1").css, "#00ff00");

  assert.equal(getPadDisplayLabel(unlinked, { isGM: true }), "Teleport Pad (Unlinked)");
  assert.equal(getPadDisplayLabel(unlinked, { isGM: false }), "Teleport Pad");
  assert.equal(getPadDisplayLabel(locked, { isGM: false }), "Teleport Pad (Locked)");
  assert.equal(
    getPadDisplayLabel(cross, { destSceneName: "Tavern 2F", destPadName: "Landing", isSameScene: false }),
    "Teleport Pad\n→ Tavern 2F",
  );
  assert.equal(
    getPadDisplayLabel(same, { destSceneName: "Tavern 1F", destPadName: "Cellar", isSameScene: true }),
    "Teleport Pad\n→ Cellar",
  );
}

// --- Destination resolution ---
{
  const scenes = new Map([
    ["s2", { id: "s2", name: "Dungeon", flags: { "cts-dnd-35": { teleportPads: [{ id: "p2", name: "Entry" }] } } }],
  ]);
  const pad = normalizeTeleportPad({ id: "p1", targetSceneId: "s2", targetPadId: "p2" });
  const resolved = resolvePadDestination(pad, scenes);
  assert.equal(resolved?.scene.id, "s2");
  assert.equal(resolved?.pad.id, "p2");

  const broken = normalizeTeleportPad({ id: "p1", targetSceneId: "s2", targetPadId: "missing" });
  assert.equal(resolvePadDestination(broken, scenes), null);
}

// --- Cooldown keys & expiration ---
{
  const linked = { id: "t1", actorLink: true, actorId: "a1" };
  const unlinked = { id: "t2", actorLink: false, actorId: "a2" };
  assert.equal(getTeleportCooldownKey(linked), "actor:a1");
  assert.equal(getTeleportCooldownKey(unlinked), "token:t2");

  const map = new Map();
  recordCooldown(map, "actor:a1", 1000, 1500);
  assert.equal(isCooldownActive(map, "actor:a1", 2000, 1500), true);
  assert.equal(isCooldownActive(map, "actor:a1", 2500, 1500), false);
  // Recording a new entry prunes expired ones
  recordCooldown(map, "token:t2", 3000, 1500);
  assert.equal(map.has("actor:a1"), false);
  assert.equal(map.has("token:t2"), true);
}

// --- Owning player pull resolution ---
{
  const gm = { id: "gm", isGM: true, active: true };
  const p1 = { id: "p1", isGM: false, active: true };
  const p2 = { id: "p2", isGM: false, active: true };
  const offline = { id: "p3", isGM: false, active: false };
  const token = {
    actor: { ownership: { p1: 3, p2: 2, p3: 3 } },
  };
  assert.deepEqual(resolveOwningPlayerIds(token, [gm, p1, p2, offline]), ["p1"]);
  assert.deepEqual(
    resolveOwningPlayerIds(token, [gm, p1, p2, offline], { triggeringUserId: "p2" }).sort(),
    ["p1", "p2"],
  );
  // GM is never pulled via owning player list
  assert.deepEqual(resolveOwningPlayerIds(token, [gm], { triggeringUserId: "gm" }), []);
}

// --- Transferred token payload & Foundry v14 Scene Levels ---
{
  const orig = {
    _id: "oldId",
    _regions: ["reg1"],
    _movementHistory: [{ x: 0, y: 0 }],
    _stats: { coreVersion: "14.360" },
    name: "Hero",
    x: 100,
    y: 200,
    width: 1,
    level: "sourceLevelId",
    elevation: 25,
    delta: { name: "Hero" },
  };
  const built = buildTransferredTokenData(orig, { x: 500, y: 700 }, { levelId: "destLevelId", elevation: 0 });
  assert.equal(built._id, undefined);
  assert.equal(built._regions, undefined);
  assert.equal(built._movementHistory, undefined);
  assert.equal(built._stats, undefined);
  assert.equal(built.level, "destLevelId");
  assert.equal(built.elevation, 0);
  assert.equal(built.x, 500);
  assert.equal(built.y, 700);
  assert.equal(orig._id, "oldId"); // does not mutate source
  assert.equal(orig.level, "sourceLevelId");

  // Without a destination levelId, stale level is stripped rather than copied
  const noLevel = buildTransferredTokenData(orig, { x: 10, y: 20 });
  assert.equal(noLevel.level, undefined);

  const lvl0 = { id: "l0", elevation: { bottom: 0, top: 10 } };
  const lvl1 = { id: "l1", elevation: { bottom: 10, top: 20 } };
  const levelsMap = new Map([["l0", lvl0], ["l1", lvl1]]);
  const scene = { initialLevel: lvl0, firstLevel: lvl0, levels: levelsMap };

  assert.equal(resolveSceneLevel(scene, "l1").id, "l1");
  assert.equal(resolveSceneLevel(scene, "missing").id, "l0");
  assert.equal(resolveSceneLevel(scene, "").id, "l0");
  assert.equal(resolveSceneLevel({ levels: levelsMap }).id, "l0");
  assert.equal(resolveSceneLevel({}).id, "");

  assert.equal(resolveDestinationElevation(5, lvl0), 5);
  assert.equal(resolveDestinationElevation(25, lvl0), 0);
  assert.equal(resolveDestinationElevation(0, lvl1), 10);
  assert.equal(resolveDestinationElevation(15, lvl1), 15);

  const padL0 = normalizeTeleportPad({ id: "p", levelId: "l0" });
  const padLegacy = normalizeTeleportPad({ id: "q" });
  assert.equal(isPadOnLevel(padL0, "l0"), true);
  assert.equal(isPadOnLevel(padL0, "l1"), false);
  assert.equal(isPadOnLevel(padLegacy, "l1"), true);
}

// --- Trigger validation ---
{
  const gm = { isGM: true };
  const player = { isGM: false };

  const locked = normalizeTeleportPad({ id: "p", locked: true });
  assert.equal(validatePadTriggerForUser(locked, player, { mode: "auto", hasDestination: true }).allowed, false);
  assert.equal(validatePadTriggerForUser(locked, gm, { mode: "auto", hasDestination: true }).allowed, true);

  const hidden = normalizeTeleportPad({ id: "p", hidden: true, trigger: "both" });
  assert.equal(validatePadTriggerForUser(hidden, player, { mode: "click", hasDestination: true }).allowed, false);
  // Hidden pads still auto-trigger (useful for secret traps/portals)
  assert.equal(validatePadTriggerForUser(hidden, player, { mode: "auto", hasDestination: true }).allowed, true);

  const clickOnly = normalizeTeleportPad({ id: "p", trigger: "click" });
  assert.equal(validatePadTriggerForUser(clickOnly, player, { mode: "auto", hasDestination: true }).allowed, false);
  assert.equal(validatePadTriggerForUser(clickOnly, player, { mode: "click", hasDestination: true }).allowed, true);

  const autoOnly = normalizeTeleportPad({ id: "p", trigger: "auto" });
  assert.equal(validatePadTriggerForUser(autoOnly, player, { mode: "click", hasDestination: true }).allowed, false);
  assert.equal(validatePadTriggerForUser(autoOnly, gm, { mode: "click", hasDestination: true }).allowed, true);

  assert.equal(validatePadTriggerForUser(autoOnly, gm, { mode: "auto", hasDestination: false }).allowed, false);
}

// --- Pairing & unlinking ---
{
  const s1 = [{ id: "a", name: "A" }];
  const s2 = [{ id: "b", name: "B" }];
  const twoWay = pairPadsPatch(s1, "s1", "a", s2, "s2", "b");
  assert.equal(twoWay.sameScene, false);
  assert.equal(twoWay.sourcePads[0].targetSceneId, "s2");
  assert.equal(twoWay.sourcePads[0].targetPadId, "b");
  assert.equal(twoWay.targetPads[0].targetSceneId, "s1");
  assert.equal(twoWay.targetPads[0].targetPadId, "a");

  const oneWay = pairPadsPatch(s1, "s1", "a", s2, "s2", "b", { oneWay: true });
  assert.equal(oneWay.sourcePads[0].targetPadId, "b");
  assert.equal(oneWay.sourcePads[0].oneWay, true);
  assert.equal(oneWay.targetPads[0].targetPadId, "");

  const same = pairPadsPatch([{ id: "x" }, { id: "y" }], "s1", "x", null, "s1", "y");
  assert.equal(same.sameScene, true);
  assert.equal(same.sourcePads[0].targetPadId, "y");
  assert.equal(same.sourcePads[1].targetPadId, "x");

  // Self-pairing is rejected
  assert.equal(pairPadsPatch([{ id: "x" }], "s1", "x", null, "s1", "x"), null);

  // Unlinking removes dangling references only
  const unlinked = unlinkReferencesToPad(
    [
      { id: "p1", targetSceneId: "s1", targetPadId: "a" },
      { id: "p2", targetSceneId: "s1", targetPadId: "other" },
    ],
    "s1",
    "a",
  );
  assert.equal(unlinked.changed, true);
  assert.equal(unlinked.pads[0].targetPadId, "");
  assert.equal(unlinked.pads[1].targetPadId, "other");
}

// --- Local focus routing (avoid duplicate Scene#view during pullUsers / canvas load) ---
{
  // Non-GM cross-scene pull with different level IDs must defer to GM's Scene#pullUsers
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: true,
      isGM: false,
      canvasLoading: false,
    }),
    "defer",
  );
  // Once pulled onto the destination scene, a mismatched level (e.g. pullToScene fallback) switches cleanly
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s2",
      currentLevelId: "l_default",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: false,
      isGM: false,
      canvasLoading: false,
    }),
    "view",
  );
  // Same-scene level change calls view when idle, defers while loading
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s1",
      targetLevelId: "l2",
      pullScene: false,
      isGM: false,
      canvasLoading: false,
    }),
    "view",
  );
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s1",
      targetLevelId: "l2",
      pullScene: false,
      isGM: false,
      canvasLoading: true,
    }),
    "defer",
  );
  // Different scene without pullScene leaves the player where they are
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: false,
      isGM: false,
      canvasLoading: false,
    }),
    "ignore",
  );
  // GM calls view when idle, defers when canvas is already loading
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: true,
      isGM: true,
      canvasLoading: false,
    }),
    "view",
  );
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s1",
      currentLevelId: "l1",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: true,
      isGM: true,
      canvasLoading: true,
    }),
    "defer",
  );
  // Already on target scene and level: pan when ready, defer while still loading
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s2",
      currentLevelId: "l2",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: true,
      isGM: false,
      canvasLoading: false,
    }),
    "pan",
  );
  assert.equal(
    resolveLocalFocusAction({
      currentSceneId: "s2",
      currentLevelId: "l2",
      targetSceneId: "s2",
      targetLevelId: "l2",
      pullScene: true,
      isGM: false,
      canvasLoading: true,
    }),
    "defer",
  );
  // Missing target scene is ignored
  assert.equal(resolveLocalFocusAction({ currentSceneId: "s1" }), "ignore");
}

console.log("teleport-pads tests passed");
