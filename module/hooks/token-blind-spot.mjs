/**
 * Hover overlay for a token's rear blind spot, used to judge sneak attack.
 * Denied-Dex targets light every nearby square instead of only the rear arc.
 */

import {
  BLIND_SPOT_RANGE_SQUARES,
  blindSpotSquares,
  facingVector,
  targetDeniedDex,
  tokenRotationDeg,
} from "../helpers/sneak-attack.mjs";

const OVERLAY_NAME = "cts-blind-spot";
const BLIND_COLOR = 0x7b2d8e;
const DENIED_COLOR = 0xc9a227;
const ATTACKER_COLOR = 0xe85d04;
const FILL_ALPHA = 0.28;
const LINE_ALPHA = 0.85;
const LINE_WIDTH = 1.5;

function settingEnabled() {
  try {
    return game.settings.get("cts-dnd-35", "showBlindSpot") !== false;
  } catch {
    return true;
  }
}

function removeOverlay(token) {
  const existing = token?.children?.find?.((child) => child?.name === OVERLAY_NAME);
  existing?.destroy?.();
}

function paintCells(graphic, cells, grid, color) {
  if (!cells.length) return;
  if (typeof graphic.beginFill === "function") {
    graphic.lineStyle(LINE_WIDTH, color, LINE_ALPHA);
    graphic.beginFill(color, FILL_ALPHA);
    for (const [x, y] of cells) graphic.drawRect(x * grid, y * grid, grid, grid);
    graphic.endFill();
    return;
  }
  for (const [x, y] of cells) {
    graphic
      .rect(x * grid, y * grid, grid, grid)
      .fill({ color, alpha: FILL_ALPHA })
      .stroke({ width: LINE_WIDTH, color, alpha: LINE_ALPHA });
  }
}

function paintFacing(graphic, token, grid) {
  const doc = token.document ?? token;
  const width = Math.max(1, Number(doc.width) || 1);
  const height = Math.max(1, Number(doc.height) || 1);
  const cx = (width * grid) / 2;
  const cy = (height * grid) / 2;
  const facing = facingVector(tokenRotationDeg(token));
  const reach = Math.min(width, height) * grid * 0.42;
  const tipX = cx + facing.x * reach;
  const tipY = cy + facing.y * reach;
  const leftX = cx + facing.x * reach * 0.45 - facing.y * 8;
  const leftY = cy + facing.y * reach * 0.45 + facing.x * 8;
  const rightX = cx + facing.x * reach * 0.45 + facing.y * 8;
  const rightY = cy + facing.y * reach * 0.45 - facing.x * 8;
  if (typeof graphic.lineStyle === "function") {
    graphic.lineStyle(2, 0xf4e8c1, 0.95);
    graphic.moveTo(leftX, leftY);
    graphic.lineTo(tipX, tipY);
    graphic.lineTo(rightX, rightY);
    return;
  }
  graphic.moveTo(leftX, leftY).lineTo(tipX, tipY).lineTo(rightX, rightY).stroke({ width: 2, color: 0xf4e8c1, alpha: 0.95 });
}

function selectedAttackerToken(hovered) {
  const controlled = canvas?.tokens?.controlled ?? [];
  const owned = controlled.find((token) => token?.actor && token.id !== hovered?.id && (token.actor.isOwner || game.user?.isGM));
  return owned ?? null;
}

function attackerOccupiesCell(attacker, hovered, gx, gy, grid) {
  if (!attacker) return false;
  const doc = attacker.document ?? attacker;
  const hoverDoc = hovered.document ?? hovered;
  const originGx = Math.round((Number(hoverDoc.x) || 0) / grid);
  const originGy = Math.round((Number(hoverDoc.y) || 0) / grid);
  const atkGx = Math.round((Number(doc.x) || 0) / grid);
  const atkGy = Math.round((Number(doc.y) || 0) / grid);
  const width = Math.max(1, Math.round(Number(doc.width) || 1));
  const height = Math.max(1, Math.round(Number(doc.height) || 1));
  const cellGx = originGx + gx;
  const cellGy = originGy + gy;
  return cellGx >= atkGx && cellGx < atkGx + width && cellGy >= atkGy && cellGy < atkGy + height;
}

/**
 * Draw or remove the blind-spot overlay for one token.
 * @param {Token} token
 * @param {boolean} active
 */
export function drawBlindSpot(token, active = Boolean(token?.hover)) {
  if (!token) return;
  const gridType = canvas.grid?.type ?? canvas.scene?.grid?.type;
  const ready = active
    && settingEnabled()
    && token.actor
    && (token.visible || game.user?.isGM)
    && gridType !== 0
    && typeof PIXI !== "undefined";
  if (!ready) {
    removeOverlay(token);
    return;
  }

  const grid = canvas.grid?.size || 100;
  const deniedDex = targetDeniedDex(token.actor.system || {});
  const cells = blindSpotSquares(token, {
    gridSize: grid,
    rangeSquares: BLIND_SPOT_RANGE_SQUARES,
    allAround: deniedDex,
  });
  const attacker = selectedAttackerToken(token);
  const originKey = [
    token.document?.x,
    token.document?.y,
    token.document?.rotation,
    token.document?.width,
    token.document?.height,
    deniedDex ? 1 : 0,
    attacker?.id || "",
    attacker?.document?.x,
    attacker?.document?.y,
    grid,
  ].join(",");

  const existing = token.children?.find?.((child) => child?.name === OVERLAY_NAME);
  if (existing && existing.ctsOriginKey === originKey) return;
  existing?.destroy?.();

  const graphic = new PIXI.Graphics();
  graphic.name = OVERLAY_NAME;
  graphic.ctsOriginKey = originKey;
  token.addChild(graphic);

  const baseColor = deniedDex ? DENIED_COLOR : BLIND_COLOR;
  const attackerCells = [];
  const otherCells = [];
  for (const cell of cells) {
    if (attackerOccupiesCell(attacker, token, cell[0], cell[1], grid)) attackerCells.push(cell);
    else otherCells.push(cell);
  }
  paintCells(graphic, otherCells, grid, baseColor);
  paintCells(graphic, attackerCells, grid, ATTACKER_COLOR);
  paintFacing(graphic, token, grid);
}

function safeDraw(token, active) {
  try {
    drawBlindSpot(token, active);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Blind-spot overlay failed.", err);
  }
}

export function refreshHoveredBlindSpot() {
  const hovered = canvas?.tokens?.hover;
  if (hovered) safeDraw(hovered, true);
}

export function registerBlindSpotHooks() {
  Hooks.on("hoverToken", (token, hovered) => safeDraw(token, Boolean(hovered)));
  Hooks.on("refreshToken", (token) => safeDraw(token, Boolean(token?.hover)));
  Hooks.on("controlToken", () => refreshHoveredBlindSpot());
  Hooks.on("updateToken", (doc) => {
    const hovered = canvas?.tokens?.hover;
    if (!hovered) return;
    if (doc.id === hovered.id || canvas.tokens?.controlled?.some((token) => token.id === doc.id)) {
      safeDraw(hovered, true);
    }
  });
}
