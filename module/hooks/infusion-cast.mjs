/**
 * Apply an artificer infusion to the item a target character has equipped.
 */

import {
  infusionEnhancementBonus,
  infusionTargetNeed,
  isArtificerInfusion,
  pickInfusionItem,
  targetIsConstruct,
} from "../helpers/infusion-items.mjs";
import { extractSpellHeaderFields, parseSpellDuration } from "../helpers/spell-area.mjs";
import { applySpellAsBuff, dispatchInfusionItemChange } from "./spell-automation.mjs";

function descriptionOf(spell) {
  const raw = spell?.system?.description ?? "";
  if (typeof raw === "string") return raw;
  return String(raw?.value ?? "");
}

function esc(value) {
  return foundry.utils.escapeHTML(String(value ?? ""));
}

/**
 * @param {object} opts
 * @param {Item} opts.spell
 * @param {Actor} opts.caster
 * @param {Array<{ actor: Actor, token?: Token|null }>} [opts.targets]
 * @param {number} [opts.casterLevel]
 * @returns {Promise<{ lines: string[], notes: string[] }>}
 */
export async function applyInfusionItemCast({ spell, caster, targets = [], casterLevel = 1 } = {}) {
  if (!spell || !isArtificerInfusion(spell)) return { lines: [], notes: [] };

  const need = infusionTargetNeed(spell);
  if (need.kind === "creature") return { lines: [], notes: [] };

  const resolved = (Array.isArray(targets) ? targets : []).filter((entry) => entry?.actor);
  if (!resolved.length) {
    return {
      lines: [`<div class="cts-spell-auto-box">Select the character who has the ${esc(need.label)}.</div>`],
      notes: ["No target"],
    };
  }

  const lines = [];
  const notes = [];
  const headers = extractSpellHeaderFields(descriptionOf(spell));
  const duration = parseSpellDuration(headers.duration || spell.system?.duration?.value || "", casterLevel);
  const bonus = infusionEnhancementBonus(spell.name, casterLevel);

  for (const entry of resolved) {
    const actor = entry.actor;
    const who = entry.token?.name || actor.name || "Target";

    if (need.kind === "construct") {
      if (!targetIsConstruct(actor)) {
        lines.push(`<div class="cts-spell-auto-box"><strong>${esc(who)}</strong> is not a construct, so ${esc(spell.name)} was not applied.</div>`);
        notes.push(`${who} is not a construct`);
      }
      continue;
    }

    const picked = pickInfusionItem(actor.items ?? [], need.kind);
    if (!picked.item) {
      const message = picked.owned.length
        ? `${who} has a ${need.label}, but none is equipped.`
        : `${who} has no ${need.label}.`;
      lines.push(`<div class="cts-spell-auto-box">${esc(message)}</div>`);
      notes.push(message);
      continue;
    }

    const item = picked.item;
    const current = Math.max(0, Math.floor(Number(item.system?.enhancement) || 0));
    let enhancementNote = "";
    const nextEnhancement = bonus != null ? Math.max(current, bonus) : null;
    if (bonus != null && nextEnhancement > current) enhancementNote = ` Enhancement is now +${nextEnhancement}.`;
    else if (bonus != null) enhancementNote = ` ${item.name} already has a +${current} enhancement bonus.`;

    const buffSpell = {
      name: `${spell.name} (${item.name})`,
      img: spell.img,
      system: {
        ...(spell.system?.toObject?.() ?? spell.system ?? {}),
        description: `${descriptionOf(spell)}<p>Imbued into <strong>${esc(item.name)}</strong>.</p>`,
      },
    };
    const buffRes = await applySpellAsBuff({
      targetActor: actor,
      spell: buffSpell,
      targetToken: entry.token ?? null,
      casterLevel,
    });
    if (bonus != null && nextEnhancement > current) {
      await dispatchInfusionItemChange(actor, {
        itemId: item.id,
        enhancement: nextEnhancement,
        previousEnhancement: current,
        buffId: buffRes?.buffId || null,
        spellName: spell.name,
      });
    }

    const dur = duration?.label ? ` (${duration.label})` : "";
    lines.push(
      `<div class="cts-spell-auto-box"><strong>${esc(who)}</strong>: ${esc(spell.name)} applied to equipped ${esc(need.label)} <strong>${esc(item.name)}</strong>.${esc(enhancementNote)}${esc(dur)}</div>`,
    );
    notes.push(`${spell.name} on ${item.name}`);
  }

  return { lines, notes };
}
