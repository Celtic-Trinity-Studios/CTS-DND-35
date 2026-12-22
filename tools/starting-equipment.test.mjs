import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  addPurchase,
  applyStartingGearSize,
  canAffordGear,
  cartTotalCp,
  filterAffordableGear,
  isEnhancementBonusPrice,
  isStartingGearItem,
  maxAffordableQty,
  organizeStartingGear,
  remainingBudgetCp,
  removePurchase,
  setPurchaseQty,
  sizeStartingGear,
} from "../module/helpers/starting-equipment.mjs";

const longsword = {
  uuid: "Item.longsword",
  name: "Longsword",
  type: "weapon",
  typeLabel: "Weapon",
  price: 15,
  description: "<p>Market Price: 15 gp</p>",
};
const backpack = {
  uuid: "Item.backpack",
  name: "Backpack",
  type: "equipment",
  typeLabel: "Gear",
  price: 2,
  description: "<p>2 gp</p>",
};
const chainmail = {
  uuid: "Item.chainmail",
  name: "Chainmail",
  type: "armor",
  typeLabel: "Armor",
  price: 150,
  description: "<p>150 gp</p>",
};
const arrows = {
  uuid: "Item.arrows",
  name: "Arrows (20)",
  type: "consumable",
  typeLabel: "Consumable",
  price: 1,
  description: "<p>1 gp</p>",
};
const acidWarding = {
  uuid: "Item.acid-warding",
  name: "Acid Warding",
  type: "equipment",
  typeLabel: "Gear",
  price: 6,
  description: "<p><i>Market Price:</i> +6 bonus.</p>",
};
const service = {
  uuid: "Item.cure",
  name: "Cure Light Wounds",
  type: "equipment",
  equipmentType: "service",
  price: 10,
  description: "<p>Service</p>",
};
const catalog = [longsword, backpack, chainmail, arrows, acidWarding, service];
const byUuid = new Map(catalog.map((item) => [item.uuid, item]));

assert.equal(isEnhancementBonusPrice(acidWarding.description), true);
assert.equal(isEnhancementBonusPrice(longsword.description), false);
assert.equal(isEnhancementBonusPrice("<p>Market Price: 2,600 gp + 4 bonus.</p>"), false);
assert.equal(isStartingGearItem(longsword), true);
assert.equal(isStartingGearItem(acidWarding), false);
assert.equal(isStartingGearItem(service), false);
assert.equal(isStartingGearItem({ ...backpack, price: 0 }), false);

assert.equal(canAffordGear(longsword, 1500, 1), true);
assert.equal(canAffordGear(chainmail, 14900, 1), false);
assert.equal(canAffordGear(arrows, 250, 3), false);
assert.equal(canAffordGear(arrows, 300, 3), true);
assert.equal(maxAffordableQty(arrows, 350), 3);
assert.equal(maxAffordableQty(chainmail, 14999), 0);

const affordable = filterAffordableGear(catalog.filter(isStartingGearItem), 1500);
assert.deepEqual(affordable.map((item) => item.name).sort(), ["Arrows (20)", "Backpack", "Longsword"]);

let cart = addPurchase([], longsword.uuid, 1);
cart = addPurchase(cart, arrows.uuid, 2);
assert.equal(cartTotalCp(cart, byUuid), 1700);
assert.deepEqual(remainingBudgetCp(2000, cart, byUuid), { spentCp: 1700, remainingCp: 300, overspent: false });
assert.equal(remainingBudgetCp(1000, cart, byUuid).overspent, true);

const afterBuy = organizeStartingGear(catalog.filter(isStartingGearItem), {
  remainingCp: 300,
  search: "",
  typeFilter: "all",
  sort: "price",
});
assert.deepEqual(afterBuy.map((item) => item.name), ["Arrows (20)", "Backpack"]);
assert.equal(afterBuy.some((item) => item.name === "Longsword"), false);
assert.equal(afterBuy.some((item) => item.name === "Chainmail"), false);

