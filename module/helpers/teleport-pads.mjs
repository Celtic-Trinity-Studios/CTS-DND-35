/**
 * Pure data, geometry, pairing, and validation helpers for Teleport Pads.
 * No Foundry globals required so these can be unit-tested directly in Node.
 */

export const TELEPORT_FLAG_SCOPE = "cts-dnd-35";
export const TELEPORT_FLAG_KEY = "teleportPads";
export const TELEPORT_SOCKET_NAME = "system.cts-dnd-35";
export const TELEPORT_COOLDOWN_MS = 1500;

export const TELEPORT_TRIGGERS = Object.freeze(["auto", "click", "both"]);
export const PAD_MIN_SQUARES = 1;
export const PAD_MAX_SQUARES = 20;

export const DEFAULT_PAD_COLORS = Object.freeze({
  crossScene: "#38bdf8",
  sameScene: "#a78bfa",
  unlinked: "#f59e0b",
  locked: "#94a3b8",
});

const HEX_COLOR_RE = /^#([0-9a-f]{6})$/i;

/**
 * Clamp an integer to [min, max].
 */
function clampInt(value, min, max, fallback) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * Sanitize a `#rrggbb` color string, returning `""` if blank or invalid.
 */
export function sanitizeHexColor(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  return HEX_COLOR_RE.test(raw) ? raw.toLowerCase() : "";
}

/**
 * Convert a `#rrggbb` CSS color string into a 24-bit integer for PIXI.
 */
export function hexCssToNumber(css, fallback = 0x38bdf8) {
  const clean = sanitizeHexColor(css);
  if (!clean) return fallback;
  return parseInt(clean.slice(1), 16);
}

/**
 * Normalize a raw teleport pad record into a canonical, serializable shape.
 * @param {object} raw
 * @param {object} [opts]
 * @param {string} [opts.fallbackId]
 * @returns {object}
 */
export function normalizeTeleportPad(raw = {}, { fallbackId = "" } = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const id = String(src.id || fallbackId || "").trim();
  const triggerRaw = String(src.trigger || "auto").toLowerCase();
  const trigger = TELEPORT_TRIGGERS.includes(triggerRaw) ? triggerRaw : "auto";
  const targetSceneId = String(src.targetSceneId || "").trim();
  const targetPadId = targetSceneId ? String(src.targetPadId || "").trim() : "";
  const fallbackSize = clampInt(src.size, PAD_MIN_SQUARES, PAD_MAX_SQUARES, 1);
  const gw = clampInt(src.gw ?? fallbackSize, PAD_MIN_SQUARES, PAD_MAX_SQUARES, fallbackSize);
  const gh = clampInt(src.gh ?? fallbackSize, PAD_MIN_SQUARES, PAD_MAX_SQUARES, fallbackSize);

  return {
    id,
    name: String(src.name || "Teleport Pad").trim() || "Teleport Pad",
    gx: clampInt(src.gx, -100000, 100000, 0),
    gy: clampInt(src.gy, -100000, 100000, 0),
    gw,
    gh,
    size: Math.max(gw, gh),
    levelId: String(src.levelId || "").trim(),
    targetSceneId: targetPadId ? targetSceneId : "",
    targetPadId,
    trigger,
    oneWay: Boolean(src.oneWay),
    locked: Boolean(src.locked),
    hidden: Boolean(src.hidden),
    confirm: Boolean(src.confirm),
    pullUsers: src.pullUsers === undefined ? true : Boolean(src.pullUsers),
    snap: src.snap === undefined ? true : Boolean(src.snap),
    color: sanitizeHexColor(src.color),
  };
}

/**
 * Normalize an array of pad records, dropping entries without an ID.
 */
export function normalizeTeleportPadList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of rawList) {
    const pad = normalizeTeleportPad(entry);
    if (!pad.id || seen.has(pad.id)) continue;
    seen.add(pad.id);
    out.push(pad);
  }
  return out;
}

