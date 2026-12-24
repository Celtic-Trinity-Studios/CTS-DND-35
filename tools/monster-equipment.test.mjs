import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildMonsterEquipment,
  findSharedPossessions,
  normalizeEquipmentIndex,
  parseCostGp,
  parseWeightLb,
} from "../module/helpers/monster-equipment.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function readJson(filename) {
  let str = fs.readFileSync(path.join(root, "srd-source", filename), "utf16le");
  if (str.charCodeAt(0) === 0xfeff) str = str.slice(1);
  return JSON.parse(str);
}

// Cost & weight parsing
assert.equal(parseCostGp("15 gp"), 15);
assert.equal(parseCostGp("1 sp"), 0.1);
assert.equal(parseCostGp("5 cp"), 0.05);
assert.equal(parseCostGp("2 pp"), 20);
assert.equal(parseCostGp("2,300 gp"), 2300);
assert.equal(parseCostGp("—"), 0);
assert.equal(parseWeightLb("3 lb."), 3);
assert.equal(parseWeightLb("1/2 lb."), 0.5);
assert.equal(parseWeightLb("½ lb."), 0.5);
assert.equal(parseWeightLb("-"), 0);

const monsters = readJson("raw_monsters.json");
const index = normalizeEquipmentIndex(readJson("raw_equipment.json"), readJson("raw_items.json"));
const shared = findSharedPossessions(monsters);

function gearFor(name) {
  const row = monsters.find((m) => m.name === name);
  assert.ok(row, `Monster not found: ${name}`);
  return buildMonsterEquipment(row, index, { sharedPossessions: shared });
}

// Goblin, 1st-Level Warrior
{
  const items = gearFor("Goblin, 1st-Level Warrior");
  const names = items.map((i) => `${i.type}:${i.name}`);
  assert.ok(names.includes("weapon:Morningstar"), names.join(", "));
  assert.ok(names.includes("weapon:Javelin"), names.join(", "));
  assert.ok(names.includes("armor:Leather"), names.join(", "));
  assert.ok(names.includes("armor:Light Wooden Shield"), names.join(", "));
  const morningstar = items.find((i) => i.name === "Morningstar");
  const javelin = items.find((i) => i.name === "Javelin");
  assert.equal(morningstar.system.weaponSubtype, "melee");
  assert.equal(javelin.system.weaponSubtype, "thrown");
  const leather = items.find((i) => i.name === "Leather");
  assert.equal(leather.system.equipped, true);
  assert.equal(leather.system.acBonus, 2);
  assert.equal(leather.system.armorType, "light");
  const shield = items.find((i) => i.name === "Light Wooden Shield");
  assert.equal(shield.system.armorType, "shield");
  assert.equal(shield.system.acBonus, 1);
  assert.equal(shield.system.slot, "shield");
}

// Orc, 1st-Level Warrior
{
  const names = gearFor("Orc, 1st-Level Warrior").map((i) => `${i.type}:${i.name}`);
  assert.deepEqual(names, ["weapon:Falchion", "weapon:Javelin", "armor:Studded Leather"]);
}

// Drow, 1st-Level Warrior gets crossbow bolts
{
  const items = gearFor("Drow, 1st-Level Warrior");
  const bolts = items.find((i) => i.name === "Crossbow Bolts");
  assert.ok(bolts);
  assert.equal(bolts.type, "equipment");
  assert.equal(bolts.system.quantity, 10);
}

// Lizardfolk (second AC parenthetical has heavy shield)
{
  const names = gearFor("Lizardfolk").map((i) => `${i.type}:${i.name}`);
  assert.ok(names.includes("armor:Heavy Steel Shield"), names.join(", "));
  assert.ok(names.includes("weapon:Club"));
  assert.ok(names.includes("weapon:Javelin"));
}

