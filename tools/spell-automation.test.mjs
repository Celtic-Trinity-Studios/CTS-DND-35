import assert from "node:assert/strict";
import {
  buildSpellBuffPayload,
  computeHealingApplication,
  creatureIsPartySide,
  formatModifierSummary,
  gridSizeForSizeKey,
  normalizeSpellName,
  resolveBuffModifierTypes,
  resolveSpellAutomation,
  spellSkipsPartyDebuff,
} from "../module/helpers/spell-automation.mjs";
import { DEFAULT_HOUSE_RULES, RAW_D35_RULES, normalizeHouseRules } from "../module/helpers/house-rules.mjs";

// --- House rule toggle ---
assert.equal(DEFAULT_HOUSE_RULES.autoApplySpellEffects, true);
assert.equal(RAW_D35_RULES.autoApplySpellEffects, true);
assert.equal(normalizeHouseRules({}).autoApplySpellEffects, true);
assert.equal(normalizeHouseRules({ autoApplySpellEffects: false }).autoApplySpellEffects, false);
assert.equal(normalizeHouseRules({ autoApplySpellEffects: "false" }).autoApplySpellEffects, false);
assert.equal(normalizeHouseRules({ autoApplySpellEffects: "true" }).autoApplySpellEffects, true);

// --- Name normalization & aliases ---
assert.equal(normalizeSpellName("Enlarge"), "enlarge person");
assert.equal(normalizeSpellName("Enlarge Person"), "enlarge person");
assert.equal(normalizeSpellName("Mass Enlarge Person"), "enlarge person");
assert.equal(normalizeSpellName("Enlarge Person, Mass"), "enlarge person");
assert.equal(normalizeSpellName("Melf\u2019s Acid Arrow"), "acid arrow");
assert.equal(normalizeSpellName("Greater Invisibility"), "invisibility");
assert.equal(normalizeSpellName("Mass Cure Light Wounds"), "cure light wounds, mass");
assert.equal(normalizeSpellName("Bull\u2019s Strength"), "bull's strength");

// --- Enlarge Person ---
{
  const plan = resolveSpellAutomation(
    {
      name: "Enlarge Person",
      system: {
        duration: { value: "1 min./level" },
        description: "<table><tr><td><b>Saving Throw:</b></td><td>Fortitude negates</td></tr></table>",
      },
    },
    3,
  );
  assert.ok(plan);
  assert.equal(plan.kind, "buff");
  assert.equal(plan.isHarmless, true);
  assert.equal(plan.isHostile, false);
  assert.deepEqual(plan.buff.modifiers, { sizeSteps: 1, str: 2, dex: -2 });
  assert.equal(plan.buff.sizeSteps, 1);
  assert.equal(plan.durationRounds, 30);
}

// --- Enlarge alias + Extend metamagic ---
{
  const plan = resolveSpellAutomation(
    {
      name: "Enlarge",
      system: {
        duration: { value: "1 min./level" },
        metamagic: { extend: "true" },
      },
    },
    2,
  );
  assert.ok(plan);
  assert.equal(plan.durationRounds, 40);
  assert.deepEqual(plan.buff.modifiers, { sizeSteps: 1, str: 2, dex: -2 });
}

// --- Reduce Person ---
{
  const plan = resolveSpellAutomation({ name: "Reduce Person", system: { duration: "1 min./level" } }, 4);
  assert.deepEqual(plan.buff.modifiers, { sizeSteps: -1, dex: 2, str: -2 });
}

// --- Scaling AC buffs ---
assert.equal(resolveSpellAutomation({ name: "Shield of Faith", system: {} }, 1).buff.modifiers.deflection, 2);
assert.equal(resolveSpellAutomation({ name: "Shield of Faith", system: {} }, 6).buff.modifiers.deflection, 3);
assert.equal(resolveSpellAutomation({ name: "Shield of Faith", system: {} }, 18).buff.modifiers.deflection, 5);
assert.equal(resolveSpellAutomation({ name: "Shield of Faith", system: {} }, 30).buff.modifiers.deflection, 5);

