import test from "node:test";
import assert from "node:assert/strict";
import {
  adjustCr,
  buildTemplateApplication,
  buildTemplateRevert,
  estimateActorHitDice,
  formatCrValue,
  formatTemplateSummary,
  extractLevelAdjustmentFromText,
  normalizeTemplateSystem,
  parseCrValue,
  parseDrString,
  parseLevelAdjustmentDelta,
  resolveTemplateLevelAdjustment,
  templateSkillBonuses,
  templateSpellLikeAbilities,
  templateAbilityPickCount,
  templateChosenSpecialAbilities,
  templateChosenSpellLikeAbilities,
  templateSpecialAbilities,
  inferChosenTemplateAbilities,
} from "../module/helpers/creature-templates.mjs";
import { SRD_CREATURE_TEMPLATES } from "../module/helpers/srd-templates.mjs";
import {
  COMPENDIUM_SEARCH_CATEGORIES,
  getCompendiumEntryCategory,
} from "../module/helpers/compendium-packs.mjs";

function makeGoblin() {
  return {
    name: "Goblin",
    type: "npc",
    system: {
      abilities: {
        str: { value: 11 },
        dex: { value: 13 },
        con: { value: 12 },
        int: { value: 10 },
        wis: { value: 9 },
        cha: { value: 6 },
      },
      attributes: {
        hp: { value: 5, max: 5, formula: "1d8+1" },
        ac: { naturalArmor: 0 },
        sr: { value: 0 },
        dr: [],
        energy: {
          resist: { fire: 0, cold: 0, acid: 0, electricity: 0, sonic: 0 },
          immune: { fire: false, cold: false, acid: false, electricity: false, sonic: false },
          vulnerable: { fire: false, cold: false, acid: false, electricity: false, sonic: false },
        },
        savingThrows: {
          fort: { bonus: 0 },
          ref: { bonus: 0 },
          will: { bonus: 0 },
        },
        speed: {
          land: { base: 30 },
          fly: { base: 0, maneuverability: "average" },
          swim: { base: 0 },
          climb: { base: 0 },
          burrow: { base: 0 },
        },
      },
      details: { cr: "1/3", creatureType: "Humanoid", creatureSubtype: "Goblinoid", levelAdjustment: 0 },
      traits: {
        size: "sm",
        type: "Humanoid",
        subtype: "Goblinoid",
        senses: { darkvision: 60, lowLightVision: false, blindsense: 0, blindsight: 0, tremorsense: 0, scent: false },
      },
    },
    items: [],
  };
}