/**
 * Return a pad's width and height in grid squares.
 * Legacy square pads stored only `size`; rectangular pads store `gw`/`gh`.
 */
export function getPadGridSize(pad) {
  const fallbackSize = clampInt(pad?.size, PAD_MIN_SQUARES, PAD_MAX_SQUARES, 1);
  return {
    gw: clampInt(pad?.gw ?? fallbackSize, PAD_MIN_SQUARES, PAD_MAX_SQUARES, fallbackSize),
    gh: clampInt(pad?.gh ?? fallbackSize, PAD_MIN_SQUARES, PAD_MAX_SQUARES, fallbackSize),
  };
}

/**
 * Build a grid-aligned pad rectangle from two corner squares, including
 * drags that run right-to-left or bottom-to-top.
 */
export function padRectFromSquares(startSq, endSq, maxSquares = PAD_MAX_SQUARES) {
  const ax = Math.floor(Number(startSq?.gx) || 0);
  const ay = Math.floor(Number(startSq?.gy) || 0);
  const bx = Math.floor(Number(endSq?.gx ?? startSq?.gx) || 0);
  const by = Math.floor(Number(endSq?.gy ?? startSq?.gy) || 0);
  const max = clampInt(maxSquares, PAD_MIN_SQUARES, PAD_MAX_SQUARES, PAD_MAX_SQUARES);
  const rawW = Math.abs(bx - ax) + 1;
  const rawH = Math.abs(by - ay) + 1;
  const gw = Math.min(max, rawW);
  const gh = Math.min(max, rawH);
  const gx = rawW > max ? (bx >= ax ? ax : ax - max + 1) : Math.min(ax, bx);
  const gy = rawH > max ? (by >= ay ? ay : ay - max + 1) : Math.min(ay, by);
  return { gx, gy, gw, gh, size: Math.max(gw, gh) };
}

/**
 * Return the pixel bounding box of a pad on a square grid.
 */
export function getPadBoundsPx(pad, gridSize = 100) {
  const gs = Math.max(10, Number(gridSize) || 100);
  const { gw, gh } = getPadGridSize(pad);
  return {
    x: Number(pad?.gx || 0) * gs,
    y: Number(pad?.gy || 0) * gs,
    width: gw * gs,
    height: gh * gs,
  };
}

/**
 * Return the pixel center of a pad on a square grid.
 */
export function getPadCenterPx(pad, gridSize = 100) {
  const b = getPadBoundsPx(pad, gridSize);
  return {
    x: b.x + b.width / 2,
    y: b.y + b.height / 2,
  };
}

/**
 * Return true if canvas pixel point `(px, py)` lies inside `pad`.
 */
export function isPointInPad(px, py, pad, gridSize = 100) {
  const x = Number(px);
  const y = Number(py);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !pad) return false;
  const b = getPadBoundsPx(pad, gridSize);
  return x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height;
}

/**
 * Return the pixel center of a token (using optional overridden `x`/`y` from an update delta).
 */
export function getTokenCenterPx(tokenDoc, gridSize = 100, { xOverride, yOverride } = {}) {
  const gs = Math.max(10, Number(gridSize) || 100);
  const x = Number(xOverride !== undefined ? xOverride : tokenDoc?.x ?? 0);
  const y = Number(yOverride !== undefined ? yOverride : tokenDoc?.y ?? 0);
  const w = Math.max(0.5, Number(tokenDoc?.width) || 1);
  const h = Math.max(0.5, Number(tokenDoc?.height) || w);
  return {
    x: x + (w * gs) / 2,
    y: y + (h * gs) / 2,
  };
}

/**
 * Return true if a token's center point lies inside `pad`.
 */
export function isTokenCenterOnPad(tokenDoc, pad, gridSize = 100, overrides = {}) {
  if (!tokenDoc || !pad) return false;
  const center = getTokenCenterPx(tokenDoc, gridSize, overrides);
  return isPointInPad(center.x, center.y, pad, gridSize);
}

