/**
 * GM picker for adding compendium or world items onto an actor.
 * Requirement failures are shown; the GM can still add the item.
 */

import {
  getCompendiumItemChoiceDocs,
  getCompendiumItemDocuments,
  WIZARD_CLASS_INDEX_FIELDS,
  WIZARD_FEAT_INDEX_FIELDS,
  WIZARD_FEATURE_INDEX_FIELDS,
  WIZARD_SPELL_INDEX_FIELDS,
} from "../helpers/compendium-packs.mjs";
import {
  appendMissingClassWeapons,
  buildClassWeaponItem,
  generatedWeaponKey,
  isGeneratedWeaponUuid,
} from "../helpers/class-starting-gear.mjs";
import { isDomainItem } from "../helpers/domains.mjs";
import { isFlawItem } from "../helpers/flaws.mjs";
import { findStackableTargetItem } from "../helpers/loot.mjs";
import {
  canGmOverrideRequirements,
  evaluateActorItemRequirements,
} from "../helpers/requirement-override.mjs";
import { promptApplyTemplate } from "../utils/apply-template.mjs";
import { baseFeatName, featChoiceValue, isRepeatableChoiceFeat } from "../helpers/feat-choices.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

const KIND_CONFIG = {
  class: { label: "Class", itemTypes: ["class"], preferredIds: ["cts-dnd-35.srd-classes"] },
  feat: { label: "Feat", itemTypes: ["feat"], preferredIds: ["cts-dnd-35.srd-feats"] },
  flaw: { label: "Flaw", itemTypes: ["feat"], preferredIds: ["cts-dnd-35.srd-feats"] },
  feature: { label: "Feature", itemTypes: ["feature"], preferredIds: [] },
  domain: { label: "Domain", itemTypes: ["feature"], preferredIds: ["cts-dnd-35.srd-domains"] },
  spell: { label: "Spell", itemTypes: ["spell"], preferredIds: ["cts-dnd-35.srd-spells"] },
  gear: {
    label: "Gear",
    itemTypes: ["weapon", "armor", "equipment", "consumable"],
    preferredIds: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
  },
  template: { label: "Template", itemTypes: ["template"], preferredIds: ["cts-dnd-35.srd-templates"] },
};

