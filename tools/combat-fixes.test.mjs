import test from "node:test";
import assert from "node:assert/strict";
import { prepareActor, cls, feat, feature, loadActorClass } from "./actor-harness.mjs";

await loadActorClass();
const T = await import("../module/helpers/combat-traits.mjs");
const R = await import("../module/helpers/combat-resolution.mjs");
const M = await import("../module/helpers/combat-attack-mods.mjs");
const F = await import("../module/helpers/combat-flow.mjs");
const Man = await import("../module/helpers/combat-maneuvers.mjs");
const Aoo = await import("../module/helpers/aoo-provoke.mjs");
const Sneak = await import("../module/helpers/sneak-attack.mjs");
const Feats = await import("../module/helpers/combat-feats.mjs");
const { buildWeaponDerived } = await import("../module/helpers/combat-rules.mjs");
const { isLightWeapon, resolveRoundModifiers } = await import("../module/helpers/table-combat.mjs");
const { applyDamageReduction, sneakDiceForClasses } = await import("../module/helpers/open-rules.mjs");
const { mountedArcheryPenalty } = await import("../module/helpers/mount-rules.mjs");
const { ammoExpendedAfter } = await import("../module/helpers/ammo-recovery.mjs");
const { chatCardButtonsHtml, parseDamageFromChatHtml } = await import("../module/helpers/chat-card-actions.mjs");
const { critImmuneType } = await import("../module/helpers/phb-rest.mjs");

const sword = (name = "Longsword", system = {}) => ({ name, type: "weapon", system: { equipped: true, weaponType: "martial", weaponSubtype: "melee", damageFormula: "1d8", damageType: "slashing", critRange: 19, critMultiplier: 2, ...system } });
const bow = () => sword("Longbow", { weaponSubtype: "ranged", damageType: "piercing", critRange: 20, critMultiplier: 3 });
const cond = (...keys) => ({ details: { status: { conditions: Object.fromEntries(keys.map((k) => [k, true])) } } });
const abil = { str: { value: 14 }, dex: { value: 14 }, con: { value: 12 }, int: { value: 10 }, wis: { value: 14 }, cha: { value: 10 } };
const hp = { hp: { value: 40, max: 40 } };
const make = (items = [], system = {}, extra = {}) => prepareActor({ system: { abilities: structuredClone(abil), attributes: structuredClone(hp), ...system }, items, ...extra });
const der = (a, name = "Longsword") => a.items.getName(name).system.derived;

test("uncanny dodge", async () => {
  const flat = { attributes: { ...structuredClone(hp), combat: { flatFooted: true } } };
  const plain = await make([cls("Fighter", 5)], flat);
  const barb = await make([cls("Barbarian", 5)], flat);
  assert.equal(R.getTargetDefense(plain.system).deniedDex, true);
  assert.equal(R.getTargetDefense(barb.system).deniedDex, false);
  assert.equal(Sneak.targetDeniedDex(barb.system), false);
  assert.equal(T.canBeFlanked(barb, plain), false);
  assert.equal(T.canBeFlanked(plain, barb), true);
  assert.equal(T.canBeFlanked(barb, await make([cls("Rogue", 9)])), true);
  const given = { attributes: { traits: { uncannyDodge: true }, combat: { flatFooted: true }, ac: { normal: 15, flatFooted: 12 } } };
  assert.equal(R.getTargetDefense(given).ac, 15);
});

test("sneak attack sources and blockers", async () => {
  assert.equal(sneakDiceForClasses([cls("Rogue", 5), cls("Assassin", 3), cls("Arcane Trickster", 4), cls("Blackguard", 7)]), 3 + 2 + 2 + 2);
  assert.equal(sneakDiceForClasses([cls("Custom", 5, { featuresByLevel: { 1: ["Sneak attack +1d6"], 3: ["Sneak attack +2d6"], 7: ["Sneak attack +3d6"] } })]), 2);
  assert.equal(sneakDiceForClasses([feature("Sneak attack +4d6")]), 4);
  assert.equal(sneakDiceForClasses([cls("Rogue", 5), feature("Sneak attack +3d6")]), 3);
  const rogue = await make([cls("Rogue", 5)]);
  const foe = (attributes) => ({ system: { attributes } });
  const el = (t) => Sneak.sneakAttackEligibility({ attacker: rogue, target: t, flanking: true });
  assert.equal(el(foe({})).eligible, true);
  assert.equal(el(foe({ combat: { concealment: 20 } })).eligible, false);
  assert.equal(el(foe({ fortification: 100 })).eligible, false);
  assert.equal(el(foe({ fortification: 25 })).fortification, 25);
});

