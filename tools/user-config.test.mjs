import assert from "node:assert/strict";
import {
  buildNewCharacterData,
  buildPlayerActorCreatePermissions,
  canDirectlyRenameUser,
  canEditUserName,
  enablePlayerNameField,
  isUserConfigApp,
  registerUserConfigSockets,
  removePronounsField,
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
  assert.ok(!hint.textContent.includes("must be online"));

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
  assert.ok(hint.textContent.includes("must be online"));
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

console.log("user-config tests passed");
