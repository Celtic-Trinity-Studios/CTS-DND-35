/**
 * Combat Bar position, size, and lock helpers.
 * Zero Foundry globals — safe to unit-test directly under Node.
 */

export const COMBAT_BAR_LAYOUT_STORAGE_KEY = "cts-dnd-35.combatBarLayout";
export const COMBAT_BAR_VIEWPORT_MARGIN = 8;
export const COMBAT_BAR_MIN_WIDTH = 240;
export const COMBAT_BAR_MIN_HEIGHT = 44;
export const COMBAT_BAR_COLLAPSED_MIN_WIDTH = 96;
export const COMBAT_BAR_COLLAPSED_MIN_HEIGHT = 36;
export const COMBAT_BAR_DRAG_THRESHOLD_PX = 4;

/**
 * @typedef {{
 *   locked: boolean,
 *   left: number | null,
 *   top: number | null,
 *   width: number | null,
 *   height: number | null,
 * }} CombatBarLayout
 */

/**
 * @returns {CombatBarLayout}
 */
export function defaultCombatBarLayout() {
  return {
    locked: false,
    left: null,
    top: null,
    width: null,
    height: null,
  };
}

function _finiteOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function _clamp(value, min, max) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalize persisted or partial layout data.
 * @param {unknown} raw
 * @returns {CombatBarLayout}
 */
export function normalizeCombatBarLayout(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    locked: Boolean(src.locked),
    left: _finiteOrNull(src.left),
    top: _finiteOrNull(src.top),
    width: _finiteOrNull(src.width),
    height: _finiteOrNull(src.height),
  };
}

/**
 * @param {{ width?: number, height?: number } | null | undefined} viewport
 * @returns {{ width: number, height: number }}
 */
export function normalizeViewport(viewport) {
  const width = Math.max(1, Math.floor(Number(viewport?.width) || 0) || 1);
  const height = Math.max(1, Math.floor(Number(viewport?.height) || 0) || 1);
  return { width, height };
}

/**
 * @param {CombatBarLayout} layout
 * @returns {boolean}
 */
export function isCombatBarFloating(layout) {
  return Number.isFinite(layout?.left) && Number.isFinite(layout?.top);
}

/**
 * @param {CombatBarLayout} layout
 * @returns {boolean}
 */
export function isCombatBarSized(layout) {
  return Number.isFinite(layout?.width) || Number.isFinite(layout?.height);
}

/**
 * Keep a proposed bar box inside the viewport and above the minimum size.
 * @param {Partial<CombatBarLayout> & { left?: number, top?: number, width?: number, height?: number }} box
 * @param {{ width?: number, height?: number }} viewport
 * @param {{ collapsed?: boolean, margin?: number }} [opts]
 * @returns {{ left: number, top: number, width: number, height: number }}
 */
export function clampCombatBarBox(box, viewport, opts = {}) {
  const vp = normalizeViewport(viewport);
  const margin = Number.isFinite(opts.margin) ? Math.max(0, opts.margin) : COMBAT_BAR_VIEWPORT_MARGIN;
  const minWidth = opts.collapsed ? COMBAT_BAR_COLLAPSED_MIN_WIDTH : COMBAT_BAR_MIN_WIDTH;
  const minHeight = opts.collapsed ? COMBAT_BAR_COLLAPSED_MIN_HEIGHT : COMBAT_BAR_MIN_HEIGHT;
  const maxWidth = Math.max(minWidth, vp.width - margin * 2);
  const maxHeight = Math.max(minHeight, vp.height - margin * 2);

  let width = _clamp(Math.round(Number(box?.width) || minWidth), minWidth, maxWidth);
  let height = _clamp(Math.round(Number(box?.height) || minHeight), minHeight, maxHeight);
  let left = Math.round(Number(box?.left) || 0);
  let top = Math.round(Number(box?.top) || 0);

  left = _clamp(left, margin, Math.max(margin, vp.width - width - margin));
  top = _clamp(top, margin, Math.max(margin, vp.height - height - margin));

  // If the viewport is smaller than the min size, pin to the margin.
  if (vp.width < width + margin * 2) left = Math.max(0, Math.min(margin, vp.width - width));
  if (vp.height < height + margin * 2) top = Math.max(0, Math.min(margin, vp.height - height));

  return { left, top, width, height };
}

/**
 * Clamp a stored layout against the current viewport.
 * Null position/size fields stay null so the bar can remain docked and content-sized.
 * @param {unknown} layout
 * @param {{ width?: number, height?: number }} viewport
 * @param {{ collapsed?: boolean, measuredWidth?: number, measuredHeight?: number }} [opts]
 * @returns {CombatBarLayout}
 */
