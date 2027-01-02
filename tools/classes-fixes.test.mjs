import test from "node:test";
import assert from "node:assert/strict";
import { prepareActor, cls, feat, feature } from "./actor-harness.mjs";
import * as R from "../module/helpers/classes-rules.mjs";
import * as C from "../module/helpers/companion-rules.mjs";
import * as T from "../module/helpers/classes-feature-text.mjs";
import { formAttackItems, formFromMonster, parseNaturalAttacks } from "../module/helpers/classes-forms.mjs";
import { situationalBonus } from "../module/helpers/item-changes.mjs";
import { bonusesFromItem, compactBonuses } from "../module/helpers/item-bonuses.mjs";
import { leadership, turningDestructionMaxHd } from "../module/helpers/phb-rest.mjs";
import { creatureTags, savedDamage } from "../module/helpers/rules-shared.mjs";

const at = (a) => a.system.attributes;
const armor = (armorType) => ({ name: "Armor", type: "armor", system: { equipped: true, armorType, acBonus: 3 } });
const classBuff = (key) => ({ name: key, type: "buff", system: { active: true }, flags: { "cts-dnd-35": { classFeature: key } } });
const state = (classes) => ({ rules: { classes } });
const abil = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
const row = (k, v) => `<tr><td><b>${k}:</b><br/></td><td>${v}<br/></td></tr>`;

const bear = {
  name: "Bear, Brown", type: "npc", img: "bear.svg",
  system: {
    abilities: abil({ str: 27, dex: 13, con: 19, int: 2, wis: 12, cha: 6 }),
    attributes: { hp: { value: 51, max: 51, formula: "6d8+24" }, ac: { naturalArmor: 5 }, bab: { value: 4 }, speed: { land: { base: 40 } }, savingThrows: { fort: { base: 5 }, ref: { base: 5 }, will: { base: 2 } } },
    details: { creatureType: "Animal", biography: `<table>${row("Base Attack/Grapple", "+4/+16")}${row("Full Attack", "2 claws +11 melee (1d8+8) and bite +6 melee (2d6+4)")}</table>` },
    traits: { size: "lg", type: "Animal", reachOverride: 5, senses: { scent: true } },
  },
  items: [
    { name: "Claw", type: "weapon", system: { description: "2 claws +11 melee (1d8+8)", quantity: 2, natural: true, weaponType: "natural", equipped: true } },
    { name: "Bite", type: "weapon", system: { description: "bite +6 melee (2d6+4)", natural: true, weaponType: "natural", secondary: true, equipped: true } },
    feature("Special Abilities", { description: "<p>Improved Grab (Ex), Odd (Su)</p>" }),
  ],
};
const wolf = {
  name: "Wolf", type: "npc",
  system: {
    abilities: abil({ str: 13, dex: 15, con: 15, int: 2, wis: 12, cha: 6 }),
    attributes: { hp: { value: 13, max: 13, formula: "2d8+4" }, ac: { naturalArmor: 2 }, bab: { value: 1 }, speed: { land: { base: 50 } }, savingThrows: { fort: { base: 3 }, ref: { base: 3 }, will: { base: 0 } } },
    details: { creatureType: "Animal", biography: `<table>${row("Base Attack/Grapple", "+1/+2")}${row("Full Attack", "Bite +3 melee (1d6+1)")}</table>` },
    traits: { size: "med", type: "Animal" },
  },
  items: [{ name: "Bite", type: "weapon", system: { description: "Bite +3 melee (1d6+1)", natural: true, weaponType: "natural", equipped: true } }],
};

