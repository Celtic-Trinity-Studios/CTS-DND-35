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

// 3.5e SRD initiative tie-breaking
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

// Classification: only party window members receive XP
const partyFlags = () => ({ "cts-dnd-35": { partyWindow: true } });
assert.equal(classifyCombatant({ actor: { type: "character", flags: partyFlags() }, token: { disposition: 1 } }), "recipient");
assert.equal(classifyCombatant({ actor: { type: "character", flags: partyFlags() }, token: { disposition: -1 } }), "recipient");
assert.equal(classifyCombatant({ actor: { type: "npc", flags: partyFlags() }, token: { disposition: 0 } }), "recipient");
assert.equal(
  classifyCombatant({ actor: { type: "npc", isToken: true }, token: { disposition: 1, baseActor: { type: "npc", flags: partyFlags() } } }),
  "recipient"
);
assert.equal(classifyCombatant({ actor: { type: "character", hasPlayerOwner: true }, token: { disposition: 1 } }), "neutral");
assert.equal(classifyCombatant({ actor: { type: "npc", hasPlayerOwner: true }, token: { disposition: 1 } }), "neutral");
assert.equal(classifyCombatant({ actor: { type: "npc", hasPlayerOwner: true }, token: { disposition: 0 } }), "neutral");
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

// Recipients in CombatXpDialog come only from the party window
const prevGlobals = Object.fromEntries(
  ["Application", "game", "foundry", "ui"].map((k) => [k, globalThis[k]])
);
try {
  globalThis.Application = class {
    render() {}
    close() {}
  };
  const { CombatXpDialog } = await import("../module/apps/combat-xp-dialog.mjs");

  const makeActor = (id, name, extra = {}) => ({
    id,
    uuid: `Actor.${id}`,
    name,
    type: "character",
    hasPlayerOwner: true,
    isToken: false,
    system: { details: { level: { value: 1, xp: 0, xpNext: 1000 } } },
    async update(patch) {
      if ("system.details.level.xp" in patch) this.system.details.level.xp = patch["system.details.level.xp"];
    },
    ...extra,
  });
  const collection = (list) => Object.assign([...list], { get: (id) => list.find((a) => a.id === id) });
  const xpOf = (a) => a.system.details.level.xp;

  const snarf = makeActor("pc1", "Snarf snarf", { flags: partyFlags() });
  const absentPc = makeActor("pc2", "Benchwarmer", { flags: partyFlags() });
  const unlinkedBase = makeActor("pc3", "Unlinked PC", { flags: partyFlags() });
  const outsider = makeActor("pc4", "Outsider");
  const outsiderAway = makeActor("pc5", "Outsider Away");
  const unlinkedTokenActor = makeActor("pc3", "Unlinked PC", {
    uuid: "Scene.s1.Token.t3.Actor.pc3",
    isToken: true,
    token: { id: "t3", actorId: "pc3" },
  });
  const wolfBase = makeActor("npc1", "Wolf", { type: "npc" });
  const ally = makeActor("npc1", "Wolf", {
    type: "npc",
    uuid: "Scene.s1.Token.t4.Actor.npc1",
    isToken: true,
    token: { id: "t4", actorId: "npc1" },
  });
  const foe = makeActor("npc2", "Goblin", {
    type: "npc",
    hasPlayerOwner: false,
    system: { details: { xpValue: 300, level: { value: 1, xp: 0 } } },
  });

  const chat = [];
  const warnings = [];
  globalThis.foundry = { documents: { ChatMessage: { create: async (m) => chat.push(m) } } };
  globalThis.ui = { notifications: { warn: (m) => warnings.push(m), info() {}, error: (m) => assert.fail(m) } };
  globalThis.game = {
    actors: collection([snarf, absentPc, unlinkedBase, outsider, outsiderAway, wolfBase, foe]),
    i18n: { localize: (k) => k, format: (k) => k },
  };
  const combat = {
    id: "combat1",
    combatants: [
      { id: "c1", actorId: "pc1", actor: snarf, token: { disposition: 1 } },
      { id: "c2", actorId: "pc1", actor: snarf, token: { disposition: 1 } },
      { id: "c3", actorId: "pc3", actor: unlinkedTokenActor, token: { disposition: -1 } },
      { id: "c4", actorId: "npc1", actor: ally, token: { disposition: 1 } },
      { id: "c5", actorId: "pc4", actor: outsider, token: { disposition: 1 } },
      { id: "c6", actorId: "npc2", actor: foe, defeated: true, token: { disposition: -1 } },
    ],
  };
  const dialog = new CombatXpDialog(combat);

  assert.deepEqual(dialog.recipients.map((r) => r.id), ["pc1", "pc3", "pc2"]);
  assert.deepEqual(dialog.recipients.map((r) => r.inCombat), [true, true, false]);
  assert.ok(dialog.recipients.every((r) => r.included));
  assert.deepEqual(dialog.enemies.map((e) => [e.id, e.included]), [["c6", true], ["c5", false], ["c4", false]]);

  const root = { querySelector: () => null };
  dialog.bonusXp = 100;

  // A member removed while the dialog is open is dropped before any XP is awarded.
  absentPc.flags = {};
  await dialog._onAward(root);
  assert.deepEqual(warnings, ["CTSDND35.CombatXp.PartyChanged"]);
  assert.deepEqual(dialog.recipients.map((r) => r.id), ["pc1", "pc3"]);
  assert.equal(xpOf(snarf), 0);

  await dialog._onAward(root);
  assert.equal(chat.length, 1);
  assert.equal(xpOf(snarf), 200);
  assert.equal(xpOf(unlinkedBase), 200);
  for (const a of [absentPc, outsider, outsiderAway, unlinkedTokenActor, wolfBase, ally, foe]) {
    assert.equal(xpOf(a), 0, `${a.uuid} should get no XP`);
  }

  // An empty party window means no recipients.
  globalThis.game.actors = collection([outsider, outsiderAway, wolfBase, foe]);
  assert.equal(new CombatXpDialog(combat).recipients.length, 0);
} finally {
  for (const [k, v] of Object.entries(prevGlobals)) {
    if (v === undefined) delete globalThis[k];
    else globalThis[k] = v;
  }
}

console.log("combat-xp ok");
