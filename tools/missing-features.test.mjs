import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evaluateFormula, formulaContextFromActor } from "../module/helpers/formula-eval.mjs";
import { collectItemChangeBonuses, normalizeItemChanges } from "../module/helpers/item-changes.mjs";
import { displayItemName, isItemIdentified } from "../module/helpers/item-identify.mjs";
import { spendCharge, defaultChargesForName } from "../module/helpers/item-charges.mjs";
import { canPlaceInContainer, isContainerItem, organizeContainerInventory } from "../module/helpers/containers.mjs";
import { enhancementPriceGp, stackedEnhancementBonus, materialKeyFromName } from "../module/helpers/enhancements-materials.mjs";
import { chatCardButtonsHtml, parseDamageFromChatHtml, spellResistanceSucceeds } from "../module/helpers/chat-card-actions.mjs";
import { parseStatblock } from "../module/helpers/statblock-parse.mjs";
import { generateTreasure, averageTreasureGp } from "../module/helpers/treasure-generate.mjs";
import { partyEncounterLevel, pickEncounterMonsters, parseCr } from "../module/helpers/encounter-generate.mjs";
import { craftQuote, wandPriceGp } from "../module/helpers/crafting-rules.mjs";
import { parsePoisonText, poisonSaveSucceeds } from "../module/helpers/poison-track.mjs";
import { recoverableAmmo } from "../module/helpers/ammo-recovery.mjs";
import { familiarHp, companionHd } from "../module/helpers/companion-rules.mjs";
import { normalizeAura, tokenInAura } from "../module/helpers/aura-rules.mjs";
import { detectionFromSenses } from "../module/helpers/detection-modes.mjs";
import {
  movementIgnoresAoo,
  movementProvokesAoo,
  threatenedByTokens,
  threatensSquare,
  tokenPose,
  tokensLeavingThreat,
} from "../module/helpers/aoo-provoke.mjs";
import { tokenDistanceFt } from "../module/helpers/combat-resolution.mjs";

const systemJson = JSON.parse(readFileSync(new URL("../system.json", import.meta.url), "utf8"));
assert.equal(Boolean(systemJson.documentTypes.Actor.trap), true);
assert.equal(Boolean(systemJson.documentTypes.Actor.object), true);
assert.equal(Boolean(systemJson.documentTypes.Item.aura), true);
assert.equal(Boolean(systemJson.documentTypes.Item.enhancement), true);
assert.equal(Boolean(systemJson.documentTypes.Item.material), true);
assert.match(systemJson.version, /^\d+\.\d+\.\d+$/);

const ctx = formulaContextFromActor({
  system: {
    abilities: { str: { mod: 3 }, dex: { mod: 1 } },
    attributes: { bab: { total: 4 }, hp: { max: 20 } },
    details: { level: { value: 5 } },
  },
});
assert.equal(evaluateFormula("floor(@level / 2) + @str", ctx).value, 5);
assert.equal(evaluateFormula("2 + 3 * 4", ctx).value, 14);
assert.equal(evaluateFormula("nope", ctx).ok, false);

assert.deepEqual(normalizeItemChanges([{ key: "ac", formula: "+2" }, { key: "nope", formula: "1" }]), [
  { key: "ac", formula: "+2", bonusType: "" },
]);
const changeTotals = collectItemChangeBonuses([
  { type: "buff", system: { active: true, changes: [{ key: "ac", formula: "2" }, { key: "str", formula: "@level" }] } },
], { system: { details: { level: { value: 4 } }, abilities: {} } });
assert.equal(changeTotals.ac, 2);
assert.equal(changeTotals.str, 4);

const magicSword = { type: "weapon", name: "+1 longsword", system: { enhancement: 1, identified: false } };
assert.equal(isItemIdentified(magicSword), false);
assert.equal(displayItemName(magicSword), "Unidentified weapon");
assert.equal(isItemIdentified({ type: "weapon", name: "Longsword", system: {} }), true);

assert.equal(defaultChargesForName("Wand of Magic Missile").max, 50);
assert.equal(spendCharge({ charges: { value: 2, max: 50 } }).charges.value, 1);
assert.equal(spendCharge({ charges: { value: 0, max: 50 } }).ok, false);

const pack = { _id: "bag", type: "equipment", name: "Backpack", system: { container: true, containerCapacity: 40 } };
const rope = { _id: "rope", type: "equipment", name: "Rope", system: { weight: 10, quantity: 1, containerId: "bag" } };
const organized = organizeContainerInventory([pack, rope]);
assert.equal(organized.containers[0].children.length, 1);
assert.equal(canPlaceInContainer(rope, pack, 0).ok, true);
assert.equal(isContainerItem({ type: "equipment", name: "Backpack (empty)", system: {} }), true);

assert.equal(enhancementPriceGp(1), 2000);
assert.equal(enhancementPriceGp(2, { armor: true }), 4000);
assert.equal(stackedEnhancementBonus(1, [{ bonus: 1 }]), 2);
assert.equal(materialKeyFromName("Mithral shirt"), "mithral");

