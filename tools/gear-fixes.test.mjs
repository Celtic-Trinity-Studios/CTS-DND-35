import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { cls, feat, feature, loadActorClass, prepareActor } from "./actor-harness.mjs";

await loadActorClass();
const { situationalBonus, normalizeItemChanges } = await import("../module/helpers/item-changes.mjs");
const { bonusesFromItem } = await import("../module/helpers/item-bonuses.mjs");
const G = await import("../module/helpers/gear-effects.mjs");
const E = await import("../module/helpers/gear-edit.mjs");
const M = await import("../module/helpers/enhancements-materials.mjs");
const C = await import("../module/helpers/gear-consumables.mjs");
const A = await import("../module/helpers/gear-actions.mjs");
const K = await import("../module/helpers/crafting-rules.mjs");
const B = await import("../module/helpers/gear-build.mjs");
const R = await import("../module/helpers/gear-runtime.mjs");
const { parseConditionalBonuses } = await import("../module/helpers/gear-conditional.mjs");
const { extraDamageFor } = await import("../module/helpers/rules-shared.mjs");
const { computeRestPlan } = await import("../module/helpers/rest.mjs");
const { classifyMagicItem } = await import("../module/helpers/treasure-generate.mjs");
const { weaponRangeIncrementFt } = await import("../module/helpers/weapon-range.mjs");
const { transform } = await import("./pack-builders/items.mjs");

const gear = (name, s = {}) => ({ name, type: "equipment", system: { equipped: true, equipmentType: "wondrous", slot: "slotless", ...s } });
const sword = (name = "Longsword", s = {}) => ({ name, type: "weapon", system: { damageFormula: "1d8", critRange: 19, critMultiplier: 2, equipped: true, ...s } });
const armor = (name = "Breastplate", s = {}) => ({ name, type: "armor", system: { equipped: true, armorType: "medium", acBonus: 5, maxDex: 3, checkPenalty: 4, arcaneSpellFailure: 25, ...s } });
const buff = (changes) => ({ name: "Buff", type: "buff", system: { active: true, changes } });
const hero = (items = [], system = {}) => prepareActor({ system, items: [cls("Fighter", 6), ...items] });
const at = (a) => a.system.attributes;
const save = (a, k = "fort") => at(a).savingThrows[k].total;
const derived = async (item, more = []) => (await hero([item, ...more])).items[1].system.derived;

/* ---------- Modifier editor ---------- */

test("modifier rows save as an array", () => {
  const rows = E.changesFromRows({ 0: { key: "ac", formula: "2", bonusType: "deflection" }, 1: { key: "saves", formula: "floor(@level/2)", condition: "Poison", note: "x" }, 2: { key: "init", formula: "" } });
  assert.ok(Array.isArray(rows));
  assert.deepEqual(rows, [{ key: "ac", formula: "2", bonusType: "deflection" }, { key: "saves", formula: "floor(@level/2)", bonusType: "", condition: "vs:poison", note: "x" }]);
  assert.equal(E.normalizeCondition("Toggle: Rage"), "toggle:Rage");
  assert.equal(E.normalizeCondition("vs: Undead"), "vs:undead");
  assert.doesNotMatch(fs.readFileSync(new URL("../templates/item/parts/item-gear-extras.hbs", import.meta.url), "utf8"), /system\.changes/);
});

/* ---------- Magic items ---------- */

test("cloaks of resistance use the value in their name", async () => {
  const description = "<p>These garments offer magic protection in the form of a +1 to +5 resistance bonus on all saving throws (Fortitude, Reflex, and Will).</p>";
  for (const v of [1, 2, 3, 4, 5]) assert.equal(bonusesFromItem(gear(`Cloak of Resistance +${v}`, { description })).fort, v);
  assert.equal(bonusesFromItem(gear("Sash of Warding +2", { description })).fort, 2);
  const base = await hero();
  const a = await hero([gear("Cloak of Resistance +2", { description })]);
  for (const k of ["fort", "ref", "will"]) assert.equal(save(a, k), save(base, k) + 2);
});

