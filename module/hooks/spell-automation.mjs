/**
 * Runtime spell automation engine for CTS 3.5e SRD.
 *
 * - Evaluates spell effects (buffs, size changes, status conditions, damage,
 *   healing, temporary HP) when a spell is cast and `autoApplySpellEffects` is on.
 * - Routes updates on actors/tokens owned by another player or the GM through
 *   the active GM over `system.cts-dnd-35` socket.
 * - Resizes tokens when a buff with `sizeSteps` is applied (e.g. Enlarge Person
 *   1×1 → 2×2) and restores their original footprint when removed or deactivated.
 * - Ticks down round-based spell buff durations at the start of the caster's turn.
 * - Provides chat-card buttons for applying to a selected token or removing a buff.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { isCombatantForAttacker } from "../helpers/combat-resolution.mjs";
import { describeDamageRoll, resolveEnergyDamage } from "../helpers/damage-breakdown.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel } from "../helpers/size-rules.mjs";
import { formatRemainingDuration } from "../helpers/spell-area.mjs";
import {
  combatTickDuration,
  currentWorldTime,
  durationTiming,
  isActiveGm,
  syncDurationToWorldTime,
} from "../helpers/calendar.mjs";
import {
  normalizeItemStatuses,
  removeItemStatus,
  upsertItemStatus,
} from "../helpers/item-status.mjs";
import {
  buildSpellBuffPayload,
  computeHealingApplication,
  creatureIsPartySide,
  formatModifierSummary,
  gridSizeForSizeKey,
  resolveSpellAutomation,
  spellSkipsPartyDebuff,
} from "../helpers/spell-automation.mjs";
import { executeApplyDamage } from "../utils/combat-damage.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";
import { getItemAndActorFromHookArgs } from "../utils/item-hook-args.mjs";
const FLAG_SCOPE = "cts-dnd-35";
const FLAG_BUFF_KEY = "spellAutomation";
const FLAG_BASE_TOKEN_SIZE = "baseTokenSize";
const SOCKET_NAME = "system.cts-dnd-35";
const VALID_CONDITIONS = new Set(CTSDND35.statusConditions.map((c) => c.key));

/** @type {Map<string, (result: object) => void>} */
const pendingRequests = new Map();

function _esc(str) {
  const fn = foundry?.utils?.escapeHTML;
  if (typeof fn === "function") return fn(String(str ?? ""));
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _canSeeExactStats(actor) {
  if (!actor) return false;
  if (game.user?.isGM) return true;
  if (actor.isOwner) return true;
  const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
  return Boolean(actor.testUserPermission?.(game.user, observer));
}

function _encodePayload(obj) {
  try {
    return encodeURIComponent(JSON.stringify(obj));
  } catch {
    return "";
  }
}

function _decodePayload(str) {
  try {
    return JSON.parse(decodeURIComponent(String(str ?? "")));
  } catch {
    return null;
  }
}

function _emitGmRequest(payload, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const activeGm = game.users?.activeGM ?? game.users?.find((u) => u.active && u.isGM);
    if (!activeGm) {
      resolve({ ok: false, error: "An active GM is required to apply spell effects to that target." });
      return;
    }
    const requestId = foundry.utils.randomID();
    const timer = window.setTimeout(() => {
      if (pendingRequests.has(requestId)) {
        pendingRequests.delete(requestId);
        resolve({ ok: false, error: "Timed out waiting for GM to apply spell effect." });
      }
    }, timeoutMs);
    pendingRequests.set(requestId, (result) => {
      window.clearTimeout(timer);
      resolve(result);
    });
    game.socket.emit(SOCKET_NAME, {
      ...payload,
      requestId,
      userId: game.user?.id,
      gmUserId: activeGm.id,
    });
  });
}

function _computeNetBuffSizeSteps(actor) {
  if (!actor) return 0;
  const stackAll = Boolean(getHouseRules().stackAllBonuses);
  const seen = new Set();
  let total = 0;
  for (const item of actor.items ?? []) {
    if (item.type !== "buff") continue;
    const active = item.system?.active === true || item.system?.active === "true";
    if (!active) continue;
    const key = String(item.name || "").trim().toLowerCase();
    if (!stackAll && key && seen.has(key)) continue;
    if (key) seen.add(key);
    total += Math.trunc(Number(item.system?.modifiers?.sizeSteps) || 0);
  }
  return total;
}

function _collectTokenDocsForActor(actor, specificTokenDoc = null) {
  if (!actor) return [];
  if (actor.isToken) {
    const tok = specificTokenDoc ?? actor.token;
    return tok ? [tok] : [];
  }
  const docs = new Map();
  if (specificTokenDoc?.actorLink) docs.set(specificTokenDoc.uuid || specificTokenDoc.id, specificTokenDoc);
  for (const scene of game.scenes ?? []) {
    for (const tok of scene.tokens ?? []) {
      if (tok.actorLink && tok.actorId === actor.id) {
        docs.set(tok.uuid || tok.id, tok);
      }
    }
  }
  return [...docs.values()];
}

/**
 * Sync token grid footprint(s) for `actor` with its active buff `sizeSteps`.
 * Saves original `{ width, height }` in `flags["cts-dnd-35"].baseTokenSize` before
 * modifying, and restores it once net `sizeSteps === 0`.
 * @param {Actor} actor
 * @param {TokenDocument | null} [specificTokenDoc]
 */
