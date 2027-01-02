/**
 * Persistent spell area overlays for CTS 3.5e SRD.
 *
 * - Stores active persistent spell areas on the Scene (`flags["cts-dnd-35"].spellAreas`)
 *   so they persist across reloads and sync to all connected clients.
 * - Includes a GM socket bridge on `system.cts-dnd-35` so players can place and
 *   dismiss their own persistent spells without needing Scene edit permission.
 * - Draws each covered 5-ft grid square with school-tinted fill, subtle cell grid,
 *   crisp outer perimeter outline, and a readable name/duration label.
 *   Supports both PIXI v8 (Foundry v14) and PIXI v7.
 * - Provides `pickSpellSquare(...)` for interactive canvas targeting with a live
 *   preview of the exact covered squares, range indicator, and rotation.
 * - Automatically ticks down round-based durations at the start of the caster's turn.
 */

import {
  combatTickDuration,
  currentWorldTime,
  durationTiming,
  isActiveGm,
  syncDurationToWorldTime,
} from "../helpers/calendar.mjs";
import { isCombatantForAttacker } from "../helpers/combat-resolution.mjs";
import {
  computeCoveredSquares,
  computeSquarePerimeterEdges,
  formatRemainingDuration,
  getAreaTargetFilter,
  schoolColorHex,
  squareCentroid,
} from "../helpers/spell-area.mjs";

const FLAG_SCOPE = "cts-dnd-35";
const FLAG_KEY = "spellAreas";
const CONTAINER_NAME = "cts-spell-areas";
const PREVIEW_NAME = "cts-spell-area-preview";
const FLASH_NAME = "cts-spell-area-flash";
const SOCKET_NAME = "system.cts-dnd-35";

const pendingRequests = new Map();
let activePickerCancel = null;

function isPixiV8() {
  const major = Number(String(globalThis.PIXI?.VERSION ?? "").split(".")[0]);
  return Number.isFinite(major) && major >= 8;
}

function makeNonInteractive(displayObject) {
  if (!displayObject) return;
  if ("eventMode" in displayObject) displayObject.eventMode = "none";
  if ("interactive" in displayObject) displayObject.interactive = false;
  if ("interactiveChildren" in displayObject) displayObject.interactiveChildren = false;
}

function getOverlayParent() {
  return canvas?.interface ?? canvas?.effects ?? canvas?.stage ?? null;
}

function getGridSize() {
  return Math.max(10, Number(canvas?.grid?.size) || 100);
}

function getGridDistFt() {
  const raw = Number(canvas?.scene?.grid?.distance);
  return Number.isFinite(raw) && raw > 0 ? raw : 5;
}

function isFiveTenFiveEnabled() {
  try {
    return game.settings.get("cts-dnd-35", "enforceD35Diagonals") !== false;
  } catch {
    return true;
  }
}

/**
 * Return the center grid square `{ gx, gy }` of a Token (or TokenDocument).
 * @param {Token | TokenDocument | null} token
 * @param {number} [gridSize]
 * @returns {{ gx: number, gy: number } | null}
 */
export function resolveTokenSquare(token, gridSize = getGridSize()) {
  if (!token) return null;
  const doc = token.document ?? token;
  const x = Number(doc.x ?? token.x ?? 0);
  const y = Number(doc.y ?? token.y ?? 0);
  const w = Math.max(1, Number(doc.width ?? token.width) || 1);
  const h = Math.max(1, Number(doc.height ?? token.height) || w);
  const cx = x + (w * gridSize) / 2;
  const cy = y + (h * gridSize) / 2;
  return {
    gx: Math.floor(cx / gridSize),
    gy: Math.floor(cy / gridSize),
  };
}

/**
 * Return the list of active persistent spell areas stored on `scene`.
 * @param {Scene} [scene]
 * @returns {Array<object>}
 */
export function getActiveSpellAreas(scene = canvas?.scene) {
  if (!scene) return [];
  const raw = scene.getFlag?.(FLAG_SCOPE, FLAG_KEY);
  return Array.isArray(raw) ? raw : [];
}

function emitGmRequest(payload, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const activeGM = game.users?.activeGM;
    if (!activeGM) {
      resolve({ ok: false, error: "An active GM is required to update spell areas on the scene." });
      return;
    }
    const requestId = foundry.utils.randomID();
    const timer = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve({ ok: false, error: "Timed out waiting for GM to update spell areas." });
    }, timeoutMs);
    pendingRequests.set(requestId, (result) => {
      clearTimeout(timer);
      resolve(result);
    });
    game.socket.emit(SOCKET_NAME, {
      ...payload,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGM.id,
    });
  });
}

async function writeSpellAreasAsGm(scene, areas) {
  if (!scene) return { ok: false, error: "No target scene." };
  try {
    await scene.setFlag(FLAG_SCOPE, FLAG_KEY, areas);
    return { ok: true };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to save spell areas on scene.", err);
    return { ok: false, error: err?.message || "Could not save spell areas." };
  }
}

/**
 * Compute covered grid squares for `area` at `origin` using the active scene's
 * grid distance and 3.5e 5-10-5 diagonal setting.
 * @param {{ gx: number, gy: number }} origin
 * @param {object} area
 * @param {{ angleDeg?: number }} [opts]
 * @returns {Array<{ gx: number, gy: number }>}
 */
export function resolveAreaSquares(origin, area, { angleDeg = 0 } = {}) {
  if (!origin || !area) return [];
  return computeCoveredSquares(origin, area, {
    gridDistFt: getGridDistFt(),
    angleDeg,
    fiveTenFive: isFiveTenFiveEnabled(),
  });
}