test("rage progression and effects", async () => {
  assert.deepEqual([1, 4, 20].map((l) => R.rageProfile(l).uses), [1, 2, 6]);
  assert.equal(R.rageProfile(11).ability, 6);
  assert.equal(R.rageProfile(20).will, 4);
  assert.ok(R.rageProfile(17).tireless);
  const sys = { abilities: abil({ str: 16, con: 14 }) };
  const calm = await prepareActor({ system: sys, items: [cls("Barbarian", 14)] });
  const mad = await prepareActor({ system: sys, items: [cls("Barbarian", 14), classBuff("rage")] });
  assert.equal(mad.system.abilities.str.effective, 22);
  assert.equal(at(mad).savingThrows.will.total, at(calm).savingThrows.will.total + 3);
  assert.equal(at(mad).ac.normal, at(calm).ac.normal - 2);
  assert.equal(at(mad).hp.adjustments.rage, 42);
  assert.equal(situationalBonus(mad.system, "will", ["enchantment"]), 4);
  assert.equal(situationalBonus(calm.system, "ref", ["trap"]), 4);
  assert.equal(situationalBonus(calm.system, "dodge", ["trap"]), 4);
  const named = await prepareActor({ items: [cls("Fighter", 5), feature("Rage 3/day")] });
  assert.equal(R.classFeatures(named).rage.pool.max, 3);
});

test("evasion and uncanny dodge", async () => {
  const r = await prepareActor({ items: [cls("Rogue", 4), cls("Barbarian", 2)] });
  assert.ok(at(r).traits.improvedUncannyDodge);
  assert.equal(at(r).traits.uncannyDodgeLevel, 6);
  assert.ok(at(r).traits.evasion);
  assert.equal(savedDamage(r.system, 10, { saved: true }), 0);
  const heavy = await prepareActor({ items: [cls("Rogue", 4), armor("medium")] });
  assert.ok(!at(heavy).traits.evasion);
  assert.ok(at(heavy).traits.uncannyDodge && !at(heavy).traits.improvedUncannyDodge);
  const m = await prepareActor({ items: [cls("Monk", 9)] });
  assert.equal(savedDamage(m.system, 10, { saved: false }), 5);
  const multi = await prepareActor({ items: [cls("Rogue", 6), cls("Barbarian", 3)] });
  assert.equal(at(multi).traits.trapSense, 3);
  const loose = await prepareActor({ items: [feature("Evasion"), feature("Uncanny Dodge")] });
  assert.ok(at(loose).traits.evasion && at(loose).traits.uncannyDodge);
});

test("bardic music", async () => {
  assert.deepEqual([1, 8, 14, 20].map(R.inspireCourageBonus), [1, 2, 3, 4]);
  assert.equal(R.songTargets("fascinate", 7), 3);
  const a = await prepareActor({ items: [cls("Bard", 9)], system: { rules: { used: { bardicMusic: 2 } } } });
  const b = R.classFeatures(a).bard;
  assert.equal(b.pool.left, 7);
  assert.ok(b.songs.some((s) => s.key === "greatness") && !b.songs.some((s) => s.key === "heroics"));
  const ally = await prepareActor({ items: [{ name: "Inspire Courage", type: "buff", system: { active: true, changes: R.songChanges("courage", 8) } }] });
  assert.equal(at(ally).buffAttackBonus, 2);
  assert.equal(situationalBonus(ally.system, "will", ["fear"]), 2);
});

test("turning table", () => {
  const cases = [[0, -4], [1, -3], [3, -3], [4, -2], [9, -1], [12, 0], [13, 1], [16, 2], [21, 3], [22, 4]];
  for (const [c, adj] of cases) {
    assert.equal(R.turningAdjustment(c), adj);
    assert.equal(turningDestructionMaxHd(10, c), 10 + adj);
  }
  const res = R.resolveTurning({ level: 6, check: 10, damage: 8, targets: [{ hd: 2 }, { hd: 5 }, { hd: 4 }, { hd: 5, resistance: 2 }] });
  assert.deepEqual(res.results.map((r) => r.outcome), ["destroyed", "turned", "unaffected", "unaffected"]);
  assert.equal(R.turnResistanceFrom("+2 turn resistance"), 2);
});

