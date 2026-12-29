import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildMonsterEquipment, findSharedPossessions, normalizeEquipmentIndex } from "../module/helpers/monster-equipment.mjs";
import { buildMonsterActorSystem, buildMonsterCombatItems, buildSpellIndex } from "../module/helpers/monster-stats.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function readJson(filename) {
  let str = fs.readFileSync(path.join(root, "srd-source", filename), "utf16le");
  if (str.charCodeAt(0) === 0xfeff) str = str.slice(1);
  return JSON.parse(str);
}

function hpFromHitDice(hitDiceText) {
  const match = String(hitDiceText || "").match(/\(([\d,]+)\s*hp\)/i);
  return match ? parseInt(match[1].replace(/,/g, ""), 10) || 0 : 0;
}

const monsters = readJson("raw_monsters.json");
const spells = readJson("raw_spells.json");
const spellIndex = buildSpellIndex(spells);
const equipIndex = normalizeEquipmentIndex(readJson("raw_equipment.json"), readJson("raw_items.json"));
const shared = findSharedPossessions(monsters);

function packed(name) {
  const row = monsters.find((monster) => monster.name === name);
  assert.ok(row, `Monster not found: ${name}`);
  const equipmentItems = buildMonsterEquipment(row, equipIndex, { sharedPossessions: shared });
  const system = buildMonsterActorSystem(row, {
    avgHp: hpFromHitDice(row.hit_dice),
    equipmentItems,
  });
  const combatItems = buildMonsterCombatItems(row, { spellIndex, equipmentItems });
  return { row, system, equipmentItems, combatItems };
}

{
  const { system, combatItems } = packed("Red Dragon, Adult");
  assert.equal(system.abilities.str.value, 33);
  assert.equal(system.abilities.cha.value, 16);
  assert.equal(system.attributes.ac.naturalArmor, 21);
  assert.equal(system.attributes.ac.normal, 29);
  assert.equal(system.attributes.bab.effectBonus, 22);
  assert.equal(system.attributes.speed.land.base, 40);
  assert.equal(system.attributes.speed.fly.base, 150);
  assert.equal(system.attributes.speed.fly.maneuverability, "poor");
  assert.equal(system.attributes.sr.value, 21);
  assert.equal(system.attributes.savingThrows.fort.total, 18);
  assert.equal(system.details.alignment, "ce");
  assert.equal(system.traits.size, "huge");
  assert.equal(system.spellcasting.classes.innate.casterLevel, 7);
  assert.equal(system.spellcasting.classes.innate.spellsPerDay[3], 4);
  assert.ok(system.attributes.dr.some((row) => row.amount === 5 && /magic/i.test(row.bypass)));
  assert.equal(system.attributes.energy.immune.fire, true);
  assert.equal(system.attributes.energy.vulnerable.cold, true);
  assert.equal(system.traits.senses.darkvision, 120);
  assert.equal(system.traits.senses.blindsense, 60);

  const names = combatItems.map((item) => `${item.type}:${item.name}`);
  assert.ok(names.includes("weapon:Bite"), names.join(", "));
  assert.ok(names.includes("weapon:Claw"), names.join(", "));
  assert.ok(names.includes("weapon:Wing"), names.join(", "));
  assert.ok(names.includes("weapon:Tail Slap"), names.join(", "));
  const breath = combatItems.find((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.ok(breath, names.join(", "));
  assert.equal(breath.system.damageFormula, "12d10");
  assert.equal(breath.system.damageType, "fire");
  assert.equal(breath.system.save.dc, 26);
  assert.ok(combatItems.some((item) => item.type === "feat" && item.name === "Power Attack"));
  assert.ok(combatItems.some((item) => item.type === "feature" && item.name === "Spells"));
  assert.ok(combatItems.some((item) => item.type === "attack" && item.name === "Crush"));
}

{
  const { combatItems } = packed("Red Dragon, Old");
  assert.ok(
    combatItems.some((item) => item.type === "spell" && /^suggestion$/i.test(item.name)),
    combatItems.map((item) => item.name).join(", "),
  );
}

{
  const { combatItems } = packed("Red Dragon, Adult");
  assert.equal(
    combatItems.some((item) => item.type === "spell" && /^suggestion$/i.test(item.name)),
    false,
  );
}

{
  const { system, combatItems } = packed("Force Dragon, Adult");
  assert.ok(system.spellcasting.classes.innate.casterLevel >= 1);
  const spells = combatItems.filter((item) => item.type === "spell").map((item) => item.name.toLowerCase());
  assert.ok(spells.includes("magic missile"), spells.join(", "));
  assert.ok(spells.includes("fireball"), spells.join(", "));
  assert.ok(spells.includes("wall of force"), spells.join(", "));
  assert.equal(spells.some((name) => /hit dice|melee|gargantuan/.test(name)), false, spells.join(", "));
}

{
  const { combatItems } = packed("Black Dragon, Adult");
  const spells = combatItems.filter((item) => item.type === "spell").map((item) => item.name.toLowerCase());
  assert.ok(spells.includes("darkness"), spells.join(", "));
  assert.equal(spells.includes("plant growth"), false, spells.join(", "));
  assert.equal(spells.some((name) => /radius|older/.test(name)), false, spells.join(", "));
}

{
  const { system, equipmentItems } = packed("Goblin, 1st-Level Warrior");
  assert.equal(system.abilities.dex.value, 13);
  assert.ok(equipmentItems.some((item) => item.name === "Morningstar"));
  assert.equal(system.attributes.speed.land.base, 30);
}

{
  const { combatItems } = packed("Black Dragon, Adult");
  const breath = combatItems.find((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.ok(breath);
  assert.equal(breath.system.damageFormula, "12d4");
  assert.equal(breath.system.damageType, "acid");
  assert.equal(breath.system.save.dc, 23);
  assert.equal(breath.system.breathWeapon, true);
}

{
  const { combatItems } = packed("Green Dragon, Adult");
  const breath = combatItems.find((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.ok(breath, combatItems.map((item) => item.name).join(", "));
  assert.equal(breath.system.damageFormula, "12d6");
  assert.equal(breath.system.damageType, "acid");
  assert.equal(breath.system.save.dc, 25);
}

{
  const { combatItems } = packed("Blue Dragon, Adult");
  const breath = combatItems.find((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.ok(breath);
  assert.equal(breath.system.damageFormula, "12d8");
  assert.equal(breath.system.damageType, "electricity");
  assert.equal(breath.system.save.dc, 25);
  assert.equal(breath.system.breath.size, 100);
}

{
  const { combatItems } = packed("Brass Dragon, Adult");
  const breaths = combatItems.filter((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.equal(breaths.length, 2, breaths.map((item) => item.name).join(", "));
  const sleep = breaths.find((item) => /sleep/i.test(item.name));
  const fire = breaths.find((item) => /fire/i.test(item.name));
  assert.ok(sleep);
  assert.equal(sleep.system.save.ability, "will");
  assert.ok(fire);
  assert.equal(fire.system.damageFormula, "6d6");
  assert.equal(fire.system.save.ability, "ref");
}

{
  const { combatItems } = packed("Hellhound");
  const breath = combatItems.find((item) => item.type === "attack" && /breath weapon/i.test(item.name));
  assert.ok(breath, combatItems.map((item) => item.name).join(", "));
  assert.equal(breath.system.damageFormula, "2d6");
  assert.equal(breath.system.damageType, "fire");
  assert.equal(breath.system.save.dc, 13);
}

console.log("monster-stats.test.mjs passed");
