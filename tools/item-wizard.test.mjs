import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ITEM_WIZARD_TYPES,
  buildItemPayload,
  buildReviewSections,
  createBlankDraft,
  createDefaultSystem,
  extractDescriptionHtml,
  getItemTypeDef,
  getWizardSteps,
  hydrateDraftFromItem,
  isValidItemType,
  resizeWeaponStats,
  sameWeaponSize,
  stripHtmlToSnippet,
  validateDraft,
  weaponSizeChangePatch,
} from "../module/helpers/item-wizard-data.mjs";

// Every Item type declared in system.json is covered by ITEM_WIZARD_TYPES
const systemJson = JSON.parse(readFileSync(new URL("../system.json", import.meta.url), "utf8"));
const declaredTypes = Object.keys(systemJson.documentTypes.Item).sort();
const wizardTypes = ITEM_WIZARD_TYPES.map((t) => t.key).sort();
assert.deepEqual(wizardTypes, declaredTypes, "Wizard must cover all 12 system.json Item types");

for (const type of declaredTypes) {
  assert.equal(isValidItemType(type), true);
  const def = getItemTypeDef(type);
  assert.equal(def.key, type);
  const sys = createDefaultSystem(type);
  assert.equal(typeof sys.description, "string");
  const draft = createBlankDraft(type);
  assert.equal(draft.type, type);
  assert.equal(draft.img, def.defaultImg);
}
assert.equal(isValidItemType("nonexistent"), false);

// Step progression (create vs edit, with vs without extras)
const weaponCreateSteps = getWizardSteps("weapon", { isEdit: false }).map((s) => s.id);
assert.deepEqual(weaponCreateSteps, ["type", "identity", "details", "extras", "description", "review"]);

const weaponEditSteps = getWizardSteps("weapon", { isEdit: true }).map((s) => s.id);
assert.deepEqual(weaponEditSteps, ["identity", "details", "extras", "description", "review"]);

const featCreateSteps = getWizardSteps("feat", { isEdit: false }).map((s) => s.id);
assert.deepEqual(featCreateSteps, ["type", "identity", "details", "description", "review"]);

// Validation
assert.equal(validateDraft(createBlankDraft("weapon")).valid, false);
const named = createBlankDraft("weapon");
named.name = "Longsword";
assert.equal(validateDraft(named).valid, true);

// Hydrate & build payload: preserves unknown SRD fields and description object format
const srdWeapon = {
  name: "Longsword",
  type: "weapon",
  img: "icons/weapons/swords/sword-broad.webp",
  folder: "folder123",
  system: {
    description: { value: "<p>A trusty blade.</p>" },
    damage: { parts: [["1d8", "slashing"]] },
    damageFormula: "1d8",
    weaponSubtype: "melee",
    enhancement: 2,
    keen: "true",
    proficient: "false",
    price: 8315,
    weight: 4,
    quantity: 1,
    derived: { shouldBeStripped: true },
  },
};

const hydrated = hydrateDraftFromItem(srdWeapon, { isTemplate: true, folder: "newFolder", sourceUuid: "Compendium.test.1" });
assert.equal(hydrated.folder, "newFolder");
assert.equal(hydrated.sourceTemplateName, "Longsword");
assert.equal(hydrated.descriptionIsObject, true);
assert.equal(hydrated.system.description, "<p>A trusty blade.</p>");
assert.equal(hydrated.system.keen, true);
assert.equal(hydrated.system.proficient, false);
assert.equal(hydrateDraftFromItem({ type: "weapon", name: "Large Greatsword", system: { weaponSize: "Large", damageSize: "med" } }).system.weaponSize, "lg");
assert.equal(hydrateDraftFromItem({ type: "weapon", name: "Greatsword", system: { damage: { parts: [["2d6", "slashing"]] } } }).system.damageFormula, "2d6");
assert.deepEqual(
  resizeWeaponStats({ damageFormula: "2d6", damageSize: "med", weaponSize: "med", weight: 8 }, "lg"),
  { weaponSize: "lg", damageSize: "lg", damageFormula: "3d6", weight: 16 },
);
assert.deepEqual(
  resizeWeaponStats({ damageFormula: "3d6", damageSize: "lg", weaponSize: "lg", weight: 16 }, "sm"),
  { weaponSize: "sm", damageSize: "sm", damageFormula: "1d10", weight: 4 },
);
assert.equal(sameWeaponSize("Large", "lg"), true);
assert.deepEqual(
  weaponSizeChangePatch(
    { weaponSize: "lg", damageSize: "med", damageFormula: "", weight: 8, critRange: 20, critMultiplier: 2 },
    "huge",
    { catalog: { damageFormula: "2d6", damageSize: "med", weaponSize: "med", weight: 8, critRange: 19, critMultiplier: 2, damageType: "slashing" } },
  ),
  { weaponSize: "huge", damageSize: "huge", damageFormula: "4d6", damageType: "slashing", weight: 32, critRange: 19, critMultiplier: 2 },
);
assert.equal(
  weaponSizeChangePatch({ damageFormula: "2d6", damageSize: "med", weaponSize: "med", weight: 8 }, "lg").damageFormula,
  "3d6",
);
const weaponSheet = readFileSync(new URL("../templates/item/item-weapon-sheet.hbs", import.meta.url), "utf8");
assert.match(weaponSheet, /<select name="system\.weaponSize"/);
assert.match(weaponSheet, /Changing size updates damage and weight/);
assert.deepEqual(hydrated.extraSystem.damage, { parts: [["1d8", "slashing"]] });
assert.equal("derived" in hydrated.extraSystem, false);