assert.equal(resolveSpellAutomation({ name: "Barkskin", system: {} }, 3).buff.modifiers.naturalArmor, 2);
assert.equal(resolveSpellAutomation({ name: "Barkskin", system: {} }, 6).buff.modifiers.naturalArmor, 3);
assert.equal(resolveSpellAutomation({ name: "Barkskin", system: {} }, 12).buff.modifiers.naturalArmor, 5);

// --- Mage Armor, Shield, Haste, Aid ---
assert.equal(resolveSpellAutomation({ name: "Mage Armor", system: {} }, 1).buff.modifiers.armor, 4);
assert.equal(resolveSpellAutomation({ name: "Shield", system: {} }, 1).buff.modifiers.shield, 4);
{
  const haste = resolveSpellAutomation({ name: "Haste", system: { duration: "1 round/level" } }, 5);
  assert.deepEqual(haste.buff.modifiers, { attack: 1, dodge: 1, ref: 1, landSpeed: 30 });
  assert.equal(haste.durationRounds, 5);
}
{
  const aid = resolveSpellAutomation({ name: "Aid", system: {} }, 7);
  assert.equal(aid.buff.modifiers.attack, 1);
  assert.equal(aid.tempHp.formula, "1d8 + 7");
}

// --- Damage spells ---
assert.equal(resolveSpellAutomation({ name: "Magic Missile", system: {} }, 1).damage.formula, "1d4 + 1");
assert.equal(resolveSpellAutomation({ name: "Magic Missile", system: {} }, 5).damage.formula, "3d4 + 3");
assert.equal(resolveSpellAutomation({ name: "Magic Missile", system: {} }, 15).damage.formula, "5d4 + 5");

{
  const fb = resolveSpellAutomation(
    {
      name: "Fireball",
      system: {
        description: "<table><tr><td><b>Saving Throw:</b></td><td>Reflex half</td></tr></table>",
      },
    },
    8,
  );
  assert.equal(fb.kind, "damage");
  assert.equal(fb.isHostile, true);
  assert.equal(fb.damage.formula, "8d6");
  assert.equal(fb.damage.damageType, "fire");
  assert.equal(fb.save.ability, "ref");
  assert.equal(fb.save.half, true);
}
assert.equal(resolveSpellAutomation({ name: "Fireball", system: {} }, 20).damage.formula, "10d6");

// --- Healing spells ---
assert.equal(resolveSpellAutomation({ name: "Cure Light Wounds", system: {} }, 3).heal.formula, "1d8 + 3");
assert.equal(resolveSpellAutomation({ name: "Cure Light Wounds", system: {} }, 12).heal.formula, "1d8 + 5");
assert.equal(resolveSpellAutomation({ name: "Heal", system: {} }, 11).heal.formula, "110");
assert.equal(resolveSpellAutomation({ name: "Heal", system: {} }, 20).heal.formula, "150");

// --- Conditions & debuffs ---
{
  const hold = resolveSpellAutomation(
    {
      name: "Hold Person",
      system: {
        description: "<table><tr><td><b>Saving Throw:</b></td><td>Will negates</td></tr></table>",
        duration: "1 round/level",
      },
    },
    4,
  );
  assert.equal(hold.isHostile, true);
  assert.deepEqual(hold.conditions, ["paralyzed"]);
  assert.equal(hold.save.ability, "will");
  assert.equal(hold.save.negates, true);
}
{
  const roe = resolveSpellAutomation({ name: "Ray of Enfeeblement", system: {} }, 6);
  assert.equal(roe.buff.dynamicModifiers.str.formula, "1d6 + 3");
  assert.equal(roe.buff.dynamicModifiers.str.sign, -1);
}

// --- Generic description fallback parser ---
{
  const custom = resolveSpellAutomation(
    {
      name: "Frost Nova",
      system: {
        description: "<p>A burst of ice deals 1d6 points of cold damage per caster level (maximum 5d6).</p>",
      },
    },
    7,
  );
  assert.equal(custom.damage.formula, "5d6");
  assert.equal(custom.damage.damageType, "cold");
}
{
  const customHeal = resolveSpellAutomation(
    {
      name: "Mend Flesh",
      system: {
        description: "<p>Restores vitality and cures 2d6 points of damage +1 point per caster level (maximum +10).</p>",
      },
    },
    4,
  );
  assert.equal(customHeal.heal.formula, "2d6 + 4");
}
{
  const utility = resolveSpellAutomation(
    { name: "Prestidigitation", system: { description: "<p>Minor tricks for novice spellcasters.</p>" } },
    1,
  );
  assert.equal(utility, null);
}

