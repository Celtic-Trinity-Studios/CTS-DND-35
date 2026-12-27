import assert from "node:assert/strict";
import {
  EPIC_MIN_COMBINED_LEVEL,
  evaluateClassAvailability,
  evaluateFeatPrerequisites,
  raceRequirementMatches,
  isEpicClass,
  isEpicFeat,
  featTypeMatchesFilter,
  featTypeFilterOptions,
  isEpicFeatType,
  isEpicLevelUnlocked,
  isEpicSpell,
} from "../module/helpers/progression-rules.mjs";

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

// House rule: ignore class alignment restrictions
assert.equal(evaluateClassAvailability({
  requirements: { req_alignment: lawful },
  actor: { system: { details: { alignment: "tn", race: "Human" } }, items: [] },
  knownFeatNames: new Set(),
  ignoreAlignmentRestrictions: true
}).ok, true);
assert.equal(evaluateClassAvailability({
  requirements: { req_alignment: "lawful good" },
  actor: { system: { details: { alignment: "ce", race: "Human" } }, items: [] },
  knownFeatNames: new Set(),
  ignoreAlignmentRestrictions: true
}).ok, true);
assert.equal(evaluateClassAvailability({
  requirements: { req_alignment: "lawful good" },
  actor: { system: { details: { alignment: "ce", race: "Human" } }, items: [] },
  knownFeatNames: new Set(),
  ignoreAlignmentRestrictions: false
}).ok, false);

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

// Epic gating (only unlocked when combined level exceeds 20, i.e. 21+)
assert.equal(EPIC_MIN_COMBINED_LEVEL, 21);
for (const lvl of [-1, 0, 1, 10, 19, 20, NaN, null, undefined]) {
  assert.equal(isEpicLevelUnlocked(lvl), false, `level ${lvl} should not unlock epic`);
}
for (const lvl of [21, 22, 30]) {
  assert.equal(isEpicLevelUnlocked(lvl), true, `level ${lvl} should unlock epic`);
}

for (const t of ["Epic", "epic", "wild, epic", "item creation, epic", "metamagic, epic", "epic, psionic", "divine, epic"]) {
  assert.equal(isEpicFeatType(t), true, `featType "${t}" should be epic`);
  assert.equal(isEpicFeat({ name: "X", type: t }), true);
  assert.equal(isEpicFeat({ name: "X", type: "feat", system: { featType: t } }), true);
}
for (const t of ["General", "general", "Fighter", "flaw", "Metamagic", ""]) {
  assert.equal(isEpicFeatType(t), false, `featType "${t}" should not be epic`);
}
// Non-epic [General] monster feat printed in SRD EpicFeats table must stay visible
assert.equal(isEpicFeat({ name: "Improved Multiattack", type: "general", rawSource: "SRD 3.5 EpicFeats" }), false);

// Epic classes
assert.equal(isEpicClass({ name: "Agent Retriever", rawSource: "SRD 3.5 EpicPrestigeClasses", requirements: { req_epic_feat: "None" } }), true);
assert.equal(isEpicClass({ name: "Union Sentinel", rawSource: "SRD 3.5 EpicPrestigeClasses", requirements: { req_epic_feat: "Armor Skin" } }), true);
assert.equal(isEpicClass({ name: "Custom Epic", classType: "prestige, epic", requirements: {} }), true);
assert.equal(isEpicClass({ name: "Fighter", rawSource: "SRD 3.5 ClassesI", requirements: {} }), false);
assert.equal(isEpicClass({ name: "Archmage", rawSource: "SRD 3.5 PrestigeClasses", requirements: {} }), false);