test("worn magic items apply once and only while equipped", async () => {
  const base = await hero();
  const a = await hero([gear("Protection, Ring +2"), gear("Amulet of Natural Armor +1"), gear("Bracers of Armor +4"), gear("Gauntlets of Ogre Power"), gear("Cloak of Elvenkind"), gear("Headband of Intellect +4", { equipped: false })]);
  assert.equal(at(a).ac.normal, at(base).ac.normal + 7);
  assert.equal(a.system.abilities.str.mod, 1);
  assert.equal(a.system.abilities.int.mod, 0);
  assert.equal(a.system.skills.hid.total, base.system.skills.hid.total + 5);
  const off = await hero([gear("Ring of Protection +2", { autoEffects: false })]);
  assert.equal(at(off).ac.normal, 10);
  const own = await hero([gear("Ring of Protection +2", { changes: [{ key: "deflection", formula: "1" }] })]);
  assert.equal(at(own).ac.normal, 11);
});

test("item bonuses share stacking with buffs", async () => {
  const base = await hero();
  const a = await hero([
    gear("Belt of Giant Strength +4"), gear("Cloak of Resistance +2"), gear("Bracers of Armor +3"),
    buff([{ key: "str", formula: "6", bonusType: "enhancement" }, { key: "saves", formula: "3", bonusType: "resistance" }, { key: "armor", formula: "4", bonusType: "armor" }]),
  ]);
  assert.equal(a.system.abilities.str.mod, 3);
  assert.equal(save(a), save(base) + 3);
  assert.equal(at(a).ac.normal, 14);
});

test("rings, ioun stones, and other effects", async () => {
  const a = await hero([gear("Ring of Evasion"), gear("Ring of Minor Energy Resistance", { gearChoice: "fire" }), gear("Ring of Freedom of Movement"), gear("Ioun Stone (Pale Blue Rhomboid)"), gear("Ioun Stones", { gearChoice: "dusty rose prism" }), gear("Mantle of Spell Resistance")]);
  assert.equal(at(a).traits.evasion, true);
  assert.equal(at(a).traits.freedomOfMovement, true);
  assert.equal(a.system.attributes.immunities.paralysis, true);
  assert.equal(at(a).energy.resist.fire, 10);
  assert.equal(a.system.abilities.str.mod, 1);
  assert.equal(at(a).ac.normal, 11);
  assert.equal(at(a).sr.value, 21);
  assert.equal(G.gearEffects(gear("Evasion", { source: "SRD 3.5 MagicItemsIII", price: 25000 })).traits[0], "evasion");
  assert.equal(G.gearEffects(gear("Ring of Major Energy Resistance")).needsChoice, true);
});

test("ring of regeneration heals over time", async () => {
  const sys = { attributes: { hp: { value: 10, max: 100 } } };
  const plain = computeRestPlan(await hero([], sys), { restType: "night" });
  const ring = computeRestPlan(await hero([gear("Ring of Regeneration")], sys), { restType: "night" });
  assert.equal(ring.hp.next, plain.hp.next + 48);
});

test("boots of speed and other activated items track daily uses", async () => {
  const a = await hero([gear("Boots of Speed")]);
  const item = a.items[1];
  const [act] = A.gearActions(item, a);
  assert.equal(act.spell, "Haste");
  assert.equal(act.casterLevel, 10);
  for (const [k, v] of Object.entries(A.payFor(item, a, act).actor)) foundry.utils.setProperty(a, k, v);
  assert.equal(A.canUse(A.gearActions(item, a)[0]), false);
});

test("stat-block monsters do not gain their gear twice", async () => {
  const make = (rules) => prepareActor({ type: "npc", system: { details: { source: "SRD 3.5 MonstersA" }, rules }, items: [gear("Ring of Protection +2")] });
  assert.equal(at(await make({})).ac.normal, 10);
  assert.equal(at(await make({ gear: { effects: "on" } })).ac.normal, 12);
});

/* ---------- Conditional bonuses ---------- */

