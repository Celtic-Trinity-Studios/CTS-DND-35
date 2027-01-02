import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { prepareActor, cls, loadActorClass } from "./actor-harness.mjs";

await loadActorClass();
const S = await import("../module/helpers/monster-stats.mjs");
const E = await import("../module/helpers/monster-equipment.mjs");
const Atk = await import("../module/helpers/monster-attacks.mjs");
const Def = await import("../module/helpers/monster-defenses.mjs");
const Sp = await import("../module/helpers/monster-specials.mjs");
const Sla = await import("../module/helpers/monster-sla.mjs");
const Adv = await import("../module/helpers/monster-advance.mjs");
const MC = await import("../module/helpers/monster-combat.mjs");
const MT = await import("../module/helpers/monster-templates.mjs");
const RB = await import("../module/helpers/monster-rebuild.mjs");
const CT = await import("../module/helpers/creature-templates.mjs");
const { SRD_CREATURE_TEMPLATES } = await import("../module/helpers/srd-templates.mjs");
const { parseStatblock } = await import("../module/helpers/statblock-parse.mjs");
const { computeRestPlan } = await import("../module/helpers/rest.mjs");
const { gmTools, runItemUseHandlers } = await import("../module/helpers/rules-shared.mjs");

/* ---------- Stubs ---------- */
const docs = new Map();
const cards = [];
const hooks = {};
let dice = [];
let d20 = 15;
class FakeRoll {
  constructor(formula) { this.formula = formula; }
  async evaluate() {
    this.dice = [];
    const expr = this.formula.replace(/(\d*)d(\d+)/g, (_, n, f) => {
      let sum = 0;
      for (let i = 0; i < (Number(n) || 1); i++) sum += dice.length ? dice.shift() : Number(f) === 20 ? d20 : Math.ceil(Number(f) / 2);
      this.dice.push({ total: sum, faces: Number(f) });
      return String(sum);
    });
    this.total = Function(`return ${expr}`)();
    return this;
  }
}
foundry.dice = { Roll: FakeRoll };
foundry.utils.escapeHTML = (s) => String(s);
foundry.applications.api.DialogV2.confirm = async () => true;
globalThis.ChatMessage = { getSpeaker: () => ({}), create: async (d) => { cards.push(d.content); return d; } };
globalThis.fromUuid = async (u) => docs.get(u);
globalThis.fromUuidSync = (u) => docs.get(u);
globalThis.ui = { notifications: { warn: (m) => cards.push(`WARN ${m}`), info() {}, error: (m) => cards.push(`ERR ${m}`) } };
game.user.targets = new Set();
Hooks.on = (name, fn) => (hooks[name] ??= []).push(fn);
(await import("../module/hooks/ext/monsters-hooks.mjs")).register();
const A = await import("../module/utils/monster-actions.mjs");

/* ---------- Bestiary ---------- */
const readJson = (f) => JSON.parse(fs.readFileSync(new URL(`../srd-source/${f}`, import.meta.url), "utf16le").replace(/^\uFEFF/, ""));
const raw = readJson("raw_monsters.json");
const spellIndex = S.buildSpellIndex(readJson("raw_spells.json"));
const equipIndex = E.normalizeEquipmentIndex(readJson("raw_equipment.json"), readJson("raw_items.json"));
const shared = E.findSharedPossessions(raw);
const num = (s) => { const m = String(s ?? "").replace(/,/g, "").match(/[+-]?\d+/); return m ? Number(m[0]) : null; };

function build(row) {
  const equipmentItems = E.buildMonsterEquipment(row, equipIndex, { sharedPossessions: shared });
  const hd = String(row.hit_dice || "");
  const system = S.buildMonsterActorSystem(row, { avgHp: num(hd.match(/\(([\d,]+)\s*hp\)/i)?.[1]) || 0, hpFormula: hd.split("(")[0].replace(/\s+/g, ""), equipmentItems });
  system.details.cr = String(row.challenge_rating ?? system.details.cr ?? "").match(/\d+(\/\d+)?/)?.[0] || system.details.cr || "";
  return { name: row.name, type: "npc", system, items: [...equipmentItems, ...S.buildMonsterCombatItems(row, { spellIndex, equipmentItems })] };
}
const cache = new Map();
const data = (name) => {
  if (!cache.has(name)) {
    const row = raw.find((r) => r.name === name);
    assert.ok(row, name);
    cache.set(name, build(row));
  }
  return structuredClone(cache.get(name));
};
const mon = (name) => prepareActor(data(name));
const der = (a, name) => a.items.getName(name).system.derived;
const special = (a, kind) => a.system.attributes.monster.specials.find((s) => s.kind === kind);
const norm = (f) => { const x = Atk.splitFormula(String(f).replace(/\s+/g, "").replace(/\+-/g, "-")); return x ? Atk.joinFormula(x.dice, x.bonus) : String(f); };