/**
 * Briefly flash and fade out the covered squares of an instantaneous spell area
 * on the active canvas so players can see the exact footprint that was hit.
 * @param {Array<{ gx: number, gy: number }>} squares
 * @param {{ color?: number, origin?: { gx: number, gy: number } | null, durationMs?: number }} [opts]
 */
export function flashSpellArea(squares, { color = 0x3a86ff, origin = null, durationMs = 1500 } = {}) {
  if (!canvas?.ready || typeof PIXI === "undefined" || !Array.isArray(squares) || !squares.length) return;
  const container = getOrCreateContainer(FLASH_NAME);
  if (!container) return;
  const gridSize = getGridSize();
  const g = drawSquaresGraphics(squares, gridSize, {
    color,
    fillAlpha: 0.36,
    cellLineAlpha: 0.35,
    borderAlpha: 0.95,
    borderWidth: 3,
    origin,
  });
  container.addChild(g);

  const totalMs = Math.max(250, Number(durationMs) || 1500);
  const start = performance.now();
  const step = (now) => {
    if (!g || g.destroyed || !g.parent) return;
    const elapsed = now - start;
    if (elapsed >= totalMs) {
      g.parent.removeChild(g);
      g.destroy({ children: true });
      return;
    }
    const t = elapsed / totalMs;
    g.alpha = t < 0.35 ? 1 : Math.max(0, 1 - (t - 0.35) / 0.65);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/**
 * Build a serializable persistent spell area record.
 */
export function buildSpellAreaRecord({
  spell,
  caster,
  casterToken = null,
  origin,
  angleDeg = 0,
  area,
  duration,
  squares = null,
  combat = globalThis.game?.combat ?? null,
}) {
  const school = String(spell?.system?.school || "").trim();
  const computed = Array.isArray(squares)
    ? squares
    : resolveAreaSquares(origin, area, { angleDeg });

  return {
    id: foundry.utils.randomID(),
    spellName: String(spell?.name || "Spell"),
    spellId: spell?.id ?? null,
    school,
    color: schoolColorHex(school),
    casterName: String(casterToken?.name || caster?.name || "Caster"),
    casterActorId: caster?.id ?? null,
    casterActorUuid: caster?.uuid ?? null,
    casterTokenId: casterToken?.id ?? null,
    userId: game.user?.id ?? null,
    origin: { gx: Math.floor(origin.gx), gy: Math.floor(origin.gy) },
    angleDeg: Number(angleDeg) || 0,
    area: {
      shape: area.shape,
      radiusFt: area.radiusFt ?? null,
      diameterFt: area.diameterFt ?? null,
      widthFt: area.widthFt ?? null,
      heightFt: area.heightFt ?? null,
      lengthFt: area.lengthFt ?? null,
      angleDeg: area.angleDeg ?? null,
      fromCaster: Boolean(area.fromCaster),
      label: String(area.label || ""),
    },
    squares: computed.map((s) => ({ gx: Math.floor(s.gx), gy: Math.floor(s.gy) })),
    durationLabel: String(duration?.label || ""),
    roundsRemaining: duration?.rounds != null && Number.isFinite(Number(duration.rounds))
      ? Math.max(1, Math.floor(Number(duration.rounds)))
      : null,
    dismissible: Boolean(duration?.dismissible),
    concentration: Boolean(duration?.concentration),
    permanent: Boolean(duration?.permanent),
    createdRound: combat?.started && Number.isFinite(Number(combat.round)) ? Number(combat.round) : null,
    createdAt: Date.now(),
    casterLevel: Math.floor(Number(spell?.system?.derived?.casterLevel) || 0),
    saveDc: spell?.system?.derived?.dc ?? null,
    spellLevel: Math.floor(Number(spell?.system?.spellLevel) || 0),
    metamagic: { ...(spell?.system?.metamagic || {}) },
    ...durationTiming(
      duration?.rounds != null && Number.isFinite(Number(duration.rounds))
        ? Math.max(1, Math.floor(Number(duration.rounds)))
        : null,
    ),
  };
}

/**
 * Add a persistent spell area to `scene` (via socket bridge if called by a player).
 * @param {object} record
 * @param {Scene} [scene]
 */
export async function addSpellArea(record, scene = canvas?.scene) {
  if (!scene || !record?.squares?.length) return { ok: false, error: "Invalid spell area." };
  if (game.user?.isGM) {
    const next = [...getActiveSpellAreas(scene), record];
    return writeSpellAreasAsGm(scene, next);
  }
  const res = await emitGmRequest({ action: "spellAreaAdd", sceneId: scene.id, record });
  if (!res?.ok && res?.error) ui.notifications?.warn(res.error);
  return res;
}

/**
 * Remove a single persistent spell area by ID.
 * @param {string} areaId
 * @param {Scene} [scene]
 */
export async function removeSpellArea(areaId, scene = canvas?.scene) {
  if (!scene || !areaId) return { ok: false };
  if (game.user?.isGM) {
    const current = getActiveSpellAreas(scene);
    const next = current.filter((a) => a.id !== areaId);
    if (next.length === current.length) return { ok: true };
    return writeSpellAreasAsGm(scene, next);
  }
  const res = await emitGmRequest({ action: "spellAreaRemove", sceneId: scene.id, areaId });
  if (!res?.ok && res?.error) ui.notifications?.warn(res.error);
  return res;
}

/**
 * Remove all persistent spell areas on `scene` (GM removes all; players remove their own).
 * @param {Scene} [scene]
 */
export async function clearSpellAreas(scene = canvas?.scene) {
  if (!scene) return { ok: false };
  if (game.user?.isGM) {
    return writeSpellAreasAsGm(scene, []);
  }
  const res = await emitGmRequest({ action: "spellAreaClear", sceneId: scene.id });
  if (!res?.ok && res?.error) ui.notifications?.warn(res.error);
  return res;
}

function drawSquaresGraphics(squares, gridSize, { color, fillAlpha = 0.26, cellLineAlpha = 0.28, borderAlpha = 0.92, borderWidth = 2.5, origin = null }) {
  const g = new PIXI.Graphics();
  makeNonInteractive(g);
  if (!squares?.length) return g;

  const edges = computeSquarePerimeterEdges(squares);

  if (typeof g.beginFill === "function" && !isPixiV8()) {
    // PIXI v7
    g.lineStyle(1, color, cellLineAlpha);
    g.beginFill(color, fillAlpha);
    for (const { gx, gy } of squares) {
      g.drawRect(gx * gridSize, gy * gridSize, gridSize, gridSize);
    }
    g.endFill();

    if (origin) {
      g.lineStyle(1.5, 0xffffff, 0.55);
      g.beginFill(0xffffff, 0.12);
      g.drawRect(origin.gx * gridSize, origin.gy * gridSize, gridSize, gridSize);
      g.endFill();
    }

    g.lineStyle(borderWidth, color, borderAlpha);
    for (const e of edges) {
      g.moveTo(e.x1 * gridSize, e.y1 * gridSize);
      g.lineTo(e.x2 * gridSize, e.y2 * gridSize);
    }
    return g;
  }

  // PIXI v8 (Foundry v14)
  for (const { gx, gy } of squares) {
    g.rect(gx * gridSize, gy * gridSize, gridSize, gridSize);
  }
  g.fill({ color, alpha: fillAlpha });
  g.stroke({ width: 1, color, alpha: cellLineAlpha });

  if (origin) {
    g.rect(origin.gx * gridSize, origin.gy * gridSize, gridSize, gridSize)
      .fill({ color: 0xffffff, alpha: 0.12 })
      .stroke({ width: 1.5, color: 0xffffff, alpha: 0.55 });
  }

  for (const e of edges) {
    g.moveTo(e.x1 * gridSize, e.y1 * gridSize);
    g.lineTo(e.x2 * gridSize, e.y2 * gridSize);
  }
  g.stroke({ width: borderWidth, color, alpha: borderAlpha });

  return g;
}

function createAreaLabel(text, x, y, gridSize) {
  if (!text || typeof PIXI === "undefined") return null;
  const fontSize = Math.max(11, Math.min(18, Math.round(gridSize * 0.16)));
  const style = new PIXI.TextStyle({
    fontFamily: "Signika, sans-serif",
    fontSize,
    fontWeight: "bold",
    fill: "#ffffff",
    stroke: isPixiV8() ? { color: "#111318", width: 4, join: "round" } : "#111318",
    strokeThickness: isPixiV8() ? undefined : 4,
    align: "center",
    dropShadow: isPixiV8()
      ? { color: "#000000", alpha: 0.65, blur: 3, distance: 1 }
      : true,
    dropShadowColor: isPixiV8() ? undefined : "#000000",
    dropShadowBlur: isPixiV8() ? undefined : 3,
    dropShadowDistance: isPixiV8() ? undefined : 1,
  });

  let label;
  try {
    label = isPixiV8() ? new PIXI.Text({ text, style }) : new PIXI.Text(text, style);
  } catch {
    label = new PIXI.Text(text, style);
  }
  label.anchor?.set?.(0.5, 0.5);
  label.x = x;
  label.y = y;
  makeNonInteractive(label);
  return label;
}

function getOrCreateContainer(name) {
  const parent = getOverlayParent();
  if (!parent || typeof PIXI === "undefined") return null;
  let container = parent.children?.find?.((c) => c?.name === name);
  if (!container) {
    container = new PIXI.Container();
    container.name = name;
    makeNonInteractive(container);
    if (typeof parent.addChildAt === "function") {
      parent.addChildAt(container, 0);
    } else {
      parent.addChild(container);
    }
  }
  return container;
}

function clearContainer(container) {
  if (!container) return;
  const removed = container.removeChildren?.() ?? [];
  for (const child of removed) {
    child?.destroy?.({ children: true });
  }
}

/**
 * Redraw all persistent spell area overlays on the active canvas.
 * @param {Scene} [scene]
 */
export function renderSpellAreas(scene = canvas?.scene) {
  if (!canvas?.ready || typeof PIXI === "undefined") return;
  const targetScene = scene || canvas.scene;
  if (!targetScene || targetScene.id !== canvas.scene?.id) return;

  const container = getOrCreateContainer(CONTAINER_NAME);
  if (!container) return;
  clearContainer(container);

  const areas = getActiveSpellAreas(targetScene);
  if (!areas.length) return;

  const gridSize = getGridSize();
  for (const record of areas) {
    const squares = Array.isArray(record.squares) ? record.squares : [];
    if (!squares.length) continue;
    const color = Number.isFinite(Number(record.color)) ? Number(record.color) : schoolColorHex(record.school);
    const g = drawSquaresGraphics(squares, gridSize, {
      color,
      fillAlpha: 0.25,
      cellLineAlpha: 0.26,
      borderAlpha: 0.9,
      borderWidth: 2.5,
      origin: record.origin ?? null,
    });
    container.addChild(g);

    const durText = formatRemainingDuration(record.roundsRemaining, record.durationLabel);
    const caption = durText ? `${record.spellName}\n(${durText})` : record.spellName;
    const centroid = squareCentroid(squares);
    const label = createAreaLabel(caption, centroid.x * gridSize, centroid.y * gridSize, gridSize);
    if (label) container.addChild(label);
  }
}

function clientToCanvas(ev) {
  if (typeof canvas?.canvasCoordinatesFromClient === "function") {
    return canvas.canvasCoordinatesFromClient({ x: ev.clientX, y: ev.clientY });
  }
  if (canvas?.mousePosition) {
    return { x: canvas.mousePosition.x, y: canvas.mousePosition.y };
  }
  const t = canvas?.stage?.worldTransform;
  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  const rect = view?.getBoundingClientRect?.();
  if (t && rect) {
    return t.applyInverse({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
  }
  return { x: 0, y: 0 };
}

function squareDistFt(a, b, gridDistFt, fiveTenFive) {
  const dx = Math.abs(a.gx - b.gx);
  const dy = Math.abs(a.gy - b.gy);
  if (fiveTenFive) {
    return (Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2)) * gridDistFt;
  }
  return Math.hypot(dx, dy) * gridDistFt;
}

/**
 * Cancel any currently active interactive square picker.
 */
export function cancelSpellSquarePicker() {
  if (typeof activePickerCancel === "function") {
    activePickerCancel();
  }
}

/**
 * Interactively pick a grid square on the canvas, optionally showing a live
 * preview of a spell's covered squares (and supporting rotation for cones/lines/walls).
 *
 * @param {object} [opts]
 * @param {string} [opts.spellName]
 * @param {object | null} [opts.area] - Output of `parseSpellArea`, or null for a single square
 * @param {number} [opts.color]
 * @param {Token | null} [opts.casterToken]
 * @param {number | null} [opts.rangeFt]
 * @param {number} [opts.initialAngleDeg=0]
 * @returns {Promise<{ gx: number, gy: number, origin: { gx: number, gy: number }, angleDeg: number, sceneId: string } | null>}
 */
export function pickSpellSquare({
  spellName = "",
  area = null,
  color = 0x3a86ff,
  casterToken = null,
  rangeFt = null,
  initialAngleDeg = 0,
} = {}) {
  cancelSpellSquarePicker();

  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!canvas?.ready || !canvas?.scene || !view || typeof PIXI === "undefined") {
    return Promise.resolve(null);
  }

  const sceneId = canvas.scene.id;
  const gridSize = getGridSize();
  const gridDistFt = getGridDistFt();
  const fiveTenFive = isFiveTenFiveEnabled();
  const casterSq = resolveTokenSquare(casterToken, gridSize);
  const hasFiniteRange = rangeFt != null && Number.isFinite(Number(rangeFt));
  const needsDirection = Boolean(area?.needsDirection);
  const anchorAtCaster = Boolean(area?.fromCaster && casterSq);

  let angleDeg = Number(initialAngleDeg) || 0;
  const initPt = canvas?.mousePosition;
  let lastHovered =
    initPt && Number.isFinite(initPt.x) && Number.isFinite(initPt.y) && (initPt.x !== 0 || initPt.y !== 0)
      ? { gx: Math.floor(initPt.x / gridSize), gy: Math.floor(initPt.y / gridSize) }
      : (casterSq ?? { gx: 0, gy: 0 });

  const preview = getOrCreateContainer(PREVIEW_NAME);
  const prevCursor = view.style.cursor;
  view.style.cursor = "crosshair";

  const title = spellName ? `${spellName}${area?.label ? ` (${area.label})` : ""}` : "a target square";
  const rotateHint = needsDirection && !anchorAtCaster ? " Scroll or press R to rotate." : "";
  ui.notifications?.info(`Click a square for ${title}.${rotateHint} Right-click or Esc to cancel.`);

  function computeState(hovered) {
    let origin = hovered;
    let dir = angleDeg;
    if (anchorAtCaster) {
      origin = casterSq;
      if (hovered.gx !== casterSq.gx || hovered.gy !== casterSq.gy) {
        dir = (Math.atan2(hovered.gy - casterSq.gy, hovered.gx - casterSq.gx) * 180) / Math.PI;
      }
    }
    const squares = area
      ? computeCoveredSquares(origin, area, { gridDistFt, angleDeg: dir, fiveTenFive })
      : [hovered];
    const distFt = casterSq ? squareDistFt(casterSq, hovered, gridDistFt, fiveTenFive) : null;
    const outOfRange = Boolean(hasFiniteRange && !anchorAtCaster && distFt !== null && distFt > Number(rangeFt));
    return { origin, angleDeg: dir, squares, distFt, outOfRange };
  }

  function redrawPreview(hovered) {
    if (!preview) return;
    clearContainer(preview);
    const st = computeState(hovered);
    const drawColor = st.outOfRange ? 0xe63946 : color;
    const g = drawSquaresGraphics(st.squares, gridSize, {
      color: drawColor,
      fillAlpha: 0.34,
      cellLineAlpha: 0.4,
      borderAlpha: 0.98,
      borderWidth: 3,
      origin: st.origin,
    });
    preview.addChild(g);

    const centroid = squareCentroid(st.squares);
    const parts = [];
    if (spellName) parts.push(spellName);
    if (st.distFt !== null && !anchorAtCaster) parts.push(`${st.distFt} ft`);
    if (st.outOfRange) parts.push("OUT OF RANGE");
    if (parts.length) {
      const label = createAreaLabel(parts.join(" · "), centroid.x * gridSize, centroid.y * gridSize, gridSize);
      if (label) preview.addChild(label);
    }
  }

  return new Promise((resolve) => {
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      activePickerCancel = null;
      view.removeEventListener("pointermove", onMove, true);
      view.removeEventListener("pointerdown", onDown, true);
      view.removeEventListener("wheel", onWheel, true);
      window.removeEventListener("keydown", onKeyDown, true);
      view.style.cursor = prevCursor;
      if (preview) {
        clearContainer(preview);
        preview.parent?.removeChild?.(preview);
        preview.destroy?.({ children: true });
      }
    };

    activePickerCancel = () => {
      cleanup();
      resolve(null);
    };

    const onMove = (ev) => {
      const pt = clientToCanvas(ev);
      const hovered = {
        gx: Math.floor(pt.x / gridSize),
        gy: Math.floor(pt.y / gridSize),
      };
      if (hovered.gx === lastHovered.gx && hovered.gy === lastHovered.gy && preview?.children?.length) return;
      lastHovered = hovered;
      redrawPreview(hovered);
    };

    const onDown = (ev) => {
      if (ev.button === 0) {
        ev.preventDefault();
        ev.stopPropagation();
        const pt = clientToCanvas(ev);
        const hovered = {
          gx: Math.floor(pt.x / gridSize),
          gy: Math.floor(pt.y / gridSize),
        };
        const st = computeState(hovered);
        cleanup();
        resolve({
          gx: hovered.gx,
          gy: hovered.gy,
          origin: st.origin,
          angleDeg: st.angleDeg,
          squares: st.squares,
          sceneId,
        });
      } else if (ev.button === 2) {
        ev.preventDefault();
        ev.stopPropagation();
        const suppressContext = (cev) => {
          cev.preventDefault();
          cev.stopPropagation();
        };
        window.addEventListener("contextmenu", suppressContext, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("contextmenu", suppressContext, true), 250);
        cleanup();
        resolve(null);
      }
    };

    const onWheel = (ev) => {
      if (!needsDirection || anchorAtCaster) return;
      ev.preventDefault();
      ev.stopPropagation();
      const step = ev.shiftKey ? 15 : 45;
      angleDeg = (angleDeg + (ev.deltaY > 0 ? step : -step) + 360) % 360;
      redrawPreview(lastHovered);
    };

    const onKeyDown = (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
        resolve(null);
        return;
      }
      if (!needsDirection || anchorAtCaster) return;
      const key = ev.key.toLowerCase();
      if (key === "r" || key === "e") {
        ev.preventDefault();
        angleDeg = (angleDeg + (ev.shiftKey ? 15 : 45)) % 360;
        redrawPreview(lastHovered);
      } else if (key === "q") {
        ev.preventDefault();
        angleDeg = (angleDeg - (ev.shiftKey ? 15 : 45) + 360) % 360;
        redrawPreview(lastHovered);
      }
    };

    view.addEventListener("pointermove", onMove, true);
    view.addEventListener("pointerdown", onDown, true);
    view.addEventListener("wheel", onWheel, { capture: true, passive: false });
    window.addEventListener("keydown", onKeyDown, true);

    redrawPreview(lastHovered);
  });
}

