import assert from "node:assert/strict";
import test from "node:test";
import { cls, feat, loadActorClass, prepareActor } from "./actor-harness.mjs";
import { transform as buildSpell } from "./pack-builders/spells.mjs";

await loadActorClass();
const { resolveSpellAutomation } = await import("../module/helpers/spell-automation.mjs");
const { resolveSpellPersistence } = await import("../module/helpers/spell-area.mjs");
const { spellRangeFor } = await import("../module/helpers/spell-range.mjs");
const { buildSpellDerived } = await import("../module/helpers/combat-rules.mjs");
const { srdSpellKeys } = await import("../module/helpers/magic-meta.mjs");
const { summonChoices } = await import("../module/helpers/magic-summons.mjs");
const { computeRestPlan } = await import("../module/helpers/rest.mjs");
const { emitRulesEvent, onRulesEvent } = await import("../module/helpers/rules-shared.mjs");
const R = await import("../module/helpers/magic-resolve.mjs");
const C = await import("../module/helpers/magic-casting.mjs");

/* ---------- Stubs ---------- */

const docs = new Map();
const cards = [];
const hooks = {};
let dice = [];
let answers = [];
let confirm = true;
class FakeRoll {
  constructor(formula) { this.formula = String(formula); }
  async evaluate() {
    this.dice = [];
    const expr = this.formula.replace(/(\d*)d(\d+)/g, (_, n, f) => {
      let sum = 0;
      for (let i = 0; i < (Number(n) || 1); i++) sum += dice.length ? dice.shift() : Math.ceil(Number(f) / 2);
      this.dice.push({ total: sum, faces: Number(f) });
      return String(sum);
    });
    this.total = Function(`return ${expr}`)();
    return this;
  }
}
foundry.dice = { Roll: FakeRoll };
foundry.utils.escapeHTML = (s) => String(s);
foundry.applications.api.DialogV2.confirm = async () => confirm;
foundry.applications.api.DialogV2.wait = async () => answers.shift() ?? null;
globalThis.Hooks = { on: (n, f) => (hooks[n] ??= []).push(f), once() {}, call() {}, callAll() {} };
globalThis.ChatMessage = { getSpeaker: () => ({}), getWhisperRecipients: () => [], create: async (d) => { cards.push(d.content); return d; } };
globalThis.fromUuid = async (u) => docs.get(u);
globalThis.ui = { notifications: { warn: (m) => cards.push(`WARN ${m}`), info() {}, error: (m) => cards.push(`ERR ${m}`) } };
game.time = { worldTime: 1000 };
game.user = { id: "gm", isGM: true, targets: new Set() };
game.users = { activeGM: game.user };
game.scenes = [];
game.scenes.get = (id) => game.scenes.find((s) => s.id === id);
game.actors = [];
game.actors.get = (id) => game.actors.find((a) => a.id === id);

const errors = [];
console.error = (...a) => errors.push(a.map((x) => x?.stack || x).join(" "));
console.warn = (...a) => errors.push(a.map((x) => x?.stack || x).join(" "));

const { applySpellAutomation, applySpellAsBuff } = await import("../module/hooks/spell-automation.mjs");
const E = await import("../module/utils/magic-effects.mjs");
const K = await import("../module/utils/magic-cast.mjs");
const SP = await import("../module/utils/magic-special.mjs");
const H = await import("../module/hooks/ext/magic-hooks.mjs");
H.register();

/* ---------- Fixtures ---------- */

const abil = () => Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((k) => [k, { value: 16 }]));
const caster = (name, level, type = "Arcane", ability = "Int") => cls(name, level, { spellcasting: { type, ability, spellLists: name, progression: { [level]: { spellsPerDay: { 0: 4, 1: 4, 2: 3, 3: 3, 4: 2, 5: 1 } } } } });
const spell = (name, system = {}) => ({ name, type: "spell", system: { spellLevel: 1, components: { verbal: true, somatic: true }, ...system } });
const sword = () => ({ name: "Longsword", type: "weapon", system: { equipped: true, proficient: true, weaponType: "martial", weaponSubtype: "melee", damageFormula: "1d8", damageType: "slashing", critRange: 19, critMultiplier: 2 } });
const plan = (name, cl = 10, system = {}) => resolveSpellAutomation(spell(name, system), cl);

