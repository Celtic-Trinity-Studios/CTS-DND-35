import assert from "node:assert/strict";
import {
  BUILTIN_CRIT_EFFECTS,
  BUILTIN_FUMBLE_EFFECTS,
  clearHealClearedEffects,
  computeBellRingerDc,
  computeSelfStrikeDamage,
  directionFromD8,
  evaluateNat1Sequence,
  evaluateNat20Sequence,
  extractBaseDamageFormula,
  isNaturalOrUnarmedWeapon,
  multiplyDamageFormula,
  pickBuiltinEffect,
  resolveAttackerLevel,
  resolveTargetDefenseForAttack,
  summarizeCritFumbleModifiers,
  tickCritFumbleEffectsOnTurnStart,
} from "../module/helpers/crit-fumble.mjs";

// --- Natural 20 sequence ---
{
  const res = evaluateNat20Sequence({ confirmNatural: 12, confirmTotal: 18, targetAc: 16 });
  assert.equal(res.isCritical, true);
  assert.equal(res.autoKill, false);
  assert.equal(res.drawEffect, true);
  assert.equal(res.needsManualConfirm, false);
  assert.equal(res.confirmStatus, "hit");
}

{
  // Exact match hits AC
  const res = evaluateNat20Sequence({ confirmNatural: 10, confirmTotal: 16, targetAc: 16 });
  assert.equal(res.drawEffect, true);
  assert.equal(res.confirmStatus, "hit");
}

{
  // Confirm misses: still a crit, no extra effect card
  const res = evaluateNat20Sequence({ confirmNatural: 5, confirmTotal: 11, targetAc: 16 });
  assert.equal(res.isCritical, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.confirmStatus, "miss");
}

{
  // Confirm natural 1 always misses even if total >= AC
  const res = evaluateNat20Sequence({ confirmNatural: 1, confirmTotal: 25, targetAc: 16 });
  assert.equal(res.isCritical, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.confirmStatus, "miss");
}

{
  // Double nat 20 without 3rd die yet
  const res = evaluateNat20Sequence({ confirmNatural: 20, confirmTotal: 25, targetAc: 30 });
  assert.equal(res.needsThirdDie, true);
  assert.equal(res.autoKill, false);
  assert.equal(res.drawEffect, false);
}

{
  // Double nat 20 + 3rd die NOT 20 -> confirms hit (draws effect), not auto-kill
  const res = evaluateNat20Sequence({ confirmNatural: 20, confirmTotal: 25, targetAc: 30, thirdNatural: 19 });
  assert.equal(res.isCritical, true);
  assert.equal(res.needsThirdDie, false);
  assert.equal(res.autoKill, false);
  assert.equal(res.drawEffect, true);
  assert.equal(res.confirmStatus, "double20");
}

{
  // Double nat 20 + 3rd die 20 -> AUTO-KILL, no effect card needed
  const res = evaluateNat20Sequence({ confirmNatural: 20, confirmTotal: 25, targetAc: 30, thirdNatural: 20 });
  assert.equal(res.isCritical, true);
  assert.equal(res.autoKill, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.confirmStatus, "triple20");
}

{
  // Triple nat 20 works even without a target AC
  const res = evaluateNat20Sequence({ confirmNatural: 20, confirmTotal: 25, targetAc: null, thirdNatural: 20 });
  assert.equal(res.autoKill, true);
  assert.equal(res.drawEffect, false);
}

{
  // No target selected: normal confirm needs manual check
  const res = evaluateNat20Sequence({ confirmNatural: 14, confirmTotal: 20, targetAc: null });
  assert.equal(res.isCritical, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.needsManualConfirm, true);
  assert.equal(res.confirmStatus, "unknown");
}

{
  // No target selected: double nat 20 + non-20 3rd die still auto-draws because 2nd nat 20 always hits
  const res = evaluateNat20Sequence({ confirmNatural: 20, confirmTotal: 20, targetAc: null, thirdNatural: 7 });
  assert.equal(res.drawEffect, true);
  assert.equal(res.autoKill, false);
}

// --- Natural 1 sequence ---
{
  // Strictly below target AC -> fumble effect triggers
  const res = evaluateNat1Sequence({ confirmTotal: 14, targetAc: 15 });
  assert.equal(res.isFumble, true);
  assert.equal(res.losesTurn, true);
  assert.equal(res.drawEffect, true);
  assert.equal(res.confirmStatus, "belowAc");
}