/**
 * Interactively paint grid squares on the canvas for player-shaped spells
 * (e.g. Caltrops, Spike Growth, Fire Storm, Wall of Stone, Wind Wall).
 * Left-click/drag paints squares; clicking an already-painted square toggles it off;
 * right-click/drag erases; Enter or Confirm commits; Esc or Cancel aborts.
 *
 * @param {object} [opts]
 * @param {string} [opts.spellName]
 * @param {object | null} [opts.area] - Output of `parseSpellArea` with `paintable: true`
 * @param {number} [opts.color]
 * @param {Token | null} [opts.casterToken]
 * @param {number | null} [opts.rangeFt]
 * @returns {Promise<{ squares: Array<{ gx: number, gy: number }>, origin: { gx: number, gy: number }, sceneId: string } | null>}
 */
export function paintSpellSquares({
  spellName = "Spell",
  area = null,
  color = 0x3a86ff,
  casterToken = null,
  rangeFt = null,
} = {}) {
  cancelSpellSquarePicker();

  const view = canvas?.app?.canvas ?? canvas?.app?.view;
  if (!canvas?.ready || !canvas?.scene || !view || typeof PIXI === "undefined") {
    return Promise.resolve(null);
  }

  const sceneId = canvas.scene.id;
  const gridSize = getGridSize();
  const gridDistFt = getGridDistFt();
  const fiveTenFive = isFiveTenFiveEnabled();
  const casterSq = resolveTokenSquare(casterToken, gridSize);
  const hasFiniteRange = rangeFt != null && Number.isFinite(Number(rangeFt));
  const maxSquares =
    area?.maxSquares != null && Number.isFinite(Number(area.maxSquares)) && Number(area.maxSquares) > 0
      ? Math.floor(Number(area.maxSquares))
      : null;

  /** @type {Map<string, { gx: number, gy: number }>} */
  const painted = new Map();
  let lastHovered = null;
  let dragMode = null; // "add" | "remove" | null
  let dragMoved = false;

  const keyOf = (sq) => `${sq.gx},${sq.gy}`;
  const isOutOfRange = (sq) => {
    if (!hasFiniteRange || !casterSq || !sq) return false;
    return squareDistFt(casterSq, sq, gridDistFt, fiveTenFive) > Number(rangeFt);
  };

  const preview = getOrCreateContainer(PREVIEW_NAME);
  const prevCursor = view.style.cursor;
  view.style.cursor = "crosshair";

  // Floating HUD control bar
  const hud = document.createElement("div");
  hud.className = "cts-spell-painter-hud";
  hud.innerHTML = `
    <div class="cts-sp-info">
      <strong class="cts-sp-title"></strong>
      <span class="cts-sp-count"></span>
      <span class="cts-sp-hint">Left-click/drag to paint · Right-click to erase · Enter confirm · Esc cancel</span>
    </div>
    <div class="cts-sp-actions">
      <button type="button" class="cts-sp-btn cts-sp-clear">Clear</button>
      <button type="button" class="cts-sp-btn cts-sp-cancel">Cancel</button>
      <button type="button" class="cts-sp-btn cts-sp-confirm" disabled>Confirm</button>
    </div>
  `;
  const titleEl = hud.querySelector(".cts-sp-title");
  const countEl = hud.querySelector(".cts-sp-count");
  const clearBtn = hud.querySelector(".cts-sp-clear");
  const cancelBtn = hud.querySelector(".cts-sp-cancel");
  const confirmBtn = hud.querySelector(".cts-sp-confirm");
  if (titleEl) titleEl.textContent = spellName;
  document.body.appendChild(hud);

  const updateHud = () => {
    const n = painted.size;
    if (countEl) {
      countEl.textContent = maxSquares != null ? `${n} / ${maxSquares} sq` : `${n} sq`;
      countEl.classList.toggle("is-full", maxSquares != null && n >= maxSquares);
    }
    if (confirmBtn) {
      confirmBtn.disabled = n === 0;
      confirmBtn.textContent = n > 0 ? `Confirm (${n})` : "Confirm";
    }
    if (clearBtn) {
      clearBtn.disabled = n === 0;
    }
  };

  const redraw = () => {
    if (!preview) return;
    clearContainer(preview);
    const list = [...painted.values()];
    if (list.length) {
      const g = drawSquaresGraphics(list, gridSize, {
        color,
        fillAlpha: 0.38,
        cellLineAlpha: 0.45,
        borderAlpha: 0.98,
        borderWidth: 3,
      });
      preview.addChild(g);
    }
    if (lastHovered) {
      const k = keyOf(lastHovered);
      const already = painted.has(k);
      const oor = isOutOfRange(lastHovered);
      const atMax = !already && maxSquares != null && painted.size >= maxSquares;
      const hoverColor = oor || atMax ? 0xe63946 : already ? 0xffbe0b : 0xffffff;
      const hg = drawSquaresGraphics([lastHovered], gridSize, {
        color: hoverColor,
        fillAlpha: oor || atMax ? 0.25 : 0.16,
        cellLineAlpha: 0.2,
        borderAlpha: 0.95,
        borderWidth: 2,
      });
      preview.addChild(hg);
      if (oor) {
        const lbl = createAreaLabel("OUT OF RANGE", (lastHovered.gx + 0.5) * gridSize, (lastHovered.gy + 0.5) * gridSize, gridSize);
        if (lbl) preview.addChild(lbl);
      }
    }
  };

  const tryAdd = (sq) => {
    if (!sq) return false;
    const k = keyOf(sq);
    if (painted.has(k)) return false;
    if (isOutOfRange(sq)) return false;
    if (maxSquares != null && painted.size >= maxSquares) return false;
    painted.set(k, { gx: sq.gx, gy: sq.gy });
    return true;
  };

  const tryRemove = (sq) => {
    if (!sq) return false;
    return painted.delete(keyOf(sq));
  };

  const suppressNextContextMenu = () => {
    const suppress = (cev) => {
      cev.preventDefault();
      cev.stopPropagation();
    };
    window.addEventListener("contextmenu", suppress, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("contextmenu", suppress, true), 250);
  };

  return new Promise((resolve) => {
    let done = false;

    const cleanup = () => {
      if (done) return;
      done = true;
      activePickerCancel = null;
      view.removeEventListener("pointermove", onMove, true);
      view.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("keydown", onKeyDown, true);
      view.style.cursor = prevCursor;
      hud.remove();
      if (preview) {
        clearContainer(preview);
        preview.parent?.removeChild?.(preview);
        preview.destroy?.({ children: true });
      }
    };

    const finish = () => {
      const squares = [...painted.values()];
      cleanup();
      if (!squares.length) {
        resolve(null);
        return;
      }
      resolve({ squares, origin: squares[0], sceneId });
    };

    const cancel = () => {
      cleanup();
      resolve(null);
    };

    activePickerCancel = cancel;

    clearBtn?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      painted.clear();
      updateHud();
      redraw();
    });
    cancelBtn?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    });
    confirmBtn?.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      finish();
    });

    const sqFromEvent = (ev) => {
      const pt = clientToCanvas(ev);
      return { gx: Math.floor(pt.x / gridSize), gy: Math.floor(pt.y / gridSize) };
    };

    const onDown = (ev) => {
      if (ev.button !== 0 && ev.button !== 2) return;
      ev.preventDefault();
      ev.stopPropagation();
      const sq = sqFromEvent(ev);
      lastHovered = sq;
      dragMoved = false;

      if (ev.button === 2) {
        suppressNextContextMenu();
        dragMode = "remove";
        tryRemove(sq);
      } else {
        if (painted.has(keyOf(sq))) {
          dragMode = "remove";
          tryRemove(sq);
        } else {
          dragMode = "add";
          if (!tryAdd(sq)) {
            if (isOutOfRange(sq)) ui.notifications?.warn(`${spellName}: that square is out of range (${rangeFt} ft).`);
            else if (maxSquares != null && painted.size >= maxSquares) {
              ui.notifications?.warn(`${spellName}: maximum ${maxSquares} square${maxSquares === 1 ? "" : "s"} reached. Click a painted square or right-click to remove.`);
            }
          }
        }
      }
      updateHud();
      redraw();
    };

    const onMove = (ev) => {
      const sq = sqFromEvent(ev);
      const changedSq = !lastHovered || lastHovered.gx !== sq.gx || lastHovered.gy !== sq.gy;
      lastHovered = sq;
      if (dragMode && changedSq) {
        dragMoved = true;
        if (dragMode === "add") tryAdd(sq);
        else tryRemove(sq);
        updateHud();
      }
      if (changedSq) redraw();
    };

    const onUp = (ev) => {
      if (!dragMode) return;
      if (ev.button === 2) suppressNextContextMenu();
      dragMode = null;
      dragMoved = false;
    };

    const onKeyDown = (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        cancel();
      } else if (ev.key === "Enter") {
        ev.preventDefault();
        ev.stopPropagation();
        if (painted.size > 0) finish();
      }
    };

    view.addEventListener("pointermove", onMove, true);
    view.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("keydown", onKeyDown, true);

    updateHud();
    redraw();
  });
}

