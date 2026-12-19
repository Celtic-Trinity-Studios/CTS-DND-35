import assert from "node:assert/strict";
import {
  SRD_NPC_SERVICES,
  buildServiceItemData,
  computeServiceActorUpdate,
  isServiceItem,
  isUnlimitedService,
} from "../module/helpers/npc-services.mjs";
import { isMerchantSellableItem, isMerchantTradableItem } from "../module/utils/merchant-trade.mjs";

const raiseDead = SRD_NPC_SERVICES.find((s) => /raise dead/i.test(s.name));
assert.ok(raiseDead, "Raise Dead preset exists");
assert.equal(raiseDead.price, 5450);

const item = buildServiceItemData(raiseDead);
assert.equal(item.type, "equipment");
assert.equal(isServiceItem(item), true);
assert.equal(isUnlimitedService(item), true);
assert.equal(isMerchantTradableItem(item), true);
assert.equal(isMerchantSellableItem(item), false);

const limited = { type: "equipment", system: { equipmentType: "service", service: { unlimited: false } } };
assert.equal(isUnlimitedService(limited), false);

const normalSword = { type: "weapon", name: "Longsword" };
assert.equal(isServiceItem(normalSword), false);
assert.equal(isMerchantSellableItem(normalSword), true);

// Healing calculation
const clw = buildServiceItemData(SRD_NPC_SERVICES.find((s) => /cure light wounds/i.test(s.name)));
const woundedActor = {
  system: {
    attributes: { hp: { value: 4, max: 12 } },
    conditions: { blinded: true, dead: false },
  },
};
const healRes = computeServiceActorUpdate(clw, woundedActor, { rolledHeal: 6 });
assert.equal(healRes.updates["system.attributes.hp.value"], 10);

// Cap at max HP
const overHeal = computeServiceActorUpdate(clw, woundedActor, { rolledHeal: 50 });
assert.equal(overHeal.updates["system.attributes.hp.value"], 12);

// Full Heal
const healPreset = buildServiceItemData(SRD_NPC_SERVICES.find((s) => s.key === "heal"));
const fullRes = computeServiceActorUpdate(healPreset, woundedActor);
assert.equal(fullRes.updates["system.attributes.hp.value"], 12);

// Raise Dead brings dead actor to >= 1 HP
const deadActor = {
  system: {
    attributes: { hp: { value: -10, max: 20 } },
    details: { level: 5 },
    conditions: { dead: true, unconscious: true },
  },
};
const raiseRes = computeServiceActorUpdate(item, deadActor);
assert.ok(raiseRes.updates["system.attributes.hp.value"] >= 1);

console.log("npc-services.test.mjs passed!");
