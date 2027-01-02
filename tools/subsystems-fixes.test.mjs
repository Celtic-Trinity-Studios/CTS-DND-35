import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { cls, feat, feature, loadActorClass, prepareActor } from "./actor-harness.mjs";

await loadActorClass();
const E = await import("../module/helpers/subsystems-effects.mjs");
const PW = await import("../module/helpers/subsystems-powers.mjs");
const PSI = await import("../module/helpers/subsystems-psionics.mjs");
const W = await import("../module/helpers/warlock-essences.mjs");
const INF = await import("../module/helpers/infusion-effects.mjs");
const MAR = await import("../module/helpers/martial-effects.mjs");
const INC = await import("../module/helpers/subsystems-incarnum.mjs");
const PACT = await import("../module/helpers/subsystems-pact.mjs");
const ACT = await import("../module/helpers/subsystems-active.mjs");
const S = await import("../module/helpers/rules-shared.mjs");
const { meldshaperProfile } = await import("../module/helpers/special-classes.mjs");
const { effectiveItemEnhancement } = await import("../module/helpers/item-status.mjs");
const { resolveSpellAutomation } = await import("../module/helpers/spell-automation.mjs");
const { runProcedure } = await import("../module/helpers/phb-rest.mjs");
const { buildWarlockAttackRows } = await import("../module/helpers/warlock-blast.mjs");

/* ---------- Fixtures ---------- */

const abil = (v = 16) => Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((k) => [k, { value: v }]));
const hero = (items, system = {}) => ({ items, system: { abilities: abil(), attributes: { hp: { value: 100, max: 100 } }, ...system } });
const foe = (more = {}) => ({ type: "npc", name: "Brute", system: { details: { creatureType: "Humanoid", cr: 3 }, attributes: { hp: { value: 300, max: 300, formula: "3d8" }, ...more } } });
const sword = () => ({ name: "Longsword", type: "weapon", system: { equipped: true, proficient: true, weaponType: "martial", weaponSubtype: "melee", damageFormula: "1d8", damageType: "slashing", critRange: 19, critMultiplier: 2 } });
const table = (h) => `<table>${Object.entries(h).map(([k, v]) => `<tr><td><b>${k}:</b><br/></td><td>${v}<br/></td></tr>`).join("")}</table>`;
const inline = (h) => Object.entries(h).map(([k, v]) => `<strong>${k}:</strong> ${v}`).join("<br>");
const at = (a) => a.system.attributes;
const val = (rows, key) => Number(rows.find((c) => c.key === key)?.formula ?? 0);

const power = (name, level, h = {}, body = "", aug = "", school = "Telepathy") => ({
  name, type: "spell",
  system: {
    spellLevel: level, school, source: "SRD 3.5 PsionicPowers",
    description: `${table({ Level: `Psion/wilder ${level}`, "Manifesting Time": "1 standard action", Range: "Close (25 ft. + 5 ft./2 levels)", Target: "One creature", Duration: "Instantaneous", "Saving Throw": "Will negates", "Power Resistance": "Yes", "Power Points": 2 * level - 1, ...h })}<p>${body}</p>${aug ? `<p><b>Augment:</b> ${aug}</p>` : ""}`,
  },
});
const SELF = { Range: "Personal", Target: "You", Duration: "1 min./level", "Saving Throw": "None", "Power Resistance": "No" };
const thrust = () => power("Mind Thrust", 1, {}, "The target takes 1d10 points of damage.", "For every additional power point you spend, this power's damage increases by 1d10 points. For each extra 2d10 points of damage, this power's save DC increases by 1.");
const screen = () => power("Force Screen", 1, SELF, "A disk of force.", "For every 4 additional power points you spend, the shield bonus to Armor Class improves by 1.", "Psychokinesis");
const vigor = () => power("Vigor", 1, SELF, "You gain 5 temporary hit points.", "For every additional power point you spend, the number of temporary hit points you gain increases by 5.", "Psychometabolism");

const inv = (name, label, text) => feature(`${name} (${label})`, { description: `<p>${text}</p>` });
const essence = () => inv("Test Chill", "Least; 2nd; Eldritch Essence", "This essence changes your blast. The blast deals cold damage. A creature struck must succeed on a Fortitude save or be sickened for 1 minute.");
const shape = () => inv("Test Wave", "Lesser; 3rd; Blast Shape", "Your blast becomes a 30-foot cone. Creatures in the area can attempt a Reflex save for half damage.");
const ward = () => inv("Test Ward", "Least; 1st", "You gain a +4 bonus on Bluff checks. The effect lasts for 24 hours.");

const infusion = (name, target, body, h = {}) => ({ name, type: "spell", system: { casterClass: "Artificer", spellLevel: 2, description: `${table({ Target: target, Duration: "10 min./level", "Saving Throw": "Will negates (harmless, object)", ...h })}<p>${body}</p>` } });