test("wild shape", async () => {
  const form = formFromMonster(bear);
  assert.ok(!R.wildShapeAllowed(R.wildShapeProfile(7), form));
  assert.ok(R.wildShapeAllowed(R.wildShapeProfile(8), form));
  assert.deepEqual(form.abilities, ["Improved Grab (Ex)"]);
  assert.equal(parseNaturalAttacks("2 hooves +6 melee (1d6+4) and bite +1 melee (1d4+2)")[0].name, "Hoof");
  const a = await prepareActor({ system: state({ wildShape: form }), items: [cls("Druid", 8), ...formAttackItems(form)] });
  assert.equal(a.system.abilities.str.effective, 27);
  assert.equal(a.system.traits.effectiveSize, "lg");
  assert.equal(a.system.traits.size, "med");
  assert.equal(at(a).ac.normal, 15);
  assert.equal(at(a).speed.land.total, 40);
  assert.deepEqual(a.items[1].system.derived.attackBonuses, [13, 13]);
  assert.equal(a.items[1].system.derived.damageFormula, "1d8 + 8");
  assert.equal(a.items[2].system.derived.attackBonuses[0], 8);
  assert.ok(a.system.traits.senses.scent);
  const rebuilt = formFromMonster({ ...bear, items: [{ name: "Claw", type: "weapon", system: { natural: true, damageFormula: "1d8", rules: { monsters: { count: 2, strMode: "full", routines: [0], riders: [{ text: "grab" }] } } } }] });
  assert.deepEqual([rebuilt.attacks[0].count, rebuilt.attacks[0].dice, rebuilt.attacks[0].rider], [2, "1d8", "grab"]);
});

test("druid passives", async () => {
  const a = await prepareActor({ items: [cls("Druid", 9)], system: { traits: { difficultTerrain: true } } });
  assert.equal(a.system.skills.sur.total, 2);
  assert.equal(at(a).speed.land.total, 30);
  assert.ok(at(a).immunities.poison);
  assert.equal(situationalBonus(a.system, "will", ["fey"]), 4);
});

test("monk features", async () => {
  const a = await prepareActor({ items: [cls("Monk", 16)] });
  const { collectAvailableAttacks } = await import("../module/helpers/combat-resolution.mjs");
  const fist = collectAvailableAttacks(a).find((x) => x.isUnarmedFallback);
  assert.deepEqual(fist.derived.bypass, ["magic", "lawful", "adamantine"]);
  assert.equal(at(a).sr.value, 26);
  assert.ok(at(a).immunities.disease && at(a).immunities.poison);
  const m = R.classFeatures(a).monk;
  assert.equal(m.wholeness.max, 32);
  assert.equal(m.palm.dc, 18);
  assert.equal(R.slowFallDice(100, m.slowFall), 2);
  assert.equal(R.slowFallDice(500, R.slowFallFeet(20)), 0);
});

test("paladin features", async () => {
  const a = await prepareActor({ items: [cls("Paladin", 10)], system: { abilities: abil({ cha: 16 }), ...state({ smiteArmed: true }) } });
  const p = R.classFeatures(a).paladin;
  assert.equal(p.smite.max, 3);
  assert.equal(p.layOnHands.max, 30);
  assert.equal(p.removeDisease.max, 2);
  assert.ok(at(a).immunities.fear);
  assert.equal(situationalBonus(a.system, "meleeDamage", ["evil"]), 10);
  assert.equal(at(a).turning.level, 7);
  assert.equal(R.weeklyRestPatch(state({ weekly: { x: 1, days: 6 } })).reset, true);
});

