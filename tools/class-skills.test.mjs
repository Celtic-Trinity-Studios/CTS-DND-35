import assert from "node:assert/strict";
import fs from "node:fs";
import { CTSDND35 } from "../module/helpers/config.mjs";
import { normalizeClassSkillKeys } from "../module/helpers/progression-rules.mjs";

const skills = CTSDND35.skills;

// Monk (packed as array of SRD display names)
const monkRaw = [
  "Balance", "Climb", "Concentration", "Craft", "Diplomacy", "Escape Artist",
  "Hide", "Jump", "Knowledge (arcana)", "Knowledge (religion)", "Listen",
  "Move Silently", "Perform", "Profession", "Sense Motive", "Spot", "Swim", "Tumble",
];
const monkKeys = normalizeClassSkillKeys(monkRaw, skills).sort();
assert.deepEqual(monkKeys, [
  "bal", "clm", "con", "crf", "dip", "esc", "hid", "jmp", "kar",
  "kre", "lis", "mov", "prf", "pro", "sen", "spt", "swm", "tmb",
]);

// Already-normalized 3-letter keys and mixed case
assert.deepEqual(normalizeClassSkillKeys(["bal", "TMB", "Spot"], skills).sort(), ["bal", "spt", "tmb"]);

// Wizard with comma-split "Knowledge (all skills, taken individually)"
const wizKeys = normalizeClassSkillKeys(
  ["Concentration", "Craft", "Decipher Script", "Knowledge (all skills", "taken individually)", "Profession", "Spellcraft"],
  skills
);
for (const k of ["kar", "kdu", "ken", "kge", "khi", "klo", "kna", "kno", "kpl", "kre", "kps", "con", "crf", "dcp", "pro", "spc"]) {
  assert.ok(wizKeys.includes(k), `Wizard missing ${k}`);
}
assert.equal(wizKeys.includes("tmb"), false);

// Dragon Disciple glued token: "Knowledge (all skills, taken individually) Listen"
const ddKeys = normalizeClassSkillKeys(
  ["Concentration", "Knowledge (all skills", "taken individually) Listen", "Spot"],
  skills
);
assert.ok(ddKeys.includes("lis"), "Dragon Disciple missing Listen");
assert.ok(ddKeys.includes("kar"), "Dragon Disciple missing Knowledge (Arcana)");
assert.ok(ddKeys.includes("spt"), "Dragon Disciple missing Spot");

// Paladin "Knowledge (nobility and royalty)", Loremaster "Craft (alchemy)" & "Handle Animals", Cerebremancer "Knowledge (arcana) Int"
assert.ok(normalizeClassSkillKeys("Knowledge (nobility and royalty)", skills).includes("kno"));
assert.deepEqual(normalizeClassSkillKeys("Craft (alchemy), Handle Animals", skills).sort(), ["crf", "han"]);
assert.deepEqual(normalizeClassSkillKeys("Knowledge (arcana) Int", skills), ["kar"]);
assert.deepEqual(normalizeClassSkillKeys("Knowledge (local—Thesk)", skills), ["klo"]);
assert.ok(skills.ahp && skills.psc && skills.upd && skills.kps);
assert.equal(skills.mlo, undefined);
assert.equal(skills.tru, undefined);
assert.equal(skills.iaf, undefined);
assert.deepEqual(normalizeClassSkillKeys("Autohypnosis, Psicraft", skills).sort(), ["ahp", "psc"]);

// Verify every SRD class (except Expert's freeform sentence) produces valid keys and at least one class skill
let rawText = fs.readFileSync(new URL("../srd-source/raw_classes.json", import.meta.url), "utf16le");
if (rawText.charCodeAt(0) === 0xfeff) rawText = rawText.slice(1);
const rawClasses = JSON.parse(rawText);
for (const cls of rawClasses) {
  const split = String(cls.class_skills || "").split(",").map((s) => s.trim()).filter(Boolean);
  const resolved = normalizeClassSkillKeys(split, skills);
  for (const k of resolved) {
    assert.ok(Object.prototype.hasOwnProperty.call(skills, k), `${cls.name} produced unknown skill key ${k}`);
  }
  if (cls.name !== "Expert" && split.length > 0) {
    assert.ok(resolved.length > 0, `${cls.name} resolved to 0 class skills from ${cls.class_skills}`);
  }
}

console.log(`class-skills tests passed (${rawClasses.length} SRD classes verified)`);
