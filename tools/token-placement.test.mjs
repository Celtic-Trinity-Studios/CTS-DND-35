import assert from "node:assert/strict";
import {
  actorHasTokenOnScene,
  buildTokenPlacementData,
  canOfferPlaceOnMap,
  placeActorTokenOnScene,
  registerTokenPlacementSockets,
  snapPlacementToGrid,
  userOwnsActor,
  validateTokenPlacementRequest,
} from "../module/hooks/token-placement.mjs";

const gm = { id: "gm1", isGM: true, role: 4 };
const player = { id: "p1", isGM: false, role: 1, viewedScene: "s1" };
const otherPlayer = { id: "p2", isGM: false, role: 1, viewedScene: "s1" };
const banned = { id: "p3", isGM: false, role: 0, viewedScene: "s1" };

const pc = {
  id: "a1",
  name: "Tordek",
  type: "character",
  ownership: { p1: 3 },
  prototypeToken: { width: 1, height: 1, actorLink: true, disposition: 1 },
};

const npc = {
  id: "a2",
  name: "Goblin",
  type: "npc",
  ownership: { p1: 3 },
  prototypeToken: { width: 1, height: 1 },
};

const activeScene = { id: "s1", active: true, grid: { size: 100 }, tokens: [] };
const inactiveViewedScene = { id: "s2", active: false, grid: { size: 100 }, tokens: [] };
const inactiveHiddenScene = { id: "s3", active: false, grid: { size: 100 }, tokens: [] };

// --- userOwnsActor ---
{
  assert.equal(userOwnsActor(pc, gm), true);
  assert.equal(userOwnsActor(pc, player), true);
  assert.equal(userOwnsActor(pc, otherPlayer), false);
  assert.equal(userOwnsActor({ ownership: { default: 3 } }, otherPlayer), true);
  assert.equal(
    userOwnsActor({ testUserPermission: (u, lvl) => u.id === "p2" && lvl === 3 }, otherPlayer),
    true,
  );
  assert.equal(userOwnsActor(null, player), false);
}

// --- actorHasTokenOnScene ---
{
  assert.equal(actorHasTokenOnScene("a1", activeScene), false);
  assert.equal(actorHasTokenOnScene("a1", { tokens: [{ actorId: "a1" }] }), true);
  assert.equal(actorHasTokenOnScene("a1", { tokens: { contents: [{ actor: { id: "a1" } }] } }), true);
  assert.equal(actorHasTokenOnScene("a1", { tokens: new Map([["t1", { actorId: "a1" }]]) }), true);
  assert.equal(actorHasTokenOnScene("a1", { tokens: [{ actorId: "a2" }] }), false);
}

// --- snapPlacementToGrid ---
{
  assert.deepEqual(snapPlacementToGrid(249, 101, 100, 1, 1), { x: 200, y: 100 });
  assert.deepEqual(snapPlacementToGrid(200, 200, 100, 2, 2), { x: 100, y: 100 });
  assert.deepEqual(snapPlacementToGrid(250, 250, 100, 2, 2), { x: 200, y: 200 });
  assert.deepEqual(snapPlacementToGrid(125, 75, 50, 1, 1), { x: 100, y: 50 });
}

