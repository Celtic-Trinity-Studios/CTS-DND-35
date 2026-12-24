import assert from "node:assert/strict";
import {
  appendMissingClassWeapons,
  buildClassWeaponItem,
  generatedWeaponUuid,
  parseClassStartingGear,
  weaponLookupKey,
  weaponsNamedInClassText,
} from "../module/helpers/class-starting-gear.mjs";

assert.equal(weaponLookupKey("Sword, bastard"), "bastard sword");
assert.equal(weaponLookupKey("Sword, short"), "short sword");
assert.equal(weaponLookupKey("Masterwork Katana"), "katana");

const oa = parseClassStartingGear(
  "Ancestral Daisho: All samurai begin play with a katana and a wakizashi—two masterwork weapons. These belonged to the samurai's ancestors."
);
assert.deepEqual(oa.map((grant) => grant.key), ["katana", "wakizashi"]);
assert.equal(oa.every((grant) => grant.masterwork), true);

const cw = parseClassStartingGear(
  "Daisho Proficiency: a samurai favors the katana (a masterwork bastard sword) and the wakizashi (a masterwork short sword). Many samurai receive an heirloom set."
);
assert.equal(cw.length, 0);
assert.deepEqual(weaponsNamedInClassText(
  "a samurai favors the katana (a masterwork bastard sword) and the wakizashi (a masterwork short sword)."
).map((grant) => grant.equivalent), ["bastard sword", "short sword"]);

const catalog = [
  {
    name: "Sword, bastard",
    type: "weapon",
    img: "icons/bastard.svg",
    system: { price: 35, weight: 6, damageFormula: "1d10", damageType: "slashing", weaponType: "exotic", critRange: 19, critMultiplier: 2, weaponSize: "med" },
  },
  {
    name: "Sword, short",
    type: "weapon",
    system: { price: 10, weight: 2, damage: { parts: [["1d6", "piercing"]] }, weaponType: "martial", critRange: 19, critMultiplier: 2 },
  },
];

const katana = buildClassWeaponItem(oa[0], catalog);
assert.equal(katana.name, "Katana");
assert.equal(katana.system.damageFormula, "1d10");
assert.equal(katana.system.masterwork, true);
assert.equal(katana.system.price, 335);
assert.equal(katana.system.weight, 6);

const wakizashi = buildClassWeaponItem(oa[1], catalog);
assert.equal(wakizashi.name, "Wakizashi");
assert.equal(wakizashi.system.damageFormula, "1d6");
assert.equal(wakizashi.system.masterwork, true);
assert.equal(wakizashi.system.price, 310);
assert.equal(wakizashi.system.damageType, "slashing");
assert.equal(wakizashi.system.weight, 3);
assert.equal(wakizashi.system.weaponSubtype, "melee");
assert.equal(katana.system.weaponSubtype, "melee");

const rangedCatalog = [
  { name: "Sword, short", type: "weapon", system: { price: 10, weight: 2, damageFormula: "1d6", weaponSubtype: "ranged", actionType: "rwak" } },
];
assert.equal(buildClassWeaponItem({ name: "Wakizashi", key: "wakizashi", masterwork: true, equivalent: "short sword" }, rangedCatalog).system.weaponSubtype, "melee");

const listed = appendMissingClassWeapons(
  [{ name: "Longsword", type: "weapon", price: 15 }],
  ["All samurai begin play with a katana and a wakizashi—two masterwork weapons."],
  catalog
);
assert.equal(listed.some((row) => row.name === "Katana" && row.uuid === generatedWeaponUuid("katana")), true);
assert.equal(listed.some((row) => row.name === "Wakizashi"), true);
assert.equal(appendMissingClassWeapons(listed, ["begin play with a katana and a wakizashi"], catalog).filter((row) => row.name === "Katana").length, 1);

const large = buildClassWeaponItem(oa[0], catalog, "lg");
assert.equal(large.name, "Large Katana");
assert.equal(large.system.damageFormula, "2d8");
assert.equal(large.system.weaponSize, "lg");

console.log("class-starting-gear.test.mjs passed!");