const maneuver = (name, type, body, h = {}) => feature(name, {
  source: "3.5 - Tome of Battle", featureType: "custom", classSource: "Iron Heart",
  description: `<p><strong>Iron Heart 2</strong> (${type})</p><p>${inline({ "Initiation Action": "1 standard action", Range: "Melee attack", Target: "One creature", Duration: "Instantaneous", ...h })}</p><p>${body}</p>`,
});
const strike = () => maneuver("Test Cleave", "Strike", "As part of this maneuver, you make a single melee attack. If this attack hits, you deal an extra 2d6 points of damage.", {});
const stunner = () => maneuver("Test Bash", "Strike", "As part of this maneuver, you make a single melee attack. If this attack hits, the target must succeed on a Fortitude save or be stunned for 1 round.", { "Saving Throw": "Fortitude negates" });
const counter = () => maneuver("Test Guard", "Counter", "You gain a +5 dodge bonus to AC against one attack.", { "Initiation Action": "1 immediate action", Range: "Personal", Target: "You" });
const boost = () => maneuver("Test Flame", "Boost", "Your melee attacks deal an extra 1d6 points of fire damage.", { "Initiation Action": "1 swift action", Range: "Personal", Target: "You", Duration: "End of turn" });
const stance = () => maneuver("Test Poise", "Stance", "While you are in this stance, you gain a +2 bonus on saving throws.", { "Initiation Action": "1 swift action", Range: "Personal", Target: "You", Duration: "Stance" });

const MELD = `<p><strong>Chakra</strong>: Hands<br><strong>Saving Throw</strong>: None</p><p>You gain a +2 insight bonus on Spot checks.</p><p><strong>Essentia</strong></p><p>For every point of essentia invested in this soulmeld, the bonus increases by 2.</p><p><strong>Chakra Bind (Hands)</strong></p><p>You gain two claw attacks. Each claw deals 1d6 points of damage.</p>`;
const meld = () => feature("Test Gloves", { description: MELD });

const vestige = () => feature("Zorb, the Test Spirit", { description: `<p>Zorb [Vestige Level: 1st, Binding DC 20]</p><p><strong>Sign:</strong> Your ears glow.</p><p><strong>Influence:</strong> You hum constantly.</p><p><strong>Granted Abilities:</strong> Zorb grants odd gifts.</p><p><em>Keen Eyes:</em> You gain a +4 bonus on Spot checks.</p><p><em>Ember Spit:</em> As a standard action, you can spit embers at one target within 30 feet, dealing 1d6 points of fire damage per binder level. A successful Reflex save halves the damage. Once you have used this ability, you cannot do so again for 5 rounds.</p>` });
const mystery = () => feature("Test Shade", { description: `<p><strong>Apprentice, Test Path</strong><br>${inline({ "Level/School": "1st/Evocation", Range: "Close (25 ft. + 5 ft./2 levels)", Target: "One creature", Duration: "Instantaneous", "Saving Throw": "Reflex half", "Spell Resistance": "Yes" })}</p><p>The target takes 1d6 points of cold damage per caster level (maximum 5d6).</p>` });
const utterance = () => feature("Test Word", { description: `<p>${inline({ Lexicon: "Evolving Mind", Level: 1, Duration: "5 rounds", "Saving Throw": "None (normal) or Will negates (reverse)" })}</p><p><strong>Normal:</strong> The target gains a +4 enhancement bonus to Strength.</p><p><strong>Reverse:</strong> The target takes a -4 penalty to Strength.</p>` });

/* ---------- Psionics ---------- */

test("power cost and augmentation", () => {
  assert.deepEqual([1, 2, 5, 9].map(PW.powerCost), [1, 3, 9, 17]);
  assert.ok(PW.isPower(thrust()));
  assert.ok(!PW.isPower({ name: "Fireball", type: "spell", system: { school: "Evocation" } }));
  const p = PW.powerPlan(thrust(), { ml: 9, steps: 4 });
  assert.equal(p.damage.formula, "5d10");
  assert.equal(p.dcMod, 2);
  assert.equal(PW.powerPlan(vigor(), { ml: 9, steps: 3 }).tempHp, "20");
  assert.equal(val(PW.powerPlan(screen(), { ml: 9, steps: 8 }).changes, "shield"), 6);
  assert.equal(PW.powerPlan(screen(), { ml: 5, extend: true }).rounds, 100);
  assert.equal(PW.powerPlan(thrust(), { ml: 9, steps: 2, maximize: true }).damage.formula, "30");
  assert.match(PW.powerPlan(thrust(), { ml: 9, empower: true }).damage.formula, /1\.5/);
  assert.ok(PSI.manifestCost({ powerLevel: 3, ml: 7, augment: 2 }).ok);
  assert.ok(!PSI.manifestCost({ powerLevel: 3, ml: 7, augment: 3 }).ok);
  assert.ok(!PSI.manifestCost({ powerLevel: 1, ml: 7, meta: [{ cost: 2 }], focused: false }).ok);
  const surge = PSI.manifestCost({ powerLevel: 3, ml: 7, augment: 5, surge: 3 });
  assert.ok(surge.ok);
  assert.equal(surge.paid, 7);
  assert.equal(surge.effective, 10);
});

test("generic powers and the shared resolver", () => {
  const custom = power("Test Lash", 2, {}, "The target takes 2d6 points of fire damage.", "For every additional power point you spend, this power's damage increases by 1d6.");
  assert.equal(PW.powerPlan(custom, { ml: 5, steps: 2 }).damage.formula, "4d6");
  const shared = resolveSpellAutomation(power("Baleful Teleport", 5, { "Saving Throw": "Fortitude half" }), 9);
  assert.equal(shared.damage.formula, "9d6");
});

async function readPack(name) {
  const dir = fileURLToPath(new URL(`../packs/${name}`, import.meta.url));
  try {
    const { ClassicLevel } = await import("classic-level");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cts-sub-"));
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
    return [];
  }
}
const POWERS = await readPack("srd-powers");