// --- Healing application (3.5e SRD p. 146: removes equal nonlethal) ---
{
  const res = computeHealingApplication({ hp: { value: 12, max: 20, nonlethal: 7 }, amount: 10 });
  assert.equal(res.nextHp, 20);
  assert.equal(res.healed, 8);
  assert.equal(res.nonlethalRemoved, 7);
  assert.equal(res.patch["system.attributes.hp.nonlethal"], 0);
}

// --- Grid size mapping ---
assert.deepEqual(gridSizeForSizeKey("med"), { width: 1, height: 1 });
assert.deepEqual(gridSizeForSizeKey("sm"), { width: 1, height: 1 });
assert.deepEqual(gridSizeForSizeKey("lg"), { width: 2, height: 2 });
assert.deepEqual(gridSizeForSizeKey("huge"), { width: 3, height: 3 });
assert.deepEqual(gridSizeForSizeKey("grg"), { width: 4, height: 4 });
assert.deepEqual(gridSizeForSizeKey("col"), { width: 6, height: 6 });

// --- Modifier summary ---
assert.deepEqual(formatModifierSummary({ sizeSteps: 1, str: 2, dex: -2 }), ["+1 size step", "+2 Str", "−2 Dex"]);

// --- Strength of Stone (curated registry) ---
{
  const plan = resolveSpellAutomation(
    { name: "Strength of Stone", system: { duration: "1 round/level" } },
    5,
  );
  assert.ok(plan);
  assert.equal(plan.kind, "buff");
  assert.deepEqual(plan.buff.modifiers, { str: 8 });
  assert.equal(plan.durationRounds, 5);
}

// --- Generic buff description parser (non-SRD spells) ---
{
  const plan = resolveSpellAutomation(
    {
      name: "Bite of the Wererat",
      system: {
        description: "<p>You gain a +6 enhancement bonus to Dexterity, a +2 enhancement bonus to Constitution, and a +3 enhancement bonus to natural armor.</p>",
      },
    },
    5,
  );
  // First clause matches; subsequent comma clauses with "and a +N" are conservative
  assert.ok(plan);
  assert.equal(plan.buff.modifiers.dex, 6);
}
{
  const conditional = resolveSpellAutomation(
    {
      name: "Remove Fear Test",
      system: {
        description: "<p>The subject gains a +4 morale bonus on saving throws against fear effects.</p>",
      },
    },
    3,
  );
  assert.equal(conditional, null);
}

// --- buildSpellBuffPayload for dragged spells ---
{
  const payload = buildSpellBuffPayload(
    { name: "Strength of Stone", img: "icons/magic/earth/stone.webp", system: { duration: "1 round/level" } },
    6,
  );
  assert.ok(payload);
  assert.equal(payload.buff.name, "Strength of Stone");
  assert.deepEqual(payload.buff.modifiers, { str: 8 });
  assert.equal(payload.buff.durationRounds, 6);
  assert.equal(payload.hasAutoModifiers, true);
  assert.equal(payload.rawDescription, "");
}
{
  const payload = buildSpellBuffPayload(
    {
      name: "Custom Utility Ward",
      system: { duration: "10 min./level", description: "<p>Prevents nonmagical rain from hitting you.</p>" },
    },
    4,
  );
  assert.ok(payload);
  assert.equal(payload.buff.name, "Custom Utility Ward");
  assert.deepEqual(payload.buff.modifiers, {});
  assert.equal(payload.buff.durationRounds, 400);
  assert.equal(payload.hasAutoModifiers, false);
  assert.ok(payload.rawDescription.includes("nonmagical rain"));
}

