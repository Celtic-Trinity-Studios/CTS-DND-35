/**
 * CTS 3.5e SRD — Object & Item Wizard
 * Guided multi-step wizard for creating (from blank or template) or editing
 * any Foundry Item document type in the system, styled like CharacterWizard.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { getCompendiumItemIndex } from "../helpers/compendium-packs.mjs";
import {
  DEFAULT_SPELL_CLASS_SUGGESTIONS,
  normalizeCustomClassSpells,
} from "../helpers/spell-list.mjs";
import {
  ITEM_WIZARD_TYPES,
  buildItemPayload,
  buildReviewSections,
  createBlankDraft,
  getItemTypeDef,
  getWizardSteps,
  hydrateDraftFromItem,
  isValidItemType,
  resizeWeaponStats,
  weaponDamageFormula,
  stripHtmlToSnippet,
  validateDraft,
} from "../helpers/item-wizard-data.mjs";
import { findBaseWeapon } from "../helpers/weapon-size-sync.mjs";

const BaseApplication = foundry?.appv1?.api?.Application ?? globalThis.Application;

/** Active edit-mode instances keyed by item UUID so clicking Wizard focuses instead of duplicating. */
const _openByUuid = new Map();

function setByPath(obj, path, value) {
  if (typeof foundry?.utils?.setProperty === "function") {
    foundry.utils.setProperty(obj, path, value);
    return;
  }
  const parts = String(path).split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

const WEAPON_FLAG_DEFS = [
  { key: "proficient", label: "Proficient", hint: "Uncheck for −4 attack penalty" },
  { key: "masterwork", label: "Masterwork", hint: "+1 attack, no damage" },
  { key: "magic", label: "Counts as Magic", hint: "Bypasses DR/magic" },
  { key: "keen", label: "Keen", hint: "Doubles threat range" },
  { key: "finesse", label: "Finesse", hint: "Use Dex if better" },
  { key: "twoHanded", label: "Two-Handed", hint: "Str ×1.5 damage" },
  { key: "offHand", label: "Off-Hand", hint: "½ Str, single attack" },
  { key: "secondary", label: "Secondary Natural", hint: "−5 attack, ½ Str" },
  { key: "double", label: "Double Weapon", hint: "Two-ended weapon" },
  { key: "returning", label: "Returning", hint: "Returns when thrown" },
  { key: "nonlethal", label: "Nonlethal", hint: "Deals nonlethal damage" },
  { key: "consumeAmmo", label: "Consume Ammo", hint: "Spend 1 qty per roll" },
];

const BUFF_MOD_DEFS = [
  { key: "ac", label: "AC Misc" },
  { key: "dodge", label: "Dodge" },
  { key: "deflection", label: "Deflection" },
  { key: "fort", label: "Fortitude" },
  { key: "ref", label: "Reflex" },
  { key: "will", label: "Will" },
  { key: "init", label: "Initiative" },
  { key: "bab", label: "BAB" },
  { key: "grapple", label: "Grapple" },
  { key: "landSpeed", label: "Land Speed" },
  { key: "allSkills", label: "All Skills" },
];

export class ItemWizard extends BaseApplication {
  /**
   * @param {object} [options]
   * @param {Item} [options.item]       Existing item to edit (switches wizard to Edit mode).
   * @param {Actor} [options.actor]     Optional owning actor to create the new item on.
   * @param {string} [options.type]     Optional initial item type (create mode).
   * @param {string} [options.folder]   Optional initial folder ID (world items).
   */
  constructor(options = {}) {
    super(options);
    this.existingItem = options.item ?? null;
    this.isEdit = Boolean(this.existingItem);
    this.targetActor = options.actor ?? this.existingItem?.actor ?? null;

    const initialType = isValidItemType(options.type) ? options.type : "weapon";
    const initialFolder = options.folder ?? "";

    const draft = this.isEdit
      ? hydrateDraftFromItem(this.existingItem.toObject())
      : createBlankDraft(initialType, { folder: initialFolder });
    if (!this.isEdit && initialType === "feat" && options.featType && draft?.system) {
      draft.system.featType = String(options.featType);
    }

    this.initialFeatType = !this.isEdit && initialType === "feat" && options.featType ? String(options.featType) : "";
    this._classNameCache = null;
    this._spellNameCache = null;

    this.state = {
      stepId: this.isEdit ? "identity" : "type",
      draft,
      showDescPreview: false,
      saving: false,
    };
  }

  /**
   * Open the Item Wizard, focusing an existing window if already editing the same item.
   */
  static open(options = {}) {
    const uuid = options.item?.uuid;
    if (uuid && _openByUuid.has(uuid)) {
      const existing = _openByUuid.get(uuid);
      if (existing?.rendered) {
        existing.bringToFront?.();
        existing.bringToTop?.();
        return existing;
      }
      _openByUuid.delete(uuid);
    }
    const app = new ItemWizard(options);
    if (uuid) _openByUuid.set(uuid, app);
    app.render(true);
    return app;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-item-wizard",
      classes: ["cts-dnd-35", "wizard", "cts-item-wizard"],
      template: "systems/cts-dnd-35/templates/apps/item-wizard.hbs",
      width: 1080,
      height: 820,
      title: "Object & Item Wizard",
      resizable: true,
      scrollY: [".cts-iw-body", ".cts-iw-sidebar", ".wizard-scroll-list", ".window-content"],
    });
  }

  /** @override */
  get id() {
    if (this.existingItem) {
      return `cts-item-wizard-${String(this.existingItem.uuid || this.existingItem.id).replaceAll(".", "-")}`;
    }
    this._createInstanceId ??= foundry.utils.randomID();
    return `cts-item-wizard-create-${this._createInstanceId}`;
  }

  /** @override */
  get title() {
    if (this.isEdit) {
      return `Edit in Wizard — ${this.existingItem.name || "Item"}`;
    }
    if (this.targetActor) {
      return `Item Wizard — Add to ${this.targetActor.name}`;
    }
    return "Object & Item Wizard";
  }

  /** @override */
  async close(options) {
    if (this.existingItem?.uuid) _openByUuid.delete(this.existingItem.uuid);
    return super.close(options);
  }

  /* -------------------------------------------- */
  /*  Data loading helpers                        */
  /* -------------------------------------------- */

  async _enrichHtml(html) {
    const TextEditorImpl = foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    if (!TextEditorImpl?.enrichHTML) return String(html ?? "");
    try {
      return await TextEditorImpl.enrichHTML(String(html ?? ""), { async: true });
    } catch {
      return String(html ?? "");
    }
  }

  async _getAvailableClassNames() {
    if (this._classNameCache) return this._classNameCache;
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
    for (const { entry } of await getCompendiumItemIndex(game.packs, {
      itemType: "class",
      preferredIds: ["cts-dnd-35.srd-classes"],
    })) {
      add(entry.name);
    }
    this._classNameCache = Array.from(names.values()).sort((a, b) => a.localeCompare(b));
    return this._classNameCache;
  }

  async _getAvailableSpellNames() {
    if (this._spellNameCache) return this._spellNameCache;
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
    for (const { entry } of await getCompendiumItemIndex(game.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
    })) {
      add(entry.name);
    }
    this._spellNameCache = Array.from(names.values()).sort((a, b) => a.localeCompare(b));
    return this._spellNameCache;
  }

  async _findSpellUuidByName(name) {
    const target = String(name || "").trim().toLowerCase();
    if (!target) return "";
    const worldHit = (game.items ?? []).find(
      (item) => item.type === "spell" && String(item.name || "").trim().toLowerCase() === target
    );
    if (worldHit) return worldHit.uuid;
    const rows = await getCompendiumItemIndex(game.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
    });
    const packHit = rows.find(({ entry }) => String(entry.name || "").trim().toLowerCase() === target);
    if (packHit) return packHit.uuid;
    return "";
  }

  _getItemFolders() {
    if (this.targetActor) return [];
    return Array.from(game.folders ?? [])
      .filter((f) => f.type === "Item")
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }))
      .map((f) => ({ id: f.id, name: f.name, selected: this.state.draft.folder === f.id }));
  }

  /* -------------------------------------------- */
  /*  Render context                              */
  /* -------------------------------------------- */

  /** @override */
  async getData() {
    await this._prepareWeaponStats();
    const context = (await super.getData?.()) ?? {};
    const draft = this.state.draft;
    const typeDef = getItemTypeDef(draft.type);
    const steps = getWizardSteps(draft.type, { isEdit: this.isEdit });

    // Ensure current stepId is still valid after switching item type
    if (!steps.some((s) => s.id === this.state.stepId)) {
      this.state.stepId = steps[0].id;
    }

    const currentIdx = steps.findIndex((s) => s.id === this.state.stepId);
    const stepId = this.state.stepId;

    const folders = this._getItemFolders();
    const folderName = folders.find((f) => f.id === draft.folder)?.name || "";

    const summaryChips = [
      {
        stepId: this.isEdit ? "identity" : "type",
        label: "Type",
        value: typeDef.label,
        active: stepId === "type",
      },
      {
        stepId: "identity",
        label: "Name",
        value: draft.name?.trim() || "—",
        active: stepId === "identity",
        chipKey: "name",
      },
    ];
    if (typeDef.physical) {
      summaryChips.push({
        stepId: "identity",
        label: "Price",
        value: `${Number(draft.system.price) || 0} gp`,
        active: false,
        chipKey: "price",
      });
    }
    summaryChips.push({
      stepId: "details",
      label: "Details",
      value: this._quickDetailSummary(draft),
      active: stepId === "details",
      chipKey: "details",
    });
    if (typeDef.hasExtras) {
      summaryChips.push({
        stepId: "extras",
        label: typeDef.extrasLabel || "Properties",
        value: this._quickExtrasSummary(draft),
        active: stepId === "extras",
      });
    }
    summaryChips.push({
      stepId: "description",
      label: "Description",
      value: stripHtmlToSnippet(draft.system.description, 18) || "Empty",
      active: stepId === "description",
    });

    // Step-specific data
    let availableClassNames = [];
    let availableSpellNames = [];
    if (stepId === "extras" && draft.type === "spell") {
      availableClassNames = await this._getAvailableClassNames();
    } else if (stepId === "details" && draft.type === "class") {
      availableClassNames = await this._getAvailableClassNames();
    } else if (stepId === "extras" && draft.type === "class") {
      availableSpellNames = await this._getAvailableSpellNames();
    }

    let enrichedDescriptionPreview = "";
    if ((stepId === "description" && this.state.showDescPreview) || stepId === "review") {
      enrichedDescriptionPreview = await this._enrichHtml(draft.system.description);
    }

    const validation = validateDraft(draft);
    const reviewSections =
      stepId === "review"
        ? buildReviewSections(draft, {
            folderName,
            actorName: this.targetActor?.name || "",
          })
        : [];

    const weaponFlags =
      draft.type === "weapon"
        ? WEAPON_FLAG_DEFS.map((f) => ({
            ...f,
            checked: Boolean(draft.system[f.key]),
          }))
        : [];

    const buffMods =
      draft.type === "buff"
        ? BUFF_MOD_DEFS.map((m) => ({
            ...m,
            value: draft.system.modifiers?.[m.key] ?? 0,
          }))
        : [];

    return {
      ...context,
      config: CTSDND35,
      isEdit: this.isEdit,
      targetActor: this.targetActor,
      showFolderPicker: !this.targetActor,
      folders,
      draft,
      system: draft.system,
      typeDef,
      allTypes: ITEM_WIZARD_TYPES.map((t) => ({
        ...t,
        selected: t.key === draft.type,
      })),
      steps: steps.map((s) => ({ ...s, active: s.id === stepId })),
      summaryChips,
      stepId,
      isTypeStep: stepId === "type",
      isIdentityStep: stepId === "identity",
      isDetailsStep: stepId === "details",
      isExtrasStep: stepId === "extras",
      isDescriptionStep: stepId === "description",
      isReviewStep: stepId === "review",
      canGoBack: currentIdx > 0,
      canGoNext: currentIdx < steps.length - 1,
      nextStepLabel: steps[currentIdx + 1]?.label || "",
      prevStepLabel: steps[currentIdx - 1]?.label || "",
      weaponFlags,
      buffMods,
      spellClassEntries: (draft.spellClassEntries ?? []).map((e, index) => ({ ...e, index })),
      customClassSpells: (draft.customClassSpells ?? []).map((e, index) => ({ ...e, index })),
      availableClassNames,
      availableSpellNames,
      showDescPreview: this.state.showDescPreview,
      enrichedDescriptionPreview,
      validation,
      reviewSections,
      saving: this.state.saving,
    };
  }

  _quickDetailSummary(draft) {
    const s = draft.system ?? {};
    switch (draft.type) {
      case "weapon":
        return `${s.damageFormula || "—"} (${s.weaponSubtype || "melee"})`;
      case "armor":
        return `+${Number(s.acBonus) || 0} AC (${s.armorType || "light"})`;
      case "spell":
        return `Lv ${Number(s.spellLevel) || 0}${s.school ? ` ${s.school}` : ""}`;
      case "feat":
        return s.featType || "General";
      case "feature":
        return s.featureType || "class";
      case "class":
        return `${s.hitDie || "d8"} · ${s.bab || "med"} BAB`;
      case "race":
        return `${s.size || "med"} · ${s.speed ?? 30} ft`;
      case "template":
        return [s.templateKind || "inherited", s.creatureType, s.crAdjustment ? `CR ${s.crAdjustment}` : ""].filter(Boolean).join(" · ");
      case "buff":
        return s.active ? "Active" : "Inactive";
      case "attack":
        return `${s.damageFormula || "—"} (${s.weaponSubtype || "melee"})`;
      case "skill":
        return `${s.ability ? String(s.ability).toUpperCase() : "None"}${s.trainedOnly ? " · trained only" : ""}`;
      case "faction": {
        const pct = Number(s.gearPct) || 0;
        return `${pct >= 0 ? "+" : ""}${pct}%`;
      }
      case "equipment":
        return s.slot || "Gear";
      case "consumable":
        return `Qty ${Number(s.quantity) || 1}`;
      default:
        return "—";
    }
  }

  _quickExtrasSummary(draft) {
    if (draft.type === "weapon") {
      const count = WEAPON_FLAG_DEFS.filter((f) => Boolean(draft.system[f.key]) && f.key !== "proficient").length;
      return count ? `${count} active` : "Standard";
    }
    if (draft.type === "spell") {
      const n = (draft.spellClassEntries ?? []).length;
      return n ? `${n} class${n === 1 ? "" : "es"}` : "None";
    }
    if (draft.type === "class") {
      const n = (draft.customClassSpells ?? []).length;
      return n ? `${n} spell${n === 1 ? "" : "s"}` : "None";
    }
    return "—";
  }

  /* -------------------------------------------- */
  /*  Navigation                                  */
  /* -------------------------------------------- */

  _goToStep(stepId) {
    const steps = getWizardSteps(this.state.draft.type, { isEdit: this.isEdit });
    if (!steps.some((s) => s.id === stepId)) return;
    this.state.stepId = stepId;
    this.render(false);
  }

  _stepBy(delta) {
    const steps = getWizardSteps(this.state.draft.type, { isEdit: this.isEdit });
    const idx = steps.findIndex((s) => s.id === this.state.stepId);
    const next = steps[idx + delta];
    if (next) {
      this.state.stepId = next.id;
      this.render(false);
    }
  }

  /* -------------------------------------------- */
  /*  Listeners                                   */
  /* -------------------------------------------- */

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    // Step navigation (left pills, top chips, and inline jump buttons)
    html.on("click", "[data-step-id]", (ev) => {
      ev.preventDefault();
      const target = ev.currentTarget.dataset.stepId;
      if (target) this._goToStep(target);
    });

    html.on("click", ".cts-iw-prev", (ev) => {
      ev.preventDefault();
      this._stepBy(-1);
    });

    html.on("click", ".cts-iw-next", (ev) => {
      ev.preventDefault();
      this._stepBy(1);
    });

    html.on("click", ".cts-iw-cancel", (ev) => {
      ev.preventDefault();
      this.close();
    });

    // Step 1: Type selection
    html.on("click", ".cts-iw-type-choice", (ev) => {
      ev.preventDefault();
      if (this.isEdit) return;
      const typeKey = ev.currentTarget.dataset.typeKey;
      if (!isValidItemType(typeKey)) return;
      if (this.state.draft.type !== typeKey) {
        const folder = this.state.draft.folder;
        this.state.draft = createBlankDraft(typeKey, { folder });
      }
      this.render(false);
    });

    html.on("dblclick", ".cts-iw-type-choice", (ev) => {
      ev.preventDefault();
      if (!this.isEdit) this._goToStep("identity");
    });

    // Icon picker
    html.on("click", ".cts-iw-pick-icon", (ev) => {
      ev.preventDefault();
      const FilePickerImpl = foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
      if (!FilePickerImpl) return;
      const fp = new FilePickerImpl({
        type: "image",
        current: this.state.draft.img || "",
        callback: (path) => {
          this.state.draft.img = path;
          this.render(false);
        },
      });
      fp.render(true);
    });

    // Live field binding (no full re-render on keystroke)
    html.on("input change", "[data-draft-path]", (ev) => {
      const el = ev.currentTarget;
      const path = el.dataset.draftPath;
      const dtype = el.dataset.dtype || "string";
      if (!path) return;

      let val;
      if (el.type === "checkbox") {
        val = el.checked;
      } else if (dtype === "number") {
        val = el.value === "" ? 0 : Number(el.value);
        if (!Number.isFinite(val)) val = 0;
      } else if (dtype === "nullable-number") {
        val = el.value === "" ? null : Number(el.value);
        if (val !== null && !Number.isFinite(val)) val = null;
      } else if (dtype === "boolean") {
        val = el.value === "true";
      } else {
        val = el.value;
      }

      setByPath(this.state.draft, path, val);
      if (path === "system.weaponSize" && this.state.draft.type === "weapon") {
        this._applyWeaponSize(val);
        this.render(false);
        return;
      }
      this._syncLiveChips(html);

      if (path === "img") {
        html.find(".cts-iw-icon-preview").attr("src", val || getItemTypeDef(this.state.draft.type).defaultImg);
      }
    });

    // Toggle pill checkboxes (weapon flags)
    html.on("click", ".cts-iw-flag-pill", (ev) => {
      ev.preventDefault();
      const key = ev.currentTarget.dataset.flagKey;
      if (!key) return;
      const cur = Boolean(this.state.draft.system[key]);
      this.state.draft.system[key] = !cur;
      this.render(false);
    });

    // Spell class list editor
    html.on("click", ".cts-iw-spell-class-add", (ev) => {
      ev.preventDefault();
      const nameEl = html.find(".cts-iw-spell-class-name")[0];
      const levelEl = html.find(".cts-iw-spell-class-level")[0];
      const label = String(nameEl?.value ?? "").replace(/\s+/g, " ").trim();
      if (!label) return;
      const level = Math.min(9, Math.max(0, Math.floor(Number(levelEl?.value) || 0)));
      const entries = [...(this.state.draft.spellClassEntries ?? [])];
      const idx = entries.findIndex((e) => e.label.toLowerCase() === label.toLowerCase());
      if (idx >= 0) entries[idx] = { label, level };
      else entries.push({ label, level });
      this.state.draft.spellClassEntries = entries;
      this.render(false);
    });

    html.on("click", ".cts-iw-spell-class-remove", (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      if (!Number.isInteger(idx)) return;
      this.state.draft.spellClassEntries = (this.state.draft.spellClassEntries ?? []).filter((_, i) => i !== idx);
      this.render(false);
    });

    html.on("change", ".cts-iw-spell-class-entry-level", (ev) => {
      const idx = Number(ev.currentTarget.dataset.index);
      const level = Math.min(9, Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0)));
      const entries = [...(this.state.draft.spellClassEntries ?? [])];
      if (!entries[idx]) return;
      entries[idx] = { ...entries[idx], level };
      this.state.draft.spellClassEntries = entries;
    });

    // Class custom spell editor
    html.on("click", ".cts-iw-class-spell-add", async (ev) => {
      ev.preventDefault();
      const nameEl = html.find(".cts-iw-class-spell-name")[0];
      const levelEl = html.find(".cts-iw-class-spell-level")[0];
      const name = String(nameEl?.value ?? "").replace(/\s+/g, " ").trim();
      if (!name) return;
      const level = Math.min(9, Math.max(0, Math.floor(Number(levelEl?.value) || 0)));
      const uuid = await this._findSpellUuidByName(name);
      this.state.draft.customClassSpells = normalizeCustomClassSpells([
        ...(this.state.draft.customClassSpells ?? []),
        { name, level, uuid },
      ]);
      this.render(false);
    });

    html.on("click", ".cts-iw-class-spell-remove", (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      if (!Number.isInteger(idx)) return;
      this.state.draft.customClassSpells = (this.state.draft.customClassSpells ?? []).filter((_, i) => i !== idx);
      this.render(false);
    });

    // Description preview toggle
    html.on("click", ".cts-iw-toggle-desc-preview", (ev) => {
      ev.preventDefault();
      this.state.showDescPreview = !this.state.showDescPreview;
      this.render(false);
    });

    // Commit actions
    html.on("click", ".cts-iw-submit", (ev) => {
      ev.preventDefault();
      const mode = ev.currentTarget.dataset.submitMode || "close"; // close | open | another
      this._onSubmit(mode);
    });
  }

  /**
   * Fill blank weapon damage from the item or the matching weapon already in the game,
   * then scale that damage and weight to the weapon's current size.
   */
  async _prepareWeaponStats() {
    const draft = this.state.draft;
    if (draft?.type !== "weapon" || this._weaponStatsReady) return;
    this._weaponStatsReady = true;
    const system = draft.system ?? {};
    if (!String(system.damageFormula || "").trim()) {
      system.damageFormula = weaponDamageFormula({
        damageFormula: system.damageFormula,
        damage: draft.extraSystem?.damage,
      });
    }
    if (!String(system.damageFormula || "").trim()) {
      const catalog = await findBaseWeapon(draft.name);
      if (catalog) this._applyCatalogWeapon(catalog);
    }
    const weightBefore = Number(system.weight) || 0;
    const sizeBefore = String(system.damageSize || "med");
    if (system.weaponSize) this._applyWeaponSize(system.weaponSize, { fromCurrent: true });
    // A weapon already marked Large can still carry its Medium weight. Scale that
    // Medium weight, and leave a weight that was already customized.
    if (system.weaponSize && sizeBefore !== system.weaponSize && weightBefore && weightBefore !== this._catalogWeight) {
      system.weight = weightBefore;
    }
  }

  _applyCatalogWeapon(catalog) {
    const system = this.state.draft.system;
    const source = catalog.system ?? {};
    if (!String(system.damageFormula || "").trim()) {
      system.damageFormula = weaponDamageFormula(source);
      system.damageSize = String(source.damageSize || source.weaponSize || source.size || "med").trim() || "med";
    }
    if (!String(system.damageType || "").trim()) {
      system.damageType = String(source.damageType || source.damage?.parts?.[0]?.[1] || "");
    }
    this._catalogWeight = Number(source.weight) || 0;
    if (!Number(system.weight) && this._catalogWeight) system.weight = this._catalogWeight;
    if (!Number(system.price) && Number(source.price)) system.price = Number(source.price);
    const critRange = Number(source.critRange ?? source.critical?.range);
    const critMultiplier = Number(source.critMultiplier ?? source.critical?.multiplier);
    if (Number(system.critRange) === 20 && critRange && critRange !== 20) system.critRange = critRange;
    if (Number(system.critMultiplier) === 2 && critMultiplier && critMultiplier !== 2) system.critMultiplier = critMultiplier;
  }

  _applyWeaponSize(nextSize, { fromCurrent = false } = {}) {
    const system = this.state.draft.system;
    const resized = resizeWeaponStats(system, nextSize);
    system.weaponSize = resized.weaponSize;
    system.damageSize = resized.damageSize;
    if (resized.damageFormula) system.damageFormula = resized.damageFormula;
    if (fromCurrent || resized.weight !== Number(system.weight)) system.weight = resized.weight;
    const damageType = String(system.damageType || "");
    if (resized.damageFormula) {
      this.state.draft.extraSystem ??= {};
      this.state.draft.extraSystem.damage = {
        ...(this.state.draft.extraSystem.damage || {}),
        parts: [[resized.damageFormula, damageType]],
      };
    }
  }

  _syncLiveChips(html) {
    const draft = this.state.draft;
    html.find('[data-chip-key="name"] .wizard-summary-chip-value').text(draft.name?.trim() || "—");
    html.find('[data-chip-key="price"] .wizard-summary-chip-value').text(`${Number(draft.system.price) || 0} gp`);
    html.find('[data-chip-key="details"] .wizard-summary-chip-value').text(this._quickDetailSummary(draft));
  }

  async _onSubmit(mode) {
    if (this.state.saving) return;
    const check = validateDraft(this.state.draft);
    if (!check.valid) {
      ui.notifications?.warn(check.errors.join(" "));
      this.state.stepId = "identity";
      this.render(false);
      return;
    }

    this.state.saving = true;
    try {
      const payload = buildItemPayload(this.state.draft, {
        isEdit: this.isEdit,
        includeFolder: !this.targetActor,
      });

      let resultDoc = null;
      if (this.isEdit) {
        resultDoc = (await this.existingItem.update(payload)) ?? this.existingItem;
        ui.notifications?.info(`Updated ${payload.name}.`);
      } else if (this.targetActor) {
        const created = await this.targetActor.createEmbeddedDocuments("Item", [payload]);
        resultDoc = created?.[0] ?? null;
        ui.notifications?.info(`Added ${payload.name} to ${this.targetActor.name}.`);
      } else {
        resultDoc = await Item.create(payload);
        ui.notifications?.info(`Created ${payload.name}.`);
      }

      if (mode === "another" && !this.isEdit) {
        const { type, folder } = this.state.draft;
        this.state.draft = createBlankDraft(type, { folder });
        if (type === "feat" && this.initialFeatType && this.state.draft?.system) {
          this.state.draft.system.featType = this.initialFeatType;
        }
        this.state.stepId = "identity";
        this.state.saving = false;
        this.render(false);
        return;
      }

      await this.close();
      if (mode === "open" && resultDoc?.sheet) {
        resultDoc.sheet.render(true);
      }
    } catch (err) {
      console.error("CTS 3.5e SRD | ItemWizard submit failed", err);
      ui.notifications?.error(`Could not save item: ${err?.message || err}`);
      this.state.saving = false;
      this.render(false);
    }
  }
}
