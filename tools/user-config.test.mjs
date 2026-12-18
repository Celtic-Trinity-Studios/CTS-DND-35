import assert from "node:assert/strict";
import {
  applyPendingPlayerName,
  buildNewCharacterData,
  buildPlayerActorCreatePermissions,
  canDirectlyRenameUser,
  canEditUserName,
  createCharacterForUser,
  enablePlayerNameField,
  isPlaceholderCharacterName,
  isUserConfigApp,
  registerUserConfigHooks,
  registerUserConfigSockets,
  removePronounsField,
  syncUserNameToCharacter,
  validateUserNameChange,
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
  assert.equal(selfData.prototypeToken.displayBars, 50);
  assert.equal(selfData.prototypeToken.displayName, 50);
  assert.equal(selfData.prototypeToken.sight.enabled, true);
  assert.equal(selfData.ownership, undefined);

  const gmData = buildNewCharacterData({ id: "u1", name: "Zaito" }, { actingUserIsGM: true });
  assert.deepEqual(gmData.ownership, { u1: 3 });

  const anonData = buildNewCharacterData({}, {});
  assert.equal(anonData.name, "New Character");
}

// --- canDirectlyRenameUser & canEditUserName ---
{
  const roles = { NONE: 0, PLAYER: 1, TRUSTED: 2, ASSISTANT: 3, GAMEMASTER: 4 };
  const banned = { id: "b1", role: 0, isGM: false };
  const player = { id: "p1", role: 1, isGM: false };
  const player2 = { id: "p2", role: 1, isGM: false };
  const trusted = { id: "t1", role: 2, isGM: false };
  const assistant = { id: "a1", role: 3, isGM: true };
  const assistant2 = { id: "a2", role: 3, isGM: true };
  const gm = { id: "g1", role: 4, isGM: true };

  // Direct rename (Foundry BaseUser.#canUpdate)
  assert.equal(canDirectlyRenameUser(gm, gm, roles), true);
  assert.equal(canDirectlyRenameUser(gm, player, roles), true);
  assert.equal(canDirectlyRenameUser(assistant, assistant, roles), true);
  assert.equal(canDirectlyRenameUser(assistant, player, roles), true);
  assert.equal(canDirectlyRenameUser(assistant, assistant2, roles), false);
  assert.equal(canDirectlyRenameUser(assistant, gm, roles), false);
  assert.equal(canDirectlyRenameUser(player, player, roles), false);
  assert.equal(canDirectlyRenameUser(trusted, trusted, roles), false);
  assert.equal(canDirectlyRenameUser(banned, banned, roles), false);

  // Edit in UserConfig (direct or via GM socket for self)
  assert.equal(canEditUserName(player, player, roles), true);
  assert.equal(canEditUserName(trusted, trusted, roles), true);
  assert.equal(canEditUserName(player, player2, roles), false);
  assert.equal(canEditUserName(player, gm, roles), false);
  assert.equal(canEditUserName(assistant, gm, roles), false);
  assert.equal(canEditUserName(assistant, assistant2, roles), false);
  assert.equal(canEditUserName(assistant, player, roles), true);
  assert.equal(canEditUserName(banned, banned, roles), false);
  assert.equal(canEditUserName(gm, player, roles), true);
}

// --- validateUserNameChange ---
{
  const users = [
    { id: "g1", name: "Gamemaster" },
    { id: "p1", name: "Test Player" },
    { id: "p2", name: "Alaric" },
  ];
  const p1 = users[1];

  assert.deepEqual(validateUserNameChange("", p1, users), {
    ok: false,
    changed: false,
    name: "",
    error: "CTSDND35.UserConfig.ErrorNameEmpty",
  });
  assert.deepEqual(validateUserNameChange("   ", p1, users), {
    ok: false,
    changed: false,
    name: "",
    error: "CTSDND35.UserConfig.ErrorNameEmpty",
  });
  assert.deepEqual(validateUserNameChange("  Test Player  ", p1, users), {
    ok: true,
    changed: false,
    name: "Test Player",
  });
  assert.deepEqual(validateUserNameChange("Alaric", p1, users), {
    ok: false,
    changed: false,
    name: "Alaric",
    error: "CTSDND35.UserConfig.ErrorNameTaken",
  });
  assert.deepEqual(validateUserNameChange("  Lyra  ", p1, users), {
    ok: true,
    changed: true,
    name: "Lyra",
  });
}