test("most SRD powers are automated", { skip: POWERS.length ? false : "srd-powers pack unavailable" }, () => {
  let curated = 0;
  let described = 0;
  for (const d of POWERS) {
    assert.ok(PW.isPower(d), d.name);
    const p = PW.powerPlan(d, { ml: 12, steps: 4 });
    if (p.curated) curated++;
    if (E.describePlan(p) || p.alias) described++;
    PW.powerAutomationSpec(d, 12);
  }
  assert.ok(curated >= 150, `${curated} curated`);
  assert.ok(described >= 180, `${described} described`);
});

test("wilder, mind blade, and calculator values", () => {
  assert.deepEqual([1, 3, 7, 11, 15, 19].map((l) => PSI.wilderStats(l).surge), [1, 2, 3, 4, 5, 6]);
  assert.equal(PSI.enervationChance(3), 15);
  assert.equal(PSI.wilderStats(12).euphoria, 2);
  assert.deepEqual([1, 4, 8, 20].map((l) => PSI.mindBlade(l).enhancement), [0, 1, 2, 5]);
  assert.deepEqual([3, 7, 11, 19].map((l) => PSI.mindBlade(l).strike), [1, 2, 3, 5]);
  assert.equal(PSI.mindBlade(10, { shape: "twin" }).enhancement, 1);
  assert.deepEqual(PSI.mindBlade(6, { abilities: ["keen", "vicious"] }).abilities, ["keen"]);
  assert.equal(runProcedure("dispel", { casterLevel: 15 }).formula, "1d20 + 10");
  assert.match(runProcedure("wild-surge", { classes: [{ name: "Wilder", level: 11 }] }).lines[0], /\+4.*1–20.*lose 11/);
  assert.match(runProcedure("forbidden-school", { forbidden: "Necromancy" }).lines[0], /no DC bonus/);
});

test("focus, psicrystal, and mind blade apply in preparation", async () => {
  const items = [cls("Psion", 11), feat("Psionic Dodge"), feat("Psicrystal Affinity"), feat("Empower Power")];
  const base = await prepareActor(hero(items));
  assert.equal(PSI.manifesterFor(base, PW.powerInfo(thrust())).dc, 14);
  assert.equal(PSI.knownMetapsionics(base)[0].key, "empower");
  const on = await prepareActor(hero(items, { rules: { subsystems: { psi: { focused: true, crystal: { personalities: ["Hero"] } } } } }));
  assert.equal(at(on).ac.normal, at(base).ac.normal + 1);
  assert.equal(at(on).savingThrows.fort.total, at(base).savingThrows.fort.total + 2);
  assert.equal(on.system.skills.spt.total, base.system.skills.spt.total + 2);
  const st = PSI.psicrystalStats(base);
  assert.deepEqual([st.naturalArmor, st.int, st.sr, st.hp], [5, 11, 16, Math.floor(at(base).hp.max / 2)]);

  const sk = await prepareActor(hero([cls("Soulknife", 8), ...PSI.mindBladeItems(8, { abilities: ["keen"] })], { rules: { subsystems: { psi: { blade: { charged: true, abilities: ["keen"] } } } } }));
  const d = sk.items.getName("Mind Blade").system.derived;
  assert.equal(d.attackBonuses[0], 6 + 3 + 2 + 1);
  assert.equal(d.threat, 17);
  assert.ok(d.onHit.some((h) => h.strike));
});

/* ---------- Warlock ---------- */

test("blast shapes, essences, and invocations", async () => {
  const e = W.parseEssence(W.invocationInfo(essence()), 8);
  assert.equal(e.type, "cold");
  assert.equal(e.rider.save.ability, "fort");
  assert.equal(e.rider.conditions[0].key, "sickened");
  const s = W.parseBlastShape(W.invocationInfo(shape()), 8);
  assert.equal(s.mode, "area");
  assert.equal(s.save, "ref");
  const a = await prepareActor(hero([cls("Warlock", 8), essence(), shape(), ward()], { rules: { subsystems: { warlock: { essence: "test chill" } } } }));
  const setup = W.blastSetup(a);
  assert.equal(setup.essence.name, "Test Chill");
  assert.equal(setup.dc, 15);
  assert.equal(setup.srCheck, 8);
  assert.ok(buildWarlockAttackRows(a)[0].derived.onHit.length);
  const p = W.invocationPlan(a, W.invocationInfo(ward()));
  assert.equal(val(p.changes, "skill:blf"), 4);
  assert.equal(p.rounds, 14400);
});

/* ---------- Artificer ---------- */

test("infusions and crafting helpers", async () => {
  assert.equal(INF.infusionEffect(infusion("Test Hone", "Weapon touched", "The weapon gains an enhancement bonus of +1 per four caster levels (maximum +5)."), 12).enhancement, 3);
  assert.equal(INF.infusionEffect(infusion("Repair Light Damage", "Construct touched", ""), 10).plan.heal, "1d8 + 5");
  const b = INF.infusionEffect(infusion("Test Might", "Creature touched", "The subject gains a +4 enhancement bonus to Strength.", { "Saving Throw": "Will negates (harmless)" }), 6);
  assert.ok(b.own);
  assert.equal(val(b.plan.changes, "str"), 4);
  const a = await prepareActor(hero([cls("Artificer", 6)]));
  assert.ok(INF.artificerCraftKinds(a).includes("wand"));
  assert.ok(!INF.artificerCraftKinds(a).includes("ring"));
  assert.equal(INF.umdBonus(a), a.system.skills.umd.total + 2);
  const q = INF.artificerQuote({ kind: "wondrous", marketPriceGp: 2000, casterLevel: 5 }, 50);
  assert.deepEqual([q.xp, q.fromReserve, q.xpPaid, q.reserveLeft], [80, 50, 30, 0]);
  assert.equal(INF.retainedEssence(2500), 100);
});

