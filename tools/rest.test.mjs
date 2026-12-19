import assert from "node:assert/strict";
import { canActorRest, computeRestPlan } from "../module/helpers/rest.mjs";

function makeActor(overrides = {}) {
  const base = {
    name: "Aria",
    type: "character",
    isOwner: true,
    statuses: new Set(),
    items: [],
    system: {
      details: {
        level: { value: 4 },
        status: { conditions: { fatigued: false, exhausted: false, dead: false } },
      },
      attributes: {
        hp: { value: 12, max: 32, nonlethal: 10 },
        turning: { pool: 5, expended: 3 },
        combat: {
          aooSpent: 2,
          standardLeft: false,
          moveLeft: false,
          swiftLeft: false,
          delayed: true,
          readied: false,
          teleported: true,
        },
      },
      abilities: {
        str: { value: 14, mod: 2, damage: 3, burn: 0, drain: 2, aging: 0 },
        dex: { value: 12, mod: 1, damage: 0, burn: 0, drain: 0, aging: 0 },
        con: { value: 16, mod: 3, damage: 0, burn: 2, drain: 0, aging: 0 },
        int: { value: 10, mod: 0, damage: 0, burn: 0, drain: 0, aging: 0 },
        wis: { value: 14, mod: 2, damage: 1, burn: 0, drain: 0, aging: 0 },
        cha: { value: 14, mod: 2, damage: 0, burn: 0, drain: 0, aging: 0 },
      },
      spellcasting: {
        classes: {
          cleric: { className: "Cleric", expended: { 0: 1, 1: 2, 2: 0 }, domainExpended: { 1: 1 } },
          combined: { className: "Combined", expended: { 1: 99 } },
        },
        summary: [
          { key: "cleric", className: "Cleric", preparation: "prepared" },
          { key: "combined", className: "Combined", preparation: "prepared" },
        ],
        powerPoints: 20,
        powerPointsCurrent: 7,
      },
    },
  };
  return {
    ...base,
    ...overrides,
    system: {
      ...base.system,
      ...(overrides.system || {}),
    },
  };
}

// 1. Night's rest (RAW 3.5e)
{
  const actor = makeActor();
  const plan = computeRestPlan(actor, { restType: "night", restHealingRule: "raw" });
  assert.equal(plan.hours, 8);
  assert.equal(plan.hp.healed, 4);
  assert.equal(plan.hp.next, 16);
  assert.equal(plan.nonlethal.removed, 10); // 4 * 8 = 32, clamped to 10
  assert.equal(plan.nonlethal.next, 0);
  assert.equal(plan.actorPatch["system.abilities.str.damage"], 2);
  assert.equal(plan.actorPatch["system.abilities.str.drain"], undefined); // drain untouched
  assert.equal(plan.actorPatch["system.abilities.con.burn"], 1);
  assert.equal(plan.actorPatch["system.abilities.wis.damage"], 0);
  assert.equal(plan.spellSlots.totalRestored, 4);
  assert.equal(plan.actorPatch["system.spellcasting.classes.cleric.expended.0"], 0);
  assert.equal(plan.actorPatch["system.spellcasting.classes.cleric.expended.1"], 0);
  assert.equal(plan.actorPatch["system.spellcasting.classes.cleric.expended.2"], undefined);
  assert.equal(plan.actorPatch["system.spellcasting.classes.cleric.domainExpended.1"], 0);
  assert.equal(plan.actorPatch["system.spellcasting.classes.combined.expended.1"], undefined);
  assert.equal(plan.hasPreparedCaster, true);
  assert.equal(plan.powerPoints.restored, 13);
  assert.equal(plan.actorPatch["system.spellcasting.powerPointsCurrent"], 20);
  assert.equal(plan.turning.restored, 3);
  assert.equal(plan.actorPatch["system.attributes.turning.expended"], 0);
  assert.equal(plan.combatReset, true);
  assert.equal(plan.actorPatch["system.attributes.combat.aooSpent"], 0);
  assert.equal(plan.actorPatch["system.attributes.combat.standardLeft"], true);
  assert.equal(plan.actorPatch["system.attributes.combat.delayed"], false);
  assert.equal(plan.hasChanges, true);
}

// 2. House rules: double, levelPlusCon, full + long-term care
{
  const actor = makeActor();
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "double" }).hp.healed, 8);
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "double", longTermCare: true }).hp.healed, 16);
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "levelPlusCon" }).hp.healed, 7); // 4 + 3
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "levelPlusCon", longTermCare: true }).hp.healed, 14);
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "full" }).hp.healed, 20); // 12 -> 32
  assert.equal(computeRestPlan(actor, { restType: "night", restHealingRule: "full", longTermCare: true }).hp.next, 32);
}

