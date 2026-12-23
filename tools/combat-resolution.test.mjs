import assert from "node:assert/strict";
import {
  UNARMED_ATTACK_ID,
  classifyAttackMode,
  collectAvailableAttacks,
  composeDamageFormula,
  computeDamageApplication,
  describeHealthState,
  evaluateAttackRoll,
  findNextActiveTurn,
  formatCombatChatSentence,
  getTargetDefense,
  isAttackOutOfReach,
  isCombatantForAttacker,
  isCombatantTurnSkipped,
  parseManualRollValue,
  resolveActorReachFt,
  resolveIncomingDamage,
  tokenDistanceFt,
} from "../module/helpers/combat-resolution.mjs";

// 1. classifyAttackMode
assert.equal(classifyAttackMode({ weaponSubtype: "melee" }).key, "melee");
assert.equal(classifyAttackMode({ weaponSubtype: "ranged" }).isRanged, true);
assert.equal(classifyAttackMode({ weaponSubtype: "touch" }).isTouch, true);
assert.equal(classifyAttackMode({ weaponSubtype: "rangedTouch" }).label, "Ranged Touch");
assert.equal(classifyAttackMode({ weaponSubtype: "melee", thrown: true }).isRanged, true);
assert.equal(classifyAttackMode({ actionType: "rwak" }).isRanged, true);

// 2. getTargetDefense (normal, touch, flat-footed, prone, overrides, crit immunity)
const targetSys = {
  attributes: {
    ac: { normal: 18, touch: 12, flatFooted: 16, prone: false, vsMelee: 18, vsRanged: 18 },
    dr: [{ amount: 5, bypass: "magic" }],
    energy: { resist: { fire: 10 }, immune: {}, vulnerable: {} },
    fortification: 25,
    combat: { concealment: 20, flatFooted: false },
  },
  details: { creatureType: "humanoid" },
};
assert.equal(getTargetDefense(targetSys, { isRanged: false, isTouch: false }).ac, 18);
assert.equal(getTargetDefense(targetSys, { isRanged: false, isTouch: true }).ac, 12);
assert.equal(getTargetDefense(targetSys, { acMode: "flatFooted" }).ac, 16);
assert.equal(getTargetDefense(targetSys, { isTouch: true, acMode: "flatFooted" }).ac, 10);

const proneSys = {
  ...targetSys,
  attributes: { ...targetSys.attributes, ac: { ...targetSys.attributes.ac, prone: true, vsMelee: 14, vsRanged: 22 } },
};
assert.equal(getTargetDefense(proneSys, { isRanged: false }).ac, 14);
assert.equal(getTargetDefense(proneSys, { isRanged: true }).ac, 22);

const undeadSys = { ...targetSys, details: { creatureType: "undead" } };
assert.equal(getTargetDefense(undeadSys).critImmune, true);

// 3. evaluateAttackRoll
assert.deepEqual(
  evaluateAttackRoll({ total: 18, natural: 10, targetAc: 18 }),
  { hit: true, missReason: "", isThreat: false, isNat20: false, isNat1: false },
);
assert.equal(evaluateAttackRoll({ total: 17, natural: 9, targetAc: 18 }).hit, false);
// Nat 1 always misses even if total >= AC
assert.deepEqual(
  evaluateAttackRoll({ total: 25, natural: 1, targetAc: 10 }),
  { hit: false, missReason: "fumble", isThreat: false, isNat20: false, isNat1: true },
);
// Nat 20 always hits and threatens (unless critImmune)
assert.equal(evaluateAttackRoll({ total: 15, natural: 20, targetAc: 40 }).hit, true);
assert.equal(evaluateAttackRoll({ total: 15, natural: 20, targetAc: 40 }).isThreat, true);
assert.equal(evaluateAttackRoll({ total: 15, natural: 20, targetAc: 40, critImmune: true }).isThreat, false);
// Expanded threat range only threatens on hit
assert.equal(evaluateAttackRoll({ total: 24, natural: 19, targetAc: 20, threat: 19 }).isThreat, true);
assert.equal(evaluateAttackRoll({ total: 19, natural: 19, targetAc: 25, threat: 19 }).hit, false);
// Concealment miss
assert.deepEqual(
  evaluateAttackRoll({ total: 30, natural: 20, targetAc: 10, concealmentPct: 20, concealmentRoll: 15 }),
  { hit: false, missReason: "concealment", isThreat: false, isNat20: true, isNat1: false },
);
assert.equal(
  evaluateAttackRoll({ total: 20, natural: 12, targetAc: 15, concealmentPct: 20, concealmentRoll: 21 }).hit,
  true,
);