/* ---------- Martial ---------- */

test("maneuver parsing and stances", async () => {
  const ctx = { level: 8, mods: { str: 3 } };
  assert.equal(MAR.maneuverEffects(strike(), ctx).strike.extra[0].formula, "2d6");
  const bash = MAR.maneuverEffects(stunner(), ctx).strike;
  assert.equal(bash.dc, 15);
  assert.equal(bash.rider.conditions[0].key, "stunned");
  assert.equal(MAR.maneuverEffects(counter(), ctx).counter.kind, "ac");
  const b = MAR.maneuverEffects(boost(), ctx).boost;
  assert.ok(b.endOfTurn);
  assert.equal(b.extra.extraDamage[0].type, "fire");
  const base = await prepareActor(hero([cls("Warblade", 8), stance()]));
  const st = stance();
  st.system.active = true;
  st.system.toggleable = true;
  const on = await prepareActor(hero([cls("Warblade", 8), st]));
  assert.equal(at(on).savingThrows.will.total, at(base).savingThrows.will.total + 2);
  const list = ["a", "b", "c"];
  const deal = MAR.crusaderDeal(list, 5);
  assert.equal(deal.granted.length, 2);
  const next = MAR.crusaderAdvance(list, deal.granted, [deal.granted[0]], 5);
  assert.equal(next.granted.length, 3);
  assert.ok(MAR.crusaderAdvance(list, next.granted, next.expended, 5).refreshed);
});

/* ---------- Incarnum ---------- */

test("soulmelds scale with essentia and binds", async () => {
  assert.equal(meldshaperProfile("soulborn", 8).ability, "cha");
  assert.equal(val(INC.soulmeldEffects("Test Gloves", MELD, 0).changes, "skill:spt"), 2);
  assert.equal(val(INC.soulmeldEffects("Test Gloves", MELD, 2).changes, "skill:spt"), 6);
  assert.equal(INC.soulmeldEffects("Test Gloves", MELD, 2).natural.length, 0);
  assert.equal(INC.soulmeldEffects("Test Gloves", MELD, 2, "hands").natural[0].damage, "1d6");
  const items = [cls("Soulborn", 8), meld()];
  const abilities = { ...abil(), cha: { value: 18 } };
  const base = await prepareActor(hero(items, { abilities }));
  const a = await prepareActor(hero(items, { abilities, incarnum: { shaped: [{ name: "Test Gloves", className: "Soulborn", chakra: "hands", bind: "hands", essentia: 2 }] } }));
  assert.equal(a.system.skills.spt.total, base.system.skills.spt.total + 6);
  assert.equal(INC.shapedEffects(a)[0].dc, 10 + 2 + 4);
  assert.equal(ACT.wantedGrants(ACT.collectEffects(a))[0].count, 2);
});

/* ---------- Pact, shadow, truenaming ---------- */

test("binder, shadowcaster, and truenamer rules", async () => {
  const v = PACT.parseVestige(vestige());
  assert.deepEqual([v.short, v.level, v.dc, v.abilities.length], ["Zorb", 1, 20, 2]);
  const spit = PACT.vestigeAbility(v.abilities[1], { level: 6, mods: {} }).active;
  assert.equal(spit.plan.damage.formula, "6d6");
  assert.equal(spit.cooldown, 5);
  assert.deepEqual([1, 8, 14, 20].map(PACT.maxVestiges), [1, 2, 3, 4]);
  const items = [cls("Binder", 6), vestige()];
  const base = await prepareActor(hero(items));
  const bound = await prepareActor(hero(items, { specialClasses: { binder: { active: [v.name] } }, rules: { subsystems: { pact: { augments: ["ac", "ac"] } } } }));
  assert.equal(bound.system.skills.spt.total, base.system.skills.spt.total + 4);
  assert.equal(at(bound).ac.normal, at(base).ac.normal + 2);
  assert.ok(S.isImmune(bound, "fear"));
  assert.equal(PACT.bindingBonus(bound), 9);

  const m = PACT.parseMystery(mystery());
  assert.deepEqual([m.tier, m.path, m.level], ["apprentice", "Test Path", 1]);
  assert.equal(PACT.mysteryPlan(m, { level: 8 }).damage.formula, "5d6");
  assert.deepEqual(PACT.mysteryCasting("apprentice", 7), { uses: 2, kind: "spell-like", allowed: true });
  assert.equal(PACT.mysteryCasting("apprentice", 13).uses, 3);
  assert.equal(PACT.mysteryCasting("master", 12).allowed, false);

  const u = PACT.parseUtterance(utterance());
  assert.equal(val(PACT.utterancePlan(u, "normal", { level: 5 }).changes, "str"), 4);
  const rev = PACT.utterancePlan(u, "reverse", { level: 5 });
  assert.equal(val(rev.changes, "str"), -4);
  assert.equal(rev.save.ability, "will");
  assert.equal(PACT.truespeakDc(u, { cr: 10, extraTargets: 3 }), 41);
  assert.equal(PACT.truespeakDc(u, { cr: 15, repeats: 1 }), 47);
});

/* ---------- Runtime ---------- */

const cards = [];
const warnings = [];
const errors = [];
const hooks = {};
let d20 = 15;
let d100 = 50;
let queue = [];
let answers = {};
let confirm = true;
let prompts = [];

