/**
 * Apply an artificer infusion to gear chosen when the infusion is cast.
 * The result is stored as a status effect on that item.
 */

import {
  infusionChoiceAllowed,
  infusionChoicesForItem,
  infusionNeedsChoice,
} from "../helpers/infusion-choices.mjs";
import {
  infusionEnhancementBonus,
  infusionTargetNeed,
  isArtificerInfusion,
  itemIsEquipped,
  listInfusionItems,
  pickInfusionItem,
  targetIsConstruct,
} from "../helpers/infusion-items.mjs";
import { makeItemStatusId } from "../helpers/item-status.mjs";
import { durationTiming } from "../helpers/calendar.mjs";
import { extractSpellHeaderFields, parseSpellDuration } from "../helpers/spell-area.mjs";
import { dispatchItemStatusChange } from "./spell-automation.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";

function descriptionOf(spell) {
  const raw = spell?.system?.description ?? "";
  if (typeof raw === "string") return raw;
  return String(raw?.value ?? "");
}

function esc(value) {
  return foundry.utils.escapeHTML(String(value ?? ""));
}

function kindLabel(item) {
  if (item?.type === "weapon") return "Weapon";
  if (item?.type === "equipment") return "Equipment";
  if (String(item?.system?.armorType || "").toLowerCase() === "shield") return "Shield";
  if (item?.type === "armor") return "Armor";
  return item?.type || "Item";
}

/**
 * Gear infusions need a target item chosen before the use is spent.
 */
export function infusionCastNeedsGearChoice(spell) {
  if (!spell || !isArtificerInfusion(spell)) return false;
  const kind = infusionTargetNeed(spell).kind;
  return kind !== "creature" && kind !== "construct";
}

function dialogRoot(dialog, button) {
  return dialog?.element ?? button?.form ?? button?.closest?.(".application") ?? null;
}

async function renderDialogContent(data) {
  const render = foundry.applications?.handlebars?.renderTemplate;
  if (typeof render === "function") {
    return render("systems/cts-dnd-35/templates/apps/infusion-target-dialog.hbs", data);
  }
  return "";
}

/**
 * Ask which eligible item receives the infusion, and which option if the infusion has one.
 * @returns {Promise<{ itemId: string, choice: string } | null>}
 */
async function promptOneTarget({ spell, actor, who, need, casterLevel }) {
  const owned = listInfusionItems(actor?.items ?? [], need.kind);
  if (!owned.length) {
    ui.notifications?.warn(`${who} has no ${need.label} for ${spell.name}.`);
    return null;
  }

  const preferred = pickInfusionItem(actor.items ?? [], need.kind).item;
  const items = owned
    .map((item) => ({
      id: item.id,
      name: item.name,
      kindLabel: kindLabel(item),
      equipped: itemIsEquipped(item),
      selected: preferred ? item.id === preferred.id : false,
    }))
    .sort((a, b) => Number(b.equipped) - Number(a.equipped) || a.name.localeCompare(b.name));
  if (!items.some((item) => item.selected) && items[0]) items[0].selected = true;

  const showChoices = infusionNeedsChoice(spell);
  const choiceGroups = [];
  if (showChoices) {
    const seen = new Set();
    for (const item of owned) {
      const label = kindLabel(item);
      if (seen.has(label)) continue;
      seen.add(label);
      const options = infusionChoicesForItem(spell, item);
      if (options.length) choiceGroups.push({ label, options });
    }
  }

  const content = await renderDialogContent({
    needLabel: need.label,
    items,
    showChoices,
    choiceGroups,
  });

  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (!DialogV2?.wait) {
    ui.notifications?.error("Could not open the infusion target window.");
    return null;
  }

  const result = await DialogV2.wait({
    window: { title: `${spell.name}: ${who}` },
    content,
    rejectClose: false,
    buttons: [
      {
        action: "apply",
        label: "Apply infusion",
        icon: "fas fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = dialogRoot(dialog, button);
          const itemId = root?.querySelector?.('input[name="infusion-item"]:checked')?.value || "";
          const choice = root?.querySelector?.('select[name="infusion-choice"]')?.value || "";
          const item = owned.find((entry) => entry.id === itemId);
          if (!item) {
            ui.notifications?.warn("Choose the gear this infusion is placed on.");
            return false;
          }
          if (showChoices && !infusionChoiceAllowed(spell, item, choice)) {
            ui.notifications?.warn("Choose an option that is valid for the selected gear.");
            return false;
          }
          return { itemId, choice: showChoices ? choice : "" };
        },
      },
      {
        action: "cancel",
        label: "Cancel",
        callback: () => null,
      },
    ],
  });

  if (!result || result === "cancel" || typeof result !== "object") return null;
  return result;
}