// Epic spells
assert.equal(isEpicSpell({ name: "Animus Blast", spellLevel: 0, rawSource: "SRD 3.5 EpicSpells", description: "<b>Spellcraft DC:</b> 50" }), true);
assert.equal(isEpicSpell({ name: "Gathering of Maggots", spellLevel: 0, rawSource: "SRD 3.5 EpicMonsters(G-W)", description: "<b>Spellcraft DC:</b> 49" }), true);
assert.equal(isEpicSpell({ name: "Homebrew Tenth", spellLevel: 10, description: "" }), true);
// Normal 9th-level Genesis printed in SRD EpicSpells section must stay visible
assert.equal(isEpicSpell({ name: "Genesis", spellLevel: 9, rawSource: "SRD 3.5 EpicSpells", description: "<p>Creates a demiplane.</p>" }), false);
assert.equal(isEpicSpell({ name: "Fireball", spellLevel: 3, rawSource: "SRD 3.5 SpellsF-G", description: "<p>Boom.</p>" }), false);

// Prerequisite evaluation rejects epic feats with "None" prereqs at level 20, allows at 21
const epicFeatAt20 = evaluateFeatPrerequisites({
  prereqText: "None",
  featName: "Armor Skin",
  featType: "epic",
  totalLevel: 20,
});
assert.equal(epicFeatAt20.ok, false);
const epicFeatAt21 = evaluateFeatPrerequisites({
  prereqText: "None",
  featName: "Armor Skin",
  featType: "epic",
  totalLevel: 21,
});
assert.equal(epicFeatAt21.ok, true);

// Class availability rejects epic classes at combined level 20, allows at 21 when reqs are met
const epicClassAt20 = evaluateClassAvailability({
  requirements: { req_epic_feat: "Armor Skin" },
  source: "SRD 3.5 EpicPrestigeClasses",
  totalLevel: 20,
  knownFeatNames: new Set(["armor skin"]),
});
assert.equal(epicClassAt20.ok, false);
const epicClassAt21 = evaluateClassAvailability({
  requirements: { req_epic_feat: "Armor Skin" },
  source: "SRD 3.5 EpicPrestigeClasses",
  totalLevel: 21,
  knownFeatNames: new Set(["armor skin"]),
});
assert.equal(epicClassAt21.ok, true);

function featActor(race, extras = {}) {
  return {
    system: {
      details: { race, alignment: extras.alignment || "tn" },
      attributes: { bab: { total: extras.bab || 0 } },
      skills: extras.skills || {},
      traits: { size: "med" }
    },
    items: extras.items || []
  };
}

function featPrereq(prereqText, race, extras = {}) {
  return evaluateFeatPrerequisites({
    prereqText,
    abilities: extras.abilities || {},
    bab: extras.bab || 0,
    totalLevel: extras.totalLevel ?? 1,
    knownFeatNames: extras.knownFeatNames || new Set(),
    allFeatNames: extras.allFeatNames || [],
    featName: extras.featName || "Test Feat",
    actor: featActor(race, extras),
    skillCatalog: extras.skillCatalog || {}
  });
}

assert.equal(raceRequirementMatches("Human", "human"), true);
assert.equal(raceRequirementMatches("Half-Elf", "elf"), false);
assert.equal(raceRequirementMatches("Half-Orc", "orc"), false);
assert.equal(raceRequirementMatches("Human (Illuskan)", "human"), true);

const ableLearnerHuman = featPrereq("Human or doppelganger.", "Human", { featName: "Able Learner" });
assert.equal(ableLearnerHuman.ok, true, `Human should qualify for Able Learner: ${ableLearnerHuman.reasons.join("; ")}`);

const ableLearnerBlank = featPrereq("Human or doppelganger.", "", { featName: "Able Learner" });
assert.equal(ableLearnerBlank.ok, false);

const ableLearnerElf = featPrereq("Human or doppelganger.", "Elf", { featName: "Able Learner" });
assert.equal(ableLearnerElf.ok, false);

const ableLearnerDoppel = featPrereq("Human or doppelganger.", "Doppelganger", { featName: "Able Learner" });
assert.equal(ableLearnerDoppel.ok, true, `Doppelganger should qualify: ${ableLearnerDoppel.reasons.join("; ")}`);

const elfList = featPrereq("Elf, gnome, or half-elf.", "Half-Elf");
assert.equal(elfList.ok, true, `Half-elf should match comma OR race list: ${elfList.reasons.join("; ")}`);
assert.equal(featPrereq("Elf, gnome, or half-elf.", "Human").ok, false);
assert.equal(featPrereq("Elf", "Half-Elf").ok, false);

