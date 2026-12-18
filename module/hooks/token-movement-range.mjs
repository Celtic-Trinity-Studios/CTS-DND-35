/**
 * Movement range overlay: highlights every square a token can reach with its
 * land speed while the token is hovered. Uses the 3.5e SRD 5-10-5 diagonal rule
 * when that setting is on, and respects walls when Foundry exposes the test.
 */

const OVERLAY_NAME = "cts-move-range";
const MOVE_COLOR = 0x3a86ff;
const FILL_ALPHA = 0.22;
const LINE_ALPHA = 0.7;
const LINE_WIDTH = 1.5;
const DIRECTIONS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

function settingEnabled(key, fallback = true) {
  try {
    return game.settings.get("cts-dnd-35", key) !== false;
  } catch {
    return fallback;
  }
}

function gridFeet() {
  const raw = Number(canvas.scene?.grid?.distance);
  return Number.isFinite(raw) && raw >= 5 ? raw : 5;
}

function tokenCenter(token) {
  const grid = canvas.grid?.size || 100;
  return token.center ?? { x: (token.x ?? 0) + grid / 2, y: (token.y ?? 0) + grid / 2 };
}

function blockedByWall(center, grid, fromX, fromY, toX, toY) {
  const backend = CONFIG.Canvas?.polygonBackends?.move;
  if (typeof backend?.testCollision !== "function") return false;
  try {
    return Boolean(backend.testCollision(
      { x: center.x + fromX * grid, y: center.y + fromY * grid },
      { x: center.x + toX * grid, y: center.y + toY * grid },
      { type: "move", mode: "any" },
    ));
  } catch {
    return false;
  }
}

/**
 * Dijkstra over grid squares relative to the token's starting square.
 * State includes the diagonal parity so the 5-10-5 rule is tracked exactly.
 * @returns {Set<string>} "x,y" offsets (excluding the start square) within budget.
 */
function reachableOffsets(token, budgetFt, feet) {
  const grid = canvas.grid?.size || 100;
  const center = tokenCenter(token);
  const fiveTenFive = settingEnabled("enforceD35Diagonals");
  const stateKey = (x, y, p) => `${x},${y},${p}`;
  const best = new Map([[stateKey(0, 0, 0), 0]]);
  const queue = [{ x: 0, y: 0, p: 0, cost: 0 }];
  const wallCache = new Map();
  const reached = new Set();

  while (queue.length) {
    let idx = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].cost < queue[idx].cost) idx = i;
    }
    const cur = queue.splice(idx, 1)[0];
    if (cur.cost > best.get(stateKey(cur.x, cur.y, cur.p))) continue;

    for (const [dx, dy] of DIRECTIONS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      const diagonal = dx !== 0 && dy !== 0;
      let step = feet;
      let np = cur.p;
      if (diagonal && fiveTenFive) {
        // 1st, 3rd, ... diagonal cost 5 ft; 2nd, 4th, ... cost 10 ft.
        step = cur.p === 0 ? feet : feet * 2;
        np = 1 - cur.p;
      }
      const ncost = cur.cost + step;
      if (ncost > budgetFt) continue;

      const nk = stateKey(nx, ny, np);
      if ((best.get(nk) ?? Infinity) <= ncost) continue;

      const wallKey = `${cur.x},${cur.y}>${nx},${ny}`;
      if (!wallCache.has(wallKey)) {
        wallCache.set(wallKey, blockedByWall(center, grid, cur.x, cur.y, nx, ny));
      }
      if (wallCache.get(wallKey)) continue;

      best.set(nk, ncost);
      queue.push({ x: nx, y: ny, p: np, cost: ncost });
      if (nx !== 0 || ny !== 0) reached.add(`${nx},${ny}`);
    }
  }
  return reached;
}

function paintCells(graphic, offsets, grid, width = 1, height = 1) {
  const w = Math.max(1, Math.round(Number(width) || 1));
  const h = Math.max(1, Math.round(Number(height) || 1));
  const startSet = new Set();
  for (let dx = 0; dx < w; dx++) {
    for (let dy = 0; dy < h; dy++) startSet.add(`${dx},${dy}`);
  }
  const expanded = new Set();
  for (const key of offsets) {
    const [x, y] = key.split(",").map(Number);
    for (let dx = 0; dx < w; dx++) {
      for (let dy = 0; dy < h; dy++) {
        const ck = `${x + dx},${y + dy}`;
        if (!startSet.has(ck)) expanded.add(ck);
      }
    }
  }
  const cells = [...expanded].map((key) => key.split(",").map(Number));
  if (typeof graphic.beginFill === "function") {
    // PIXI v7
    graphic.lineStyle(LINE_WIDTH, MOVE_COLOR, LINE_ALPHA);
    graphic.beginFill(MOVE_COLOR, FILL_ALPHA);
    for (const [x, y] of cells) graphic.drawRect(x * grid, y * grid, grid, grid);
    graphic.endFill();
    return;
  }
  // PIXI v8
  for (const [x, y] of cells) {
    graphic
      .rect(x * grid, y * grid, grid, grid)
      .fill({ color: MOVE_COLOR, alpha: FILL_ALPHA })
      .stroke({ width: LINE_WIDTH, color: MOVE_COLOR, alpha: LINE_ALPHA });
  }
}

function removeOverlay(token) {
  const existing = token.children?.find?.((child) => child?.name === OVERLAY_NAME);
  existing?.destroy?.();
}

/**
 * Whether the current user is allowed to view a token's movement range overlay.
 * GMs may inspect any token; players only see tokens they own.
 * @param {Token} token
 * @param {User} [user]
 * @returns {boolean}
 */
export function canSeeMoveRange(token, user = globalThis.game?.user) {
  if (!token) return false;
  if (user?.isGM) return true;
  return Boolean(token.isOwner || token.document?.isOwner || token.actor?.isOwner);
}

/**
 * Draw or remove the movement overlay for one token.
 * @param {Token} token
 * @param {boolean} active whether the token is currently hovered
 */
export function drawMoveRange(token, active = Boolean(token?.hover)) {
  if (!token) return;
  const speed = Number(token.actor?.system?.attributes?.speed?.land?.total) || 0;
  const ready = active
    && canSeeMoveRange(token)
    && settingEnabled("showMoveRange")
    && speed > 0
    && canvas.grid?.type !== 0
    && typeof PIXI !== "undefined";
  if (!ready) {
    removeOverlay(token);
    return;
  }

  const feet = gridFeet();
  const grid = canvas.grid?.size || 100;
  const w = token.document?.width || 1;
  const h = token.document?.height || 1;
  const diag = settingEnabled("enforceD35Diagonals") ? 1 : 0;
  const originKey = `${token.document?.x},${token.document?.y},${speed},${feet},${grid},${w},${h},${diag}`;
  const existing = token.children?.find?.((child) => child?.name === OVERLAY_NAME);
  if (existing && existing.ctsOriginKey === originKey) return;
  existing?.destroy?.();

  const graphic = new PIXI.Graphics();
  graphic.name = OVERLAY_NAME;
  graphic.ctsOriginKey = originKey;
  token.addChild(graphic);

  const offsets = reachableOffsets(token, speed, feet);
  paintCells(graphic, offsets, grid, w, h);
}

function safeDraw(token, active) {
  try {
    drawMoveRange(token, active);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Movement range overlay failed.", err);
  }
}

export function registerMoveRangeHooks() {
  Hooks.on("hoverToken", (token, hovered) => safeDraw(token, Boolean(hovered)));
  Hooks.on("refreshToken", (token) => safeDraw(token, Boolean(token?.hover)));
}
