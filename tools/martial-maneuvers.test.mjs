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
  splitMartialPicks,
} from "../module/helpers/martial-maneuvers.mjs";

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

console.log("martial maneuver tests passed");
