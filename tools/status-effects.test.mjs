import assert from "node:assert/strict";
import {
  AUTO_VITALITY_KEYS,
  LEVEL_UP_STATUS_KEY,
  buildStatusEffectsConfig,
  computeVitalityFromHp,
  diffAutoConditions,
  formatVitalityTransition,
  isImmuneToNonlethal,
  isReadyToLevelUp,
} from "../module/helpers/status-effects.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";
import { summarizeConditions } from "../module/helpers/combat-rules.mjs";
import { describeHealthState } from "../module/helpers/combat-resolution.mjs";

// Exact user scenario: 8 HP, 10 nonlethal -> unconscious
{
  const res = computeVitalityFromHp({ hpValue: 8, hpMax: 8, nonlethal: 10 });
  assert.equal(res.vitality, "unconscious");
  assert.deepEqual(res.conditions, ["unconscious"]);
}

// Nonlethal equals current HP -> staggered
{
  const res = computeVitalityFromHp({ hpValue: 8, hpMax: 8, nonlethal: 8 });
  assert.equal(res.vitality, "normal");
  assert.deepEqual(res.conditions, ["staggered"]);
}

// Nonlethal below current HP -> normal
{
  const res = computeVitalityFromHp({ hpValue: 8, hpMax: 8, nonlethal: 7 });
  assert.equal(res.vitality, "normal");
  assert.deepEqual(res.conditions, []);
}

// Fresh uninitialized 0/0 actor -> normal (guard)
{
  const res = computeVitalityFromHp({ hpValue: 0, hpMax: 0, nonlethal: 0 });
  assert.equal(res.vitality, "normal");
  assert.deepEqual(res.conditions, []);
}

// 0 HP with 0 nonlethal -> disabled
{
  const res = computeVitalityFromHp({ hpValue: 0, hpMax: 8, nonlethal: 0 });
  assert.equal(res.vitality, "disabled");
  assert.deepEqual(res.conditions, ["disabled"]);
}

// 0 HP with any nonlethal -> unconscious
{
  const res = computeVitalityFromHp({ hpValue: 0, hpMax: 8, nonlethal: 1 });
  assert.equal(res.vitality, "unconscious");
  assert.deepEqual(res.conditions, ["unconscious"]);
}

// -1 to -9 HP -> dying + unconscious
{
  const res = computeVitalityFromHp({ hpValue: -1, hpMax: 8, nonlethal: 0 });
  assert.equal(res.vitality, "dying");
  assert.deepEqual(res.conditions, ["dying", "unconscious"]);
}

// Stable at -3 HP stays stable if HP did not decrease
{
  const res = computeVitalityFromHp({
    hpValue: -3,
    hpMax: 8,
    currentVitality: "stable",
    hpDecreased: false,
  });
  assert.equal(res.vitality, "stable");
  assert.deepEqual(res.conditions, ["unconscious"]);
}

// Stable at -3 HP drops back to dying when taking more damage
{
  const res = computeVitalityFromHp({
    hpValue: -4,
    hpMax: 8,
    currentVitality: "stable",
    hpDecreased: true,
  });
  assert.equal(res.vitality, "dying");
  assert.deepEqual(res.conditions, ["dying", "unconscious"]);
}

// -10 HP -> dead
{
  const res = computeVitalityFromHp({ hpValue: -10, hpMax: 8, nonlethal: 5 });
  assert.equal(res.vitality, "dead");
  assert.deepEqual(res.conditions, ["dead"]);
}

// Undead & constructs ignore nonlethal and are destroyed at 0 HP
assert.equal(isImmuneToNonlethal("Undead"), true);
assert.equal(isImmuneToNonlethal("Medium Construct"), true);
assert.equal(isImmuneToNonlethal("Humanoid"), false);

{
  const res = computeVitalityFromHp({ hpValue: 8, hpMax: 12, nonlethal: 20, creatureType: "Undead" });
  assert.equal(res.vitality, "normal");
  assert.deepEqual(res.conditions, []);
}
{
  const res = computeVitalityFromHp({ hpValue: 0, hpMax: 12, nonlethal: 0, creatureType: "Construct" });
  assert.equal(res.vitality, "dead");
  assert.deepEqual(res.conditions, ["dead"]);
}

// diffAutoConditions: preserves manually applied unconscious (e.g. Sleep spell)
{
  const diff = diffAutoConditions({
    prevAuto: [],
    nextAuto: [],
    currentConditions: { unconscious: true, prone: true },
  });
  assert.deepEqual(diff.changes, {});
  assert.deepEqual(diff.added, []);
  assert.deepEqual(diff.removed, []);
}

// diffAutoConditions: applies unconscious when nonlethal exceeds HP, then clears on heal/undo
{
  const drop = diffAutoConditions({
    prevAuto: [],
    nextAuto: ["unconscious"],
    currentConditions: { unconscious: false },
  });
  assert.deepEqual(drop.changes, { unconscious: true });
  assert.deepEqual(drop.added, ["unconscious"]);
  assert.deepEqual(drop.removed, []);

  const wake = diffAutoConditions({
    prevAuto: ["unconscious"],
    nextAuto: [],
    currentConditions: { unconscious: true },
  });
  assert.deepEqual(wake.changes, { unconscious: false });
  assert.deepEqual(wake.added, []);
  assert.deepEqual(wake.removed, ["unconscious"]);
}

