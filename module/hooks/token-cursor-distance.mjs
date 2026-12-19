/**
 * Cursor distance badge: when a single token is selected, displays the distance
 * from that token directly beneath the mouse cursor as the pointer moves across
 * the canvas. Uses 3.5e SRD 5-10-5 diagonals when `enforceD35Diagonals` is on.
 */

const BADGE_ID = "cts-cursor-distance";
const CURSOR_OFFSET_Y = 20;
const VIEWPORT_PAD_X = 40;
const VIEWPORT_PAD_BOTTOM = 28;

let registered = false;
let badgeEl = null;
let pointerOverCanvas = false;
let lastClientX = 0;
let lastClientY = 0;
let lastVisible = false;
let lastText = "";

function settingEnabled(key, fallback = true) {
  try {
    return globalThis.game?.settings?.get("cts-dnd-35", key) !== false;
  } catch {
    return fallback;
  }
}

/**
 * Compute edge-to-edge distance from a token to a canvas-space point.
 * Pure helper (no Foundry globals) so it can be unit-tested directly.
 *
 * @param {object} token - Token or token-like object `{ x, y, document: { width, height } }`
 * @param {{ x: number, y: number }} point - Cursor position in canvas coordinates
 * @param {object} [opts]
 * @param {number} [opts.gridSize=100] - Pixels per grid square
 * @param {number} [opts.gridDistance=5] - Distance units per grid square
 * @param {number} [opts.gridType=1] - Foundry grid type (0 = gridless, 1 = square)
 * @param {boolean} [opts.fiveTenFive=true] - Use 3.5e SRD 5-10-5 alternating diagonals
 * @returns {number|null} Distance in grid units, or null if inputs are invalid
 */
export function computeCursorDistance(token, point, opts = {}) {
  if (!token || !point) return null;
  const px = Number(point.x);
  const py = Number(point.y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;

  const gridSize = Number(opts.gridSize ?? 100);
  if (!Number.isFinite(gridSize) || gridSize <= 0) return null;

  const rawDist = Number(opts.gridDistance);
  const gridDist = Number.isFinite(rawDist) && rawDist > 0 ? rawDist : 5;
  const gridType = opts.gridType ?? 1;
  const fiveTenFive = opts.fiveTenFive !== false;

  const tx = Number(token.x ?? token.document?.x ?? 0);
  const ty = Number(token.y ?? token.document?.y ?? 0);
  const rawW = Number(token.document?.width ?? token.width);
  const rawH = Number(token.document?.height ?? token.height);
  const wUnits = Number.isFinite(rawW) && rawW > 0 ? rawW : 1;
  const hUnits = Number.isFinite(rawH) && rawH > 0 ? rawH : wUnits;

  if (gridType === 0) {
    const wPx = wUnits * gridSize;
    const hPx = hUnits * gridSize;
    const dxPx = px < tx ? tx - px : px > tx + wPx ? px - (tx + wPx) : 0;
    const dyPx = py < ty ? ty - py : py > ty + hPx ? py - (ty + hPx) : 0;
    if (dxPx === 0 && dyPx === 0) return 0;
    return Math.round((Math.hypot(dxPx, dyPx) / gridSize) * gridDist);
  }

  const ax = Math.round(tx / gridSize);
  const ay = Math.round(ty / gridSize);
  const aw = Math.max(1, Math.floor(wUnits));
  const ah = Math.max(1, Math.floor(hUnits));

  const bx = Math.floor(px / gridSize);
  const by = Math.floor(py / gridSize);

  const dx = bx >= ax + aw ? bx - (ax + aw) + 1 : bx < ax ? ax - bx : 0;
  const dy = by >= ay + ah ? by - (ay + ah) + 1 : by < ay ? ay - by : 0;
  if (dx === 0 && dy === 0) return 0;

  const steps = fiveTenFive
    ? Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2)
    : Math.max(dx, dy);
  return steps * gridDist;
}

/**
 * Format a numeric distance and unit label for the cursor badge.
 * @param {number|null} distance
 * @param {string} [units="ft"]
 * @returns {string}
 */
export function formatCursorDistance(distance, units = "ft") {
  if (distance === null || !Number.isFinite(Number(distance))) return "";
  const unit = String(units ?? "").trim() || "ft";
  const rounded = Math.round(Number(distance) * 100) / 100;
  return `${rounded} ${unit}`;
}

function getCanvasView() {
  return globalThis.canvas?.app?.canvas ?? globalThis.canvas?.app?.view ?? null;
}

function clientToCanvas(clientX, clientY) {
  const c = globalThis.canvas;
  if (typeof c?.canvasCoordinatesFromClient === "function") {
    return c.canvasCoordinatesFromClient({ x: clientX, y: clientY });
  }
  const t = c?.stage?.worldTransform;
  const view = getCanvasView();
  const rect = view?.getBoundingClientRect?.();
  if (t && rect) {
    return t.applyInverse({ x: clientX - rect.left, y: clientY - rect.top });
  }
  if (c?.mousePosition) {
    return { x: c.mousePosition.x, y: c.mousePosition.y };
  }
  return null;
}

function isRulerActive() {
  const c = globalThis.canvas;
  if (c?.controls?.ruler?.active) return true;
  if (globalThis.game?.user?.ruler?.active) return true;
  return false;
}

