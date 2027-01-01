import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { extractBaseDamageFormula } from "../module/helpers/crit-fumble.mjs";
import { composeDamageFormula, resolveIncomingDamage, getTargetDefense } from "../module/helpers/combat-resolution.mjs";
import { applyEnergyToDamage, bonusSpellsForScore, summarizeConditions } from "../module/helpers/combat-rules.mjs";
import { applyDamageReduction, agingAdjustments, multiclassXpPenalty } from "../module/helpers/open-rules.mjs";
import { clampTransferQuantity } from "../module/helpers/loot.mjs";
import { alignmentRequirementMatches, computeStartingHp } from "../module/helpers/progression-rules.mjs";
import { getCarryingLimitsForStrength } from "../module/helpers/carrying-capacity.mjs";
import { weaponSizePenalty, turningDestructionMaxHd } from "../module/helpers/phb-rest.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";
import { isCombatantDefeated } from "../module/helpers/combat-xp.mjs";
import { weaponChosen, visionFromSenses } from "../module/helpers/table-combat.mjs";

function walkMjs(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMjs(full, out);
    else if (entry.name.endsWith(".mjs")) out.push(full);
  }
  return out;
}

test("no BaseChatMessage references remain in module/", () => {
  const files = walkMjs(path.resolve("module"));
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    assert.equal(src.includes("BaseChatMessage"), false, `Found BaseChatMessage in ${file}`);
  }
});

test("extractBaseDamageFormula preserves multi-dice formulas when stripping flat modifiers", () => {
  assert.equal(extractBaseDamageFormula({}, { damageFormula: "1d8 + 2d6 + 4" }), "1d8 + 2d6");
  assert.equal(extractBaseDamageFormula({}, { damageFormula: "1d6 - 2" }), "1d6");
  assert.equal(extractBaseDamageFormula({}, { damageFormula: "2d6+1d4+3" }), "2d6+1d4");
});

test("composeDamageFormula appends extraFormula (sneak attack) without multiplying on crit", () => {
  const critX2 = composeDamageFormula("1d8 + 3", 2, 2, "2d6");
  assert.equal((critX2.match(/2d6/g) || []).length, 1);
  assert.equal((critX2.match(/1d8/g) || []).length, 2);
});

test("applyEnergyToDamage flags isEnergy and resolveIncomingDamage skips DR for energy", () => {
  const fire = applyEnergyToDamage(20, "fire", { resist: { fire: 5 } });
  assert.equal(fire.isEnergy, true);
  assert.equal(fire.amount, 15);
  const slash = applyEnergyToDamage(20, "slashing", { resist: { fire: 5 } });
  assert.equal(slash.isEnergy, false);

  const actorSystem = {
    attributes: { dr: [{ amount: 10, bypass: "magic" }] },
    traits: { energy: { resist: { fire: 0 } } }
  };
  const res = resolveIncomingDamage({
    rawAmount: 15,
    damageType: "fire",
    targetDefense: { dr: actorSystem.attributes.dr, energy: actorSystem.traits.energy }
  });
  assert.equal(res.finalAmount, 15);
  assert.equal(res.notes.length, 0);
});

test("applyDamageReduction handles physical types and compound and/or bypasses", () => {
  const drAnd = [{ amount: 10, bypass: "good and silver" }];
  assert.equal(applyDamageReduction(20, { dr: drAnd, alignment: "good", damageType: "slashing" }).applied, 10);
  assert.equal(applyDamageReduction(20, { dr: drAnd, alignment: "good", material: "silver", damageType: "slashing" }).applied, 0);

  const drOr = [{ amount: 5, bypass: "bludgeoning or magic" }];
  assert.equal(applyDamageReduction(20, { dr: drOr, damageType: "slashing" }).applied, 5);
  assert.equal(applyDamageReduction(20, { dr: drOr, damageType: "bludgeoning" }).applied, 0);
  assert.equal(applyDamageReduction(20, { dr: drOr, magic: true, damageType: "slashing" }).applied, 0);
});

test("getTargetDefense handles flat-footed touch AC with prone modifier", () => {
  const targetSystem = {
    attributes: { ac: { normal: 18, touch: 13, flatFooted: 15, prone: true }, combat: { flatFooted: true } }
  };
  const ffTouch = getTargetDefense(targetSystem, { acMode: "auto", isTouch: true, isRanged: false });
  // touch 13 - (18 - 15) = 10, prone melee -4 => 6
  assert.equal(ffTouch.ac, 6);
});

test("clampTransferQuantity returns 0 when stock is 0", () => {
  assert.equal(clampTransferQuantity(1, 0), 0);
  assert.equal(clampTransferQuantity(5, 3), 3);
  assert.equal(clampTransferQuantity(0, 3), 1);
});