export async function syncActorTokenSizes(actor, specificTokenDoc = null) {
  if (!actor || !game.user?.isGM) return;
  const sizeSteps = _computeNetBuffSizeSteps(actor);
  const baseSize = String(actor._source?.system?.traits?.size ?? actor.system?.traits?.size ?? "med").trim() || "med";
  const baseIdx = getSizeIndex(baseSize);
  const tokenDocs = _collectTokenDocsForActor(actor, specificTokenDoc);
  if (!tokenDocs.length) return;

  for (const tok of tokenDocs) {
    try {
      const saved = tok.getFlag?.(FLAG_SCOPE, FLAG_BASE_TOKEN_SIZE);
      if (sizeSteps !== 0 && baseIdx >= 0) {
        const effSize = getSizeKey(baseIdx + sizeSteps);
        const desired = gridSizeForSizeKey(effSize);
        const patch = {};
        if (!saved || !Number.isFinite(Number(saved.width))) {
          patch[`flags.${FLAG_SCOPE}.${FLAG_BASE_TOKEN_SIZE}`] = {
            width: Number(tok.width) || 1,
            height: Number(tok.height) || 1,
          };
        }
        if (Number(tok.width) !== desired.width) patch.width = desired.width;
        if (Number(tok.height) !== desired.height) patch.height = desired.height;
        if (Object.keys(patch).length) {
          await tok.update(patch);
        }
      } else if (saved && Number.isFinite(Number(saved.width))) {
        const patch = {
          width: Math.max(0.25, Number(saved.width) || 1),
          height: Math.max(0.25, Number(saved.height) || Number(saved.width) || 1),
          [`flags.${FLAG_SCOPE}.-=${FLAG_BASE_TOKEN_SIZE}`]: null,
        };
        await tok.update(patch);
      }
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not sync token size for ${tok.name || actor.name}:`, err);
    }
  }
}

async function _resolveActorAndToken(targetActorUuid, targetTokenUuid) {
  let tokenDoc = null;
  let actor = null;
  if (targetTokenUuid) {
    try {
      const t = await fromUuid(targetTokenUuid);
      if (t?.documentName === "Token") {
        tokenDoc = t;
        actor = t.actor ?? null;
      }
    } catch {
      /* ignore */
    }
  }
  if (!actor && targetActorUuid) {
    try {
      const doc = await fromUuid(targetActorUuid);
      if (doc?.documentName === "Token") {
        tokenDoc = tokenDoc ?? doc;
        actor = doc.actor ?? null;
      } else if (doc?.documentName === "Actor") {
        actor = doc;
      }
    } catch {
      /* ignore */
    }
  }
  return { actor: actorForPersist(actor) ?? actor, tokenDoc };
}

/**
 * Execute a spell effect payload locally on the target actor.
 * Must be called on a client with permission to modify the target (typically GM).
 */
export async function executeApplySpellEffect({ targetActorUuid, targetTokenUuid = null, payload }) {
  try {
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "Invalid spell effect payload." };
    }
    const { actor, tokenDoc } = await _resolveActorAndToken(targetActorUuid, targetTokenUuid);
    if (!actor || actor.documentName !== "Actor") {
      return { ok: false, error: "Target actor could not be found." };
    }

    const applied = [];
    let buffId = null;
    const sizeSteps = Math.trunc(Number(payload.buff?.modifiers?.sizeSteps) || 0);

    // 1. Buff / Debuff item
    if (payload.buff && typeof payload.buff === "object") {
      const buffName = String(payload.buff.name || payload.spellName || "Spell Buff").trim();
      const modifiers = payload.buff.modifiers && typeof payload.buff.modifiers === "object"
        ? foundry.utils.deepClone(payload.buff.modifiers)
        : {};
      const modifierTypes = payload.buff.modifierTypes && typeof payload.buff.modifierTypes === "object"
        ? foundry.utils.deepClone(payload.buff.modifierTypes)
        : {};
      const roundsRemaining =
        payload.buff.durationRounds != null && Number.isFinite(Number(payload.buff.durationRounds))
          ? Math.max(1, Math.floor(Number(payload.buff.durationRounds)))
          : null;
      const durationLabel = String(payload.buff.durationLabel || "");
      const timing = durationTiming(roundsRemaining);
      const meta = {
        spellName: String(payload.spellName || buffName),
        casterName: String(payload.casterName || ""),
        casterActorUuid: payload.casterActorUuid ?? null,
        casterTokenId: payload.casterTokenId ?? null,
        casterActorId: payload.casterActorId ?? null,
        roundsRemaining,
        durationLabel,
        createdRound: payload.createdRound ?? null,
        appliedAt: Date.now(),
        appliedAtWorldTime: timing.appliedAtWorldTime,
        durationSeconds: timing.durationSeconds,
        expiresAtWorldTime: timing.expiresAtWorldTime,
      };
      const descParts = [];
      if (payload.casterName) descParts.push(`<p><em>Applied by ${_esc(payload.casterName)}.</em></p>`);
      const modSummary = formatModifierSummary(modifiers, modifierTypes);
      if (modSummary.length) descParts.push(`<p><strong>Modifiers:</strong> ${_esc(modSummary.join(", "))}</p>`);
      if (durationLabel) descParts.push(`<p><strong>Duration:</strong> ${_esc(durationLabel)}</p>`);
      for (const n of payload.notes || []) descParts.push(`<p>${_esc(n)}</p>`);
      if (payload.rawDescription) descParts.push(`<hr />${payload.rawDescription}`);

      const existing = actor.items?.find(
        (i) => i.type === "buff" && String(i.name || "").trim().toLowerCase() === buffName.toLowerCase(),
      );
      if (existing) {
        await existing.update({
          "system.active": true,
          "system.modifiers": modifiers,
          "system.modifierTypes": modifierTypes,
          "system.description": descParts.join(""),
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}`]: meta,
        });
        buffId = existing.id;
      } else {
        const created = await actor.createEmbeddedDocuments("Item", [
          {
            name: buffName,
            type: "buff",
            img: String(payload.buff.img || "icons/svg/aura.svg"),
            system: {
              active: true,
              modifiers,
              modifierTypes,
              description: descParts.join(""),
            },
            flags: {
              [FLAG_SCOPE]: {
                [FLAG_BUFF_KEY]: meta,
              },
            },
          },
        ]);
        buffId = created?.[0]?.id ?? null;
      }

      if (sizeSteps !== 0) {
        await syncActorTokenSizes(actor, tokenDoc);
      }

      const durText = formatRemainingDuration(roundsRemaining, durationLabel);
      const durSuffix = durText && durText !== "Active" ? ` (${durText})` : "";
      const summaryText = modSummary.length ? `: ${modSummary.join(", ")}` : "";
      applied.push(`Buff <strong>${_esc(buffName)}</strong>${_esc(summaryText)}${_esc(durSuffix)}`);

      if (sizeSteps !== 0) {
        const baseSize = String(actor._source?.system?.traits?.size ?? actor.system?.traits?.size ?? "med");
        const effSize = getSizeKey(getSizeIndex(baseSize) + _computeNetBuffSizeSteps(actor));
        applied.push(`Size → <strong>${_esc(getSizeLabel(effSize))}</strong>`);
      }
    }

    // 2. Status conditions
    if (Array.isArray(payload.conditions) && payload.conditions.length > 0) {
      const condPatch = {};
      const addedLabels = [];
      for (const rawKey of payload.conditions) {
        const key = String(rawKey || "").trim().toLowerCase();
        if (!VALID_CONDITIONS.has(key)) continue;
        condPatch[`system.details.status.conditions.${key}`] = true;
        const def = CTSDND35.statusConditions.find((c) => c.key === key);
        addedLabels.push(def?.label || key);
      }
      if (Object.keys(condPatch).length) {
        await actor.update(condPatch);
        applied.push(`Condition: <strong>${_esc(addedLabels.join(", "))}</strong>`);
      }
    }

    // 3. Damage
    if (payload.damage && Number(payload.damage.amount) > 0) {
      const rolledAmt = Math.max(0, Math.floor(Number(payload.damage.rolled ?? payload.damage.amount)));
      const damageType = String(payload.damage.damageType || "").trim().toLowerCase();
      const nonlethal = Boolean(payload.damage.nonlethal);
      const targetEnergy = actor.system?.attributes?.energy ?? {};
      const energyRes = resolveEnergyDamage({
        rolled: rolledAmt,
        damageType,
        energy: targetEnergy,
        halved: Boolean(payload.damage.halved),
      });
      const finalAmt = Math.max(0, Math.floor(Number(energyRes.finalAmount) || 0));
      const dmgRes = finalAmt > 0
        ? await executeApplyDamage({
            targetActorUuid: actor.uuid,
            amount: finalAmt,
            nonlethal,
          })
        : { ok: true, tempAbsorbed: 0, statusAdded: [] };
      if (!dmgRes?.ok) {
        return { ok: false, error: dmgRes?.error || "Failed to apply spell damage." };
      }
      const typeLabel = damageType ? ` ${_esc(damageType)}` : "";
      const nlLabel = nonlethal ? " nonlethal" : "";
      const breakdownNote = energyRes.breakdown ? ` (${_esc(energyRes.breakdown)})` : "";
      const tempNote = dmgRes.tempAbsorbed ? ` (${dmgRes.tempAbsorbed} absorbed by temp HP)` : "";
      applied.push(`Took <strong>${finalAmt}</strong>${typeLabel}${nlLabel} damage${breakdownNote}${tempNote}`);
      if (energyRes.breakdown) applied.damageBreakdown = energyRes.breakdown;
      if (dmgRes.statusAdded?.length) {
        applied.push(`Now ${_esc(dmgRes.statusAdded.join(", "))}`);
      }
    }

    // 4. Healing
    if (payload.heal && Number(payload.heal.amount) > 0) {
      const rawHeal = Math.max(0, Math.floor(Number(payload.heal.amount)));
      const hp = actor.system?.attributes?.hp || {};
      const calc = computeHealingApplication({ hp, amount: rawHeal });
      if (Object.keys(calc.patch).length) {
        await actor.update(calc.patch);
      }
      const parts = [`Healed <strong>${calc.healed}</strong> HP`];
      if (calc.nonlethalRemoved > 0) parts.push(`removed ${calc.nonlethalRemoved} nonlethal`);
      applied.push(parts.join(", "));
    }

    // 5. Temporary HP
    if (payload.tempHp && Number(payload.tempHp.amount) > 0) {
      const amt = Math.max(0, Math.floor(Number(payload.tempHp.amount)));
      const label = String(payload.tempHp.label || payload.spellName || "Spell").trim();
      const curSources = Array.isArray(actor.system?.attributes?.hp?.tempSources)
        ? foundry.utils.deepClone(actor.system.attributes.hp.tempSources)
        : [];
      const idx = curSources.findIndex((r) => String(r?.label || "").trim().toLowerCase() === label.toLowerCase());
      if (idx >= 0) {
        const prev = Math.max(0, Math.floor(Number(curSources[idx]?.amount) || 0));
        curSources[idx] = { label, amount: Math.max(prev, amt) };
      } else {
        curSources.push({ label, amount: amt });
      }
      await actor.update({ "system.attributes.hp.tempSources": curSources });
      applied.push(`Gained <strong>+${amt}</strong> temporary HP`);
    }

    return {
      ok: true,
      targetActorUuid: actor.uuid,
      targetName: tokenDoc?.name || actor.name,
      buffId,
      applied,
    };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to apply spell effect.", err);
    return { ok: false, error: err?.message || "Failed to apply spell effect." };
  }
}