test("situational text becomes conditional bonuses only", async () => {
  const text = "You gain a +2 racial bonus on saving throws against poison. You gain a +4 dodge bonus to Armor Class against monsters of the giant type.";
  const rows = parseConditionalBonuses(text);
  assert.deepEqual(rows.map((r) => [r.key, r.formula, r.bonusType, r.condition]), [["saves", "2", "racial", "vs:poison"], ["dodge", "4", "dodge", "vs:giant"]]);
  const base = await hero();
  const a = await hero([feature("Hardy", { description: text, modifiers: { fort: 2, ref: 2, will: 2 } })]);
  assert.equal(save(a), save(base));
  assert.equal(at(a).ac.normal, at(base).ac.normal);
  assert.equal(situationalBonus(a.system, "fort", ["poison"]), 2);
  assert.equal(situationalBonus(a.system, "dodge", ["giant"]), 4);
});

test("core races get their conditional bonuses", async () => {
  const of = (race, rules) => hero([], { details: { race }, rules });
  const dwarf = await of("Dwarf");
  assert.equal(situationalBonus(dwarf.system, "will", ["spell"]), 2);
  assert.equal(situationalBonus(dwarf.system, "attack", ["orc"]), 1);
  assert.equal(situationalBonus((await of("Elf")).system, "will", ["enchantment"]), 2);
  assert.equal(situationalBonus((await of("Gnome")).system, "will", ["illusion"]), 2);
  assert.equal(situationalBonus((await of("Halfling")).system, "will", ["fear"]), 2);
  assert.equal(situationalBonus((await of("Dwarf", { gear: { noConditional: true } })).system, "will", ["spell"]), 0);
  const assassin = await prepareActor({ items: [cls("Assassin", 6)] });
  assert.equal(situationalBonus(assassin.system, "fort", ["poison"]), 3);
});

/* ---------- Consumables ---------- */

test("potions, scrolls, wands, and staves know their spell", () => {
  const wand = B.spellItemData({ kind: "wand", spell: "Fireball", level: 3, cl: 5, price: 11250 });
  assert.equal(wand.name, "Wand of Fireball");
  const [w] = A.gearActions(wand);
  assert.deepEqual([w.spell, w.casterLevel, w.dc, w.left], ["Fireball", 5, 14, 50]);
  assert.deepEqual(A.payFor(wand, null, w).item, { "system.charges": { value: 49, max: 50 } });

  const potion = B.spellItemData({ kind: "potion", spell: "Cure Light Wounds", level: 1, cl: 1, price: 50 });
  potion.system.quantity = 3;
  assert.deepEqual(A.payFor(potion, null, A.gearActions(potion)[0]).item["system.quantity"], 2);

  const legacy = C.spellItem({ name: "Cure Light Wounds", type: "equipment", system: { source: "SRD 3.5 MagicItemsIII", price: 50, equipmentType: "wondrous" } });
  assert.equal(legacy.kind, "potion");
  assert.equal(legacy.casterLevel, 1);
  const oldWand = C.spellItem({ name: "Fireball", type: "equipment", system: { source: "SRD 3.5 MagicItemsIV", price: 11250 } });
  assert.deepEqual([oldWand.kind, oldWand.casterLevel, oldWand.charges.value], ["wand", 5, 50]);
  assert.equal(C.spellItem({ name: "Scroll of Greater Dispel Magic", type: "consumable", system: {} }).casterLevel, 11);

  const staff = C.spellItem({ name: "Staff of Fire", type: "equipment", system: { casterLevel: 8, description: "<ul><li>Burning hands (1 charge)</li><li>Fireball (1 charge)</li><li>Wall of fire (2 charges)</li></ul>" } });
  assert.deepEqual(staff.spells.map((s) => [s.spell, s.cost]), [["Burning Hands", 1], ["Fireball", 1], ["Wall of Fire", 2]]);
  const strong = C.effectiveCast(staff, staff.spells[1], { system: { spellcasting: { summary: [{ casterLevel: 12, abilityMod: 5 }] } } });
  assert.deepEqual(strong, { casterLevel: 12, dc: 18 });
  assert.equal(C.spellItem({ name: "Rope", type: "equipment", system: {} }), null);
});