{
  // Equal to target AC -> loses turn, NO fumble effect
  const res = evaluateNat1Sequence({ confirmTotal: 15, targetAc: 15 });
  assert.equal(res.isFumble, true);
  assert.equal(res.losesTurn, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.confirmStatus, "saved");
}

{
  // Above target AC -> loses turn, NO fumble effect
  const res = evaluateNat1Sequence({ confirmTotal: 22, targetAc: 15 });
  assert.equal(res.isFumble, true);
  assert.equal(res.losesTurn, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.confirmStatus, "saved");
}

{
  // No target selected -> loses turn, manual button offered
  const res = evaluateNat1Sequence({ confirmTotal: 8, targetAc: null });
  assert.equal(res.isFumble, true);
  assert.equal(res.losesTurn, true);
  assert.equal(res.drawEffect, false);
  assert.equal(res.needsManualConfirm, true);
  assert.equal(res.confirmStatus, "unknown");
}

// --- Target defense resolution ---
{
  const target = {
    attributes: {
      ac: { normal: 18, touch: 12, flatFooted: 16, prone: false },
      fortification: 25,
    },
    details: { creatureType: "humanoid" },
  };
  assert.deepEqual(resolveTargetDefenseForAttack(target, { weaponSubtype: "melee" }), {
    ac: 18,
    acLabel: "AC",
    critImmune: false,
    fortification: 25,
  });
  assert.equal(resolveTargetDefenseForAttack(target, { weaponSubtype: "rangedTouch" }).ac, 12);

  target.attributes.ac.prone = true;
  assert.equal(resolveTargetDefenseForAttack(target, { weaponSubtype: "melee" }).ac, 14);
  assert.equal(resolveTargetDefenseForAttack(target, { weaponSubtype: "ranged" }).ac, 22);

  target.attributes.ac.prone = false;
  target.attributes.combat = { flatFooted: true };
  assert.equal(resolveTargetDefenseForAttack(target, { weaponSubtype: "melee" }).ac, 16);
}

{
  const undead = { details: { creatureType: "Undead" }, attributes: { ac: { normal: 14 } } };
  assert.equal(resolveTargetDefenseForAttack(undead, {}).critImmune, true);
}

// --- Built-in tables ---
assert.equal(BUILTIN_CRIT_EFFECTS.length, 20);
assert.equal(BUILTIN_FUMBLE_EFFECTS.length, 20);
assert.equal(pickBuiltinEffect("crit", 1).title, BUILTIN_CRIT_EFFECTS[0].title);
assert.equal(pickBuiltinEffect("crit", 99).index, 20);
assert.equal(pickBuiltinEffect("fumble", 0).index, 1);

// --- Damage multiplier ---
assert.equal(multiplyDamageFormula("1d8 + 3", 2), "(1d8 + 3) + (1d8 + 3)");
assert.equal(multiplyDamageFormula("1d8 + 3", 3), "(1d8 + 3) + (1d8 + 3) + (1d8 + 3)");
assert.equal(multiplyDamageFormula("1d6", 1), "1d6");
assert.equal(multiplyDamageFormula("0", 2), "0");

// --- Built-in IDs are unique & present ---
{
  const critIds = new Set(BUILTIN_CRIT_EFFECTS.map((e) => e.id));
  const fumbleIds = new Set(BUILTIN_FUMBLE_EFFECTS.map((e) => e.id));
  assert.equal(critIds.size, 20);
  assert.equal(fumbleIds.size, 20);
  assert.equal(pickBuiltinEffect("fumble", 7).id, "self-strike");
  assert.equal(pickBuiltinEffect("crit", 20).id, "devastating-blow");
}

// --- Self-Strike & base damage extraction ---
assert.equal(computeSelfStrikeDamage(7), 3);
assert.equal(computeSelfStrikeDamage(8), 4);
assert.equal(computeSelfStrikeDamage(1), 0);
assert.equal(computeSelfStrikeDamage(0), 0);
assert.equal(computeSelfStrikeDamage(-5), 0);
assert.equal(extractBaseDamageFormula({}, { baseDamageFormula: "1d8", damageFormula: "1d8 + 4" }), "1d8");
assert.equal(extractBaseDamageFormula({ damage: { parts: [["2d6", "slashing"]] } }, {}), "2d6");
assert.equal(extractBaseDamageFormula({}, { damageFormula: "1d8 + 3" }), "1d8");
assert.equal(extractBaseDamageFormula({}, { damageFormula: "0" }), "1d3");