export async function restoreInfusionItemsForBuff(actor, buffId) {
  if (!actor?.items || !buffId) return;
  for (const item of actor.items) {
    const flag = item.getFlag?.("cts-dnd-35", "infusionItem");
    if (!flag || flag.buffId !== buffId) continue;
    const current = Math.max(0, Math.floor(Number(item.system?.enhancement) || 0));
    const applied = Math.max(0, Math.floor(Number(flag.appliedEnhancement) || 0));
    const patch = { "flags.cts-dnd-35.-=infusionItem": null };
    if (flag.previousEnhancement != null && current === applied) {
      patch["system.enhancement"] = Math.max(0, Math.floor(Number(flag.previousEnhancement) || 0));
    }
    await item.update(patch);
  }
}

export async function writeInfusionItemChange(actor, change) {
  const item = actor?.items?.get(change?.itemId);
  if (!item) return { ok: false, error: "Target item not found." };
  const patch = {};
  if (change.enhancement != null) {
    patch["system.enhancement"] = Math.max(0, Math.floor(Number(change.enhancement) || 0));
    if (item.type === "weapon") patch["system.magic"] = true;
  }
  const prev = item.getFlag?.("cts-dnd-35", "infusionItem") || {};
  patch["flags.cts-dnd-35.infusionItem"] = {
    previousEnhancement: change.previousEnhancement ?? prev.previousEnhancement ?? null,
    appliedEnhancement: change.enhancement ?? prev.appliedEnhancement ?? null,
    buffId: change.buffId ?? prev.buffId ?? null,
    spellName: change.spellName ?? prev.spellName ?? "",
  };
  await item.update(patch);
  return { ok: true };
}