/* ---------- Weapon and armor abilities ---------- */

test("weapon abilities add damage and change attacks", async () => {
  const d = await derived(sword("+1 Flaming Burst Holy Longsword", { enhancement: 1, critMultiplier: 3 }));
  assert.deepEqual(d.extraDamage.map((r) => [r.formula, r.type, r.vs || "", Boolean(r.onCrit)]).sort(), [["1d6", "fire", "", false], ["2d10", "fire", "", true], ["2d6", "", "evil", false]].sort());
  assert.ok(d.bypass.includes("good"));

  const plain = await derived(sword("Longsword", { enhancement: 3 }));
  const k = await derived(sword("Longsword", { enhancement: 3, gearAbilities: [{ key: "keen" }, { key: "speed" }, { key: "ghostTouch" }, { key: "vorpal" }] }));
  assert.equal(k.threat, 17);
  assert.deepEqual(k.attackBonuses, [plain.attackBonuses[0], ...plain.attackBonuses]);
  assert.equal(k.ghostTouch, true);
  assert.equal(k.onHit[0].kind, "vorpal");

  const bane = await hero([sword("+1 Undead Bane Longsword", { enhancement: 1 })]);
  assert.equal(situationalBonus(bane.system, "meleeAttack", ["undead"]), 2);
  assert.equal(extraDamageFor(bane.items[1].system.derived, { system: { details: { creatureType: "undead" } } })[0].formula, "2d6+2");

  const def = await hero([sword("Longsword", { enhancement: 3, properties: "defending", defendShift: 2 })]);
  assert.equal(at(def).ac.normal, 12);
  assert.equal(def.items[1].system.derived.attackBonuses[0], plain.attackBonuses[0] - 2);

  const bow = (await hero([sword("Longbow", { weaponSubtype: "ranged", range: 100, enhancement: 1, gearAbilities: [{ key: "distance" }] })])).items[1];
  assert.equal(weaponRangeIncrementFt(bow), 200);
});

test("armor abilities protect the wearer", async () => {
  const base = await hero([armor()]);
  const a = await hero([armor("Breastplate", { enhancement: 1, gearAbilities: [{ key: "fortification", choice: "moderate" }, { key: "shadow" }, { key: "energyResistance", choice: "cold" }, { key: "sr15" }] })]);
  assert.equal(at(a).fortification, 75);
  assert.equal(a.system.skills.hid.total, base.system.skills.hid.total + 5);
  assert.equal(at(a).energy.resist.cold, 10);
  assert.equal(at(a).sr.value, 15);
});

test("abilities attach from enhancement items and can be removed", () => {
  const item = sword("+1 Frost Longsword", { enhancement: 1 });
  const apply = (p) => { for (const [k, v] of Object.entries(p)) foundry.utils.setProperty(item, k, v); };
  apply(E.dropOnArms(item, { name: "Shock", type: "enhancement", system: { slot: "weapon", bonus: 1 } }).patch);
  apply(E.dropOnArms(item, { name: "Odd", type: "enhancement", system: { slot: "weapon", bonus: 1, extraDamage: "1d4 acid" } }).patch);
  assert.deepEqual(G.gearAbilities(item).map((a) => a.key), ["shock", "custom-odd", "frost"]);
  assert.ok(E.dropOnArms(item, { name: "Shadow", type: "enhancement", system: { slot: "armor" } }).error);
  apply(E.removeAbilityPatch(item, 2));
  apply(E.removeAbilityPatch(item, 0));
  assert.deepEqual(G.gearAbilities(item).map((a) => a.key), ["custom-odd"]);
  assert.deepEqual(E.dropOnArms(item, { name: "Adamantine", type: "material", system: {} }).patch, { "system.material": "adamantine" });
});

