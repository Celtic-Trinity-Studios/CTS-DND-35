import assert from "node:assert/strict";
import { evaluateClassAvailability, evaluateFeatPrerequisites } from "../module/helpers/progression-rules.mjs";

function check(alignment, req) {
  return evaluateClassAvailability({
    requirements: { req_alignment: req },
    actor: { system: { details: { alignment, race: "Human" } }, items: [] },
    knownFeatNames: new Set()
  });
}

const nonlawful = "neutral good, neutral, neutral evil, chaotic good, chaotic neutral, chaotic evil";
const lawful = "lawful good, lawful neutral, lawful evil";
const druid = "neutral good, lawful neutral, neutral, chaotic neutral, neutral evil";

assert.equal(check("tn", "any").ok, true);
assert.equal(check("tn", nonlawful).ok, true);
assert.equal(check("tn", druid).ok, true);
assert.equal(check("tn", lawful).ok, false);
assert.equal(check("tn", "lawful good").ok, false);
assert.equal(check("lg", "lawful good").ok, true);
assert.equal(check("lg", lawful).ok, true);
assert.equal(check("ln", nonlawful).ok, false);
assert.equal(check("", nonlawful).ok, false);

// Non-SRD class availability checks
const skills = {
  con: { label: "Concentration" },
  karc: { label: "Knowledge (Arcana)" },
};
const mageActor = {
  system: {
    details: { alignment: "ng", race: "Drow" },
    attributes: {
      bab: { total: 5 },
      savingThrows: { fort: { base: 4 }, ref: { base: 2 }, will: { base: 5 } },
      speed: { fly: { base: 30, total: 30 } },
    },
    traits: { size: "med" },
    skills: { con: { ranks: 5 }, karc: { ranks: 8 } },
    spellcasting: {
      classes: {
        wizard: { type: "arcane", casterLevel: 5, spellsPerDay: { 1: 4, 2: 3, 3: 2 } },
      },
    },
  },
  items: [
    { type: "class", name: "Wizard", system: { level: 5 } },
    { type: "feature", name: "Sneak Attack +2d6" },
    { type: "feature", name: "Air Domain" },
  ],
};

// Structured requirements with OR feats, wildcard (any), "1st level" (no hyphen), reversed skill ranks, and non-SRD race
const prcOk = evaluateClassAvailability({
  requirements: {
    req_base_attack_bonus: "5",
    req_race: "Drow or Star Elf",
    req_feat: "Weapon Focus (any); Good Devotion or Scribe Scroll",
    req_skill: "Concentration 5 ranks; 6 ranks in Knowledge (Arcana)",
    req_spells: "Ability to cast 3rd level arcane spells",
    req_special: "Base Fortitude save +4; Mild taint",
  },
  actor: mageActor,
  knownFeatNames: new Set(["weapon focus (longsword)", "scribe scroll"]),
  skillCatalog: skills,
});
assert.equal(prcOk.ok, true, `Expected OK, got reasons: ${prcOk.reasons.join("; ")}`);
assert.equal(prcOk.warnings.length, 1); // Mild taint is advisory warning, not a hard block

// Bare "any" in "Weapon Focus (any)" must not trigger alignment check; word-boundary prevents "Ectoplasm" matching "Shape Ectoplasm"
const featCheck = evaluateFeatPrerequisites({
  prereqText: "Weapon Focus (any) required; Shape Ectoplasm; Fly speed; Size Medium or larger; Air domain; Wizard level 5th",
  abilities: { str: { value: 10 } },
  bab: 5,
  totalLevel: 5,
  knownFeatNames: new Set(["weapon focus (longsword)", "shape ectoplasm"]),
  allFeatNames: ["Ectoplasm", "Shape Ectoplasm", "Weapon Focus", "Fly", "Flyby Attack"],
  featName: "Test Feat",
  actor: mageActor,
  skillCatalog: skills,
});
assert.equal(featCheck.ok, true, `Expected feat OK, got: ${featCheck.reasons.join("; ")}`);

// Failing class level should fail
const featFail = evaluateFeatPrerequisites({
  prereqText: "Fighter level 4th",
  abilities: {},
  bab: 5,
  totalLevel: 5,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Weapon Spec",
  actor: mageActor,
});
assert.equal(featFail.ok, false);

console.log("class availability tests passed");