/**
 * Prompt for every target that needs gear chosen. Cancel aborts the cast.
 * @returns {Promise<Array<{ actorUuid: string, itemId: string, choice: string }> | null>}
 */
export async function promptInfusionGearChoice({ spell, targets = [], casterLevel = 1 } = {}) {
  if (!infusionCastNeedsGearChoice(spell)) return [];
  const need = infusionTargetNeed(spell);
  const resolved = (Array.isArray(targets) ? targets : []).filter((entry) => entry?.actor);
  if (!resolved.length) {
    ui.notifications?.warn(`Select the character who has the ${need.label}.`);
    return null;
  }

  const selections = [];
  for (const entry of resolved) {
    const who = entry.token?.name || entry.actor.name || "Target";
    const picked = await promptOneTarget({
      spell,
      actor: entry.actor,
      who,
      need,
      casterLevel,
    });
    if (!picked) return null;
    selections.push({
      actorUuid: entry.actor.uuid,
      itemId: picked.itemId,
      choice: picked.choice || "",
    });
  }
  return selections;
}

/**
 * @param {object} opts
 * @param {Item} opts.spell
 * @param {Actor} opts.caster
 * @param {Array<{ actor: Actor, token?: Token|null }>} [opts.targets]
 * @param {number} [opts.casterLevel]
 * @param {Array<{ actorUuid: string, itemId: string, choice?: string }>|null} [opts.selections]
 * @returns {Promise<{ lines: string[], notes: string[] }>}
 */
