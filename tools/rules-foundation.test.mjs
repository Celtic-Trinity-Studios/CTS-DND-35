import test from "node:test";
import assert from "node:assert/strict";
import { prepareActor, cls, feat } from "./actor-harness.mjs";
import { situationalBonus } from "../module/helpers/item-changes.mjs";
import { hpAdjustmentPatch, stripDerivedFormValues } from "../module/helpers/rules-apply.mjs";

const buff = (name, changes, modifiers = {}) => ({ name, type: "buff", system: { active: true, changes, modifiers } });

test("typed changes share stacking with buffs", async () => {
  const base = await prepareActor({ items: [cls("Fighter", 4)] });
  const a = await prepareActor({
    items: [
      cls("Fighter", 4),
      buff("A", [{ key: "str", formula: "4", bonusType: "enhancement" }, { key: "saves", formula: "2", bonusType: "resistance" }]),
      buff("B", [{ key: "str", formula: "6", bonusType: "enhancement" }, { key: "fort", formula: "3", bonusType: "resistance" }]),
      buff("C", [{ key: "deflection", formula: "2" }, { key: "flySpeed", formula: "60" }, { key: "skill:hid", formula: "5" }]),
    ],
  });
  assert.equal(a.system.abilities.str.mod, 3);
  assert.equal(a.system.attributes.savingThrows.fort.total, base.system.attributes.savingThrows.fort.total + 3);
  assert.equal(a.system.attributes.savingThrows.will.total, base.system.attributes.savingThrows.will.total + 2);
  assert.equal(a.system.attributes.ac.normal, 12);
  assert.equal(a.system.attributes.speed.fly.total, 60);
  assert.equal(a.system.skills.hid.total, base.system.skills.hid.total + 5);
});

test("defenses, toggles, and situational bonuses", async () => {
  const a = await prepareActor({
    system: { attributes: { combat: { toggles: { rage: true } } } },
    items: [feat("X", { changes: [
      { key: "dr", formula: "5", note: "magic" },
      { key: "resistFire", formula: "10" },
      { key: "hp", formula: "8" },
      { key: "init", formula: "2", condition: "toggle:rage" },
      { key: "saves", formula: "2", condition: "vs:poison" },
      { key: "sneakDice", formula: "2" },
    ] })],
  });
  const at = a.system.attributes;
  assert.equal(at.dr[0].bypass, "magic");
  assert.equal(at.energy.resist.fire, 10);
  assert.equal(at.init.total, 2);
  assert.equal(at.sneakDice, 2);
  assert.equal(situationalBonus(a.system, "fort", ["poison"]), 2);
  assert.equal(situationalBonus(a.system, "fort", ["fear"]), 0);
  const form = stripDerivedFormValues({ attributes: { dr: [{ amount: 5, bypass: "magic" }], energy: { resist: { fire: 10, cold: 5 } } } }, a._source.system, a.system);
  assert.deepEqual(form.attributes.dr, []);
  assert.deepEqual(form.attributes.energy.resist, { cold: 5 });
});

test("hp adjustments apply and revert", () => {
  const sys = { attributes: { hp: { max: 20, value: 15, adjustments: { rage: 8 } } } };
  const p = hpAdjustmentPatch(sys, 0);
  assert.equal(p["system.attributes.hp.max"], 28);
  assert.equal(p["system.attributes.hp.value"], 23);
  const back = hpAdjustmentPatch({ attributes: { hp: { max: 28, value: 23, adjustments: {} } } }, 8);
  assert.equal(back["system.attributes.hp.value"], 15);
});

test("chat cards keep real Roll objects and unwrap roll results", async () => {
  const { postCard } = await import("../module/utils/rules-actions.mjs");
  const prev = globalThis.ChatMessage;
  const prevF = globalThis.foundry?.documents?.ChatMessage;
  const Doc = { getSpeaker: () => ({}), create: async (d) => d };
  if (prevF) globalThis.foundry.documents.ChatMessage = Doc; else globalThis.ChatMessage = Doc;
  try {
    const roll = { total: 7, roll() {} };
    const msg = await postCard(null, "T", "", [roll, { total: 7, roll }, null]);
    assert.deepEqual(msg.rolls, [roll, roll]);
  } finally {
    if (prevF) globalThis.foundry.documents.ChatMessage = prevF; else globalThis.ChatMessage = prev;
  }
});

test("a successful save negates damage from synthesized subsystem effects", async () => {
  const { resolveSpellAutomation } = await import("../module/helpers/spell-automation.mjs");
  const { saveOutcome } = await import("../module/helpers/magic-resolve.mjs");
  const plan = resolveSpellAutomation({ name: "Mind Thrust", type: "spell", system: {
    description: "<table><tr><th>Saving Throw</th><td>Will negates</td></tr></table>", saveText: "Will negates",
    derived: { saveAbility: "will", halfOnSave: false }, subsystemsResolved: true,
    automation: { hostile: true, damage: { formula: "7", damageType: "", halfOnSave: false } },
  } }, 5);
  assert.equal(saveOutcome(plan, {}, 7, true).damage, 0);
  assert.equal(saveOutcome(plan, {}, 7, false).damage, 7);
});

test("animal companion lists are not starting weapons", async () => {
  const { parseClassStartingGear } = await import("../module/helpers/class-starting-gear.mjs");
  assert.deepEqual(parseClassStartingGear("A druid may begin play with an animal companion selected from the following list: badger, camel, dire rat."), []);
});