/**
 * Return all tokens whose footprint overlaps any of `squares`.
 * When `area` and `casterToken` are supplied, respects explicit "allies" or
 * "enemies" wording (e.g. Bless, Bane) via token disposition.
 * @param {Array<{ gx: number, gy: number }>} squares
 * @param {Iterable<Token>} [tokens]
 * @param {{ casterToken?: Token | null, area?: object | null }} [opts]
 * @returns {Token[]}
 */
export function tokensInSquares(squares, tokens = canvas?.tokens?.placeables ?? [], { casterToken = null, area = null } = {}) {
  if (!Array.isArray(squares) || !squares.length) return [];
  const list = tokens ?? canvas?.tokens?.placeables ?? [];
  const set = new Set(squares.map((s) => `${s.gx},${s.gy}`));
  const gridSize = getGridSize();
  const filterMode = area ? getAreaTargetFilter(area.raw) : "all";
  const casterDoc = casterToken?.document ?? casterToken ?? null;
  const casterDisp = casterDoc != null ? Number(casterDoc.disposition) : NaN;
  const casterTokId = casterToken?.id ?? casterDoc?.id ?? null;
  const useDispFilter = filterMode !== "all" && Number.isFinite(casterDisp) && casterDisp !== 0;

  const hits = [];
  for (const tok of list) {
    if (!tok?.actor) continue;
    const doc = tok.document ?? tok;
    if (useDispFilter) {
      const tokDisp = Number(doc.disposition);
      const isCaster = casterTokId != null && (tok.id === casterTokId || doc.id === casterTokId);
      if (filterMode === "allies" && !isCaster && tokDisp !== casterDisp) continue;
      if (filterMode === "enemies" && (isCaster || tokDisp !== -casterDisp)) continue;
    }
    const x0 = Math.floor(Number(doc.x ?? tok.x ?? 0) / gridSize);
    const y0 = Math.floor(Number(doc.y ?? tok.y ?? 0) / gridSize);
    const w = Math.max(1, Math.ceil(Number(doc.width ?? tok.width) || 1));
    const h = Math.max(1, Math.ceil(Number(doc.height ?? tok.height) || w));
    let overlapped = false;
    for (let dy = 0; dy < h && !overlapped; dy++) {
      for (let dx = 0; dx < w && !overlapped; dx++) {
        if (set.has(`${x0 + dx},${y0 + dy}`)) overlapped = true;
      }
    }
    if (overlapped) hits.push(tok);
  }
  return hits;
}