// 4. composeDamageFormula
assert.equal(composeDamageFormula("1d8 + 3", 0, 1), "1d8 + 3");
assert.equal(composeDamageFormula("1d8 + 3", 2, 1), "1d8 + 3 + 2");
assert.equal(composeDamageFormula("1d8 + 3", -1, 1), "1d8 + 3 - 1");
assert.equal(composeDamageFormula("1d8 + 3", 0, 2), "(1d8 + 3) + (1d8 + 3)");
assert.equal(composeDamageFormula("0", 0, 1), "0");

// 5. resolveIncomingDamage (DR & energy against target)
const def = getTargetDefense(targetSys);
const nonMagic = resolveIncomingDamage({ rawAmount: 8, damageType: "slashing", derived: { magic: false }, targetDefense: def });
assert.equal(nonMagic.finalAmount, 3);
assert.ok(nonMagic.notes.some((n) => n.includes("DR 5")));

const magicHit = resolveIncomingDamage({ rawAmount: 8, damageType: "slashing", derived: { magic: true }, targetDefense: def });
assert.equal(magicHit.finalAmount, 8);

const fireHit = resolveIncomingDamage({ rawAmount: 14, damageType: "fire", derived: { magic: true }, targetDefense: def });
assert.equal(fireHit.finalAmount, 4);

const blastHit = resolveIncomingDamage({ rawAmount: 8, damageType: "", derived: { ignoreDr: true }, targetDefense: def });
assert.equal(blastHit.finalAmount, 8);

// 6. computeDamageApplication (lethal with temp HP & tracked tempSources, nonlethal, negative HP)
const lethalRes = computeDamageApplication({
  hp: { value: 20, max: 20, temp: 3, nonlethal: 0, tempSources: [{ label: "Aid", amount: 4 }] },
  amount: 10,
  nonlethal: false,
});
assert.equal(lethalRes.tempAbsorbed, 7);
assert.equal(lethalRes.hpLost, 3);
assert.equal(lethalRes.nextHp, 17);
assert.equal(lethalRes.patch["system.attributes.hp.temp"], 0);
assert.equal(lethalRes.patch["system.attributes.hp.tempSources"][0].amount, 0);
assert.equal(lethalRes.patch["system.attributes.hp.value"], 17);

const lethalBelowZero = computeDamageApplication({ hp: { value: 4, max: 20, temp: 0, nonlethal: 0 }, amount: 9 });
assert.equal(lethalBelowZero.nextHp, -5);

const nlRes = computeDamageApplication({ hp: { value: 20, max: 20, temp: 5, nonlethal: 2 }, amount: 6, nonlethal: true });
assert.equal(nlRes.nextHp, 20);
assert.equal(nlRes.nonlethalAdded, 6);
assert.equal(nlRes.patch["system.attributes.hp.nonlethal"], 8);

// 7. collectAvailableAttacks (weapons + attacks + fallback unarmed)
const actor = {
  items: [
    {
      id: "w1",
      name: "Longsword",
      type: "weapon",
      img: "sword.png",
      system: {
        weaponSubtype: "melee",
        derived: { attackBonuses: [8, 3], attackLabel: "+8/+3", damageFormula: "1d8 + 4", damageType: "slashing", threat: 19, multiplier: 2, notes: [] },
      },
    },
    {
      id: "a1",
      name: "Bite",
      type: "attack",
      img: "bite.png",
      system: {
        weaponSubtype: "melee",
        derived: { attackBonuses: [3], attackLabel: "+3", damageFormula: "1d6 + 2", damageType: "piercing", threat: 20, multiplier: 2, notes: [] },
      },
    },
  ],
  system: {
    abilities: { str: { mod: 4 }, dex: { mod: 1 } },
    attributes: { bab: { total: 6 }, combat: {} },
    traits: { size: "med" },
  },
};
const list = collectAvailableAttacks(actor);
assert.equal(list.length, 3);
assert.equal(list[0].id, "w1");
assert.equal(list[0].canFullAttack, true);
assert.equal(list[0].critLabel, "19–20/×2");
assert.equal(list[1].id, "a1");
assert.equal(list[1].critLabel, "20/×2");
assert.equal(list[1].special, true);
assert.equal(list[0].special, false);
assert.equal(list[2].id, UNARMED_ATTACK_ID);
assert.equal(list[2].isUnarmedFallback, true);
assert.equal(list[2].nonlethal, true);