let seq = 0;
function wire(a) {
  const apply = (doc) => async (patch) => { for (const [k, v] of Object.entries(patch)) foundry.utils.setProperty(doc, k, structuredClone(v)); return doc; };
  const item = (i) => {
    i.update = apply(i);
    i.getFlag = (s, k) => i.flags?.[s]?.[k];
    i.delete = () => a.deleteEmbeddedDocuments("Item", [i.id]);
    i.parent = i.actor = a;
    return i;
  };
  a.items.forEach(item);
  a.items.get = (id) => a.items.find((i) => i.id === id);
  a.items.getName = (n) => a.items.find((i) => i.name === n);
  a.update = apply(a);
  a.createEmbeddedDocuments = async (_t, list) => list.map((d) => { const i = item({ ...structuredClone(d), id: `n${++seq}` }); a.items.push(i); return i; });
  a.deleteEmbeddedDocuments = async (_t, ids) => { for (const id of ids) { const i = a.items.findIndex((x) => x.id === id); if (i >= 0) a.items.splice(i, 1); } };
  a.updateEmbeddedDocuments = async (_t, ups) => { for (const { _id, ...p } of ups) await a.items.get(_id)?.update(p); };
  a.delete = async () => { game.actors.splice(game.actors.indexOf(a), 1); };
  return a;
}
async function live(items = [cls("Fighter", 5)], system = {}, extra = {}) {
  const a = await prepareActor({ name: `A${++seq}`, system: { abilities: abil(), attributes: { hp: { value: 100, max: 100 } }, ...system }, items, ...extra });
  Object.assign(a, { id: String(seq), uuid: `Actor.${seq}`, isOwner: true, documentName: "Actor" });
  a.prototypeToken = { disposition: extra.side ?? -1 };
  a.system.attributes.hp.value = a.system.attributes.hp.max = 100;
  docs.set(a.uuid, a);
  game.actors.push(a);
  return wire(a);
}
const hp = (a) => a.system.attributes.hp.value;
const has = (a, c) => Boolean(a.system.details.status.conditions[c]);
const cast = async (name, from, to, o = {}) => {
  const res = await applySpellAutomation({ spell: spell(name, o.system), caster: from, targets: [].concat(to).map((actor) => ({ actor })), casterLevel: 10, saveDc: 20, ...o });
  assert.ok(!/Could not apply/.test(res.lines.join("")), res.lines.join("\n"));
  return res.lines.join("\n");
};
const reprepare = (a) => prepareActor({ type: a.type, system: { abilities: abil(), attributes: { hp: { value: 100, max: 100 } } }, items: a.items.map((i) => ({ name: i.name, type: i.type, system: i.system, flags: i.flags })) });

/* ---------- Pure rules ---------- */

test("variant spells inherit saves and utility spells deal no damage", () => {
  for (const n of ["Hold Monster", "Charm Monster", "Deep Slumber", "Inflict Moderate Wounds", "Inflict Critical Wounds"]) assert.equal(plan(n).save.ability, "will", n);
  for (const n of ["Delayed Blast Fireball", "Meteor Swarm"]) assert.deepEqual([plan(n).save.ability, plan(n).save.half], ["ref", true], n);
  for (const n of ["Teleport", "Dimension Door", "Blink", "Web", "Meld into Stone", "Fire Shield", "Ethereal Jaunt"]) {
    assert.ok(!plan(n, 10, { description: "<p>You take 1d10 points of damage and gain a +2 bonus.</p>" })?.damage, n);
  }
  assert.equal(buildSpellDerived({ srdName: "Meteor Swarm", spellLevel: 9 }, [], {}).saveAbility, "ref");
  assert.equal(buildSpellDerived({ description: "<p>Saving Throw: None or Reflex half; see text</p>" }, [], {}).saveAbility, "ref");
});