assert.match(chatCardButtonsHtml({ damage: 7, saveAbility: "ref", saveDc: 15, sr: 12 }), /Apply 7 damage/);
assert.equal(parseDamageFromChatHtml("Damage: <strong>8</strong>").damage, 8);
assert.equal(spellResistanceSucceeds(5, 15, 10).passed, true);
assert.equal(spellResistanceSucceeds(1, 20, 10).passed, false);

const goblin = parseStatblock(`Goblin
CR 1/3
Small humanoid (goblinoid)
HD 1d8+1 (5 hp)
Init +1
Speed 30 ft.
AC 15, touch 12, flat-footed 14
BAB +1; Grp -3
Saves Fort +3, Ref +1, Will -1
Abilities Str 11, Dex 13, Con 12, Int 10, Wis 9, Cha 6`);
assert.equal(goblin.name, "Goblin");
assert.equal(goblin.system.attributes.hp.max, 5);
assert.equal(goblin.system.abilities.dex.value, 13);
assert.equal(goblin.system.details.cr, "1/3");

const treasure = generateTreasure(1, () => 0.5);
assert.equal(treasure.el, 1);
assert.ok(averageTreasureGp(5) > 0);

assert.equal(parseCr("1/2"), 0.5);
assert.equal(partyEncounterLevel([4, 4, 4, 4]), 4);
assert.equal(pickEncounterMonsters([{ name: "Orc", cr: "1" }, { name: "Goblin", cr: "1/3" }], 1, () => 0).length > 0, true);

assert.equal(wandPriceGp(1, 1), 750);
assert.match(craftQuote({ kind: "wand", spellLevel: 1, casterLevel: 1 }).summary, /craft/);

assert.equal(parsePoisonText("poison (injury, Fort DC 14, 1d4 Con)").dc, 14);
assert.equal(poisonSaveSucceeds(15, 2, 14), true);
assert.equal(recoverableAmmo(5), 2);
assert.equal(familiarHp(20), 10);
assert.equal(companionHd(1), 2);
assert.equal(normalizeAura({ active: true, radiusFt: 10 }).radiusFt, 10);
assert.equal(tokenInAura({ x: 0, y: 0, size: 1 }, { x: 1, y: 0 }, 10, 5), true);
assert.equal(detectionFromSenses({ darkvision: 60 }).visionMode, "darkvision");
assert.equal(threatensSquare({ attackerReachFt: 5, distanceFt: 5 }), true);
assert.equal(movementProvokesAoo({ fromThreatened: true, toThreatened: false }), true);
assert.equal(movementProvokesAoo({ fromThreatened: true, toThreatened: false, isFiveFootStep: true }), false);
assert.equal(movementProvokesAoo({ fromThreatened: true, toThreatened: false, teleported: true }), false);

function aooActor(reachFt = 5) {
  return {
    statuses: { has: () => false },
    system: {
      traits: { reachFt },
      details: { status: { conditions: {} } },
      attributes: { combat: { flatFooted: false }, aoo: { remaining: 1 } },
    },
  };
}

function aooToken({ id, x, y, disposition, reachFt = 5 }) {
  return {
    id,
    name: id,
    x,
    y,
    document: { id, x, y, width: 1, height: 1, disposition },
    actor: aooActor(reachFt),
    disposition,
  };
}

const heroStart = aooToken({ id: "hero", x: 100, y: 100, disposition: 1 });
const heroAfterStep = aooToken({ id: "hero", x: 200, y: 100, disposition: 1 });
const orc = aooToken({ id: "orc", x: 0, y: 100, disposition: -1 });
const spreadHero = { ...heroAfterStep, id: undefined };
assert.equal(tokenDistanceFt(tokenPose(heroStart), tokenPose(orc), 100, 5), 5);
assert.equal(tokenDistanceFt(tokenPose(heroAfterStep), tokenPose(orc), 100, 5), 10);
assert.deepEqual(
  threatenedByTokens(tokenPose(heroStart), [heroStart, orc], null, { gridSize: 100, gridDistanceFt: 5 }).map((token) => token.id),
  ["orc"],
);
assert.deepEqual(
  threatenedByTokens(spreadHero, [heroAfterStep], null, { gridSize: 100, gridDistanceFt: 5 }).map((token) => token.id),
  [],
);
assert.deepEqual(
  tokensLeavingThreat(
    threatenedByTokens(tokenPose(heroStart), [orc], null, { gridSize: 100, gridDistanceFt: 5 }),
    threatenedByTokens(tokenPose(heroAfterStep), [orc], null, { gridSize: 100, gridDistanceFt: 5 }),
  ).map((token) => token.id),
  ["orc"],
);
assert.deepEqual(
  threatenedByTokens(tokenPose(heroAfterStep), [heroAfterStep], null, { gridSize: 100, gridDistanceFt: 5 }),
  [],
);
assert.equal(movementIgnoresAoo({ passed: { waypoints: [{ action: "displace" }] } }), true);
assert.equal(movementIgnoresAoo({ origin: { x: 0, y: 0 }, destination: { x: 100, y: 0 }, passed: { waypoints: [{ action: "walk" }] } }), false);