let seq = 0;
async function live(d) {
  const a = await prepareActor(d);
  a.uuid = `Actor.${++seq}`;
  a.id = String(seq);
  a.isOwner = true;
  a.documentName = "Actor";
  const apply = (doc) => async (p) => { for (const [k, v] of Object.entries(p)) foundry.utils.setProperty(doc, k, v); return doc; };
  a.update = apply(a);
  for (const i of a.items) i.update = apply(i);
  a.createEmbeddedDocuments = async (_t, l) => { for (const x of l) { x.id = `n${++seq}`; x.update = apply(x); a.items.push(x); } return l; };
  a.deleteEmbeddedDocuments = async () => [];
  a.setFlag = async (s, k, v) => foundry.utils.setProperty(a, `flags.${s}.${k}`, v);
  docs.set(a.uuid, a);
  return a;
}
const hero = (level = 3, size = "med") => live({ type: "character", name: "Hero", system: { traits: { size }, attributes: { hp: { value: 2000, max: 2000 } } }, items: [cls("Fighter", level)] });
const hp = (a) => a.system.attributes.hp.value;
const on = (a, k) => Boolean(a.system.details.status.conditions[k]);

/* ---------- Stats and attacks ---------- */

test("built monsters match their stat blocks across the bestiary", async () => {
  const bad = [];
  let attacks = 0;
  for (const r of raw) {
    const a = await prepareActor(build(r));
    const t = a.system.attributes;
    const chk = (k, got, want) => { if (want != null && got !== want) bad.push(`${r.name} ${k}: ${got} != ${want}`); };
    chk("bab", t.bab.total, num(r.base_attack));
    chk("grapple", t.grapple.total, num(r.grapple));
    chk("init", t.init.total, num(r.initiative));
    chk("ac", t.ac.normal, num(r.armor_class));
    chk("touch", t.ac.touch, num(r.armor_class.match(/touch\s+(\d+)/i)?.[1]));
    chk("flat", t.ac.flatFooted, num(r.armor_class.match(/flat-footed\s+(\d+)/i)?.[1]));
    for (const [k, l] of [["fort", "Fort"], ["ref", "Ref"], ["will", "Will"]]) chk(k, t.savingThrows[k].total, num(r.saves.match(new RegExp(`${l}\\s*([+-]\\d+)`, "i"))?.[1]));
    for (const i of a.items) {
      const m = i.system.rules?.monsters;
      if (i.type !== "weapon" || !m) continue;
      attacks++;
      const d = i.system.derived;
      chk(`${i.name} attack`, d.attackBonuses[0], m.attack);
      if (m.damage !== "0" && norm(d.damageFormulaNoSneak) !== norm(m.damage)) bad.push(`${r.name} ${i.name} damage: ${d.damageFormulaNoSneak} != ${m.damage}`);
      if (i.system.natural) chk(`${i.name} count`, d.attackBonuses.length, m.count);
    }
  }
  assert.deepEqual(bad.slice(0, 20), []);
  assert.ok(attacks > 1300, `${attacks} attacks`);
});

test("stored BAB on imported NPCs, without double counting", async () => {
  const npc = (bab, items = [], extra = {}) => prepareActor({ type: "npc", system: { attributes: { bab: { value: bab, effectBonus: bab }, ...extra } }, items });
  assert.equal((await npc(7)).system.attributes.bab.total, 7);
  assert.equal((await npc(7, [], { grapple: { value: 11 } })).system.attributes.grapple.total, 11);
  assert.equal((await npc(5, [cls("Fighter", 5)])).system.attributes.bab.total, 5);
  assert.equal((await npc(3, [cls("Fighter", 5)])).system.attributes.bab.total, 5);
  assert.equal((await npc(8, [cls("Fighter", 5)])).system.attributes.bab.total, 8);
  assert.equal((await prepareActor({ type: "character", system: { attributes: { bab: { value: 7 } } } })).system.attributes.bab.total, 0);
});