// --- enablePlayerNameField & wrapped submit ---
{
  function makeMockRoot() {
    const hint = { textContent: "Player names must be configured by the Gamemaster." };
    const group = { querySelector: (sel) => (sel.includes(".hint") ? hint : null) };
    const input = {
      disabled: true,
      required: false,
      dataset: {},
      removedAttrs: [],
      removeAttribute(attr) { this.removedAttrs.push(attr); },
      closest: (sel) => (sel === ".form-group" ? group : null),
    };
    const root = { querySelector: (sel) => (sel === 'input[name="name"]' ? input : null) };
    return { root, input, hint };
  }

  const emitted = [];
  const listeners = [];
  const notifications = [];
  const player = { id: "p1", name: "Test Player", role: 1, isGM: false };
  const gm = { id: "g1", name: "Gamemaster", role: 4, isGM: true };

  function makeUsers(list, activeGM) {
    const col = [...list];
    col.activeGM = activeGM;
    col.get = (id) => list.find((u) => u.id === id) ?? null;
    return col;
  }

  globalThis.CONST = { USER_ROLES: { NONE: 0, PLAYER: 1, TRUSTED: 2, ASSISTANT: 3, GAMEMASTER: 4 } };
  globalThis.ui = { notifications: { info: (m) => notifications.push(m), warn: () => {}, error: () => {} } };
  globalThis.foundry = { utils: { randomID: () => "req-1" } };
  globalThis.game = {
    user: player,
    users: makeUsers([gm, player], gm),
    i18n: { localize: (k) => k, format: (k) => k },
    socket: {
      on: (_name, fn) => listeners.push(fn),
      emit: (_name, payload) => {
        emitted.push(payload);
        if (payload.action === "renamePlayerUser") {
          queueMicrotask(() => {
            for (const fn of listeners) {
              fn({
                type: "renamePlayerUserResponse",
                requestId: payload.requestId,
                targetUserId: payload.userId,
                result: { ok: true, name: payload.name },
              });
            }
          });
        }
      },
    },
  };
  registerUserConfigSockets();

  // Player editing self with active GM
  const { root, input, hint } = makeMockRoot();
  const submittedPayloads = [];
  const app = {
    document: player,
    async _processSubmitData(_ev, _form, submitData) {
      submittedPayloads.push(structuredClone(submitData));
      return { updated: player };
    },
  };
  assert.equal(enablePlayerNameField(app, root), true);
  assert.equal(input.disabled, false);
  assert.equal(input.required, true);
  assert.ok(hint.textContent.includes("log in"));
  assert.ok(!hint.textContent.includes("when a GM is online"));

  // Idempotent on second call
  const wrappedFn = app._processSubmitData;
  assert.equal(enablePlayerNameField(app, root), true);
  assert.equal(app._processSubmitData, wrappedFn);

  // Unchanged name strips `name` before original submit
  await app._processSubmitData(null, null, { name: "Test Player", color: "#112233" });
  assert.deepEqual(submittedPayloads.at(-1), { color: "#112233" });
  assert.equal(emitted.length, 0);

  // Duplicate name rejects without calling original submit
  await assert.rejects(
    () => app._processSubmitData(null, null, { name: "Gamemaster", color: "#112233" }),
    /already in use/,
  );
  assert.equal(submittedPayloads.length, 1);

  // Valid new name strips `name` from direct update and emits socket rename
  await app._processSubmitData(null, null, { name: "  Lyra  ", color: "#445566" });
  assert.deepEqual(submittedPayloads.at(-1), { color: "#445566" });
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].action, "renamePlayerUser");
  assert.equal(emitted[0].userId, "p1");
  assert.equal(emitted[0].name, "Lyra");
  assert.equal(emitted[0].gmUserId, "g1");
  assert.equal(notifications.length, 1);

  // No active GM updates hint and fails fast before original submit
  globalThis.game.users = makeUsers([gm, player], null);
  enablePlayerNameField(app, root);
  assert.ok(hint.textContent.includes("when a GM is online"));
  await assert.rejects(
    () => app._processSubmitData(null, null, { name: "Kael", color: "#778899" }),
    /active GM/,
  );
  assert.equal(submittedPayloads.length, 2);

  // Player viewing another user keeps input disabled
  const other = makeMockRoot();
  assert.equal(enablePlayerNameField({ document: gm }, other.root), false);
  assert.equal(other.input.disabled, true);

  // GM editing player keeps trimmed `name` in direct submitData
  globalThis.game.user = gm;
  globalThis.game.users = makeUsers([gm, player], gm);
  const gmMock = makeMockRoot();
  const gmPayloads = [];
  const gmApp = {
    document: player,
    async _processSubmitData(_ev, _form, submitData) {
      gmPayloads.push(structuredClone(submitData));
      return { updated: player };
    },
  };
  assert.equal(enablePlayerNameField(gmApp, gmMock.root), true);
  await gmApp._processSubmitData(null, null, { name: "  Theron  ", color: "#00ff00" });
  assert.deepEqual(gmPayloads.at(-1), { name: "Theron", color: "#00ff00" });
  assert.equal(emitted.length, 1);
}

