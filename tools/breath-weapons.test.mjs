import assert from "node:assert/strict";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { classifyAttackMode, collectAvailableAttacks } from "../module/helpers/combat-resolution.mjs";
import {
  breathWeaponArea,
  breathWeaponItem,
  breathWeaponRepairPlan,
  breathWeaponSpellProxy,
  halfDragonBreathSpec,
  isBreathWeaponItem,
  parseMonsterBreathWeapons,
} from "../module/helpers/breath-weapons.mjs";
import { resolveSpellAutomation, spellSkipsPartyDebuff } from "../module/helpers/spell-automation.mjs";
import { monsterMatchKey } from "../module/helpers/monster-cast.mjs";

const green = parseMonsterBreathWeapons({
  name: "Green Dragon, Adult",
  type: "Dragon",
  special_attacks: "Breath weapon (50 ft. cone of corrosive (acid) gas 12d6, DC 25), crush 2d8+12 (DC 25)",
});
assert.equal(green.length, 1);
assert.equal(green[0].damageFormula, "12d6");
assert.equal(green[0].damageType, "acid");
assert.equal(green[0].saveDc, 25);
assert.equal(green[0].shape, "cone");
assert.equal(green[0].size, 50);

const silver = parseMonsterBreathWeapons({
  name: "Silver Dragon, Adult",
  type: "Dragon",
  special_attacks: "Breath weapon (50 ft. cone of paralyzing gas or 50 ft. cone of cold 12d8, DC 26)",
});
assert.equal(silver.length, 2);
assert.equal(silver[0].effect, "paralysis");
assert.equal(silver[0].saveAbility, "fort");
assert.equal(silver[1].damageType, "cold");
assert.equal(silver[1].saveAbility, "ref");

const hellhound = parseMonsterBreathWeapons({
  name: "Hellhound",
  special_attacks: "Breath weapon, fiery bite",
  full_text: "Breath Weapon (Su): 10-foot cone, once every 2d4 rounds, damage 2d6 fire, Reflex DC 13 half. The save DC is Constitution-based. Fiery Bite (Su): extra fire.",
});
assert.equal(hellhound[0].damageFormula, "2d6");
assert.equal(hellhound[0].saveDc, 13);
assert.equal(hellhound[0].recharge, "2d4");

const hyphenLine = parseMonsterBreathWeapons({
  name: "Black Dragon, Mature Adult",
  type: "Dragon",
  full_text: "Breath Weapon (Su): 100-ft. line, damage 14d4 acid, Reflex DC 26 half. Using a breath weapon is a standard action.",
});
assert.equal(hyphenLine[0].shape, "line");
assert.equal(hyphenLine[0].size, 100);
assert.equal(hyphenLine[0].damageFormula, "14d4");

const described = breathWeaponArea({
  name: "Breath Weapon (Acid)",
  system: { description: "Breath weapon (100 ft. line of acid 14d4, DC 26). Reflex half." },
});
assert.equal(described.shape, "line");
assert.equal(described.lengthFt, 100);

const item = breathWeaponItem(green[0]);
assert.equal(isBreathWeaponItem(item), true);
assert.equal(item.system.breathWeapon, true);
assert.equal(classifyAttackMode(item.system).key, "breath");

const derived = buildWeaponDerived(item.system, { itemName: item.name, itemType: "attack", bab: 22, strMod: 11, dexMod: 0, sizeAttack: -2 });
assert.equal(derived.attackLabel, "Ref DC 25 · 50 ft. cone");
assert.deepEqual(derived.attackBonuses, [0]);
assert.equal(derived.damageFormula, "12d6");

const actor = {
  items: [{ id: "b1", name: "Breath Weapon (Acid)", type: "attack", system: { damageFormula: "", save: { dc: null } } }],
};
const plan = breathWeaponRepairPlan(actor, green);
assert.equal(plan.creates.length, 0);
assert.equal(plan.updates.length, 1);
assert.equal(plan.updates[0]["system.damageFormula"], "12d6");

const half = halfDragonBreathSpec({
  items: [],
  system: { abilities: { con: { mod: 2 } }, attributes: { hp: { formula: "4d8+8" } }, details: {} },
});
assert.equal(half.damageFormula, "6d8");
assert.equal(half.saveDc, 14);

const collected = collectAvailableAttacks({
  items: [{ id: "bw", name: item.name, type: "attack", system: { ...item.system, derived } }],
  system: {},
});
assert.equal(collected.some((row) => row.breathWeapon && row.rangeFt === 50), true);

const coneArea = breathWeaponArea(item);
assert.equal(coneArea.shape, "cone");
assert.equal(coneArea.lengthFt, 50);
assert.equal(coneArea.fromCaster, true);
assert.equal(coneArea.needsDirection, true);

const proxy = breathWeaponSpellProxy({ id: "bw", ...item });
assert.equal(proxy._breathWeapon, true);
assert.equal(proxy.system.derived.dc, 25);
assert.equal(proxy.system.automation.damage.formula, "12d6");
assert.equal(proxy.system.automation.hitsAllies, true);
const automation = resolveSpellAutomation(proxy, 1);
assert.equal(automation.damage.formula, "12d6");
assert.equal(automation.damage.damageType, "acid");
assert.equal(automation.save.ability, "ref");
assert.equal(automation.save.half, true);
assert.equal(spellSkipsPartyDebuff(automation), false);

const lineItem = breathWeaponItem({
  name: "Breath Weapon",
  shape: "line",
  size: 100,
  damageFormula: "12d8",
  damageType: "electricity",
  saveAbility: "ref",
  saveDc: 25,
  saveHalf: true,
});
assert.equal(breathWeaponArea(lineItem).shape, "line");
assert.equal(breathWeaponArea(lineItem).lengthFt, 100);

const gasItem = breathWeaponItem({
  name: "Breath Weapon (Paralysis)",
  shape: "cone",
  size: 50,
  damageFormula: "",
  saveAbility: "fort",
  saveDc: 26,
  saveHalf: false,
  effect: "paralysis",
});
const gasProxy = breathWeaponSpellProxy({ id: "gas", ...gasItem });
const gasPlan = resolveSpellAutomation(gasProxy, 1);
assert.deepEqual(gasPlan.conditions, ["paralyzed"]);
assert.equal(gasPlan.save.ability, "fort");
assert.equal(gasPlan.save.negates, true);
assert.equal(spellSkipsPartyDebuff(gasPlan), false);

assert.equal(monsterMatchKey("Dragon, Black Mature Adult"), monsterMatchKey("Black Dragon, Mature adult"));
assert.equal(monsterMatchKey("Dragon, Black Mature Adult"), "black mature adult");

console.log("breath-weapons.test.mjs passed");