export async function dispatchInfusionItemChange(actor, change) {
  if (!actor || !change?.itemId) return { ok: false, error: "Missing infusion item." };
  if (game.user?.isGM || actor.isOwner) return writeInfusionItemChange(actor, change);
  return _emitGmRequest({
    action: "infusionItemChange",
    targetActorUuid: actor.uuid,
    change,
  });
}

export async function writeItemStatusChange(actor, change) {
  const item = actor?.items?.get(change?.itemId);
  if (!item) return { ok: false, error: "Target item not found." };
  let statuses = normalizeItemStatuses(item.system?.statuses);
  if (change.addStatus) statuses = upsertItemStatus(statuses, change.addStatus);
  if (change.removeStatusId) statuses = removeItemStatus(statuses, change.removeStatusId);
  if (Array.isArray(change.statuses)) statuses = normalizeItemStatuses(change.statuses);
  await item.update({ "system.statuses": statuses });
  return { ok: true };
}

export async function dispatchItemStatusChange(actor, change) {
  if (!actor || !change?.itemId) return { ok: false, error: "Missing item." };
  if (game.user?.isGM || actor.isOwner) return writeItemStatusChange(actor, change);
  return _emitGmRequest({
    action: "itemStatusChange",
    targetActorUuid: actor.uuid,
    change,
  });
}

async function _advanceItemStatusDurations(actor, combat) {
  if (!actor?.items || !combat?.started || !combat.combatant) return;
  const current = combat.combatant;
  const updates = [];
  const expired = [];
  for (const item of actor.items) {
    const statuses = normalizeItemStatuses(item.system?.statuses);
    if (!statuses.length) continue;
    let changed = false;
    const next = [];
    for (const status of statuses) {
      if (status.roundsRemaining == null) {
        next.push(status);
        continue;
      }
      const isCasterTurn = isCombatantForAttacker(current, {
        actorId: status.casterActorId,
        actorUuid: status.casterActorUuid,
        tokenId: status.casterTokenId,
      });
      if (!isCasterTurn || (status.createdRound != null && combat.round <= status.createdRound)) {
        next.push(status);
        continue;
      }
      const ticked = combatTickDuration(status, currentWorldTime());
      changed = true;
      if (ticked.expired) expired.push(`${status.label} on ${item.name}`);
      else {
        next.push({
          ...status,
          roundsRemaining: ticked.roundsRemaining,
          expiresAtWorldTime: ticked.expiresAtWorldTime,
        });
      }
    }
    if (changed) updates.push({ _id: item.id, "system.statuses": next });
  }
  if (!updates.length) return;
  try {
    await actor.updateEmbeddedDocuments("Item", updates);
    for (const name of expired) ui.notifications?.info(`${name} has expired.`);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to tick item status duration.", err);
  }
}

export async function executeRemoveSpellBuff({ targetActorUuid, buffId }) {
  try {
    const { actor } = await _resolveActorAndToken(targetActorUuid, null);
    if (!actor) return { ok: false, error: "Target actor not found." };
    const item = actor.items?.get(buffId);
    if (!item || item.type !== "buff") return { ok: true, alreadyRemoved: true };
    const hadSize = Math.trunc(Number(item.system?.modifiers?.sizeSteps) || 0) !== 0;
    const name = item.name;
    await restoreInfusionItemsForBuff(actor, buffId);
    await item.delete();
    if (hadSize) await syncActorTokenSizes(actor);
    return { ok: true, name, targetName: actor.name };
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to remove spell buff.", err);
    return { ok: false, error: err?.message || "Failed to remove buff." };
  }
}

async function _dispatchApply(targetActor, targetToken, payload) {
  const needsSizeSync = Math.trunc(Number(payload.buff?.modifiers?.sizeSteps) || 0) !== 0;
  const targetActorUuid = targetActor.uuid;
  const targetTokenUuid = targetToken?.document?.uuid ?? targetToken?.uuid ?? null;
  if (game.user?.isGM) {
    return executeApplySpellEffect({ targetActorUuid, targetTokenUuid, payload });
  }
  if (targetActor.isOwner && !needsSizeSync) {
    return executeApplySpellEffect({ targetActorUuid, targetTokenUuid, payload });
  }
  return _emitGmRequest({
    action: "spellAutomationApply",
    targetActorUuid,
    targetTokenUuid,
    payload,
  });
}

async function _dispatchRemoveBuff(targetActorUuid, buffId) {
  if (game.user?.isGM) {
    return executeRemoveSpellBuff({ targetActorUuid, buffId });
  }
  return _emitGmRequest({
    action: "spellAutomationRemoveBuff",
    targetActorUuid,
    buffId,
  });
}

async function _rollFormula(formula, { empowered = false } = {}) {
  const roll = new foundry.dice.Roll(String(formula));
  await roll.evaluate();
  let total = Math.max(0, Math.floor(Number(roll.total) || 0));
  if (empowered && total > 0) {
    total = Math.floor(total * 1.5);
  }
  return { roll, total };
}

/**
 * Apply a spell item (e.g. dragged from Compendium Search onto an actor sheet's
 * Buffs & effects section) directly as an active buff item on `targetActor`.
 * Uses `resolveSpellAutomation` when available and otherwise creates an active
 * tracking buff item with the spell's description so the user can edit modifiers.
 *
 * @param {object} opts
 * @param {Actor} opts.targetActor
 * @param {Item} opts.spell
 * @param {Token | TokenDocument | null} [opts.targetToken]
 * @param {number | null} [opts.casterLevel]
 */