class FakeRoll {
  constructor(f) { this.formula = String(f); }
  async evaluate() {
    this.dice = [];
    const expr = this.formula.replace(/floor/g, "Math.floor").replace(/(\d*)d(\d+|%)/g, (_, c, s) => {
      const faces = s === "%" ? 100 : Number(s);
      const n = Number(c) || 1;
      const v = faces === 20 ? (queue.length ? queue.shift() : d20) : faces === 100 ? d100 : Math.ceil(faces / 2);
      this.dice.push({ total: v * n, faces, results: [{ result: v }] });
      return String(v * n);
    });
    this.terms = this.dice;
    this.total = Math.floor(Function(`return ${expr}`)());
    return this;
  }
}

class El {
  constructor(tag) { Object.assign(this, { tag, children: [], dataset: {}, innerHTML: "", textContent: "", classList: { add() {} } }); }
  appendChild(c) { this.children.push(c); return c; }
  prepend(c) { this.children.unshift(c); }
  remove() {}
  addEventListener(_e, fn) { this.click = () => fn({ preventDefault() {}, stopPropagation() {} }); }
  querySelector(sel) {
    if (sel.startsWith(".tab")) return this;
    if (sel === ".cts-rules-buttons") return (this.bar ??= this.appendChild(new El("div")));
    return null;
  }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
}

let seq = 0;
async function live(data) {
  const id = `a${++seq}`;
  const src = structuredClone({ type: "character", name: id, system: {}, items: [], flags: {}, ...data });
  src.items.forEach((i) => (i._id = `i${++seq}`));
  const Cls = await loadActorClass();
  const actor = Object.assign(new Cls({ type: src.type, name: src.name }), { id, uuid: `Actor.${id}`, isOwner: true, documentName: "Actor", prototypeToken: { disposition: 1 } });
  const apply = (o, patch) => {
    for (const [k, v] of Object.entries(patch)) {
      const cur = foundry.utils.getProperty(o, k);
      const obj = (x) => x && typeof x === "object" && !Array.isArray(x);
      foundry.utils.setProperty(o, k, obj(cur) && obj(v) ? foundry.utils.mergeObject(cur, structuredClone(v)) : structuredClone(v));
    }
  };
  const refresh = async () => {
    Object.assign(actor, structuredClone(src), { _source: src });
    actor.items = src.items.map((i) => Object.assign(new Item(i), { system: structuredClone(i.system || {}) }));
    actor.items.get = (k) => actor.items.find((i) => i.id === k);
    actor.items.getName = (n) => actor.items.find((i) => i.name === n);
    for (const i of actor.items) {
      i.parent = i.actor = actor;
      i.system.effectiveEnhancement = effectiveItemEnhancement(i.system);
      i.update = (patch) => actor.updateEmbeddedDocuments("Item", [{ _id: i.id, ...patch }]);
      i.delete = () => actor.deleteEmbeddedDocuments("Item", [i.id]);
    }
    actor.prepareBaseData();
    actor.prepareDerivedData();
  };
  actor.getFlag = (s, k) => src.flags[s]?.[k];
  actor.getRollData = () => actor.system;
  actor.getActiveTokens = () => [];
  actor.toObject = () => structuredClone(src);
  actor.update = async (patch) => { apply(src, patch); await refresh(); return actor; };
  actor.createEmbeddedDocuments = async (_t, list) => {
    const add = list.map((i) => ({ ...structuredClone(i), _id: `i${++seq}` }));
    src.items.push(...add);
    await refresh();
    return add.map((i) => actor.items.get(i._id));
  };
  actor.updateEmbeddedDocuments = async (_t, list) => { for (const { _id, ...p } of list) apply(src.items.find((i) => i._id === _id), p); await refresh(); };
  actor.deleteEmbeddedDocuments = async (_t, ids) => { src.items = src.items.filter((i) => !ids.includes(i._id)); await refresh(); };
  actor.delete = async () => game.actors.splice(game.actors.indexOf(actor), 1);
  await refresh();
  game.actors.push(actor);
  return actor;
}

const target = (...list) => (game.user.targets = new Set(list.map((actor) => ({ actor, id: actor.id, name: actor.name }))));
const last = () => cards.at(-1) || "";
const hp = (a) => at(a).hp.value;
const cond = (a, k) => Boolean(a.system.details.status.conditions[k]);
const use = (a, name) => S.runItemUseHandlers(a.items.getName(name), a, {});
const fire = async (h, ...args) => { for (const fn of hooks[h] || []) await fn(...args); };
function sheet(actor) {
  const root = new El("root");
  for (const fn of hooks.renderActorSheet) fn({ actor, isEditable: true }, root);
  const els = root.all();
  return {
    panels: els.filter((e) => e.dataset.ctsPanel).map((e) => e.dataset.ctsPanel),
    html: els.map((e) => e.innerHTML).join(""),
    click: (label) => {
      const b = els.find((e) => e.tag === "button" && String(e.textContent).startsWith(label));
      assert.ok(b, `button ${label} in ${els.filter((e) => e.tag === "button").map((e) => e.textContent).join("|")}`);
      return b.click();
    },
  };
}