test("ranger features", async () => {
  const st = state({ favoredEnemies: [{ key: "humanoid-orc", bonus: 4 }, { key: "outsider-evil", bonus: 2 }], combatStyle: "twf", favoredFocus: "humanoid-orc" });
  const a = await prepareActor({ items: [cls("Ranger", 6)], system: st });
  const tags = (creatureType, creatureSubtype, alignment) => creatureTags({ system: { details: { creatureType, creatureSubtype, alignment } } });
  assert.equal(situationalBonus(a.system, "damage", tags("Humanoid", "Orc")), 4);
  assert.equal(situationalBonus(a.system, "damage", tags("Humanoid", "Elf")), 0);
  assert.equal(situationalBonus(a.system, "damage", tags("Outsider", "Evil", "CE")), 2);
  assert.equal(situationalBonus(a.system, "damage", tags("Humanoid", "Human", "CE")), 0);
  assert.equal(a.system.skills.spt.total, 4);
  assert.ok(at(a).featProfile.twf && at(a).featProfile.itwf);
  assert.equal(R.classFeatures(a).companionLevel, 3);
  const heavy = await prepareActor({ items: [cls("Ranger", 6), armor("heavy")], system: st });
  assert.ok(!at(heavy).featProfile.twf);
  assert.equal(R.parseFavoredEnemy("humanoids (orcs)").key, "humanoid-orc");
});

test("rogue special abilities", async () => {
  const a = await prepareActor({ items: [cls("Rogue", 13)], system: { ...state({ rogueSpecials: ["improvedEvasion", "skillMastery"], skillMastery: ["hid"] }), attributes: { combat: { distracted: true } } } });
  assert.ok(at(a).traits.improvedEvasion);
  assert.equal(R.classFeatures(a).rogue.slots, 2);
  assert.equal(a.system.skills.hid.take10, 10);
});

test("companions", async () => {
  assert.equal(C.animalCompanionAdvancement(9).hd, 6);
  assert.equal(C.animalCompanionAdvancement(20).tricks, 7);
  assert.equal(C.mountAdvancement(15).sr, 20);
  assert.equal(C.familiarAdvancement(11).int, 11);
  const master = { level: 9, name: "M", id: "m", uuid: "Actor.m", hp: 40, bab: 6, hd: 9, cha: 2, saves: { fort: 6, ref: 3, will: 6 }, skills: { con: 5 } };
  const data = C.buildCompanionData(wolf, { kind: "animal", master });
  const w = await prepareActor(data);
  assert.equal(at(w).hitDice, 8);
  assert.equal(at(w).bab.total, 6);
  assert.equal(at(w).savingThrows.fort.baseUsed, 6);
  assert.equal(w.system.abilities.str.effective, 16);
  assert.ok(at(w).traits.evasion);
  // Printed +3 grows by 5 BAB and 2 Str, keeping the +1 built into the stat block.
  assert.deepEqual(w.items[0].system.derived.attackBonuses, [10, 5]);
  assert.equal(at(w).ac.normal, 22);
  const up = C.companionUpdate(data.system, { ...master, level: 12 });
  assert.equal(up.patch["system.attributes.ac.naturalArmor"], 10);

  const fam = await prepareActor(C.buildCompanionData(wolf, { kind: "familiar", master: { ...master, level: 11 }, key: "toad" }));
  assert.equal(at(fam).hp.max, 20);
  assert.equal(at(fam).bab.total, 6);
  assert.equal(at(fam).sr.value, 16);
  assert.ok(at(fam).traits.improvedEvasion);
  const wiz = await prepareActor({ items: [cls("Wizard", 3)], system: state({ companions: { familiar: { id: "x", key: "toad" } } }) });
  assert.equal(at(wiz).hp.adjustments.changes, 3);
  assert.equal(wiz.system.skills.lis.total, 2);
  const mount = await prepareActor(C.buildCompanionData(wolf, { kind: "mount", master }));
  assert.equal(at(mount).speed.land.total, 60);
  for (const kind of ["animal", "mount", "familiar"]) {
    const st = C.companionStats(kind, data.system.rules.classes.companion.base, { ...master, level: 20 });
    assert.deepEqual(compactBonuses(bonusesFromItem(C.companionFeatureItem(kind, st, master))), {}, kind);
  }
  assert.equal(at(mount).savingThrows.will.baseUsed, 6);
});