export async function applySpellAsBuff({ targetActor, spell, targetToken = null, casterLevel = null } = {}) {
  if (!targetActor || targetActor.documentName !== "Actor" || !spell) {
    return { ok: false, error: "Invalid actor or spell." };
  }
  const spellLevel = Math.max(0, Math.floor(Number(spell.system?.spellLevel) || 0));
  const actorLevel = Math.max(0, Math.floor(Number(targetActor.system?.details?.level?.value) || 0));
  const derivedCl = Math.max(0, Math.floor(Number(spell.system?.derived?.casterLevel) || 0));
  const cl = Math.max(
    1,
    Math.floor(Number(casterLevel) || 0) || derivedCl || actorLevel || (spellLevel > 0 ? spellLevel * 2 - 1 : 1),
  );
  const combat = globalThis.game?.combat ?? null;
  const createdRound = combat?.started && Number.isFinite(Number(combat.round)) ? Number(combat.round) : null;
  const payload = buildSpellBuffPayload(spell, cl, { createdRound });
  if (!payload) return { ok: false, error: "Could not build buff from spell." };

  if (payload.buff?.dynamicModifiers) {
    for (const [modKey, cfg] of Object.entries(payload.buff.dynamicModifiers)) {
      if (!cfg?.formula) continue;
      try {
        const { total } = await _rollFormula(cfg.formula);
        const sign = Number(cfg.sign) < 0 ? -1 : 1;
        payload.buff.modifiers[modKey] = (Number(payload.buff.modifiers[modKey]) || 0) + sign * total;
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not roll dynamic modifier "${modKey}":`, err);
      }
    }
    delete payload.buff.dynamicModifiers;
  }

  let res = await _dispatchApply(targetActor, targetToken, payload);
  const needsSizeSync = Math.trunc(Number(payload.buff?.modifiers?.sizeSteps) || 0) !== 0;
  if (!res?.ok && needsSizeSync && targetActor.isOwner) {
    res = await executeApplySpellEffect({
      targetActorUuid: targetActor.uuid,
      targetTokenUuid: targetToken?.document?.uuid ?? targetToken?.uuid ?? null,
      payload,
    });
  }
  const modSummary = formatModifierSummary(payload.buff?.modifiers || {}, payload.buff?.modifierTypes || {});
  const durText = formatRemainingDuration(payload.buff?.durationRounds, payload.buff?.durationLabel);
  return {
    ...res,
    buffName: payload.buff?.name || payload.spellName,
    modSummary,
    durationText: durText && durText !== "Active" ? durText : "",
    hasAutoModifiers: modSummary.length > 0,
  };
}

/**
 * Evaluate and apply automated spell effects for a cast spell.
 * Returns `{ enabled, lines, notes, rolls }` to append to the cast's chat card.
 *
 * @param {object} opts
 * @param {Item} opts.spell
 * @param {Actor} opts.caster
 * @param {Token | null} [opts.casterToken]
 * @param {Array<{ actor: Actor, token?: Token | null }>} [opts.targets]
 * @param {number} [opts.casterLevel]
 * @param {number | null} [opts.saveDc]
 * @param {string} [opts.rangeKind]
 * @param {boolean} [opts.hasArea]
 */
export async function applySpellAutomation({
  spell,
  caster,
  casterToken = null,
  targets = [],
  casterLevel = 1,
  saveDc = null,
  rangeKind = "",
  hasArea = false,
} = {}) {
  if (!getHouseRules().autoApplySpellEffects) {
    return { enabled: false, lines: [], notes: [], rolls: [] };
  }

  const plan = resolveSpellAutomation(spell, casterLevel);
  if (!plan) {
    return { enabled: true, lines: [], notes: [], rolls: [] };
  }

  const rolls = [];
  const lines = [];
  const notes = [];

  // Roll numeric effects once per casting (3.5e SRD RAW)
  let baseDamage = null;
  if (plan.damage?.formula) {
    try {
      const { roll, total } = await _rollFormula(plan.damage.formula, { empowered: plan.damage.empowered });
      rolls.push(roll);
      baseDamage = {
        amount: total,
        damageType: plan.damage.damageType,
        nonlethal: plan.damage.nonlethal,
        formula: plan.damage.formula,
        empowered: plan.damage.empowered,
      };
      const typeLabel = baseDamage.damageType ? ` ${_esc(baseDamage.damageType)}` : "";
      const empLabel = baseDamage.empowered ? " (empowered ×1.5)" : "";
      const rollDetail = describeDamageRoll(roll, { formula: baseDamage.formula, total: roll.total });
      baseDamage.rollDetail = rollDetail;
      lines.push(`Spell damage: <strong>${total}</strong>${typeLabel} <small>(${_esc(rollDetail)}${empLabel})</small>`);
      notes.push(`Dmg ${rollDetail}${baseDamage.damageType ? ` ${baseDamage.damageType}` : ""}`);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not roll spell damage formula "${plan.damage.formula}":`, err);
    }
  }

  let baseHeal = null;
  if (plan.heal?.formula) {
    try {
      const { roll, total } = await _rollFormula(plan.heal.formula, { empowered: plan.heal.empowered });
      rolls.push(roll);
      baseHeal = { amount: total, formula: plan.heal.formula, empowered: plan.heal.empowered };
      const empLabel = baseHeal.empowered ? " (empowered ×1.5)" : "";
      lines.push(`Healing: <strong>${total}</strong> HP <small>(${_esc(baseHeal.formula)}${empLabel})</small>`);
      notes.push(`Heal ${total}`);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not roll spell heal formula "${plan.heal.formula}":`, err);
    }
  }

  let baseTempHp = null;
  if (plan.tempHp?.formula) {
    try {
      const { roll, total } = await _rollFormula(plan.tempHp.formula);
      rolls.push(roll);
      baseTempHp = { amount: total, label: plan.tempHp.label, formula: plan.tempHp.formula };
      lines.push(`Temporary HP: <strong>+${total}</strong> <small>(${_esc(baseTempHp.formula)})</small>`);
      notes.push(`+${total} temp HP`);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not roll temp HP formula "${plan.tempHp.formula}":`, err);
    }
  }

  let resolvedBuff = plan.buff ? foundry.utils.deepClone(plan.buff) : null;
  if (resolvedBuff?.dynamicModifiers) {
    for (const [modKey, cfg] of Object.entries(resolvedBuff.dynamicModifiers)) {
      if (!cfg?.formula) continue;
      try {
        const { roll, total } = await _rollFormula(cfg.formula);
        rolls.push(roll);
        const sign = Number(cfg.sign) < 0 ? -1 : 1;
        resolvedBuff.modifiers[modKey] = (Number(resolvedBuff.modifiers[modKey]) || 0) + sign * total;
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not roll dynamic modifier "${modKey}":`, err);
      }
    }
    delete resolvedBuff.dynamicModifiers;
  }

  const combat = globalThis.game?.combat ?? null;
  const createdRound = combat?.started && Number.isFinite(Number(combat.round)) ? Number(combat.round) : null;
  const basePayload = {
    spellName: plan.spellName,
    casterName: casterToken?.name || caster?.name || "Caster",
    casterActorUuid: caster?.uuid ?? null,
    casterActorId: caster?.id ?? null,
    casterTokenId: casterToken?.id ?? null,
    createdRound,
    buff: resolvedBuff,
    conditions: plan.conditions,
    damage: baseDamage,
    heal: baseHeal,
    tempHp: baseTempHp,
    notes: plan.notes,
  };

  // Resolve effective target list
  let resolvedTargets = Array.isArray(targets)
    ? targets.filter((t) => t?.actor && t.actor.documentName === "Actor")
    : [];
  if (!resolvedTargets.length && rangeKind === "personal" && caster) {
    resolvedTargets = [{ actor: caster, token: casterToken }];
  }

  let skippedParty = 0;
  if (hasArea && spellSkipsPartyDebuff(plan) && creatureIsPartySide(_partySideInfo(caster, casterToken))) {
    const kept = [];
    for (const entry of resolvedTargets) {
      if (creatureIsPartySide(_partySideInfo(entry.actor, entry.token))) skippedParty += 1;
      else kept.push(entry);
    }
    resolvedTargets = kept;
  }

  if (!resolvedTargets.length) {
    const encoded = _encodePayload(basePayload);
    const btn = encoded
      ? ` <button type="button" class="cts-spell-auto-btn cts-sa-apply-selected" data-cts-spell-payload="${encoded}">Apply to Selected Token</button>`
      : "";
    const emptyMsg = skippedParty
      ? "Party members in the area were left unaffected."
      : hasArea
        ? "No creatures in the spell's area — nothing was applied automatically."
        : "No target selected — nothing was applied automatically.";
    lines.push(`<div class="cts-spell-auto-box">${emptyMsg}${btn}</div>`);
    return { enabled: true, lines, notes, rolls };
  }

  const targetLines = [];
  for (const entry of resolvedTargets) {
    const targetActor = entry.actor;
    const targetToken = entry.token ?? null;
    const tName = targetToken?.name || targetActor.name || "Target";
    const payload = foundry.utils.deepClone(basePayload);

    // Automatic saving throw for hostile (non-harmless) spells with a save & DC
    let savePrefix = "";
    if (plan.isHostile && !plan.isHarmless && plan.save.ability && saveDc != null && Number.isFinite(Number(saveDc))) {
      const saveKey = plan.save.ability;
      const saveAbbr = CTSDND35.saveAbbreviations[saveKey] || saveKey.toUpperCase();
      const bonus = Math.floor(Number(targetActor.system?.attributes?.savingThrows?.[saveKey]?.total) || 0);
      const saveRoll = new foundry.dice.Roll(`1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`);
      await saveRoll.evaluate();
      rolls.push(saveRoll);
      const nat = saveRoll.terms?.find((t) => t.faces === 20)?.results?.[0]?.result ?? saveRoll.total;
      const saved = nat !== 1 && (nat === 20 || saveRoll.total >= Number(saveDc));
      const natTag = nat === 20 ? " (Nat 20)" : nat === 1 ? " (Nat 1)" : "";
      savePrefix = `${_esc(saveAbbr)} save <strong>${saveRoll.total}</strong>${natTag} vs DC ${saveDc}: ${saved ? "saved" : "failed"} — `;

      if (saved) {
        if (plan.save.negates) {
          targetLines.push(`<li><strong>${_esc(tName)}</strong>: ${savePrefix}effect negated.</li>`);
          notes.push(`${tName} saved`);
          continue;
        }
        if (plan.save.half && payload.damage) {
          payload.damage.rolled = Math.max(0, Math.floor(Number(payload.damage.rolled ?? payload.damage.amount) || 0));
          payload.damage.amount = Math.floor(payload.damage.rolled / 2);
          payload.damage.halved = true;
          // Half-damage spells also suppress secondary conditions/debuffs on a save
          payload.conditions = [];
          payload.buff = null;
        }
      }
    }

    const res = await _dispatchApply(targetActor, targetToken, payload);
    if (res?.ok) {
      const summary = res.applied?.length ? res.applied.join("; ") : "Applied.";
      const removeBtn =
        res.buffId && res.targetActorUuid
          ? ` <button type="button" class="cts-spell-auto-btn cts-sa-remove-buff" data-actor-uuid="${_esc(res.targetActorUuid)}" data-buff-id="${_esc(res.buffId)}" title="Remove this buff">Remove</button>`
          : "";
      targetLines.push(`<li><strong>${_esc(tName)}</strong>: ${savePrefix}${summary}${removeBtn}</li>`);
      if (resolvedBuff) notes.push(`Applied to ${tName}`);
      if (res?.applied?.damageBreakdown) notes.push(`${tName}: ${res.applied.damageBreakdown}`);
    } else {
      targetLines.push(`<li><strong>${_esc(tName)}</strong>: <span class="notes">Could not apply (${_esc(res?.error || "unknown error")}).</span></li>`);
    }
  }

  if (targetLines.length) {
    lines.push(`<div class="cts-spell-auto-box"><ul class="cts-spell-auto-list">${targetLines.join("")}</ul></div>`);
  }
  if (skippedParty) {
    lines.push(`<span class="notes">Party members in the area were left unaffected.</span>`);
  }

  if (plan.notes?.length && !resolvedBuff) {
    for (const n of plan.notes) {
      lines.push(`<span class="notes">${_esc(n)}</span>`);
    }
  } else if (plan.notes?.length && resolvedBuff) {
    lines.push(`<span class="notes">${_esc(plan.notes[0])}</span>`);
  }

  return { enabled: true, lines, notes, rolls };
}

/**
 * Party-side facts for a caster or target. Unlinked tokens read folder and
 * ownership from the world actor, and disposition from the placed token.
 * @param {Actor | null | undefined} actor
 * @param {Token | null | undefined} token
 */
function _partySideInfo(actor, token) {
  const actorId = token?.document?.actorId ?? actor?.id ?? null;
  const base = (actorId && globalThis.game?.actors?.get?.(actorId)) || actor;
  const disposition = token?.document?.disposition ?? token?.disposition ?? base?.prototypeToken?.disposition;
  return {
    type: base?.type ?? actor?.type ?? "",
    hasPlayerOwner: Boolean(base?.hasPlayerOwner ?? actor?.hasPlayerOwner),
    folderName: base?.folder?.name ?? actor?.folder?.name ?? "",
    disposition,
  };
}

function _collectWorldActors() {
  const actors = new Map();
  for (const a of game.actors ?? []) actors.set(a.uuid, a);
  for (const scene of game.scenes ?? []) {
    for (const tok of scene.tokens ?? []) {
      if (tok.actor && !tok.actorLink) actors.set(tok.actor.uuid, tok.actor);
    }
  }
  return actors;
}

async function _syncItemStatusDurationsToWorldTime(actor, worldTime) {
  if (!actor?.items) return;
  const updates = [];
  const expired = [];
  for (const item of actor.items) {
    const statuses = normalizeItemStatuses(item.system?.statuses);
    if (!statuses.length) continue;
    let changed = false;
    const next = [];
    for (const status of statuses) {
      if (status.roundsRemaining == null && status.expiresAtWorldTime == null) {
        next.push(status);
        continue;
      }
      const synced = syncDurationToWorldTime(status, worldTime);
      if (!synced.changed) {
        next.push(status);
        continue;
      }
      changed = true;
      if (synced.expired) expired.push(`${status.label} on ${item.name}`);
      else {
        next.push({
          ...status,
          roundsRemaining: synced.roundsRemaining,
          appliedAtWorldTime: synced.appliedAtWorldTime,
          durationSeconds: synced.durationSeconds,
          expiresAtWorldTime: synced.expiresAtWorldTime,
        });
      }
    }
    if (changed) updates.push({ _id: item.id, "system.statuses": next });
  }
  if (!updates.length) return;
  try {
    await actor.updateEmbeddedDocuments("Item", updates);
    for (const name of expired) ui.notifications?.info(`${name} has expired.`);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Failed to sync item status duration to world time.", err);
  }
}

/**
 * Expire or refresh timed buffs and item statuses from the world clock.
 * Used outside combat, and for large time jumps such as rest or travel.
 */
export async function syncSpellBuffsToWorldTime(worldTime = currentWorldTime()) {
  if (!isActiveGm()) return;
  for (const actor of _collectWorldActors().values()) {
    const toDelete = [];
    const toUpdate = [];
    let hadSizeChange = false;
    const expiredNames = [];

    for (const item of actor.items ?? []) {
      if (item.type !== "buff") continue;
      const meta = item.getFlag?.(FLAG_SCOPE, FLAG_BUFF_KEY);
      if (!meta || (meta.roundsRemaining == null && meta.expiresAtWorldTime == null)) continue;
      const synced = syncDurationToWorldTime(meta, worldTime);
      if (!synced.changed) continue;
      if (synced.expired) {
        toDelete.push(item.id);
        expiredNames.push(item.name);
        if (Math.trunc(Number(item.system?.modifiers?.sizeSteps) || 0) !== 0) {
          hadSizeChange = true;
        }
      } else {
        toUpdate.push({
          _id: item.id,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.roundsRemaining`]: synced.roundsRemaining,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.appliedAtWorldTime`]: synced.appliedAtWorldTime,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.durationSeconds`]: synced.durationSeconds,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.expiresAtWorldTime`]: synced.expiresAtWorldTime,
        });
      }
    }

    if (toUpdate.length) {
      try {
        await actor.updateEmbeddedDocuments("Item", toUpdate);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to sync spell buff duration to world time.", err);
      }
    }
    await _syncItemStatusDurationsToWorldTime(actor, worldTime);

    if (toDelete.length) {
      try {
        for (const buffId of toDelete) await restoreInfusionItemsForBuff(actor, buffId);
        await actor.deleteEmbeddedDocuments("Item", toDelete);
        if (hadSizeChange) await syncActorTokenSizes(actor);
        for (const name of expiredNames) {
          ui.notifications?.info(`${name} on ${actor.name} has expired.`);
        }
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to expire a spell buff from world time.", err);
      }
    }
  }
}

async function _advanceSpellBuffDurations(combat) {
  if (!combat?.started || !combat.combatant) return;
  const activeGm = game.users?.activeGM;
  if (activeGm ? game.user?.id !== activeGm.id : !game.user?.isGM) return;

  const current = combat.combatant;
  const actors = _collectWorldActors();

  for (const actor of actors.values()) {
    const toDelete = [];
    const toUpdate = [];
    let hadSizeChange = false;
    const expiredNames = [];

    for (const item of actor.items ?? []) {
      if (item.type !== "buff") continue;
      const meta = item.getFlag?.(FLAG_SCOPE, FLAG_BUFF_KEY);
      if (!meta || meta.roundsRemaining == null) continue;

      const isCasterTurn = isCombatantForAttacker(current, {
        actorId: meta.casterActorId,
        actorUuid: meta.casterActorUuid,
        tokenId: meta.casterTokenId,
      });
      if (!isCasterTurn) continue;
      if (meta.createdRound != null && combat.round <= meta.createdRound) continue;

      const ticked = combatTickDuration(meta, currentWorldTime());
      if (ticked.expired) {
        toDelete.push(item.id);
        expiredNames.push(item.name);
        if (Math.trunc(Number(item.system?.modifiers?.sizeSteps) || 0) !== 0) {
          hadSizeChange = true;
        }
      } else {
        toUpdate.push({
          _id: item.id,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.roundsRemaining`]: ticked.roundsRemaining,
          [`flags.${FLAG_SCOPE}.${FLAG_BUFF_KEY}.expiresAtWorldTime`]: ticked.expiresAtWorldTime,
        });
      }
    }

    if (toUpdate.length) {
      try {
        await actor.updateEmbeddedDocuments("Item", toUpdate);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to tick spell buff duration.", err);
      }
    }
    await _advanceItemStatusDurations(actor, combat);

    if (toDelete.length) {
      try {
        for (const buffId of toDelete) await restoreInfusionItemsForBuff(actor, buffId);
        await actor.deleteEmbeddedDocuments("Item", toDelete);
        if (hadSizeChange) await syncActorTokenSizes(actor);
        for (const name of expiredNames) {
          ui.notifications?.info(`${name} on ${actor.name} has expired.`);
        }
      } catch (err) {
        console.warn("CTS 3.5e SRD | Failed to expire spell buff.", err);
      }
    }
  }
}