test("coverage and split damage", () => {
  const n = srdSpellKeys().filter((k) => plan(k)).length;
  assert.ok(n >= 450, `only ${n} spells automated`);
  assert.deepEqual(plan("Ice Storm").damage.parts.map((p) => p.damageType), ["bludgeoning", "cold"]);
  assert.deepEqual(R.splitDamage(31, ["fire", "divine"]).map((p) => p.amount), [16, 15]);
  assert.equal(plan("Sleep").magic.hdPool, 4);
  assert.equal(plan("Scare").magic.maxHd, 5);
});

test("save outcomes honor evasion and partial saves", () => {
  const fb = plan("Fireball");
  const ev = { attributes: { traits: { evasion: true } } };
  assert.equal(R.saveOutcome(fb, {}, 30, true).damage, 15);
  assert.equal(R.saveOutcome(fb, ev, 30, true).damage, 0);
  assert.equal(R.saveOutcome(fb, { attributes: { traits: { improvedEvasion: true } } }, 30, false).damage, 15);
  assert.deepEqual(R.saveOutcome(plan("Sound Burst"), {}, 5, true), { damage: 5, effects: false, onSave: false, evaded: false });
  assert.equal(R.saveOutcome(plan("Scare"), {}, 0, true).onSave, true);
  assert.ok(R.spellTags(plan("Hold Person")).includes("enchantment"));
});

test("metamagic", () => {
  const d = buildSpellDerived({ spellLevel: 1, metamagic: { maximize: true, enlarge: "true", widen: true, quicken: true } }, [], {});
  assert.equal(d.slotLevel, 12);
  assert.ok(d.maximize && d.quicken);
  assert.equal(R.metamagicTotal("2d6", 7, { maximized: true }, 12), 12);
  assert.equal(R.metamagicTotal("2d6", 7, { maximized: true, empowered: true }, 12), 15);
  assert.equal(spellRangeFor(spell("Fireball", { metamagic: { enlarge: true } }), "Long (400 ft. + 40 ft./level)", 5).feet, 1200);
  const desc = { description: "<table><tr><th>Area</th><td>20-ft.-radius spread</td></tr></table>" };
  const base = resolveSpellPersistence(spell("Fireball", desc), 5).area.radiusFt;
  assert.equal(resolveSpellPersistence(spell("Fireball", { ...desc, metamagic: { widen: true } }), 5).area.radiusFt, base * 2);
});

test("summon lists and pack builder", () => {
  const list = summonChoices("monster", 3);
  assert.equal(list[0].count, "1");
  assert.ok(list.some((c) => c.count === "1d3") && list.some((c) => c.count === "1d4 + 1"));
  assert.ok(summonChoices("nature", 1).some((c) => c.name === "Wolf"));
  const doc = buildSpell({ name: "Stoneskin", system: { description: "" } }, {}, {});
  assert.equal(doc.system.materialCost, 250);
  assert.equal(buildSpell({ name: "Fireball", system: {} }, {}, {}).system.descriptors, "fire");
});

/* ---------- Preparation ---------- */

test("armor spell failure, Combat Casting, and specialization", async () => {
  const armor = { name: "Leather", type: "armor", system: { equipped: true, armorType: "light", acBonus: 2, spellFailure: 10 } };
  const s = spell("Charm Person", { school: "Enchantment" });
  const wiz = await live([caster("Wizard", 10), armor, s]);
  assert.equal(wiz.items.getName("Charm Person").system.derived.failureChance, 10);
  const bard = await live([caster("Bard", 10, "Arcane", "Cha"), armor, s, feat("Combat Casting")]);
  assert.equal(bard.items.getName("Charm Person").system.derived.failureChance, 0);
  assert.equal(C.defensiveCastingBonus(bard), 4);
  assert.equal(C.defensiveCastingBonus(wiz), 0);

  const spec = await live([caster("Wizard", 10), s], { rules: { magic: { specialization: { school: "evocation", prohibited: ["enchantment", "illusion"] } } } });
  const total = (a) => C.wizardRow(a).perDay.find((x) => x.level === 1).total;
  assert.equal(total(spec), total(wiz) + 1);
  assert.equal(spec.items.getName("Charm Person").system.derived.forbiddenSchool, true);
  assert.ok(C.validateSpecialization("evocation", ["illusion"]));
  assert.equal(C.validateSpecialization("divination", ["illusion"]), "");
  assert.ok(C.specialistSlotMisused(spec, spec.items.getName("Charm Person"), total(spec)));
});