function measureDistance(token, point) {
  const c = globalThis.canvas;
  const gridSize = c?.grid?.size || 100;
  const gridDistance = Number(c?.scene?.grid?.distance) || 5;
  const gridType = c?.grid?.type ?? c?.scene?.grid?.type ?? 1;
  const fiveTenFive = settingEnabled("enforceD35Diagonals", true);

  // On hex grids (type >= 2), prefer Foundry's native measurePath when available.
  if (gridType >= 2 && typeof c?.grid?.measurePath === "function") {
    try {
      const origin = token.center ?? {
        x: (token.x ?? 0) + ((token.document?.width || 1) * gridSize) / 2,
        y: (token.y ?? 0) + ((token.document?.height || 1) * gridSize) / 2,
      };
      const snapped = typeof c.grid.getCenterPoint === "function"
        ? c.grid.getCenterPoint(point)
        : point;
      const result = c.grid.measurePath([origin, snapped]);
      const d = Number(result?.distance);
      if (Number.isFinite(d)) return Math.round(d * 100) / 100;
    } catch {
      // Fall through to gridless/square helper.
    }
  }

  return computeCursorDistance(token, point, {
    gridSize,
    gridDistance,
    gridType,
    fiveTenFive,
  });
}

function ensureBadge() {
  if (typeof document === "undefined" || !document.body) return null;
  if (badgeEl && badgeEl.isConnected) return badgeEl;
  const existing = document.getElementById(BADGE_ID);
  if (existing) {
    badgeEl = existing;
    return badgeEl;
  }
  const el = document.createElement("div");
  el.id = BADGE_ID;
  el.className = "cts-cursor-distance";
  el.setAttribute("aria-hidden", "true");
  el.style.display = "none";
  document.body.appendChild(el);
  badgeEl = el;
  return badgeEl;
}

export function hideCursorDistance() {
  if (!badgeEl || !lastVisible) return;
  badgeEl.style.display = "none";
  lastVisible = false;
}

/**
 * Recompute and render (or hide) the cursor distance badge using the latest
 * known pointer coordinates.
 */
export function refreshCursorDistance() {
  const c = globalThis.canvas;
  if (!pointerOverCanvas || !c?.ready || !settingEnabled("showCursorDistance", true)) {
    hideCursorDistance();
    return;
  }

  const controlled = c.tokens?.controlled ?? [];
  if (controlled.length !== 1 || isRulerActive()) {
    hideCursorDistance();
    return;
  }

  const token = controlled[0];
  if (!token || token.destroyed) {
    hideCursorDistance();
    return;
  }

  const point = clientToCanvas(lastClientX, lastClientY);
  const dist = measureDistance(token, point);
  if (dist === null || dist <= 0) {
    hideCursorDistance();
    return;
  }

  const units = c.scene?.grid?.units || "ft";
  const text = formatCursorDistance(dist, units);
  if (!text) {
    hideCursorDistance();
    return;
  }

  const el = ensureBadge();
  if (!el) return;

  if (text !== lastText) {
    el.textContent = text;
    lastText = text;
  }

  const vw = globalThis.window?.innerWidth || 1920;
  const vh = globalThis.window?.innerHeight || 1080;
  const x = Math.max(VIEWPORT_PAD_X, Math.min(vw - VIEWPORT_PAD_X, lastClientX));
  const y = lastClientY + CURSOR_OFFSET_Y + VIEWPORT_PAD_BOTTOM > vh
    ? Math.max(8, lastClientY - 26)
    : lastClientY + CURSOR_OFFSET_Y;

  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translateX(-50%)`;
  if (!lastVisible) {
    el.style.display = "block";
    lastVisible = true;
  }
}

function safeRefresh() {
  try {
    refreshCursorDistance();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Cursor distance badge failed.", err);
  }
}

function onPointerMove(ev) {
  if (ev?.pointerType === "touch") {
    pointerOverCanvas = false;
    hideCursorDistance();
    return;
  }
  const view = getCanvasView();
  if (!view || ev.target !== view) {
    pointerOverCanvas = false;
    hideCursorDistance();
    return;
  }
  pointerOverCanvas = true;
  lastClientX = ev.clientX;
  lastClientY = ev.clientY;
  safeRefresh();
}

function onPointerLeave() {
  pointerOverCanvas = false;
  hideCursorDistance();
}

export function registerCursorDistanceHooks() {
  if (registered) return;
  registered = true;

  if (typeof document !== "undefined") {
    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement?.addEventListener("pointerleave", onPointerLeave, { passive: true });
  }
  if (typeof window !== "undefined") {
    window.addEventListener("blur", onPointerLeave);
  }

  if (typeof Hooks !== "undefined") {
    Hooks.on("controlToken", safeRefresh);
    Hooks.on("deleteToken", safeRefresh);
    Hooks.on("refreshToken", (token) => {
      if (token?.controlled) safeRefresh();
    });
    Hooks.on("canvasPan", safeRefresh);
    Hooks.on("canvasReady", safeRefresh);
    Hooks.on("canvasTearDown", onPointerLeave);
    Hooks.on("activateCanvasLayer", safeRefresh);
  }
}
