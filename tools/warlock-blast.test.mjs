import assert from "node:assert/strict";
import {
  appendWarlockAttacks,
  buildWarlockAttackRows,
  buildWarlockCastEntries,
  ELDRITCH_BLAST_ATTACK_ID,
  HIDEOUS_BLOW_ATTACK_ID,
  warlockBlastRangeFt,
  warlockSpellCastKind,
} from "../module/helpers/warlock-blast.mjs";
import { collectAvailableAttacks } from "../module/helpers/combat-resolution.mjs";

const warlock = {
  items: [
    { type: "class", name: "Warlock", system: { level: 1 } },
    {
      type: "spell",
      name: "Hideous Blow (Least; 1st; Blast Shape)",
      system: { spellLevel: 1, school: "invocation", casterClass: "Warlock" },
    },
  ],
  system: {
    abilities: { str: { mod: 1 }, dex: { mod: 3 }, cha: { mod: 4 } },
    attributes: { bab: { total: 0 }, combat: {}, attackRollPenalty: 0 },
    traits: { size: "med" },
  },
};

const rows = buildWarlockAttackRows(warlock);
assert.equal(rows.length, 2);
assert.equal(rows[0].id, ELDRITCH_BLAST_ATTACK_ID);
assert.equal(rows[0].name, "Eldritch Blast");
assert.equal(rows[0].mode.key, "rangedTouch");
assert.equal(rows[0].attackBonuses[0], 3);
assert.equal(rows[0].damageFormula, "1d6");
assert.equal(rows[0].rangeFt, 60);
assert.equal(rows[0].derived.ignoreDr, true);
assert.equal(rows[1].id, HIDEOUS_BLOW_ATTACK_ID);
assert.equal(rows[1].mode.isRanged, false);
assert.equal(rows[1].attackBonuses[0], 1);
assert.match(rows[1].damageFormula, /1d6/);

const listed = appendWarlockAttacks(warlock, collectAvailableAttacks(warlock));
assert.ok(listed.some((row) => row.id === ELDRITCH_BLAST_ATTACK_ID));
assert.ok(listed.some((row) => row.name === "Unarmed Strike"));

const cast = buildWarlockCastEntries(warlock);
assert.equal(cast.length, 1);
assert.equal(cast[0].id, ELDRITCH_BLAST_ATTACK_ID);
assert.equal(cast[0].system.range.value, "60 ft");
assert.equal(warlockSpellCastKind(warlock.items[1], warlock), "hideous");
assert.equal(warlockSpellCastKind(cast[0], warlock), "blast");

const spear = {
  ...warlock,
  items: [
    ...warlock.items,
    { type: "spell", name: "Eldritch Spear (Least; 2nd; Blast Shape)", system: { spellLevel: 2, school: "invocation" } },
  ],
};
assert.equal(warlockBlastRangeFt(spear), 250);
assert.equal(buildWarlockAttackRows(spear)[0].rangeFt, 250);

const fighter = {
  items: [{ type: "class", name: "Fighter", system: { level: 1 } }],
  system: warlock.system,
};
assert.deepEqual(buildWarlockAttackRows(fighter), []);
assert.deepEqual(buildWarlockCastEntries(fighter), []);

console.log("warlock-blast tests passed");