test("slots, rest, and conversion", async () => {
  const a = await live([caster("Cleric", 10, "Divine", "Wis"), spell("Bless", { prepared: 1 }), spell("Shield of Faith")]);
  const bless = a.items.getName("Bless");
  const other = a.items.getName("Shield of Faith");
  assert.equal(C.slotProblem(a, bless), "");
  assert.match(C.slotProblem(a, other), /not prepared/);
  assert.equal(C.conversionOptions(a)[0].into, "Cure Light Wounds");
  assert.equal(C.conversionSpell("inflict", 6), "Inflict Moderate Wounds, Mass");
  assert.equal(C.conversionSpell("summon", 4), "Summon Nature's Ally IV");
  confirm = false;
  assert.equal(await K.beginCast(a, other), null);
  confirm = true;
  await bless.update(K.spendPreparedPatch(bless, 1));
  bless.system.derived.prepared = 0;
  assert.match(C.slotProblem(a, bless), /already been cast/);
  const rest = computeRestPlan({ type: "character", system: a.system, items: a.items.map((i) => ({ _id: i.id, name: i.name, type: i.type, system: i.system })) }, { restType: "night" });
  assert.equal(rest.itemUpdates.find((u) => u._id === bless.id)["system.prepared"], 1);
  const idle = await live([caster("Cleric", 10, "Divine", "Wis"), spell("Bless")]);
  assert.equal(C.slotProblem(idle, idle.items.getName("Bless")), "", "casters who never prepare are left alone");
});

/* ---------- Runtime ---------- */

test("damage, saves, resistance, and touch attacks", async () => {
  const w = await live([caster("Wizard", 10)], {}, { side: 1 });
  const t = await live();
  await cast("Fireball", w, t);
  assert.equal(hp(t), 70);
  dice = Array(10).fill(3).concat(20);
  t.system.attributes.traits.evasion = true;
  assert.match(await cast("Fireball", w, t), /evasion/);
  assert.equal(hp(t), 70);
  await cast("Fireball", w, t, { system: { metamagic: { maximize: true } }, saveDc: 99 });
  assert.equal(hp(t), 10);

  const u = await live();
  dice = [1];
  assert.match(await cast("Ray of Frost", w, u), /miss/);
  assert.equal(hp(u), 100);
  await cast("True Strike", w, w);
  const buffed = await reprepare(w);
  assert.ok(R.touchAttackBonus(buffed, "ranged") >= R.touchAttackBonus(w, "ranged") + 20);
  await cast("Ray of Frost", w, u);
  assert.equal(hp(u), 98);
  assert.ok(!w.items.getName("True Strike"), "true strike is used up");

  const r = await live();
  r.system.attributes.sr = { value: 40 };
  const v = await live();
  assert.match(await cast("Fireball", w, [r, v], { hasArea: true }), /resisted/);
  assert.equal(hp(r), 100);
  assert.equal(hp(v), 70);

  const x = await live();
  x.system.attributes.energy = { resist: { fire: 100 }, immune: {} };
  await cast("Flame Strike", w, x);
  assert.equal(hp(x), 85);
  assert.match(await cast("Ice Storm", w, x), /bludgeoning.*cold/);
});

