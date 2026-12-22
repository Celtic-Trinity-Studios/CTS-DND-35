import assert from "node:assert/strict";
import {
  computeStartingGold,
  formatGp,
  getStartingGoldSpec,
  parseStartingGoldFormula,
  resolveStartingGoldSpecForClasses,
  startingGoldToCurrency,
} from "../module/helpers/starting-gold.mjs";

// Parsing
const p = parseStartingGoldFormula("5d4*10");
assert.equal(p.formula, "5d4*10");
assert.equal(p.average, 125);
assert.equal(p.max, 200);

const monk = getStartingGoldSpec("Monk");
assert.equal(monk.formula, "5d4");
assert.equal(monk.average, 12.5);

const fighter = getStartingGoldSpec("Fighter");
assert.equal(fighter.formula, "6d4*10");
assert.equal(fighter.average, 150);

// Imported gold wins; otherwise a variant uses the imported parent class gold.
const cc = getStartingGoldSpec({ name: "Cloistered Cleric", system: { variantOf: "Cleric", startingGold: "4d4*10" } });
assert.equal(cc.formula, "4d4*10");
assert.equal(getStartingGoldSpec({ name: "Cloistered Cleric", system: { variantOf: "Cleric" } }).formula, "5d4*10");
const pf = getStartingGoldSpec({ name: "Paladin of Freedom", system: { variantOf: "Paladin" } });
assert.equal(pf.formula, "6d4*10");

// Gestalt picks richer class
const gestalt = resolveStartingGoldSpecForClasses(["Monk", "Fighter"]);
assert.equal(gestalt.formula, "6d4*10");

// Compute modes
assert.equal(computeStartingGold({ mode: "average", classes: ["Fighter"] }).gp, 150);
assert.equal(computeStartingGold({ mode: "max", classes: ["Fighter"] }).gp, 240);
assert.equal(computeStartingGold({ mode: "roll", classes: ["Fighter"], rolledGp: 180 }).gp, 180);
assert.equal(computeStartingGold({ mode: "custom", classes: ["Fighter"], customGp: 75 }).gp, 75);
assert.equal(computeStartingGold({ mode: "none", classes: ["Fighter"] }).gp, 0);
assert.ok(computeStartingGold({ mode: "wbl", classes: ["Fighter"], totalLevel: 5 }).gp >= 5000);

// Formatting & currency split
assert.equal(formatGp(12.5), "12.5");
assert.deepEqual(startingGoldToCurrency(150), { pp: 0, gp: 150, sp: 0, cp: 0 });
assert.deepEqual(startingGoldToCurrency(12.5), { pp: 0, gp: 12, sp: 5, cp: 0 });

console.log("starting-gold.test.mjs passed!");
