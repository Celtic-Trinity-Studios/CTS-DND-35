import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildWeaponDerived, resolveClassCombatProgression } from "../module/helpers/combat-rules.mjs";
import {
  classProgressionIsStub,
  hydrateClassSystem,
  parseClassCombatProgressionFromDescription,
} from "../module/helpers/progression-rules.mjs";
import {
  normalizeWeaponSystem,
  rangeIncrementFeet,
  weaponSubtypeFromEquipmentRow,
} from "../module/helpers/weapon-mode.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

function readJson(filename) {
  let str = fs.readFileSync(path.join(root, "srd-source", filename), "utf16le");
  if (str.charCodeAt(0) === 0xfeff) str = str.slice(1);
  return JSON.parse(str);
}

assert.equal(rangeIncrementFeet("-"), null);
assert.equal(rangeIncrementFeet("None"), null);
assert.equal(rangeIncrementFeet("2 lb."), null);
assert.equal(rangeIncrementFeet("10 ft."), 10);
assert.equal(weaponSubtypeFromEquipmentRow("Two-Handed Melee Weapons", "-"), "melee");
assert.equal(weaponSubtypeFromEquipmentRow("Light Melee Weapons", "10 ft."), "melee");
assert.equal(weaponSubtypeFromEquipmentRow("Ranged Weapons", "100 ft."), "ranged");

const ranseur = normalizeWeaponSystem("Ranseur", { weaponSubtype: "ranged", actionType: "rwak", range: { value: "-", units: "ft" }, damageFormula: "2d4" });
assert.equal(ranseur.weaponSubtype, "melee");
assert.equal(ranseur.actionType, "mwak");
assert.equal(ranseur.weaponType, "martial");
const ranseurCrit = normalizeWeaponSystem("Ranseur", { weaponSubtype: "melee", weaponType: "simple", critical: { range: 3, multiplier: 3 }, damageFormula: "2d4" });
assert.equal(ranseurCrit.critical.range, 20);
assert.equal(ranseurCrit.critical.multiplier, 3);
assert.equal(ranseurCrit.weaponType, "martial");
const ranseurAttack = buildWeaponDerived(ranseur, { bab: 1, strMod: 3, dexMod: 1 });
assert.match(ranseurAttack.damageFormula, /\+ 3/);

const wakizashi = normalizeWeaponSystem("Wakizashi", { weaponSubtype: "ranged", actionType: "rwak", damageFormula: "1d6" });
assert.equal(wakizashi.weaponSubtype, "melee");
assert.match(buildWeaponDerived(wakizashi, { bab: 1, strMod: 2 }).damageFormula, /\+ 2/);

assert.equal(normalizeWeaponSystem("Gauntlet, Spring-loaded", { weaponSubtype: "ranged", damageFormula: "1d4" }).weaponSubtype, "ranged");
assert.equal(normalizeWeaponSystem("Greatspear", { weaponSubtype: "ranged", damageFormula: "1d8" }).weaponSubtype, "melee");
assert.equal(normalizeWeaponSystem("Thunderlance", { weaponSubtype: "ranged", damageFormula: "2d6" }).weaponSubtype, "melee");

const longbow = normalizeWeaponSystem("Longbow", { weaponSubtype: "melee", damageFormula: "" });
assert.equal(longbow.weaponSubtype, "ranged");
assert.equal(longbow.damageFormula, "1d8");
assert.equal(buildWeaponDerived(longbow, { bab: 1, strMod: 3, dexMod: 2 }).damageFormula, "1d8");

const classes = readJson("raw_classes.json");
for (const row of classes) {
  if (/\bepic\b/i.test(row.type || "")) continue;
  const parsed = parseClassCombatProgressionFromDescription(row.full_text || "");
  assert.ok(parsed, `No BAB/save table parsed for ${row.name}`);
  const system = { bab: "med", saves: { fort: "low", ref: "low", will: "low" }, description: row.full_text };
  hydrateClassSystem(row.name, system);
  assert.equal(system.bab, parsed.bab, `${row.name} BAB`);
  assert.deepEqual(system.saves, parsed.saves, `${row.name} saves`);
  const resolved = resolveClassCombatProgression(row.name, { bab: "med", saves: { fort: "low", ref: "low", will: "low" } });
  assert.equal(resolved.bab, parsed.bab, `${row.name} resolved BAB`);
  assert.equal(resolved.saves.fort, parsed.saves.fort, `${row.name} resolved Fort`);
}

const samuraiHtml = `
<table>
  <tr><th>Level</th><th>BAB</th><th>Fort</th><th>Ref</th><th>Will</th><th>Special</th></tr>
  <tr><td>1st</td><td>+1</td><td>+2</td><td>+0</td><td>+0</td><td>Daisho proficiency</td></tr>
  <tr><td>2nd</td><td>+2</td><td>+3</td><td>+0</td><td>+0</td><td>Two swords as one</td></tr>
  <tr><td>3rd</td><td>+3</td><td>+3</td><td>+1</td><td>+1</td><td>Kiai smite 1/day</td></tr>
</table>`;
const samurai = { bab: "med", saves: { fort: "low", ref: "low", will: "low" }, description: samuraiHtml };
assert.equal(classProgressionIsStub(samurai), true);
hydrateClassSystem("Samurai", samurai);
assert.equal(samurai.bab, "high");
assert.equal(samurai.saves.fort, "high");
assert.equal(samurai.saves.ref, "low");
assert.equal(samurai.saves.will, "low");
assert.equal(resolveClassCombatProgression("Samurai", samurai).bab, "high");

const fighterLevel1 = resolveClassCombatProgression("Fighter", { bab: "med", saves: { fort: "low", ref: "low", will: "low" } });
assert.equal(fighterLevel1.bab, "high");
assert.equal(fighterLevel1.saves.fort, "high");

console.log("weapon-class-audit.test.mjs passed");
