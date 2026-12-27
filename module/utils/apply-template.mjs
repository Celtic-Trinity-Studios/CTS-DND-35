/**
 * Foundry runtime helpers for applying, reverting, and removing embedded
 * `template` (creature template) items on Actors.
 */

import {
  buildTemplateApplication,
  buildTemplateRevert,
  normalizeTemplateSystem,
  templateSpellLikeAbilities,
} from "../helpers/creature-templates.mjs";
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
export async function applyTemplateToActor(actor, templateItem, { rename = true, applyStats = true } = {}) {
  if (!actor || !templateItem || templateItem.type !== "template") {
    return { ok: false, changes: [], warnings: [] };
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

function templateSpellLikeEntries(templateItem) {
  return templateSpellLikeAbilities(templateItem);
}

function spellLikeItemData(entry, templateItem) {
  const name = String(entry.name || "").trim();
  return {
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
}

/**
 * Put an applied template's spell-like abilities on the actor so the cast window can list them.
 * @param {Actor} actor
 * @param {Item} templateItem
 */
export async function grantTemplateSpellLikeAbilities(actor, templateItem) {
  if (!actor || !templateItem) return [];
  const entries = templateSpellLikeEntries(templateItem);
  if (!entries.length) return [];
  const owned = new Set(
    [...(actor.items ?? [])]
      .filter((item) => item.type === "spell")
      .map((item) => String(item.name || "").trim().toLowerCase()),
  );
  const create = entries
    .filter((entry) => !owned.has(String(entry.name || "").trim().toLowerCase()))
    .map((entry) => spellLikeItemData(entry, templateItem));
  if (!create.length) return [];
  return actor.createEmbeddedDocuments("Item", create);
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
    created.push(...(await grantTemplateSpellLikeAbilities(actor, item)));
  }
  return created;
}

async function removeTemplateSpellLikeAbilities(actor, templateItem) {
  const ids = [...(actor.items ?? [])]
    .filter((item) => item.type === "spell" && item.flags?.["cts-dnd-35"]?.templateSource === templateItem.id)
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

  if (Object.keys(updates).length) {
    await actor.update(updates);
  }
  await removeTemplateSpellLikeAbilities(actor, templateItem);
  await templateItem.update({
    "system.applied": false,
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
            await applyTemplateToActor(actor, templateItem, { rename, applyStats });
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