test("weapon classification, immunity, DR", () => {
  for (const n of ["Sword, short", "Mace, light", "Hammer, light", "Kama", "Unarmed strike", "Pick, light", "Axe, throwing", "Dagger, punching", "Sai", "Sap"]) assert.equal(isLightWeapon({}, n), true, n);
  for (const n of ["Longsword", "Mace, heavy", "Greatsword", "Saint's blade"]) assert.equal(isLightWeapon({}, n), false, n);
  assert.equal(critImmuneType("Plant"), true);
  const dr = [{ amount: 5, bypass: "silver" }];
  assert.equal(applyDamageReduction(10, { material: "Alchemical silver", dr }).amount, 10);
  assert.equal(applyDamageReduction(10, { material: "alchemicalSilver", dr }).amount, 10);
  assert.equal(applyDamageReduction(10, { bypass: ["silver"], dr }).amount, 10);
  assert.equal(applyDamageReduction(10, { dr }).amount, 5);
});

test("modifiers and multipliers", async () => {
  const w = { weaponSubtype: "melee", damageFormula: "1d8", critMultiplier: 2 };
  assert.equal(buildWeaponDerived(w, { bab: 5, higherGround: true }).attackBonuses[0], 6);
  const charger = await make([cls("Fighter", 4), feat("Improved Trip")], { attributes: { combat: { posture: "charge" } } });
  assert.match(Man.buildManeuverRoll("bullrush", charger).rolls[0].breakdown, /\+2 Charge/);
  assert.match(Man.buildManeuverRoll("trip", charger).rolls[1].breakdown, /\+4 Improved Trip/);
  const flurry = buildWeaponDerived({ ...w, damageFormula: "1d6" }, { bab: 6, monkLevel: 8, flurry: true, itemName: "Kama" });
  assert.deepEqual(flurry.attackBonuses, [7, 7, 2]);
  assert.equal(resolveRoundModifiers({ pointBlank: true }, {}, 5).pointBlank, false);
  assert.equal(resolveRoundModifiers({ pointBlank: true }, { pointBlankShot: true }, 5).pointBlank, true);
  const lance = buildWeaponDerived(w, { bab: 5, itemName: "Lance", mounted: true, mountCharging: true });
  assert.equal(lance.multiplier, 3);
  assert.equal(R.weaponDamageFormula(lance, lance.damageFormulaNoSneak, 0, 3), R.composeDamageFormula("1d8", 0, 3));
  assert.equal(R.weaponDamageFormula({}, "1d8 + 1d6 + 2", 0, 2), R.composeDamageFormula("1d8 + 2", 0, 2, "1d6"));
  assert.equal(M.hitDamage(-2, "1d4 - 3"), 1);
  assert.equal(M.hitDamage(0, "0"), 0);
  assert.equal(mountedArcheryPenalty("moved"), 0);
  assert.equal(mountedArcheryPenalty("double"), -4);
  assert.equal(ammoExpendedAfter(20, 17, 2), 5);
  assert.equal(ammoExpendedAfter(17, 20, 2), null);
  assert.match(chatCardButtonsHtml({ damage: 4, nonlethal: true }), /data-nonlethal="true".*nonlethal damage/);
  assert.equal(parseDamageFromChatHtml("Damage bludgeoning nonlethal: <strong>4</strong>").nonlethal, true);
});