test("feature summaries", () => {
  const item = feature("Rage 1/day", { description: "<p>Granted by Barbarian at class level 1.</p>", classSource: "Barbarian" });
  assert.match(T.stubReplacement(item), /\+4 Strength/);
  assert.equal(T.stubReplacement(feature("Rage", { description: "<p>Granted by Homebrewer at class level 1.</p>" })), "");
  for (const [name, text] of T.allFeatureSummaries()) {
    assert.deepEqual(compactBonuses(bonusesFromItem(feature(name, { description: `<p>${text}</p>` }))), {}, name);
  }
});

test("leadership", () => {
  assert.equal(leadership(15).cohortLevel, 10);
  assert.deepEqual(leadership(15).followerBands, [20, 2, 1]);
  assert.equal(R.leadershipSummary({ level: 10, cha: 5 }).cohortLevel, 8);
});

/* ---------- Runtime smoke tests ---------- */

async function runtime() {
  await prepareActor();
  const world = new Map();
  const cards = [];
  const warnings = [];
  let answers = {};
  class Roll {
    constructor(f) { this.f = String(f); }
    async evaluate() {
      this.dice = [{ total: 15 }];
      const expr = this.f.replace(/(\d*)d(\d+)/g, (_, c, s) => String((Number(c) || 1) * (s === "20" ? 15 : Math.ceil(s / 2))));
      this.total = Math.floor(Function(`return ${expr}`)());
      return this;
    }
  }
  foundry.dice = { Roll };
  foundry.documents = { ChatMessage: { getSpeaker: () => ({}), getWhisperRecipients: () => [], create: async (d) => { cards.push(d.content); return d; } } };
  foundry.applications.api.DialogV2 = {
    confirm: async () => true,
    wait: async ({ content, buttons }) => {
      const elements = {};
      for (const m of content.matchAll(/<input type="(\w+)" name="([^"]+)"(?: value="([^"]*)")?( checked)?/g)) elements[m[2]] = { value: answers[m[2]] ?? m[3], checked: answers[m[2]] ?? Boolean(m[4]) };
      for (const m of content.matchAll(/<select name="([^"]+)">([\s\S]*?)<\/select>/g)) {
        const sel = /value="([^"]*)" selected/.exec(m[2]) || /value="([^"]*)"/.exec(m[2]);
        elements[m[1]] = { value: answers[m[1]] ?? sel?.[1] };
      }
      return buttons[0].callback(null, { form: { elements } });
    },
  };
  globalThis.ui = { notifications: { warn: (m) => warnings.push(m), info() {}, error: (m) => warnings.push(m) } };
  globalThis.fromUuid = async (u) => world.get(u) || null;
  game.actors = world;
  let seq = 0;
  const live = async (data, id = `a${++seq}`) => {
    const src = structuredClone({ type: "character", name: id, system: {}, items: [], flags: {}, ...data });
    src.items.forEach((i) => (i._id ??= `i${++seq}`));
    const actor = { id, uuid: id, isOwner: true, documentName: "Actor", _src: src };
    const refresh = async () => {
      const p = await prepareActor(src);
      Object.assign(actor, { type: p.type, name: p.name, system: p.system, items: p.items, flags: p.flags, _source: src, ctsAttackContext: p.ctsAttackContext });
      for (const i of actor.items) {
        i.parent = i.actor = actor;
        i.update = (patch) => actor.updateEmbeddedDocuments("Item", [{ _id: i.id, ...patch }]);
        i.delete = () => actor.deleteEmbeddedDocuments("Item", [i.id]);
      }
    };
    const apply = (o, patch) => { for (const [k, v] of Object.entries(patch)) foundry.utils.setProperty(o, k, structuredClone(v)); };
    actor.getFlag = (s, k) => src.flags[s]?.[k];
    actor.update = async (patch) => { apply(src, patch); await refresh(); return actor; };
    actor.createEmbeddedDocuments = async (_, list) => { src.items.push(...list.map((i) => ({ _id: `i${++seq}`, ...structuredClone(i) }))); await refresh(); return []; };
    actor.updateEmbeddedDocuments = async (_, list) => { for (const { _id, ...p } of list) apply(src.items.find((i) => i._id === _id), p); await refresh(); };
    actor.deleteEmbeddedDocuments = async (_, ids) => { src.items = src.items.filter((i) => !ids.includes(i._id)); await refresh(); };
    actor.toObject = () => structuredClone(src);
    await refresh();
    world.set(id, actor);
    return actor;
  };
  globalThis.Actor.create = (d) => live(d);
  game.folders = [{ type: "Actor", name: "Companions", id: "f" }];
  const docs = [bear, wolf].map((d) => ({ ...d, _id: d.name, uuid: `pack.${d.name}`, toObject: () => structuredClone(d) }));
  for (const d of docs) world.set(d.uuid, d);
  game.packs = [{ collection: "cts-dnd-35.srd-monsters", documentName: "Actor", getIndex: async () => docs, getDocument: async (id) => docs.find((d) => d._id === id) }];
  world.fromCompendium = (d) => d.toObject();
  return {
    live, cards, warnings,
    answer: (o) => (answers = o),
    target: (...list) => (game.user.targets = new Set(list.map((actor) => ({ actor })))),
    last: () => cards.at(-1) || "",
  };
}

