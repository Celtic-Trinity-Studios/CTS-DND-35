import assert from "node:assert/strict";
import {
  PARTY_ACTOR_FOLDER_NAME,
  findPartyActorFolder,
  isPartyFolderMaintainer,
  shouldPlaceCharacterInPartyFolder,
} from "../module/hooks/actor-party-folder.mjs";

assert.equal(PARTY_ACTOR_FOLDER_NAME, "Party");

const itemFolder = { id: "i1", type: "Item", name: "Party", folder: null };
const nestedActorFolder = { id: "a1", type: "Actor", name: "Party", folder: { id: "p1" } };
const topActorFolder = { id: "a2", type: "Actor", name: "party", folder: null };
const sceneFolder = { id: "a3", type: "Actor", name: "Goblin Cave", folder: null };

assert.equal(findPartyActorFolder([itemFolder, nestedActorFolder, topActorFolder])?.id, "a2");
assert.equal(findPartyActorFolder([itemFolder, nestedActorFolder])?.id, "a1");
assert.equal(findPartyActorFolder([itemFolder, sceneFolder]), null);
assert.equal(findPartyActorFolder([]), null);
assert.equal(findPartyActorFolder(null), null);

assert.equal(shouldPlaceCharacterInPartyFolder({ type: "character" }), true);
assert.equal(shouldPlaceCharacterInPartyFolder({ type: "npc" }), false);
assert.equal(shouldPlaceCharacterInPartyFolder({ type: "character", folder: { id: "a2" } }), false);
assert.equal(shouldPlaceCharacterInPartyFolder({ type: "character", pack: "world.heroes" }), false);
assert.equal(shouldPlaceCharacterInPartyFolder({ type: "character", isEmbedded: true }), false);
assert.equal(shouldPlaceCharacterInPartyFolder({ type: "character", isToken: true }), false);
assert.equal(shouldPlaceCharacterInPartyFolder(null), false);

const gm = { id: "g1", isGM: true };
const otherGm = { id: "g2", isGM: true };
const player = { id: "p1", isGM: false };
assert.equal(isPartyFolderMaintainer(gm, gm), true);
assert.equal(isPartyFolderMaintainer(gm, null), true);
assert.equal(isPartyFolderMaintainer(otherGm, gm), false);
assert.equal(isPartyFolderMaintainer(player, gm), false);
assert.equal(isPartyFolderMaintainer(null, gm), false);

console.log("actor-party-folder tests passed");
