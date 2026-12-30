import assert from "node:assert/strict";
import {
  annotateManeuverChoices,
  defaultReadiedManeuverNames,
  maneuverAllowedForAdept,
  martialAdeptProgression,
  martialDisciplinesForClass,
  martialManeuverChoiceData,
  maxMartialManeuverLevel,
  normalizeMartialDiscipline,
  parseMartialManeuver,
  parseMartialMechanics,
  splitMartialPicks,
  actorHasClassFeature,
  martialConfirmBonus,
  martialMeleeDamageBonus,
} from "../module/helpers/martial-maneuvers.mjs";
import { classFeatureWriteup } from "../module/helpers/class-grants.mjs";
import { bonusesForClassItem, collectActorItemBonuses } from "../module/helpers/item-bonuses.mjs";

assert.equal(normalizeMartialDiscipline("IrnHrt"), "Iron Heart");
assert.equal(normalizeMartialDiscipline("Desert Wind"), "Desert Wind");
assert.deepEqual(martialDisciplinesForClass("Swordsage").includes("Iron Heart"), false);
assert.equal(martialDisciplinesForClass("warblade").includes("Iron Heart"), true);

assert.equal(maxMartialManeuverLevel(1), 1);
assert.equal(maxMartialManeuverLevel(2), 1);
assert.equal(maxMartialManeuverLevel(3), 2);
assert.equal(maxMartialManeuverLevel(20), 9);

assert.deepEqual(
  (({ known, readied, stances }) => ({ known, readied, stances }))(martialAdeptProgression("swordsage", 1)),
  { known: 6, readied: 4, stances: 1 },
);
assert.equal(martialAdeptProgression("Warblade", 1).known, 3);
assert.equal(martialAdeptProgression("crusader", 1).stances, 1);
assert.equal(martialAdeptProgression("crusader", 20).known, 15);

const punishing = parseMartialManeuver({
  name: "Punishing Stance",
  type: "feature",
  system: {
    source: "3.5 - Tome of Battle",
    featureType: "custom",
    classSource: "IrnHrt",
    description: "<p><strong>Iron Heart 1</strong> (Stance)</p><p><strong>Initiation Action:</strong> 1 swift action</p>",
  },
});
assert.equal(punishing.discipline, "Iron Heart");
assert.equal(punishing.level, 1);
assert.equal(punishing.stance, true);

const steelWind = martialManeuverChoiceData({
  uuid: "Item.steel",
  name: "Steel Wind",
  system: {
    source: "3.5 - Tome of Battle",
    classSource: "Iron Heart",
    description: "<p><strong>Iron Heart 1</strong> (Strike)</p><p><strong>Initiation Action:</strong> 1 standard action</p>",
  },
});
assert.equal(steelWind.stance, false);
assert.equal(steelWind.uuid, "Item.steel");

assert.equal(parseMartialManeuver({
  name: "Crusader Recovery",
  system: { source: "3.5 - Tome of Battle", featureType: "class", classSource: "cHelpCru", description: "<p>Recover maneuvers.</p>" },
}), null);

assert.equal(maneuverAllowedForAdept(steelWind, "warblade", 1).ok, true);
assert.equal(maneuverAllowedForAdept(steelWind, "swordsage", 1).ok, false);
assert.equal(maneuverAllowedForAdept({ ...steelWind, level: 2 }, "warblade", 1).ok, false);
assert.equal(maneuverAllowedForAdept({ ...steelWind, level: 2 }, "warblade", 3).ok, true);

const split = splitMartialPicks([punishing, steelWind]);
assert.equal(split.stances.length, 1);
assert.equal(split.maneuvers.length, 1);
assert.deepEqual(defaultReadiedManeuverNames("swordsage", 1, ["a", "b", "c", "d", "e", "f"]), ["a", "b", "c", "d"]);

const picker = annotateManeuverChoices([steelWind, punishing, { ...steelWind, uuid: "Item.emerald", name: "Emerald Razor", level: 2, discipline: "Diamond Mind" }], {
  adeptRows: [{ kind: "warblade", level: 1 }],
});
assert.equal(picker.maneuverPickCap, 3);
assert.equal(picker.stancePickCap, 1);
assert.equal(picker.availableManeuvers.find((row) => row.name === "Steel Wind")?.available, true);
assert.equal(picker.availableManeuvers.find((row) => row.name === "Emerald Razor")?.available, false);