// 8. tokenDistanceFt (5-10-5 diagonals & large tokens)
assert.equal(tokenDistanceFt({ x: 0, y: 0, width: 1, height: 1 }, { x: 100, y: 0, width: 1, height: 1 }, 100, 5), 5);
assert.equal(tokenDistanceFt({ x: 0, y: 0, width: 1, height: 1 }, { x: 100, y: 100, width: 1, height: 1 }, 100, 5), 5);
assert.equal(tokenDistanceFt({ x: 0, y: 0, width: 1, height: 1 }, { x: 200, y: 200, width: 1, height: 1 }, 100, 5), 15);
assert.equal(tokenDistanceFt({ x: 0, y: 0, width: 2, height: 2 }, { x: 200, y: 0, width: 1, height: 1 }, 100, 5), 5);

assert.equal(resolveActorReachFt({ system: { traits: { reachFt: 10 } } }), 10);
assert.equal(resolveActorReachFt({ system: { traits: { reachFt: 0 } } }), 5);
assert.equal(resolveActorReachFt({}), 5);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 25, reachFt: 5 }), true);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 5, reachFt: 5 }), false);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: 10, reachFt: 10 }), false);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 25, reachFt: 5 }), false);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 65, rangeFt: 60 }), true);
assert.equal(isAttackOutOfReach({ isRanged: true, distanceFt: 60, rangeFt: 60 }), false);
assert.equal(isAttackOutOfReach({ isRanged: false, distanceFt: null, reachFt: 5 }), false);

// 9. describeHealthState
assert.equal(describeHealthState(20, 20).label, "Uninjured");
assert.equal(describeHealthState(10, 20).label, "Bloodied");
assert.equal(describeHealthState(0, 20).label, "Disabled");
assert.equal(describeHealthState(-3, 20).label, "Dying");
assert.equal(describeHealthState(-10, 20).label, "Dead");

// 10. formatCombatChatSentence
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: true,
    damageSummary: "8 slashing",
  }),
  "Aragorn attacks Goblin with Longsword and hits for 8 slashing damage!",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: true,
    confirmedCrit: true,
    multiplier: 2,
    damageSummary: "15 slashing",
  }),
  "Aragorn attacks Goblin with Longsword and scores a critical hit (×2) for 15 slashing damage!",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: true,
    autoKilled: true,
  }),
  "Aragorn attacks Goblin with Longsword and slays Goblin outright!",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: false,
    missReason: "ac",
  }),
  "Aragorn attacks Goblin with Longsword and misses.",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: false,
    missReason: "fumble",
  }),
  "Aragorn attacks Goblin with Longsword and critically misses (natural 1).",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: false,
    missReason: "fumble",
    swingFumbled: true,
  }),
  "Aragorn attacks Goblin with Longsword and fumbles, losing their turn!",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    targetName: "Goblin",
    weaponName: "Longsword",
    hasTarget: true,
    hit: false,
    missReason: "concealment",
  }),
  "Aragorn attacks Goblin with Longsword and misses due to concealment.",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Legolas",
    targetName: "Orc",
    weaponName: "Longbow",
    outOfAmmo: true,
  }),
  "Legolas attacks Orc with Longbow and is out of ammunition.",
);
assert.equal(
  formatCombatChatSentence({
    attackerName: "Aragorn",
    weaponName: "Longsword",
    hasTarget: false,
    hit: true,
    rollTotal: 19,
    damageSummary: "7 slashing",
  }),
  "Aragorn attacks with Longsword and rolls 19 (7 slashing damage).",
);

// parseManualRollValue
assert.equal(parseManualRollValue("", { min: 1, max: 20 }), null);
assert.equal(parseManualRollValue("   ", { min: 1, max: 20 }), null);
assert.equal(parseManualRollValue(null, { min: 1, max: 20 }), null);
assert.equal(parseManualRollValue(undefined, { min: 1, max: 20 }), null);
assert.equal(parseManualRollValue("abc", { min: 1, max: 20 }), null);
assert.equal(parseManualRollValue("14", { min: 1, max: 20 }), 14);
assert.equal(parseManualRollValue("1", { min: 1, max: 20 }), 1);
assert.equal(parseManualRollValue("20", { min: 1, max: 20 }), 20);
assert.equal(parseManualRollValue("0", { min: 1, max: 20 }), 1);
assert.equal(parseManualRollValue("25", { min: 1, max: 20 }), 20);
assert.equal(parseManualRollValue("14.9", { min: 1, max: 20 }), 14);
assert.equal(parseManualRollValue("0", { min: 0 }), 0);
assert.equal(parseManualRollValue("-5", { min: 0 }), 0);
assert.equal(parseManualRollValue("42", { min: 0 }), 42);

