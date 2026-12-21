import assert from "node:assert/strict";
import {
  actorSkillKeys,
  bestSkillTotalForParent,
  classSkillKeyFor,
  findExistingSpecialty,
  formatSpecialtyLabel,
  isSpecialtyParentKey,
  isSpecialtySkillKey,
  knowledgeLocalRegionFromName,
  listSkillSpecialties,
  parseSpecialtyKey,
  regionNamesMatch,
  skillDefinitionForKey,
  skillEntriesWithSpecialties,
  slugifySpecialty,
  specialtyCreatePatch,
  uniqueSpecialtyKey,
} from "../module/helpers/skill-specialties.mjs";

assert.equal(isSpecialtyParentKey("crf"), true);
assert.equal(isSpecialtyParentKey("pro"), true);
assert.equal(isSpecialtyParentKey("prf"), true);
assert.equal(isSpecialtyParentKey("klo"), true);
assert.equal(isSpecialtyParentKey("blf"), false);

assert.equal(slugifySpecialty("Trap Making"), "trap-making");
assert.equal(slugifySpecialty("  Alchemy "), "alchemy");
assert.deepEqual(parseSpecialtyKey("crf--alchemy"), { parent: "crf", slug: "alchemy" });
assert.equal(parseSpecialtyKey("crf"), null);
assert.equal(isSpecialtySkillKey("pro--miner"), true);
assert.equal(classSkillKeyFor("crf--weapons"), "crf");
assert.equal(classSkillKeyFor("blf"), "blf");
assert.equal(formatSpecialtyLabel("Craft", "Alchemy"), "Craft (Alchemy)");

const skills = {
  crf: { ranks: 1 },
  "crf--alchemy": { ranks: 4, parent: "crf", specialty: "Alchemy" },
  "crf--weapons": { ranks: 2, parent: "crf", specialty: "Weapons" },
  "pro--miner": { ranks: 3, specialty: "Miner" },
};

const craftSpecs = listSkillSpecialties(skills, "crf");
assert.deepEqual(craftSpecs.map((row) => row.label), ["Craft (Alchemy)", "Craft (Weapons)"]);
assert.equal(listSkillSpecialties(skills, "pro")[0].label, "Profession (Miner)");
assert.ok(actorSkillKeys(skills).includes("crf--alchemy"));
assert.equal(skillDefinitionForKey("crf--alchemy", skills).ability, "int");
assert.equal(skillDefinitionForKey("pro--miner", skills).untrained, false);
assert.equal(findExistingSpecialty(skills, "crf", "alchemy").key, "crf--alchemy");

const created = specialtyCreatePatch(skills, "pro", "Sailor");
assert.equal(created.ok, true);
assert.equal(created.key, "pro--sailor");
assert.equal(created.data.specialty, "Sailor");
assert.equal(specialtyCreatePatch(skills, "crf", "Alchemy").ok, false);
assert.equal(uniqueSpecialtyKey({ "crf--alchemy": {} }, "crf", "Alchemy"), "crf--alchemy-2");

assert.equal(bestSkillTotalForParent({ crf: 3, "crf--alchemy": 8, pro: 1 }, "crf"), 8);
assert.equal(bestSkillTotalForParent({ crf: 5 }, "crf"), 5);

const entries = skillEntriesWithSpecialties(listSkillSpecialties(skills));
const craftIdx = entries.findIndex((row) => row.key === "crf");
assert.equal(entries[craftIdx].canAddSpecialty, true);
assert.equal(entries[craftIdx + 1].key, "crf--alchemy");
assert.equal(entries[craftIdx + 2].key, "crf--weapons");

assert.equal(knowledgeLocalRegionFromName("Knowledge (local—Thesk)"), "Thesk");
assert.equal(knowledgeLocalRegionFromName("Knowledge [local—Thesk]"), "Thesk");
assert.equal(knowledgeLocalRegionFromName("Knowledge (Local) (Thesk)"), "Thesk");
assert.equal(knowledgeLocalRegionFromName("Knowledge (Local)"), "");
assert.equal(regionNamesMatch("Thesk", "the thesk region"), true);
assert.equal(regionNamesMatch("Cormyr", "Thesk"), false);

const localCreated = specialtyCreatePatch({}, "klo", "Thesk");
assert.equal(localCreated.ok, true);
assert.equal(localCreated.key, "klo--thesk");
assert.equal(skillDefinitionForKey("klo--thesk", { "klo--thesk": localCreated.data }).label, "Knowledge (Local) (Thesk)");
assert.equal(skillDefinitionForKey("klo--thesk", { "klo--thesk": localCreated.data }).untrained, false);

console.log("skill-specialties tests passed");