function escapeHtml(value) {
  const s = String(value ?? "");
  if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(s);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function confirmGmOverride(itemName, reasons) {
  const detail = reasons.length ? reasons.join("; ") : "Requirements are not met.";
  return new Promise((resolve) => {
    const dlg = new foundry.appv1.api.Dialog({
      title: "Override requirements",
      content: `<p><strong>${escapeHtml(itemName)}</strong> does not meet this character's requirements.</p><p>${escapeHtml(detail)}</p><p>Add it anyway?</p>`,
      buttons: {
        add: { label: "Add Anyway", callback: () => resolve(true) },
        cancel: { label: "Cancel", callback: () => resolve(false) },
      },
      default: "add",
      close: () => resolve(false),
    });
    dlg.render(true);
  });
}

export class ActorAddItemDialog extends BaseApplication {
  constructor(actor, kind = "feat", options = {}) {
    super(options);
    this.actor = actor;
    this.kind = KIND_CONFIG[kind] ? kind : "feat";
    this.search = "";
    this.showUnavailable = true;
    this.activeUuid = "";
    this._choices = null;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "cts-actor-add-item"],
      template: "systems/cts-dnd-35/templates/apps/actor-add-item-dialog.hbs",
      width: 560,
      height: 640,
      resizable: true,
    });
  }

  get title() {
    const label = KIND_CONFIG[this.kind]?.label || "Item";
    return `Add ${label} — ${this.actor?.name || "Character"}`;
  }

  static open(actor, kind = "feat") {
    if (!actor || !canGmOverrideRequirements()) {
      ui.notifications?.warn("Only the GM can add items this way.");
      return null;
    }
    const app = new ActorAddItemDialog(actor, kind);
    app.render(true);
    return app;
  }

  async _loadChoices() {
    if (this._choices) return this._choices;
    const cfg = KIND_CONFIG[this.kind];
    const docs = [];
    const seen = new Set();
    const choiceFields = this.kind === "feat" || this.kind === "flaw"
      ? WIZARD_FEAT_INDEX_FIELDS
      : this.kind === "class"
        ? WIZARD_CLASS_INDEX_FIELDS
        : this.kind === "spell"
          ? WIZARD_SPELL_INDEX_FIELDS
          : this.kind === "feature" || this.kind === "domain"
            ? WIZARD_FEATURE_INDEX_FIELDS
            : [];
    for (const itemType of cfg.itemTypes) {
      const packDocs = this.kind === "gear"
        ? await getCompendiumItemDocuments(game.packs, {
          itemType,
          preferredIds: cfg.preferredIds,
        })
        : await getCompendiumItemChoiceDocs(game.packs, {
          itemType,
          preferredIds: cfg.preferredIds,
          fields: choiceFields,
        });
      const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === itemType);
      for (const doc of [...packDocs, ...worldDocs]) {
        const key = `${doc.type}:${String(doc.name || "").trim().toLowerCase()}`;
        if (!doc?.name || seen.has(key)) continue;
        if (this.kind === "feat" && isFlawItem(doc)) continue;
        if (this.kind === "flaw" && !isFlawItem(doc)) continue;
        if (this.kind === "feature" && isDomainItem(doc)) continue;
        if (this.kind === "domain" && !isDomainItem(doc)) continue;
        seen.add(key);
        docs.push(doc);
      }
    }
    if (this.kind === "gear") {
      const classDocs = await getCompendiumItemDocuments(game.packs, { itemType: "class", preferredIds: ["cts-dnd-35.srd-classes"] });
      const weaponDocs = docs.filter((doc) => doc.type === "weapon");
      const rows = docs.map((doc) => ({ name: doc.name, type: doc.type, uuid: doc.uuid }));
      appendMissingClassWeapons(
        rows,
        classDocs.map((doc) => doc.system?.description || ""),
        weaponDocs
      );
      for (const row of rows) {
        if (!row.generated || seen.has(`weapon:${String(row.name || "").trim().toLowerCase()}`)) continue;
        seen.add(`weapon:${String(row.name || "").trim().toLowerCase()}`);
        docs.push({ uuid: row.uuid, name: row.name, type: "weapon", system: {} });
      }
    }
    const allFeatNames = docs.filter((doc) => doc.type === "feat").map((doc) => doc.name);
    this._choices = docs
      .map((doc) => {
        const check = evaluateActorItemRequirements(doc, this.actor, { allFeatNames });
        return {
          uuid: doc.uuid,
          name: doc.name,
          type: doc.type,
          ok: check.ok,
          reason: (check.reasons || []).join("; "),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return this._choices;
  }

  async getData() {
    const choices = await this._loadChoices();
    const q = this.search.trim().toLowerCase();
    const visible = choices.filter((row) => {
      if (!this.showUnavailable && !row.ok) return false;
      if (q && !row.name.toLowerCase().includes(q)) return false;
      return true;
    });
    const active = visible.find((row) => row.uuid === this.activeUuid) || visible[0] || null;
    if (active) this.activeUuid = active.uuid;
    return {
      kindLabel: KIND_CONFIG[this.kind]?.label || "Item",
      search: this.search,
      showUnavailable: this.showUnavailable,
      choices: visible,
      active,
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find(".cts-add-item-search").on("input", (ev) => {
      this.search = String(ev.currentTarget.value || "");
      this.render(false);
    });
    html.find(".cts-add-item-show-all").change((ev) => {
      this.showUnavailable = Boolean(ev.currentTarget.checked);
      this.render(false);
    });
    html.find(".cts-add-item-choice").click((ev) => {
      ev.preventDefault();
      this.activeUuid = ev.currentTarget.dataset.uuid || "";
      this.render(false);
    });
    html.find(".cts-add-item-confirm").click(async (ev) => {
      ev.preventDefault();
      await this._addActive();
    });
  }

  async _addActive() {
    if (!this.actor?.isOwner || !canGmOverrideRequirements()) return;
    const uuid = this.activeUuid;
    if (!uuid) return;
    if (isGeneratedWeaponUuid(uuid)) {
      const key = generatedWeaponKey(uuid);
      const weaponDocs = await getCompendiumItemDocuments(game.packs, {
        itemType: "weapon",
        preferredIds: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
      });
      const data = buildClassWeaponItem({ name: key, key, masterwork: true, equivalent: "" }, weaponDocs, this.actor.system?.traits?.size || "med");
      await this.actor.createEmbeddedDocuments("Item", [data]);
      this.close();
      return;
    }
    const doc = await fromUuid(uuid);
    if (!doc) {
      ui.notifications?.warn("That item could not be loaded.");
      return;
    }
    const check = evaluateActorItemRequirements(doc, this.actor);
    if (!check.ok) {
      const allowed = await confirmGmOverride(doc.name, check.reasons || []);
      if (!allowed) return;
    }
    await addItemToActor(this.actor, doc);
    this.close();
  }
}

export async function addItemToActor(actor, doc) {
  if (!actor || !doc) return null;
  const itemData = doc.toObject();
  delete itemData._id;

  if (doc.type === "class") {
    const key = String(doc.name || "").trim().toLowerCase();
    const existing = actor.items.find((item) => item.type === "class" && String(item.name || "").trim().toLowerCase() === key);
    if (existing) {
      const next = Math.max(0, Math.floor(Number(existing.system?.level) || 0)) + 1;
      await existing.update({ "system.level": next });
      ui.notifications?.info(`${existing.name} is now level ${next}.`);
      return existing;
    }
    itemData.system ??= {};
    itemData.system.level = Math.max(1, Math.floor(Number(itemData.system.level) || 0) || 1);
  }

  if (doc.type === "spell" || doc.type === "feature") {
    const exists = actor.items.some(
      (item) => item.type === doc.type && String(item.name || "").trim().toLowerCase() === String(doc.name || "").trim().toLowerCase()
    );
    if (exists) {
      ui.notifications?.warn(`${doc.name} is already on this character.`);
      return null;
    }
  }

  if (doc.type === "feat") {
    const incoming = String(doc.name || "").trim().toLowerCase();
    const ownedSame = actor.items.filter(
      (item) => item.type === "feat" && baseFeatName(item.name).toLowerCase() === baseFeatName(incoming).toLowerCase()
    );
    const blocked = isRepeatableChoiceFeat(doc.name)
      ? ownedSame.some((item) => !featChoiceValue(item))
      : ownedSame.length > 0;
    if (blocked) {
      ui.notifications?.warn(`${doc.name} is already on this character.`);
      return null;
    }
  }

  if (doc.type === "template") {
    itemData.system ??= {};
    itemData.system.applied = false;
    itemData.system.snapshot = null;
  }

  const stacked = findStackableTargetItem(actor.items, itemData);
  if (stacked) {
    const addQty = Math.max(1, Math.floor(Number(itemData.system?.quantity) || 1));
    const curQty = Math.max(0, Math.floor(Number(stacked.system?.quantity) || 0));
    await stacked.update({ "system.quantity": curQty + addQty });
    ui.notifications?.info(`Added ${doc.name}.`);
    return stacked;
  }

  const created = await actor.createEmbeddedDocuments("Item", [itemData]);
  const embedded = created?.[0] ?? null;
  if (embedded?.type === "template") {
    await promptApplyTemplate(actor, embedded);
  } else if (embedded) {
    ui.notifications?.info(`Added ${embedded.name}.`);
  }
  return embedded;
}
