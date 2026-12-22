/**
 * Actor & item automatic mechanics hooks:
 * 1. Con permanent increase → retroactive HP (3.5e SRD): +ΔCon modifier × character level.
 * 2. Actor size change → preserve each weapon/attack's base `damageSize` and shift
 *    explicit `weaponSize` so carried gear and natural attacks scale with size
 *    (without double-scaling pre-sized monster weapons).
 * 3. Weapon/attack `weaponSize` edit → preserve prior size as `damageSize` when
 *    `damageFormula` was not overwritten in the same update.
 * 4. Toughness-family feats add or remove their hit points.
 */

import { getSizeIndex, getSizeKey } from "../helpers/size-rules.mjs";
import { sameWeaponSize, weaponDamageFormula, weaponSizeChangePatch } from "../helpers/item-wizard-data.mjs";
import { assignWeaponSizePatch, weaponSizeUpdateData } from "../helpers/weapon-size-sync.mjs";
import { actorHasMasterLinguist, isMasterLinguistName, masterLinguistTakenLevel } from "../helpers/languages.mjs";
import { syncToughnessHp, toughnessHpBatchActive } from "../helpers/toughness-hp.mjs";
import { toughnessFeatHp } from "../helpers/table-combat.mjs";

async function syncActorToughnessHp(actor, userId) {
  if (userId && userId !== game.user.id) return;
  if (!actor || toughnessHpBatchActive()) return;
  try {
    await syncToughnessHp(actor);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not apply Toughness hit points:", err);
  }
}

const _pendingConValue = new Map();
const _pendingActorSize = new Map();

