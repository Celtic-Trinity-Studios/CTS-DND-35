import assert from "node:assert/strict";
import { planCatalogWeaponRepair } from "../module/helpers/weapon-equipment-repair.mjs";
import { isMisfiledCatalogWeapon, weaponSystemFromGear } from "../module/helpers/weapon-mode.mjs";

assert.equal(isMisfiledCatalogWeapon("Longbow", "equipment"), true);
assert.equal(isMisfiledCatalogWeapon("Rapier of Puncturing", "equipment"), false);
assert.equal(isMisfiledCatalogWeapon("Longbow", "weapon"), false);

const bow = weaponSystemFromGear("Longbow", { price: 75, description: "<p>A longbow.</p>" });
assert.equal(bow.damageFormula, "1d8");
assert.equal(bow.weaponSubtype, "ranged");
assert.equal(bow.price, 75);

const plan = planCatalogWeaponRepair([
  { id: "bow-w", name: "Longbow", type: "weapon" },
  { id: "bow-e", name: "Longbow", type: "equipment" },
  { id: "rapier-e", name: "Rapier", type: "equipment" },
  { id: "owned-rapier", name: "Rapier", type: "equipment", owned: true },
  { id: "rope", name: "Rope", type: "equipment" },
]);
assert.deepEqual(plan.remove, ["bow-e"]);
assert.deepEqual(plan.convert, ["rapier-e", "owned-rapier"]);

console.log("weapon equipment repair tests passed");