// --- Typed modifiers on registry, generic parser, and legacy buffs ---
{
  const bulls = resolveSpellAutomation({ name: "Bull's Strength", system: {} }, 3);
  assert.deepEqual(bulls.buff.modifierTypes, { str: "enhancement" });

  const stone = resolveSpellAutomation({ name: "Strength of Stone", system: {} }, 5);
  assert.deepEqual(stone.buff.modifierTypes, { str: "enhancement" });

  const enlarge = resolveSpellAutomation({ name: "Enlarge Person", system: {} }, 3);
  assert.deepEqual(enlarge.buff.modifierTypes, { str: "size", dex: "size" });

  const rage = resolveSpellAutomation({ name: "Rage", system: {} }, 5);
  assert.deepEqual(rage.buff.modifierTypes, { str: "morale", con: "morale", will: "morale" });

  const generic = resolveSpellAutomation(
    {
      name: "Bite of the Wererat",
      system: {
        description: "<p>You gain a +6 enhancement bonus to Dexterity.</p>",
      },
    },
    5,
  );
  assert.deepEqual(generic.buff.modifierTypes, { dex: "enhancement" });

  // Legacy buff without system.modifierTypes resolves from SPELL_REGISTRY
  const legacyBulls = resolveBuffModifierTypes({
    name: "Bull's Strength",
    system: { modifiers: { str: 4 } },
  });
  assert.deepEqual(legacyBulls.modifierTypes, { str: "enhancement" });
  assert.equal(legacyBulls.defaultType, "");

  // Legacy non-SRD buff resolves from description note
  const legacyCustom = resolveBuffModifierTypes({
    name: "Fist of Stone",
    system: {
      modifiers: { str: 6 },
      description: "<p>+6 enhancement bonus to Strength.</p>",
    },
  });
  assert.deepEqual(legacyCustom.modifierTypes, { str: "enhancement" });

  // Explicit modifierTypes and bonusType override defaults
  const explicitOverride = resolveBuffModifierTypes({
    name: "Bull's Strength",
    system: {
      modifiers: { str: 4 },
      modifierTypes: { str: "sacred" },
      bonusType: "morale",
    },
  });
  assert.equal(explicitOverride.modifierTypes.str, "sacred");
  assert.equal(explicitOverride.defaultType, "morale");

  // formatModifierSummary with modifierTypes annotates non-AC positive bonuses
  assert.deepEqual(
    formatModifierSummary({ sizeSteps: 1, str: 4, dex: -2, deflection: 2, landSpeed: 30 }, { str: "enhancement", dex: "size", deflection: "deflection", landSpeed: "enhancement" }),
    ["+1 size step", "+4 enhancement Str", "−2 Dex", "+2 deflection AC", "+30 ft speed (enhancement)"],
  );
}

const invocationAlias = resolveSpellAutomation({
  name: "Walk Unseen (Least; 2nd)",
  system: {
    school: "invocation",
    description: "<p>This invocation functions as the invisibility spell.</p>",
  },
}, 3);
assert.ok(invocationAlias);
assert.equal(invocationAlias.spellKey, "walk unseen");

assert.equal(creatureIsPartySide({ folderName: "Party", type: "character", disposition: -1 }), true);
assert.equal(creatureIsPartySide({ type: "character", hasPlayerOwner: true, disposition: -1 }), true);
assert.equal(creatureIsPartySide({ type: "npc", disposition: 1 }), true);
assert.equal(creatureIsPartySide({ type: "npc", disposition: -1 }), false);
assert.equal(creatureIsPartySide({ type: "character", hasPlayerOwner: false, disposition: -1 }), false);

const banePlan = resolveSpellAutomation({ name: "Bane", system: { duration: "1 min./level" } }, 1);
assert.equal(spellSkipsPartyDebuff(banePlan), true);
const fireballPlan = resolveSpellAutomation({
  name: "Fireball",
  system: {
    duration: "Instantaneous",
    description: "<p>A fireball deals 1d6 points of fire damage per caster level.</p>",
  },
}, 5);
assert.ok(fireballPlan?.damage?.formula);
assert.equal(spellSkipsPartyDebuff(fireballPlan), false);
assert.equal(spellSkipsPartyDebuff(resolveSpellAutomation({ name: "Bless", system: { duration: "1 min./level" } }, 1)), false);

console.log("spell-automation tests passed");
