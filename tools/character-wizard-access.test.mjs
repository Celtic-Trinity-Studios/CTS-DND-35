import assert from "node:assert/strict";
import {
  actorLooksCreated,
  canOpenCharacterWizard,
  nextCharacterWizardFlagAfterApply,
  nextCharacterWizardFlagAfterLevelUp,
  preservedHitPoints,
} from "../module/helpers/character-wizard-access.mjs";

function actor({ level = 0, race = "", flags = {}, items = [], hp = { value: 8, max: 8 } } = {}) {
  return {
    system: {
      details: { level: { value: level }, race },
      attributes: { hp },
    },
    items,
    getFlag(_scope, key) {
      return key === "characterWizard" ? flags.characterWizard : flags[key];
    },
  };
}

assert.equal(canOpenCharacterWizard(actor({ level: 0 })), true);
assert.equal(canOpenCharacterWizard(actor({ level: 1, race: "Human" })), true);
assert.equal(canOpenCharacterWizard(actor({ level: 2, race: "Human" })), false);

assert.equal(
  canOpenCharacterWizard(actor({
    level: 3,
    race: "Elf",
    flags: { characterWizard: { applied: true, locked: false, startingLevel: 3 } },
  })),
  true,
);
assert.equal(
  canOpenCharacterWizard(actor({
    level: 4,
    race: "Elf",
    flags: { characterWizard: { applied: true, locked: false, startingLevel: 3 } },
  })),
  false,
);
assert.equal(
  canOpenCharacterWizard(actor({
    level: 1,
    race: "Human",
    flags: { characterWizard: { applied: true, locked: true, startingLevel: 1 } },
  })),
  false,
);

const created = actor({ level: 1, race: "Human", items: [{ type: "class", name: "Fighter" }] });
assert.equal(actorLooksCreated(created), true);
assert.equal(actorLooksCreated(actor({ level: 0 })), false);

const afterApply = nextCharacterWizardFlagAfterApply(created, { purchases: [] }, { isLevel0: false });
assert.equal(afterApply.locked, false);
assert.equal(afterApply.startingLevel, 1);
assert.equal(afterApply.applied, true);

const afterHighStart = nextCharacterWizardFlagAfterApply(
  actor({ level: 0, race: "Human" }),
  {},
  { startingLevel: 5 },
);
assert.equal(afterHighStart.startingLevel, 5);

const afterZero = nextCharacterWizardFlagAfterApply(actor({ level: 0 }), {}, { isLevel0: true });
assert.equal(afterZero.startingLevel, 0);

const afterFree = nextCharacterWizardFlagAfterLevelUp(
  actor({
    level: 0,
    flags: { characterWizard: { applied: true, locked: false, startingLevel: 0 } },
  }),
  { isFreeLevel1: true },
);
assert.equal(afterFree.locked, false);
assert.equal(afterFree.startingLevel, 1);

const afterGain = nextCharacterWizardFlagAfterLevelUp(
  actor({
    level: 1,
    race: "Human",
    flags: { characterWizard: { applied: true, locked: false, startingLevel: 1 } },
  }),
);
assert.equal(afterGain.locked, true);

assert.deepEqual(preservedHitPoints(actor({ hp: { value: 8, max: 8 } }), 10), { max: 10, value: 10 });
assert.deepEqual(preservedHitPoints(actor({ hp: { value: 5, max: 8 } }), 10), { max: 10, value: 7 });
assert.deepEqual(preservedHitPoints(actor({ hp: { value: 0, max: 0 } }), 6), { max: 6, value: 6 });

console.log("character-wizard-access tests passed");