test("attack parsing", () => {
  const a = Atk.parseAttackEntry("2 claws +9 melee (1d6+6)");
  assert.deepEqual([a.name, a.quantity, a.bonus, a.dice, a.damageBonus], ["Claw", 2, 9, "1d6", 6]);
  const b = Atk.parseAttackEntry("bite +12 melee (2d6+4/19-20 plus 1d6 fire)");
  assert.equal(b.critRange, 19);
  assert.equal(b.extra[0].type, "fire");
  assert.equal(Atk.parseAttackLine("2 claws +5 melee (1d4) and bite +0 melee (1d6); or rock +3 ranged (2d6)").length, 2);
});

test("legacy attack items recover dice and count", async () => {
  const item = { name: "Claw", type: "weapon", system: { description: "2 claws +9 melee (1d6+6)", quantity: 2, equipped: true, proficient: true, weaponType: "natural", weaponSubtype: "melee", natural: true, damageFormula: "", attackMisc: 0 } };
  const a = await prepareActor({ type: "npc", system: { abilities: { str: { value: 23 } }, traits: { size: "lg" }, attributes: { bab: { value: 4 } } }, items: [item] });
  assert.deepEqual(der(a, "Claw").attackBonuses, [9, 9]);
  assert.equal(norm(der(a, "Claw").damageFormula), "1d6+6");
  const plain = await prepareActor({ type: "npc", items: [{ name: "Claw", type: "weapon", system: { natural: true, weaponType: "natural", weaponSubtype: "melee", equipped: true, quantity: 3, damageFormula: "1d4" } }] });
  assert.equal(der(plain, "Claw").attackBonuses.length, 3);
});

/* ---------- Specials ---------- */

test("special attacks are parsed", async () => {
  const want = {
    Troll: ["rend", { damage: "2d6+9" }], Wolf: ["trip", { check: 1 }], Tiger: ["rake", { attack: 9, damage: "1d8+3" }],
    "Purple Worm": ["poison", { dc: 25, initial: "1d6 Str", secondary: "2d6 Str" }], Elephant: ["trample", { dc: 25, damage: "2d8+15" }],
    Medusa: ["gaze", { dc: 15, condition: "petrified" }], Wight: ["energyDrain", { dc: 14, levels: "1" }],
    "Constrictor Snake": ["constrict", { damage: "1d3+4" }], "Red Dragon, Adult": ["frightful", { dc: 24 }],
    "Pit Fiend": ["poison", { dc: 27, secondary: "death" }],
  };
  for (const [name, [kind, props]] of Object.entries(want)) {
    const s = special(await mon(name), kind);
    assert.ok(s, `${name} ${kind}`);
    for (const [k, v] of Object.entries(props)) assert.equal(s[k], v, `${name} ${k}`);
  }
  const worm = await mon("Purple Worm");
  assert.equal(special(worm, "swallow").escape, 25);
  assert.deepEqual(special(worm, "grab").triggers, ["bite"]);
  assert.ok(special(await mon("Tiger"), "pounce"));
  assert.equal(special(await mon("Shadow"), "ability").abilities[0].ability, "str");
  assert.equal(der(worm, "Sting").onHit[0].kind, "monster");
  assert.match(Sp.describeSpecial(special(worm, "poison")), /DC 25/);
});