let RT;
async function runtime() {
  if (RT) return RT;
  globalThis.Roll = FakeRoll;
  foundry.dice = { Roll: FakeRoll };
  foundry.utils.escapeHTML = (s) => String(s);
  globalThis.ChatMessage = { getSpeaker: () => ({}), getWhisperRecipients: () => [], create: async (d) => { cards.push(d.content); return d; } };
  foundry.documents = { ChatMessage: globalThis.ChatMessage };
  foundry.applications.api.DialogV2 = {
    confirm: async () => confirm,
    wait: async ({ content, buttons }) => {
      prompts.push(content);
      if (prompts.length > 20) throw new Error(`prompt loop: ${warnings.at(-1)}`);
      const elements = {};
      for (const m of content.matchAll(/<input type="(\w+)" name="([^"]+)"(?: value="([^"]*)")?( checked)?/g)) elements[m[2]] = { value: answers[m[2]] ?? m[3], checked: answers[m[2]] ?? Boolean(m[4]) };
      for (const m of content.matchAll(/<select name="([^"]+)">([\s\S]*?)<\/select>/g)) {
        const sel = /value="([^"]*)" selected/.exec(m[2]) || /value="([^"]*)"/.exec(m[2]);
        elements[m[1]] = { value: String(answers[m[1]] ?? sel?.[1]) };
      }
      return buttons[0].callback(null, { form: { elements } });
    },
  };
  globalThis.Hooks = { on: (n, f) => (hooks[n] ??= []).push(f), once() {}, call() {}, callAll() {} };
  globalThis.ui = { notifications: { warn: (m) => warnings.push(m), info() {}, error: (m) => errors.push(m) } };
  globalThis.fromUuid = async (u) => game.actors.find((a) => a.uuid === u) || null;
  globalThis.fromUuidSync = (u) => game.actors.find((a) => a.uuid === u) || null;
  globalThis.canvas = { ready: false, scene: null, grid: { size: 100 }, tokens: { placeables: [], controlled: [] } };
  globalThis.HTMLElement = El;
  globalThis.document = { createElement: (t) => new El(t) };
  globalThis.Folder = { create: async (d) => ({ ...d, id: "f" }) };
  globalThis.Actor.create = (d) => live(d);
  game.user = { id: "gm", isGM: true, targets: new Set() };
  game.users = Object.assign([game.user], { activeGM: game.user, get: () => game.user });
  game.time = { worldTime: 1000 };
  game.scenes = Object.assign([], { get: () => null });
  game.actors = Object.assign([], { get: (id) => game.actors.find((a) => a.id === id) });
  game.folders = [];
  game.packs = [];
  game.items = [];
  console.error = (...a) => errors.push(a.map((x) => x?.stack || x).join(" "));
  RT = {
    R: await import("../module/utils/subsystems-runtime.mjs"),
    P: await import("../module/utils/subsystems-psionics.mjs"),
    W: await import("../module/utils/subsystems-warlock.mjs"),
    M: await import("../module/utils/martial-runtime.mjs"),
    B: await import("../module/utils/subsystems-pact.mjs"),
    Q: await import("../module/utils/quick-attack.mjs"),
    use: await import("../module/helpers/martial-maneuver-use.mjs"),
    blast: await import("../module/hooks/warlock-combat.mjs"),
    inf: await import("../module/hooks/infusion-cast.mjs"),
  };
  (await import("../module/hooks/ext/subsystems-hooks.mjs")).register();
  return RT;
}
const reset = () => { d20 = 15; d100 = 50; queue = []; answers = {}; confirm = true; prompts = []; target(); game.combat = null; };

test("manifesting in play", async () => {
  const { P, R } = await runtime();
  reset();
  const a = await live(hero([cls("Psion", 10), thrust(), screen(), vigor(), feat("Twin Power"), feat("Psicrystal Affinity"), power("Claws of the Beast", 1, SELF, "", "", "Psychometabolism")]));
  const t = await live(foe());
  const pp = PSI.ppNow(a);
  target(t);
  answers = { aug0: 4 };
  d20 = 2;
  assert.ok(await use(a, "Mind Thrust"));
  assert.match(prompts[0], /value="9"/);
  assert.doesNotMatch(prompts[0], /value="10"/);
  assert.equal(PSI.ppNow(a), pp - 5);
  assert.match(last(), /DC <strong>16</);
  assert.equal(hp(t), 275);

  reset();
  answers = { aug0: 2 };
  await use(a, "Force Screen");
  assert.equal(at(a).ac.normal, 19);
  answers = { aug0: 2 };
  await use(a, "Vigor");
  assert.equal(at(a).hp.tempSources[0].amount, 15);
  answers = {};
  await use(a, "Claws of the Beast");
  assert.ok(a.items.some((i) => ACT.grantOf(i)));

  d20 = 5;
  await P.gainFocus(a);
  assert.ok(!PSI.isFocused(a));
  d20 = 19;
  await sheet(a).click("Gain focus");
  assert.ok(PSI.isFocused(a));
  target(t);
  d20 = 2;
  answers = { m_twin: true };
  const before = PSI.ppNow(a);
  await use(a, "Mind Thrust");
  assert.equal(PSI.ppNow(a), before - 7);
  assert.equal(hp(t), 265);
  assert.ok(!PSI.isFocused(a));

  reset();
  answers = { p0: "Nimble" };
  const init = at(a).init.total;
  await sheet(a).click("Create psicrystal");
  assert.ok(P.crystalOf(a));
  assert.equal(at(a).init.total, init + 2);
  assert.ok(at(P.crystalOf(a)).traits.improvedEvasion);

  await a.update({ "system.attributes.hp.tempSources": [], "system.attributes.hp.temp": 0 });
  await R.applyBuff(a, "Timeless Body", { extra: { invulnerable: true }, rounds: 1 });
  await R.hurt(a, 10);
  assert.equal(hp(a), 100);
  await R.applyBuff(a, "Timeless Body", { extra: { absorb: 6 }, rounds: 1 });
  await R.hurt(a, 10);
  assert.equal(hp(a), 96);
  assert.ok(!R.hasBuff(a, "Timeless Body"));
  assert.deepEqual(errors, []);
});