// 3. Complete bed rest (24 hr) doubles natural healing & ability recovery
{
  const actor = makeActor();
  const bed = computeRestPlan(actor, { restType: "bed", restHealingRule: "raw" });
  assert.equal(bed.hours, 24);
  assert.equal(bed.hp.healed, 8); // 4 * 2
  assert.equal(bed.actorPatch["system.abilities.str.damage"], 1); // 3 - 2
  const bedCare = computeRestPlan(actor, { restType: "bed", restHealingRule: "raw", longTermCare: true });
  assert.equal(bedCare.hp.healed, 16); // 4 * 2 * 2
  assert.equal(bedCare.actorPatch["system.abilities.str.damage"], 0); // 3 - 4 -> 0
}

// 4. Short rest (1 hr): nonlethal only, exhausted -> fatigued, no lethal HP/daily slots
{
  const actor = makeActor();
  actor.system.details.status.conditions.exhausted = true;
  actor.items = [
    { id: "i1", name: "Short Ability", system: { uses: { value: 0, max: 1, per: "sr" } } },
    { id: "i2", name: "Daily Ability", system: { uses: { value: 1, max: 3, per: "day" } } },
    { id: "i3", name: "Wand", system: { uses: { value: 10, max: 50, per: "charges" } } },
  ];
  const shortPlan = computeRestPlan(actor, { restType: "short" });
  assert.equal(shortPlan.hours, 1);
  assert.equal(shortPlan.hp.healed, 0);
  assert.equal(shortPlan.nonlethal.removed, 4); // 4 * 1
  assert.equal(shortPlan.nonlethal.next, 6);
  assert.equal(shortPlan.abilities.length, 0);
  assert.equal(shortPlan.spellSlots.totalRestored, 0);
  assert.equal(shortPlan.powerPoints.restored, 0);
  assert.equal(shortPlan.turning.restored, 0);
  assert.equal(shortPlan.actorPatch["system.details.status.conditions.exhausted"], false);
  assert.equal(shortPlan.actorPatch["system.details.status.conditions.fatigued"], true);
  assert.equal(shortPlan.itemUpdates.length, 1);
  assert.equal(shortPlan.itemUpdates[0]._id, "i1");

  // Night rest restores both sr and day items, not wand charges, and clears both conditions
  const nightPlan = computeRestPlan(actor, { restType: "night" });
  assert.equal(nightPlan.itemUpdates.length, 2);
  assert.equal(nightPlan.actorPatch["system.details.status.conditions.exhausted"], false);
  assert.equal(nightPlan.actorPatch["system.details.status.conditions.fatigued"], undefined);
}

// 5. Fatigued alone stays on short rest, clears on night rest
{
  const actor = makeActor();
  actor.system.details.status.conditions.fatigued = true;
  assert.equal(computeRestPlan(actor, { restType: "short" }).actorPatch["system.details.status.conditions.fatigued"], undefined);
  assert.equal(computeRestPlan(actor, { restType: "night" }).actorPatch["system.details.status.conditions.fatigued"], false);
}

// 6. Dead actor blocked
{
  const actor = makeActor();
  actor.system.details.status.conditions.dead = true;
  const plan = computeRestPlan(actor, { restType: "night" });
  assert.equal(plan.isDead, true);
  assert.equal(plan.hasChanges, false);
  assert.deepEqual(plan.actorPatch, {});
  assert.deepEqual(plan.itemUpdates, []);
}

// 7. Fully rested actor has no changes
{
  const actor = makeActor({
    system: {
      details: { level: { value: 2 }, status: { conditions: {} } },
      attributes: {
        hp: { value: 20, max: 20, nonlethal: 0 },
        turning: { pool: 3, expended: 0 },
        combat: { aooSpent: 0, standardLeft: true, moveLeft: true, swiftLeft: true },
      },
      abilities: { str: { mod: 0, damage: 0, burn: 0 } },
      spellcasting: { classes: {}, summary: [], powerPoints: 0, powerPointsCurrent: 0 },
    },
  });
  const plan = computeRestPlan(actor, { restType: "night" });
  assert.equal(plan.hasChanges, false);
  assert.deepEqual(plan.actorPatch, {});
}

// 8. Individual option toggles
{
  const actor = makeActor();
  actor.system.details.status.conditions.fatigued = true;
  const plan = computeRestPlan(actor, {
    restType: "night",
    healHp: false,
    healAbilities: false,
    resetResources: false,
    clearFatigue: false,
  });
  assert.equal(plan.hp.healed, 0);
  assert.equal(plan.nonlethal.removed, 0);
  assert.equal(plan.abilities.length, 0);
  assert.equal(plan.spellSlots.totalRestored, 0);
  assert.equal(plan.powerPoints.restored, 0);
  assert.equal(plan.turning.restored, 0);
  assert.equal(plan.conditions.cleared.length, 0);
  assert.equal(plan.combatReset, true);
}

// 9. canActorRest permissions
assert.equal(canActorRest({ type: "character", isOwner: true }), true);
assert.equal(canActorRest({ type: "character", isOwner: false }), false);
assert.equal(canActorRest({ type: "character", isOwner: false }, { isGM: true }), true);
assert.equal(canActorRest({ type: "npc", isOwner: true }), true);
assert.equal(canActorRest({ type: "vehicle", isOwner: true }), false);
assert.equal(canActorRest(null), false);

console.log("rest ok");