// --- Direction & weapon classification ---
assert.equal(directionFromD8(1), "N");
assert.equal(directionFromD8(5), "S");
assert.equal(directionFromD8(8), "NW");
assert.equal(directionFromD8(99), "NW");
assert.equal(isNaturalOrUnarmedWeapon({ natural: true }, "Claw"), true);
assert.equal(isNaturalOrUnarmedWeapon({ weaponType: "unarmed" }, "Fist"), true);
assert.equal(isNaturalOrUnarmedWeapon({}, "Unarmed Strike"), true);
assert.equal(isNaturalOrUnarmedWeapon({ weaponType: "martial" }, "Longsword"), false);

// --- Bell Ringer DC ---
{
  const fighter6 = {
    items: [{ type: "class", system: { level: 6 } }],
    system: { abilities: { str: { mod: 4 }, dex: { mod: 1 } } },
  };
  assert.equal(resolveAttackerLevel(fighter6), 6);
  assert.equal(computeBellRingerDc(fighter6, false), 17); // 10 + 3 + 4
  assert.equal(computeBellRingerDc(fighter6, true), 14); // 10 + 3 + 1
}

// --- Modifier summarization ---
{
  const sum = summarizeCritFumbleModifiers([
    { title: "Sundered Guard", acBonus: -4, roundsLeft: 1 },
    { title: "Off-Balance", attackBonus: -2, roundsLeft: 2 },
    { title: "Twisted Wrist", damageBonus: -2, roundsLeft: 10 },
    { title: "Hamstring", speedHalf: true },
    { title: "Dazed Moment", flatFooted: true, roundsLeft: 1 },
  ]);
  assert.equal(sum.acBonus, -4);
  assert.equal(sum.attackBonus, -2);
  assert.equal(sum.damageBonus, -2);
  assert.equal(sum.speedHalves, 1);
  assert.equal(sum.flatFooted, true);
  assert.equal(sum.notes.length, 5);
}

// --- Turn-start ticking (bleed, expiry, follow-up, source-linked) ---
{
  const effects = [
    { id: "1", title: "Bleeding Wound", bleedFormula: "1d6", tickOn: "self", roundsLeft: null, clearOnHeal: true },
    {
      id: "2",
      title: "Blinding Slash",
      tickOn: "self",
      roundsLeft: 1,
      onExpireCondition: { key: "dazzled", rounds: 3 },
    },
    { id: "3", title: "Off-Balance", tickOn: "self", roundsLeft: 2, attackBonus: -2 },
    { id: "4", title: "Sundered Guard", tickOn: "source", sourceActorUuid: "Actor.attacker", roundsLeft: 1, acBonus: -4 },
  ];

  const selfTick = tickCritFumbleEffectsOnTurnStart(effects, { mode: "self" });
  assert.equal(selfTick.changed, true);
  assert.equal(selfTick.bleeds.length, 1);
  assert.equal(selfTick.bleeds[0].formula, "1d6");
  assert.equal(selfTick.expired.length, 1);
  assert.equal(selfTick.expired[0].id, "2");
  assert.deepEqual(selfTick.followUpConditions, [{ key: "dazzled", rounds: 3, title: "Blinding Slash" }]);
  assert.equal(selfTick.nextEffects.length, 3);
  assert.equal(selfTick.nextEffects.find((e) => e.id === "3").roundsLeft, 1);
  assert.equal(selfTick.nextEffects.find((e) => e.id === "4").roundsLeft, 1);

  const sourceTick = tickCritFumbleEffectsOnTurnStart(selfTick.nextEffects, {
    mode: "source",
    sourceActorUuid: "Actor.attacker",
  });
  assert.equal(sourceTick.changed, true);
  assert.equal(sourceTick.expired.length, 1);
  assert.equal(sourceTick.expired[0].id, "4");
  assert.equal(sourceTick.nextEffects.length, 2);
}

// --- Heal-cleared effects ---
{
  const res = clearHealClearedEffects([
    { id: "1", title: "Bleeding Wound", clearOnHeal: true },
    { id: "2", title: "Pulled Muscle", clearOnHeal: true, clearsCondition: "fatigued" },
    { id: "3", title: "Snapped Strap", clearOnHeal: false },
  ]);
  assert.equal(res.cleared.length, 2);
  assert.deepEqual(res.clearedConditions, ["fatigued"]);
  assert.equal(res.nextEffects.length, 1);
  assert.equal(res.nextEffects[0].id, "3");
}

console.log("crit-fumble tests passed");