test("wild surge and psychic strike in play", async () => {
  const { Q } = await runtime();
  reset();
  const w = await live(hero([cls("Wilder", 7), thrust()]));
  const t = await live(foe());
  target(t);
  const pp = PSI.ppNow(w);
  answers = { aug0: 3, surge: 3 };
  queue = [2];
  await use(w, "Mind Thrust");
  assert.equal(PSI.ppNow(w), pp - 1);
  assert.equal(hp(t), 280);
  assert.ok(w.items.getName("Surging Euphoria"));
  d100 = 15;
  await use(w, "Mind Thrust");
  assert.equal(PSI.ppNow(w), pp - 9);
  assert.ok(cond(w, "dazed"));

  reset();
  const sk = await live(hero([cls("Soulknife", 7)]));
  const left = hp(t);
  await sheet(sk).click("Form blade");
  await sheet(sk).click("Charge psychic strike");
  const atk = Q.usableAttacks(sk, { meleeOnly: true }).find((x) => x.name === "Mind Blade");
  const res = await Q.quickAttack(sk, t, atk);
  assert.ok(res.hit);
  assert.equal(hp(t), left - res.damage - 8);
  assert.ok(!PSI.psiState(sk).blade.charged);
  assert.deepEqual(errors, []);
});

test("warlock in play", async () => {
  const { blast, W: WR } = await runtime();
  reset();
  const a = await live(hero([cls("Warlock", 8), essence(), shape(), ward()]));
  const hard = await live(foe({ sr: { value: 40 } }));
  target(hard);
  const r = await blast.resolveWarlockBlastCast({ caster: a });
  assert.ok(!r.hit);
  assert.equal(hp(hard), 300);
  assert.ok(await WR.blastWindowCheck(hard, buildWarlockAttackRows(a)[0].derived.subBlast));

  const t = await live(foe());
  target(t);
  await sheet(a).click("Test Chill");
  queue = [15, 2];
  await sheet(a).click("Fire");
  assert.equal(hp(t), 288);
  assert.ok(cond(t, "sickened"));
  await sheet(a).click("Test Wave");
  queue = [2, 2];
  await sheet(a).click("Fire");
  assert.equal(hp(t), 276);
  target();
  const blf = a.system.skills.blf.total;
  assert.ok(await use(a, ward().name));
  assert.equal(a.system.skills.blf.total, blf + 4);
  assert.deepEqual(errors, []);
});

test("artificer in play", async () => {
  const { inf } = await runtime();
  reset();
  const a = await live(hero([cls("Artificer", 8), sword()], { currency: { gp: 5000 } }));
  const w = a.items.getName("Longsword");
  const base = w.system.derived.attackBonuses[0];
  const cast = (spell) => inf.applyInfusionItemCast({ spell, caster: a, targets: [{ actor: a }], casterLevel: 8, selections: [{ actorUuid: a.uuid, itemId: w.id }] });
  await cast(infusion("Test Hone", "Weapon touched", "The weapon gains an enhancement bonus of +1 per four caster levels (maximum +5)."));
  assert.equal(a.items.get(w.id).system.derived.attackBonuses[0], base + 2);
  await cast(infusion("Test Ember", "Weapon touched", "Attacks with the weapon deal an extra 1d6 points of fire damage."));
  assert.equal(a.items.get(w.id).system.derived.extraDamage[0].type, "fire");
  await cast(infusion("Test Might", "Creature touched", "The subject gains a +4 enhancement bonus to Strength.", { "Saving Throw": "Will negates (harmless)" }));
  assert.equal(a.system.abilities.str.effective, 20);
  const reserve = a.system.specialClasses.artificer.craftReserve;
  answers = { name: "Test Scroll", kind: "scroll", sl: 1, cl: 4, emulate: false, pay: true };
  await sheet(a).click("Create item");
  assert.ok(a.items.getName("Test Scroll"));
  assert.equal(a.system.specialClasses.artificer.craftReserve, reserve - 4);
  answers = {};
  await sheet(a).click("Use Magic Device");
  assert.match(last(), /DC 20/);
  await sheet(a).click("Retain essence");
  assert.equal(a.system.specialClasses.artificer.craftReserve, reserve);
  assert.deepEqual(errors, []);
});

