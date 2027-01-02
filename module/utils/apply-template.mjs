/**
 * Foundry runtime helpers for applying, reverting, and removing embedded
 * `template` (creature template) items on Actors.
 */

import {
  buildTemplateApplication,
  buildTemplateRevert,
  chosenTemplateAbilityKeys,
  estimateActorHitDice,
  inferChosenTemplateAbilities,
  matchTemplateChoiceOption,
  normalizeTemplateSystem,
  templateAbilityPickCount,
  templateChosenSpecialAbilities,
  templateChosenSpellLikeAbilities,
  templateSpecialAbilities,
  templateSpecialAbilityChoices,
  templateSpellLikeAbilities,
} from "../helpers/creature-templates.mjs";
import { pseudonaturalTier, slasForHd, templateKey } from "../helpers/monster-templates.mjs";
import { slaFields, slaNameVariants, slaNote, usesFor, usesFromText } from "../helpers/monster-sla.mjs";
import { spellData } from "./rules-actions.mjs";
import { xpRequiredForCurve } from "../helpers/house-rules.mjs";
import { getHouseRules } from "./house-rules.mjs";
import { getActorEffectiveCharacterLevel, templateLevelAdjustmentDelta } from "./class-xp.mjs";

function escapeHtml(value) {
  const s = String(value ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(s);
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Apply an embedded `template` item's adjustments directly to `actor` and store
 * a reversible snapshot on the embedded item.
 *
 * @param {Actor} actor
 * @param {Item} templateItem
 * @param {object} [options]
 * @param {boolean} [options.rename=true]
 * @param {boolean} [options.applyStats=true]
 * @returns {Promise<{ ok: boolean, changes: string[], warnings: string[] }>}
 */
export async function applyTemplateToActor(actor, templateItem, { rename = true, applyStats = true, chosenAbilities = null, promptChoices = true } = {}) {
  if (!actor || !templateItem || templateItem.type !== "template") {
    return { ok: false, changes: [], warnings: [] };
  }
  if (applyStats) {
    const chosen = await ensureTemplateAbilityChoices(actor, templateItem, { chosenAbilities, promptChoices });
    if (chosen === null) return { ok: false, changes: [], warnings: ["Special ability choice cancelled."] };
  }
  const actorData = typeof actor.toObject === "function" ? actor.toObject() : actor;
  const { updates, snapshot, changes, warnings } = buildTemplateApplication(actorData, templateItem, {
    rename,
    applyStats,
  });

  if (Object.keys(updates).length) {
    await actor.update(updates);
  }
  await templateItem.update({
    "system.applied": true,
    "system.snapshot": snapshot,
  });

  if (applyStats) {
    await raiseCharacterXpToEclFloor(actor, templateItem);
    await grantTemplateSpellLikeAbilities(actor, templateItem);
    await grantTemplateSpecialAbilities(actor, templateItem);
    if (templateKey(templateItem) === "pseudonatural") {
      const count = pseudonaturalTier(actorHitDice(actor)).tentacles;
      await actor.createEmbeddedDocuments("Item", [{
        name: "Tentacle Rake", type: "weapon", img: "icons/svg/combat.svg",
        system: { description: "Extra tentacle rake attacks at the creature's best attack bonus.", quantity: count, equipped: true, proficient: true, weaponType: "natural", weaponSubtype: "melee", natural: true, damageFormula: "2d8", damageType: "slashing", damage: { parts: [["2d8", "slashing"]] }, rules: { monsters: { count, best: true } } },
        flags: { "cts-dnd-35": { templateSource: templateItem.id, templateName: templateItem.name } },
      }]);
    }
    if (/half[-\s]?dragon/i.test(String(templateItem.name || ""))) {
      const { grantHalfDragonBreath } = await import("./breath-weapon-sync.mjs");
      await grantHalfDragonBreath(actor, templateItem);
    }
  }

  const msg = changes.length
    ? `Applied template "${templateItem.name}" to ${actor.name} (${changes.length} change${changes.length === 1 ? "" : "s"}).`
    : `Marked template "${templateItem.name}" as applied on ${actor.name}.`;
  ui.notifications?.info(msg);
  return { ok: true, changes, warnings };
}

function isInheritedTemplate(templateItem) {
  const kind = String(templateItem?.system?.templateKind || "inherited").trim().toLowerCase();
  return kind !== "acquired";
}

/**
 * Inherited LA raises ECL, so a character below that ECL's minimum XP is brought up to it.
 * Acquired templates increase ECL without granting the missing XP.
 *
 * @param {Actor} actor
 * @param {Item} [templateItem]
 */
export async function raiseCharacterXpToEclFloor(actor, templateItem = null) {
  if (!actor || actor.type !== "character") return;
  if (templateItem && !isInheritedTemplate(templateItem)) return;
  const ecl = Math.max(1, getActorEffectiveCharacterLevel(actor));
  const floor = xpRequiredForCurve(ecl, getHouseRules().xpCurve, 1);
  const current = Math.max(0, Math.floor(Number(actor.system?.details?.level?.xp) || 0));
  if (current >= floor) return;
  await actor.update({ "system.details.level.xp": floor });
}

/**
 * Write LA from already-applied templates that never recorded it, then raise
 * inherited-template characters to the matching ECL XP floor.
 *
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether the actor was updated.
 */
export async function repairActorTemplateLevelAdjustment(actor) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return false;
  if (!actor.isOwner && !game.user?.isGM) return false;

  const missing = [];
  for (const item of actor.items ?? []) {
    if (item?.type !== "template") continue;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    if (!applied) continue;
    const snap = item.system?.snapshot && typeof item.system.snapshot === "object" ? item.system.snapshot : {};
    if (Object.prototype.hasOwnProperty.call(snap, "system.details.levelAdjustment")) continue;
    const delta = templateLevelAdjustmentDelta(item);
    if (!delta) continue;
    missing.push({ item, delta, snap });
  }
  if (!missing.length) return false;

  const stored = Math.max(0, Math.floor(Number(actor.system?.details?.levelAdjustment) || 0));
  const missingTotal = missing.reduce((sum, row) => sum + row.delta, 0);
  const shouldAdd = stored === 0;
  let la = shouldAdd ? 0 : stored;
  const itemUpdates = [];
  for (const row of missing) {
    const prevLa = shouldAdd ? la : Math.max(0, stored - missingTotal);
    if (shouldAdd) la += row.delta;
    itemUpdates.push({
      _id: row.item.id,
      "system.snapshot": { ...row.snap, "system.details.levelAdjustment": prevLa },
    });
  }

  if (shouldAdd) await actor.update({ "system.details.levelAdjustment": la });
  if (itemUpdates.length) await actor.updateEmbeddedDocuments("Item", itemUpdates);
  if (actor.type === "character") await raiseInheritedTemplateXpFloor(actor);
  return true;
}

async function raiseInheritedTemplateXpFloor(actor) {
  const inheritedApplied = Array.from(actor.items ?? []).some((item) => {
    if (item?.type !== "template") return false;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    return applied && isInheritedTemplate(item) && templateLevelAdjustmentDelta(item) > 0;
  });
  if (!inheritedApplied) return;
  await raiseCharacterXpToEclFloor(actor);
}

export async function repairAllCharacterTemplateLevelAdjustments() {
  if (!game.user?.isGM) return;
  for (const actor of game.actors ?? []) {
    if (actor.type !== "character" && actor.type !== "npc") continue;
    try {
      await repairActorTemplateLevelAdjustment(actor);
      await grantAppliedTemplateSpellLikeAbilities(actor);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Unable to repair template LA on ${actor.name}:`, err);
    }
  }
}

const templateGrantLocks = new WeakMap();

async function withTemplateGrantLock(actor, work) {
  const previous = templateGrantLocks.get(actor) ?? Promise.resolve();
  let release = () => {};
  const current = new Promise((resolve) => {
    release = resolve;
  });
  templateGrantLocks.set(actor, previous.then(() => current));
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

function templateSpellLikeEntries(templateItem) {
  return [...templateSpellLikeAbilities(templateItem), ...templateChosenSpellLikeAbilities(templateItem)];
}

function actorHitDice(actor) {
  const data = typeof actor?.toObject === "function" ? actor.toObject() : actor;
  return estimateActorHitDice(data);
}

function templateChoicePromptOpen(actor) {
  return Boolean(actor?.getFlag?.("cts-dnd-35", "templateChoicePrompt"));
}

/**
 * Ask which Hit Die special abilities to take, then store the picks on the template.
 * Returns the chosen keys, or null if the prompt was cancelled.
 */
export async function ensureTemplateAbilityChoices(actor, templateItem, { chosenAbilities = null, promptChoices = true } = {}) {
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group) return [];
  const hd = actorHitDice(actor);
  const picks = templateAbilityPickCount(templateItem, hd);
  let chosen = Array.isArray(chosenAbilities)
    ? chosenAbilities.map((key) => String(key || "").trim()).filter(Boolean)
    : chosenTemplateAbilityKeys(templateItem);
  if (!chosen.length) {
    chosen = inferChosenTemplateAbilities(templateItem, [...(actor?.items ?? [])], hd);
  }
  chosen = [...new Set(chosen)].filter((key) => group.options.some((option) => option.key === key)).slice(0, picks);
  if (chosen.length < picks && promptChoices) {
    const picked = await promptTemplateAbilityChoices(templateItem, { hd, picks, current: chosen });
    if (!picked) return null;
    chosen = picked;
  }
  if (chosen.length) {
    await templateItem.update({ "system.chosenSpecialAbilities": chosen });
  }
  return chosen;
}

export async function promptTemplateAbilityChoices(templateItem, { hd = 1, picks = 1, current = [] } = {}) {
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group || picks <= 0) return [];
  const selected = new Set(current);
  const inputType = picks === 1 ? "radio" : "checkbox";
  const rows = group.options.map((option) => {
    const checked = selected.has(option.key) ? "checked" : "";
    return `<label class="cts-tpl-choice-row"><input type="${inputType}" name="template-ability-choice" value="${escapeHtml(option.key)}" ${checked} /> <span><strong>${escapeHtml(option.name)}</strong></span></label>`;
  }).join("");
  const need = picks === 1 ? "Choose 1 special ability" : `Choose ${picks} special abilities`;
  const content = `
    <form class="cts-tpl-apply-dialog">
      <p>${escapeHtml(need)} for <strong>${escapeHtml(templateItem.name)}</strong> (${hd} HD).</p>
      <p class="notes">This template grants one extra special ability per ${group.hdPerPick} Hit Dice, minimum ${group.minPicks}. Only the chosen abilities are added.</p>
      <div class="cts-tpl-choice-list">${rows}</div>
    </form>
  `;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const dlg = new foundry.appv1.api.Dialog({
      title: `${templateItem.name} — Special Ability`,
      content,
      buttons: {
        choose: {
          icon: '<i class="fas fa-check"></i>',
          label: "Choose",
          callback: (html) => {
            const root = html?.[0] ?? html;
            const picked = [...(root?.querySelectorAll?.('input[name="template-ability-choice"]:checked') || [])]
              .map((input) => String(input.value || "").trim())
              .filter(Boolean);
            if (picked.length !== picks) {
              ui.notifications?.warn(`${need}.`);
              finish(null);
              return;
            }
            finish(picked);
          },
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Cancel",
          callback: () => finish(null),
        },
      },
      default: "choose",
      close: () => finish(null),
    });
    dlg.render(true);
  });
}

function spellLikeItemData(entry, templateItem, base = null) {
  const name = String(entry.name || "").trim();
  const listed = entry.uses && typeof entry.uses === "object" ? entry.uses : null;
  const uses = entry.atWill ? usesFor(0)
    : listed ? usesFor(Number(listed.max) || 0, listed.per || "day")
    : entry.perDay != null ? usesFor(Number(entry.perDay) || 0)
    : usesFromText(`${entry.frequency || ""} ${entry.perDay || ""} ${typeof entry.uses === "string" ? entry.uses : ""} ${entry.description || ""}`) || usesFor(1);
  const casterLevel = Math.max(0, Math.floor(Number(entry.casterLevel) || 0));
  const spellLevel = Math.max(0, Math.floor(Number(entry.spellLevel) || Number(base?.system?.spellLevel) || 0));
  const sla = { uses, casterLevel, dc: Number(entry.dc) || 0, note: entry.note || "", psi: Boolean(entry.psi), clFromHd: !casterLevel };
  const listedSave = String(entry.save || "none");
  const save = listedSave === "none" && base?.system?.save?.ability && !entry.minHd
    ? { ...base.system.save }
    : { ability: listedSave, half: entry.half === true || (listedSave !== "none" && base?.system?.save?.half === true) };
  const fields = slaFields(sla, { level: spellLevel, save });
  const data = {
    name,
    type: "spell",
    img: "icons/svg/book.svg",
    system: {
      description: String(entry.description || ""),
      spellLevel: Math.max(0, Math.floor(Number(entry.spellLevel) || 0)),
      school: String(entry.school || ""),
      casterClass: "Spell-like",
      casterLevel: Math.max(0, Math.floor(Number(entry.casterLevel) || 0)),
      classLevels: templateItem?.name || "Spell-like",
      castingTime: String(entry.castingTime || "1 standard action"),
      range: { value: String(entry.range || "") },
      save: { ability: String(entry.save || "none"), dc: null, half: false },
      spellResistance: entry.spellResistance === true,
      prepared: 1,
    },
    flags: {
      "cts-dnd-35": {
        spellLike: true,
        templateSource: templateItem?.id || "",
        templateName: templateItem?.name || "",
      },
    },
  };
  const own = data.system;
  const found = base?.system ? foundry.utils.deepClone(base.system) : {};
  delete found.derived;
  const text = own.description || slaNote(sla);
  data.system = {
    ...found,
    ...own,
    ...fields,
    description: found.description ? `${text}${found.description}` : text,
    spellLevel,
    school: own.school || found.school || "",
    range: own.range.value ? own.range : found.range || own.range,
    castingTime: entry.castingTime || found.castingTime || own.castingTime,
    spellResistance: entry.spellResistance ?? found.spellResistance === true,
  };
  if (base?.img) data.img = base.img;
  return data;
}

/**
 * Put an applied template's spell-like abilities on the actor so the cast window can list them.
 * @param {Actor} actor
 * @param {Item} templateItem
 */
export async function grantTemplateSpellLikeAbilities(actor, templateItem) {
  if (!actor || !templateItem) return [];
  return withTemplateGrantLock(actor, async () => {
    const entries = slasForHd(templateSpellLikeEntries(templateItem), actorHitDice(actor), actor.system?.abilities, templateKey(templateItem));
    if (!entries.length) return [];
    const owned = new Set(
      [...(actor.items ?? [])]
        .filter((item) => item.type === "spell")
        .map((item) => String(item.name || "").trim().toLowerCase()),
    );
    const missing = entries.filter((entry) => !owned.has(String(entry.name || "").trim().toLowerCase()));
    const create = [];
    for (const entry of missing) {
      let base = null;
      if (entry.minHd) {
        try {
          base = await spellData(slaNameVariants(String(entry.name).replace(/\s*\([^)]*\)/, "")), entry.psi ? "cts-dnd-35.srd-powers" : "cts-dnd-35.srd-spells");
        } catch { base = null; }
        if (base && base.type !== "spell" && !entry.psi) base = null;
      }
      create.push(spellLikeItemData(entry, templateItem, base));
    }
    if (!create.length) return [];
    return actor.createEmbeddedDocuments("Item", create);
  });
}

/**
 * Grant spell-like abilities for every applied template already on the actor.
 * @param {Actor} actor
 */
export async function grantAppliedTemplateSpellLikeAbilities(actor) {
  if (!actor?.isOwner && !game.user?.isGM) return [];
  const created = [];
  for (const item of actor.items ?? []) {
    if (item?.type !== "template") continue;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    if (!applied) continue;
    await reconcileTemplateAbilityChoices(actor, item);
    created.push(...(await grantTemplateSpellLikeAbilities(actor, item)));
    created.push(...(await grantTemplateSpecialAbilities(actor, item)));
  }
  return created;
}

function specialAbilityItemData(entry, templateItem) {
  const name = String(entry.name || "").trim();
  const toggleable = entry.toggleable === true || entry.toggleable === "true";
  return {
    name,
    type: "feature",
    img: "icons/svg/aura.svg",
    system: {
      description: String(entry.description || ""),
      featureType: String(entry.featureType || "template"),
      classSource: templateItem?.name || "",
      source: String(templateItem?.system?.source || ""),
      toggleable,
      active: toggleable ? (entry.active === true || entry.active === "true") : false,
      concealment: Math.max(0, Math.min(100, Math.floor(Number(entry.concealment) || 0))),
      modifiers: entry.modifiers && typeof entry.modifiers === "object" ? { ...entry.modifiers } : {},
    },
    flags: {
      "cts-dnd-35": {
        templateSource: templateItem?.id || "",
        templateName: templateItem?.name || "",
        templateSpecialAbility: true,
      },
    },
  };
}

/**
 * Put an applied template's special abilities on the actor as feature items.
 * Toggleable abilities keep `system.active` so the sheet can turn them on and off.
 * @param {Actor} actor
 * @param {Item} templateItem
 */
export async function grantTemplateSpecialAbilities(actor, templateItem) {
  if (!actor || !templateItem) return [];
  return withTemplateGrantLock(actor, async () => {
    const entries = [...templateSpecialAbilities(templateItem), ...templateChosenSpecialAbilities(templateItem)];
    if (!entries.length) return [];
    const owned = new Set(
      [...(actor.items ?? [])]
        .filter((item) => item.type === "feature")
        .map((item) => String(item.name || "").trim().toLowerCase()),
    );
    const create = entries
      .filter((entry) => !owned.has(String(entry.name || "").trim().toLowerCase()))
      .map((entry) => specialAbilityItemData(entry, templateItem));
    if (!create.length) return [];
    return actor.createEmbeddedDocuments("Item", create);
  });
}

export async function grantAppliedTemplateSpecialAbilities(actor) {
  if (!actor?.isOwner && !game.user?.isGM) return [];
  const created = [];
  for (const item of actor.items ?? []) {
    if (item?.type !== "template") continue;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    if (!applied) continue;
    created.push(...(await grantTemplateSpecialAbilities(actor, item)));
  }
  return created;
}

/**
 * Drop unchosen Hit Die options that an earlier apply dumped onto the actor,
 * then grant only the stored choices.
 */
export async function reconcileTemplateAbilityChoices(actor, templateItem) {
  if (!actor || !templateItem) return [];
  const group = templateSpecialAbilityChoices(templateItem);
  if (!group) return [];
  const hd = actorHitDice(actor);
  const picks = templateAbilityPickCount(templateItem, hd);
  let chosen = chosenTemplateAbilityKeys(templateItem);
  if (!chosen.length) chosen = inferChosenTemplateAbilities(templateItem, [...(actor.items ?? [])], hd);
  if (chosen.length && chosenTemplateAbilityKeys(templateItem).join() !== chosen.join()) {
    await templateItem.update({ "system.chosenSpecialAbilities": chosen });
  }
  const allowed = new Set(chosen);
  const deletes = [];
  for (const item of actor.items ?? []) {
    const option = matchTemplateChoiceOption(templateItem, item);
    if (!option) continue;
    const fromTemplate = item.flags?.["cts-dnd-35"]?.templateSource === templateItem.id
      || item.flags?.["cts-dnd-35"]?.templateName === templateItem.name
      || /shadow creature/i.test(String(item.name || ""));
    if (!fromTemplate) continue;
    if (!allowed.has(option.key)) deletes.push(item.id);
  }
  if (deletes.length) await actor.deleteEmbeddedDocuments("Item", deletes);
  if (!chosen.length) return deletes;
  await grantTemplateSpellLikeAbilities(actor, templateItem);
  await grantTemplateSpecialAbilities(actor, templateItem);
  return deletes;
}

/**
 * Repair dumped Hit Die options and prompt when an applied template still needs a choice.
 */
export async function repairAppliedTemplateAbilityChoices(actor, { promptChoices = true } = {}) {
  if (!actor?.isOwner && !game.user?.isGM) return false;
  if (promptChoices && templateChoicePromptOpen(actor)) return false;
  let changed = false;
  for (const item of actor.items ?? []) {
    if (item?.type !== "template") continue;
    const applied = item.system?.applied === true || item.system?.applied === "true";
    if (!applied) continue;
    const group = templateSpecialAbilityChoices(item);
    if (!group) continue;
    const before = [...(actor.items ?? [])].map((row) => row.id).join();
    await reconcileTemplateAbilityChoices(actor, item);
    const hd = actorHitDice(actor);
    const picks = templateAbilityPickCount(item, hd);
    const chosen = chosenTemplateAbilityKeys(item);
    if (chosen.length < picks && promptChoices) {
      try {
        await actor.setFlag("cts-dnd-35", "templateChoicePrompt", true);
        const picked = await ensureTemplateAbilityChoices(actor, item, { promptChoices: true });
        if (picked?.length) {
          await reconcileTemplateAbilityChoices(actor, item);
          changed = true;
        }
      } finally {
        await actor.unsetFlag("cts-dnd-35", "templateChoicePrompt");
      }
    }
    if ([...(actor.items ?? [])].map((row) => row.id).join() !== before) changed = true;
  }
  return changed;
}

async function removeTemplateSpellLikeAbilities(actor, templateItem) {
  const ids = [...(actor.items ?? [])]
    .filter((item) => (item.type === "spell" || item.type === "weapon") && item.flags?.["cts-dnd-35"]?.templateSource === templateItem.id)
    .map((item) => item.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
}

async function removeTemplateSpecialAbilities(actor, templateItem) {
  const ids = [...(actor.items ?? [])]
    .filter((item) => item.type === "feature" && item.flags?.["cts-dnd-35"]?.templateSource === templateItem.id && item.flags?.["cts-dnd-35"]?.templateSpecialAbility === true)
    .map((item) => item.id);
  if (ids.length) await actor.deleteEmbeddedDocuments("Item", ids);
}

/**
 * Revert a previously applied embedded `template` item from `actor` using its
 * saved snapshot.
 *
 * @param {Actor} actor
 * @param {Item} templateItem
 * @returns {Promise<{ ok: boolean, changes: string[] }>}
 */
export async function revertTemplateFromActor(actor, templateItem) {
  if (!actor || !templateItem || templateItem.type !== "template") {
    return { ok: false, changes: [] };
  }
  const actorData = typeof actor.toObject === "function" ? actor.toObject() : actor;
  const { updates, changes } = buildTemplateRevert(actorData, templateItem);

  // Clear applied first so an open sheet cannot grant the abilities again
  // while the snapshot is being restored.
  await templateItem.update({
    "system.applied": false,
    "system.snapshot": templateItem.system?.snapshot ?? null,
  });
  if (Object.keys(updates).length) {
    await actor.update(updates);
  }
  await removeTemplateSpellLikeAbilities(actor, templateItem);
  await removeTemplateSpecialAbilities(actor, templateItem);
  const { removeHalfDragonBreath } = await import("./breath-weapon-sync.mjs");
  await removeHalfDragonBreath(actor, templateItem);
  await templateItem.update({
    "system.snapshot": null,
  });

  const msg = changes.length
    ? `Reverted template "${templateItem.name}" from ${actor.name}.`
    : `Cleared applied status for "${templateItem.name}" (no saved changes to restore).`;
  ui.notifications?.info(msg);
  return { ok: true, changes };
}

/**
 * Open a confirmation dialog previewing the changes from applying `templateItem`
 * to `actor`. Returns `true` if applied, `false` otherwise.
 *
 * @param {Actor} actor
 * @param {Item} templateItem
 * @returns {Promise<boolean>}
 */
export async function promptApplyTemplate(actor, templateItem) {
  if (!actor || !templateItem || templateItem.type !== "template") return false;
  const actorData = typeof actor.toObject === "function" ? actor.toObject() : actor;
  const tpl = normalizeTemplateSystem(templateItem.system);
  const preview = buildTemplateApplication(actorData, templateItem, { rename: true, applyStats: true });
  const statChanges = preview.changes.filter((c) => !c.startsWith("Name:"));
  const willRename = preview.nextName !== String(actor.name || "").trim();

  const changeItems = preview.changes.length
    ? `<ul class="cts-tpl-preview-list">${preview.changes.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>`
    : `<p class="notes">This template has no automatic stat adjustments configured. You can still edit the template or adjust the sheet manually.</p>`;

  const warningItems = preview.warnings.length
    ? `<div class="cts-tpl-preview-warnings">${preview.warnings.map((w) => `<p class="notes"><strong>Note:</strong> ${escapeHtml(w)}</p>`).join("")}</div>`
    : "";

  const metaLine = [
    tpl.source ? escapeHtml(tpl.source) : "",
    tpl.hdScaling ? `Scaled using ${preview.hd} HD` : "",
  ].filter(Boolean).join(" · ");

  const content = `
    <form class="cts-tpl-apply-dialog">
      <p>Apply <strong>${escapeHtml(templateItem.name)}</strong> to <strong>${escapeHtml(actor.name)}</strong>?</p>
      ${metaLine ? `<p class="notes">${metaLine}</p>` : ""}
      <div class="cts-tpl-preview-options">
        ${willRename ? `<label><input type="checkbox" name="rename" checked /> Rename to <strong>${escapeHtml(preview.nextName)}</strong></label>` : ""}
        <label><input type="checkbox" name="applyStats" ${statChanges.length ? "checked" : ""} /> Apply stat adjustments (${statChanges.length})</label>
      </div>
      <h4>Planned Changes</h4>
      ${changeItems}
      ${templateSpecialAbilities(templateItem).length ? `<p class="notes">Also grants: ${templateSpecialAbilities(templateItem).map((row) => escapeHtml(row.name) + (row.toggleable ? " (can be turned on or off)" : "")).join(", ")}.</p>` : ""}
      ${templateSpecialAbilityChoices(templateItem) ? `<p class="notes">Choose ${templateAbilityPickCount(templateItem, preview.hd)} special ${templateAbilityPickCount(templateItem, preview.hd) === 1 ? "ability" : "abilities"} after applying. The template lists every Hit Die option; only the chosen ones are added.</p>` : ""}
      ${warningItems}
      <p class="notes">Previous values are saved on the template item so you can revert later.</p>
    </form>
  `;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const dlg = new foundry.appv1.api.Dialog({
      title: `Apply Template — ${templateItem.name}`,
      content,
      buttons: {
        apply: {
          icon: '<i class="fas fa-check"></i>',
          label: "Apply Template",
          callback: async (html) => {
            const root = html?.[0] ?? html;
            const rename = Boolean(root?.querySelector?.('input[name="rename"]')?.checked);
            const applyStats = Boolean(root?.querySelector?.('input[name="applyStats"]')?.checked);
            await applyTemplateToActor(actor, templateItem, { rename, applyStats, promptChoices: applyStats });
            finish(true);
          },
        },
        keep: {
          icon: '<i class="fas fa-bookmark"></i>',
          label: "Keep Unapplied",
          callback: () => finish(false),
        },
      },
      default: "apply",
      close: () => finish(false),
    });
    dlg.render(true);
  });
}

/**
 * Confirm deleting an embedded `template` item; if it is currently applied,
 * offer to revert its changes first.
 *
 * @param {Actor} actor
 * @param {Item} templateItem
 * @returns {Promise<boolean>}
 */
export async function promptDeleteTemplate(actor, templateItem) {
  if (!actor || !templateItem || templateItem.type !== "template") return false;
  const isApplied = templateItem.system?.applied === true || templateItem.system?.applied === "true";
  if (!isApplied || !templateItem.system?.snapshot) {
    await templateItem.delete();
    return true;
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const dlg = new foundry.appv1.api.Dialog({
      title: `Remove Template — ${templateItem.name}`,
      content: `<p><strong>${escapeHtml(templateItem.name)}</strong> is currently applied to <strong>${escapeHtml(actor.name)}</strong>. Revert its stat changes before removing it?</p>`,
      buttons: {
        revert: {
          icon: '<i class="fas fa-rotate-left"></i>',
          label: "Revert & Remove",
          callback: async () => {
            await revertTemplateFromActor(actor, templateItem);
            await templateItem.delete();
            finish(true);
          },
        },
        removeOnly: {
          icon: '<i class="fas fa-trash"></i>',
          label: "Remove Only",
          callback: async () => {
            await templateItem.delete();
            finish(true);
          },
        },
        cancel: {
          icon: '<i class="fas fa-times"></i>',
          label: "Cancel",
          callback: () => finish(false),
        },
      },
      default: "revert",
      close: () => finish(false),
    });
    dlg.render(true);
  });
}