function applyFlatUpdates(target, updates) {
  const clone = JSON.parse(JSON.stringify(target));
  for (const [path, val] of Object.entries(updates)) {
    const parts = path.split(".");
    let cur = clone;
    for (let i = 0; i < parts.length - 1; i++) {
      cur[parts[i]] ??= {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = JSON.parse(JSON.stringify(val));
  }
  return clone;
}

test("CR parsing, formatting, and adjustment handle integers, fractions, and minCr", () => {
  assert.equal(parseCrValue("1/4"), 0.25);
  assert.equal(parseCrValue("5"), 5);
  assert.equal(parseCrValue("—"), null);
  assert.equal(formatCrValue(0.5), "1/2");
  assert.equal(formatCrValue(3.9), "3");
  assert.equal(adjustCr("1/3", 2), "2");
  assert.equal(adjustCr("1/3", 2, { minCr: 3 }), "3");
  assert.equal(adjustCr("4", 2), "6");
  assert.equal(adjustCr("1", -1), "1/2");
});

test("parseDrString parses standard DR strings", () => {
  assert.deepEqual(parseDrString("10/silver and magic"), { amount: 10, bypass: "silver and magic" });
  assert.deepEqual(parseDrString("5/—"), { amount: 5, bypass: "" });
  assert.equal(parseDrString(""), null);
});

test("estimateActorHitDice reads formula, racialHd, and class levels", () => {
  assert.equal(estimateActorHitDice(makeGoblin()), 1);
  assert.equal(
    estimateActorHitDice({
      system: { details: { racialHd: 4 }, attributes: { hp: { formula: "4d10+12" } } },
      items: [{ type: "class", system: { level: 3 } }],
    }),
    7
  );
});

test("Half-Dragon applies cleanly and reverts to exact original goblin", () => {
  const goblin = makeGoblin();
  const halfDragon = SRD_CREATURE_TEMPLATES.find((t) => t.name === "Half-Dragon");
  const res = buildTemplateApplication(goblin, halfDragon);

  assert.equal(res.updates.name, "Half-Dragon Goblin");
  assert.equal(res.updates["system.traits.type"], "Dragon");
  assert.equal(res.updates["system.traits.subtype"], "Goblinoid, Augmented Humanoid");
  assert.equal(res.updates["system.details.cr"], "3"); // 1/3 + 2, min 3
  assert.equal(res.updates["system.details.levelAdjustment"], 3);
  assert.equal(res.updates["system.abilities.str.value"], 19);
  assert.equal(res.updates["system.abilities.con.value"], 14);
  assert.equal(res.updates["system.abilities.int.value"], 12);
  assert.equal(res.updates["system.abilities.cha.value"], 8);
  assert.equal(res.updates["system.attributes.ac.naturalArmor"], 4);
  assert.equal(res.updates["system.traits.senses.lowLightVision"], true);
  // Goblin is Small, Half-Dragon wings require Large+
  assert.equal(res.updates["system.attributes.speed.fly.base"], undefined);

  const mutated = applyFlatUpdates(goblin, res.updates);
  const revert = buildTemplateRevert(mutated, { system: { snapshot: res.snapshot } });
  const restored = applyFlatUpdates(mutated, revert.updates);
  assert.deepEqual(restored, goblin);
});

test("Lich uses 'min' natural armor mode, sets Con to nonability (0), and updates HD formula to d12", () => {
  const wizard = makeGoblin();
  wizard.name = "Archmage";
  wizard.system.details.cr = "11";
  wizard.system.attributes.hp.formula = "11d4+22";
  wizard.system.attributes.ac.naturalArmor = 2;
  const lich = SRD_CREATURE_TEMPLATES.find((t) => t.name === "Lich");
  const res = buildTemplateApplication(wizard, lich);

  assert.equal(res.updates.name, "Lich Archmage");
  assert.equal(res.updates["system.abilities.con.value"], 0);
  assert.equal(res.updates["system.abilities.int.value"], 12);
  assert.equal(res.updates["system.attributes.ac.naturalArmor"], 5);
  assert.equal(res.updates["system.attributes.hp.formula"], "11d12+22");
  assert.equal(res.updates["system.details.cr"], "13");
  assert.deepEqual(res.updates["system.attributes.dr"], [{ amount: 15, bypass: "bludgeoning and magic" }]);
  assert.equal(res.updates["system.attributes.energy.immune.cold"], true);
  assert.equal(res.updates["system.attributes.energy.immune.electricity"], true);
});

test("Celestial Creature scales CR, DR, resistance, SR, and enforces min Int 3 by HD", () => {
  const wolf = makeGoblin();
  wolf.name = "Dire Wolf";
  wolf.system.abilities.int.value = 2;
  wolf.system.details.cr = "3";
  wolf.system.attributes.hp.formula = "6d8+18";
  const celestial = SRD_CREATURE_TEMPLATES.find((t) => t.name === "Celestial Creature");
  const res = buildTemplateApplication(wolf, celestial);

  assert.equal(res.updates.name, "Celestial Dire Wolf");
  assert.equal(res.updates["system.abilities.int.value"], 3);
  assert.equal(res.updates["system.details.cr"], "4"); // 4-7 HD => +1
  assert.deepEqual(res.updates["system.attributes.dr"], [{ amount: 5, bypass: "magic" }]);
  assert.equal(res.updates["system.attributes.energy.resist.acid"], 5);
  assert.equal(res.updates["system.attributes.sr.value"], 11); // 6 + 5
});

test("Skeleton uses suffix naming, sets Wis/Cha, and clears Con/Int", () => {
  const goblin = makeGoblin();
  const skeleton = SRD_CREATURE_TEMPLATES.find((t) => t.name === "Skeleton");
  const res = buildTemplateApplication(goblin, skeleton);

  assert.equal(res.updates.name, "Goblin Skeleton");
  assert.equal(res.updates["system.abilities.dex.value"], 15);
  assert.equal(res.updates["system.abilities.con.value"], 0);
  assert.equal(res.updates["system.abilities.int.value"], 0);
  assert.equal(res.updates["system.abilities.wis.value"], 10);
  assert.equal(res.updates["system.abilities.cha.value"], 1);
});

test("Template LA is read from the field, description, or ECL line", () => {
  assert.equal(parseLevelAdjustmentDelta("+3 (or +2 for afflicted lycanthropes)"), 3);
  assert.equal(extractLevelAdjustmentFromText("The template allows for a level adjustment of +3 (or +2 for afflicted lycanthropes)."), "+3 (or +2 for afflicted lycanthropes)");
  assert.equal(extractLevelAdjustmentFromText("Advancement: Same as the base creature ECL: +4"), "ECL +4");
  const werebear = resolveTemplateLevelAdjustment({
    levelAdjustment: "—",
    levelAdjustmentDelta: 0,
    description: "<p>Type: unknown. CR: —. LA: —. Type change: —.</p><p>The template allows for a level adjustment of +3 (or +2 for afflicted lycanthropes).</p>",
  });
  assert.equal(werebear.levelAdjustment, "+3 (or +2 for afflicted lycanthropes)");
  assert.equal(werebear.levelAdjustmentDelta, 3);
  const mummy = normalizeTemplateSystem({
    levelAdjustment: "",
    description: "<p>Challenge Rating: Same as the base creature +2</p><p>ECL: +4</p>",
  });
  assert.equal(mummy.levelAdjustment, "ECL +4");
  assert.equal(mummy.levelAdjustmentDelta, 4);
  const halfDragon = SRD_CREATURE_TEMPLATES.find((t) => t.name === "Half-Dragon");
  const applied = buildTemplateApplication(makeGoblin(), halfDragon);
  assert.equal(applied.updates["system.details.levelAdjustment"], 3);
  const textOnly = buildTemplateApplication(makeGoblin(), {
    name: "Werebear",
    system: { levelAdjustment: "+3 (or +2 for afflicted lycanthropes)", levelAdjustmentDelta: 0 },
  });
  assert.equal(textOnly.updates["system.details.levelAdjustment"], 3);
});

test("All SRD_CREATURE_TEMPLATES normalize cleanly with unique names and descriptions", () => {
  assert.ok(SRD_CREATURE_TEMPLATES.length >= 11);
  const seen = new Set();
  for (const tpl of SRD_CREATURE_TEMPLATES) {
    assert.ok(tpl.name && typeof tpl.name === "string");
    const key = tpl.name.toLowerCase();
    assert.ok(!seen.has(key), `Duplicate SRD template name: ${tpl.name}`);
    seen.add(key);
    const norm = normalizeTemplateSystem(tpl.system);
    assert.ok(norm.description.length > 50, `Missing description for ${tpl.name}`);
    assert.ok(formatTemplateSummary(norm).length > 0, `Empty summary for ${tpl.name}`);
  }
});

test("Template skill bonuses are listed on apply and kept on the template", () => {
  const goblin = makeGoblin();
  goblin.system.skills = { mov: { ranks: 4, misc: 1 } };
  const shadow = {
    name: "Shadow Creature",
    system: {
      skills: { mov: 6 },
      senses: { darkvision: 60, lowLightVision: true },
    },
  };
  const res = buildTemplateApplication(goblin, shadow);
  assert.equal(res.updates["system.skills.mov.misc"], undefined);
  assert.ok(res.changes.some((line) => /Move Silently: \+6/.test(line)));
  assert.equal(normalizeTemplateSystem(shadow.system).skills.mov, 6);
  assert.equal(templateSkillBonuses(shadow).mov, 6);
  assert.equal(templateSkillBonuses({
    name: "Shadow Creature",
    system: { description: "<p>The creature gains a +6 racial bonus on Move Silently checks.</p>" },
  }).mov, 6);
  assert.equal(templateSpellLikeAbilities({ name: "Shadow Creature", system: {} }).length, 0);
  assert.equal(templateSpecialAbilities({ name: "Shadow Creature", system: {} })[0].name, "Shadow Blend");
  assert.equal(templateAbilityPickCount({ name: "Shadow Creature" }, 1), 1);
  assert.equal(templateAbilityPickCount({ name: "Shadow Creature" }, 7), 1);
  assert.equal(templateAbilityPickCount({ name: "Shadow Creature" }, 8), 2);
  const dumped = {
    name: "Shadow Creature",
    system: {
      spellLike: [
        { name: "Cause Fear (Shadow Creature)" },
        { name: "Mirror Image (Shadow Creature)" },
        { name: "Plane Shift (Shadow Creature)" },
      ],
    },
  };
  assert.equal(templateSpellLikeAbilities(dumped).length, 0);
  assert.deepEqual(inferChosenTemplateAbilities(dumped, [
    { name: "Cause Fear (Shadow Creature)" },
    { name: "Mirror Image (Shadow Creature)" },
    { name: "Plane Shift (Shadow Creature)" },
  ], 1), []);
  const chosen = {
    name: "Shadow Creature",
    system: { chosenSpecialAbilities: ["fast-healing"] },
  };
  assert.equal(templateChosenSpecialAbilities(chosen)[0].name, "Shadow Creature Fast Healing 2");
  assert.equal(templateChosenSpellLikeAbilities(chosen).length, 0);
  const chosenSpell = {
    name: "Shadow Creature",
    system: { chosenSpecialAbilities: ["cause-fear"] },
  };
  assert.equal(templateChosenSpellLikeAbilities(chosenSpell)[0].name, "Cause Fear (Shadow Creature)");
});

test("Compendium search includes template category", () => {
  assert.ok(COMPENDIUM_SEARCH_CATEGORIES.some((c) => c.key === "template"));
  assert.equal(COMPENDIUM_SEARCH_CATEGORIES.some((c) => c.key === "all"), false);
  assert.ok(COMPENDIUM_SEARCH_CATEGORIES.some((c) => c.key === "flaw"));
  assert.ok(COMPENDIUM_SEARCH_CATEGORIES.some((c) => c.key === "trait"));
  assert.equal(getCompendiumEntryCategory({ documentName: "Item", type: "template" }), "template");
  assert.equal(getCompendiumEntryCategory({ documentName: "Item", type: "feat", featType: "flaw" }), "flaw");
  assert.equal(getCompendiumEntryCategory({ documentName: "Item", type: "feat", featType: "Trait" }), "trait");
  assert.equal(getCompendiumEntryCategory({ documentName: "Item", type: "feat", featType: "general" }), "feat");
});