test("maneuvers in play", async () => {
  const { use: U, Q } = await runtime();
  reset();
  const list = [strike(), stunner(), counter(), boost()];
  const names = list.map((m) => m.name);
  const a = await live(hero([cls("Warblade", 8), sword(), ...list, stance()], { specialClasses: { warblade: { maneuversKnown: names, maneuversReadied: names } } }));
  const t = await live(foe());
  target(t);
  await U.initiateMartialManeuver(a, a.items.getName("Test Cleave"));
  assert.equal(hp(t), 300 - 13);
  queue = [15, 2];
  await U.initiateMartialManeuver(a, a.items.getName("Test Bash"));
  assert.ok(cond(t, "stunned"));
  await U.initiateMartialManeuver(a, a.items.getName("Test Flame"));
  assert.equal(a.items.getName("Longsword").system.derived.extraDamage[0].formula, "1d6");
  const combat = { id: "c1", round: 1, started: true, combatants: [{ actor: a }, { actor: t }] };
  game.combat = combat;
  await fire("updateCombat", { ...combat, combatant: { actor: a } }, { turn: 0 }, {});
  await fire("updateCombat", { ...combat, combatant: { actor: t } }, { turn: 1 }, {});
  assert.equal(a.items.filter((i) => i.type === "buff").length, 0);
  queue = [14];
  const hit = await Q.quickAttack(t, a, Q.bestAttack(t));
  assert.ok(hit.hit);
  assert.match(last(), /sub-counter/);
  target();
  await U.initiateMartialManeuver(a, a.items.getName("Test Guard"));
  assert.equal(hp(a), 100);
  assert.equal(MAR.martialLists(a, "warblade").expended.length, 4);
  assert.ok(await U.recoverMartialManeuvers(a, "warblade"));
  assert.equal(MAR.martialLists(a, "warblade").expended.length, 0);
  await U.setMartialStance(a, a.items.getName("Test Poise"), true);
  assert.match(sheet(a).html, /active/);

  const sage = await live(hero([cls("Swordsage", 5)], { specialClasses: { swordsage: { maneuversExpended: ["x", "y"] } } }));
  await U.recoverMartialManeuvers(sage, "swordsage");
  assert.deepEqual(MAR.martialLists(sage, "swordsage").expended, ["y"]);
  const cr = await live(hero([cls("Crusader", 5)], { specialClasses: { crusader: { maneuversReadied: ["x", "y", "z"] } } }));
  game.combat = { ...combat, id: "c2", combatants: [{ actor: cr }] };
  await fire("updateCombat", { ...game.combat, combatant: { actor: cr } }, { turn: 0 }, {});
  assert.equal(E.subState(cr).martial.granted.length, 2);
  await fire("updateCombat", { ...game.combat, combatant: { actor: cr } }, { turn: 0 }, {});
  assert.equal(E.subState(cr).martial.granted.length, 3);
  assert.deepEqual(errors, []);
});

test("incarnum, pacts, mysteries, and utterances in play", async () => {
  await runtime();
  reset();
  const t = await live(foe());
  const sh = await live(hero([cls("Incarnate", 8), meld()], { incarnum: { shaped: [{ name: "Test Gloves", className: "Incarnate", chakra: "hands", bind: "hands", essentia: 0 }] } }));
  const spt = sh.system.skills.spt.total;
  await sheet(sh).click("+");
  assert.equal(sh.system.skills.spt.total, spt + 2);

  const b = await live(hero([cls("Binder", 6), vestige()]));
  d20 = 2;
  assert.ok(await use(b, vestige().name));
  assert.match(last(), /poor pact/);
  const will = at(b).savingThrows.will.total;
  await sheet(b).click("Defy");
  assert.equal(at(b).savingThrows.will.total, will - 1);
  target(t);
  game.combat = { id: "c3", started: true, round: 1, combatants: [] };
  await sheet(b).click("Use");
  assert.equal(hp(t), 282);
  assert.ok(sheet(b).panels.includes("sub-binder"));
  const plan = { isLong: true, actorPatch: {}, itemUpdates: [], summaryLines: [] };
  S.runRestHooks(b, plan);
  assert.deepEqual(plan.actorPatch["system.specialClasses.binder.active"], []);

  reset();
  await new Promise((r) => setTimeout(r, 900));
  assert.ok(sh.items.some((i) => ACT.grantOf(i)?.key));

  const sc = await live(hero([cls("Shadowcaster", 4), mystery()]));
  target(t);
  d20 = 2;
  assert.ok(await use(sc, "Test Shade"));
  assert.equal(hp(t), 270);
  confirm = false;
  await use(sc, "Test Shade");
  assert.equal(hp(t), 270);

  reset();
  const tn = await live(hero([cls("Truenamer", 6), utterance()]));
  await use(tn, "Test Word");
  assert.equal(tn.system.abilities.str.effective, 20);
  target(t);
  answers = { which: "reverse" };
  queue = [19, 2];
  await use(tn, "Test Word");
  assert.match(last(), /DC 23/);
  assert.equal(t.system.abilities.str.effective, 6);
  assert.deepEqual(sheet(tn).panels, ["sub-true"]);
  assert.deepEqual(errors, []);
});

test("maneuvers imported as spells are recognized and converted", async () => {
  const M = await import("../module/helpers/martial-maneuvers.mjs");
  const doc = (name, castingTime, duration) => ({ name, type: "spell", system: { school: "Iron Heart", spellLevel: 1, castingTime, range: { value: "Melee attack" },
    description: `<p><strong>Duration:</strong> ${duration}</p><p><strong>Components:</strong> junk</p><p>You make two melee attacks.</p>` } });
  assert.equal(M.parseMartialManeuver(doc("Test Recovery", "1 immediate action", "Instantaneous")).type, "counter");
  assert.equal(M.parseMartialManeuver(doc("Test Boost", "1 swift action", "End of turn")).type, "boost");
  const stance = M.martialManeuverItemData(doc("Test Form", "1 swift action", "Stance"));
  assert.equal(stance.type, "feature");
  assert.equal(stance.system.featureType, "stance");
  assert.ok(!stance.system.description.includes("junk"));
  const fx = MAR.maneuverEffects(doc("Test Strike", "1 standard action", "Instantaneous"));
  assert.equal(fx.strike.attacks, 2);
  assert.equal(fx.headers.range, "Melee attack");
});
