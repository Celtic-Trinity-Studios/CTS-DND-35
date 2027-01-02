import assert from "node:assert/strict";
import test from "node:test";

import {
  MANEUVER_ACTIONS,
  buildManeuverRoll,
  disarmSizeDifference,
  maneuverGripModifier,
  maneuverTitle,
  pickManeuverWeapon,
  specialSizeModifier,
} from "../module/helpers/combat-maneuvers.mjs";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { hasPowerfulBuild, weaponSizePenalty } from "../module/helpers/phb-rest.mjs";

function actor({
  size = "med",
  race = "",
  bab = 4,
  str = 8,
  items = [],
  powerfulBuild = false,
} = {}) {
  return {
    items,
    system: {
      details: { race },
      traits: { size, effectiveSize: size },
      abilities: { str: { mod: str }, dex: { mod: 1 } },
      attributes: {
        bab: { total: bab },
        attackRollPenalty: 0,
        powerfulBuild,
        featProfile: {},
        combat: {},
      },
    },
  };
}

test("special size and disarm difference follow 3.5e, including Powerful Build", () => {
  assert.equal(specialSizeModifier("lg"), 4);
  assert.equal(specialSizeModifier("med"), 0);
  assert.equal(specialSizeModifier("med", true), 4);
  assert.equal(disarmSizeDifference("lg", "med"), 4);
  assert.equal(disarmSizeDifference("med", "med", { attackerPowerfulBuild: true }), 4);
  assert.equal(disarmSizeDifference("med", "lg"), -4);
});

test("two-handed disarm gets +4 and a Large attacker gets +4 against Medium", () => {
  const greatsword = {
    name: "Greatsword",
    type: "weapon",
    system: {
      twoHanded: true,
      equipped: true,
      derived: { attackBonuses: [11], attackLabel: "+11" },
    },
  };
  assert.equal(maneuverGripModifier(greatsword).value, 4);
  assert.equal(pickManeuverWeapon([greatsword])?.name, "Greatsword");

  const roll = buildManeuverRoll("disarm", actor({ size: "lg", items: [greatsword] }), { targetSize: "med" });
  assert.equal(roll.rolls[0].bonus, 19);
  assert.match(roll.rolls[0].breakdown, /\+4 Two-handed/);
  assert.match(roll.rolls[0].breakdown, /\+4 Size vs Medium/);
});

test("Powerful Build treats a Medium attacker as Large on disarm, trip, and bull rush", () => {
  const greatsword = {
    name: "Large Greatsword",
    type: "weapon",
    system: {
      twoHanded: true,
      weaponSize: "lg",
      equipped: true,
      derived: { attackBonuses: [12], attackLabel: "+12" },
    },
  };
  const goliath = actor({
    race: "Goliath",
    items: [greatsword],
    powerfulBuild: true,
  });
  const disarm = buildManeuverRoll("disarm", goliath, { targetSize: "med" });
  assert.equal(disarm.rolls[0].bonus, 20);
  assert.match(disarm.notes.join(" "), /Powerful Build/);

  const trip = buildManeuverRoll("trip", goliath);
  assert.equal(trip.rolls[1].bonus, 12);
  assert.match(trip.rolls[1].breakdown, /\+4 Size \(Large\)/);

  const bull = buildManeuverRoll("bullrush", goliath);
  assert.equal(bull.rolls[0].bonus, 12);
});

test("sunder uses the two-handed bonus and leaves special size off the attack roll", () => {
  const greatsword = {
    name: "Greatsword",
    type: "weapon",
    system: {
      twoHanded: true,
      equipped: true,
      derived: { attackBonuses: [11], attackLabel: "+11" },
    },
  };
  const roll = buildManeuverRoll("sunder", actor({ size: "lg", items: [greatsword] }));
  assert.equal(roll.rolls[0].bonus, 15);
  assert.match(roll.rolls[0].breakdown, /\+4 Two-handed/);
  assert.equal(/\+4 Size/.test(roll.rolls[0].breakdown), false);
});

test("combat window lists trip and the other special maneuvers", () => {
  assert.deepEqual(MANEUVER_ACTIONS.map((row) => row.kind), ["trip", "disarm", "bullrush", "sunder", "grapple", "overrun", "feint"]);
  assert.equal(maneuverTitle("trip"), "Trip");
  assert.equal(maneuverTitle("bullrush"), "Bull rush");
});

test("Powerful Build still removes the one-size weapon penalty", () => {
  assert.equal(hasPowerfulBuild({ race: "Goliath" }), true);
  assert.equal(weaponSizePenalty("med", "lg", { powerfulBuild: true }).penalty, 0);
  const largeSword = { weaponSize: "lg", damageSize: "lg", damageFormula: "2d6", proficient: true };
  const derived = buildWeaponDerived(largeSword, { sizeKey: "med", bab: 0, strMod: 0, powerfulBuild: true });
  assert.equal(derived.attackBonuses[0], 0);
});