test("character wizard honors ignore class alignment house rule", () => {
  const src = fs.readFileSync(path.resolve("module/apps/character-wizard.mjs"), "utf8");
  assert.match(src, /ignoreAlignmentRestrictions:\s*getHouseRules\(\)\.ignoreAlignmentRestrictions/);
  assert.match(src, /if \(getHouseRules\(\)\.ignoreAlignmentRestrictions\) return \{ ok: true, reasons: \[\] \}/);
});

test("character wizard uses shared domain allowance so imported clerics still get a domain picker", () => {
  const src = fs.readFileSync(path.resolve("module/apps/character-wizard.mjs"), "utf8");
  assert.match(src, /sumDomainAllowance/);
  assert.doesNotMatch(src, /spellcasting: \{ domainSlots: cls\.domainSlots \}/);
});

test("alignmentRequirementMatches handles non- hyphenation and or lists", () => {
  assert.equal(alignmentRequirementMatches("any non-lawful", "cg"), true);
  assert.equal(alignmentRequirementMatches("any non-lawful", "lg"), false);
  assert.equal(alignmentRequirementMatches("lawful good or neutral good", "ng"), true);
  assert.equal(alignmentRequirementMatches("lawful good, neutral good, or chaotic good", "cg"), true);
  assert.equal(alignmentRequirementMatches("lawful good or neutral good", "ce"), false);
});

test("computeStartingHp respects conScore of 0", () => {
  const hp = computeStartingHp([{ hitDie: "d8", level: 2 }], 0);
  // con 0 => mod -5, level 1: max(1, 8-5)=3, level 2: max(1, 5-5)=1 => 4
  assert.equal(hp, 4);
});

test("getCarryingLimitsForStrength returns zeros for str <= 0", () => {
  assert.deepEqual(getCarryingLimitsForStrength(0), { lightMax: 0, mediumMax: 0, heavyMax: 0 });
  assert.deepEqual(getCarryingLimitsForStrength(-2), { lightMax: 0, mediumMax: 0, heavyMax: 0 });
});

test("3.5e SRD rules: aging, multiclassXpPenalty, weaponSizePenalty, turningDestructionMaxHd, reach & speed", () => {
  assert.deepEqual(agingAdjustments("old"), { str: -3, dex: -3, con: -3, int: 2, wis: 2, cha: 2 });
  assert.deepEqual(agingAdjustments("venerable"), { str: -6, dex: -6, con: -6, int: 3, wis: 3, cha: 3 });

  assert.equal(multiclassXpPenalty([{ name: "Fighter", level: 5 }, { name: "Wizard", level: 1 }], "Fighter").percent, 0);
  assert.equal(multiclassXpPenalty([{ name: "Fighter", level: 5 }, { name: "Wizard", level: 1 }, { name: "Rogue", level: 1 }], "Fighter").percent, 0);

  assert.equal(weaponSizePenalty("med", "sm").penalty, 2);
  assert.equal(weaponSizePenalty("med", "lg").penalty, 2);
  assert.equal(weaponSizePenalty("med", "lg", { powerfulBuild: true }).penalty, 0);

  assert.equal(turningDestructionMaxHd(5, 10), 5);
  assert.equal(turningDestructionMaxHd(5, 13), 6);
  assert.equal(turningDestructionMaxHd(5, 22), 9);

  assert.equal(CTSDND35.sizeReachFt.tiny, 0);
  assert.equal(CTSDND35.speedFromLoadEncumbrance(0, "heavy"), 0);
  assert.equal(CTSDND35.speedFromLoadEncumbrance(50, "medium"), 35);
  assert.equal(CTSDND35.speedFromLoadEncumbrance(60, "medium"), 40);
});

test("combat-xp, table-combat, and combat-rules guards", () => {
  assert.equal(isCombatantDefeated({ defeated: false, actor: { system: { attributes: { hp: { value: null, max: 10 } } } } }), false);
  assert.equal(isCombatantDefeated({ defeated: false, actor: { system: { attributes: { hp: { value: 0, max: 10 } } } } }), true);
  assert.equal(weaponChosen("", ["Longsword"]), false);
  assert.equal(weaponChosen("   ", ["Longsword"]), false);
  assert.equal(weaponChosen("Longsword", ["longsword"]), true);

  assert.equal(bonusSpellsForScore(NaN, 1), 0);
  assert.equal(summarizeConditions({ cowering: true }).cannotAttack, true);
  assert.equal(summarizeConditions({ restrained: true }).attackPenalty, 2);
  assert.equal(summarizeConditions({ blinded: true }).speedHalves, 1);

  const senses = visionFromSenses({ blindsense: 30, blindsight: 0 });
  assert.equal(senses.range, 0);
});