/**
 * Register the socket bridge for cross-client spell automation.
 */
export function registerSpellAutomationSockets() {
  game.socket.on(SOCKET_NAME, async (data) => {
    if (!data) return;

    if (data.type === "spellAutomationResponse" && data.targetUserId === game.user?.id) {
      const resolve = pendingRequests.get(data.requestId);
      if (resolve) {
        pendingRequests.delete(data.requestId);
        resolve(data.result);
      }
      return;
    }

    if (!game.user?.isGM) return;
    if (
      data.action !== "spellAutomationApply" &&
      data.action !== "spellAutomationRemoveBuff" &&
      data.action !== "spellAutomationSyncSize" &&
      data.action !== "infusionItemChange" &&
      data.action !== "itemStatusChange"
    ) {
      return;
    }

    const targetGm = data.gmUserId || game.users?.activeGM?.id;
    if (!targetGm || game.user.id !== targetGm) return;

    const sender = data.userId ? game.users?.get?.(data.userId) : null;
    const reply = (result) => {
      game.socket.emit(SOCKET_NAME, {
        type: "spellAutomationResponse",
        requestId: data.requestId,
        targetUserId: data.userId,
        result,
      });
    };

    if (!sender) {
      reply({ ok: false, error: "Unauthorized spell automation request." });
      return;
    }

    if (data.action === "spellAutomationApply") {
      if (!getHouseRules().autoApplySpellEffects) {
        reply({ ok: false, error: "Spell automation is disabled in House Rules." });
        return;
      }
      const result = await executeApplySpellEffect({
        targetActorUuid: data.targetActorUuid,
        targetTokenUuid: data.targetTokenUuid ?? null,
        payload: data.payload,
      });
      reply(result);
      return;
    }

    if (data.action === "spellAutomationRemoveBuff") {
      const result = await executeRemoveSpellBuff({
        targetActorUuid: data.targetActorUuid,
        buffId: data.buffId,
      });
      reply(result);
      return;
    }

    if (data.action === "infusionItemChange") {
      const { actor } = await _resolveActorAndToken(data.targetActorUuid, null);
      if (actor) await writeInfusionItemChange(actor, data.change || {});
      reply({ ok: true });
      return;
    }

    if (data.action === "itemStatusChange") {
      const { actor } = await _resolveActorAndToken(data.targetActorUuid, null);
      const result = actor
        ? await writeItemStatusChange(actor, data.change || {})
        : { ok: false, error: "Target actor not found." };
      reply(result);
      return;
    }

    if (data.action === "spellAutomationSyncSize") {
      const { actor } = await _resolveActorAndToken(data.targetActorUuid, null);
      if (actor) await syncActorTokenSizes(actor);
      reply({ ok: true });
    }
  });
}

