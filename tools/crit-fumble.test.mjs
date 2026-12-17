import assert from "node:assert/strict";
import {
  BUILTIN_CRIT_EFFECTS,
  BUILTIN_FUMBLE_EFFECTS,
  evaluateNat1Sequence,
  evaluateNat20Sequence,
  multiplyDamageFormula,
  pickBuiltinEffect,
  resolveTargetDefenseForAttack,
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

console.log("crit-fumble tests passed");