assert.equal(
  evaluateClassAvailability({
    requirements: { req_race: "Elf" },
    actor: featActor("Half-Elf"),
    knownFeatNames: new Set()
  }).ok,
  false
);

const jackAt1 = featPrereq("You must be at least 6th level.", "Human", { totalLevel: 1, featName: "Jack of all Trades" });
assert.equal(jackAt1.ok, false);
const jackAt6 = featPrereq("You must be at least 6th level.", "Human", { totalLevel: 6, featName: "Jack of all Trades" });
assert.equal(jackAt6.ok, true, `Jack of all Trades should unlock at 6: ${jackAt6.reasons.join("; ")}`);

const hideRanks = featPrereq("Dex 13, Hide 5 ranks.", "Human", {
  abilities: { dex: { value: 13 } },
  skills: { hid: { ranks: 5, label: "Hide" } },
  skillCatalog: { hid: { label: "Hide" } }
});
assert.equal(hideRanks.ok, true, `Assigned Hide ranks should satisfy the feat: ${hideRanks.reasons.join("; ")}`);
assert.equal(featPrereq("Dex 13, Hide 5 ranks.", "Human", {
  abilities: { dex: { value: 13 } },
  skills: { hid: { ranks: 0, label: "Hide" } },
  skillCatalog: { hid: { label: "Hide" } }
}).ok, false);

