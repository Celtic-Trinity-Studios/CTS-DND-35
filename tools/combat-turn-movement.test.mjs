import test from "node:test";
import assert from "node:assert/strict";

import {
  canUserMoveToken,
  combatAppliesToScene,
  findActiveCombatForScene,
  playerControlsCombatant,
  playerIsInCombat,
  updateMovesToken,
} from "../module/helpers/combat-turn-movement.mjs";

const gm = { id: "gm1", isGM: true };
const alice = { id: "p1", isGM: false };
const bob = { id: "p2", isGM: false };
const carol = { id: "p3", isGM: false };

function combatant({ id, players = [], actorId = id } = {}) {
  return {
    id,
    actorId,
    players: players.map((playerId) => ({ id: playerId })),
    actor: {
      ownership: Object.fromEntries(players.map((playerId) => [playerId, 3])),
    },
  };
}

function makeCombat({
  started = true,
  active = true,
  sceneId = "scene-a",
  current = null,
  combatants = [],
} = {}) {
  return {
    started,
    active,
    scene: { id: sceneId },
    combatant: current,
    combatants,
  };
}

const aliceToken = { id: "tok-alice", parent: { id: "scene-a" } };
const otherSceneToken = { id: "tok-alice", parent: { id: "scene-b" } };

test("GMs can always move tokens during combat", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const bobCombatant = combatant({ id: "c-bob", players: ["p2"] });
  const combat = makeCombat({ current: bobCombatant, combatants: [aliceCombatant, bobCombatant] });
  assert.equal(
    canUserMoveToken({
      user: gm,
      tokenDoc: aliceToken,
      combats: [combat],
      settingEnabled: true,
    }),
    true,
  );
});

test("players can move freely when the setting is off or combat has not started", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const bobCombatant = combatant({ id: "c-bob", players: ["p2"] });
  const started = makeCombat({ current: bobCombatant, combatants: [aliceCombatant, bobCombatant] });
  const pending = makeCombat({
    started: false,
    current: bobCombatant,
    combatants: [aliceCombatant, bobCombatant],
  });

  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: aliceToken,
      combats: [started],
      settingEnabled: false,
    }),
    true,
  );
  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: aliceToken,
      combats: [pending],
      settingEnabled: true,
    }),
    true,
  );
});

test("a player in combat can move on their own turn", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const bobCombatant = combatant({ id: "c-bob", players: ["p2"] });
  const combat = makeCombat({ current: aliceCombatant, combatants: [aliceCombatant, bobCombatant] });

  assert.equal(playerControlsCombatant(alice, aliceCombatant), true);
  assert.equal(playerIsInCombat(alice, combat), true);
  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: aliceToken,
      combats: [combat],
      settingEnabled: true,
    }),
    true,
  );
});

test("a player in combat cannot move when it is someone else's turn", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const bobCombatant = combatant({ id: "c-bob", players: ["p2"] });
  const npcCombatant = combatant({ id: "c-goblin", players: [] });
  const playerTurn = makeCombat({ current: bobCombatant, combatants: [aliceCombatant, bobCombatant] });
  const npcTurn = makeCombat({ current: npcCombatant, combatants: [aliceCombatant, npcCombatant] });

  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: aliceToken,
      combats: [playerTurn],
      settingEnabled: true,
    }),
    false,
  );
  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: aliceToken,
      combats: [npcTurn],
      settingEnabled: true,
    }),
    false,
  );
});

test("players who are not in the encounter can still move", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const combat = makeCombat({ current: aliceCombatant, combatants: [aliceCombatant] });
  assert.equal(playerIsInCombat(carol, combat), false);
  assert.equal(
    canUserMoveToken({
      user: carol,
      tokenDoc: { id: "tok-carol", parent: { id: "scene-a" } },
      combats: [combat],
      settingEnabled: true,
    }),
    true,
  );
});

test("the lock applies only to combat on the token's scene", () => {
  const aliceCombatant = combatant({ id: "c-alice", players: ["p1"] });
  const bobCombatant = combatant({ id: "c-bob", players: ["p2"] });
  const combat = makeCombat({ current: bobCombatant, combatants: [aliceCombatant, bobCombatant] });

  assert.equal(combatAppliesToScene(combat, "scene-a"), true);
  assert.equal(combatAppliesToScene(combat, "scene-b"), false);
  assert.equal(findActiveCombatForScene([combat], "scene-b"), null);
  assert.equal(
    canUserMoveToken({
      user: alice,
      tokenDoc: otherSceneToken,
      combats: [combat],
      settingEnabled: true,
    }),
    true,
  );
});

test("position, elevation, and level updates count as movement", () => {
  assert.equal(updateMovesToken({ x: 100 }), true);
  assert.equal(updateMovesToken({ y: 200 }), true);
  assert.equal(updateMovesToken({ elevation: 10 }), true);
  assert.equal(updateMovesToken({ level: "lvl2" }), true);
  assert.equal(updateMovesToken({ rotation: 90, width: 2 }), false);
  assert.equal(updateMovesToken({}), false);
});