hydrated.name = "+2 Keen Longsword";
const createPayload = buildItemPayload(hydrated, { isEdit: false, includeFolder: true });
assert.equal(createPayload.type, "weapon");
assert.equal(createPayload.name, "+2 Keen Longsword");
assert.equal(createPayload.folder, "newFolder");
assert.deepEqual(createPayload.system.description, { value: "<p>A trusty blade.</p>" });
assert.deepEqual(createPayload.system.damage, { parts: [["1d8", "slashing"]] });

// Edit payload omits `type`
const editPayload = buildItemPayload(hydrated, { isEdit: true, includeFolder: false });
assert.equal("type" in editPayload, false);
assert.equal("folder" in editPayload, false);

// Spell class lists round-trip and update description
const spellDraft = createBlankDraft("spell");
spellDraft.name = "Arcane Spark";
spellDraft.system.spellLevel = 1;
spellDraft.system.school = "Evocation";
spellDraft.system.description = "<p>Deals 1d6 electricity damage.</p>";
spellDraft.spellClassEntries = [
  { label: "Sorcerer/Wizard", level: 1 },
  { label: "Bard", level: 1 },
];
const spellPayload = buildItemPayload(spellDraft, { isEdit: false });
assert.equal(spellPayload.system.classLevels, "Sorcerer/Wizard 1, Bard 1");
assert.ok(spellPayload.system.description.includes("Level:"));
assert.ok(spellPayload.system.description.includes("Sorcerer/Wizard 1"));

// Armor nullable numeric fields
const armorDraft = createBlankDraft("armor");
armorDraft.name = "Chain Shirt";
armorDraft.system.acBonus = 4;
armorDraft.system.maxDex = "";
armorDraft.system.speedPenalty = "";
const armorPayload = buildItemPayload(armorDraft, { isEdit: false });
assert.equal(armorPayload.system.maxDex, null);
assert.equal(armorPayload.system.speedPenalty, null);

const packChainShirt = hydrateDraftFromItem({
  name: "Chain shirt",
  type: "armor",
  system: { armorType: "light", acBonus: 4, maxDex: 4, acp: -2, spellFailure: 20 },
});
assert.equal(packChainShirt.system.checkPenalty, 2);
assert.equal(packChainShirt.system.arcaneSpellFailure, 20);
const packChainShirtPayload = buildItemPayload(packChainShirt, { isEdit: true });
assert.equal(packChainShirtPayload.system.checkPenalty, 2);
assert.equal(packChainShirtPayload.system.arcaneSpellFailure, 20);

// Review sections & snippets
const sections = buildReviewSections(hydrated, { folderName: "Magic Weapons" });
assert.equal(sections.length, 2);
assert.ok(sections[0].rows.some((r) => r.label === "Folder" && r.value === "Magic Weapons"));
assert.ok(sections[1].rows.some((r) => r.label === "Flags" && r.value.includes("Keen")));

const wizardTemplate = readFileSync(new URL("../templates/apps/item-wizard.hbs", import.meta.url), "utf8");
assert.match(wizardTemplate, /<select data-draft-path="system\.weaponSize"/);
assert.equal(wizardTemplate.includes('data-draft-path="system.weaponSize" value='), false);

assert.equal(extractDescriptionHtml({ value: "<p>Hi</p>" }), "<p>Hi</p>");
assert.equal(stripHtmlToSnippet("<p>Hello   <b>world</b></p>", 50), "Hello world");

console.log("item-wizard.test.mjs: all assertions passed");
