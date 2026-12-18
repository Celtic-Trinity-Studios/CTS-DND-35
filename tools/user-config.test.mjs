import assert from "node:assert/strict";
import {
  buildNewCharacterData,
  buildPlayerActorCreatePermissions,
  isUserConfigApp,
  removePronounsField,
} from "../module/hooks/user-config.mjs";

// --- isUserConfigApp ---
{
  class UserConfig {}
  assert.equal(isUserConfigApp(new UserConfig(), null), true);
  assert.equal(isUserConfigApp({ documentName: "User" }, null), true);
  assert.equal(isUserConfigApp({ document: { documentName: "User" } }, null), true);
  assert.equal(isUserConfigApp({ id: "UserConfig-User-abc" }, null), true);
  assert.equal(isUserConfigApp(null, { classList: { contains: (c) => c === "user-config" } }), true);
  assert.equal(isUserConfigApp(null, { id: "user-config" }), true);
  assert.equal(isUserConfigApp({ id: "actor-sheet", documentName: "Actor" }, { id: "actor-sheet" }), false);
}

// --- removePronounsField ---
{
  let removed = 0;
  const group = { remove() { removed += 1; } };
  const input = { closest: (sel) => (sel === ".form-group" ? group : null) };
  const label = { closest: (sel) => (sel === ".form-group" ? group : null) };
  const root = { querySelectorAll: () => [input, label] };

  assert.equal(removePronounsField(root), 1);
  assert.equal(removed, 1);
  assert.equal(removePronounsField(null), 0);
}

// --- buildPlayerActorCreatePermissions ---
{
  const fresh = buildPlayerActorCreatePermissions({});
  assert.equal(fresh.changed, true);
  assert.deepEqual(fresh.permissions.ACTOR_CREATE, [1, 2, 3, 4]);

  const partial = buildPlayerActorCreatePermissions({ ACTOR_CREATE: [3, 4], ITEM_CREATE: [4] });
  assert.equal(partial.changed, true);
  assert.deepEqual(partial.permissions.ACTOR_CREATE, [1, 2, 3, 4]);
  assert.deepEqual(partial.permissions.ITEM_CREATE, [4]);

  const already = buildPlayerActorCreatePermissions({ ACTOR_CREATE: [1, 2, 3, 4] });
  assert.equal(already.changed, false);
  assert.deepEqual(already.permissions.ACTOR_CREATE, [1, 2, 3, 4]);

  // Does not mutate caller's object
  const orig = { ACTOR_CREATE: [3, 4] };
  buildPlayerActorCreatePermissions(orig);
  assert.deepEqual(orig.ACTOR_CREATE, [3, 4]);
}

// --- buildNewCharacterData ---
{
  const selfData = buildNewCharacterData({ id: "u1", name: "Zaito" }, { actingUserIsGM: false });
  assert.equal(selfData.name, "Zaito's Character");
  assert.equal(selfData.type, "character");
  assert.equal(selfData.prototypeToken.actorLink, true);
  assert.equal(selfData.prototypeToken.disposition, 1);
  assert.equal(selfData.prototypeToken.bar1.attribute, "attributes.hp");
  assert.equal(selfData.ownership, undefined);

  const gmData = buildNewCharacterData({ id: "u1", name: "Zaito" }, { actingUserIsGM: true });
  assert.deepEqual(gmData.ownership, { u1: 3 });

  const anonData = buildNewCharacterData({}, {});
  assert.equal(anonData.name, "New Character");
}

console.log("user-config tests passed");