// --- validateTokenPlacementRequest ---
{
  assert.deepEqual(
    validateTokenPlacementRequest({ actor: pc, scene: activeScene, user: player, enabled: true }),
    { ok: true },
  );
  assert.deepEqual(
    validateTokenPlacementRequest({
      actor: pc,
      scene: inactiveViewedScene,
      user: { ...player, viewedScene: "s2" },
      enabled: true,
    }),
    { ok: true },
  );
  assert.equal(
    validateTokenPlacementRequest({ actor: pc, scene: inactiveHiddenScene, user: player, enabled: true }).error,
    "CTSDND35.TokenPlacement.ErrorSceneUnavailable",
  );
  assert.equal(
    validateTokenPlacementRequest({ actor: pc, scene: activeScene, user: player, enabled: false }).error,
    "CTSDND35.TokenPlacement.ErrorDisabled",
  );
  assert.equal(
    validateTokenPlacementRequest({ actor: pc, scene: activeScene, user: banned, enabled: true }).error,
    "CTSDND35.TokenPlacement.ErrorNoPermission",
  );
  assert.equal(
    validateTokenPlacementRequest({
      actor: pc,
      scene: activeScene,
      user: player,
      senderUserId: "p2",
      enabled: true,
    }).error,
    "CTSDND35.TokenPlacement.ErrorNoPermission",
  );
  assert.equal(
    validateTokenPlacementRequest({ actor: pc, scene: activeScene, user: otherPlayer, enabled: true }).error,
    "CTSDND35.TokenPlacement.ErrorNoPermission",
  );
  assert.equal(
    validateTokenPlacementRequest({ actor: npc, scene: activeScene, user: player, enabled: true }).error,
    "CTSDND35.TokenPlacement.ErrorNotCharacter",
  );
  assert.equal(
    validateTokenPlacementRequest({
      actor: pc,
      scene: { ...activeScene, tokens: [{ actorId: "a1" }] },
      user: player,
      enabled: true,
    }).error,
    "CTSDND35.TokenPlacement.ErrorAlreadyOnScene",
  );
  assert.deepEqual(
    validateTokenPlacementRequest({
      actor: pc,
      scene: { ...activeScene, tokens: [{ actorId: "a1" }] },
      user: gm,
      enabled: false,
    }),
    { ok: true },
  );
  assert.deepEqual(
    validateTokenPlacementRequest({
      actor: npc,
      scene: activeScene,
      user: player,
      enabled: false,
      directCreate: true,
    }),
    { ok: true },
  );
}

// --- canOfferPlaceOnMap ---
{
  assert.equal(canOfferPlaceOnMap({ actor: pc, scene: activeScene, user: player, enabled: true, directCreate: false }), true);
  assert.equal(canOfferPlaceOnMap({ actor: npc, scene: activeScene, user: gm, enabled: true, directCreate: true }), false);
  assert.equal(
    canOfferPlaceOnMap({ actor: { ...pc, isToken: true }, scene: activeScene, user: player, enabled: true, directCreate: false }),
    false,
  );
  assert.equal(
    canOfferPlaceOnMap({
      actor: pc,
      scene: { ...activeScene, tokens: [{ actorId: "a1" }] },
      user: gm,
      enabled: true,
      directCreate: true,
    }),
    false,
  );
  assert.equal(canOfferPlaceOnMap({ actor: pc, scene: activeScene, user: player, enabled: false, directCreate: false }), false);
}

// --- buildTokenPlacementData (including v14 scene levels) ---
{
  const sceneWithLevels = {
    id: "sL",
    initialLevel: "lvl1",
    levels: new Map([
      ["lvl1", { id: "lvl1", elevation: { bottom: 0, top: 10 } }],
      ["lvl2", { id: "lvl2", elevation: { bottom: 10, top: 20 } }],
    ]),
  };
  const fallback = await buildTokenPlacementData(pc, sceneWithLevels, { x: 300, y: 400, levelId: "lvl2" });
  assert.equal(fallback.actorId, "a1");
  assert.equal(fallback.x, 300);
  assert.equal(fallback.y, 400);
  assert.equal(fallback.level, "lvl2");
  assert.equal(fallback.elevation, 10);
  assert.equal(fallback.sight.enabled, true);
  assert.equal(fallback.displayBars, 50);
  assert.equal(fallback.displayName, 50);
  assert.equal(fallback.bar1.attribute, "attributes.hp");

  let receivedOverrides = null;
  const actorWithMethod = {
    ...pc,
    async getTokenDocument(overrides) {
      receivedOverrides = overrides;
      return { toObject: () => ({ name: "Tordek", actorId: "a1", ...overrides }) };
    },
  };
  const built = await buildTokenPlacementData(actorWithMethod, sceneWithLevels, { x: 100, y: 200 });
  assert.deepEqual(receivedOverrides, {
    x: 100,
    y: 200,
    level: "lvl1",
    elevation: 0,
    sight: { enabled: true },
    bar1: { attribute: "attributes.hp" },
    displayBars: 50,
    displayName: 50,
  });
  assert.equal(built.level, "lvl1");
}