test("conditions, partial saves, limits, and expiry", async () => {
  const w = await live([caster("Wizard", 10)], {}, { side: 1 });
  const a = await live([cls("Fighter", 2)]);
  const b = await live([cls("Fighter", 3)]);
  await cast("Sleep", w, [b, a], { hasArea: true });
  assert.ok(has(a, "unconscious") && !has(b, "unconscious"));
  assert.equal(a.system.details.status.durations.unconscious, 100);
  await emitRulesEvent("damageApplied", { actor: a, amount: 1, nextHp: 99 });
  assert.ok(!has(a, "unconscious"), "damage wakes sleepers");

  dice = [20];
  await cast("Scare", w, b);
  assert.ok(has(b, "shaken") && !has(b, "frightened"));
  await E.syncTimedEffects(b, 1006);
  assert.ok(!has(b, "shaken"));

  await cast("False Life", w, w);
  assert.equal(w.system.attributes.hp.tempSources.length, 1);
  await E.syncTimedEffects(w, 1000 + 36000);
  assert.equal(w.system.attributes.hp.tempSources.length, 0);

  b.system.attributes.immunities["mind-affecting"] = true;
  assert.match(await cast("Hold Person", w, b), /immune/);
  assert.ok(!has(b, "paralyzed"));

  const c = await live([cls("Fighter", 8)]);
  await cast("Cloudkill", w, c);
  assert.equal(c.system.abilities.con.damage, 2);
  await cast("Lesser Restoration", w, c);
  assert.equal(c.system.abilities.con.damage, 0);
});

test("cure and inflict against undead and constructs", async () => {
  const w = await live([caster("Cleric", 10, "Divine", "Wis")], {}, { side: 1 });
  const undead = await live([], { details: { creatureType: "Undead", hitDice: "5d12" } }, { type: "npc" });
  const golem = await live([], { details: { creatureType: "Construct", hitDice: "5d10" } }, { type: "npc" });
  await cast("Cure Light Wounds", w, undead);
  assert.equal(hp(undead), 91);
  await cast("Inflict Light Wounds", w, undead);
  assert.equal(hp(undead), 100);
  golem.system.attributes.hp.value = 50;
  assert.match(await cast("Cure Light Wounds", w, golem), /constructs/);
  assert.equal(hp(golem), 50);
});

test("buffs, wards, gear, and dispel", async () => {
  const w = await live([caster("Wizard", 10), sword()], {}, { side: 1 });
  const before = (await reprepare(w)).system.attributes.ac.normal;
  await cast("Barkskin", w, w);
  await cast("Haste", w, w);
  await cast("Mirror Image", w, w);
  await cast("Magic Weapon, Greater", w, w);
  const after = await reprepare(w);
  assert.equal(after.system.attributes.ac.normal, before + 5);
  assert.ok(after.system.attributes.combat.concealment > 50);
  assert.equal(after.items.getName("Longsword").system.derived.attackBonuses.length, 2);
  assert.equal(w.items.getName("Longsword").system.statuses[0].enhancement, 2);

  answers = [{ c: "fire" }];
  await cast("Protection from Energy", w, w);
  await cast("Fireball", await live(), w);
  assert.equal(hp(w), 100);
  assert.equal(R.magicFx(w, "ward").fx.ward.amount, 90);

  answers = [{ w: "" }];
  dice = [20];
  assert.match(await cast("Dispel Magic", w, w, { magic: { dispel: "target" } }), /dispelled/);
  assert.equal(E.ongoingEffects(w).length, 0);

  await applySpellAsBuff({ targetActor: w, spell: spell("Mirror Image"), casterLevel: 10 });
  assert.equal(R.magicFx(w, "images").fx.images, 5);
});

test("reactive defenses", async () => {
  const w = await live([caster("Wizard", 10)], {}, { side: 1 });
  const f = await live();
  answers = [{ c: "warm" }];
  await cast("Fire Shield", w, w);
  await emitRulesEvent("attackResolved", { attacker: f, target: w, attack: { mode: { isRanged: false } }, hit: true, damage: 5, origin: "window" });
  assert.equal(hp(f), 87);
  await cast("Invisibility", f, f);
  assert.ok(has(f, "invisible"));
  await emitRulesEvent("attackResolved", { attacker: f, target: w, attack: { mode: {} }, hit: false, damage: 0 });
  assert.ok(!has(f, "invisible"));
});