// isCombatantForAttacker
assert.equal(isCombatantForAttacker(null, { actorId: "a1" }), false);
assert.equal(
  isCombatantForAttacker({ tokenId: "t1", actorId: "a1" }, { tokenId: "t1", actorId: "a1" }),
  true,
);
// Distinct unlinked tokens sharing the same base actorId
assert.equal(
  isCombatantForAttacker({ tokenId: "t1", actorId: "a1" }, { tokenId: "t2", actorId: "a1" }),
  false,
);
assert.equal(
  isCombatantForAttacker({ actor: { uuid: "Actor.a1" } }, { actorUuid: "Actor.a1" }),
  true,
);
assert.equal(
  isCombatantForAttacker({ actorId: "a1" }, { actorId: "a1" }),
  true,
);
assert.equal(
  isCombatantForAttacker({ actorId: "a1" }, { actorId: "a2" }),
  false,
);

// isCombatantTurnSkipped
assert.equal(isCombatantTurnSkipped(null), true);
assert.equal(isCombatantTurnSkipped({ isDefeated: true }), true);
assert.equal(isCombatantTurnSkipped({ defeated: true }), true);
assert.equal(isCombatantTurnSkipped({ actor: { statuses: new Set(["dead"]) } }), true);
assert.equal(isCombatantTurnSkipped({ actor: { statuses: new Set(["unconscious"]) } }), true);
assert.equal(isCombatantTurnSkipped({ actor: { statuses: new Set(["dying"]) } }), true);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { details: { status: { conditions: { unconscious: true } } } } } }),
  true,
);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { details: { status: { vitality: "dead" } } } } }),
  true,
);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: -10, max: 10, nonlethal: 0 } } } } }),
  true,
);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: -3, max: 10, nonlethal: 0 } } } } }),
  true,
);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: 5, max: 10, nonlethal: 6 } } } } }),
  true,
);
// Undead destroyed at 0 HP
assert.equal(
  isCombatantTurnSkipped({
    actor: { system: { attributes: { hp: { value: 0, max: 12, nonlethal: 0 } }, details: { creatureType: "undead" } } },
  }),
  true,
);
// Living disabled (0 HP, 0 NL) and staggered (NL === HP) still act
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: 0, max: 10, nonlethal: 0 } } } } }),
  false,
);
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: 5, max: 10, nonlethal: 5 } } } } }),
  false,
);
// Fresh uninitialized 0/0 actor is not skipped
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: 0, max: 0, nonlethal: 0 } } } } }),
  false,
);
// Healthy combatant
assert.equal(
  isCombatantTurnSkipped({ actor: { system: { attributes: { hp: { value: 8, max: 10, nonlethal: 2 } } } } }),
  false,
);

// findNextActiveTurn
const alive = { actor: { system: { attributes: { hp: { value: 10, max: 10 } } } } };
const dead = { isDefeated: true };
const ko = { actor: { statuses: new Set(["unconscious"]) } };

assert.deepEqual(findNextActiveTurn([alive, dead, alive], 0), { turn: 2, wrapped: false, skippedCount: 1 });
assert.deepEqual(findNextActiveTurn([alive, alive, dead], 1), { turn: 0, wrapped: true, skippedCount: 1 });
assert.deepEqual(findNextActiveTurn([dead, alive, ko], 1), { turn: 1, wrapped: true, skippedCount: 2 });
assert.deepEqual(findNextActiveTurn([alive, alive], 0), { turn: 1, wrapped: false, skippedCount: 0 });
assert.equal(findNextActiveTurn([dead, ko], 0), null);
assert.equal(findNextActiveTurn([], 0), null);
assert.deepEqual(findNextActiveTurn([dead, alive], null), { turn: 1, wrapped: false, skippedCount: 1 });

console.log("combat-resolution.test.mjs: all assertions passed");