// --- Direct & GM socket placement ---
{
  const socketListeners = [];
  const createdCalls = [];
  const sceneTokens = [];
  const testScene = {
    id: "s1",
    active: true,
    grid: { size: 100 },
    tokens: sceneTokens,
    async createEmbeddedDocuments(type, docs) {
      createdCalls.push({ type, docs });
      const id = `tok${createdCalls.length}`;
      sceneTokens.push({ id, ...docs[0] });
      return [{ id }];
    },
  };

  let settingEnabled = true;
  let currentUser = gm;
  let activeGm = gm;

  globalThis.TokenDocument = { canUserCreate: (u) => Boolean(u?.isGM) };
  globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
  globalThis.foundry = { utils: { randomID: () => `req-${Date.now()}-${Math.random()}` } };
  globalThis.canvas = { ready: true, scene: testScene, level: { id: "" }, tokens: { get: () => null } };
  globalThis.game = {
    get user() { return currentUser; },
    users: {
      get activeGM() { return activeGm; },
      get: (id) => ({ gm1: gm, p1: player, p2: otherPlayer }[id] ?? null),
    },
    actors: { get: (id) => (id === "a1" ? pc : id === "a2" ? npc : null) },
    scenes: { get: (id) => (id === "s1" ? testScene : null) },
    settings: { get: () => settingEnabled },
    socket: {
      on: (_name, fn) => socketListeners.push(fn),
      emit: (_name, payload) => {
        const sender = currentUser.id;
        queueMicrotask(async () => {
          const saved = currentUser;
          // Deliver requests to GM, responses to target player
          if (payload.action === "placePlayerToken") currentUser = gm;
          else if (payload.targetUserId === "p1") currentUser = player;
          try {
            for (const fn of socketListeners) await fn(payload, sender);
          } finally {
            currentUser = saved;
          }
        });
      },
    },
  };

  registerTokenPlacementSockets();

  // Player places via GM socket bridge
  currentUser = player;
  const okRes = await placeActorTokenOnScene(pc, { scene: testScene, x: 240, y: 180, notify: false });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.tokenId, "tok1");
  assert.equal(createdCalls.length, 1);
  assert.equal(createdCalls[0].docs[0].x, 200);
  assert.equal(createdCalls[0].docs[0].y, 100);

  // Second placement by player on same scene is rejected
  currentUser = player;
  const dupRes = await placeActorTokenOnScene(pc, { scene: testScene, x: 400, y: 400, notify: false });
  assert.equal(dupRes.ok, false);
  assert.equal(dupRes.error, "CTSDND35.TokenPlacement.ErrorAlreadyOnScene");
  assert.equal(createdCalls.length, 1);

  // GM can still place directly even when a token exists
  currentUser = gm;
  const gmRes = await placeActorTokenOnScene(pc, { scene: testScene, x: 520, y: 310, notify: false });
  assert.equal(gmRes.ok, true);
  assert.equal(createdCalls.length, 2);

  // Reset tokens and test no active GM
  sceneTokens.length = 0;
  currentUser = player;
  activeGm = null;
  const noGmRes = await placeActorTokenOnScene(pc, { scene: testScene, x: 100, y: 100, notify: false });
  assert.equal(noGmRes.ok, false);
  assert.equal(noGmRes.error, "CTSDND35.TokenPlacement.ErrorNoGm");

  // Reset active GM and test disabled setting
  activeGm = gm;
  settingEnabled = false;
  const disabledRes = await placeActorTokenOnScene(pc, { scene: testScene, x: 100, y: 100, notify: false });
  assert.equal(disabledRes.ok, false);
  assert.equal(disabledRes.error, "CTSDND35.TokenPlacement.ErrorDisabled");
}

console.log("token-placement.test.mjs: all assertions passed");
