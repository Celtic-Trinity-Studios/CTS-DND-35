/**
 * Target ring overlay: draws a crisp circular reticle around any token
 * targeted by the current user (e.g. pressing T while hovering).
 * Supports both PIXI v8 (Foundry v14) and PIXI v7.
 */

const RING_NAME = "cts-target-ring";
const OUTER_COLOR = 0xe63946;
const INNER_COLOR = 0xffd166;
const SHADOW_COLOR = 0x120607;

function showTargetRingEnabled() {
  try {
    return game.settings.get("cts-dnd-35", "showTargetRing") !== false;
  } catch {
    return true;
  }
}

function isTargetedByCurrentUser(token) {
  if (!token || !globalThis.game?.user) return false;
  if (game.user.targets?.has?.(token)) return true;
  if (token.targeted?.has?.(game.user)) return true;
  return false;
}

function removeRing(token) {
  const existing = token?.children?.find?.((child) => child?.name === RING_NAME);
  existing?.destroy?.();
}

function strokeEllipse(g, cx, cy, rx, ry, width, color, alpha) {
  if (typeof g.lineStyle === "function" && typeof g.drawEllipse === "function") {
    g.lineStyle(width, color, alpha);
    g.drawEllipse(cx, cy, rx, ry);
    return;
  }
  g.ellipse(cx, cy, rx, ry).stroke({ width, color, alpha });
}

function strokeLine(g, x1, y1, x2, y2, width, color, alpha) {
  if (typeof g.lineStyle === "function") {
    g.lineStyle(width, color, alpha);
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    return;
  }
  g.moveTo(x1, y1).lineTo(x2, y2).stroke({ width, color, alpha });
}

/**
 * Draw or remove the target ring for a single token.
 * @param {Token} token
 */
export function drawTargetRing(token) {
  if (!token || token.destroyed) return;
  if (!showTargetRingEnabled() || !isTargetedByCurrentUser(token) || typeof PIXI === "undefined") {
    removeRing(token);
    return;
  }

  const grid = canvas?.grid?.size || 100;
  const w = Math.max(0.25, Number(token.document?.width) || 1) * grid;
  const h = Math.max(0.25, Number(token.document?.height) || 1) * grid;
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 + Math.max(3, grid * 0.04);
  const ry = h / 2 + Math.max(3, grid * 0.04);
  const key = `${w},${h},${grid}`;

  const existing = token.children?.find?.((child) => child?.name === RING_NAME);
  if (existing && existing.ctsRingKey === key) return;
  existing?.destroy?.();

  const g = new PIXI.Graphics();
  g.name = RING_NAME;
  g.ctsRingKey = key;
  if ("eventMode" in g) g.eventMode = "none";
  if ("interactive" in g) g.interactive = false;
  g.interactiveChildren = false;

  const scale = Math.max(0.75, Math.min(2, grid / 100));
  const tickLen = Math.max(8, Math.round(12 * scale));
  const tickIn = Math.max(3, Math.round(4 * scale));

  // Dark contrast halo so the ring pops on bright or dark maps
  strokeEllipse(g, cx, cy, rx, ry, 7 * scale, SHADOW_COLOR, 0.55);
  // Primary crimson ring
  strokeEllipse(g, cx, cy, rx, ry, 3.5 * scale, OUTER_COLOR, 0.95);
  // Subtle inner gold highlight ring
  strokeEllipse(g, cx, cy, Math.max(4, rx - 3 * scale), Math.max(4, ry - 3 * scale), 1.4 * scale, INNER_COLOR, 0.78);

  // Cardinal reticle ticks (N, S, W, E)
  const ticks = [
    [cx, cy - ry + tickIn, cx, cy - ry - tickLen],
    [cx, cy + ry - tickIn, cx, cy + ry + tickLen],
    [cx - rx + tickIn, cy, cx - rx - tickLen, cy],
    [cx + rx - tickIn, cy, cx + rx + tickLen, cy],
  ];
  for (const [x1, y1, x2, y2] of ticks) {
    strokeLine(g, x1, y1, x2, y2, 5 * scale, SHADOW_COLOR, 0.55);
    strokeLine(g, x1, y1, x2, y2, 2.5 * scale, OUTER_COLOR, 0.95);
  }

  token.addChild(g);
}

/**
 * Redraw target rings on every token in the active scene.
 */
export function refreshAllTargetRings() {
  for (const token of canvas?.tokens?.placeables || []) {
    try {
      drawTargetRing(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Target ring refresh failed.", err);
    }
  }
}

export function registerTargetRingHooks() {
  const safeDraw = (token) => {
    try {
      drawTargetRing(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Target ring failed.", err);
    }
  };

  Hooks.on("targetToken", (user, token) => {
    if (user?.id && game.user?.id && user.id !== game.user.id) return;
    safeDraw(token);
  });
  Hooks.on("refreshToken", safeDraw);
  Hooks.on("canvasReady", refreshAllTargetRings);
}
