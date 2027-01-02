import test from "node:test";
import assert from "node:assert/strict";
import { cls, feat, loadActorClass, prepareActor } from "./actor-harness.mjs";

await loadActorClass();
const H = await import("../module/helpers/world-health.mjs");
const AF = await import("../module/helpers/world-afflictions.mjs");
const SK = await import("../module/helpers/world-skills.mjs");
const TR = await import("../module/helpers/treasure-generate.mjs");
const EN = await import("../module/helpers/encounter-generate.mjs");
const TP = await import("../module/helpers/world-traps.mjs");
const AU = await import("../module/helpers/aura-rules.mjs");
const REF = await import("../module/helpers/world-reference.mjs");
const RACE = await import("../module/helpers/srd-racial-traits.mjs");
const { filterDamage } = await import("../module/helpers/rules-shared.mjs");
const { computeRestPlan } = await import("../module/helpers/rest.mjs");
const { situationalBonus } = await import("../module/helpers/item-changes.mjs");
const { CTSDND35 } = await import("../module/helpers/config.mjs");
const { racialProfile, racialTraitItemData } = await import("../module/helpers/racial-traits.mjs");
const { racialLanguageProfile } = await import("../module/helpers/languages.mjs");
const { suffocationRounds } = await import("../module/helpers/phb-rest.mjs");

const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const hero = (system = {}, items = [], type = "character") => ({
  type, items: [cls("Fighter", 5), ...items],
  system: { abilities: { con: { value: 14 }, ...system.abilities }, ...system, attributes: { hp: { value: 40, max: 40 }, ...system.attributes } },
});
const buff = (name, system) => ({ name, type: "buff", system: { active: true, ...system } });
const adj = async (d) => (await prepareActor(d)).system.attributes.hp.adjustments;

/* ---------- Health ---------- */

test("negative levels cost HP and penalize ability checks once", async () => {
  const base = await prepareActor(hero());
  const a = await prepareActor(hero({ attributes: { negativeLevels: 2 } }));
  assert.equal(a.system.attributes.hp.adjustments.negativeLevels, -10);
  assert.equal(a.system.attributes.abilityCheckPenalty, 2);
  assert.equal(a.system.attributes.init.total, base.system.attributes.init.total - 2);
  assert.equal(a.system.skills.clm.total, base.system.skills.clm.total - 2);
});

test("Constitution damage and buffs shift max HP; gear does not", async () => {
  assert.deepEqual(await adj(hero()), {});
  assert.equal((await adj(hero({ abilities: { con: { value: 14, damage: 4 } } }))).constitution, -10);
  assert.equal((await adj(hero({ abilities: { con: { value: 14, drain: 2 } } }))).constitution, -5);
  assert.equal((await adj(hero({}, [buff("Bear's Endurance", { modifiers: { con: 4 } })]))).constitution, 10);
  const amulet = { name: "Amulet", type: "equipment", system: { equipped: true, changes: [{ key: "con", formula: "4", bonusType: "enhancement" }] } };
  assert.deepEqual(await adj(hero({}, [amulet])), {});
  assert.deepEqual(await adj(hero({}, [amulet, buff("Boost", { changes: [{ key: "con", formula: "4", bonusType: "enhancement" }] })])), {});
  assert.deepEqual(await adj(hero({ attributes: { negativeLevels: 1 }, rules: { world: { noHpAdjust: true } } })), {});
});

test("dying and stabilization", () => {
  assert.deepEqual(H.stabilizationStep(-3, 10), { stable: true, hp: -3 });
  assert.deepEqual(H.stabilizationStep(-3, 11), { stable: false, hp: -4 });
  const s = (value, vitality = "dying") => ({ attributes: { hp: { value } }, details: { status: { vitality } } });
  assert.ok(H.isDying(s(-1)));
  assert.ok(!H.isDying(s(0)) && !H.isDying(s(-10)) && !H.isDying(s(-2, "stable")));
});

