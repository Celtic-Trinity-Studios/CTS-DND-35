import test from "node:test";
import assert from "node:assert/strict";

import {
  canSeeMoveRange,
  drawMoveRange,
} from "../module/hooks/token-movement-range.mjs";

const gmUser = { isGM: true };
const playerUser = { isGM: false };

function makeToken({ isOwner = false, docOwner = false, actorOwner = false, speed = 30, hover = true } = {}) {
  const token = {
    isOwner,
    hover,
    x: 200,
    y: 200,
    document: { isOwner: docOwner, x: 200, y: 200, width: 1, height: 1 },
    actor: {
      isOwner: actorOwner,
      system: { attributes: { speed: { land: { total: speed } } } },
    },
    children: [],
    addChild(child) {
      this.children.push(child);
    },
  };
  return token;
}

class FakeGraphics {
  constructor() {
    this.destroyed = false;
    this.rects = [];
  }
  rect(x, y, w, h) {
    this.rects.push([x, y, w, h]);
    return this;
  }
  fill() { return this; }
  stroke() { return this; }
  destroy() {
    this.destroyed = true;
  }
}

function withFoundryGlobals(user, fn) {
  const prev = {
    game: globalThis.game,
    canvas: globalThis.canvas,
    CONFIG: globalThis.CONFIG,
    PIXI: globalThis.PIXI,
  };
  globalThis.game = {
    user,
    settings: { get: () => true },
  };
  globalThis.canvas = {
    grid: { type: 1, size: 100 },
    scene: { grid: { distance: 5 } },
  };
  globalThis.CONFIG = { Canvas: {} };
  globalThis.PIXI = { Graphics: FakeGraphics };
  try {
    fn();
  } finally {
    for (const [key, value] of Object.entries(prev)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
}

test("canSeeMoveRange allows GMs for any token", () => {
  assert.equal(canSeeMoveRange(makeToken({ isOwner: false }), gmUser), true);
  assert.equal(canSeeMoveRange(makeToken({ isOwner: true }), gmUser), true);
  assert.equal(canSeeMoveRange(null, gmUser), false);
});

test("canSeeMoveRange restricts players to tokens they own", () => {
  assert.equal(canSeeMoveRange(makeToken({ isOwner: false }), playerUser), false);
  assert.equal(canSeeMoveRange(makeToken({ isOwner: true }), playerUser), true);
  assert.equal(canSeeMoveRange(makeToken({ docOwner: true }), playerUser), true);
  assert.equal(canSeeMoveRange(makeToken({ actorOwner: true }), playerUser), true);
});

test("drawMoveRange does not draw overlay for unowned tokens hovered by a player", () => {
  const npcToken = makeToken({ isOwner: false, speed: 30, hover: true });
  const existing = {
    name: "cts-move-range",
    destroyed: false,
    destroy() { this.destroyed = true; },
  };
  npcToken.children.push(existing);

  withFoundryGlobals(playerUser, () => {
    drawMoveRange(npcToken, true);
  });

  assert.equal(existing.destroyed, true);
  assert.equal(npcToken.children.filter((c) => !c.destroyed).length, 0);
});

test("drawMoveRange draws overlay for owned tokens for a player and any token for a GM", () => {
  const ownedToken = makeToken({ isOwner: true, speed: 10, hover: true });
  withFoundryGlobals(playerUser, () => {
    drawMoveRange(ownedToken, true);
  });
  assert.equal(ownedToken.children.length, 1);
  assert.equal(ownedToken.children[0].name, "cts-move-range");
  assert.ok(ownedToken.children[0].rects.length > 0);

  const npcToken = makeToken({ isOwner: false, speed: 10, hover: true });
  withFoundryGlobals(gmUser, () => {
    drawMoveRange(npcToken, true);
  });
  assert.equal(npcToken.children.length, 1);
  assert.equal(npcToken.children[0].name, "cts-move-range");
  assert.ok(npcToken.children[0].rects.length > 0);
});
