/**
 * Keep breath weapon attack items on dragons, breath-weapon monsters, and half-dragons.
 */

import {
  actorHasHalfDragon,
  breathWeaponItem,
  breathWeaponRepairPlan,
  halfDragonBreathSpec,
  isBreathWeaponItem,
  parseActorBreathWeapons,
} from "../helpers/breath-weapons.mjs";

const syncing = new Set();

/**
 * Add or repair breath weapon items from the actor writeup.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
export async function ensureActorBreathWeapons(actor) {
  if (!actor || (actor.type !== "npc" && actor.type !== "character")) return false;
  if (!actor.isOwner && !globalThis.game?.user?.isGM) return false;
  if (syncing.has(actor.id)) return false;
  syncing.add(actor.id);
  try {
    let changed = false;
    const specs = parseActorBreathWeapons(actor);
    if (specs.length) {
      const plan = breathWeaponRepairPlan(actor, specs);
      if (plan.creates.length) {
        await actor.createEmbeddedDocuments("Item", plan.creates);
        changed = true;
      }
      if (plan.updates.length) {
        await actor.updateEmbeddedDocuments("Item", plan.updates);
        changed = true;
      }
    }

    if (actorHasHalfDragon(actor)) {
      const template = [...(actor.items || [])].find((item) => item.type === "template" && /half[-\s]?dragon/i.test(item.name || ""));
      changed = (await grantHalfDragonBreath(actor, template)) || changed;
    }
    return changed;
  } finally {
    syncing.delete(actor.id);
  }
}

export async function grantHalfDragonBreath(actor, templateItem) {
  if (!actor) return false;
  const spec = halfDragonBreathSpec(actor);
  const existing = [...(actor.items || [])].find((item) => isBreathWeaponItem(item));
  const data = breathWeaponItem(spec);
  data.flags = {
    "cts-dnd-35": {
      templateSource: templateItem?.id || "",
      templateName: templateItem?.name || "Half-Dragon",
      templateBreathWeapon: true,
    },
  };
  if (!existing) {
    await actor.createEmbeddedDocuments("Item", [data]);
    return true;
  }
  const currentDc = existing.system?.save?.dc;
  if (String(existing.system?.damageFormula || "") === "6d8" && Number(currentDc) === Number(spec.saveDc) && existing.system?.breathWeapon) {
    return false;
  }
  if (existing.flags?.["cts-dnd-35"]?.templateBreathWeapon || !existing.system?.damageFormula) {
    await existing.update({
      "system.breathWeapon": true,
      "system.damageFormula": existing.system?.damageFormula || "6d8",
      "system.save.ability": "ref",
      "system.save.dc": spec.saveDc,
      "system.save.half": true,
      "system.spellLike": true,
      "system.weaponSubtype": "ranged",
      "system.breath.recharge": "1/day",
    });
    return true;
  }
  return false;
}

export async function removeHalfDragonBreath(actor, templateItem) {
  if (!actor || !templateItem) return;
  const ids = [...(actor.items || [])]
    .filter((item) => item.flags?.["cts-dnd-35"]?.templateBreathWeapon === true
      && item.flags?.["cts-dnd-35"]?.templateSource === templateItem.id)
    .map((item) => item.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
}
