import assert from "node:assert/strict";
import {
  buildActorTypeConversionSystem,
  buildPrototypeTokenConversionPatch,
  canConvertActorType,
  getOppositeActorType,
} from "../module/helpers/actor-type.mjs";

// --- getOppositeActorType ---
assert.equal(getOppositeActorType("character"), "npc");
assert.equal(getOppositeActorType("npc"), "character");
assert.equal(getOppositeActorType("vehicle"), null);
assert.equal(getOppositeActorType(null), null);

// --- canConvertActorType ---
const worldPc = { id: "a1", type: "character", isToken: false };
const worldNpc = { id: "a2", type: "npc", isToken: false };
const tokenNpc = { id: "a3", type: "npc", isToken: true };
const packNpc = { id: "a4", type: "npc", isToken: false, pack: "world.npcs" };
const lockedPacks = { get: (id) => (id === "world.npcs" ? { locked: true } : null) };
const unlockedPacks = { get: (id) => (id === "world.npcs" ? { locked: false } : null) };

assert.equal(canConvertActorType(worldPc, { isGM: true }), true);
assert.equal(canConvertActorType(worldNpc, { isGM: true }), true);
assert.equal(canConvertActorType(worldPc, { isGM: false }), false);
assert.equal(canConvertActorType(worldNpc, { isGM: false }), false);
assert.equal(canConvertActorType(tokenNpc, { isGM: true }), false);
assert.equal(canConvertActorType({ id: "x", type: "other" }, { isGM: true }), false);
assert.equal(canConvertActorType(null, { isGM: true }), false);
assert.equal(canConvertActorType(packNpc, { isGM: true, packs: lockedPacks }), false);
assert.equal(canConvertActorType(packNpc, { isGM: true, packs: unlockedPacks }), true);

// --- buildActorTypeConversionSystem ---
{
  const npcSys = {
    abilities: { str: { value: 16 } },
    details: { race: "Orc", cr: "1", xpValue: 400, level: { value: 1, xp: 0 } },
    merchant: { enabled: true },
  };
  const converted = buildActorTypeConversionSystem(npcSys, "npc", "character");
  assert.equal(converted.details.xpValue, null, "NPC defeat-XP override cleared on NPC -> PC");
  assert.equal(converted.details.level.xp, 0, "PC level.xp untouched");
  assert.equal(converted.abilities.str.value, 16, "Stats preserved");
  assert.equal(npcSys.details.xpValue, 400, "Original source system not mutated");
}

{
  const pcSys = {
    abilities: { int: { value: 18 } },
    details: { race: "Elf", deity: "Corellon", level: { value: 5, xp: 10500 } },
  };
  const converted = buildActorTypeConversionSystem(pcSys, "character", "npc");
  assert.equal(converted.details.level.xp, 10500, "PC XP preserved when converting to NPC");
  assert.equal(converted.details.deity, "Corellon", "Details preserved");
  assert.equal(converted.abilities.int.value, 18, "Stats preserved");
  assert.notEqual(converted, pcSys, "Returns a fresh clone");
}

// --- buildPrototypeTokenConversionPatch ---
{
  assert.deepEqual(
    buildPrototypeTokenConversionPatch({ actorLink: false, sight: { enabled: false } }, "character"),
    { "prototypeToken.actorLink": true, "prototypeToken.sight.enabled": true },
  );
  assert.equal(
    buildPrototypeTokenConversionPatch({ actorLink: true, sight: { enabled: true } }, "character"),
    null,
  );
  assert.equal(
    buildPrototypeTokenConversionPatch(
      { actorLink: false, sight: { enabled: false } },
      "character",
      { updateTokenDefaults: false },
    ),
    null,
  );
  assert.equal(
    buildPrototypeTokenConversionPatch({ actorLink: true }, "npc"),
    null,
    "Does not unlink PC -> NPC unless requested",
  );
  assert.deepEqual(
    buildPrototypeTokenConversionPatch({ actorLink: true }, "npc", { unlinkToken: true }),
    { "prototypeToken.actorLink": false },
  );
  assert.equal(
    buildPrototypeTokenConversionPatch({ actorLink: false }, "npc", { unlinkToken: true }),
    null,
  );
}

console.log("actor-type tests passed");
