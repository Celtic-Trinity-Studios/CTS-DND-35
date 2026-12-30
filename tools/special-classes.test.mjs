import assert from "node:assert/strict";
import {
  artificerCraftReserve,
  artificerInfusionsPerDay,
  buildSpecialClassState,
  essentiaCapacity,
  hydrateSpecialClassSystem,
  meldshaperProfile,
  parseInvocationLabel,
  preparationForSpecialClass,
  soulmeldSaveDc,
  registerImportedSoulmeldDocuments,
  soulmeldsForClass,
  specialClassKind,
  healingBlastEffect,
  warlockEldritchBlast,
  warlockInvocationsKnown,
  warlockMaxInvocationGrade,
  warlockMaxInvocationLevel,
} from "../module/helpers/special-classes.mjs";
import { preparationForClass } from "../module/helpers/table-combat.mjs";
import { maxSpellLevelForClass } from "../module/helpers/spell-list.mjs";

assert.equal(specialClassKind("Warlock"), "warlock");
assert.equal(specialClassKind("Artificer"), "artificer");
assert.equal(specialClassKind("Incarnate"), "incarnate");
assert.equal(specialClassKind("Totemist"), "totemist");
assert.equal(specialClassKind("Wizard"), "");
assert.equal(specialClassKind("Swordsage"), "swordsage");
assert.equal(specialClassKind("Binder"), "binder");
assert.equal(specialClassKind("Truenamer"), "truenamer");

assert.equal(warlockInvocationsKnown(1), 1);
assert.equal(warlockInvocationsKnown(2), 2);
assert.equal(warlockInvocationsKnown(11), 7);
assert.equal(warlockInvocationsKnown(20), 12);
assert.equal(warlockMaxInvocationGrade(1), "least");
assert.equal(warlockMaxInvocationGrade(6), "lesser");
assert.equal(warlockMaxInvocationGrade(11), "greater");
assert.equal(warlockMaxInvocationGrade(16), "dark");
assert.equal(warlockMaxInvocationLevel(1), 2);
assert.equal(warlockMaxInvocationLevel(16), 9);

const blast = warlockEldritchBlast(5);
assert.equal(blast.damage, "3d6");
assert.equal(blast.spellLevel, 2);
assert.equal(warlockEldritchBlast(1).spellLevel, 1);
assert.equal(warlockEldritchBlast(18).spellLevel, 9);
assert.equal(warlockEldritchBlast(13).damage, "6d6");
assert.equal(warlockEldritchBlast(14).damage, "7d6");
assert.equal(warlockEldritchBlast(17).damage, "8d6");
assert.equal(warlockEldritchBlast(20).damage, "9d6");
assert.equal(healingBlastEffect("Humanoid"), "heal");
assert.equal(healingBlastEffect("Undead"), "damage");
assert.equal(healingBlastEffect("Construct"), "none");

const parsed = parseInvocationLabel("Eldritch Spear (Least; 2nd; Blast Shape)");
assert.equal(parsed.grade, "least");
assert.equal(parsed.level, 2);
assert.equal(parsed.blastShape, true);
assert.equal(parseInvocationLabel("Dark Foresight (Dark; 9th)").level, 9);

assert.equal(artificerCraftReserve(1), 20);
assert.equal(artificerCraftReserve(6), 150);
assert.equal(artificerCraftReserve(20), 5000);
assert.deepEqual(artificerInfusionsPerDay(1), { 1: 2 });
assert.deepEqual(artificerInfusionsPerDay(5), { 1: 3, 2: 3, 3: 1 });
assert.equal(artificerInfusionsPerDay(20)[6], 4);

assert.equal(essentiaCapacity(1), 1);
assert.equal(essentiaCapacity(6), 2);
assert.equal(essentiaCapacity(12), 3);
assert.equal(essentiaCapacity(18), 4);

const incarnate = meldshaperProfile("incarnate", 1, { conScore: 12, characterLevel: 1 });
assert.equal(incarnate.soulmelds, 2);
assert.equal(incarnate.soulmeldLimit, 2);
assert.equal(incarnate.essentia, 1);
assert.equal(incarnate.ability, "wis");
assert.equal(meldshaperProfile("incarnate", 1, { conScore: 10, characterLevel: 1 }).soulmeldLimit, 0);
assert.equal(meldshaperProfile("incarnate", 1, { conScore: 11, characterLevel: 1 }).soulmeldLimit, 1);
assert.equal(meldshaperProfile("soulborn", 4, { conScore: 14, characterLevel: 4 }).meldshaperLevel, 2);
assert.equal(meldshaperProfile("totemist", 2, { conScore: 16, characterLevel: 2 }).binds, 1);
assert.ok(meldshaperProfile("totemist", 2, { conScore: 16, characterLevel: 2 }).chakras.includes("totem"));
assert.equal(soulmeldSaveDc({ essentia: 2, abilityMod: 3 }), 15);