test("conditions", async () => {
  const items = () => [cls("Fighter", 4), sword(), bow()];
  const base = await make(items());
  const prone = await make(items(), cond("prone"));
  assert.equal(der(prone).attackBonuses[0], der(base).attackBonuses[0] - 4);
  assert.equal(der(prone, "Longbow").attackBonuses[0], der(base, "Longbow").attackBonuses[0]);
  assert.equal((await make(items(), cond("deafened"))).system.attributes.init.total, base.system.attributes.init.total - 4);
  for (const k of ["pinned", "helpless"]) {
    const a = await make(items(), cond(k));
    assert.equal(R.getTargetDefense(a.system).ac, R.getTargetDefense(a.system, { isRanged: true }).ac - 4, k);
  }
  const blind = await make(items(), cond("blinded"));
  assert.equal(blind.system.attributes.missChance, 50);
  const atk = R.collectAvailableAttacks(base)[0];
  assert.equal(M.attackMatchup(blind, base, atk).missChance, 50);
  const inv = await make(items(), cond("invisible"));
  const m = M.attackMatchup(inv, base, atk);
  assert.equal(m.attackMod, 2);
  assert.equal(m.defense.deniedDex, true);
  assert.equal(M.attackMatchup(base, inv, atk).missChance, 50);
  const ghost = await make([], cond("incorporeal"));
  assert.equal(M.incorporealMissChance(base, ghost, atk), 100);
  assert.equal(M.incorporealMissChance(base, ghost, { ...atk, derived: { magic: true } }), 50);
  assert.equal(M.incorporealMissChance(base, ghost, { ...atk, derived: { magic: true, ghostTouch: true } }), 0);
  assert.deepEqual([5, 15, 30, 60, 90].map((n) => M.confusionBehavior(n).key), ["attackSource", "normal", "babble", "flee", "attackNearest"]);
});

test("per-target contracts and feats", async () => {
  const a = await make([cls("Fighter", 6), sword("+1 Flaming Longsword", { enhancement: 1 }), bow(), feat("Smite", { changes: [{ key: "attack", formula: "2", condition: "vs:evil" }, { key: "damage", formula: "3", condition: "vs:evil" }] })]);
  const evil = await make([feat("Dodge"), feat("Mobility"), feat("Deflect Arrows")], { details: { alignment: "CE" }, rules: { combat: { dodgeTarget: "Actor.a" } } });
  a.uuid = "Actor.a";
  const [melee, ranged] = R.collectAvailableAttacks(a);
  const m = M.attackMatchup(a, evil, melee);
  assert.equal(m.attackMod, 2);
  assert.equal(m.damageMod, 3);
  assert.equal(m.defense.ac, evil.system.attributes.ac.normal + 1);
  assert.equal(M.attackMatchup(a, evil, melee, { aoo: "move" }).defense.ac, evil.system.attributes.ac.normal + 5);
  assert.equal(M.attackMatchup(a, evil, ranged, { intoMelee: true }).attackMod, -2);
  assert.equal(M.canDeflect(evil, ranged, m.defense, "r1"), true);
  assert.equal(M.extraRowsFor(melee.derived, evil)[0].type, "fire");
  const rows = { extraDamage: [{ formula: "2d6", vs: "evil" }, { formula: "1d10", onCrit: true }] };
  assert.equal(M.extraRowsFor(rows, evil).length, 1);
  assert.equal(M.extraRowsFor(rows, evil, { crit: true }).length, 2);
  assert.equal(M.extraRowsFor(rows, a).length, 0);
  const monk = await make([cls("Monk", 8), feat("Stunning Fist"), feat("Improved Grapple")]);
  assert.deepEqual(Feats.stunningFistProfile(monk), { max: 8, dc: 16 });
  assert.equal(monk.system.attributes.grapple.total, (await make([cls("Monk", 8)])).system.attributes.grapple.total + 4);
  const brawler = await make([feat("Improved Unarmed Strike")]);
  assert.equal(R.collectAvailableAttacks(brawler)[0].nonlethal, false);
});