test("full attack and on-hit effects", async () => {
  const troll = await live(data("Troll"));
  const t = await hero();
  await A.fullAttack(troll, { target: t });
  // 2 claws (3+6 each), bite (3+3), rend (6+9)
  assert.equal(2000 - hp(t), 39);
  assert.match(cards.at(-1), /Rend/);

  const wight = await live(data("Wight"));
  await A.onAttackResolved({ attacker: wight, target: t, hit: true, derived: der(wight, "Slam"), attack: { name: "Slam" } });
  assert.equal(t.system.attributes.negativeLevels, 1);
  assert.equal(wight.system.attributes.hp.temp, 5);

  const wolf = await live(data("Wolf"));
  await A.onAttackResolved({ attacker: wolf, target: t, hit: true, derived: der(wolf, "Bite") });
  assert.match(cards.at(-1), /monster-special/);
  dice = [20, 1];
  await A.specialFromCard({ a: wolf.uuid, id: special(wolf, "trip").id, t: t.uuid });
  assert.ok(on(t, "prone"));

  const shadow = await live(data("Shadow"));
  await A.useSpecial(shadow, special(shadow, "ability").id, t);
  assert.equal(t.system.abilities.str.damage, 3);
});

test("grab, swallow, gaze, trample, pounce, fear, poison", async () => {
  const worm = await live(data("Purple Worm"));
  const t = await hero();
  await A.useSpecial(worm, special(worm, "grab").id, t);
  assert.ok(on(t, "grappled"));
  await A.useSpecial(worm, special(worm, "swallow").id, t);
  assert.deepEqual(worm.system.rules.monsters.swallowed, [t.uuid]);
  const before = hp(t);
  await A.swallowTurn(worm);
  assert.equal(before - hp(t), 28);
  await A.releaseFromCard({ a: worm.uuid, t: t.uuid, inside: true });
  assert.ok(!on(t, "grappled"));

  d20 = 2;
  await A.useSpecial(worm, special(worm, "poison").id, t);
  assert.ok(t.system.abilities.str.damage > 0);
  const medusa = await live(data("Medusa"));
  await A.useSpecial(medusa, special(medusa, "gaze").id, t);
  assert.ok(on(t, "petrified"));
  const dragon = await live(data("Red Dragon, Adult"));
  const u = await hero();
  await A.useSpecial(dragon, special(dragon, "frightful").id, u);
  assert.ok(on(u, "panicked"));
  const ele = await live(data("Elephant"));
  await A.useSpecial(ele, special(ele, "trample").id, u);
  assert.equal(2000 - hp(u), 23);
  d20 = 15;
  const tiger = await live(data("Tiger"));
  const v = await hero();
  await A.useSpecial(tiger, special(tiger, "pounce").id, v);
  assert.match(cards.at(-1), /Rake/);
  assert.ok(tiger.items.getName("Charging"));
});

/* ---------- Defenses ---------- */

test("immunities and healing", async () => {
  const troll = (await mon("Troll")).system.attributes;
  assert.equal(troll.regeneration, 5);
  assert.match(troll.regenerationBypass, /fire/);
  assert.match(troll.regenerationBypass, /acid/);
  assert.equal((await mon("Five-Headed Hydra")).system.attributes.fastHealing, 15);
  const wight = (await mon("Wight")).system.attributes.immunities;
  for (const k of ["mind-affecting", "poison", "critical", "sleep"]) assert.ok(wight[k], k);
  const fire = (await prepareActor({ type: "npc", system: { details: { creatureType: "Outsider", creatureSubtype: "Fire" } } })).system.attributes.energy;
  assert.ok(fire.immune.fire && fire.vulnerable.cold);
  const q = Def.parseQualities("fast healing 3, immunity to poison and sleep, cold resistance 10, damage reduction 5/magic");
  assert.equal(q.fastHealing, 3);
  assert.ok(q.immunities.poison && q.immunities.sleep);
  assert.equal(q.resist.cold, 10);
});

/* ---------- Spell-like abilities ---------- */

test("spell-like abilities track uses, CL, and DC", async () => {
  const d = data("Pit Fiend");
  let a = await prepareActor(d);
  const fire = der(a, "Fireball");
  assert.deepEqual([fire.casterLevel, fire.dc, fire.sla.max, fire.preparation], [18, 21, 0, "spell-like"]);
  assert.ok(!a.system.spellcasting.summary.some((r) => r.key === "innate"));
  const meteor = a.items.getName("Meteor Swarm");
  assert.deepEqual(meteor.system.uses, { value: 1, max: 1, per: "day" });
  const changed = { system: { prepared: 0 } };
  for (const h of hooks.preUpdateItem) h(meteor, changed);
  assert.equal(changed.system.uses.value, 0);

  RB.applyPatch(d.items.find((i) => i.name === "Meteor Swarm"), MC.slaUsesPatch(meteor.system.derived.sla, 0));
  a = await prepareActor(d);
  const spent = a.items.getName("Meteor Swarm");
  assert.equal(await runItemUseHandlers(spent, a), true);
  const row = computeRestPlan(a, { restType: "night" }).itemUpdates.find((u) => u._id === spent.id);
  assert.equal(row["system.uses.value"], 1);
  assert.equal(row["system.prepared"], 1);
  assert.equal(Sla.usesFor(3).max, 3);
});