const theskReq = {
  req_skill: "Hide 10 ranks; Move Silently 10 ranks",
  req_special: "Qualify for Thesk regional feats (home region Thesk or Knowledge (Local) (Thesk) 2 ranks)",
};
function theskActor({ region = "", localRanks = 0, theskRanks = 0 } = {}) {
  return {
    system: {
      details: { alignment: "ne", race: "Human", region },
      skills: {
        hid: { ranks: 10, label: "Hide" },
        mov: { ranks: 10, label: "Move Silently" },
        klo: { ranks: localRanks, label: "Knowledge (Local)" },
        ...(theskRanks ? { "klo--thesk": { ranks: theskRanks, parent: "klo", specialty: "Thesk" } } : {}),
      },
    },
    items: [],
  };
}
const theskCatalog = { hid: { label: "Hide" }, mov: { label: "Move Silently" }, klo: { label: "Knowledge (Local)" } };
assert.equal(evaluateClassAvailability({
  requirements: theskReq,
  actor: theskActor(),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, false);
assert.equal(evaluateClassAvailability({
  requirements: theskReq,
  actor: theskActor({ theskRanks: 2 }),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, true);
assert.equal(evaluateClassAvailability({
  requirements: theskReq,
  actor: theskActor({ region: "Thesk" }),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, true);
assert.equal(evaluateClassAvailability({
  requirements: theskReq,
  actor: theskActor({ region: "Thesk", localRanks: 2 }),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, true);
assert.equal(evaluateClassAvailability({
  requirements: theskReq,
  actor: theskActor({ localRanks: 2 }),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, false);
assert.equal(evaluateClassAvailability({
  requirements: { req_skill: "Knowledge [local—Thesk] 2 ranks" },
  actor: theskActor({ theskRanks: 2 }),
  knownFeatNames: new Set(),
  skillCatalog: theskCatalog,
}).ok, true);
assert.equal(evaluateFeatPrerequisites({
  prereqText: "2 ranks in Knowledge (local—Thesk)",
  abilities: {},
  bab: 0,
  totalLevel: 5,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Regional Test",
  actor: theskActor({ theskRanks: 2 }),
  skillCatalog: theskCatalog,
}).ok, true);

// Dragontouched: select draconic feats as if a sorcerer of character level
const fighterNoSorc = {
  items: [
    { type: "class", name: "Fighter", system: { level: 3 } },
    { type: "feat", name: "Dragontouched", system: { featType: "general" } },
  ],
  system: { details: {}, attributes: {}, skills: {} },
};
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Sorcerer level 1st",
  abilities: { cha: { value: 12 } },
  bab: 3,
  totalLevel: 3,
  knownFeatNames: new Set(["dragontouched"]),
  allFeatNames: ["Dragontouched", "Draconic Heritage"],
  featName: "Draconic Heritage",
  featType: "draconic",
  actor: fighterNoSorc,
}).ok, true, "Dragontouched should satisfy sorcerer level for draconic feats");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Draconic Heritage; Sorcerer level 1 or higher",
  abilities: { cha: { value: 12 } },
  bab: 3,
  totalLevel: 3,
  knownFeatNames: new Set(["dragontouched", "draconic heritage"]),
  allFeatNames: ["Dragontouched", "Draconic Heritage", "Draconic Armor"],
  featName: "Draconic Armor",
  featType: "draconic",
  actor: fighterNoSorc,
}).ok, true, "Dragontouched should satisfy 'Sorcerer level 1 or higher'");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "sorcerer level 3rd",
  abilities: {},
  bab: 2,
  totalLevel: 2,
  knownFeatNames: new Set(["dragontouched"]),
  allFeatNames: ["Dragontouched"],
  featName: "Black Dragon Lineage",
  featType: "draconic",
  actor: fighterNoSorc,
}).ok, false, "Dragontouched uses character level, so level 2 cannot meet sorcerer 3rd");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Sorcerer level 1st",
  abilities: {},
  bab: 3,
  totalLevel: 3,
  knownFeatNames: new Set(["dragontouched"]),
  allFeatNames: ["Dragontouched"],
  featName: "Some Arcane Feat",
  featType: "general",
  actor: fighterNoSorc,
}).ok, false, "Dragontouched must not grant sorcerer levels for non-draconic feats");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Dragonblood subtype",
  abilities: {},
  bab: 3,
  totalLevel: 3,
  knownFeatNames: new Set(["dragontouched"]),
  allFeatNames: ["Dragontouched"],
  featName: "Dragonblood Test",
  featType: "general",
  actor: { items: [], system: { details: {}, traits: {} } },
}).ok, true, "Dragontouched should grant the dragonblood subtype for prerequisites");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Dragonblood subtype",
  abilities: {},
  bab: 0,
  totalLevel: 1,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Dragon Tail",
  featType: "general",
  actor: { items: [], system: { details: { race: "Spellscale" }, traits: {} } },
}).ok, true, "Spellscale should count as dragonblood for feat prerequisites");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Dragonblood subtype",
  abilities: {},
  bab: 0,
  totalLevel: 1,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Dragon Wings",
  featType: "general",
  actor: { items: [], system: { details: { race: "Kobold" }, traits: {} } },
}).ok, true, "Kobold should count as dragonblood for feat prerequisites");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Dragonblood subtype",
  abilities: {},
  bab: 0,
  totalLevel: 1,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Dragonblood Test",
  featType: "general",
  actor: { items: [], system: { details: { race: "Human" }, traits: {} } },
}).ok, false, "Human should not count as dragonblood");
assert.equal(evaluateFeatPrerequisites({
  prereqText: "Base Will save +4, Draconian",
  abilities: {},
  bab: 2,
  totalLevel: 3,
  knownFeatNames: new Set(),
  allFeatNames: [],
  featName: "Draconian Breath Weapon",
  featType: "general",
  actor: {
    items: [],
    system: {
      details: { race: "Draconian (Baaz)" },
      attributes: { savingThrows: { will: { base: 4 } } },
      traits: {},
    },
  },
}).ok, true, "Baaz draconian should satisfy a Draconian race prerequisite");
assert.equal(raceRequirementMatches("Draconian (Kapak)", "Draconian"), true);

assert.equal(featTypeMatchesFilter("Fighter Bonus Feat, General", "General"), true);
assert.equal(featTypeMatchesFilter("general", "General"), true);
assert.equal(featTypeMatchesFilter("Fighter Bonus Feat, General", "Metamagic"), false);
assert.equal(featTypeMatchesFilter("Epic", "all"), true);
assert.deepEqual(
  featTypeFilterOptions(["Fighter Bonus Feat, General", "general", "Epic", "General"]),
  ["Epic", "Fighter Bonus Feat", "General"]
);

console.log("class availability tests passed");