test("turns skipped by the tracker are still visited", () => {
  assert.deepEqual(H.turnsPassed(4, { round: 1, turn: 0 }, { round: 1, turn: 2 }), [1, 2]);
  assert.deepEqual(H.turnsPassed(4, { round: 1, turn: 2 }, { round: 2, turn: 1 }), [3, 0, 1]);
  assert.deepEqual(H.turnsPassed(4, { round: 0, turn: null }, { round: 1, turn: 1 }), [0, 1]);
  assert.deepEqual(H.turnsPassed(4, { round: 2, turn: 1 }, { round: 2, turn: 0 }), []);
});

test("fast healing and regeneration", async () => {
  const t = H.recoveryTick({ attributes: { fastHealing: 5, hp: { value: 8, max: 10, nonlethal: 2 } } });
  assert.deepEqual([t.healed, t.removed], [2, 2]);
  const troll = await prepareActor({ type: "npc", system: { attributes: { hp: { value: 60, max: 60 }, regeneration: 5, regenerationBypass: "fire, acid" } } });
  assert.equal(filterDamage(troll, { amount: 8, nonlethal: false, damageType: "slashing, magic" }).nonlethal, true);
  assert.equal(filterDamage(troll, { amount: 8, nonlethal: false, damageType: "slashing, fire" }).nonlethal, false);
  assert.ok(H.bypassesRegeneration("silver", "piercing, alchemicalsilver"));
  assert.ok(H.bypassesRegeneration("cold iron", "slashing, coldiron"));
  assert.ok(!H.bypassesRegeneration("cold", "slashing, coldiron"));
});

test("falling and hazards", () => {
  assert.equal(H.fallingPlan({ feet: 50 }).lethal, "5d6");
  assert.equal(H.fallingPlan({ feet: 500 }).lethal, "20d6");
  assert.deepEqual([H.fallingPlan({ feet: 30, deliberate: true, softened: true }).lethal, H.fallingPlan({ feet: 30, deliberate: true, softened: true }).nonlethal], ["1d6", "1d6"]);
  const w = H.fallingPlan({ feet: 60, surface: "water", depth: 20 });
  assert.deepEqual([w.lethal, w.nonlethal], ["2d6", "2d3"]);
  assert.equal(H.fallingObjectDamageDice(400, 30), 4);
  assert.equal(suffocationRounds(12), 24);
  assert.equal(H.breathStep({ left: 0, checks: 2 }).dc, 12);
  assert.equal(H.breathStep({ left: 0 }, { succeeded: false }).stage, 1);
});

test("rest applies fast healing and keeps exposure damage", async () => {
  const a = await prepareActor(hero({ attributes: { fastHealing: 2, hp: { value: 10, max: 40, nonlethal: 8 } }, rules: { world: { lockedNonlethal: 5 } } }));
  const plan = computeRestPlan(a, { restType: "short" });
  assert.equal(plan.actorPatch["system.attributes.hp.value"], 40);
  assert.equal(plan.actorPatch["system.attributes.hp.nonlethal"], 5);
});

/* ---------- Afflictions ---------- */

test("SRD poisons and diseases all parse", () => {
  assert.equal(AF.SRD_POISONS.length, 28);
  assert.equal(AF.SRD_DISEASES.length, 10);
  for (const r of [...AF.SRD_POISONS, ...AF.SRD_DISEASES]) {
    for (const e of [r.initial, r.secondary]) {
      if (AF.isNoEffect(e)) continue;
      const parsed = AF.parseAfflictionEffect(e);
      assert.ok(parsed.length && parsed.every((p) => p.type !== "note"), `${r.name}: ${e}`);
    }
  }
  assert.equal(AF.parseAfflictionEffect("Paralysis")[0].condition, "paralyzed");
  assert.equal(AF.parseAfflictionEffect("1 Con drain")[0].drain, true);
  assert.equal(AF.resolveAffliction({ name: "Wyvern poison" }).dc, 17);
  assert.equal(AF.resolveAffliction({ name: "Bite", kind: "poison", dc: 14, initial: "1d4 Dex" }).secondary, "1d4 Dex");
  assert.ok(AF.afflictionImmunity({ system: { details: { creatureType: "Undead" } } }, { kind: "poison" }));
  assert.ok(AF.nextDiseaseState(AF.nextDiseaseState({}, true), true).cured);
});

/* ---------- Skills ---------- */