async function advanceSpellAreaDurations(combat) {
  if (!combat?.started || !combat.combatant) return;
  const activeGM = game.users?.activeGM;
  if (activeGM ? game.user?.id !== activeGM.id : !game.user?.isGM) return;

  const scene = combat.scene ?? canvas?.scene;
  if (!scene) return;
  const current = combat.combatant;
  const areas = getActiveSpellAreas(scene);
  if (!areas.length) return;

  let changed = false;
  const expired = [];
  const next = [];

  for (const record of areas) {
    if (record.roundsRemaining == null) {
      next.push(record);
      continue;
    }
    const isCasterTurn = isCombatantForAttacker(current, {
      actorId: record.casterActorId,
      actorUuid: record.casterActorUuid,
      tokenId: record.casterTokenId,
    });
    if (!isCasterTurn) {
      next.push(record);
      continue;
    }
    if (record.createdRound != null && combat.round <= record.createdRound) {
      next.push(record);
      continue;
    }
    const ticked = combatTickDuration(record, currentWorldTime());
    changed = true;
    if (ticked.expired) {
      expired.push(record);
    } else {
      next.push({
        ...record,
        roundsRemaining: ticked.roundsRemaining,
        expiresAtWorldTime: ticked.expiresAtWorldTime,
      });
    }
  }

  if (!changed) return;
  await writeSpellAreasAsGm(scene, next);

  for (const rec of expired) {
    ui.notifications?.info(`${rec.spellName} (${rec.casterName}) has expired.`);
  }
}