const weaponsOnly = organizeStartingGear(catalog.filter(isStartingGearItem), {
  remainingCp: 2000,
  typeFilter: "weapon",
  sort: "name",
});
assert.deepEqual(weaponsOnly.map((item) => item.name), ["Longsword"]);

cart = setPurchaseQty(cart, arrows.uuid, 1);
assert.equal(cart.find((line) => line.uuid === arrows.uuid).qty, 1);
cart = removePurchase(cart, longsword.uuid);
assert.equal(cart.some((line) => line.uuid === longsword.uuid), false);
assert.equal(cartTotalCp(cart, byUuid), 100);

const greatsword = {
  uuid: "Item.greatsword",
  name: "Greatsword",
  type: "weapon",
  price: 50,
  weight: 8,
  weaponSize: "med",
  damageSize: "med",
  damageFormula: "2d6",
};
const largeSword = sizeStartingGear(greatsword, "lg");
assert.equal(largeSword.name, "Large Greatsword");
assert.equal(largeSword.damageFormula, "3d6");
assert.equal(largeSword.weight, 16);
assert.equal(largeSword.price, 50);
assert.equal(largeSword.weaponSize, "lg");

const smallSword = sizeStartingGear(greatsword, "sm");
assert.equal(smallSword.name, "Small Greatsword");
assert.equal(smallSword.damageFormula, "1d10");
assert.equal(smallSword.weight, 4);

const largeMail = sizeStartingGear({ ...chainmail, weight: 40, itemSize: "med" }, "lg");
assert.equal(largeMail.name, "Large Chainmail");
assert.equal(largeMail.price, 300);
assert.equal(largeMail.weight, 80);

const smallMail = sizeStartingGear({ ...chainmail, weight: 40, itemSize: "med" }, "sm");
assert.equal(smallMail.price, 150);
assert.equal(smallMail.weight, 20);

assert.equal(sizeStartingGear(backpack, "lg").name, "Backpack");
assert.equal(sizeStartingGear(backpack, "lg").price, 2);

let sizedCart = addPurchase([], greatsword.uuid, 1, "med");
sizedCart = addPurchase(sizedCart, greatsword.uuid, 1, "lg");
sizedCart = addPurchase(sizedCart, greatsword.uuid, 2, "lg");
assert.equal(sizedCart.length, 2);
assert.equal(sizedCart.find((line) => line.size === "lg").qty, 3);
const sizedCatalog = new Map([[greatsword.uuid, greatsword], [chainmail.uuid, { ...chainmail, weight: 40, itemSize: "med" }]]);
assert.equal(cartTotalCp(sizedCart, sizedCatalog), 20000);
sizedCart = addPurchase(sizedCart, chainmail.uuid, 1, "lg");
assert.equal(cartTotalCp(sizedCart, sizedCatalog), 50000);
sizedCart = removePurchase(sizedCart, greatsword.uuid, "lg");
assert.equal(sizedCart.some((line) => line.uuid === greatsword.uuid && line.size === "lg"), false);
assert.equal(sizedCart.some((line) => line.uuid === greatsword.uuid && line.size === "med"), true);

const created = applyStartingGearSize({
  name: "Greatsword",
  type: "weapon",
  system: { price: 50, weight: 8, weaponSize: "med", damageSize: "med", damageFormula: "2d6", damageType: "slashing" },
}, "lg");
assert.equal(created.name, "Large Greatsword");
assert.equal(created.system.damageFormula, "3d6");
assert.equal(created.system.weight, 16);
assert.equal(created.system.weaponSize, "lg");
assert.equal(created.system.damageSize, "lg");

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wizardHbs = fs.readFileSync(path.join(rootDir, "templates/apps/character-wizard.hbs"), "utf8");
const merchantHbs = fs.readFileSync(path.join(rootDir, "templates/merchant-app.hbs"), "utf8");
assert.match(wizardHbs, /data-prop="equipmentSize"/);
assert.match(wizardHbs, /Buy size/);
assert.doesNotMatch(merchantHbs, /equipmentSize/);

console.log("starting-equipment.test.mjs passed!");