test("take 10/20, training, and opposed checks", async () => {
  const a = await prepareActor(hero({ skills: { src: { ranks: 5 } } }));
  assert.ok(SK.trainingGate(a, "tmb").blocked);
  assert.equal(SK.trainingGate(a, "kar").cap, 10);
  assert.ok(!SK.trainingGate(a, "src").blocked);
  assert.equal(SK.takeCheck(a, "src", 20).total, a.system.skills.src.total + 20);
  assert.ok(!SK.takeCheck(a, "src", 10, { inCombat: true }).ok);
  assert.ok(!SK.takeCheck(a, "clm", 20).ok);
  assert.equal(SK.opposedWinner({ total: 15, mod: 5 }, { total: 15, mod: 3 }), "a");
  const b = await prepareActor(hero({ rules: { world: { allowUntrained: true } } }));
  assert.ok(!SK.trainingGate(b, "tmb").blocked);
});

/* ---------- GM tools ---------- */

test("treasure matches published values", () => {
  assert.deepEqual([1, 10, 20].map(TR.averageTreasureGp), [300, 5800, 80000]);
  assert.equal(TR.treasureRow(1).coins[0].max, 14);
  assert.equal(TR.treasureRow(1).goods[0].max, 90);
  assert.equal(TR.treasureRow(1).items[0].max, 71);
  for (let el = 1; el <= 20; el++) {
    const ratio = TR.expectedTreasureGp(el) / TR.averageTreasureGp(el);
    assert.ok(ratio > 0.85 && ratio < (el === 4 ? 1.35 : 1.15), `EL ${el}: ${ratio}`);
  }
  assert.ok(TR.generateTreasure(5, () => 0).empty);
  const rng = seeded();
  let sum = 0;
  for (let i = 0; i < 400; i++) sum += TR.generateTreasure(10, rng).totalGp;
  assert.ok(sum / 400 > 4000 && sum / 400 < 8000, String(sum / 400));
  assert.equal(TR.parseTreasureText("Double standard").coins, 2);
  assert.ok(TR.generateTreasure(8, rng, { mode: TR.parseTreasureText("None") }).empty);
  const cat = TR.buildMagicCatalog([{ _id: "x", name: "Cloak of Resistance +1", type: "equipment", system: { price: 1000, source: "SRD 3.5 MagicItemsV" } }]);
  assert.equal(cat.wondrous[0].id, "x");
});

test("encounter levels and filters", () => {
  assert.equal(EN.encounterElFromCrs([5, 5]), 7);
  assert.equal(EN.encounterElFromCrs([5, 5, 5, 5]), 9);
  assert.equal(EN.encounterElFromCrs(["1/2", "1/2"]), 1);
  assert.equal(EN.encounterElFromCrs(["1/3", "1/3", "1/3", "1/3", "1/3", "1/3"]), 3);
  assert.equal(EN.formatEl(EN.encounterElFromCrs(["1/4", "1/4"])), "1/2");
  const list = [{ name: "Wolf", cr: "1", environment: "Temperate forests" }, { name: "Lion", cr: "3", environment: "Warm plains" }, { name: "Troll", cr: "5", environment: "Cold mountains" }];
  const picks = EN.pickEncounterMonsters(list, 3, seeded(), { environment: "forest" });
  assert.equal(picks.length, 2);
  assert.ok(picks.every((p) => p.name === "Wolf"));
  assert.ok(EN.matchesEnvironment("Any land", "desert"));
  assert.ok(!EN.matchesEnvironment("Any land", "aquatic"));
});

test("traps and objects", async () => {
  const crs = new Set(TP.SRD_TRAPS.map((t) => t.cr));
  for (let i = 1; i <= 10; i++) assert.ok(crs.has(i), `CR ${i}`);
  assert.equal(new Set(TP.SRD_TRAPS.map((t) => t.name)).size, TP.SRD_TRAPS.length);
  for (const t of TP.SRD_TRAPS) if (t.poison && !t.poisonInitial) assert.ok(AF.findAffliction(t.poison), t.poison);
  assert.equal(TP.disableOutcome(15, 20), "sprung");
  assert.equal(TP.disableOutcome(17, 20), "failed");
  assert.equal(TP.disableOutcome(30, 20, true), "bypass");
  assert.ok(TP.trapGate({ searchDc: 25 }, "search"));
  const door = await prepareActor(TP.objectActorData(TP.SRD_OBJECTS[0]));
  assert.equal(filterDamage(door, { amount: 8, damageType: "slashing" }).amount, 3);
  assert.equal(filterDamage(door, { amount: 50, damageType: "slashing" }).amount, 10);
  assert.equal(H.objectDamage(20, 5, "fire"), 5);
  assert.equal(H.objectDamage(8, 5, "slashing, coldiron"), 3);
});