test("materials apply", async () => {
  const mith = await hero([armor("Breastplate", { material: "Mithral" })]);
  assert.equal(at(mith).encumbrance.armorMaxDexCap, 5);
  assert.equal(at(mith).encumbrance.armorCheckPenalty, 1);
  assert.equal(at(mith).encumbrance.arcaneSpellFailure, 15);
  const stored = M.applyMaterialToArmor(armor().system, "mithral");
  assert.equal(R.effectiveArmor({ name: "X", type: "armor", system: stored }).maxDex, 5);
  assert.equal(at(await hero([armor("Adamantine Breastplate")])).dr[0].amount, 2);
  assert.equal(R.effectiveArmor(armor("Darkwood Shield", { armorType: "shield", checkPenalty: 2 })).checkPenalty, 0);
  assert.equal((await derived(sword("Cold Iron Longsword"))).material, "cold iron");
  const silver = await derived(sword("Longsword", { material: "Alchemical silver" }));
  assert.equal(silver.material, "silver");
  assert.match(silver.damageFormula, /- ?1/);
  assert.equal((await derived(sword("Mithral Longsword"))).attackBonuses[0], (await derived(sword())).attackBonuses[0] + 1);
});

/* ---------- Crafting ---------- */

test("crafting checks feats and pays gold and XP", () => {
  const plan = K.craftPlan({ kind: "wand", spellLevel: 1, casterLevel: 1 });
  assert.deepEqual([plan.price, plan.gold, plan.xp, plan.feats], [750, 375, 30, ["Craft Wand"]]);
  assert.deepEqual(K.missingFeats({ items: [feat("Craft Wand")] }, plan.feats), []);
  assert.deepEqual(K.missingFeats({ items: [] }, plan.feats), ["Craft Wand"]);
  assert.deepEqual(K.requiredFeats("wondrous", "Create Wondrous Item, resistance"), ["Create Wondrous Item"]);
  const pay = K.craftPayment(plan, { walletCp: 40000, pool: 10, rows: [{ id: "a", xp: 1100, floor: 1000 }] });
  assert.deepEqual([pay.ok, pay.cp, pay.pool, pay.spend], [true, 37500, 0, [{ id: "a", xp: 1080 }]]);
  assert.equal(K.craftPayment(plan, { walletCp: 40000, rows: [{ id: "a", xp: 1010, floor: 1000 }] }).ok, false);
  assert.equal(K.craftPayment(plan, { walletCp: 100, pool: 100 }).ok, false);
  const cost = E.enchantCost(sword(), 1, [{ def: M.abilityByKey("weapon", "flaming") }]);
  assert.deepEqual([cost.price, cost.total, cost.masterworkGp], [8000, 2, 300]);
});

/* ---------- Slots ---------- */

test("body slots are inferred and conflicts are reported", async () => {
  assert.equal(G.effectiveSlot(gear("Cloak of Resistance +1")), "shoulders");
  assert.equal(G.effectiveSlot(gear("Ring of Evasion")), "ring");
  assert.equal(G.effectiveSlot(gear("Cloak of Resistance +1", { slotFixed: true })), "slotless");
  assert.equal(G.effectiveSlot({ name: "Belt Pouch", type: "equipment", system: {} }), "");
  const a = await hero([gear("Cloak of Resistance +1"), gear("Cloak of Elvenkind")]);
  assert.deepEqual(at(a).slots.overflow, [{ slot: "shoulders", count: 2, cap: 1, items: "Cloak of Resistance +1, Cloak of Elvenkind" }]);
});

/* ---------- Pack builder ---------- */

