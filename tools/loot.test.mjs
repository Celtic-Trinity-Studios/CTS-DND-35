import assert from "node:assert/strict";
import {
  addCurrencyToWallet,
  buildTransferredItemData,
  clampTransferQuantity,
  computeCurrencyTransfer,
  findStackableTargetItem,
  getLootableCurrency,
  getLootableItems,
  isActorDead,
  isActorLootable,
  isItemLootable,
  isLootEmpty,
} from "../module/helpers/loot.mjs";

// Dead & lootable detection (NPCs and Characters)
assert.equal(isActorDead(null), false);
assert.equal(isActorDead({ system: { details: { status: { conditions: { dead: false } } } } }), false);
assert.equal(isActorDead({ system: { details: { status: { conditions: { dead: true } } } } }), true);
assert.equal(isActorDead({ statuses: new Set(["dead"]) }), true);

assert.equal(isActorLootable({ type: "npc", system: { details: { status: { conditions: { dead: true } } } } }), true);
assert.equal(isActorLootable({ type: "character", system: { details: { status: { conditions: { dead: true } } } } }), true);
assert.equal(isActorLootable({ type: "character", system: { details: { status: { conditions: { dead: false } } } } }), false);
assert.equal(isActorLootable({ type: "npc", flags: { "cts-dnd-35": { lootable: true } } }), true);

// Item lootability filtering
assert.equal(isItemLootable({ type: "weapon", system: { weaponType: "martial" } }), true);
assert.equal(isItemLootable({ type: "armor", system: { armorType: "light" } }), true);
assert.equal(isItemLootable({ type: "equipment", system: {} }), true);
assert.equal(isItemLootable({ type: "consumable", system: {} }), true);
assert.equal(isItemLootable({ type: "weapon", system: { weaponType: "natural" } }), false);
assert.equal(isItemLootable({ type: "weapon", system: { weaponType: "unarmed" } }), false);
assert.equal(isItemLootable({ type: "weapon", system: { natural: true } }), false);
assert.equal(isItemLootable({ type: "attack", system: {} }), false);
assert.equal(isItemLootable({ type: "spell", system: {} }), false);
assert.equal(isItemLootable({ type: "feat", system: {} }), false);
assert.equal(isItemLootable({ type: "class", system: {} }), false);
assert.equal(isItemLootable({ type: "equipment", flags: { "cts-dnd-35": { nonLootable: true } } }), false);

// Sorting and filtering of lootable items
{
  const actor = {
    items: [
      { id: "1", name: "Potion of Cure Light", type: "consumable", system: { quantity: 2, weight: 0.1 } },
      { id: "2", name: "Bite", type: "attack", system: {} },
      { id: "3", name: "Leather", type: "armor", system: { quantity: 1, weight: 15, equipped: true } },
      { id: "4", name: "Short Sword", type: "weapon", system: { quantity: 1, weight: 2, equipped: true } },
      { id: "5", name: "Dagger", type: "weapon", system: { quantity: 1, weight: 1 } },
    ],
    system: { currency: { cp: 5, sp: 0, gp: 2, pp: 0 } },
  };
  const rows = getLootableItems(actor);
  assert.deepEqual(rows.map((r) => r.name), ["Dagger", "Short Sword", "Leather", "Potion of Cure Light"]);
  assert.equal(rows[3].multi, true);
  assert.equal(rows[3].totalWeight, 0.2);
  assert.equal(isLootEmpty(actor), false);
}

// Empty checks
assert.equal(isLootEmpty({ items: [], system: { currency: { cp: 0, sp: 0, gp: 0, pp: 0 } } }), true);
assert.equal(isLootEmpty({ items: [], system: { currency: { cp: 1, sp: 0, gp: 0, pp: 0 } } }), false);

// Quantity clamping
assert.equal(clampTransferQuantity(0, 5), 1);
assert.equal(clampTransferQuantity(10, 5), 5);
assert.equal(clampTransferQuantity(3.9, 5), 3);

// Transferred item cloning unequips gear and removes _id/effects
{
  const src = {
    _id: "abc123",
    name: "Chain Shirt",
    type: "armor",
    system: { quantity: 2, equipped: true, acBonus: 4 },
    effects: [{ _id: "e1" }],
  };
  const copy = buildTransferredItemData(src, 1);
  assert.equal(copy._id, undefined);
  assert.equal(copy.system.quantity, 1);
  assert.equal(copy.system.equipped, false);
  assert.deepEqual(copy.effects, []);
  // Original untouched
  assert.equal(src.system.equipped, true);
  assert.equal(src.system.quantity, 2);
}

// Stackable target matching
{
  const targetItems = [
    { id: "a", name: "Arrows", type: "equipment", system: { price: 0.05, weight: 0.15, quantity: 10 } },
    { id: "b", name: "Longsword", type: "weapon", system: { price: 15, weight: 4, quantity: 1 } },
  ];
  assert.equal(
    findStackableTargetItem(targetItems, { name: "Arrows", type: "equipment", system: { price: 0.05, weight: 0.15 } })?.id,
    "a",
  );
  assert.equal(
    findStackableTargetItem(targetItems, { name: "Longsword", type: "weapon", system: { price: 15, weight: 4 } }),
    null,
  );
}

// Currency transfer without forced coin conversion
{
  const cur = getLootableCurrency({ system: { currency: { pp: 0, gp: 1, sp: 15, cp: 50 } } });
  assert.equal(cur.totalCp, 300);
  const { transfer, nextSource, any } = computeCurrencyTransfer(cur, { pp: 5, gp: 1, sp: 15, cp: 50 });
  assert.equal(any, true);
  assert.deepEqual(transfer, { pp: 0, gp: 1, sp: 15, cp: 50 });
  assert.deepEqual(nextSource, { pp: 0, gp: 0, sp: 0, cp: 0 });
  const added = addCurrencyToWallet({ pp: 0, gp: 2, sp: 5, cp: 10 }, transfer);
  assert.deepEqual(added, { pp: 0, gp: 3, sp: 20, cp: 60 });
}

console.log("loot.test.mjs passed");