test("auras reach the right creatures", async () => {
  const mk = (i) => { const d = AU.auraItemData(AU.SAMPLE_AURAS[i]); return { id: "a", name: d.name, aura: AU.normalizeAura(d.system), changes: AU.resolvedAuraChanges(d, {}) }; };
  const tok = (id, x, disposition, auras = []) => ({ id, x, y: 0, width: 1, height: 1, disposition, auras });
  const plan = AU.planAuras([tok("s", 0, 1, [mk(0), mk(1)]), tok("ally", 200, 1), tok("foe", 100, -1), tok("far", 500, 1)]);
  assert.deepEqual([...plan.get("ally").keys()], ["aura of courage"]);
  assert.deepEqual([...plan.get("foe").keys()], ["aura of despair"]);
  assert.equal(plan.get("far").size, 0);
  const base = await prepareActor(hero());
  const bearer = await prepareActor(hero({}, [AU.auraItemData(AU.SAMPLE_AURAS[1])]));
  assert.equal(bearer.system.attributes.savingThrows.will.total, base.system.attributes.savingThrows.will.total);
});

/* ---------- Content ---------- */

const raced = (label, extra = {}, items = []) => prepareActor({
  system: { details: { race: label }, ...extra },
  items: [...racialProfile(label).traits.map((t) => racialTraitItemData(label, t)), ...items],
});

test("psionic races", async () => {
  for (const k of ["maenad", "xeph", "dromite", "blue"]) {
    const def = CTSDND35.races[k];
    const prof = racialProfile(def.label);
    assert.ok(prof.traits.length && prof.favoredClass && /psionic/.test(prof.identity.creatureSubtype), k);
    assert.ok(!racialLanguageProfile(def.label).bonus.includes("Any"), k);
  }
  const xeph = await raced("Xeph");
  assert.equal(xeph.system.traits.senses.darkvision, 60);
  assert.equal(situationalBonus(xeph.system, "will", ["spell"]), 1);
  const drom = await raced("Dromite", { rules: { world: { raceEnergy: "cold" } } });
  assert.equal(drom.system.attributes.ac.normal, 13);
  assert.equal(drom.system.skills.spt.total, 2);
  assert.equal(drom.system.attributes.energy.resist.cold, 5);
  assert.ok(drom.system.traits.senses.scent && drom.system.attributes.combatFeats.blindFight);
  const blue = await raced("Blue");
  assert.equal(blue.system.skills.mov.total, 4);
  assert.equal(blue.system.skills.rid.total, 4);
  const mae = await raced("Maenad", {}, [feat("Wild Talent")]);
  assert.equal(mae.system.abilities.str.effective, 10);
  assert.equal(mae.system.spellcasting.powerPool.racial, 2);
  assert.equal((await raced("Xeph", {}, [feat("Wild Talent")])).system.spellcasting.powerPool.racial, 1);
  assert.deepEqual([1, 5, 9, 20].map(RACE.xephBurstSpeed), [10, 20, 30, 30]);
});

test("rules reference covers the core topics", () => {
  const names = REF.REFERENCE_PAGES.map((p) => p.name).join("|");
  for (const t of ["Combat Actions", "Conditions", "Maneuvers", "Cover", "Dying", "Rest", "Skills", "Magic", "Creature Types"]) assert.ok(names.includes(t), t);
  const data = REF.referenceJournalData();
  assert.ok(data.pages.every((p) => p.text.content.length > 400 && !p.text.content.includes("undefined")));
});

/* ---------- Runtime ---------- */

