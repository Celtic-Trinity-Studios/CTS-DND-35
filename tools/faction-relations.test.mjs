import test from "node:test";
import assert from "node:assert/strict";
import { computeGearPricePercentTotal } from "../module/utils/trade-modifiers.mjs";
import { computeBuyPriceGp, computeSellPriceGp } from "../module/utils/merchant-trade.mjs";
import { LEGACY_RELATION_ROW_NOTE, normalizeFactionRelations } from "../module/utils/faction-relations.mjs";
import { buildDefaultRaceRelations, defaultRaceRelationPct } from "../module/utils/race-relations-data.mjs";

const RACES = ["Aboleth", "Air Elemental", "Androsphinx", "Catfolk", "Dire Rat", "Dragon", "Dwarf", "Elf", "Gnome",
  "Goblin", "Goliath", "Half-Elf", "Half-Orc", "Halfling", "Horse", "Human", "Kobold", "Monstrous Centipede",
  "Monstrous Spider", "Rat", "Silverbrow Human", "Skeleton"];

function world(name, gearPct = 0, rel) {
  return {
    type: "faction", name, uuid: `Item.${name}`, system: { gearPct },
    flags: rel ? { "cts-dnd-35": { factionRelations: { enabled: true, ...rel } } } : {},
  };
}
const copy = (w) => ({ type: "faction", name: w.name, system: { gearPct: 0 }, flags: { core: { sourceId: w.uuid } } });
const actor = (items, details = {}) => ({ items: items.map(copy), system: { details } });

function withWorld(fn) {
  const party = world("Party", -10);
  const dwarf = world("Dwarf", -50, { samePct: -10, relations: [{ name: "Gnome", uuid: "Item.Gnome", pct: -5 }, { name: "Kobold", uuid: "Item.Kobold", pct: 15 }] });
  const gnome = world("Gnome", 0, { samePct: -10, relations: [{ name: "Dwarf", uuid: "Item.Dwarf", pct: -2 }] });
  const kobold = world("Kobold", 0, { samePct: -10, relations: [] });
  const prev = globalThis.game;
  globalThis.game = { items: [party, dwarf, gnome, kobold] };
  try { fn({ party, dwarf, gnome, kobold }); } finally { globalThis.game = prev; }
}

test("same faction discount applies only between members and stacks with flat factions", () => withWorld(({ party, dwarf, gnome, kobold }) => {
  assert.equal(computeGearPricePercentTotal(actor([dwarf]), actor([dwarf])), -10);
  assert.equal(computeGearPricePercentTotal(actor([party, dwarf]), actor([dwarf])), -20);
  assert.equal(computeGearPricePercentTotal(actor([dwarf]), actor([])), 0);
  assert.equal(computeGearPricePercentTotal(actor([kobold]), actor([gnome])), 0);
}));

test("the seller's attitude toward the buyer sets the price", () => withWorld(({ dwarf, gnome, kobold }) => {
  assert.equal(computeGearPricePercentTotal(actor([gnome]), actor([dwarf])), -5);
  assert.equal(computeGearPricePercentTotal(actor([dwarf]), actor([gnome])), -2);
  assert.equal(computeGearPricePercentTotal(actor([kobold]), actor([dwarf])), 15);
}));

test("buyback pays a liked customer more", () => withWorld(({ dwarf, kobold }) => {
  const item = { system: { price: 100 } };
  assert.equal(computeBuyPriceGp(item, actor([dwarf]), actor([dwarf]), {}), 90);
  assert.equal(computeSellPriceGp(item, actor([dwarf]), actor([dwarf]), {}), 55);
  assert.equal(computeSellPriceGp(item, actor([kobold]), actor([dwarf]), {}), 42.5);
}));

test("race field fallback, renamed factions, and stand-in rows", () => withWorld(({ dwarf, gnome }) => {
  assert.equal(computeGearPricePercentTotal(actor([], { race: "dwarf" }), actor([dwarf])), -10);
  const rows = [{ race: "Dwarf", tradePct: -10, notes: LEGACY_RELATION_ROW_NOTE }, { race: "Dwarf", tradePct: -1, notes: "friend" }];
  assert.equal(computeGearPricePercentTotal(actor([dwarf], { race: "Dwarf" }), actor([dwarf], { raceModsSelling: rows })), -11);
  assert.equal(computeGearPricePercentTotal(actor([], { race: "Dwarf" }), actor([], { raceModsSelling: rows })), -11);
  gnome.name = "Rock Gnome";
  assert.equal(computeGearPricePercentTotal(actor([gnome]), actor([dwarf])), -5);
}));

test("relations drop blanks and duplicates", () => {
  const d = normalizeFactionRelations({ enabled: true, samePct: "-10", relations: [{ name: "Elf", pct: "5" }, { name: "elf", pct: 9 }, { name: "" }] });
  assert.deepEqual(d, { enabled: true, samePct: -10, relations: [{ name: "Elf", uuid: "", pct: 5 }] });
});

test("default race attitudes cover every pair and never beat the same-race discount", () => {
  for (const a of RACES) {
    const rows = buildDefaultRaceRelations(a, RACES.map((name) => ({ name })));
    assert.equal(rows.length, RACES.length - 1);
    for (const r of rows) assert.ok(Number.isFinite(r.pct) && r.pct > -10 && r.pct <= 20, `${a} -> ${r.name}`);
  }
  assert.equal(defaultRaceRelationPct("Gnome", "Kobold"), 20);
  assert.ok(defaultRaceRelationPct("Kobold", "Dragon") < 0);
  assert.equal(defaultRaceRelationPct("Human", "Unknown"), null);
});