const src = new URL("../srd-source/raw_items.json", import.meta.url);
test("the pack builder produces typed items", { skip: !fs.existsSync(src) }, () => {
  const readJson = (f) => JSON.parse(fs.readFileSync(new URL(`../srd-source/${f}`, import.meta.url), "utf16le").replace(/^\uFEFF/, ""));
  const ctx = { readJson, cache: {} };
  const docs = readJson("raw_items.json").map((row) => transform({ _id: `i${row.id}`, name: row.name, type: "equipment", img: "x", system: { equipmentType: "wondrous", slot: "slotless" } }, row, ctx)).filter(Boolean);
  const get = (n) => docs.find((d) => d.name === n);
  const potion = get("Potion of Cure Light Wounds");
  assert.equal(potion.type, "consumable");
  assert.match(potion.system.description, /data-gear-spell="Cure Light Wounds"/);
  assert.match(potion.system.description, /1d8/);
  assert.equal(get("Wand of Fireball (CL 5)").system.charges.max, 50);
  assert.deepEqual([get("Flaming").type, get("Flaming").system.bonus, get("Flaming").system.slot], ["enhancement", 1, "weapon"]);
  assert.equal(get("Holy Avenger").type, "weapon");
  assert.equal(get("Celestial Armor").type, "armor");
  const ring = get("Ring of Protection +1").system;
  assert.deepEqual([ring.equipmentType, ring.slot, ring.casterLevel], ["ring", "ring", 5]);
  assert.match(ring.prerequisites, /Forge Ring/);
  assert.equal(get("Cloak of Resistance +1").system.slot, "shoulders");
  assert.ok(get("Staff of Fire").system.spells.length >= 3);
  for (const d of docs) {
    if (d.system.spellName) {
      assert.ok(C.spellItem(d), d.name);
      const k = classifyMagicItem(d);
      if (k) assert.equal(k.kind, d.system.consumableType.replace("oil", "potion"), d.name);
    }
    const fx = G.gearEffects(d);
    assert.equal(normalizeItemChanges(fx.changes).length, fx.changes.length, d.name);
  }
});

/* ---------- Runtime ---------- */

const cards = [];
const world = new Map();
let answers = {};
let d20 = 15;
class FakeRoll {
  constructor(f) { this.formula = String(f); }
  async evaluate() {
    this.dice = [];
    const expr = this.formula.replace(/(\d*)d(\d+)/g, (_, c, s) => {
      const v = (Number(c) || 1) * (s === "20" ? d20 : Math.ceil(s / 2));
      this.dice.push({ total: v, faces: Number(s), results: [{ result: v, active: true }] });
      return String(v);
    });
    this.total = Math.floor(Function(`return ${expr}`)());
    return this;
  }
}
foundry.dice = { Roll: FakeRoll };
globalThis.Roll = FakeRoll;
foundry.utils.escapeHTML = (s) => String(s);
foundry.documents = { ChatMessage: { getSpeaker: () => ({}), getWhisperRecipients: () => [], create: async (d) => { cards.push(d.content); return d; } } };
globalThis.ChatMessage = foundry.documents.ChatMessage;
globalThis.ui = { notifications: { warn: (m) => cards.push(`WARN ${m}`), info() {}, error: (m) => cards.push(`ERR ${m}`) } };
globalThis.fromUuid = async (u) => world.get(u) || null;
foundry.applications.api.DialogV2 = {
  confirm: async () => true,
  prompt: async ({ content }) => { cards.push(content); },
  wait: async ({ content, buttons }) => {
    const elements = {};
    for (const m of content.matchAll(/<input type="(\w+)" name="([^"]+)"(?: value="([^"]*)")?( checked)?/g)) elements[m[2]] = { value: answers[m[2]] ?? m[3], checked: answers[m[2]] ?? Boolean(m[4]) };
    for (const m of content.matchAll(/<select name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
      const sel = /value="([^"]*)" selected/.exec(m[2]) || /value="([^"]*)"/.exec(m[2]);
      elements[m[1]] = { value: answers[m[1]] ?? sel?.[1] };
    }
    return buttons[0].callback(null, { form: { elements } });
  },
};
const apply = (doc) => async (patch) => { for (const [k, v] of Object.entries(patch)) foundry.utils.setProperty(doc, k, v); return doc; };
let seq = 0;
async function live(items, system = {}) {
  const a = await prepareActor({ name: `A${++seq}`, system: { ...system, attributes: { hp: { value: 20, max: 60 } } }, items });
  Object.assign(a, { uuid: `Actor.${seq}`, id: String(seq), isOwner: true, documentName: "Actor" });
  a.update = apply(a);
  const wire = (i) => Object.assign(i, { update: apply(i), parent: a, actor: a });
  a.items.forEach(wire);
  a.createEmbeddedDocuments = async (_t, list) => list.map((d) => { const i = wire({ ...d, id: `n${a.items.length}`, _id: `n${a.items.length}` }); a.items.push(i); return i; });
  a.deleteEmbeddedDocuments = async () => [];
  a.updateEmbeddedDocuments = async (_t, list) => { for (const { _id, ...p } of list) await a.items.get(_id).update(p); };
  world.set(a.uuid, a);
  return a;
}
const spell = (name, spellLevel, s = {}) => ({ name, type: "spell", uuid: `Item.${name}`, system: { spellLevel, description: `<p>${name} text.</p>`, ...s } });