test("summoning, polymorph, costs, counterspell, and spellCast", async () => {
  const wolf = { _id: "wolf", name: "Wolf", type: "npc", img: "w.png", items: [], system: { details: { creatureType: "Animal", hitDice: "2d8" }, traits: { size: "med" }, abilities: { str: { value: 13 }, dex: { value: 15 }, con: { value: 15 } }, attributes: { ac: { naturalArmor: 2 }, speed: { land: { base: 50 } } } } };
  const index = [wolf];
  const pack = { collection: "cts-dnd-35.srd-monsters", documentName: "Actor", getIndex: async () => index, getDocument: async () => wolf };
  game.packs = [pack];
  game.actors.fromCompendium = (d) => structuredClone(d);
  globalThis.Folder = { create: async (d) => ({ ...d, id: "f" }) };
  game.folders = [];
  globalThis.Actor = { create: async (d) => live([], d.system, { type: "npc", name: d.name }) };
  globalThis.canvas = { scene: null };

  const d = await live([caster("Druid", 10, "Divine", "Wis")], {}, { side: 1 });
  answers = [{ c: "Wolf" }];
  assert.match(await cast("Summon Nature's Ally I", d, []), /1 × Wolf/);
  assert.equal(SP.activeSummons().length, 1);
  await SP.expireSummons(1060);
  assert.equal(SP.activeSummons().length, 0);

  answers = [{ c: "Wolf" }];
  await cast("Polymorph", d, d);
  const shaped = await reprepare(d);
  assert.equal(shaped.system.abilities.str.effective, 13);
  assert.equal(shaped.system.attributes.speed.land.total, 50);

  const w = await live([caster("Wizard", 10), spell("Stoneskin", { spellLevel: 4, prepared: 1 }), spell("Fireball", { spellLevel: 3, prepared: 1 })], { currency: { gp: 300 } }, { side: 1 });
  answers = [{ gp: 250, pay: "pay" }];
  const c1 = await K.beginCast(w, w.items.getName("Stoneskin"), { cl: 10 });
  const lines = [];
  await K.commitCast(c1, lines, []);
  const { walletToCp } = await import("../module/utils/currency.mjs");
  assert.equal(walletToCp(w.system.currency), 5000);

  const foe = await live([caster("Wizard", 10), spell("Fireball", { spellLevel: 3, prepared: 1 })]);
  const fb = foe.items.getName("Fireball");
  answers = [{ id: fb.id }];
  await K.readyCounterspell(foe);
  const c2 = await K.beginCast(w, w.items.getName("Fireball"), { cl: 10 });
  assert.equal(await K.commitCast(c2, lines, []), true);
  assert.equal(fb.system.prepared, 0);

  let seen = null;
  onRulesEvent("spellCast", (e) => { seen = e; });
  await K.finishCast(c2, { targets: [{ actor: foe }] });
  assert.equal(seen.caster, w);
  assert.equal(seen.targets[0], foe);
  assert.equal(seen.casterLevel, 10);
});

test("persistent areas and per-turn effects", async () => {
  const w = await live([caster("Wizard", 10)], {}, { side: 1 });
  const t = await live();
  const squares = [{ gx: 2, gy: 0 }, { gx: 3, gy: 0 }];
  const zone = (id, spellName) => ({ id, spellName, squares, casterActorUuid: w.uuid, casterLevel: 10, saveDc: 20 });
  let areas = [zone("z1", "Spike Growth"), zone("z2", "Fog Cloud")];
  const scene = { id: "s", grid: { size: 100 }, tokens: [], getFlag: () => areas };
  const tok = { id: "t", actor: t, parent: scene, x: 0, y: 0, width: 1, height: 1 };
  scene.tokens.push(tok);
  const move = (from, to) => hooks.moveToken[0](tok, { origin: { x: from, y: 0 }, destination: { x: to, y: 0 } });
  await move(0, 300);
  assert.equal(hp(t), 96, "two squares of spike growth");
  assert.ok(t.items.getName("Fog Cloud"));
  await move(300, 600);
  assert.ok(!t.items.getName("Fog Cloud"));
  await move(600, 300);
  areas = [];
  await hooks.updateScene[0](scene, { flags: { "cts-dnd-35": { spellAreas: [] } } });
  assert.ok(!t.items.getName("Fog Cloud"));

  const u = await live();
  await cast("Acid Arrow", w, u);
  await cast("Hold Person", w, u);
  assert.ok(has(u, "paralyzed"));
  dice = [2, 2, 20];
  await hooks.updateCombat[0]({ round: 2, combatant: { actor: u } }, { turn: 1 }, {});
  assert.equal(hp(u), 92);
  assert.ok(!has(u, "paralyzed"));
});

