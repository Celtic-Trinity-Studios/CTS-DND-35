import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildCompendiumDragData,
  normalizeActorSheetDropData,
} from "../module/helpers/compendium-drag.mjs";

test("buildCompendiumDragData emits Foundry Item/Actor payloads", () => {
  assert.deepEqual(
    buildCompendiumDragData({
      uuid: "Compendium.cts-dnd-35.srd-equipment.Item.abc123",
      documentName: "Item",
    }),
    { type: "Item", uuid: "Compendium.cts-dnd-35.srd-equipment.Item.abc123" },
  );
  assert.deepEqual(
    buildCompendiumDragData({
      uuid: "Compendium.cts-dnd-35.srd-monsters.Actor.goblin1",
      documentName: "Actor",
    }),
    { type: "Actor", uuid: "Compendium.cts-dnd-35.srd-monsters.Actor.goblin1" },
  );
  assert.equal(buildCompendiumDragData({ uuid: "" }), null);
});

test("normalizeActorSheetDropData coerces missing types and item subtypes", () => {
  assert.deepEqual(
    normalizeActorSheetDropData({ uuid: "Compendium.cts-dnd-35.srd-equipment.Item.mail1" }),
    { uuid: "Compendium.cts-dnd-35.srd-equipment.Item.mail1", type: "Item" },
  );
  assert.equal(normalizeActorSheetDropData({ type: "armor", uuid: "Item.xyz" }).type, "Item");
  assert.equal(normalizeActorSheetDropData({ type: "Actor", uuid: "Actor.hero" }).type, "Actor");
  assert.equal(
    normalizeActorSheetDropData({ uuid: "Compendium.cts-dnd-35.srd-monsters.Actor.goblin1" }).type,
    "Actor",
  );
});

test("character inventory lists weapons and armor so dropped gear is visible", () => {
  const sheet = fs.readFileSync(path.resolve("templates/actor/actor-character-sheet.hbs"), "utf8");
  const inventory = fs.readFileSync(path.resolve("templates/actor/parts/actor-inventory.hbs"), "utf8");
  assert.match(sheet, /actor-inventory\.hbs/);
  assert.match(inventory, /items\.weapons/);
  assert.match(inventory, /items\.armor/);
  assert.match(inventory, /items\.equipment/);
  assert.match(inventory, /items\.consumables/);
});

test("compendium search rows stay draggable onto actor sheets", () => {
  const src = fs.readFileSync(path.resolve("module/apps/compendium-search-app.mjs"), "utf8");
  assert.match(src, /draggable="true"/);
  assert.match(src, /buildCompendiumDragData/);
  assert.match(src, /setData\("text\/plain"/);
});