test("using items in play", async () => {
  const U = await import("../module/utils/gear-use.mjs");
  game.items = [spell("Cure Light Wounds", 1, { range: "Touch" }), spell("Fireball", 3, { range: "Long (400 ft. + 40 ft./level)" })];
  game.user.targets = new Set();
  const a = await live([cls("Fighter", 6), B.spellItemData({ kind: "potion", spell: "Cure Light Wounds", level: 1, cl: 3 }), B.spellItemData({ kind: "wand", spell: "Fireball", level: 3, cl: 7 }),
    gear("Elixir of Hiding"), gear("Tome of Clear Thought +2"), sword("+1 Wounding Longsword", { enhancement: 1 }), sword("+5 Vorpal Greataxe", { enhancement: 5, critRange: 20 })]);
  assert.equal(await U.handleGearUse(a.items[1], a), true);
  assert.equal(a.items[1].system.quantity, 0);
  assert.match(cards.at(-1), /caster level 3/);
  assert.ok(at(a).hp.value > 20, cards.at(-1));

  const foe = await live([cls("Fighter", 2)]);
  game.user.targets = new Set([{ actor: foe }]);
  d20 = 2;
  await U.handleGearUse(a.items[2], a);
  assert.match(cards.at(-1), /caster level 7, save DC 14/);
  assert.equal(a.items[2].system.charges.value, 49);
  assert.ok(at(foe).hp.value < 20, cards.at(-1));

  await U.useGear(a.items[3], a);
  assert.equal(a.items.at(-1).type, "buff");
  await U.useGear(a.items[4], a);
  assert.equal(a.system.rules.gear.inherent.int, 2);

  const hit = (i, extra) => U.onAttackResolved({ attacker: a, target: foe, attack: { id: i.id, name: i.name }, derived: i.system.derived, hit: true, crit: false, damage: 5, ...extra });
  await hit(a.items[5]);
  assert.equal(foe.system.abilities.con.damage, 1);
  await hit(a.items[6], { crit: true });
  assert.equal(foe.system.details.status.vitality, "dead");
});

test("crafting charges the crafter and creates the item", async () => {
  const { openCrafting } = await import("../module/utils/gear-craft.mjs");
  const a = await live([cls("Wizard", 5), spell("Magic Missile", 1)], { currency: { gp: 100 }, details: { level: { value: 5, xp: 10500 } } });
  answers = { m: "scroll", v: a.items[1].id };
  await openCrafting(a);
  assert.equal(a.items.at(-1).name, "Arcane Scroll of Magic Missile", cards.at(-1));
  const { walletToCp } = await import("../module/utils/currency.mjs");
  assert.equal(walletToCp(a.system.currency), 8750);
  assert.equal(a.system.details.level.xp, 10499);

  game.user.isGM = false;
  const b = await live([cls("Fighter", 5)], { currency: { gp: 5000 } });
  answers = { m: "custom", name: "Odd Charm" };
  await openCrafting(b);
  game.user.isGM = true;
  assert.equal(b.items.length, 1);
  assert.match(cards.at(-1), /Requires Craft Wondrous Item/);
});