test("legacy spell-like items", async () => {
  const d = data("Succubus");
  delete d.system.rules;
  d.items = [{ name: "Charm Monster", type: "spell", system: { casterClass: "innate", spellLevel: 0, uses: { value: 0, max: 0, per: "will" } }, flags: { "cts-dnd-35": { spellLike: true } } }];
  const c = der(await prepareActor(d), "Charm Monster");
  assert.deepEqual([c.casterLevel, c.dc, c.saveAbility], [12, 22, "will"]);
});

/* ---------- Advancement ---------- */

test("advancement by Hit Dice", async () => {
  const d = data("Dire Bear");
  const a = await prepareActor(d);
  const p = Adv.planAdvancement(a, { add: 6 });
  assert.deepEqual([p.hd, p.size, p.bab, p.saves.fort, p.saves.will, p.cr, p.feats], [18, "huge", 4, 3, 2, "9", 2]);
  assert.ok(p.reminders.some((r) => /skill/.test(r)));
  const undo = Adv.undoFor(a, p.patch);
  RB.applyPatch(d, p.patch);
  const b = await prepareActor(d);
  assert.equal(b.system.attributes.bab.total, 13);
  assert.equal(b.system.attributes.hitDice, 18);
  assert.equal(der(b, "Claw").attackBonuses[0], 26);
  RB.applyPatch(d, Adv.undoPatch(undo));
  const c = await prepareActor(d);
  assert.equal(c.system.attributes.bab.total, 9);
  assert.equal(c.system.attributes.hp.max, 105);
});

/* ---------- Templates ---------- */

async function templated(name, tplName) {
  const d = data(name);
  const src = SRD_CREATURE_TEMPLATES.find((t) => t.name === tplName);
  assert.ok(src, tplName);
  const tpl = { ...structuredClone(src), type: "template" };
  const r = CT.buildTemplateApplication(d, tpl);
  RB.applyPatch(d, r.updates);
  Object.assign(tpl.system, { applied: true, snapshot: r.snapshot });
  d.items.push(tpl);
  return { d, a: await live(d), r };
}

test("Phrenic, Pseudonatural, and Paragon templates", async () => {
  const { grantTemplateSpellLikeAbilities } = await import("../module/utils/apply-template.mjs");
  const ph = await templated("Troll", "Phrenic Creature");
  assert.equal(ph.a.system.attributes.sr.value, 16);
  assert.equal(ph.a.system.abilities.cha.value, 10);
  assert.equal(String(ph.a.system.details.cr), "7");
  const granted = await grantTemplateSpellLikeAbilities(ph.a, ph.a.items.getName("Phrenic Creature"));
  assert.ok(granted.some((i) => i.name === "Brain Lock"));
  assert.ok(!granted.some((i) => i.name === "Aversion"));
  ph.d.items.push(...granted.map(({ id, update, ...i }) => i));
  const thrust = der(await prepareActor(ph.d), "Mind Thrust");
  assert.deepEqual([thrust.casterLevel, thrust.dc, thrust.sla.max], [6, 11, 3]);

  const ps = await templated("Troll", "Pseudonatural Creature");
  assert.equal(ps.a.system.attributes.sr.value, 30);
  assert.equal(ps.a.system.attributes.hp.max, 114);
  assert.equal(der(ps.a, "Claw").attackBonuses[0], 35);
  assert.ok(special(ps.a, "ability"));
  assert.deepEqual(MT.pseudonaturalTier(12), { resist: 30, dr: 10, tentacles: 4 });

  const pa = await templated("Purple Worm", "Paragon Creature");
  assert.equal(pa.a.system.attributes.fastHealing, 20);
  assert.equal(special(pa.a, "poison").dc, 25 + 13 + 8);
  const pt = await templated("Troll", "Paragon Creature");
  assert.equal(pt.a.system.attributes.ac.normal, 47);
  assert.equal(der(pt.a, "Claw").attackBonuses[0], 42);
});

