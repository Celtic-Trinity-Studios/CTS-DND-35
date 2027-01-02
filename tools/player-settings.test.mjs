import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_PLAYERS, LOW_END_PRESET, addPush, effectivePushes, isPushableSetting, planPushChanges, readPushEntries, removePush,
} from "../module/helpers/player-settings.mjs";

let n = 0;
const makeId = () => `p${++n}`;
const push = (entries, values, targets = [ALL_PLAYERS], locked = false) => addPush(entries, { values, targets, locked, makeId });

test("only listed settings can be pushed", () => {
  assert.ok(Object.keys(LOW_END_PRESET).every(isPushableSetting));
  assert.equal(push([], { "core.photosensitiveMode": true }).length, 0);
  assert.deepEqual(readPushEntries({ entries: [{ id: "x", key: "core.noCanvas", value: true, target: "all" }] }), []);
  assert.deepEqual(readPushEntries(null), []);
});

test("a one-time push applies once and a new push applies again", () => {
  const entries = push([], { "core.maxFPS": 30 });
  const first = planPushChanges(entries, "u1", [], () => 60);
  assert.equal(first.changes.length, 1);
  assert.equal(planPushChanges(entries, "u1", first.applied, () => 60).changes.length, 0);
  const again = push(entries, { "core.maxFPS": 30 });
  assert.equal(planPushChanges(again, "u1", first.applied, () => 60).changes.length, 1);
});

test("a locked push is enforced until released", () => {
  const entries = push([], { "core.mipmap": false }, [ALL_PLAYERS], true);
  const { applied } = planPushChanges(entries, "u1", [], () => true);
  assert.equal(planPushChanges(entries, "u1", applied, () => true).changes.length, 1);
  assert.equal(planPushChanges(entries, "u1", applied, () => false).changes.length, 0);
  const released = removePush(entries, entries[0].id);
  assert.deepEqual(planPushChanges(released, "u1", applied, () => true), { changes: [], applied: [] });
});

test("individual pushes override and later everyone pushes replace them", () => {
  let entries = push([], { "core.maxFPS": 50 });
  entries = push(entries, { "core.maxFPS": 20 }, ["u1"]);
  assert.equal(effectivePushes(entries, "u1")[0].value, 20);
  assert.equal(effectivePushes(entries, "u2")[0].value, 50);
  const { applied } = planPushChanges(entries, "u1", [], () => 60);
  const released = removePush(entries, entries.find((e) => e.target === "u1").id);
  assert.equal(planPushChanges(released, "u1", applied, () => 20).changes.length, 0);
  entries = push(entries, { "core.maxFPS": 40 });
  assert.equal(entries.length, 1);
  assert.equal(effectivePushes(entries, "u1")[0].value, 40);
});