/**
 * Return true when linked pads have the same width and height, so arrival can
 * keep the token's position relative to the pad it entered.
 */
export function padsUseRelativeArrival(sourcePad, destPad) {
  if (!sourcePad || !destPad) return false;
  const source = getPadGridSize(sourcePad);
  const dest = getPadGridSize(destPad);
  return source.gw === dest.gw && source.gh === dest.gh;
}

function snapTokenCoord(value, gridSize, snap) {
  if (snap) return Math.round(value / gridSize) * gridSize;
  return Math.round(value);
}

function applyArrivalFanOut(targetX, targetY, destPad, destGridSize, slotIndex) {
  const idx = Math.max(0, Math.floor(Number(slotIndex) || 0));
  if (idx <= 0) return { x: targetX, y: targetY };

  const gs = destGridSize;
  const { gw, gh } = getPadGridSize(destPad);
  if (gw > 1 || gh > 1) {
    // Fill interior grid squares of the pad first before spiraling outward.
    const interior = [];
    for (let dy = 0; dy < gh; dy++) {
      for (let dx = 0; dx < gw; dx++) {
        interior.push({ dx, dy });
      }
    }
    const cell = interior[idx % interior.length];
    return {
      x: (Number(destPad?.gx || 0) + cell.dx) * gs,
      y: (Number(destPad?.gy || 0) + cell.dy) * gs,
    };
  }

  // Deterministic ring offsets around the 1x1 pad (E, S, W, N, NE, SE, SW, NW).
  const offsets = [
    [0, 0],
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const [ox, oy] = offsets[idx % offsets.length];
  const ring = Math.floor(idx / offsets.length) + (idx >= offsets.length ? 1 : 0);
  const scale = Math.max(1, ring);
  return {
    x: targetX + ox * gs * scale,
    y: targetY + oy * gs * scale,
  };
}

/**
 * Compute the top-left `{ x, y }` coordinates for placing `tokenDoc` onto `destPad`.
 * When `sourcePad` is the same size and the token is standing on it, the token
 * keeps the same relative square / offset on the destination pad.
 * Otherwise tokens arrive at the destination center, and simultaneous arrivals
 * fan out via `slotIndex`.
 */
export function computeDestinationTokenPosition(
  tokenDoc,
  destPad,
  destGridSize = 100,
  {
    snap = true,
    slotIndex = 0,
    sourcePad = null,
    sourceGridSize = destGridSize,
    xOverride,
    yOverride,
  } = {},
) {
  const gs = Math.max(10, Number(destGridSize) || 100);
  const sourceGs = Math.max(10, Number(sourceGridSize) || gs);
  const tokenX = Number(xOverride !== undefined ? xOverride : tokenDoc?.x ?? 0);
  const tokenY = Number(yOverride !== undefined ? yOverride : tokenDoc?.y ?? 0);
  const idx = Math.max(0, Math.floor(Number(slotIndex) || 0));

  const useRelative = padsUseRelativeArrival(sourcePad, destPad)
    && isTokenCenterOnPad(tokenDoc, sourcePad, sourceGs, { xOverride: tokenX, yOverride: tokenY });

  let targetX;
  let targetY;
  if (useRelative) {
    const srcBounds = getPadBoundsPx(sourcePad, sourceGs);
    const dstBounds = getPadBoundsPx(destPad, gs);
    const scaleX = srcBounds.width ? dstBounds.width / srcBounds.width : 1;
    const scaleY = srcBounds.height ? dstBounds.height / srcBounds.height : 1;
    targetX = dstBounds.x + (tokenX - srcBounds.x) * scaleX;
    targetY = dstBounds.y + (tokenY - srcBounds.y) * scaleY;
    // 1x1 pads still fan extra simultaneous arrivals so a group does not stack.
    const destSize = getPadGridSize(destPad);
    if (idx > 0 && destSize.gw <= 1 && destSize.gh <= 1) {
      const fanned = applyArrivalFanOut(targetX, targetY, destPad, gs, idx);
      targetX = fanned.x;
      targetY = fanned.y;
    }
  } else {
    const w = Math.max(0.5, Number(tokenDoc?.width) || 1);
    const h = Math.max(0.5, Number(tokenDoc?.height) || w);
    const tokenW = w * gs;
    const tokenH = h * gs;
    const center = getPadCenterPx(destPad, gs);
    targetX = center.x - tokenW / 2;
    targetY = center.y - tokenH / 2;
    const fanned = applyArrivalFanOut(targetX, targetY, destPad, gs, idx);
    targetX = fanned.x;
    targetY = fanned.y;
  }

  return {
    x: snapTokenCoord(targetX, gs, snap),
    y: snapTokenCoord(targetY, gs, snap),
  };
}

/**
 * Determine status and display color for a pad.
 */
export function getPadStatusColor(pad, sourceSceneId = "") {
  if (!pad) {
    return {
      status: "unlinked",
      css: DEFAULT_PAD_COLORS.unlinked,
      hex: hexCssToNumber(DEFAULT_PAD_COLORS.unlinked, 0xf59e0b),
    };
  }
  if (pad.locked) {
    return {
      status: "locked",
      css: DEFAULT_PAD_COLORS.locked,
      hex: hexCssToNumber(DEFAULT_PAD_COLORS.locked, 0x94a3b8),
    };
  }
  const hasTarget = Boolean(pad.targetSceneId && pad.targetPadId);
  if (!hasTarget) {
    return {
      status: "unlinked",
      css: DEFAULT_PAD_COLORS.unlinked,
      hex: hexCssToNumber(DEFAULT_PAD_COLORS.unlinked, 0xf59e0b),
    };
  }
  const isCrossScene = Boolean(sourceSceneId && pad.targetSceneId !== sourceSceneId);
  const status = isCrossScene ? "cross-scene" : "same-scene";
  const defaultCss = isCrossScene ? DEFAULT_PAD_COLORS.crossScene : DEFAULT_PAD_COLORS.sameScene;
  const css = sanitizeHexColor(pad.color) || defaultCss;
  return {
    status,
    css,
    hex: hexCssToNumber(css),
  };
}

/**
 * Resolve a pad's destination from a scene lookup map/collection.
 * Accepts either a `Map<id, scene>` or an object with `.get(id)` (like `game.scenes`).
 */
export function resolvePadDestination(pad, scenes, getPadsForScene) {
  if (!pad?.targetSceneId || !pad?.targetPadId || !scenes) return null;
  const destScene = typeof scenes.get === "function" ? scenes.get(pad.targetSceneId) : scenes[pad.targetSceneId];
  if (!destScene) return null;
  const pads = typeof getPadsForScene === "function"
    ? getPadsForScene(destScene)
    : normalizeTeleportPadList(destScene.flags?.[TELEPORT_FLAG_SCOPE]?.[TELEPORT_FLAG_KEY]);
  const destPad = pads.find((p) => p.id === pad.targetPadId) || null;
  if (!destPad) return null;
  return { scene: destScene, pad: destPad };
}

/**
 * Build a readable caption for a pad on the canvas.
 */
export function getPadDisplayLabel(pad, { destSceneName = "", destPadName = "", isSameScene = false, isGM = false } = {}) {
  if (!pad) return "";
  const title = pad.name || "Teleport Pad";
  if (pad.locked) return `${title} (Locked)`;
  if (!pad.targetSceneId || !pad.targetPadId) return isGM ? `${title} (Unlinked)` : title;
  if (destSceneName && !isSameScene) {
    return destPadName && destPadName !== title ? `${title}\n→ ${destSceneName}` : `${title}\n→ ${destSceneName}`;
  }
  if (isSameScene && destPadName && destPadName !== title) {
    return `${title}\n→ ${destPadName}`;
  }
  return title;
}

/**
 * Return a stable cooldown key for a token.
 * Linked-actor tokens use their `actorId` so crossing scenes (which creates a new token `_id`)
 * still suppresses immediate bounce-back on a two-way destination pad.
 */
export function getTeleportCooldownKey(tokenDoc) {
  if (!tokenDoc) return "";
  const actorLink = Boolean(tokenDoc.actorLink);
  const actorId = String(tokenDoc.actorId || tokenDoc.actor?.id || "").trim();
  if (actorLink && actorId) return `actor:${actorId}`;
  const tokenId = String(tokenDoc.id || tokenDoc._id || "").trim();
  return tokenId ? `token:${tokenId}` : "";
}

/**
 * Check whether `key` is currently inside the teleport cooldown window.
 */
export function isCooldownActive(cooldownMap, key, now = Date.now(), cooldownMs = TELEPORT_COOLDOWN_MS) {
  if (!cooldownMap || !key) return false;
  const ts = cooldownMap.get(key);
  if (typeof ts !== "number") return false;
  return now - ts < cooldownMs;
}

/**
 * Record a teleport cooldown entry and prune expired entries.
 */
export function recordCooldown(cooldownMap, key, now = Date.now(), cooldownMs = TELEPORT_COOLDOWN_MS) {
  if (!cooldownMap || !key) return;
  for (const [k, ts] of cooldownMap.entries()) {
    if (now - ts >= cooldownMs) cooldownMap.delete(k);
  }
  cooldownMap.set(key, now);
}

/**
 * Return non-GM user IDs who should be pulled to the destination scene when `tokenDoc` teleports.
 */
export function resolveOwningPlayerIds(tokenDoc, users, { triggeringUserId = "" } = {}) {
  const ids = new Set();
  const userList = Array.isArray(users) ? users : Array.from(users ?? []);
  const actor = tokenDoc?.actor ?? null;

  for (const user of userList) {
    if (!user || user.isGM || !user.id) continue;
    if (user.active === false) continue;
    if (triggeringUserId && user.id === triggeringUserId) {
      ids.add(user.id);
      continue;
    }
    if (actor) {
      if (typeof actor.testUserPermission === "function") {
        if (actor.testUserPermission(user, "OWNER")) ids.add(user.id);
      } else if (Number(actor.ownership?.[user.id] ?? 0) >= 3) {
        ids.add(user.id);
      }
    }
  }
  return Array.from(ids);
}

/**
 * Resolve a Foundry v14 Scene Level (id + document) for `scene`.
 * Prefers `preferredLevelId` when it exists on `scene`, otherwise falls back to
 * `scene.initialLevel`, `scene.firstLevel`, or the first entry in `scene.levels`.
 * Returns `{ id: "", level: null }` for scenes without levels.
 */
export function resolveSceneLevel(scene, preferredLevelId = "") {
  if (!scene) return { id: "", level: null };
  const levels = scene.levels;
  const getById = (id) => {
    const clean = String(id || "").trim();
    if (!clean || !levels) return null;
    if (typeof levels.get === "function") return levels.get(clean) || null;
    if (Array.isArray(levels)) return levels.find((l) => (l?.id ?? l?._id) === clean) || null;
    return null;
  };
  const idOf = (entry) => {
    if (!entry) return "";
    if (typeof entry === "string") return entry.trim();
    return String(entry.id ?? entry._id ?? "").trim();
  };

  if (preferredLevelId) {
    const preferred = getById(preferredLevelId);
    if (preferred) return { id: idOf(preferred), level: preferred };
  }

  const initialId = idOf(scene.initialLevel);
  if (initialId) {
    const found = getById(initialId) || (typeof scene.initialLevel === "object" ? scene.initialLevel : null);
    if (found) return { id: initialId, level: found };
  }

  const firstId = idOf(scene.firstLevel);
  if (firstId) {
    const found = getById(firstId) || (typeof scene.firstLevel === "object" ? scene.firstLevel : null);
    if (found) return { id: firstId, level: found };
  }

  if (levels) {
    const list = Array.isArray(levels.contents)
      ? levels.contents
      : Array.isArray(levels)
        ? levels
        : Array.from(levels.values?.() ?? []);
    if (list.length) {
      const first = list[0];
      return { id: idOf(first), level: first };
    }
  }

  return { id: "", level: null };
}

/**
 * Ensure a token's elevation falls within `destLevel.elevation` (`{ bottom, top }`),
 * returning the level's `bottom` if outside or unset.
 */
export function resolveDestinationElevation(currentElevation, destLevel) {
  const cur = Number(currentElevation);
  const bottom = Number(destLevel?.elevation?.bottom);
  const top = Number(destLevel?.elevation?.top);
  const hasBottom = Number.isFinite(bottom);
  const hasTop = Number.isFinite(top);

  if (Number.isFinite(cur)) {
    const aboveBottom = !hasBottom || cur >= bottom;
    const belowTop = !hasTop || cur < top || (hasBottom && top === bottom && cur === bottom);
    if (aboveBottom && belowTop) return cur;
  }
  return hasBottom ? bottom : 0;
}

/**
 * Return true if `pad` matches `activeLevelId` (legacy pads without `levelId` match any level).
 */
export function isPadOnLevel(pad, activeLevelId = "") {
  if (!pad) return false;
  if (!pad.levelId || !activeLevelId) return true;
  return pad.levelId === activeLevelId;
}

/**
 * Build a clean embedded Token creation payload from a serialized token object.
 * Strips scene-specific fields (`_id`, `_regions`, `_movementHistory`, `_stats`) and
 * assigns the destination scene's `level` and compatible `elevation` (Foundry v14).
 */
export function buildTransferredTokenData(tokenObject, destPos, { levelId = "", elevation } = {}) {
  const clone = structuredClone(tokenObject && typeof tokenObject === "object" ? tokenObject : {});
  delete clone._id;
  delete clone._regions;
  delete clone._movementHistory;
  delete clone._stats;
  clone.x = Number(destPos?.x ?? 0);
  clone.y = Number(destPos?.y ?? 0);

  const cleanLevelId = String(levelId || "").trim();
  if (cleanLevelId) {
    clone.level = cleanLevelId;
  } else {
    delete clone.level;
  }

  if (elevation !== undefined && Number.isFinite(Number(elevation))) {
    clone.elevation = Number(elevation);
  }
  return clone;
}

/**
 * Validate whether `user` may trigger `pad` in the given `mode` (`"auto"` or `"click"`).
 */
export function validatePadTriggerForUser(pad, user, { mode = "auto", hasDestination = true } = {}) {
  if (!pad) return { allowed: false, reason: "Pad not found." };
  if (!hasDestination) return { allowed: false, reason: "This teleport pad is not linked to a destination." };
  const isGM = Boolean(user?.isGM);
  if (pad.locked && !isGM) return { allowed: false, reason: "This teleport pad is locked." };
  if (pad.hidden && mode === "click" && !isGM) return { allowed: false, reason: "This teleport pad is hidden." };
  if (mode === "auto" && pad.trigger !== "auto" && pad.trigger !== "both") {
    return { allowed: false, reason: "This pad is click-to-activate." };
  }
  if (mode === "click" && pad.trigger !== "click" && pad.trigger !== "both" && !isGM) {
    return { allowed: false, reason: "Step onto this pad to activate it." };
  }
  return { allowed: true };
}

/**
 * Return updated pad arrays for linking `sourcePadId` on `sourceSceneId` to `targetPadId` on `targetSceneId`.
 * When `oneWay` is false, links `targetPadId` back to `sourcePadId` as well.
 * Handles both same-scene (`sourceSceneId === targetSceneId`) and cross-scene pairs.
 */
export function pairPadsPatch(sourcePads, sourceSceneId, sourcePadId, targetPads, targetSceneId, targetPadId, { oneWay = false } = {}) {
  if (!sourceSceneId || !sourcePadId || !targetSceneId || !targetPadId) return null;
  if (sourceSceneId === targetSceneId && sourcePadId === targetPadId) return null;

  const sameScene = sourceSceneId === targetSceneId;
  const nextSource = normalizeTeleportPadList(sourcePads).map((p) => ({ ...p }));
  const srcIdx = nextSource.findIndex((p) => p.id === sourcePadId);
  if (srcIdx === -1) return null;

  if (sameScene) {
    const dstIdx = nextSource.findIndex((p) => p.id === targetPadId);
    if (dstIdx === -1) return null;
    nextSource[srcIdx].targetSceneId = targetSceneId;
    nextSource[srcIdx].targetPadId = targetPadId;
    nextSource[srcIdx].oneWay = Boolean(oneWay);
    if (!oneWay) {
      nextSource[dstIdx].targetSceneId = sourceSceneId;
      nextSource[dstIdx].targetPadId = sourcePadId;
      nextSource[dstIdx].oneWay = false;
    }
    return { sameScene: true, sourcePads: nextSource, targetPads: nextSource };
  }

  const nextTarget = normalizeTeleportPadList(targetPads).map((p) => ({ ...p }));
  const dstIdx = nextTarget.findIndex((p) => p.id === targetPadId);
  if (dstIdx === -1) return null;

  nextSource[srcIdx].targetSceneId = targetSceneId;
  nextSource[srcIdx].targetPadId = targetPadId;
  nextSource[srcIdx].oneWay = Boolean(oneWay);

  if (!oneWay) {
    nextTarget[dstIdx].targetSceneId = sourceSceneId;
    nextTarget[dstIdx].targetPadId = sourcePadId;
    nextTarget[dstIdx].oneWay = false;
  }

  return { sameScene: false, sourcePads: nextSource, targetPads: nextTarget };
}

/**
 * Clear dangling `targetSceneId`/`targetPadId` links in `pads` that point to `(removedSceneId, removedPadId)`.
 */
export function unlinkReferencesToPad(pads, removedSceneId, removedPadId) {
  let changed = false;
  const next = normalizeTeleportPadList(pads).map((p) => {
    if (p.targetSceneId === removedSceneId && p.targetPadId === removedPadId) {
      changed = true;
      return { ...p, targetSceneId: "", targetPadId: "" };
    }
    return { ...p };
  });
  return { changed, pads: next };
}

/**
 * Decide how a client should respond to a teleport focus request.
 * Returns:
 * - `"pan"`: already on target scene/level and canvas is ready; pan & select immediately.
 * - `"view"`: queue pending focus and call `scene.view(...)` to switch scene or level.
 * - `"defer"`: queue pending focus and wait for `canvasReady` (e.g. a GM-initiated
 *   cross-scene `Scene#pullUsers` or an in-flight canvas load is already handling `scene.view`).
 * - `"ignore"`: on another scene with `pullScene` disabled; leave the user's view alone.
 */
export function resolveLocalFocusAction({
  currentSceneId = "",
  currentLevelId = "",
  targetSceneId = "",
  targetLevelId = "",
  pullScene = false,
  isGM = false,
  canvasLoading = false,
} = {}) {
  if (!targetSceneId) return "ignore";
  const onTargetScene = Boolean(currentSceneId) && currentSceneId === targetSceneId;
  const onTargetLevel = !targetLevelId || !currentLevelId || currentLevelId === targetLevelId;

  if (onTargetScene && onTargetLevel) {
    return canvasLoading ? "defer" : "pan";
  }
  if (!pullScene && !onTargetScene) {
    return "ignore";
  }
  if (canvasLoading) {
    return "defer";
  }
  // For non-GM cross-scene pulls, the GM already triggered Scene#pullUsers / pullToScene;
  // calling scene.view() again here races with that load and triggers Foundry's loading warning.
  if (isGM || (onTargetScene && !onTargetLevel)) {
    return "view";
  }
  return "defer";
}
