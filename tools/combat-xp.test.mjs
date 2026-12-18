import assert from "node:assert/strict";
import {
  DEFAULT_INITIATIVE_FORMULA,
  buildInitiativeFormula,
  calculateXpDistribution,
  classifyCombatant,
  compareCombatants,
  isCombatantDefeated,
  xpForCombatant,
} from "../module/helpers/combat-xp.mjs";
import { experienceForCr } from "../module/helpers/open-rules.mjs";

// Initiative formula building
assert.equal(buildInitiativeFormula(0), "1d20");
assert.equal(buildInitiativeFormula(null), "1d20");
assert.equal(buildInitiativeFormula(undefined), "1d20");
assert.equal(buildInitiativeFormula(4), "1d20 + 4");
assert.equal(buildInitiativeFormula(-2), "1d20 - 2");
assert.equal(buildInitiativeFormula(3.9), "1d20 + 3");
assert.equal(buildInitiativeFormula(4, DEFAULT_INITIATIVE_FORMULA), "1d20 + 4");
assert.equal(buildInitiativeFormula(4, "2d10 + @attributes.init.total"), "2d10 + @attributes.init.total");

// D&D 3.5 initiative tie-breaking
const c = (id, init, total = 0, dexMod = 0, dexVal = 10) => ({
  id,
  initiative: init,
  actor: { system: { attributes: { init: { total } }, abilities: { dex: { mod: dexMod, value: dexVal } } } },
});
const sorted = [
  c("unrolled", null, 5),
  c("low", 8, 1),
  c("tie-low-mod", 15, 2, 2, 14),
  c("tie-high-mod", 15, 6, 2, 14),
  c("tie-same-mod-high-dex", 15, 2, 2, 15),
  c("high", 21, 0),
].sort(compareCombatants).map((x) => x.id);
assert.deepEqual(sorted, ["high", "tie-high-mod", "tie-same-mod-high-dex", "tie-low-mod", "low", "unrolled"]);

// Fractional decimal CR XP
assert.equal(experienceForCr("1/2"), 150);
assert.equal(experienceForCr(0.5), 150);
assert.equal(experienceForCr("0.25"), 75);
assert.equal(experienceForCr(0.33), 100);
assert.equal(experienceForCr(0.125), 25);
assert.equal(experienceForCr(0), 0);

// Combatant XP lookup
assert.equal(xpForCombatant({ actor: { system: { details: { xpAward: 450, cr: "1" } } } }), 450);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: 600, cr: "1" } } } }), 600);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: 600, xpAward: 400, cr: "1" } } } }), 600);
// Default xpValue: 0 from packed SRD monsters falls back to xpAward / CR
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: 0, xpAward: 400, cr: "1" } } } }), 400);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: 0, cr: "1/4" } } } }), 75);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: 0, cr: "1/4" } } } }, "pf1Medium"), 100);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: "", cr: "1/4" } } } }, "pf1Medium"), 100);
assert.equal(xpForCombatant({ actor: { system: { details: { xpValue: null, cr: "1/4" } } } }, "pf1Medium"), 100);
assert.equal(xpForCombatant({ actor: { system: { details: { cr: "1/3" } } } }), 100);
assert.equal(xpForCombatant({ actor: { system: { details: { challengeRating: 3 } } } }), 900);

// Defeated detection
assert.equal(isCombatantDefeated({ defeated: true }), true);
assert.equal(isCombatantDefeated({ isDefeated: true }), true);
assert.equal(isCombatantDefeated({ actor: { system: { attributes: { hp: { value: 0, max: 12 } } } } }), true);
assert.equal(isCombatantDefeated({ actor: { system: { attributes: { hp: { value: -5, max: 12 } } } } }), true);
assert.equal(isCombatantDefeated({ actor: { system: { attributes: { hp: { value: 1, max: 12 } } } } }), false);
assert.equal(isCombatantDefeated({ actor: { system: { attributes: { hp: { value: 0, max: 0 } } } } }), false);

// Classification
assert.equal(classifyCombatant({ actor: { type: "character" }, token: { disposition: 1 } }), "recipient");
assert.equal(classifyCombatant({ actor: { type: "npc", hasPlayerOwner: true }, token: { disposition: 1 } }), "recipient");
assert.equal(classifyCombatant({ actor: { type: "npc" }, token: { disposition: -1 } }), "enemy");
assert.equal(classifyCombatant({ actor: { type: "npc" }, token: { disposition: 0 } }), "enemy");
assert.equal(classifyCombatant({ actor: { type: "npc" }, token: { disposition: 1 } }), "neutral");
assert.equal(classifyCombatant({ actor: { type: "character" }, token: { disposition: -1 } }), "enemy");

// XP distribution
const dist = calculateXpDistribution({
  enemies: [
    { id: "e1", xp: 300, included: true },
    { id: "e2", xp: 300, included: true },
    { id: "e3", xp: 900, included: false },
  ],
  recipients: [
    { id: "p1", currentXp: 800, level: 1, xpNext: 1000, multiclassPenaltyPct: 0, included: true },
    { id: "p2", currentXp: 100, level: 1, xpNext: 1000, multiclassPenaltyPct: 20, included: true },
    { id: "p3", currentXp: 500, level: 1, xpNext: 1000, multiclassPenaltyPct: 0, included: false },
  ],
  bonusXp: 100,
  mode: "even",
  applyMulticlassPenalty: true,
});
assert.equal(dist.enemyXp, 600);
assert.equal(dist.totalPool, 700);
assert.equal(dist.recipientCount, 2);
assert.equal(dist.baseShare, 350);
assert.equal(dist.rows[0].awarded, 350);
assert.equal(dist.rows[0].newXp, 1150);
assert.equal(dist.rows[0].leveledUp, true);
assert.equal(dist.rows[1].awarded, 280);
assert.equal(dist.rows[1].leveledUp, false);
assert.equal(dist.rows[2].awarded, 0);

// Full mode without multiclass penalty
const full = calculateXpDistribution({
  enemies: [{ id: "e1", xp: 500, included: true }],
  recipients: [
    { id: "p1", currentXp: 0, level: 1, multiclassPenaltyPct: 20, included: true },
    { id: "p2", currentXp: 0, level: 1, multiclassPenaltyPct: 0, included: true },
  ],
  mode: "full",
  applyMulticlassPenalty: false,
});
assert.equal(full.baseShare, 500);
assert.equal(full.rows[0].awarded, 500);
assert.equal(full.rows[1].awarded, 500);

console.log("combat-xp ok");