test("runtime actions", async () => {
  const rt = await runtime();
  const A = await import("../module/utils/classes-actions.mjs");
  const { buildPanels } = await import("../module/utils/classes-panels.mjs");
  const H = await import("../module/hooks/ext/classes-hooks.mjs");
  H.register();
  rt.target();
  const hp = { attributes: { hp: { value: 20, max: 60 } } };
  const foe = await rt.live({ type: "npc", name: "Orc", system: { details: { creatureType: "Humanoid", creatureSubtype: "Orc", alignment: "CE" }, attributes: { hp: { value: 500, max: 500, formula: "2d8" } } } });
  const zombie = await rt.live({ type: "npc", name: "Zombie", system: { details: { creatureType: "Undead" }, attributes: { hp: { value: 50, max: 50, formula: "2d12" } } } });

  const barb = await rt.live({ system: hp, items: [cls("Barbarian", 1)] });
  await A.startRage(barb);
  assert.equal(barb.system.abilities.str.effective, 14);
  await A.endRage(barb);
  await A.afterRage(barb, true);
  assert.ok(barb.system.details.status.conditions.fatigued);
  await A.startRage(barb);
  assert.match(rt.warnings.pop(), /No rage/);

  const cleric = await rt.live({ system: { attributes: { turning: { expended: 2 } } }, items: [cls("Cleric", 5)] });
  rt.target(zombie);
  await A.turnUndead(cleric);
  assert.match(rt.last(), /destroyed/);
  const before = rt.cards.length;
  await A.turnUndead(cleric);
  assert.equal(rt.cards.length, before);

  const bard = await rt.live({ system: { ...hp, abilities: abil({ cha: 20 }) }, items: [cls("Bard", 18)] });
  rt.target(foe);
  for (const s of ["courage", "competence", "greatness", "heroics", "countersong", "freedom", "fascinate"]) await A.performSong(bard, s);
  assert.equal(bard.system.rules.used.bardicMusic, 7);
  assert.ok(foe.system.details.status.conditions.fascinated);
  await A.performSong(bard, "suggestion");
  await A.endSong(bard);
  assert.ok(!foe.system.details.status.conditions.fascinated);
  await A.bardicKnowledge(bard);

  const druid = await rt.live({ system: hp, items: [cls("Druid", 9), armor("light")] });
  rt.answer({ uuid: "pack.Bear, Brown" });
  await A.wildShape(druid);
  rt.answer({});
  assert.equal(druid.system.abilities.str.effective, 27);
  assert.equal(at(druid).hp.value, 29);
  assert.equal(druid.items.filter((i) => i.type === "weapon").length, 2);
  await A.revertForm(druid);
  assert.equal(druid.items.length, 2);
  assert.ok(druid.items[1].system.equipped);
  await A.createCompanion(druid, "animal");
  const comp = A.linkedCompanion(druid, "animal");
  assert.equal(at(comp).hitDice, 8);
  await druid.items[0].update({ "system.level": 12 });
  assert.ok(A.companionStale(druid, "animal"));
  await A.updateCompanion(druid, "animal");
  assert.equal(at(comp).hitDice, 10);
  await A.wildEmpathy(druid);

  const monk = await rt.live({ system: hp, items: [cls("Monk", 19)] });
  await A.wholeness(monk);
  assert.equal(at(monk).hp.value, 58);
  rt.target(foe);
  await A.quiveringPalm(monk);
  assert.equal(monk.system.rules.classes.palm.uuid, foe.uuid);
  await A.triggerPalm(monk);
  await A.emptyBody(monk);
  assert.ok(at(monk).traits.ethereal);
  await A.emptyBody(monk);
  assert.equal(monk.system.rules.used.emptyBody, 1);
  await A.abundantStep(monk);

  const pal = await rt.live({ system: { ...hp, abilities: abil({ cha: 16 }) }, items: [cls("Paladin", 10)] });
  await A.smiteEvil(pal);
  assert.match(rt.last(), /\+10 damage/);
  rt.target();
  await A.layOnHands(pal);
  assert.equal(at(pal).hp.value, 50);
  rt.target(zombie);
  await A.layOnHands(pal, true);
  await A.removeDisease(pal);
  await A.detectEvil(pal);
  await A.createCompanion(pal, "mount", { name: "Wolf", adjust: 0 });
  assert.ok(A.linkedCompanion(pal, "mount"));

  const ranger = await rt.live({ system: hp, items: [cls("Ranger", 5)] });
  rt.answer({ e0: "undead", b0: 4, e1: "dragon", style: "archery" });
  await A.chooseFavoredEnemies(ranger);
  await A.chooseCombatStyle(ranger);
  assert.ok(at(ranger).featProfile.rapidShot);
  assert.equal(R.classFeatures(ranger).ranger.enemies[0].bonus, 4);

  const rogue = await rt.live({ system: hp, items: [cls("Rogue", 19), feat("Leadership")] });
  rt.answer({ s0: "cripplingStrike", s1: "defensiveRoll", s2: "opportunist", s3: "skillMastery" });
  await A.chooseRogueSpecials(rogue);
  await A.onAttackResolved({ attacker: rogue, target: foe, hit: true, damage: 5, derived: { sneakDamageFormula: "5d6" }, attack: { mode: {} } });
  assert.equal(foe.system.abilities.str.damage, 2);
  await A.defensiveRoll(rogue, 10);
  assert.equal(at(rogue).hp.value, 25);
  await A.opportunist(rogue, foe);
  await A.editLeadership(rogue);

  const wiz = await rt.live({ system: hp, items: [cls("Wizard", 13)] });
  await A.createCompanion(wiz, "familiar", { name: "Wolf", key: "rat" });
  assert.equal(at(wiz).savingThrows.fort.total, 6);

  for (const a of [barb, cleric, bard, druid, comp, monk, pal, ranger, rogue, wiz]) assert.ok(buildPanels(a).length, a.name);
  assert.equal(buildPanels(wiz)[0].classId, wiz.items[0].id);
  assert.equal(buildPanels(await rt.live({ items: [cls("Fighter", 3)] })).length, 0);
  assert.ok(await H.useFeatureItem(await (async () => { await barb.createEmbeddedDocuments("Item", [feature("Rage 1/day")]); return barb.items.at(-1); })(), barb));
});