function _maybeSyncSizeAfterBuffChange(item, actor) {
  if (!item || item.type !== "buff" || !actor) return;
  const sizeSteps = Math.trunc(Number(item.system?.modifiers?.sizeSteps) || 0);
  if (sizeSteps === 0) return;
  const activeGm = game.users?.activeGM;
  if (game.user?.isGM && (!activeGm || game.user.id === activeGm.id)) {
    syncActorTokenSizes(actor);
  } else if (actor.isOwner && !game.user?.isGM) {
    _emitGmRequest({ action: "spellAutomationSyncSize", targetActorUuid: actor.uuid });
  }
}

/**
 * Register lifecycle hooks for token size syncing, buff duration ticking, and chat buttons.
 */
export function registerSpellAutomationHooks() {
  Hooks.on("updateItem", (first, second) => {
    const { item, actor } = getItemAndActorFromHookArgs(first, second);
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    if (!item || item.type !== "buff" || !owner) return;
    _maybeSyncSizeAfterBuffChange(item, owner);
  });

  Hooks.on("deleteItem", (first, second) => {
    const { item, actor } = getItemAndActorFromHookArgs(first, second);
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    if (!item || item.type !== "buff" || !owner) return;
    _maybeSyncSizeAfterBuffChange(item, owner);
  });

  // Timed buffs now expire from world time. Combat advances that clock by 6 seconds per round.

  Hooks.on("renderChatMessageHTML", (_message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    root.querySelectorAll(".cts-sa-apply-selected").forEach((btn) => {
      if (btn.dataset.ctsBound) return;
      btn.dataset.ctsBound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const payload = _decodePayload(btn.dataset.ctsSpellPayload);
        if (!payload) return;
        const controlled = [...(canvas?.tokens?.controlled ?? [])].filter((t) => t?.actor);
        const targeted = [...(game.user?.targets ?? [])].filter((t) => t?.actor);
        const chosen = controlled.length ? controlled : targeted;
        if (!chosen.length) {
          ui.notifications?.warn("Select or target at least one token first.");
          return;
        }
        btn.disabled = true;
        const results = [];
        for (const tok of chosen) {
          const res = await _dispatchApply(tok.actor, tok, foundry.utils.deepClone(payload));
          if (res?.ok) results.push(`${res.targetName}: ${res.applied?.join("; ") || "applied"}`);
          else ui.notifications?.warn(res?.error || `Could not apply to ${tok.name}.`);
        }
        if (results.length) {
          const names = chosen.map((t) => t.name || t.actor?.name).filter(Boolean);
          ui.notifications?.info(`Applied ${payload.spellName} to ${names.join(", ")}.`);
        }
        btn.disabled = false;
      });
    });

    root.querySelectorAll(".cts-sa-remove-buff").forEach((btn) => {
      if (btn.dataset.ctsBound) return;
      btn.dataset.ctsBound = "1";
      btn.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const targetActorUuid = btn.dataset.actorUuid;
        const buffId = btn.dataset.buffId;
        if (!targetActorUuid || !buffId) return;
        btn.disabled = true;
        const res = await _dispatchRemoveBuff(targetActorUuid, buffId);
        if (res?.ok) {
          btn.textContent = "Removed";
        } else {
          btn.disabled = false;
          ui.notifications?.warn(res?.error || "Could not remove buff.");
        }
      });
    });
  });
}