export function registerActorCharacterMechanicsHooks() {
  Hooks.on("preUpdateActor", (actor, update) => {
    const nextSize = foundry.utils.getProperty(update, "system.traits.size");
    if (nextSize !== undefined) {
      _pendingActorSize.set(actor.uuid, String(actor.system?.traits?.size || "med"));
    }

    if (actor.type !== "character") return;
    const nextCon = foundry.utils.getProperty(update, "system.abilities.con.value");
    if (nextCon === undefined) return;
    _pendingConValue.set(actor.uuid, Number(actor.system?.abilities?.con?.value));
  });

  Hooks.on("updateActor", async (actor, changed, _opts, userId) => {
    if (userId && userId !== game.user.id) return;

    // 1. Actor size change → keep weapon/attack damage scaling accurately
    if (foundry.utils.hasProperty(changed, "system.traits.size")) {
      const oldSize = _pendingActorSize.get(actor.uuid);
      _pendingActorSize.delete(actor.uuid);
      const newSize = String(actor.system?.traits?.size || "med");
      const oldIdx = getSizeIndex(oldSize);
      const newIdx = getSizeIndex(newSize);
      if (oldSize && oldIdx >= 0 && newIdx >= 0 && newIdx !== oldIdx) {
        const delta = newIdx - oldIdx;
        const updates = [];
        for (const item of actor.items || []) {
          if (item.type !== "weapon" && item.type !== "attack") continue;
          const sys = item.system || {};
          const oldWeaponSize = String(sys.weaponSize || "").trim();
          const hasDamageSize = Boolean(String(sys.damageSize || "").trim());
          const patch = { _id: item.id };
          let dirty = false;

          if (!hasDamageSize) {
            const isUnarmed = sys.weaponType === "unarmed" || /unarmed/i.test(String(item.name || ""));
            const isNaturalOrAttack =
              item.type === "attack" || sys.weaponType === "natural" || sys.natural === true || sys.natural === "true";
            const baseSize =
              oldWeaponSize ||
              String(sys.size || "").trim() ||
              (isNaturalOrAttack && !isUnarmed ? oldSize : "med");
            patch["system.damageSize"] = baseSize;
            dirty = true;
          }

          if (oldWeaponSize) {
            const oldWIdx = getSizeIndex(oldWeaponSize);
            if (oldWIdx >= 0) {
              patch["system.weaponSize"] = getSizeKey(oldWIdx + delta);
              dirty = true;
            }
          }

          if (dirty) updates.push(patch);
        }
        if (updates.length) {
          try {
            await actor.updateEmbeddedDocuments("Item", updates);
          } catch (err) {
            console.warn("CTS 3.5e SRD | Could not sync weapon sizes after actor size change:", err);
          }
        }
      }
    }

    // 2. Con permanent increase → retroactive HP
    if (actor.type !== "character") return;

    const oldVal = _pendingConValue.get(actor.uuid);
    _pendingConValue.delete(actor.uuid);
    if (oldVal === undefined || !foundry.utils.hasProperty(changed, "system.abilities.con.value")) return;

    const newVal = Number(actor.system?.abilities?.con?.value);
    if (!Number.isFinite(oldVal) || !Number.isFinite(newVal) || newVal === oldVal) return;

    const oldMod = Math.floor((Number(oldVal) - 10) / 2);
    const newMod = Math.floor((newVal - 10) / 2);
    const delta = newMod - oldMod;
    const level = Math.max(0, Math.floor(Number(actor.system?.details?.level?.value) || 0));
    if (delta === 0 || level === 0) return;

    const hpDelta = delta * level;
    const hp = actor.system.attributes?.hp ?? {};
    const max = Math.max(0, Math.floor(Number(hp.max) || 0) + hpDelta);
    const value = Math.max(0, Math.floor(Number(hp.value) || 0) + hpDelta);

    try {
      await actor.update({ "system.attributes.hp.max": max, "system.attributes.hp.value": value });
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not apply Con-based HP adjustment:", err);
    }
  });

  // 3. Weapon/attack weaponSize edited directly → rewrite damage and weight for that size
  Hooks.on("preUpdateItem", (item, update) => {
    if (item.type !== "weapon" && item.type !== "attack") return;
    if (!foundry.utils.hasProperty(update, "system.weaponSize")) return;

    const nextSize = String(foundry.utils.getProperty(update, "system.weaponSize") || "").trim();
    if (sameWeaponSize(nextSize, item.system?.weaponSize)) return;

    const currentFormula = weaponDamageFormula(item.system);
    const submittedFormula = foundry.utils.hasProperty(update, "system.damageFormula")
      ? String(foundry.utils.getProperty(update, "system.damageFormula") || "").trim()
      : null;
    const submittedWeight = foundry.utils.hasProperty(update, "system.weight")
      ? Number(foundry.utils.getProperty(update, "system.weight"))
      : null;
    const patch = weaponSizeChangePatch(item.system, nextSize, {
      submittedFormula,
      submittedWeight: Number.isFinite(submittedWeight) ? submittedWeight : null,
    });
    // The sheet may already have scaled the formula and filled missing catalog damage.
    // Keep that written result instead of scaling the old formula a second time.
    if (submittedFormula && submittedFormula !== currentFormula && submittedFormula === patch.damageFormula) {
      assignWeaponSizePatch(update, patch);
      return;
    }
    if (submittedFormula && submittedFormula !== currentFormula && currentFormula) {
      foundry.utils.setProperty(update, "system.damageSize", patch.damageSize || nextSize);
      return;
    }
    assignWeaponSizePatch(update, patch);
  });

  Hooks.on("createItem", async (item, _options, userId) => {
    if (item?.actor && (item.type === "feat" || item.type === "class") && (item.type === "class" || toughnessFeatHp(item))) {
      await syncActorToughnessHp(item.actor, userId);
    }
  });

  Hooks.on("deleteItem", async (item, _options, userId) => {
    if (item?.actor && (item.type === "feat" || item.type === "class") && (item.type === "class" || toughnessFeatHp(item))) {
      await syncActorToughnessHp(item.actor, userId);
    }
  });

  Hooks.on("updateItem", async (item, changed, options, userId) => {
    if (options?.ctsWeaponSizeFill) return;
    if (userId && userId !== game.user?.id) return;
    if ((item?.type === "weapon" || item?.type === "attack") && foundry.utils.hasProperty(changed, "system.weaponSize")) {
      if (!weaponDamageFormula(item.system)) {
        try {
          const patch = await weaponSizeUpdateData(item, item.system?.weaponSize);
          if (patch?.damageFormula) {
            const fill = {};
            assignWeaponSizePatch(fill, patch);
            await item.update(fill, { ctsWeaponSizeFill: true });
          }
        } catch (err) {
          console.warn("CTS 3.5e SRD | Could not fill weapon stats for the new size:", err);
        }
      }
    }
    if (!item?.actor) return;
    if (item.type === "class" && foundry.utils.hasProperty(changed, "system.level")) {
      await syncActorToughnessHp(item.actor, userId);
      return;
    }
    if (item.type !== "feat") return;
    if (!foundry.utils.hasProperty(changed, "name") && !foundry.utils.hasProperty(changed, "system") && !toughnessFeatHp(item)) return;
    await syncActorToughnessHp(item.actor, userId);
  });

  // 5. Master Linguist → remember the level the feat was taken so later levels grant a language slot.
  Hooks.on("createItem", async (item, _options, userId) => {
    if (userId && userId !== game.user.id) return;
    if (!item?.actor || item.type !== "feat" || !isMasterLinguistName(item.name)) return;
    const level = Math.max(1, Math.floor(Number(item.actor.system?.details?.level?.value) || 1));
    const taken = masterLinguistTakenLevel(item.actor) || level;
    try {
      if (!item.getFlag?.("cts-dnd-35", "takenAtLevel")) {
        await item.setFlag("cts-dnd-35", "takenAtLevel", taken);
      }
      const savedTaken = Math.floor(Number(item.actor.system?.details?.languageBuild?.masterLinguistTakenLevel) || 0);
      if (!savedTaken) {
        await item.actor.update({ "system.details.languageBuild.masterLinguistTakenLevel": taken });
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not record Master Linguist level:", err);
    }
  });

  Hooks.on("deleteItem", async (item, _options, userId) => {
    if (userId && userId !== game.user.id) return;
    if (!item?.actor || item.type !== "feat" || !isMasterLinguistName(item.name)) return;
    if (actorHasMasterLinguist(item.actor)) return;
    try {
      await item.actor.update({ "system.details.languageBuild.masterLinguistTakenLevel": 0 });
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not clear Master Linguist level:", err);
    }
  });
}