export async function applyInfusionItemCast({
  spell,
  caster,
  targets = [],
  casterLevel = 1,
  selections = null,
} = {}) {
  if (!spell || !isArtificerInfusion(spell)) return { lines: [], notes: [] };

  const need = infusionTargetNeed(spell);
  const resolved = (Array.isArray(targets) ? targets : []).filter((entry) => entry?.actor);
  const box = (l) => `<div class="cts-spell-auto-box">${l}</div>`;
  const effects = getHouseRules().autoApplySpellEffects === false ? null : await import("../utils/subsystems-artificer.mjs");
  if (need.kind === "creature") {
    const out = effects ? await effects.applyCreatureInfusion(spell, caster, resolved, casterLevel) : [];
    return { lines: out.map(box), notes: out.length ? [spell.name] : [] };
  }
  if (!resolved.length) {
    return {
      lines: [`<div class="cts-spell-auto-box">Select the character who has the ${esc(need.label)}.</div>`],
      notes: ["No target"],
    };
  }

  let chosen = Array.isArray(selections) ? selections : null;
  if (infusionCastNeedsGearChoice(spell) && !chosen) {
    chosen = await promptInfusionGearChoice({ spell, targets: resolved, casterLevel });
    if (!chosen) {
      return {
        lines: [`<div class="cts-spell-auto-box">${esc(spell.name)} was not placed on an item.</div>`],
        notes: ["Infusion target not chosen"],
      };
    }
  }

  const lines = [];
  const notes = [];
  const headers = extractSpellHeaderFields(descriptionOf(spell));
  const duration = parseSpellDuration(headers.duration || spell.system?.duration?.value || "", casterLevel);
  const fx = effects ? await effects.prepareInfusion(spell, caster, casterLevel) : null;
  const bonus = infusionEnhancementBonus(spell.name, casterLevel) ?? fx?.enhancement ?? null;
  const combat = game.combat?.started ? game.combat : null;

  for (const entry of resolved) {
    const actor = entry.actor;
    const who = entry.token?.name || actor.name || "Target";

    if (need.kind === "construct") {
      if (!targetIsConstruct(actor)) {
        lines.push(`<div class="cts-spell-auto-box"><strong>${esc(who)}</strong> is not a construct, so ${esc(spell.name)} was not applied.</div>`);
        notes.push(`${who} is not a construct`);
      } else if (effects) {
        const out = await effects.applyCreatureInfusion(spell, caster, [entry], casterLevel);
        lines.push(...out.map(box));
        if (out.length) notes.push(spell.name);
      }
      continue;
    }

    const selection = (chosen || []).find((row) => row.actorUuid === actor.uuid);
    const item = selection ? actor.items?.get?.(selection.itemId) : null;
    if (!item) {
      const message = `${who}: no gear was chosen for ${spell.name}.`;
      lines.push(`<div class="cts-spell-auto-box">${esc(message)}</div>`);
      notes.push(message);
      continue;
    }

    let choice = String(selection.choice || "") || fx?.gearAbility || "";
    if (/^bane$/i.test(choice)) {
      const { promptFields } = await import("../utils/rules-actions.mjs");
      const { BANE_TYPES } = await import("../helpers/enhancements-materials.mjs");
      const v = await promptFields(spell.name, [{ name: "t", label: "Bane creature type", type: "select", value: "undead", options: [...BANE_TYPES] }]);
      if (v) choice = `Bane (${v.t})`;
    }
    const label = choice ? `${spell.name}: ${choice}` : spell.name;
    const timing = durationTiming(duration?.rounds ?? null);
    const status = {
      id: makeItemStatusId(),
      key: "infusion",
      label,
      source: spell.name,
      spellName: spell.name,
      choice,
      enhancement: bonus,
      roundsRemaining: duration?.rounds ?? null,
      durationLabel: duration?.label || "",
      casterActorId: caster?.id ?? null,
      casterActorUuid: caster?.uuid ?? null,
      casterTokenId: null,
      createdRound: combat?.round ?? null,
      appliedAtWorldTime: timing.appliedAtWorldTime,
      durationSeconds: timing.durationSeconds,
      expiresAtWorldTime: timing.expiresAtWorldTime,
    };

    const written = await dispatchItemStatusChange(actor, { itemId: item.id, addStatus: status });
    if (written?.ok === false) {
      const message = written.error || `${spell.name} could not be stored on ${item.name}.`;
      lines.push(`<div class="cts-spell-auto-box">${esc(message)}</div>`);
      notes.push(message);
      continue;
    }

    const current = Math.max(0, Math.floor(Number(item.system?.enhancement) || 0));
    let enhancementNote = "";
    if (bonus != null && bonus > current) enhancementNote = ` Enhancement is +${bonus} while this infusion lasts.`;
    else if (bonus != null) enhancementNote = ` ${item.name} already has a +${current} enhancement bonus.`;
    const choiceNote = choice ? ` Option: ${choice}.` : "";
    const effectNote = fx ? await effects.applyGearInfusion(spell, caster, actor, item, status.id, fx, casterLevel) : "";
    const dur = duration?.label ? ` (${duration.label})` : "";
    lines.push(
      `<div class="cts-spell-auto-box"><strong>${esc(who)}</strong>: ${esc(spell.name)} stored on ${esc(need.label)} <strong>${esc(item.name)}</strong>.${esc(choiceNote)}${esc(enhancementNote)}${esc(dur)}${effectNote ? ` ${effectNote}` : ""}</div>`,
    );
    notes.push(`${spell.name} on ${item.name}`);
  }

  return { lines, notes };
}