// --- isPlaceholderCharacterName & syncUserNameToCharacter ---
{
  const player = { id: "p1", name: "Test Player", role: 1, isGM: false };
  assert.equal(isPlaceholderCharacterName("", player), true);
  assert.equal(isPlaceholderCharacterName("   ", player), true);
  assert.equal(isPlaceholderCharacterName("New Character", player), true);
  assert.equal(isPlaceholderCharacterName("new character", player), true);
  assert.equal(isPlaceholderCharacterName("Test Player's Character", player), true);
  assert.equal(isPlaceholderCharacterName("test player's character", player), true);
  assert.equal(isPlaceholderCharacterName("Alaric", player), false);

  const updates = [];
  const gm = { id: "g1", name: "Gamemaster", role: 4, isGM: true, async update(d) { updates.push(["g1", d]); } };
  const p1 = { id: "p1", name: "Test Player", role: 1, isGM: false, async update(d) { updates.push(["p1", d]); this.name = d.name; } };
  const p2 = { id: "p2", name: "TakenName", role: 1, isGM: false, async update(d) { updates.push(["p2", d]); } };
  const users = [gm, p1, p2];
  users.activeGM = gm;
  users.get = (id) => users.find((u) => u.id === id) ?? null;

  globalThis.game.user = gm;
  globalThis.game.users = users;

  // Skips GM, placeholder, and taken names
  assert.equal(await syncUserNameToCharacter(gm, "Alaric"), false);
  assert.equal(await syncUserNameToCharacter(p1, "Test Player's Character"), false);
  assert.equal(await syncUserNameToCharacter(p1, "TakenName"), false);
  assert.equal(updates.length, 0);

  // Syncs valid character name
  assert.equal(await syncUserNameToCharacter(p1, "  Alaric  "), true);
  assert.deepEqual(updates, [["p1", { name: "Alaric" }]]);
  assert.equal(p1.name, "Alaric");

  // No-op when already matching
  assert.equal(await syncUserNameToCharacter(p1, "Alaric"), false);
  assert.equal(updates.length, 1);

  // Non-GM client cannot directly sync
  globalThis.game.user = p1;
  assert.equal(await syncUserNameToCharacter(p1, "Lyra"), false);
  assert.equal(updates.length, 1);
}

