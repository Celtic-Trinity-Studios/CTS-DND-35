import test from "node:test";
import assert from "node:assert/strict";

import {
  applyWindowSneak,
  blindSpotSquares,
  facingVector,
  isInBlindSpot,
  sneakAttackEligibility,
  sneakDiceForActor,
  targetDeniedDex,
  targetImmuneToSneak,
} from "../module/helpers/sneak-attack.mjs";

test("Foundry rotation 0 faces south and 180 faces north", () => {
  assert.deepEqual(facingVector(0), { x: -Math.sin(0), y: Math.cos(0) });
  assert.ok(facingVector(0).y > 0.99);
  assert.ok(facingVector(180).y < -0.99);
  assert.ok(facingVector(270).x > 0.99);
});

test("rear squares are the blind spot and front squares are not", () => {
  const target = { x: 200, y: 200 };
  // Token faces south (rotation 0). North of the token is behind it.
  assert.equal(isInBlindSpot({ x: 200, y: 100 }, target, 0), true);
  assert.equal(isInBlindSpot({ x: 200, y: 300 }, target, 0), false);
  assert.equal(isInBlindSpot({ x: 300, y: 200 }, target, 0), false);
  // After turning to face north, south becomes the blind spot.
  assert.equal(isInBlindSpot({ x: 200, y: 300 }, target, 180), true);
  assert.equal(isInBlindSpot({ x: 200, y: 100 }, target, 180), false);
});

test("blindSpotSquares marks the rear arc around a medium token", () => {
  const token = { document: { x: 200, y: 200, width: 1, height: 1, rotation: 0 } };
  const cells = blindSpotSquares(token, { gridSize: 100, rangeSquares: 1 });
  const keys = new Set(cells.map(([x, y]) => `${x},${y}`));
  assert.equal(keys.has("0,-1"), true, "north square is behind a south-facing token");
  assert.equal(keys.has("0,1"), false, "south square is in front");
  assert.equal(keys.has("0,0"), false, "occupied square is omitted");
});

test("denied Dex and sneak immunity follow 3.5e conditions and types", () => {
  assert.equal(targetDeniedDex({ attributes: { combat: { flatFooted: true } } }), true);
  assert.equal(targetDeniedDex({ attributes: { ac: { dexMode: "loseBonus" } } }), true);
  assert.equal(targetDeniedDex({ details: { status: { conditions: { stunned: true } } } }), true);
  assert.equal(targetDeniedDex({ attributes: { combat: { flatFooted: false } } }), false);
  assert.equal(targetImmuneToSneak({ details: { creatureType: "undead" } }), true);
  assert.equal(targetImmuneToSneak({ details: { creatureType: "humanoid" } }), false);
});

test("sneak attack is selectable in the blind spot, while flanking, or when denied Dex", () => {
  const attacker = { items: [{ type: "class", name: "Rogue", system: { level: 3 } }] };
  assert.equal(sneakDiceForActor(attacker), 2);

  const targetToken = { document: { x: 200, y: 200, width: 1, height: 1, rotation: 0 }, center: { x: 250, y: 250 } };
  const behind = { document: { x: 200, y: 100, width: 1, height: 1 }, center: { x: 250, y: 150 } };
  const front = { document: { x: 200, y: 300, width: 1, height: 1 }, center: { x: 250, y: 350 } };
  const human = { system: { details: { creatureType: "humanoid" }, attributes: { combat: {} } } };

  const rear = sneakAttackEligibility({
    attacker,
    target: human,
    attackerToken: behind,
    targetToken,
  });
  assert.equal(rear.eligible, true);
  assert.equal(rear.inBlindSpot, true);

  const face = sneakAttackEligibility({
    attacker,
    target: human,
    attackerToken: front,
    targetToken,
  });
  assert.equal(face.eligible, false);

  const flanked = sneakAttackEligibility({
    attacker,
    target: human,
    attackerToken: front,
    targetToken,
    flanking: true,
  });
  assert.equal(flanked.eligible, true);

  const flat = sneakAttackEligibility({
    attacker,
    target: { system: { details: { creatureType: "humanoid" }, attributes: { combat: { flatFooted: true } } } },
    attackerToken: front,
    targetToken,
  });
  assert.equal(flat.eligible, true);
  assert.equal(flat.deniedDex, true);

  const farShot = sneakAttackEligibility({
    attacker,
    target: human,
    attackerToken: behind,
    targetToken,
    isRanged: true,
    distanceFt: 35,
  });
  assert.equal(farShot.eligible, false);
  assert.equal(farShot.outOfRange, true);
});

test("applyWindowSneak adds or strips sneak dice without using the sheet toggle", () => {
  const attack = {
    mode: { isRanged: false },
    damageFormula: "1d8 + 3",
    notes: ["Flanking +2"],
    derived: {
      damageFormula: "1d8 + 3",
      damageFormulaNoSneak: "1d8 + 3",
      sneakDamageFormula: "",
    },
  };
  const on = applyWindowSneak(attack, { sneakOn: true, sneakDice: 2 });
  assert.equal(on.damageFormula, "1d8 + 3 + 2d6");
  assert.equal(on.sneakDamageFormula, "2d6");
  assert.match(on.notes.join(" "), /Sneak attack \+2d6/);

  const sheetOn = applyWindowSneak(
    {
      ...attack,
      damageFormula: "1d8 + 3 + 2d6",
      notes: ["Sneak attack +2d6"],
      derived: { damageFormula: "1d8 + 3 + 2d6", damageFormulaNoSneak: "1d8 + 3", sneakDamageFormula: "2d6" },
    },
    { sneakOn: false, sneakDice: 2 },
  );
  assert.equal(sheetOn.damageFormula, "1d8 + 3");
  assert.equal(sheetOn.sneakDamageFormula, "");
  assert.equal(sheetOn.notes.some((note) => /sneak attack/i.test(note)), false);
});
