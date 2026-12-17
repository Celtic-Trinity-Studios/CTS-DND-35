import assert from "node:assert/strict";
import {
  computeStartingHp,
  parseHitDieSides,
  parseSrdHitDiceFormula,
  parseSrdHitDiceHp,
} from "../module/helpers/progression-rules.mjs";

// parseHitDieSides
assert.equal(parseHitDieSides("d4"), 4);
assert.equal(parseHitDieSides("d10"), 10);
assert.equal(parseHitDieSides("D12"), 12);
assert.equal(parseHitDieSides(6), 6);
assert.equal(parseHitDieSides(""), 8);
assert.equal(parseHitDieSides(null), 8);

// computeStartingHp — level 1
assert.equal(computeStartingHp([{ hitDie: "d10", level: 1 }], 14), 12); // Fighter, Con 14 (+2)
assert.equal(computeStartingHp([{ hitDie: "d4", level: 1 }], 10), 4);   // Wizard, Con 10 (+0)
assert.equal(computeStartingHp([{ hitDie: "d4", level: 1 }], 2), 1);    // Min 1 HP at level 1
assert.equal(computeStartingHp([{ hitDie: "d12", level: 1 }], 16), 15); // Barbarian, Con 16 (+3)

// computeStartingHp — multi-level (fixed average after level 1: floor(hd/2) + 1)
assert.equal(computeStartingHp([{ hitDie: "d10", level: 3 }], 12), 11 + 7 + 7);
assert.equal(computeStartingHp([{ hitDie: "d4", level: 3 }], 2), 3); // Min 1 HP per level

// computeStartingHp — gestalt uses larger Hit Die per level
assert.equal(
  computeStartingHp(
    [
      { hitDie: "d10", level: 1 },
      { hitDie: "d4", level: 1 },
    ],
    14,
    { gestalt: true },
  ),
  12,
);

// computeStartingHp — empty
assert.equal(computeStartingHp([], 10), 0);

// parseSrdHitDiceHp
assert.equal(parseSrdHitDiceHp("1d8+1 (5 hp)"), 5);
assert.equal(parseSrdHitDiceHp("62d8+806 (1,362 hp)"), 1362);
assert.equal(parseSrdHitDiceHp("As master's HD (hp 1/2 master's)"), 0);
assert.equal(parseSrdHitDiceHp(""), 0);

// parseSrdHitDiceFormula
assert.equal(parseSrdHitDiceFormula("1d8+1 (5 hp)"), "1d8+1");
assert.equal(parseSrdHitDiceFormula("72d8+1,080 (1,676 hp)"), "72d8+1080");
assert.equal(parseSrdHitDiceFormula("1/4 d8 (1 hp)"), "1d2");
assert.equal(parseSrdHitDiceFormula("1/2 d8 (2 hp)"), "1d4");
assert.equal(parseSrdHitDiceFormula("1/2 d6+1 (2 hp)"), "1d3+1");
assert.equal(parseSrdHitDiceFormula("14d8+84 plus 8d10+48 (231 hp)"), "14d8+84+8d10+48");
assert.equal(parseSrdHitDiceFormula("7d8 + 7d10 + 28 (103 hp)"), "7d8+7d10+28");
assert.equal(parseSrdHitDiceFormula("1d4+1 plus 4 (10 hp)"), "1d4+1+4");
assert.equal(parseSrdHitDiceFormula("2d10+6"), "2d10+6");
assert.equal(parseSrdHitDiceFormula("As master's HD (hp 1/2 master's)"), "");
assert.equal(parseSrdHitDiceFormula(""), "");

console.log("hp tests passed");