// --- select[name="character"] auto-fill & updateUser/updateActor hooks ---
{
  const hookMap = new Map();
  globalThis.Hooks = {
    on(event, fn) {
      if (!hookMap.has(event)) hookMap.set(event, []);
      hookMap.get(event).push(fn);
    },
  };
  registerUserConfigHooks();

  const updates = [];
  const gm = { id: "g1", name: "Gamemaster", role: 4, isGM: true };
  const p1 = { id: "p1", name: "Test Player", role: 1, isGM: false, character: null, async update(d) { updates.push(d); this.name = d.name; } };
  const users = [gm, p1];
  users.activeGM = gm;
  const actors = new Map([
    ["a1", { id: "a1", type: "character", name: "Alaric" }],
    ["a2", { id: "a2", type: "character", name: "Test Player's Character" }],
    ["a3", { id: "a3", type: "character", name: "Gamemaster" }],
  ]);

  globalThis.game.user = p1;
  globalThis.game.users = users;
  globalThis.game.actors = actors;

  const inputListeners = {};
  const selectListeners = {};
  const input = {
    disabled: true,
    required: false,
    value: "Test Player",
    dataset: {},
    removeAttribute() {},
    closest: () => null,
    addEventListener(ev, fn) { inputListeners[ev] = fn; },
  };
  const select = {
    value: "",
    dataset: {},
    addEventListener(ev, fn) { selectListeners[ev] = fn; },
  };
  const root = {
    querySelector: (sel) => (sel === 'input[name="name"]' ? input : sel === 'select[name="character"]' ? select : null),
  };

  enablePlayerNameField({ document: p1 }, root);

  // Placeholder doesn't overwrite
  select.value = "a2";
  selectListeners.change();
  assert.equal(input.value, "Test Player");

  // Duplicate doesn't overwrite
  select.value = "a3";
  selectListeners.change();
  assert.equal(input.value, "Test Player");

  // Valid character updates input preview
  select.value = "a1";
  selectListeners.change();
  assert.equal(input.value, "Alaric");

  // Once user manually types, dropdown stops overwriting
  input.value = "CustomName";
  inputListeners.input();
  actors.set("a4", { id: "a4", type: "character", name: "Lyra" });
  select.value = "a4";
  selectListeners.change();
  assert.equal(input.value, "CustomName");

  // GM hooks: updateUser with character syncs login name (unless name is also in changes)
  globalThis.game.user = gm;
  for (const fn of hookMap.get("updateUser") ?? []) {
    fn(p1, { character: "a1", name: "Explicit" });
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(updates.length, 0);

  for (const fn of hookMap.get("updateUser") ?? []) {
    fn(p1, { character: "a1" });
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(updates, [{ name: "Alaric" }]);

  // GM hooks: updateActor with character rename syncs login name
  p1.character = actors.get("a1");
  actors.get("a1").name = "Alaric the Bold";
  for (const fn of hookMap.get("updateActor") ?? []) {
    fn(actors.get("a1"), { name: "Alaric the Bold" });
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(updates, [{ name: "Alaric" }, { name: "Alaric the Bold" }]);
}

// --- applyPendingPlayerName & createCharacterForUser with explicit playerName ---
{
  const gm = { id: "g1", name: "Gamemaster", role: 4, isGM: true };
  const playerUpdates = [];
  const p1 = {
    id: "p1",
    name: "Player7",
    role: 1,
    isGM: false,
    character: null,
    async update(d) {
      playerUpdates.push(d);
      if (d.name) this.name = d.name;
      if (d.character) this.character = { id: d.character };
    },
  };
  const p2 = { id: "p2", name: "TakenPlayer", role: 1, isGM: false };
  const makeUsers = (list, activeGM) => {
    const col = [...list];
    col.activeGM = activeGM;
    col.get = (id) => list.find((u) => u.id === id) ?? null;
    return col;
  };

  const infos = [];
  globalThis.ui = { notifications: { info: (m) => infos.push(m), warn: () => {}, error: () => {} } };

  // Unchanged name is a no-op
  globalThis.game.user = gm;
  globalThis.game.users = makeUsers([gm, p1, p2], gm);
  assert.deepEqual(await applyPendingPlayerName(p1, "  Player7 "), {
    ok: true,
    changed: false,
    name: "Player7",
  });
  assert.equal(playerUpdates.length, 0);

  // Blank or duplicate name fails without updating
  assert.equal((await applyPendingPlayerName(p1, "   ")).error, "CTSDND35.UserConfig.ErrorNameEmpty");
  assert.equal((await applyPendingPlayerName(p1, "TakenPlayer")).error, "CTSDND35.UserConfig.ErrorNameTaken");
  assert.equal(playerUpdates.length, 0);

  // GM directly updates user.name
  assert.deepEqual(await applyPendingPlayerName(p1, "  Kael  "), {
    ok: true,
    changed: true,
    name: "Kael",
  });
  assert.deepEqual(playerUpdates, [{ name: "Kael" }]);
  assert.equal(p1.name, "Kael");
  assert.equal(infos.length, 1);

  // Non-GM without active GM fails fast
  globalThis.game.user = p1;
  globalThis.game.users = makeUsers([gm, p1, p2], null);
  assert.equal((await applyPendingPlayerName(p1, "Lyra")).error, "CTSDND35.UserConfig.ErrorNameNoGm");

  // Non-GM with active GM routes rename through socket (handled by mock registered above)
  globalThis.game.users = makeUsers([gm, p1, p2], gm);
  assert.deepEqual(await applyPendingPlayerName(p1, "  Lyra  "), {
    ok: true,
    changed: true,
    name: "Lyra",
  });
  assert.equal(infos.length, 2);

  // createCharacterForUser uses explicit playerName even if user.name cache hasn't refreshed yet
  const createdPayloads = [];
  globalThis.Actor = {
    canUserCreate: () => true,
    async create(payload) {
      createdPayloads.push(payload);
      return { id: "actor-new", name: payload.name };
    },
  };
  const created = await createCharacterForUser(p1, { playerName: "  Lyra  " });
  assert.equal(created?.name, "Lyra's Character");
  assert.equal(createdPayloads.length, 1);
  assert.equal(createdPayloads[0].name, "Lyra's Character");
  assert.deepEqual(playerUpdates.at(-1), { character: "actor-new" });
}

console.log("user-config tests passed");