// Frost Giant does NOT inherit Frost Giant Jarl's Possessions, and deduplicates Huge greataxe
{
  const fg = gearFor("Frost Giant");
  const names = fg.map((i) => `${i.type}:${i.name}`);
  assert.equal(fg.filter((i) => i.name.includes("Greataxe")).length, 1, names.join(", "));
  assert.ok(names.includes("armor:Chain Shirt"));
  assert.ok(!fg.some((i) => i.name.includes("Frost")), "Base Frost Giant must not inherit Jarl's +2 frost greataxe");
}

// Frost Giant Jarl DOES receive its Possessions
{
  const jarl = gearFor("Frost Giant Jarl, 8th-Level Blackguard");
  const names = jarl.map((i) => i.name);
  assert.ok(names.includes("+2 Frost Greataxe"), names.join(", "));
  assert.ok(names.includes("+2 Full Plate"), names.join(", "));
  assert.ok(names.includes("Cloak of Charisma +2"), names.join(", "));
  const poison = jarl.find((i) => i.name === "Bloodroot Poison");
  assert.ok(poison);
  assert.equal(poison.type, "consumable");
  assert.equal(poison.system.quantity, 2);
}

// Werewolf Lord has +3 Heavy Steel Shield as armor (not duplicate weapon)
{
  const wl = gearFor("Werewolf Lord, Human Form");
  const shields = wl.filter((i) => i.name.toLowerCase().includes("shield"));
  assert.equal(shields.length, 1, shields.map((s) => `${s.type}:${s.name}`).join(", "));
  assert.equal(shields[0].type, "armor");
}

// Harpy Archer gets special arrows (so no duplicate generic Arrows) and "Lesser Bracers of Archery" intact
{
  const ha = gearFor("Harpy Archer, 7th-Level Fighter");
  const names = ha.map((i) => i.name);
  assert.ok(names.includes("Lesser Bracers of Archery"), names.join(", "));
  assert.ok(!names.includes("Lesser"), "Must not split 'Lesser' from 'Bracers of Archery'");
  assert.ok(!names.includes("Arrows"), "Must not add generic Arrows when special arrows exist");
  assert.equal(ha.find((i) => i.name === "Cold Iron Arrows")?.system.quantity, 10);
}

// Marilith sums 1 primary + 5 off-hand longswords = 6
{
  const marilith = gearFor("Marilith");
  const ls = marilith.find((i) => i.name === "Longsword");
  assert.ok(ls);
  assert.equal(ls.system.quantity, 6);
}

// Natural-attack-only monsters have zero manufactured items
assert.equal(gearFor("Wolf").length, 0);
assert.equal(gearFor("Troll").length, 0);

// Epic monster with reversed "(dmg) melee" order
{
  const hec = gearFor("Hecatoncheires");
  const gs = hec.find((i) => i.name === "Greatsword");
  assert.ok(gs);
  assert.equal(gs.system.quantity, 100);
}

// Worm that Walks Roman numeral preserved
{
  const wtw = gearFor("Worm that Walks");
  assert.ok(wtw.some((i) => i.name === "Scroll of Summon Monster IX"));
}

// Sanity check: every generated item across all 681 monsters has valid type, non-empty name, string properties on weapons
for (const m of monsters) {
  const list = buildMonsterEquipment(m, index, { sharedPossessions: shared });
  for (const item of list) {
    assert.ok(item.name && item.name.trim().length > 0, `Empty item name on ${m.name}`);
    assert.ok(["weapon", "armor", "equipment", "consumable"].includes(item.type), `Bad type ${item.type} on ${m.name}`);
    if (item.type === "weapon") {
      assert.equal(typeof item.system.properties, "string", `Weapon properties must be string on ${m.name}`);
    }
    if (item.type === "armor") {
      assert.equal(typeof item.system.checkPenalty, "number", `Armor checkPenalty must be number on ${m.name}`);
      assert.equal(typeof item.system.arcaneSpellFailure, "number", `Armor ASF must be number on ${m.name}`);
    }
  }
}

console.log("monster-equipment.test.mjs passed");