export function clampCombatBarLayout(layout, viewport, opts = {}) {
  const next = normalizeCombatBarLayout(layout);
  const measuredWidth = Number(opts.measuredWidth);
  const measuredHeight = Number(opts.measuredHeight);
  const width = Number.isFinite(next.width)
    ? next.width
    : Number.isFinite(measuredWidth)
      ? measuredWidth
      : opts.collapsed
        ? COMBAT_BAR_COLLAPSED_MIN_WIDTH
        : COMBAT_BAR_MIN_WIDTH;
  const height = Number.isFinite(next.height)
    ? next.height
    : Number.isFinite(measuredHeight)
      ? measuredHeight
      : opts.collapsed
        ? COMBAT_BAR_COLLAPSED_MIN_HEIGHT
        : COMBAT_BAR_MIN_HEIGHT;

  if (Number.isFinite(next.width)) {
    next.width = clampCombatBarBox(
      { left: 0, top: 0, width: next.width, height },
      viewport,
      opts,
    ).width;
  }
  if (Number.isFinite(next.height)) {
    next.height = clampCombatBarBox(
      { left: 0, top: 0, width, height: next.height },
      viewport,
      opts,
    ).height;
  }

  if (isCombatBarFloating(next)) {
    const clamped = clampCombatBarBox(
      {
        left: next.left,
        top: next.top,
        width: Number.isFinite(next.width) ? next.width : width,
        height: Number.isFinite(next.height) ? next.height : height,
      },
      viewport,
      opts,
    );
    next.left = clamped.left;
    next.top = clamped.top;
  }

  return next;
}

/**
 * Move a bar from a starting box by a pointer delta.
 * @param {{ left: number, top: number, width: number, height: number }} startBox
 * @param {number} dx
 * @param {number} dy
 * @param {{ width?: number, height?: number }} viewport
 * @param {{ collapsed?: boolean }} [opts]
 * @returns {{ left: number, top: number, width: number, height: number }}
 */
export function moveCombatBarBox(startBox, dx, dy, viewport, opts = {}) {
  return clampCombatBarBox(
    {
      left: Number(startBox?.left) + (Number(dx) || 0),
      top: Number(startBox?.top) + (Number(dy) || 0),
      width: startBox?.width,
      height: startBox?.height,
    },
    viewport,
    opts,
  );
}

const RESIZE_EDGES = new Set(["n", "s", "e", "w", "ne", "nw", "se", "sw"]);

/**
 * Resize a bar from a starting box. Opposite edges stay put when shrinking.
 * @param {{ left: number, top: number, width: number, height: number }} startBox
 * @param {string} edge
 * @param {number} dx
 * @param {number} dy
 * @param {{ width?: number, height?: number }} viewport
 * @param {{ collapsed?: boolean }} [opts]
 * @returns {{ left: number, top: number, width: number, height: number }}
 */
export function resizeCombatBarBox(startBox, edge, dx, dy, viewport, opts = {}) {
  const handle = String(edge || "").toLowerCase();
  const start = {
    left: Number(startBox?.left) || 0,
    top: Number(startBox?.top) || 0,
    width: Number(startBox?.width) || 0,
    height: Number(startBox?.height) || 0,
  };
  if (!RESIZE_EDGES.has(handle)) {
    return clampCombatBarBox(start, viewport, opts);
  }

  const deltaX = Number(dx) || 0;
  const deltaY = Number(dy) || 0;
  let left = start.left;
  let top = start.top;
  let width = start.width;
  let height = start.height;

  if (handle.includes("e")) width = start.width + deltaX;
  if (handle.includes("s")) height = start.height + deltaY;
  if (handle.includes("w")) {
    width = start.width - deltaX;
    left = start.left + deltaX;
  }
  if (handle.includes("n")) {
    height = start.height - deltaY;
    top = start.top + deltaY;
  }

  const minWidth = opts.collapsed ? COMBAT_BAR_COLLAPSED_MIN_WIDTH : COMBAT_BAR_MIN_WIDTH;
  const minHeight = opts.collapsed ? COMBAT_BAR_COLLAPSED_MIN_HEIGHT : COMBAT_BAR_MIN_HEIGHT;

  if (width < minWidth) {
    if (handle.includes("w")) left = start.left + start.width - minWidth;
    width = minWidth;
  }
  if (height < minHeight) {
    if (handle.includes("n")) top = start.top + start.height - minHeight;
    height = minHeight;
  }

  return clampCombatBarBox({ left, top, width, height }, viewport, opts);
}

/**
 * True when a pointer has moved far enough to count as a drag instead of a click.
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} current
 * @param {number} [threshold]
 * @returns {boolean}
 */
export function exceededCombatBarDragThreshold(start, current, threshold = COMBAT_BAR_DRAG_THRESHOLD_PX) {
  const dx = (Number(current?.x) || 0) - (Number(start?.x) || 0);
  const dy = (Number(current?.y) || 0) - (Number(start?.y) || 0);
  return Math.hypot(dx, dy) >= Math.max(0, Number(threshold) || 0);
}

/**
 * Read layout from a Storage-like object.
 * @param {{ getItem?: (key: string) => string | null } | null | undefined} storage
 * @returns {CombatBarLayout}
 */
export function readCombatBarLayout(storage) {
  try {
    const raw = storage?.getItem?.(COMBAT_BAR_LAYOUT_STORAGE_KEY);
    if (!raw) return defaultCombatBarLayout();
    return normalizeCombatBarLayout(JSON.parse(raw));
  } catch {
    return defaultCombatBarLayout();
  }
}

/**
 * Persist layout to a Storage-like object.
 * @param {{ setItem?: (key: string, value: string) => void } | null | undefined} storage
 * @param {unknown} layout
 * @returns {CombatBarLayout}
 */
export function writeCombatBarLayout(storage, layout) {
  const next = normalizeCombatBarLayout(layout);
  try {
    storage?.setItem?.(COMBAT_BAR_LAYOUT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
  return next;
}
