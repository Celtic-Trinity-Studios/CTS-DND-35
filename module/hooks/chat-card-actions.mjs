/**
 * Chat-card buttons: apply damage/heal, roll saves, check spell resistance.
 */

import { chatCardButtonsHtml, parseDamageFromChatHtml, spellResistanceSucceeds } from "../helpers/chat-card-actions.mjs";
import { applyDamageToTarget, applyHealingToTarget } from "../utils/combat-damage.mjs";

const FLAG_SCOPE = "cts-dnd-35";

function selectedTargets() {
  return [...(game.user?.targets ?? [])].map((token) => token.actor).filter(Boolean);
}

function saveBonus(actor, ability) {
  const key = ability === "fort" || ability === "ref" || ability === "will" ? ability : "will";
  return Math.floor(Number(actor?.system?.attributes?.savingThrows?.[key]?.total) || 0);
}

async function rollTargetSave(actor, ability, dc) {
  const bonus = saveBonus(actor, ability);
  const roll = new Roll(`1d20 + ${bonus}`);
  await roll.evaluate();
  const success = roll.total >= dc;
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `${actor.name} ${ability.toUpperCase()} DC ${dc}: ${success ? "success" : "failure"}`,
  });
  return { roll, success };
}

async function checkSpellResistance(caster, target, sr) {
  const cl = Math.floor(Number(caster?.system?.spellcasting?.casterLevel || caster?.system?.details?.level?.value) || 1);
  const roll = new Roll("1d20");
  await roll.evaluate();
  const result = spellResistanceSucceeds(cl, sr, roll.total);
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: caster }),
    flavor: `${caster?.name || "Caster"} SR check vs ${target.name} (SR ${sr}): ${result.total} — ${result.passed ? "overcome" : "resisted"}`,
  });
  return result;
}

async function onChatClick(event, flags = null) {
  const btn = event.currentTarget;
  const action = btn?.dataset?.ctsChat;
  if (!action) return;
  event.preventDefault();
  const targets = selectedTargets();
  if (!targets.length) {
    ui.notifications?.warn("Target a token first.");
    return;
  }
  const amount = Math.max(0, Math.floor(Number(btn.dataset.amount) || 0));
  if (action === "damage") {
    const nonlethal = btn.dataset.nonlethal === "true" || Boolean(flags?.nonlethal);
    const damageType = String(btn.dataset.damageType || flags?.damageType || "");
    for (const actor of targets) {
      const result = await applyDamageToTarget(actor, { amount, nonlethal, damageType });
      if (!result?.ok) ui.notifications?.warn(result?.error || `Could not apply damage to ${actor.name}.`);
      else {
        ui.notifications?.info(`${actor.name} takes ${amount} ${nonlethal ? "nonlethal " : ""}damage.`);
        if (flags?.followUp) {
          const { afterLateDamage } = await import("../utils/combat-actions.mjs");
          await afterLateDamage(flags.followUp, actor, result);
        }
      }
    }
    return;
  }
  if (action === "heal") {
    for (const actor of targets) {
      const result = await applyHealingToTarget(actor, { amount });
      if (!result?.ok) ui.notifications?.warn(result?.error || `Could not heal ${actor.name}.`);
      else ui.notifications?.info(`${actor.name} recovers ${amount} hit points.`);
    }
    return;
  }
  if (action === "save") {
    const ability = String(btn.dataset.save || "will");
    const dc = Math.floor(Number(btn.dataset.dc) || 0);
    for (const actor of targets) await rollTargetSave(actor, ability, dc);
    return;
  }
  if (action === "sr") {
    const sr = Math.floor(Number(btn.dataset.sr) || 0);
    const caster = game.user?.character || ChatMessage.implementation?.getSpeakerActor?.(btn.closest(".message")?.dataset) || null;
    for (const actor of targets) await checkSpellResistance(caster, actor, sr);
  }
}

function flagsFromMessage(message) {
  return message?.getFlag?.(FLAG_SCOPE, "chatCard") || message?.flags?.[FLAG_SCOPE]?.chatCard || null;
}

export function registerChatCardActionHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    const card = root.querySelector(".cts-dnd-35.chat-card, .chat-card");
    if (!card || card.querySelector(".cts-chat-actions")) return;
    let flags = flagsFromMessage(message);
    if (!flags) {
      const parsed = parseDamageFromChatHtml(card.innerHTML);
      if (parsed.damage || parsed.critDamage) flags = parsed;
    }
    const buttons = chatCardButtonsHtml(flags || {});
    if (!buttons) return;
    card.insertAdjacentHTML("beforeend", buttons);
    card.querySelectorAll("[data-cts-chat]").forEach((btn) => {
      btn.addEventListener("click", (event) => onChatClick(event, flags));
    });
  });
}

export async function attachChatCardFlags(message, flags) {
  if (!message?.setFlag) return message;
  try {
    await message.setFlag(FLAG_SCOPE, "chatCard", flags);
  } catch {
    /* ignore */
  }
  return message;
}