const greaterInsight = parseMartialManeuver({
  name: "Greater Insightful Strike",
  type: "feature",
  system: {
    source: "3.5 - Tome of Battle",
    featureType: "custom",
    classSource: "DiaMnd",
    description: "<p><strong>Diamond Mind 6</strong> (Strike)</p><p><strong>Initiation Action:</strong> 1 standard action</p>",
  },
});
assert.equal(greaterInsight?.name, "Greater Insightful Strike");
assert.equal(parseMartialManeuver({
  name: "Battle Clarity",
  system: { source: "3.5 - Tome of Battle", featureType: "class", classSource: "cHelpWbd", description: "<p>Insight to Reflex.</p>" },
}), null);

const punishingMechanics = parseMartialMechanics("<p>While you are in this stance, you deal an extra 1d6 points of damage with all melee attacks. You also take a –2 penalty to AC.</p>");
assert.equal(punishingMechanics.extraDamage, "1d6");
assert.equal(punishingMechanics.ac, -2);

const burningBlade = parseMartialMechanics("<p>For the rest of your turn, your melee attacks deal an extra 1d6 points of fire damage + 1 point per initiator level.</p>");
assert.equal(burningBlade.extraDamage, "1d6");
assert.equal(burningBlade.extraPerInitiator, true);
assert.equal(burningBlade.lastsUntilEndOfTurn, true);

const steelWindMechanics = parseMartialMechanics("<p>As you initiate this strike, you make two melee attacks, each against a different foe that you threaten.</p>");
assert.equal(steelWindMechanics.twoMeleeAttacks, true);
assert.equal(steelWindMechanics.meleeAttackManeuver, true);

const steelStance = parseMartialMechanics("<p>You gain a +2 dodge bonus to AC.</p>");
assert.equal(steelStance.dodge, 2);
assert.equal(steelStance.ac, 0);

const stanceBonuses = collectActorItemBonuses([
  {
    type: "feature",
    name: "Punishing Stance",
    system: {
      source: "3.5 - Tome of Battle",
      featureType: "stance",
      classSource: "Iron Heart",
      toggleable: true,
      active: true,
      description: "<p><strong>Iron Heart 1</strong> (Stance)</p><p>You deal an extra 1d6 points of damage with all melee attacks. You also take a –2 penalty to AC.</p>",
    },
  },
]);
assert.equal(stanceBonuses.ac, -2);

const inactiveStance = collectActorItemBonuses([
  {
    type: "feature",
    name: "Punishing Stance",
    system: {
      source: "3.5 - Tome of Battle",
      featureType: "stance",
      toggleable: true,
      active: false,
      description: "<p><strong>Iron Heart 1</strong> (Stance)</p><p>You also take a –2 penalty to AC.</p>",
    },
  },
]);
assert.equal(inactiveStance.ac, 0);

const warblade = bonusesForClassItem({
  name: "Warblade",
  type: "class",
  system: {
    level: 1,
    featuresByLevel: { 1: ["Battle Clarity", "Weapon Aptitude", "Warblade Recovery"] },
  },
}, { systemData: { abilities: { int: { mod: 3 } }, attributes: { combat: { flatFooted: false } } } });
assert.equal(warblade.ref, 1);

const warbladeActor = {
  items: [{ type: "class", name: "Warblade", system: { level: 7, featuresByLevel: { 2: ["Uncanny Dodge"], 3: ["Battle Ardor"], 7: ["Battle Cunning"] } } }],
  system: { abilities: { int: { mod: 3 } } },
};
assert.equal(actorHasClassFeature(warbladeActor, /uncanny dodge/i), true);
assert.equal(martialConfirmBonus(warbladeActor), 3);
assert.equal(martialMeleeDamageBonus(warbladeActor, { flanked: true }), 3);
assert.equal(martialMeleeDamageBonus(warbladeActor, { flanked: false }), 0);

assert.match(
  classFeatureWriteup("<li><strong>Level 1:</strong> <strong>Battle Clarity</strong> — You gain an insight bonus equal to your Intelligence bonus on Reflex saves.; <strong>Weapon Aptitude</strong> — Fighter levels.</li>", "Battle Clarity"),
  /Intelligence bonus/,
);

console.log("martial maneuver tests passed");