test("proficiency", async () => {
  const plate = { name: "Full plate", type: "armor", system: { equipped: true, armorType: "heavy", acBonus: 8, checkPenalty: 6 } };
  const wiz = await make([cls("Wizard", 3), sword(), plate]);
  assert.equal(der(wiz).proficient, false);
  assert.equal(wiz.system.attributes.proficiency.armorPenalty, 6);
  const off = await make([cls("Wizard", 3), sword(), plate], { rules: { combat: { noProficiency: true } } });
  assert.equal(der(off).attackBonuses[0], der(wiz).attackBonuses[0] + 10);
  assert.equal(der(await make([cls("Wizard", 3), cls("Mystery Class", 1), sword()])).proficient, true);
  assert.equal(der(await make([cls("Wizard", 3), feat("Martial Weapon Proficiency (longsword)"), sword()])).proficient, true);
  assert.equal(der(await make([cls("Wizard", 3), sword()], {}, { type: "npc" })).proficient, true);
});

test("maneuver math", async () => {
  const a = await make([cls("Fighter", 4), sword()]);
  const big = await make([], { traits: { size: "huge" } });
  assert.ok(Man.maneuverBlocked("trip", a, big));
  assert.ok(Man.maneuverBlocked("disarm", a, big));
  assert.equal(Man.maneuverBlocked("disarm", big, a), "");
  assert.equal(Man.feintPenalty({ targetType: "Undead", targetInt: 10 }).value, -4);
  assert.equal(Man.feintPenalty({ targetType: "Animal", targetInt: 2 }).value, -8);
  assert.equal(Man.opposedWins(10, 5, 10, 4), true);
  assert.equal(Man.buildManeuverDefense("feint", a).bonus, a.system.skills.sen.total + 4);
  assert.deepEqual(Man.weaponDurability(sword()), { hardness: 10, hp: 5 });
});

test("attacks of opportunity", async () => {
  const guard = await make([cls("Fighter", 4), sword()], { attributes: { ...structuredClone(hp), combat: { flatFooted: true } } });
  assert.equal(Aoo.cannotMakeAoo(guard), true);
  const reflex = await make([cls("Fighter", 4), sword(), feat("Combat Reflexes")], { attributes: { ...structuredClone(hp), combat: { flatFooted: true } } });
  assert.equal(Aoo.cannotMakeAoo(reflex), false);
  const tok = (id, x, y, disposition, actor) => ({ id, x, y, document: { id, x, y, width: 1, height: 1, disposition }, actor });
  const g = tok("g", 0, 100, -1, reflex);
  const mover = tok("m", 100, 100, 1, await make());
  const path = [{ x: 100, y: 100 }, { x: 100, y: 200 }];
  assert.equal(Aoo.tokensProvokedByMove(mover, path, [g]).length, 1);
  assert.equal(Aoo.tokensProvokedByMove(mover, path, [g], { withdraw: true }).length, 0);
  assert.equal(Aoo.tokensProvokedByMove(mover, path, [g], { exemptId: "g" }).length, 0);
});

test("action economy, initiative, splash, massive damage", () => {
  const C = "system.attributes.combat";
  assert.equal(F.planActionSpend({}, "attack", { turnKey: "t" }).patch[`${C}.standardLeft`], false);
  assert.equal(F.planActionSpend({ standardLeft: false }, "attack", { turnKey: "t", lastAttackTurn: "t" }).patch[`${C}.moveLeft`], false);
  assert.ok(F.planActionSpend({ standardLeft: false }, "standard").warning);
  assert.ok(F.planActionSpend({}, "full", { surprise: true }).warning);
  const turns = [{ id: "a", initiative: 20 }, { id: "b", initiative: 15 }, { id: "c", initiative: 10 }];
  assert.equal(F.indexAfterMove(turns, "c", F.initiativeBefore(turns, turns[1], turns[2])), 1);
  assert.equal(F.indexAfterMove(turns, "a", F.initiativeBefore(turns, turns[2], turns[0])), 1);
  assert.equal(F.firstAwareIndex(turns, { active: true, aware: ["b"] }), 1);
  const names = ["Alchemist's fire (flask)", "Acid (flask)", "Holy water (flask)", "Tanglefoot bag", "Thunderstone"];
  assert.deepEqual(names.map((name) => F.splashWeaponFor({ type: "equipment", name })?.key), ["fire", "acid", "holy", "tanglefoot", "thunderstone"]);
  const holy = F.SPLASH_WEAPONS[2];
  assert.equal(F.splashHarms(holy, { system: { details: { creatureType: "Undead" } } }), true);
  assert.equal(F.splashHarms(holy, { system: { details: { creatureType: "Humanoid" } } }), false);
  assert.equal(M.massiveDamageThreshold("50", 200), 50);
  assert.equal(M.massiveDamageThreshold("halfMaxHp", 200), 100);
  assert.equal(M.massiveDamageThreshold("disabled", 200), 0);
});