const warlockSystem = { spellcasting: { type: "none", ability: "" }, requirements: { req_alignment: "Chaotic, Evil" } };
hydrateSpecialClassSystem("Warlock", warlockSystem);
assert.equal(warlockSystem.spellcasting.type, "invocation");
assert.equal(warlockSystem.spellcasting.ability, "cha");
assert.equal(warlockSystem.requirements.req_alignment, "any");
assert.equal(maxSpellLevelForClass(warlockSystem, 1), 2);
assert.equal(preparationForClass("Warlock", warlockSystem.spellcasting.type), "invocation");
assert.equal(preparationForSpecialClass("Artificer", "arcane"), "infusion");

const artificerSystem = { spellcasting: { type: "arcane", ability: "int", progression: {} } };
hydrateSpecialClassSystem("Artificer", artificerSystem);
assert.equal(artificerSystem.spellcasting.type, "infusion");
assert.equal(maxSpellLevelForClass(artificerSystem, 1), 1);
assert.equal(preparationForClass("Artificer", "infusion"), "infusion");

assert.equal(soulmeldsForClass("incarnate", "ng").length, 0);
registerImportedSoulmeldDocuments([
  { name: "Crystal Helm", type: "feature", system: { featureType: "soulmeld", chakras: ["crown"], meldClasses: "incarnate, soulborn" } },
  { name: "Armguards of Disruption", type: "feature", system: { featureType: "soulmeld", chakras: ["arms"], alignment: "good", meldClasses: "incarnate" } },
  { name: "Necrocarnum Circlet", type: "feature", system: { featureType: "soulmeld", chakras: ["crown"], alignment: "evil", meldClasses: "incarnate" } },
  { name: "Sphinx Claws", type: "feature", system: { featureType: "soulmeld", chakras: ["hands"], meldClasses: "totemist" } },
]);
assert.ok(soulmeldsForClass("incarnate", "ng").some((row) => row.name === "Crystal Helm"));
assert.ok(soulmeldsForClass("incarnate", "ng").some((row) => row.name === "Armguards of Disruption"));
assert.equal(soulmeldsForClass("incarnate", "ng").some((row) => row.name === "Necrocarnum Circlet"), false);
assert.ok(soulmeldsForClass("incarnate", "ne").some((row) => row.name === "Necrocarnum Circlet"));
assert.ok(soulmeldsForClass("totemist", "tn").some((row) => row.name === "Sphinx Claws"));

const actor = {
  items: [
    { type: "class", name: "Warlock", system: { level: 5 } },
    { type: "class", name: "Artificer", system: { level: 3 } },
    { type: "class", name: "Incarnate", system: { level: 2 } },
  ],
};
const state = buildSpecialClassState(actor, {
  details: { level: { value: 10 }, alignment: "ng" },
  abilities: { con: { effective: 14 }, wis: { mod: 2 } },
  spellcasting: { craftReserve: { level: 3, current: 12 }, warlock: { energyTypes: ["fire", "cold"] } },
  incarnum: { shaped: [{ name: "Crystal Helm", essentia: 1 }] },
});
assert.equal(state.warlock.blast.damage, "3d6");
assert.equal(state.warlock.invocationsKnown, 3);
assert.equal(state.warlock.divine, false);
assert.equal(state.artificer.craftReserve, 12);
assert.equal(state.meldshapers[0].soulmelds, 3);
assert.equal(state.essentiaPool, 2);
assert.equal(state.essentiaFree, 1);

const adeptActor = {
  items: [
    { type: "class", name: "Swordsage", system: { level: 4 } },
    { type: "class", name: "Binder", system: { level: 2 } },
  ],
};
const adeptState = buildSpecialClassState(adeptActor, {
  details: { level: { value: 6 } },
  specialClasses: {
    swordsage: { maneuversReadied: ["Burning Blade"] },
    binder: { active: ["Amon"] },
  },
});
assert.equal(adeptState.martialAdepts[0].kind, "swordsage");
assert.equal(adeptState.martialAdepts[0].level, 4);
assert.deepEqual(adeptState.martialAdepts[0].maneuversReadied, ["Burning Blade"]);
assert.deepEqual(adeptState.martialAdepts[0].maneuversExpended, []);
assert.equal(adeptState.pactMagic[0].kind, "binder");
assert.deepEqual(adeptState.pactMagic[0].active, ["Amon"]);

console.log("special class tests passed");
