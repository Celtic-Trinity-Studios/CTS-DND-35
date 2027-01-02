import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cls, feat, loadActorClass, prepareActor } from "./actor-harness.mjs";
import { transform as buildClass } from "./pack-builders/classes.mjs";
import { CTSDND35 } from "../module/helpers/config.mjs";
import { getAbilityPointsForLevel } from "../module/helpers/level-zero.mjs";
import { xpRequiredForLevel } from "../module/helpers/open-rules.mjs";
import { preparationForClass } from "../module/helpers/table-combat.mjs";
import { evaluateClassAvailability, getKnownFeatNames, getSpellcastingProgression } from "../module/helpers/progression-rules.mjs";
import { getPowerPickAllowance, maxSpellLevelForClass, resolveSpellLevelForClass } from "../module/helpers/spell-list.mjs";
import * as casting from "../module/helpers/progression-casting.mjs";
import * as adv from "../module/helpers/progression-advancement.mjs";
import * as edit from "../module/helpers/progression-edit.mjs";
import * as wiz from "../module/helpers/progression-wizard.mjs";

await loadActorClass();

/* ------------------------------------------------------------ real SRD data */

async function readPack(name) {
  const dir = fileURLToPath(new URL(`../packs/${name}`, import.meta.url));
  try {
    const { ClassicLevel } = await import("classic-level");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cts-prog-"));
    try {
      fs.cpSync(dir, tmp, { recursive: true });
      const cur = path.join(tmp, "CURRENT");
      fs.writeFileSync(cur, `${fs.readFileSync(cur, "utf8").trim()}\n`);
      fs.rmSync(path.join(tmp, "LOCK"), { force: true });
      const db = new ClassicLevel(tmp, { valueEncoding: "json" });
      const docs = [];
      for await (const [k, v] of db.iterator()) if (k.startsWith("!items!")) docs.push(v);
      await db.close();
      return docs;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  } catch {
    const dump = path.join(os.tmpdir(), "cts-fix", "packs", `${name}.json`);
    return fs.existsSync(dump) ? JSON.parse(fs.readFileSync(dump, "utf8")) : [];
  }
}

const [CLASSES, SPELLS, POWERS, FEATS] = await Promise.all(["srd-classes", "srd-spells", "srd-powers", "srd-feats"].map(readPack));
const real = { skip: CLASSES.length ? false : "srd-classes pack unavailable" };
const find = (list, name) => {
  const doc = list.find((d) => d.name === name);
  assert.ok(doc, `${name} exists`);
  return structuredClone(doc);
};
const C = (name, level) => { const d = find(CLASSES, name); d.system.level = level; return d; };
const abilities = (v = 16) => Object.fromEntries(adv.ABILITY_KEYS.map((k) => [k, { value: v }]));
const hero = (items, system = {}) => prepareActor({ items, system: { abilities: abilities(), ...system } });
const row = (a, key) => a.system.spellcasting.summary.find((r) => r.key === key);
const slots = (r, lvl) => r.perDay.find((s) => s.level === lvl)?.base ?? 0;
const apply = (system, patch) => {
  for (const [k, v] of Object.entries(patch)) {
    const p = k.replace(/^system\./, "");
    const del = p.match(/^(.*)\.-=(.+)$/);
    if (del) delete foundry.utils.getProperty(system, del[1])?.[del[2]];
    else foundry.utils.setProperty(system, p, v);
  }
  return system;
};

/* ------------------------------------------------------------ rules */

test("ability increases come every fourth level", () => {
  assert.deepEqual(getAbilityPointsForLevel(4), { budget: 1, maxPerStat: 1, tradable: false });
  assert.equal(getAbilityPointsForLevel(5).budget, 0);
  assert.equal(getAbilityPointsForLevel(24).budget, 1);
  assert.equal(getAbilityPointsForLevel(4, { isLevel0Origin: true }).tradable, true);
  assert.equal(adv.abilityIncreasesByLevel(11), 2);
  assert.deepEqual(adv.clampAbilityIncreases({ str: 3, dex: 2 }, 4), { str: 3, dex: 1 });
});

test("feat slots add up and repeatable feats are recognized", () => {
  assert.equal(adv.levelUpFeatSlots({ general: true, features: [{ name: "Bonus feat", level: 6 }] }), 2);
  assert.equal(adv.levelUpFeatSlots({ features: [{ name: "Bonus Feat", level: 2 }, { name: "Bonus feat", level: 2 }] }), 1);
  assert.equal(adv.levelUpFeatSlots({ features: [{ name: "Bonus fighter feat", level: 2 }] }), 1);
  assert.ok(adv.isRepeatableFeat("Toughness"));
  assert.ok(!adv.isRepeatableFeat("Dodge"));
  assert.ok(adv.isRepeatableFeat({ name: "Extra Grit", description: "<p>Special: You can gain this feat multiple times.</p>" }));
  assert.ok(!adv.isRepeatableFeat({ name: "Odd", description: "You cannot take this feat multiple times." }));
});

test("prestige classes advance the chosen caster", real, async () => {
  const a = await hero([C("Wizard", 5), C("Fighter", 1), C("Eldritch Knight", 4)]);
  assert.equal(a.system.spellcasting.summary.length, 1);
  const w = row(a, "wizard");
  assert.equal(w.casterLevel, 8);
  assert.equal(w.classLevel, 5);
  assert.equal(w.effectiveLevel, 8);
  assert.equal(slots(w, 4), 2);

  const items = [C("Wizard", 5), C("Cleric", 4), C("Loremaster", 3)];
  assert.equal(row(await hero(items), "wizard").casterLevel, 8);
  const chosen = await hero(items, { rules: { progression: { advance: { loremaster: { targets: { t0: "cleric" } } } } } });
  assert.equal(row(chosen, "wizard").casterLevel, 5);
  assert.equal(row(chosen, "cleric").casterLevel, 7);

  const mt = await hero([C("Sorcerer", 4), C("Cleric", 3), C("Mystic Theurge", 2)]);
  assert.equal(row(mt, "sorcerer").casterLevel, 6);
  assert.equal(row(mt, "sorcerer").spellsKnown[3], 1);
  assert.equal(row(mt, "cleric").casterLevel, 5);

  const h = row(await hero([C("Cleric", 13), C("Hierophant", 2)]), "cleric");
  assert.equal(h.casterLevel, 15);
  assert.equal(h.effectiveLevel, 13);

  const dd = row(await hero([C("Sorcerer", 5), C("Dragon Disciple", 2)]), "sorcerer");
  assert.equal(dd.casterLevel, 5);
  assert.equal(slots(dd, 2), 6);
});

test("rows stored by older wizards are upgraded", real, async () => {
  const old = { className: "Wizard", type: "arcane", ability: "int", classLevel: 5, casterLevel: 5, spellsPerDay: C("Wizard", 5).system.spellcasting.progression[5].spellsPerDay, spellsKnown: {} };
  const stale = { className: "Eldritch Knight", type: "arcane", ability: "", classLevel: 4, casterLevel: 4, spellsPerDay: {}, spellsKnown: {} };
  const a = await hero([C("Wizard", 5), C("Eldritch Knight", 4)], { spellcasting: { classes: { wizard: old, "eldritch-knight": stale } } });
  assert.deepEqual(a.system.spellcasting.summary.map((r) => [r.key, r.casterLevel]), [["wizard", 8]]);
  assert.equal(slots(row(a, "wizard"), 4), 2);
  assert.equal(a.system.spellcasting.classes.wizard.casterLevel, 5, "stored data untouched");

  const custom = await hero([C("Wizard", 5)], { spellcasting: { classes: { wizard: { ...old, casterLevel: 9 } } } });
  assert.equal(row(custom, "wizard").casterLevel, 9);
});

test("imported advancement text is parsed", () => {
  const table = `<table><tr><th>Level</th><th>Spells per Day</th></tr><tr><td>1st</td><td>—</td></tr><tr><td>2nd</td><td>+1 level of existing divine spellcasting class</td></tr><tr><td>3rd</td><td>+1 level of existing divine spellcasting class</td></tr></table>`;
  const p = casting.classCastingProfile(cls("Sun Warden", 3, { classType: "prestige", description: table, spellcasting: { type: "divine" } }));
  assert.deepEqual(p.tracks, [{ kind: "divine", mode: "full", levels: [2, 3] }]);
  assert.equal(p.ownCaster, false);
  const prose = casting.classCastingProfile(cls("Mind Adept", 2, { classType: "prestige", description: "<p>At every other level, you gain additional power points per day and access to new powers as if you had also gained a level in whatever manifesting class you belonged to.</p>" }));
  assert.equal(prose.tracks[0].kind, "psionic");
  assert.deepEqual(prose.tracks[0].levels, [2, 4, 6, 8, 10]);

  const bare = [cls("Wizard", 5, { spellcasting: { type: "arcane" } }), cls("Mystery Sage", 3, { classType: "prestige" })];
  const plan = casting.buildCastingPlan(bare, {}, { advance: { "mystery-sage": { mode: "from2" } } });
  assert.equal(plan.byKey.wizard.casterLevel, 7);
});

test("sheet editors change caster level and advancement", real, async () => {
  const items = [C("Wizard", 5), C("Cleric", 4), C("Loremaster", 3)];
  const system = { abilities: abilities(), rules: { progression: { advance: { loremaster: { targets: { t0: "wizard" }, byLevel: { t0: { l1: "wizard" } } } } } } };
  let a = await prepareActor({ items, system });
  const a1 = a.ctsCastingPlan.advancers[0];
  assert.ok(edit.advanceFields(a1).some((f) => f.name === "t0"));
  apply(system, edit.advancePatch(a1, { mode: "auto", t0: "cleric" }));
  apply(system, edit.casterPatch(a.ctsCastingPlan.byKey.wizard, { casterLevel: 0, clBonus: 2, extraLevels: 1, ability: "", preparation: "spontaneous" }));
  a = await prepareActor({ items, system });
  assert.equal(row(a, "cleric").casterLevel, 7);
  assert.equal(row(a, "wizard").casterLevel, 8);
  assert.equal(row(a, "wizard").preparation, "spontaneous");
  apply(system, edit.casterPatch(a.ctsCastingPlan.byKey.wizard, { casterLevel: 12 }));
  assert.equal(row(await prepareActor({ items, system }), "wizard").casterLevel, 12);
});

test("paladins and rangers cast at half level", real, async () => {
  assert.equal(getSpellcastingProgression(C("Paladin", 1).system, "Paladin", 8).data.casterLevel, 4);
  assert.equal(row(await hero([C("Ranger", 9)]), "ranger").casterLevel, 4);
  assert.equal(row(await hero([C("Paladin", 3)]), "paladin")?.casterLevel ?? 0, 0);
  const stored = { className: "Paladin", type: "divine", ability: "wis", classLevel: 8, casterLevel: 8, spellsPerDay: { 1: 1, 2: 0 } };
  assert.equal(row(await hero([C("Paladin", 8)], { spellcasting: { classes: { paladin: stored } } }), "paladin").casterLevel, 4);
  assert.equal(row(await hero([C("Paladin", 8), C("Loremaster", 2)]), "paladin").casterLevel, 6);
});

test("preparation mode is inferred", real, async () => {
  assert.equal(preparationForClass("Adept", "divine"), "prepared");
  assert.equal(preparationForClass("Assassin", "arcane"), "spontaneous");
  assert.equal(preparationForClass("Blackguard", "divine"), "prepared");
  assert.equal(preparationForClass("Hexblade", "arcane"), "spontaneous");
  assert.equal(preparationForClass("Psion", "psionic"), "");
  assert.equal(row(await hero([C("Assassin", 2)]), "assassin").preparation, "spontaneous");
  const table = { 1: { spellsPerDay: { 0: 3, 1: 1 } } };
  const prep = (extra, flags) => casting.classCastingProfile({ ...cls("Starcaller", 1, { spellcasting: { type: "arcane", progression: table }, ...extra }), flags }).preparation;
  assert.equal(prep({ description: "<p>A starcaller prepares and casts spells the way a wizard does.</p>" }), "prepared");
  assert.equal(prep({ description: "<p>A starcaller can cast any spell she knows without preparing it ahead of time.</p>" }), "spontaneous");
  assert.equal(prep({}, { mod: { tags: [{ g: "CasterType", t: "Memorized" }] } }), "prepared");
  assert.equal(prep({}), "spontaneous");
});

test("psionic classes use their ability and pool", real, async () => {
  for (const [name, ab] of [["Psion", "int"], ["Psychic Warrior", "wis"], ["Wilder", "cha"]]) {
    assert.equal((await hero([C(name, 1)])).system.spellcasting.summary[0].ability, ab);
  }
  const a = await hero([C("Psion", 5)]);
  assert.equal(a.system.spellcasting.powerPoints, 25 + 7);
  assert.equal(a.system.spellcasting.powerPointsCurrent, 32);
  assert.equal(row(a, "psion").powersKnown, 11);
  assert.equal(row(a, "psion").maxPowerLevel, 3);

  const u = await hero([C("Psion", 5), C("Psion Uncarnate", 3)]);
  assert.equal(u.system.spellcasting.summary.length, 1);
  assert.equal(row(u, "psion").manifesterLevel, 7);
  assert.equal(u.system.spellcasting.powerPoints, 46 + 10);

  const f = await hero([C("Monk", 6), C("Psionic Fist", 3), feat("Wild Talent")]);
  assert.equal(row(f, "psionic-fist").powerPointsBase, 6);
  assert.equal(f.system.spellcasting.powerPoints, 6 + 4 + 2);

  const spent = await hero([C("Psion", 5)], { spellcasting: { powerPointsCurrent: 4 } });
  assert.equal(spent.system.spellcasting.powerPointsCurrent, 4);
});

test("power picks respect the manifester's level", real, () => {
  const psion = C("Psion", 1);
  assert.equal(maxSpellLevelForClass(psion.system, 1, "Psion"), 1);
  assert.equal(maxSpellLevelForClass(psion.system, 5, "Psion"), 3);
  assert.deepEqual(getPowerPickAllowance(psion, 4, 5), { picks: 2, maxLevel: 3 });
  assert.equal(resolveSpellLevelForClass(find(POWERS, "Vigor"), psion), 1);
  assert.equal(resolveSpellLevelForClass(find(POWERS, "Minor Creation, Psionic"), psion), 1);
  assert.equal(resolveSpellLevelForClass(find(POWERS, "Minor Creation, Psionic"), C("Wilder", 1)), null);
  assert.equal(resolveSpellLevelForClass(find(SPELLS, "Magic Missile"), psion), null);
});

test("XP penalty ignores prestige classes and epic XP is standard", real, async () => {
  assert.equal((await hero([C("Wizard", 10), C("Loremaster", 2)])).system.details.xpPenalty.percent, 0);
  assert.equal((await hero([C("Wizard", 10), C("Fighter", 2)])).system.details.xpPenalty.percent, 20);
  assert.equal(xpRequiredForLevel(21), 210000);
  assert.equal(xpRequiredForLevel(22), 231000);
  assert.equal(xpRequiredForLevel(30), 435000);
});

test("epic attack and save bonuses", real, async () => {
  assert.deepEqual(adv.epicBonuses(21), { levels: 1, attack: 1, save: 0 });
  assert.deepEqual(adv.epicBonuses(24), { levels: 4, attack: 2, save: 2 });
  const sword = { name: "Longsword", type: "weapon", system: { equipped: true, damage: "1d8", weaponType: "melee" } };
  const a = await prepareActor({ items: [C("Fighter", 23), sword] });
  assert.equal(a.system.attributes.bab.total, 20);
  assert.deepEqual(a.items[1].system.derived.attackBonuses, [22, 17, 12, 7]);
  assert.equal(a.system.attributes.savingThrows.fort.baseUsed, 13);
  assert.equal(a.system.attributes.grapple.total, 22);

  const m = await prepareActor({ items: [C("Fighter", 15), C("Rogue", 10)] });
  assert.equal(m.system.attributes.bab.total, 18);
  assert.equal(m.system.attributes.bab.epic, 3);
  const off = await prepareActor({ items: [C("Fighter", 15), C("Rogue", 10)], system: { rules: { progression: { epic: { off: true } } } } });
  assert.equal(off.system.attributes.bab.total, 22);
  assert.equal(off.system.attributes.bab.epic, 0);
});

test("racial Hit Dice grant saves and hit points", real, async () => {
  const details = { race: "Minotaur", racialHd: 6 };
  const a = await prepareActor({ items: [C("Fighter", 1)], system: { details } });
  const s = a.system.attributes.savingThrows;
  assert.deepEqual([s.fort.baseUsed, s.ref.baseUsed, s.will.baseUsed], [4, 5, 5]);
  const r = a.system.attributes.progression.racial;
  assert.equal(r.hp, 30);
  assert.equal(edit.racialHpPatch({ max: 10, value: 8 }, 0, r.hp)["system.attributes.hp.value"], 38);

  const manual = { savingThrows: { fort: { bonus: 2 }, ref: { bonus: 5 }, will: { bonus: 5 } } };
  const b = await prepareActor({ items: [C("Fighter", 1)], system: { details, attributes: manual } });
  assert.equal(b.system.attributes.savingThrows.ref.baseUsed, 0);
  assert.equal(b.system.attributes.progression.racial.manual, true);

  const g = adv.racialHitDiceProfile({ hd: 4, creatureType: "Giant" });
  assert.deepEqual(g.saves, { fort: 4, ref: 1, will: 1 });
  const sys = apply({ details }, edit.racialPatch({ saves: "on", fort: true, hitDie: 10 }));
  const c = await prepareActor({ items: [C("Fighter", 1)], system: sys });
  assert.equal(c.system.attributes.savingThrows.fort.baseUsed, 7);
  assert.equal(c.system.attributes.progression.racial.hp, 36);
});

const check = (actor, name) => evaluateClassAvailability({
  requirements: find(CLASSES, name).system.requirements, actor, knownFeatNames: getKnownFeatNames(actor), skillCatalog: CTSDND35.skills,
});
const build = (items, skills = {}, details = {}) => hero(items, {
  details: { race: "Human", alignment: "tn", languages: ["Common", "Draconic"], ...details },
  skills: Object.fromEntries(Object.entries(skills).map(([k, ranks]) => [k, { ranks }])),
});

test("prestige prerequisites are evaluated", real, async () => {
  assert.equal(check(await build([C("Fighter", 1), C("Wizard", 5)]), "Eldritch Knight").ok, true);
  assert.equal(check(await build([C("Wizard", 6)]), "Eldritch Knight").ok, false);
  assert.equal(check(await build([C("Fighter", 2), C("Wizard", 4)]), "Eldritch Knight").ok, false);

  const lore = [C("Wizard", 7), find(FEATS, "Scribe Scroll"), find(FEATS, "Extend Spell"), find(FEATS, "Empower Spell"), feat("Skill Focus (Knowledge [Arcana])")];
  const res = check(await build(lore, { kar: 10, khi: 10 }), "Loremaster");
  assert.deepEqual(res.reasons, []);
  assert.equal(res.warnings.length, 1);
  assert.equal(check(await build(lore, { kar: 10 }), "Loremaster").ok, false);
  assert.equal(check(await build(lore.filter((i) => i.name !== "Empower Spell"), { kar: 10, khi: 10 }), "Loremaster").ok, false);

  const dd = check(await build([C("Sorcerer", 5)], { kar: 8 }), "Dragon Disciple");
  assert.deepEqual(dd.reasons, []);
  assert.equal(dd.warnings.length, 1);
  assert.equal(check(await build([C("Wizard", 5)], { kar: 8 }), "Dragon Disciple").ok, false);
  assert.equal(check(await build([C("Sorcerer", 5)], { kar: 8 }, { race: "Half-Dragon" }), "Dragon Disciple").ok, false);

  const all = Object.fromEntries(Object.keys(CTSDND35.skills).map((k) => [k, 16]));
  const arch = [C("Wizard", 13), feat("Skill Focus (Spellcraft)"), feat("Spell Focus (Evocation)"), feat("Spell Focus (Illusion)")];
  assert.deepEqual(check(await build(arch, all), "Archmage").reasons, []);
  assert.deepEqual(check(await build([C("Rogue", 3), C("Wizard", 5)], all), "Arcane Trickster").reasons, []);
  assert.equal(check(await build([C("Rogue", 1), C("Wizard", 5)], all), "Arcane Trickster").ok, false);
});

test("the class builder stores derived casting data", real, () => {
  assert.equal(buildClass(find(CLASSES, "Psion")).system.spellcasting.ability, "int");
  assert.equal(buildClass(find(CLASSES, "Assassin")).system.spellcasting.preparation, "spontaneous");
  const ek = buildClass(find(CLASSES, "Eldritch Knight"));
  assert.equal(ek.system.spellcasting.advancement[0].levels.length, 9);
  assert.equal(casting.classCastingProfile(ek).ownCaster, false);
});

/* ------------------------------------------------------------ wizards */

const warnings = [];
const confirms = [];
class App { options = {}; getData() { return {}; } render() {} close() {} }
foundry.appv1.api.Application = App;
foundry.appv1.api.FormApplication = App;
foundry.applications.api.DialogV2 = { prompt: async () => "Rapier", confirm: async (o) => { confirms.push(o); return true; } };
globalThis.ui = { notifications: { warn: (t) => warnings.push(t), info() {}, error: (t) => warnings.push(t) } };
const settings = { houseRules: {} };
Object.assign(game, {
  settings: { settings: new Set(["cts-dnd-35.houseRules"]), get: (_, k) => settings[k] ?? false },
  user: { isGM: false }, items: [], actors: [], modules: [],
});

const catalog = new Map();
function makePack(name, docs) {
  const full = docs.map((d) => {
    const uuid = `Compendium.cts-dnd-35.${name}.Item.${d._id}`;
    const doc = { ...structuredClone(d), uuid, toObject: () => structuredClone(d) };
    catalog.set(uuid, doc);
    return doc;
  });
  const index = full.map((d) => ({ _id: d._id, uuid: d.uuid, name: d.name, type: d.type, system: { ...d.system, description: undefined } }));
  return { collection: `cts-dnd-35.${name}`, documentName: "Item", metadata: { packageType: "system", packageName: "cts-dnd-35", id: `cts-dnd-35.${name}`, name }, index, getIndex: async () => index, getDocuments: async () => full, getDocument: async (id) => full.find((d) => d._id === id) };
}
const pick = (list, names) => names.map((n) => find(list, n));
const packs = CLASSES.length ? [
  makePack("srd-classes", CLASSES),
  makePack("srd-spells", pick(SPELLS, ["Magic Missile", "Fireball", "Light", "Cure Light Wounds"])),
  makePack("srd-powers", pick(POWERS, ["Vigor", "Attraction", "Create Sound", "Mental Barrier"])),
  makePack("srd-feats", pick(FEATS, ["Toughness", "Alertness", "Iron Will"])),
] : [];
game.packs = new Map(packs.map((p) => [p.collection, p]));
globalThis.fromUuid = async (uuid) => catalog.get(uuid) || null;
const U = (name) => [...catalog.values()].find((d) => d.name === name).uuid;

const { LevelUpWizard } = await import("../module/apps/level-up-wizard.mjs");
const { CharacterWizard } = await import("../module/apps/character-wizard.mjs");

async function live(items, system = {}) {
  const a = await hero(items, { details: { race: "Human", alignment: "tn", languages: ["Common"] }, attributes: { hp: { max: 30, value: 30 } }, ...system });
  const wire = (d) => {
    d.update = async (p) => { for (const [k, v] of Object.entries(p)) foundry.utils.setProperty(d, k, v); };
    d.toObject = () => structuredClone({ name: d.name, type: d.type, system: d.system });
    return d;
  };
  a.items.forEach(wire);
  a.update = async (p) => { for (const [k, v] of Object.entries(p)) foundry.utils.setProperty(a, k, v); return a; };
  a.setFlag = async (s, k, v) => { (a.flags[s] ??= {})[k] = v; };
  a.unsetFlag = async () => {};
  a.createEmbeddedDocuments = async (_, list) => list.map((d) => { const i = wire({ ...structuredClone(d), id: `n${a.items.length}` }); a.items.push(i); return i; });
  a.deleteEmbeddedDocuments = async (_, ids) => { for (const id of ids) a.items.splice(a.items.findIndex((i) => i.id === id), 1); };
  a.updateEmbeddedDocuments = async (_, list) => { for (const u of list) await a.items.find((i) => i.id === u._id)?.update(u); };
  return a;
}

async function levelUp(actor, name) {
  warnings.length = 0;
  const w = new LevelUpWizard(actor);
  await w._loadClassChoices();
  await w._setLevelUpClass(U(name));
  assert.equal(w.state.selectedClassUuid, U(name), warnings.join("; "));
  await w.getData();
  return w;
}

test("level-up grants the ability increase and both feats", real, async () => {
  const a = await live([C("Fighter", 5), find(FEATS, "Toughness"), find(FEATS, "Iron Will")]);
  const w = await levelUp(a, "Fighter");
  w.state.step = "feats";
  assert.equal((await w.getData()).featsRemaining, 2);
  await w._addFeat(U("Iron Will"));
  assert.equal(w.state.selectedFeatUuid, "");
  await w._addFeat(U("Toughness"));
  assert.ok((await w.getData()).featChoices.some((f) => f.name === "Toughness"));
  await w._addFeat(U("Toughness"));
  assert.equal((await w.getData()).selectedFeats.length, 2);
  warnings.length = 0;
  await w._apply();
  assert.deepEqual(warnings, []);
  assert.equal(a.items.filter((i) => i.name === "Toughness").length, 3);

  const b = await live([C("Rogue", 3)]);
  const w2 = await levelUp(b, "Rogue");
  assert.equal((await w2.getData()).hasAbilityStep, true);
  await w2._apply();
  assert.match(warnings.at(-1), /ability score/);
  w2.state.abilityIncreases.dex = 1;
  await w2._apply();
  assert.equal(b.system.abilities.dex.value, 17);
});

test("skills from another class cost cross-class but keep the cap", real, async () => {
  const a = await live([C("Rogue", 2), C("Fighter", 2)], { skills: { hid: { ranks: 4, classSkill: true }, clm: { ranks: 2, classSkill: true } } });
  const w = await levelUp(a, "Fighter");
  assert.equal(w._skillPointCostFor("hid", 1), 2);
  assert.equal(w._skillPointCostFor("clm", 1), 1);
  assert.equal(w._skillRankCap("hid"), 8);
});

test("level-up in a prestige class advances the chosen caster", real, async () => {
  const a = await live([C("Wizard", 5), C("Sorcerer", 5), C("Fighter", 1), C("Eldritch Knight", 1)]);
  const w = await levelUp(a, "Eldritch Knight");
  let d = await w.getData();
  assert.deepEqual(d.advancement.tracks[0].options.map((o) => o.value), ["wizard", "sorcerer", "none"]);
  w.state.advancePicks = { t0: "sorcerer" };
  w.state.step = "spells";
  w.state.abilityIncreases.cha = 1;
  d = await w.getData();
  assert.equal(d.maxSpellLevel, 3);
  assert.equal(d.spellPickCap, 2);
  await w._addSpell(U("Fireball"));
  await w._addFeat(U("Alertness"));
  await w._apply();
  assert.deepEqual(warnings, []);
  assert.equal(a.system.spellcasting.classes.sorcerer.casterLevel, 6);
  assert.equal(a.system.spellcasting.classes["eldritch-knight"], undefined);
  assert.equal(a.system.rules.progression.advance["eldritch-knight"].targets.t0, "sorcerer");
  const fb = a.items.find((i) => i.name === "Fireball");
  assert.equal(fb.system.casterClass, "Sorcerer");
  assert.equal(fb.system.spellLevel, 3);
});

test("level-up limits power picks", real, async () => {
  const a = await live([C("Psion", 1)]);
  const w = await levelUp(a, "Psion");
  w.state.step = "spells";
  const d = await w.getData();
  assert.equal(d.maxSpellLevel, 1);
  assert.equal(d.spellPickCap, 2);
  for (const n of ["Mental Barrier", "Vigor", "Attraction", "Create Sound"]) await w._addSpell(U(n));
  assert.equal(w.state.selectedSpellUuids.length, 2);
  await w._apply();
  assert.equal(a.items.find((i) => i.name === "Vigor").system.casterClass, "Psion");
});

test("level-up asks to confirm narrative requirements", real, async () => {
  const a = await live([C("Sorcerer", 5)], { skills: { kar: { ranks: 8 } }, details: { race: "Human", alignment: "tn", languages: ["Common", "Draconic"] } });
  confirms.length = 0;
  await levelUp(a, "Dragon Disciple");
  assert.equal(confirms.length, 1);
});

test("character wizard applies increases, feats, racial HP, and caster class", real, async () => {
  warnings.length = 0;
  const b = await live([]);
  b.system.details.race = "";
  const w = new CharacterWizard(b);
  await w.getData();
  w.state.basics.race = "gnoll";
  w.state.startingGold = { mode: "none", rolledGp: null, customGp: 0 };
  w.state.step = 3;
  await w.getData();
  w.state.selectedClasses = [{ uuid: U("Psion"), level: 8 }];
  w.state.levelIncreases = { int: 2 };
  w.state.step = 8;
  let d = await w.getData();
  assert.equal(d.levelIncreases.budget, 2);
  const int = d.finalAbilities.int;
  assert.equal(int, w.state.abilities.int + (CTSDND35.races.gnoll.abilities.int || 0) + 2);
  await w._addFeat(U("Toughness"));
  await w._addFeat(U("Toughness"));
  w.state.step = 9;
  d = await w.getData();
  assert.equal(d.spellPickCap, 17);
  assert.equal(d.manifesterOnly, true);
  w._addSpell(U("Mental Barrier"));
  w._addSpell(U("Vigor"));
  w._languageSelectionError = () => "";
  await w._applyToActorInner();
  assert.deepEqual(warnings, []);
  assert.equal(b.system.abilities.int.value, int);
  assert.equal(b.system.rules.progression.abilityIncreases.int, 2);
  assert.equal(b.items.filter((i) => i.name === "Toughness").length, 2);
  assert.equal(b.items.find((i) => i.name === "Vigor").system.casterClass, "Psion");
  assert.equal(b.system.spellcasting.classes.psion.ability, "int");
  assert.ok(b.system.rules.progression.racial.hpApplied > 0);

  const again = new CharacterWizard(b);
  await again.getData();
  assert.equal(again.state.abilities.int, w.state.abilities.int);
});

test("wizard helpers assign spells to a class", () => {
  const doc = { name: "Wizard", system: {} };
  assert.equal(wiz.casterForSpell({ classLevels: "Wizard 2" }, [{ doc, maxLevel: 3 }]).level, 2);
  assert.deepEqual(wiz.cleanRequirementWarnings(["Verify manually: X"]), ["X"]);
});
