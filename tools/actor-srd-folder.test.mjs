import assert from "node:assert/strict";
import {
  findActorSceneFolder,
  isSrdCompendiumActorSource,
} from "../module/hooks/actor-srd-folder.mjs";

// isSrdCompendiumActorSource
assert.equal(isSrdCompendiumActorSource("Compendium.cts-dnd-35.srd-monsters.Actor.abc123"), true);
assert.equal(isSrdCompendiumActorSource("Compendium.cts-dnd-35.srd-extra.Actor.xyz"), true);
assert.equal(isSrdCompendiumActorSource("Compendium.world.custom-npcs.Actor.abc123"), false);
assert.equal(isSrdCompendiumActorSource("Compendium.other-mod.srd-monsters.Actor.abc123"), false);
assert.equal(isSrdCompendiumActorSource(""), false);
assert.equal(isSrdCompendiumActorSource(null), false);

// findActorSceneFolder
const itemFolder = { id: "i1", type: "Item", name: "Goblin Cave", folder: null };
const nestedActorFolder = { id: "a1", type: "Actor", name: "Goblin Cave", folder: { id: "p1" } };
const topActorFolder = { id: "a2", type: "Actor", name: "goblin cave", folder: null };

assert.equal(findActorSceneFolder([itemFolder, nestedActorFolder, topActorFolder], "Goblin Cave")?.id, "a2");
assert.equal(findActorSceneFolder([itemFolder, nestedActorFolder], "Goblin Cave")?.id, "a1");
assert.equal(findActorSceneFolder([itemFolder], "Goblin Cave"), null);
assert.equal(findActorSceneFolder([topActorFolder], ""), null);

console.log("actor-srd-folder tests passed");
