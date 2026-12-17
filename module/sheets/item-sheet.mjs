/**
 * CTS DND 3.5 — Item Sheet
 * Extends ItemSheet to display item data.
 */

import { CTSDND35ActorSheet } from "./actor-sheet.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import {
  DEFAULT_SPELL_CLASS_SUGGESTIONS,
  formatSpellClassLevelEntries,
  getSpellClassLevelEntries,
  normalizeCustomClassSpells,
  upsertSpellLevelInDescription,
} from "../helpers/spell-list.mjs";
import { propagateFactionSnapshotToAllActors } from "../utils/faction-propagation.mjs";

export class CTSDND35ItemSheet extends foundry.appv1.sheets.ItemSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "sheet", "item"],
      width: 520,
      height: 520,
      dragDrop: [{ dropSelector: ".cts-class-spell-dropzone" }],
      tabs: [
        {
          navSelector: ".sheet-tabs",
          contentSelector: ".sheet-body",
          initial: "description",
        },
      ],
    });
  }

  /** @override */
  get template() {
    return `systems/cts-dnd-35/templates/item/item-${this.item.type}-sheet.hbs`;
  }

  /* -------------------------------------------- */

  /** @override */
  async getData() {
    const context = await super.getData();

    const itemData = this.document.toObject();
    context.system = this.item.system;
    context.flags = itemData.flags;
    context.appliedProgression = this.item.system.appliedProgression || null;
    context.derived = this.item.system.derived || null;

    // Enrich description HTML
    context.enrichedDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      context.system.description || "",
      { async: true }
    );

    context.config = CTSDND35;

    if (this.item.type === "spell") {
      context.spellClassEntries = getSpellClassLevelEntries(this.item).map((entry, index) => ({
        ...entry,
        index,
      }));
      context.availableClassNames = await this._getAvailableClassNames();
    } else if (this.item.type === "class") {
      context.customClassSpells = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells).map(
        (entry, index) => ({ ...entry, index })
      );
      context.availableClassNames = await this._getAvailableClassNames();
      context.availableSpellNames = await this._getAvailableSpellNames();
    }

    return context;
  }

  /* -------------------------------------------- */

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.on("click", ".cts-faction-refresh-actor-sheets", this._onFactionRefreshActorSheets.bind(this));
    html.on("click", ".cts-class-spell-open", this._onClassSpellOpen.bind(this));

    // Everything below here is only for editable sheets
    if (!this.isEditable) return;

    if (this.item.type === "spell") {
      html.on("click", ".cts-spell-class-add", this._onSpellClassAdd.bind(this));
      html.on("click", ".cts-spell-class-remove", this._onSpellClassRemove.bind(this));
      html.on("change", ".cts-spell-class-entry-level", this._onSpellClassLevelChange.bind(this));
      html.on("keydown", ".cts-spell-class-name, .cts-spell-class-level", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          this._onSpellClassAdd(ev);
        }
      });
    } else if (this.item.type === "class") {
      html.on("click", ".cts-class-spell-add", this._onClassSpellAdd.bind(this));
      html.on("click", ".cts-class-spell-remove", this._onClassSpellRemove.bind(this));
      html.on("change", ".cts-class-spell-entry-level", this._onClassSpellLevelChange.bind(this));
      html.on("keydown", ".cts-class-spell-name, .cts-class-spell-level", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          this._onClassSpellAdd(ev);
        }
      });
    }
  }

  /** @override */
  _canDragDrop() {
    return this.isEditable && this.item.type === "class";
  }

  /** @override */
  async _onDrop(event) {
    if (!this.isEditable || this.item.type !== "class") return super._onDrop?.(event);
    const TextEditorImpl = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const data = TextEditorImpl?.getDragEventData?.(event);
    if (!data || data.type !== "Item" || !data.uuid) return;
    const doc = await fromUuid(data.uuid);
    if (!doc || doc.documentName !== "Item" || doc.type !== "spell") {
      ui.notifications?.warn("Only spell items can be dropped onto a class spell list.");
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    await this._flushPendingForm();
    const level = Math.min(9, Math.max(0, Math.floor(Number(doc.system?.spellLevel) || 0)));
    const next = normalizeCustomClassSpells([
      ...normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells),
      { name: doc.name, level, uuid: doc.uuid },
    ]);
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _flushPendingForm() {
    if (typeof this.submit !== "function") return;
    try {
      await this.submit({ preventClose: true, preventRender: true });
    } catch {
      // Ignore transient form validation issues; explicit update below will still run.
    }
  }

  async _getAvailableClassNames() {
    const names = new Map();
    const add = (value) => {
      const cleaned = String(value || "").replace(/\s+/g, " ").trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (!names.has(key)) names.set(key, cleaned);
    };
    for (const label of DEFAULT_SPELL_CLASS_SUGGESTIONS) add(label);
    for (const item of game.items ?? []) {
      if (item.type === "class") add(item.name);
    }
    const pack = game.packs?.get("cts-dnd-35.srd-classes");
    if (pack) {
      const index = await pack.getIndex();
      for (const entry of index) add(entry.name);
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
  }

  async _getAvailableSpellNames() {
    const names = new Map();
    const add = (value) => {
      const cleaned = String(value || "").replace(/\s+/g, " ").trim();
      if (!cleaned) return;
      const key = cleaned.toLowerCase();
      if (!names.has(key)) names.set(key, cleaned);
    };
    for (const item of game.items ?? []) {
      if (item.type === "spell") add(item.name);
    }
    const pack = game.packs?.get("cts-dnd-35.srd-spells");
    if (pack) {
      const index = await pack.getIndex();
      for (const entry of index) add(entry.name);
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b));
  }

  async _findSpellUuidByName(name) {
    const target = String(name || "").trim().toLowerCase();
    if (!target) return "";
    const worldHit = (game.items ?? []).find(
      (item) => item.type === "spell" && String(item.name || "").trim().toLowerCase() === target
    );
    if (worldHit) return worldHit.uuid;
    const pack = game.packs?.get("cts-dnd-35.srd-spells");
    if (pack) {
      const index = await pack.getIndex();
      const packHit = index.find((entry) => String(entry.name || "").trim().toLowerCase() === target);
      if (packHit) return packHit.uuid || `Compendium.${pack.collection}.Item.${packHit._id}`;
    }
    return "";
  }

  async _saveSpellClassEntries(entries) {
    const formatted = formatSpellClassLevelEntries(entries);
    const currentDesc = typeof this.item.system?.description === "string"
      ? this.item.system.description
      : String(this.item.system?.description?.value ?? "");
    const nextDesc = upsertSpellLevelInDescription(currentDesc, entries);
    await this.item.update({
      "system.classLevels": formatted,
      "system.description": nextDesc,
    });
  }

  async _onSpellClassAdd(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "spell") return;
    const root = this.element;
    const label = String(root?.find?.(".cts-spell-class-name")?.val() ?? "").replace(/\s+/g, " ").trim();
    if (!label) return;
    const rawLevel = root?.find?.(".cts-spell-class-level")?.val();
    const level = Math.min(9, Math.max(0, Math.floor(Number(rawLevel) || 0)));
    await this._flushPendingForm();
    const entries = getSpellClassLevelEntries(this.item);
    const idx = entries.findIndex((e) => e.label.toLowerCase() === label.toLowerCase());
    if (idx >= 0) entries[idx] = { label, level };
    else entries.push({ label, level });
    await this._saveSpellClassEntries(entries);
  }

  async _onSpellClassRemove(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "spell") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    await this._flushPendingForm();
    const entries = getSpellClassLevelEntries(this.item).filter((_, i) => i !== index);
    await this._saveSpellClassEntries(entries);
  }

  async _onSpellClassLevelChange(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "spell") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(event.currentTarget?.value) || 0)));
    await this._flushPendingForm();
    const entries = getSpellClassLevelEntries(this.item);
    if (!entries[index]) return;
    entries[index] = { ...entries[index], level };
    await this._saveSpellClassEntries(entries);
  }

  async _onClassSpellAdd(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "class") return;
    const root = this.element;
    const name = String(root?.find?.(".cts-class-spell-name")?.val() ?? "").replace(/\s+/g, " ").trim();
    if (!name) return;
    const rawLevel = root?.find?.(".cts-class-spell-level")?.val();
    const level = Math.min(9, Math.max(0, Math.floor(Number(rawLevel) || 0)));
    await this._flushPendingForm();
    const uuid = await this._findSpellUuidByName(name);
    const current = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells);
    const next = normalizeCustomClassSpells([...current, { name, level, uuid }]);
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _onClassSpellRemove(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "class") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    await this._flushPendingForm();
    const current = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells);
    const next = current.filter((_, i) => i !== index);
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _onClassSpellLevelChange(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "class") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(event.currentTarget?.value) || 0)));
    await this._flushPendingForm();
    const current = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells);
    if (!current[index]) return;
    current[index] = { ...current[index], level };
    const next = normalizeCustomClassSpells(current);
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _onClassSpellOpen(event) {
    event.preventDefault();
    const uuid = event.currentTarget?.dataset?.uuid;
    if (!uuid) return;
    const doc = await fromUuid(uuid);
    doc?.sheet?.render(true);
  }

  /** Merge open sheet inputs into a plain snapshot (Gear % / name may be unsaved). */
  _mergeFactionSnapshotFromSheet() {
    const doc = this.item;
    const snap = {
      name: doc.name,
      img: doc.img,
      system: foundry.utils.deepClone(doc.system ?? {}),
    };
    const root = this.element;
    if (!root?.find) return snap;
    const nameInput = root.find('input[name="name"]');
    if (nameInput.length) {
      const v = nameInput.val();
      if (v !== undefined && v !== null) snap.name = String(v);
    }
    const gearInput = root.find('input[name="system.gearPct"]');
    if (gearInput.length) {
      const raw = gearInput.val();
      const n = raw === "" || raw === undefined ? 0 : Number(raw);
      if (!Number.isNaN(n)) snap.system.gearPct = n;
    }
    return snap;
  }

  /**
   * Persist this faction, push matching copies on every world actor, sync group strings, redraw open CTS sheets.
   */
  async _onFactionRefreshActorSheets(event) {
    event.preventDefault();
    if (this.item.type !== "faction") return;
    if (!game.user?.isGM) {
      ui.notifications?.warn(game.i18n.localize("CTSDND35.FactionRefreshNeedsGM"));
      return;
    }

    const snapshot = this._mergeFactionSnapshotFromSheet();
    const { embeddedUpdated } = await propagateFactionSnapshotToAllActors(this.item, snapshot);

    // Let embedded collections + hooks settle before actor sheets read getData (avoids needing a second click).
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });

    let sheetsRedrawn = 0;
    for (const actor of game.actors ?? []) {
      const sheet = actor.sheet;
      if (!sheet?.rendered) continue;
      const isOurs =
        sheet instanceof CTSDND35ActorSheet || sheet.constructor?.name === "CTSDND35ActorSheet";
      if (!isOurs) continue;
      await sheet.render(false);
      sheetsRedrawn++;
    }

    const actorsTotal = game.actors?.size ?? 0;
    ui.notifications?.info(
      game.i18n.format("CTSDND35.FactionRefreshSheetsDone", {
        embeddedUpdated,
        actorsTotal,
        sheetsRedrawn,
      })
    );
  }
}