test("every automated spell resolves without errors", async () => {
  const w = await live([caster("Wizard", 10), sword()], {}, { side: 1 });
  for (const key of srdSpellKeys()) {
    const p = plan(key);
    if (!p || p.magic.special) continue;
    const t = await live([cls("Fighter", 3)]);
    w.system.attributes.hp.value = 100;
    for (const d of [2, 20]) {
      dice = Array(40).fill(d);
      answers = [{ c: p.magic.choices?.[0]?.id }];
      const out = await cast(key, w, t, { magic: { gate: true, manual: true } });
      assert.ok(!/NaN|undefined|\[object/.test(out), `${key}: ${out}`);
    }
    dice = [];
    answers = [];
    game.actors.splice(game.actors.indexOf(t), 1);
  }
  assert.deepEqual(errors, []);
});

test("casting from the sheet, including spontaneous conversion", async () => {
  const { CTSDND35Item } = await import("../module/documents/item.mjs");
  const cure = { _id: "cure", name: "Cure Light Wounds", type: "spell", system: { spellLevel: 1, school: "Conjuration", range: { value: "Touch" } } };
  cure.toObject = () => structuredClone({ name: cure.name, type: "spell", system: cure.system });
  game.packs = [{ collection: "cts-dnd-35.srd-spells", documentName: "Item", getIndex: async () => [cure], getDocument: async () => cure }];
  const a = await live([caster("Cleric", 10, "Divine", "Wis"), feat("Combat Casting"), spell("Bless", { prepared: 2, metamagic: { quicken: false } })], {}, { side: 1 });
  const bless = a.items.getName("Bless");
  bless._rollSpell = CTSDND35Item.prototype._rollSpell;
  a.system.attributes.hp.value = 50;
  answers = [{ id: bless.id }];
  await K.convertSpell(a);
  assert.equal(bless.system.prepared, 1);
  assert.equal(hp(a), 59);
  assert.match(cards.at(-1), /Converted from Bless/);

  a.system.attributes.combat.castDefensively = true;
  const skill = a.system.skills.con.total;
  game.user.targets.add({ actor: a, name: a.name });
  await bless._rollSpell(a);
  game.user.targets.clear();
  assert.match(cards.at(-1), new RegExp(`Defensive casting: <strong>${10 + skill + 4}</strong>`));
  assert.ok(a.items.some((i) => i.type === "buff" && i.name === "Bless"));
  assert.deepEqual(errors, []);
});

test("casting from the Spellcasting Window", async () => {
  const { SpellcastingWindow } = await import("../module/apps/spellcasting-window.mjs");
  const w = await live([caster("Wizard", 10), spell("Ray of Frost", { spellLevel: 0, prepared: 1 })], {}, { side: 1 });
  const t = await live();
  const tok = { id: "tt", actor: t, name: t.name, document: { id: "tt", disposition: -1 } };
  const win = Object.create(SpellcastingWindow.prototype);
  Object.assign(win, {
    state: { spendSlot: true, castDefensively: true }, history: [],
    _getCasterActor: async () => w, _getCasterToken: () => null, _getTargetToken: () => tok,
    _postChat: async (_a, _t, d) => cards.push(d.content),
  });
  dice = [15];
  await win._castSpell(w.items.getName("Ray of Frost").id);
  assert.equal(hp(t), 98, cards.at(-1));
  assert.equal(w.items.getName("Ray of Frost").system.rules.magic.spent, 1);
  assert.deepEqual(errors, []);
});