/**
 * Expire or refresh persistent spell areas from the world clock.
 */
export async function syncSpellAreasToWorldTime(worldTime = currentWorldTime()) {
  if (!isActiveGm()) return;
  for (const scene of game.scenes ?? []) {
    const areas = getActiveSpellAreas(scene);
    if (!areas.length) continue;
    let changed = false;
    const expired = [];
    const next = [];
    for (const record of areas) {
      if (record.roundsRemaining == null && record.expiresAtWorldTime == null) {
        next.push(record);
        continue;
      }
      const synced = syncDurationToWorldTime(record, worldTime);
      if (!synced.changed) {
        next.push(record);
        continue;
      }
      changed = true;
      if (synced.expired) expired.push(record);
      else {
        next.push({
          ...record,
          roundsRemaining: synced.roundsRemaining,
          appliedAtWorldTime: synced.appliedAtWorldTime,
          durationSeconds: synced.durationSeconds,
          expiresAtWorldTime: synced.expiresAtWorldTime,
        });
      }
    }
    if (!changed) continue;
    await writeSpellAreasAsGm(scene, next);
    for (const rec of expired) {
      ui.notifications?.info(`${rec.spellName} (${rec.casterName}) has expired.`);
    }
  }
}

/**
 * Register the socket bridge so non-GM players can add/remove their own spell areas.
 */