test("runtime flows", async () => {
  const cards = [];
  const warnings = [];
  const world = new Map();
  const answers = {};
  let d20 = 15;
  let d100 = 50;
  class Roll {
    constructor(f) { this.f = String(f); }
    async evaluate() {
      let first = null;
      const expr = this.f.replace(/(\d*)d(\d+)/g, (_, c, s) => {
        const v = s === "20" ? d20 : s === "100" ? d100 : Math.ceil(s / 2);
        first ??= v;
        return String((Number(c) || 1) * v);
      });
      this.dice = first == null ? [] : [{ total: first }];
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
  game.user = { id: "gm", isGM: true, targets: new Set() };
  game.users = { activeGM: game.user };
  game.time = { worldTime: 1000 };
  const get = game.settings.get;
  game.settings.get = (s, k) => (k === "worldAutoDying" ? true : get(s, k));
  let seq = 0;
  const live = async (data, id = `a${++seq}`) => {
    const src = structuredClone({ type: "character", name: id, system: {}, items: [], flags: {}, ...data });
    src.items.forEach((i) => (i._id ??= `i${++seq}`));
    const actor = { id, uuid: id, isOwner: true, documentName: "Actor" };
    const refresh = async () => {
      const p = await prepareActor(src);
      Object.assign(actor, { type: p.type, name: p.name, system: p.system, items: p.items, flags: p.flags, _source: src });
    };
    actor.getFlag = (s, k) => src.flags[s]?.[k];
    actor.update = async (patch) => { for (const [k, v] of Object.entries(patch)) foundry.utils.setProperty(src, k, structuredClone(v)); await refresh(); return actor; };
    actor.createEmbeddedDocuments = async (_, list) => { src.items.push(...list.map((i) => ({ _id: `i${++seq}`, ...structuredClone(i) }))); await refresh(); return []; };
    actor.deleteEmbeddedDocuments = async (_, ids) => { src.items = src.items.filter((i) => !ids.includes(i._id)); await refresh(); };
    await refresh();
    world.set(id, actor);
    return actor;
  };
  const hp = (a) => a.system.attributes.hp.value;

  const aff = await import("../module/utils/afflictions.mjs");
  const wh = await import("../module/utils/world-health.mjs");
  const wt = await import("../module/utils/world-traps.mjs");
  const wa = await import("../module/utils/world-auras.mjs");
  const ws = await import("../module/utils/world-skills.mjs");
  const wg = await import("../module/utils/world-gm-tools.mjs");
  const wu = await import("../module/utils/world-ui.mjs");
  const hooks = await import("../module/hooks/ext/world-hooks.mjs");

  // Poison
  const a = await live(hero());
  d20 = 2;
  const r = await aff.exposeToAffliction(a, { name: "Sting", kind: "poison", dc: 15, initial: "1d6 Str", secondary: "1d4 Con" });
  assert.ok(r.afflicted);
  assert.equal(a.system.abilities.str.damage, 3);
  await aff.processAfflictions(a);
  assert.equal(aff.afflictionList(a).length, 1);
  game.time.worldTime += 60;
  await aff.processAfflictions(a);
  assert.equal(a.system.abilities.con.damage, 2);
  assert.equal(a.system.attributes.hp.adjustments.constitution, -5);
  assert.equal(aff.afflictionList(a).length, 0);

  // Disease
  await aff.exposeToAffliction(a, { name: "Cackle fever", kind: "disease" });
  assert.equal(aff.afflictionList(a)[0].stage, "incubating");
  await aff.processAfflictions(a, { advanceBy: 86400 });
  assert.equal(a.system.abilities.wis.damage, 3);
  d20 = 19;
  await aff.processAfflictions(a, { advanceBy: 2 * 86400 });
  assert.equal(aff.afflictionList(a).length, 0);
  d20 = 2;
  await aff.exposeToAffliction(a, { name: "Red ache" });
  assert.equal(await aff.cureAffliction(a, { kind: "disease" }), 1);

  // Dying
  const dying = await live(hero({ attributes: { hp: { value: -2, max: 40 } } }));
  await hooks.worldTurn(dying);
  assert.equal(hp(dying), -3);
  d20 = 18;
  assert.ok(await wh.firstAid(a, dying));
  assert.ok(!wh.actorIsDying(dying));

  // Recovery
  const fh = await live(hero({ attributes: { fastHealing: 3, hp: { value: 10, max: 40 } } }));
  await hooks.worldTurn(fh);
  assert.equal(hp(fh), 13);

  // Falling and hazards
  const f = await live(hero({ attributes: { hp: { value: 200, max: 200 } } }));
  assert.equal((await wh.applyFall(f, { feet: 30 })).lethal, 9);
  assert.equal(hp(f), 191);
  d20 = 2;
  for (const key of Object.keys(H.HAZARDS)) {
    if (key === "greenSlime") continue;
    await wh.applyHazard(f, key);
    await f.update({ "system.attributes.hp.value": 200, "system.attributes.hp.nonlethal": 0, "system.rules.world.lockedNonlethal": 0, "system.rules.world.burning": false });
  }
  await wh.applyHazard(f, "starvation");
  assert.equal(f.system.rules.world.lockedNonlethal, 3);
  await wh.endExposure(f);
  await wh.startBreath(f);
  await wh.breathTick(f, { skip: true });
  assert.equal(hp(f), 0);
  await hooks.worldTurn(f);
  assert.equal(hp(f), -1);
  await hooks.worldTurn(f);
  assert.equal(f.system.details.status.vitality, "dead");

  // Traps
  const victim = await live(hero({ attributes: { hp: { value: 5000, max: 5000 } } }));
  const arrow = await live(TP.trapActorData(TP.SRD_TRAPS[0]));
  d20 = 15;
  await wt.triggerTrap(arrow, [victim]);
  assert.equal(hp(victim), 4997);
  assert.equal(TP.normalizeTrap(arrow.system).state, "sprung");
  await wt.resetTrap(arrow);
  await wt.searchTrap(arrow, victim, { take: 20 });
  assert.ok(TP.normalizeTrap(arrow.system).found);
  await wt.disableTrap(arrow, victim, { take: 20 });
  assert.equal(TP.normalizeTrap(arrow.system).state, "disabled");
  for (const def of TP.SRD_TRAPS) {
    const v = await live(hero({ attributes: { hp: { value: 5000, max: 5000 } } }), "v");
    d20 = def.mode === "attack" ? 19 : 2;
    await wt.triggerTrap({ ...TP.trapActorData(def), adhoc: true, update: async () => {} }, [v], { force: true });
  }

  // Objects
  const door = await live(TP.objectActorData(TP.SRD_OBJECTS[0]));
  answers.amount = "8";
  await wt.damageObject(door);
  assert.equal(hp(door), 7);
  d20 = 19;
  await wt.breakObject(door, victim);
  assert.equal(hp(door), 0);

  // Auras
  const src = await live(hero({}, [AU.auraItemData(AU.SAMPLE_AURAS[1])]));
  const foe = await live(hero());
  const will = foe.system.attributes.savingThrows.will.total;
  const scene = { id: "s", grid: { size: 100, distance: 5 }, tokens: [{ id: "t1", x: 0, y: 0, width: 1, height: 1, disposition: 1, actor: src }, { id: "t2", x: 100, y: 0, width: 1, height: 1, disposition: -1, actor: foe }] };
  await wa.applyAuras(scene);
  assert.equal(foe.system.attributes.savingThrows.will.total, will - 2);
  scene.tokens[1].x = 1000;
  await wa.applyAuras(scene);
  assert.equal(foe.system.attributes.savingThrows.will.total, will);

  // Skills and procedures
  assert.ok(await ws.handleSkillRoll(victim, "src", { shiftKey: true }));
  assert.match(cards.at(-1), /take 10/);
  assert.ok(!(await ws.handleSkillRoll(victim, "src", {})));
  game.user.targets = new Set([{ actor: foe }]);
  assert.ok(await ws.handleSkillRoll(victim, "blf", { altKey: true }));
  assert.match(cards.at(-1), /Opposed/);
  assert.ok(await wu.runWorldProcedure("demoralize", victim));
  assert.ok(await wu.runWorldProcedure("energy-drain", victim, 1));
  assert.equal(victim.system.attributes.negativeLevels, 1);
  await wu.rollDrainSaves(victim);
  assert.ok(!(await wu.runWorldProcedure("grapple", victim)));

  // Treasure
  const t = TR.generateTreasure(12, seeded(3));
  await wg.giveTreasure(foe, t);
  assert.equal(foe.items.length, 1 + t.items.length + t.goods.length);
  assert.deepEqual(warnings, []);
});