// diffAutoConditions: staggered -> unconscious transition
{
  const diff = diffAutoConditions({
    prevAuto: ["staggered"],
    nextAuto: ["unconscious"],
    currentConditions: { staggered: true, unconscious: false },
  });
  assert.deepEqual(diff.changes, { staggered: false, unconscious: true });
  assert.deepEqual(diff.added, ["unconscious"]);
  assert.deepEqual(diff.removed, ["staggered"]);
}

// buildStatusEffectsConfig: Foundry v14 { id, name, img } entries
{
  const list = buildStatusEffectsConfig(CTSDND35.statusConditions);
  assert.equal(list.length, CTSDND35.statusConditions.length);
  const dead = list.find((e) => e.id === "dead");
  const unc = list.find((e) => e.id === "unconscious");
  const lvl = list.find((e) => e.id === LEVEL_UP_STATUS_KEY);
  assert.ok(dead, "dead status effect should exist");
  assert.equal(dead.img, "icons/svg/skull.svg");
  assert.ok(unc, "unconscious status effect should exist");
  assert.equal(unc.img, "icons/svg/unconscious.svg");
  assert.ok(lvl, "levelup status effect should exist");
  assert.equal(lvl.name, "Level Up");
  assert.equal(lvl.img, "icons/svg/upgrade.svg");
  for (const key of AUTO_VITALITY_KEYS) {
    assert.ok(list.some((e) => e.id === key), `missing auto vitality status: ${key}`);
  }
  for (const entry of list) {
    assert.ok(entry.id && entry.name && entry.img, `invalid status entry: ${JSON.stringify(entry)}`);
  }
}

// summarizeConditions includes dead
{
  const summary = summarizeConditions({ dead: true });
  assert.equal(summary.cannotAttack, true);
  assert.equal(summary.dexMode, "helpless");
  assert.ok(summary.notes.some((n) => n.includes("Dead")));
}

// describeHealthState reflects nonlethal thresholds (and stays 2-arg compatible)
assert.equal(describeHealthState(8, 8).label, "Uninjured");
assert.equal(describeHealthState(8, 8, 8).label, "Staggered");
assert.equal(describeHealthState(8, 8, 10).label, "Unconscious");
assert.equal(describeHealthState(0, 8, 0).label, "Disabled");
assert.equal(describeHealthState(0, 8, 2).label, "Unconscious");

// formatVitalityTransition wording
assert.equal(
  formatVitalityTransition({ actorName: "Hero", added: ["unconscious"], removed: [], hpValue: 8, nonlethal: 10 }),
  "Hero falls Unconscious (10 nonlethal damage exceeds 8 HP).",
);
assert.equal(
  formatVitalityTransition({ actorName: "Hero", added: ["staggered"], removed: [], hpValue: 8, nonlethal: 8 }),
  "Hero is Staggered (8 nonlethal damage equals 8 HP).",
);
assert.equal(
  formatVitalityTransition({ actorName: "Hero", added: [], removed: ["unconscious"], hpValue: 8, nonlethal: 4 }),
  "Hero is no longer Unconscious.",
);

// isReadyToLevelUp: XP threshold checks
assert.equal(isReadyToLevelUp({ xp: 0, level: 0 }), false);
assert.equal(isReadyToLevelUp({ xp: 5000, level: 0 }), false); // unfinished level-0 character
assert.equal(isReadyToLevelUp({ xp: 999, level: 1 }), false);
assert.equal(isReadyToLevelUp({ xp: 1000, level: 1 }), true);
assert.equal(isReadyToLevelUp({ xp: 1500, level: 1 }), true);
assert.equal(isReadyToLevelUp({ xp: 1500, level: 2 }), false); // after leveling to 2 (needs 3000)
assert.equal(isReadyToLevelUp({ xp: 3000, level: 2 }), true);
assert.equal(isReadyToLevelUp({ xp: 3500, level: 2 }), true); // still ready for another level
assert.equal(isReadyToLevelUp({ xp: 3500, level: 3 }), false); // needs 6000
assert.equal(isReadyToLevelUp({ xp: 209999, level: 20 }), false);
assert.equal(isReadyToLevelUp({ xp: 210000, level: 20 }), true);
assert.equal(isReadyToLevelUp({ xp: 500, level: 1, xpNext: 500 }), true);
assert.equal(isReadyToLevelUp({ xp: -100, level: 1 }), false);
assert.equal(isReadyToLevelUp({ xp: NaN, level: 1 }), false);

// levelup status imposes no combat penalties
{
  const summary = summarizeConditions({ [LEVEL_UP_STATUS_KEY]: true });
  assert.equal(summary.cannotAttack, false);
  assert.equal(summary.attackPenalty, 0);
  assert.equal(summary.strPen, 0);
  assert.equal(summary.dexPen, 0);
}

console.log("status-effects.test.mjs: all assertions passed");