export function registerSpellAreaSockets() {
  game.socket.on(SOCKET_NAME, async (data) => {
    if (!data) return;

    if (data.type === "spellAreaResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingRequests.get(data.requestId);
      if (resolve) {
        pendingRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (!game.user?.isGM) return;
    if (data.action !== "spellAreaAdd" && data.action !== "spellAreaRemove" && data.action !== "spellAreaClear") {
      return;
    }

    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sender = data.userId ? game.users?.get?.(data.userId) : null;
    const reply = (result) => {
      game.socket.emit(SOCKET_NAME, {
        type: "spellAreaResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    if (!sender) {
      reply({ ok: false, error: "Unauthorized spell area request." });
      return;
    }

    const scene = game.scenes?.get?.(data.sceneId) ?? canvas?.scene;
    if (!scene) {
      reply({ ok: false, error: "Scene not found." });
      return;
    }

    if (data.action === "spellAreaAdd") {
      const rec = data.record;
      if (!rec || typeof rec !== "object" || !Array.isArray(rec.squares) || rec.squares.length === 0 || rec.squares.length > 5000) {
        reply({ ok: false, error: "Invalid spell area payload." });
        return;
      }
      const sanitized = {
        ...rec,
        id: String(rec.id || foundry.utils.randomID()),
        userId: sender.id,
      };
      const next = [...getActiveSpellAreas(scene), sanitized];
      reply(await writeSpellAreasAsGm(scene, next));
      return;
    }

    if (data.action === "spellAreaRemove") {
      const current = getActiveSpellAreas(scene);
      const target = current.find((a) => a.id === data.areaId);
      if (!target) {
        reply({ ok: true });
        return;
      }
      if (!sender.isGM && target.userId !== sender.id) {
        reply({ ok: false, error: "You can only dismiss your own persistent spell areas." });
        return;
      }
      const next = current.filter((a) => a.id !== data.areaId);
      reply(await writeSpellAreasAsGm(scene, next));
      return;
    }

    if (data.action === "spellAreaClear") {
      const current = getActiveSpellAreas(scene);
      const next = sender.isGM ? [] : current.filter((a) => a.userId !== sender.id);
      reply(await writeSpellAreasAsGm(scene, next));
    }
  });
}

/**
 * Register canvas and combat hooks for persistent spell area rendering and expiration.
 */
export function registerSpellAreaHooks() {
  const safeRender = (scene) => {
    try {
      renderSpellAreas(scene);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Persistent spell area render failed.", err);
    }
  };

  Hooks.on("canvasReady", () => {
    cancelSpellSquarePicker();
    safeRender(canvas?.scene);
    Hooks.callAll("ctsSpellAreasChanged", canvas?.scene);
  });

  Hooks.on("canvasTearDown", () => {
    cancelSpellSquarePicker();
    const flash = getOverlayParent()?.children?.find?.((c) => c?.name === FLASH_NAME);
    if (flash) {
      clearContainer(flash);
      flash.parent?.removeChild?.(flash);
      flash.destroy?.({ children: true });
    }
  });

  Hooks.on("updateScene", (scene, changes) => {
    if (!scene || scene.id !== canvas?.scene?.id) return;
    const flagChanges = changes?.flags?.[FLAG_SCOPE];
    const hasFlagKey = flagChanges && (
      Object.prototype.hasOwnProperty.call(flagChanges, FLAG_KEY) ||
      Object.prototype.hasOwnProperty.call(flagChanges, `-=${FLAG_KEY}`)
    );
    const hasGridChange = Boolean(changes?.grid);
    if (!hasFlagKey && !hasGridChange && !changes?.flags?.[`-=${FLAG_SCOPE}`]) return;
    safeRender(scene);
    Hooks.callAll("ctsSpellAreasChanged", scene);
  });

  // Timed spell areas now expire from world time. Combat advances that clock by 6 seconds per round.
}
