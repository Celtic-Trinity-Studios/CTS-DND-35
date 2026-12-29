import assert from "node:assert/strict";
import {
  canPlaceInContainer,
  containerCapacityLb,
  containerCreatePatch,
  inventoryCarriedWeightLb,
  isContainerItem,
  isExtradimensionalContainer,
  organizeContainerInventory,
  sortInventoryItems,
} from "../module/helpers/containers.mjs";

assert.equal(isContainerItem({ type: "equipment", name: "Backpack (empty)", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Sack (empty)", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Pouch, belt (empty)", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Case, map or scroll", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Bag of Holding", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Handy Haversack", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Spell component pouch", system: {} }), true);
assert.equal(isContainerItem({ type: "equipment", name: "Rope", system: {} }), false);
assert.equal(isContainerItem({ type: "equipment", name: "Backpack", system: { container: false } }), false);
assert.equal(isContainerItem({ type: "weapon", name: "Backpack", system: { container: true } }), false);

assert.equal(containerCapacityLb({ name: "Backpack (empty)", system: {} }), 30);
assert.equal(containerCapacityLb({ name: "Bag of Holding Type II", system: {} }), 500);
assert.equal(containerCapacityLb({ name: "Handy Haversack", system: {} }), 120);
assert.equal(containerCapacityLb({ name: "Custom bag", system: { containerCapacity: 12 } }), 12);

assert.equal(isExtradimensionalContainer({ type: "equipment", name: "Bag of Holding", system: {} }), true);
assert.equal(isExtradimensionalContainer({ type: "equipment", name: "Backpack", system: {} }), false);

const pack = { _id: "bag", type: "equipment", name: "Backpack", system: { container: true, containerCapacity: 40, weight: 2 } };
const rope = { _id: "rope", type: "equipment", name: "Rope", system: { weight: 10, quantity: 1, containerId: "bag" } };
const torch = { _id: "torch", type: "equipment", name: "Torch", system: { weight: 1, quantity: 1 } };
const organized = organizeContainerInventory([pack, rope, torch]);
assert.equal(organized.containers.length, 1);
assert.equal(organized.containers[0].children.length, 1);
assert.equal(organized.containers[0].children[0].name, "Rope");
assert.equal(organized.loose.length, 1);
assert.equal(organized.loose[0].name, "Torch");
assert.equal(organized.packedIds.has("rope"), true);
assert.equal(canPlaceInContainer(rope, pack, 0).ok, true);
assert.equal(canPlaceInContainer(pack, pack, 0).ok, false);
assert.equal(canPlaceInContainer({ ...rope, system: { ...rope.system, weight: 50 } }, pack, 0).ok, false);
assert.equal(canPlaceInContainer({ ...rope, system: { ...rope.system, weight: 50 } }, pack, 0, 50).ok, true);
assert.equal(organizeContainerInventory([pack, rope, torch], 50).containers[0].weightLb, 5);

const holding = { _id: "hold", type: "equipment", name: "Bag of Holding", system: { weight: 15 } };
const packedInBag = { _id: "armor", type: "armor", name: "Chainmail", system: { weight: 40, quantity: 1, containerId: "hold" } };
assert.equal(inventoryCarriedWeightLb([holding, packedInBag, torch]), 16);
assert.equal(inventoryCarriedWeightLb([holding, packedInBag, torch], 50), 8);
assert.equal(inventoryCarriedWeightLb([holding, packedInBag, torch], 0), 0);

assert.deepEqual(
  sortInventoryItems([torch, rope], "name").map((item) => item.name),
  ["Rope", "Torch"],
);
assert.equal(sortInventoryItems([torch, rope], "weight")[0].name, "Rope");

const patch = containerCreatePatch({ type: "equipment", name: "Backpack (empty)", system: {} });
assert.equal(patch["system.container"], true);
assert.equal(patch["system.containerCapacity"], 30);