test("half-celestial spell-like abilities follow Hit Dice", () => {
  const tpl = SRD_CREATURE_TEMPLATES.find((t) => /half-celestial/i.test(t.name));
  const list = MT.slasForHd(CT.templateSpellLikeAbilities({ ...tpl, type: "template" }), 5);
  assert.ok(list.some((s) => s.name === "Bless"));
  assert.ok(!list.some((s) => s.name === "Holy Word"));
});

/* ---------- Recovery ---------- */

const BLOCK = `Cave Stalker
Large Magical Beast
Hit Dice: 6d10+18 (51 hp)
Initiative: +2
Speed: 40 ft. (8 squares), climb 20 ft.
Armor Class: 17 (-1 size, +2 Dex, +6 natural), touch 11, flat-footed 15
Base Attack/Grapple: +6/+15
Attack: Claw +10 melee (1d6+5)
Full Attack: 2 claws +10 melee (1d6+5) and bite +5 melee (1d8+2 plus poison)
Special Attacks: Poison, pounce
Special Qualities: Darkvision 60 ft., fast healing 2, immunity to fear
Saves: Fort +8, Ref +7, Will +3
Abilities: Str 21, Dex 15, Con 17, Int 6, Wis 12, Cha 10
Challenge Rating: 4
Advancement: 7-12 HD (Large); 13-18 HD (Huge)
Poison (Ex): Injury, Fortitude DC 16, initial damage 1d4 Dex, secondary damage 1d6 Dex.`;

test("statblock import builds a working creature", async () => {
  const a = await prepareActor(parseStatblock(BLOCK));
  const t = a.system.attributes;
  assert.deepEqual([a.name, t.hp.max, t.bab.total, t.grapple.total, t.ac.normal, t.ac.touch, t.savingThrows.fort.total], ["Cave Stalker", 51, 6, 15, 17, 11, 8]);
  assert.deepEqual(der(a, "Claw").attackBonuses, [10, 10]);
  assert.equal(norm(der(a, "Bite").damageFormula), "1d8+2");
  assert.equal(special(a, "poison").dc, 16);
  assert.equal(t.fastHealing, 2);
  assert.ok(t.immunities.fear);
  assert.match(t.monster.advancement, /13-18/);
});

test("rebuild from stored text and Hero Lab data", async () => {
  const d = { type: "npc", name: "Wolf", items: [], system: { abilities: { str: { value: 13 } }, details: { creatureType: "Animal", biography: "<p><strong>Trip (Ex):</strong> A wolf that hits with a bite attack can attempt to trip the opponent (+1 check modifier) as a free action.</p><p><strong>Full Attack:</strong> Bite +3 melee (1d6+1)</p>" }, attributes: { bab: { value: 1 }, hp: { value: 13, max: 13, formula: "2d8+4" } } } };
  const p = RB.planRebuild(d);
  assert.equal(p.items.length, 1);
  const out = RB.applyPatch(structuredClone(d), p.patch);
  out.items = p.items;
  const a = await prepareActor(out);
  assert.equal(der(a, "Bite").attackBonuses[0], 3);
  assert.equal(special(a, "trip").check, 1);
  assert.equal(RB.planRebuild(out).items.length, 0);

  const hl = { ...structuredClone(d), name: "Beast", flags: { hl: { bootstraps: ["typMagBeas", "wClaw", "wBite", "xImmFire"], fields: { rHitDice: 2 }, evals: ["#applydr[xDamRdMag, 5]"] } } };
  hl.system.details = { biography: "<p>A beast.</p>" };
  const q = RB.planRebuild(hl);
  assert.equal(q.items.length, 2);
  assert.equal(q.found.estimated, 2);
  const b = await prepareActor({ ...RB.applyPatch(structuredClone(hl), q.patch), items: q.items });
  assert.ok(b.system.attributes.energy.immune.fire);
  assert.equal(b.system.attributes.dr[0].amount, 5);
  assert.ok(gmTools.some((g) => /stat block/i.test(g.label)));
});