/* ---------- Runtime smoke tests with stubbed dice and chat ---------- */

const docs = new Map();
const cards = [];
let dice = [];
class FakeRoll {
  constructor(formula) { this.formula = formula; }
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
foundry.applications.api.DialogV2.confirm = async () => true;
globalThis.ChatMessage = { getSpeaker: () => ({}), create: async (d) => { cards.push(d.content); return d; } };
globalThis.fromUuid = async (u) => docs.get(u);
globalThis.ui = { notifications: { warn: (m) => cards.push(`WARN ${m}`), info() {}, error: (m) => cards.push(`ERR ${m}`) } };

let seq = 0;
async function live(items, system) {
  const a = await make(items, system, { name: `A${++seq}` });
  a.uuid = `Actor.${seq}`;
  a.id = String(seq);
  a.isOwner = true;
  a.documentName = "Actor";
  const apply = (doc) => async (patch) => { for (const [k, v] of Object.entries(patch)) foundry.utils.setProperty(doc, k, v); return doc; };
  a.update = apply(a);
  for (const i of a.items) i.update = apply(i);
  docs.set(a.uuid, a);
  return a;
}
const on = (a, k) => Boolean(a.system.details.status.conditions[k]);

test("runtime maneuvers", async () => {
  const { resolveManeuver } = await import("../module/utils/combat-maneuver-actions.mjs");
  const a = await live([cls("Fighter", 6), sword()]);
  const b = await live([cls("Fighter", 2), sword()]);
  dice = [15, 18, 2];
  assert.equal((await resolveManeuver("trip", a, b)).success, true);
  assert.ok(on(b, "prone"));
  dice = [18, 2];
  await resolveManeuver("feint", a, b);
  assert.equal(T.isFeintedBy(b, a), true);
  dice = [15, 18, 2];
  await resolveManeuver("grapple", a, b);
  assert.ok(on(a, "grappled") && on(b, "grappled"));
  assert.ok(b.system.attributes.hp.nonlethal > 0);
  dice = [18, 2];
  await resolveManeuver("grapple-pin", a, null);
  assert.ok(on(b, "pinned"));
  dice = [18, 2];
  await resolveManeuver("grapple-escape", b, null);
  assert.ok(!on(b, "pinned") && on(b, "grappled"));
  await resolveManeuver("grapple-release", a, null);
  assert.ok(!on(a, "grappled") && !on(b, "grappled"));
  dice = [18, 2, 8];
  await resolveManeuver("sunder", a, b);
  dice = [18, 2];
  await resolveManeuver("disarm", a, b);
  assert.equal(b.items.getName("Longsword").system.equipped, false);
  dice = [18, 2];
  assert.equal((await resolveManeuver("bullrush", a, b)).success, true);
  dice = [18, 2];
  assert.equal((await resolveManeuver("overrun", a, b)).success, true);
  assert.ok(!cards.some((c) => /undefined|NaN/.test(c)), cards.join("\n"));
});

test("runtime attacks, feats, and splash", async () => {
  const act = await import("../module/utils/combat-actions.mjs");
  const { onRulesEvent } = await import("../module/helpers/rules-shared.mjs");
  const { startSheetAttack } = await import("../module/utils/combat-sheet-attack.mjs");
  const { combatMenu } = await import("../module/utils/combat-menu.mjs");
  const events = [];
  onRulesEvent("attackResolved", (e) => { events.push(e); });
  onRulesEvent("attackResolved", act.onAttackResolved);
  const flask = { name: "Alchemist's fire (flask)", type: "equipment", system: { quantity: 2 } };
  const a = await live([cls("Monk", 6), feat("Stunning Fist"), feat("Dodge"), sword("+1 Flaming Longsword", { enhancement: 1 }), flask], { rules: { combat: { stunArmed: true } } });
  const b = await live([cls("Fighter", 2)]);
  assert.ok(combatMenu(a).some((m) => m.id === "stun"));
  const unarmed = R.collectAvailableAttacks(a).find(act.isUnarmedAttack);
  dice = [15, 4, 2];
  const r = await act.singleAttack(a, b, unarmed);
  assert.ok(r.hit);
  assert.equal(events.length, 1);
  assert.ok(on(b, "stunned"));
  assert.equal(act.stunningLeft(a).left, 5);

  const item = a.items.getName("+1 Flaming Longsword");
  const lines = [];
  const sheet = await startSheetAttack({ item, actor: a, target: b, mode: R.classifyAttackMode(item.system), derived: { ...item.system.derived }, distanceFt: 5, flanking: false, rolls: [], lines });
  assert.equal((await sheet.judge(0, 2, 19, 0)).hit, false);
  assert.equal(sheet.anyHit, false);
  await sheet.judge(1, 30, 15, 0);
  assert.match(await sheet.damage({}), /fire/);
  assert.match(sheet.cardFlags().damageType, /fire/);

  dice = [15, 4];
  await act.throwSplash(a, a.items.getName(flask.name), b);
  assert.equal(a.items.getName(flask.name).system.quantity, 1);
  assert.equal(T.combatState(b).burning, true);
  await act.resolveBurning(b);
  assert.equal(T.combatState(b).burning, false);

  const c = await live([cls("Fighter", 2)], { ...cond("helpless"), attributes: { hp: { value: 200, max: 200 } } });
  foundry.applications.api.DialogV2.wait = async () => ({ id: item.id });
  dice = [4, 4, 3, 20];
  await act.coupDeGrace(a, c);
  assert.match(cards.at(-1), /DC 27: saved. Survives/);
  dice = [30];
  await act.rollConfusion(c);
  assert.equal(c.system.attributes.combat.standardLeft, false);
  dice = [19];
  await act.onDamageApplied({ actor: c, amount: 60, nonlethal: false, nextHp: 100 });
  assert.match(cards.at(-1), /Massive damage/);
  assert.ok(!cards.some((x) => /undefined|NaN|WARN|ERR/.test(x)), cards.join("\n"));
});

test("weapon properties from gear", async () => {
  const plate = { name: "Full plate", type: "armor", system: { equipped: true, armorType: "heavy", acBonus: 8, checkPenalty: 6 } };
  const a = await make([cls("Fighter", 5), sword()]);
  const b = await make([cls("Fighter", 5), plate], { attributes: { ...structuredClone(hp), ac: { naturalArmor: 2 } } });
  const atk = { ...R.collectAvailableAttacks(a)[0] };
  atk.derived = { ...atk.derived, brilliantEnergy: true };
  assert.equal(M.attackMatchup(a, b, atk).defense.ac, b.system.attributes.ac.normal - 8);
  const z = await make([], { details: { creatureType: "Undead" } });
  assert.ok(M.attackMatchup(a, z, atk).immune);
  const wiz = await make([cls("Wizard", 3), sword("Flame Tongue")]);
  assert.deepEqual(wiz.system.attributes.proficiency.missing, ["Flame Tongue"]);
  const off = await make([cls("Fighter", 5), sword("Flaming Longsword", { autoEffects: false })]);
  assert.ok(!der(off, "Flaming Longsword").extraDamage?.length);
  assert.equal(R.classifyAttackMode({ weaponSubtype: "melee", derived: { monster: { mode: "rangedTouch" } } }).key, "rangedTouch");
});