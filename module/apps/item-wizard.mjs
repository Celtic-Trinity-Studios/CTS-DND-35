/**
 * CTS DND 3.5 — Object & Item Wizard
 * Guided multi-step wizard for creating (from blank or template) or editing
 * any Foundry Item document type in the system, styled like CharacterWizard.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import {
  DEFAULT_SPELL_CLASS_SUGGESTIONS,
  normalizeCustomClassSpells,
} from "../helpers/spell-list.mjs";
import {
  ITEM_WIZARD_TYPES,
  buildItemPayload,
  buildReviewSections,
  createBlankDraft,
  extractDescriptionHtml,
  getItemTypeDef,
  getWizardSteps,
  hydrateDraftFromItem,
  isValidItemType,
  stripHtmlToSnippet,
  validateDraft,
} from "../helpers/item-wizard-data.mjs";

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
      ? hydrateDraftFromItem(this.existingItem.toObject(), { isTemplate: false })
      : createBlankDraft(initialType, { folder: initialFolder });
    if (!this.isEdit && initialType === "feat" && options.featType && draft?.system) {
      draft.system.featType = String(options.featType);
    }

    this._templateCache = new Map();
    this._previewCache = new Map();
    this._classNameCache = null;
    this._spellNameCache = null;

    this.state = {
      stepId: this.isEdit ? "identity" : "type",
      draft,
      templateSearch: "",
      templateSource: "all", // all | world | pack
      activeTemplateUuid: "",
      activeTemplatePreview: null,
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
    });
  }

  /** @override */
  get id() {
    return this.existingItem ? `cts-item-wizard-${this.existingItem.id}` : "cts-item-wizard-create";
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

  async _getTemplatesForType(type) {
    if (this._templateCache.has(type)) return this._templateCache.get(type);
    const def = getItemTypeDef(type);
    const rows = [];

    for (const item of game.items ?? []) {
      if (item.type !== type) continue;
      rows.push({
        uuid: item.uuid,
        name: item.name || "(Unnamed)",
        img: item.img || def.defaultImg,
        source: "world",
        sourceLabel: "World",
        searchText: String(item.name || "").toLowerCase(),
      });
    }

    for (const packId of def.packs ?? []) {
      const pack = game.packs?.get(packId);
      if (!pack) continue;
      try {
        const index = await pack.getIndex({ fields: ["type", "img"] });
        const packLabel = pack.metadata?.label || packId;
        for (const entry of index) {
          if (entry.type !== type) continue;
          const uuid = entry.uuid || `Compendium.${pack.collection}.Item.${entry._id}`;
          rows.push({
            uuid,
            name: entry.name || "(Unnamed)",
            img: entry.img || def.defaultImg,
            source: "pack",
            sourceLabel: packLabel,
            searchText: `${entry.name || ""} ${packLabel}`.toLowerCase(),
          });
        }
      } catch (err) {
        console.warn(`CTS DND 3.5 | ItemWizard failed to index pack ${packId}`, err);
      }
    }

    rows.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    this._templateCache.set(type, rows);
    return rows;
  }

  async _loadTemplatePreview(uuid) {
    if (!uuid) return null;
    if (this._previewCache.has(uuid)) return this._previewCache.get(uuid);
    try {
      const doc = await fromUuid(uuid);
      if (!doc || doc.documentName !== "Item") return null;
      const obj = doc.toObject();
      const descHtml = extractDescriptionHtml(obj.system?.description);
      const enriched = await this._enrichHtml(descHtml);
      const preview = {
        uuid,
        name: obj.name || "(Unnamed)",
        img: obj.img || getItemTypeDef(obj.type).defaultImg,
        type: obj.type,
        enrichedDescription: enriched || '<p class="notes">No description.</p>',
        object: obj,
      };
      this._previewCache.set(uuid, preview);
      return preview;
    } catch (err) {
      console.warn("CTS DND 3.5 | ItemWizard preview load failed", uuid, err);
      return null;
    }
  }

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
    const pack = game.packs?.get("cts-dnd-35.srd-classes");
    if (pack) {
      const index = await pack.getIndex();
      for (const entry of index) add(entry.name);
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
    const pack = game.packs?.get("cts-dnd-35.srd-spells");
    if (pack) {
      const index = await pack.getIndex();
      for (const entry of index) add(entry.name);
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
    const pack = game.packs?.get("cts-dnd-35.srd-spells");
    if (pack) {
      const index = await pack.getIndex();
      const packHit = index.find((entry) => String(entry.name || "").trim().toLowerCase() === target);
      if (packHit) return packHit.uuid || `Compendium.${pack.collection}.Item.${packHit._id}`;
    }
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
    if (!this.isEdit) {
      summaryChips.push({
        stepId: "template",
        label: "Template",
        value: draft.sourceTemplateName || "Blank",
        active: stepId === "template",
      });
    }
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
    let templateRows = [];
    let templateCount = 0;
    let activeTemplatePreview = null;
    if (stepId === "template") {
      const all = await this._getTemplatesForType(draft.type);
      templateCount = all.length;
      const src = this.state.templateSource;
      const q = this.state.templateSearch.trim().toLowerCase();
      templateRows = all
        .filter((r) => src === "all" || r.source === src)
        .map((r) => ({
          ...r,
          active: r.uuid === this.state.activeTemplateUuid,
          hidden: q ? !r.searchText.includes(q) : false,
        }));
      if (this.state.activeTemplateUuid) {
        activeTemplatePreview = await this._loadTemplatePreview(this.state.activeTemplateUuid);
      }
    }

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
      isTemplateStep: stepId === "template",
      isIdentityStep: stepId === "identity",
      isDetailsStep: stepId === "details",
      isExtrasStep: stepId === "extras",
      isDescriptionStep: stepId === "description",
      isReviewStep: stepId === "review",
      canGoBack: currentIdx > 0,
      canGoNext: currentIdx < steps.length - 1,
      nextStepLabel: steps[currentIdx + 1]?.label || "",
      prevStepLabel: steps[currentIdx - 1]?.label || "",
      templateRows,
      templateCount,
      templateSearch: this.state.templateSearch,
      templateSource: this.state.templateSource,
      activeTemplatePreview,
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
      case "buff":
        return s.active ? "Active" : "Inactive";
      case "attack":
        return `${s.damageFormula || "—"} (${s.weaponSubtype || "melee"})`;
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
        this.state.activeTemplateUuid = "";
        this.state.templateSearch = "";
        this.state.templateSource = "all";
      }
      this.render(false);
    });

    html.on("dblclick", ".cts-iw-type-choice", (ev) => {
      ev.preventDefault();
      if (!this.isEdit) this._goToStep("template");
    });

    // Step 2: Template selection
    html.on("input", ".cts-iw-template-search", (ev) => {
      const q = String(ev.currentTarget.value ?? "");
      this.state.templateSearch = q;
      const needle = q.trim().toLowerCase();
      html.find(".cts-iw-template-row").each((_, el) => {
        const hay = String(el.dataset.search || "");
        el.hidden = Boolean(needle && !hay.includes(needle));
      });
    });

    html.on("click", ".cts-iw-template-source", (ev) => {
      ev.preventDefault();
      this.state.templateSource = ev.currentTarget.dataset.source || "all";
      this.render(false);
    });

    html.on("click", ".cts-iw-template-row", (ev) => {
      ev.preventDefault();
      this.state.activeTemplateUuid = ev.currentTarget.dataset.uuid || "";
      this.render(false);
    });

    html.on("click", ".cts-iw-use-template", async (ev) => {
      ev.preventDefault();
      const uuid = this.state.activeTemplateUuid;
      if (!uuid) return;
      const preview = await this._loadTemplatePreview(uuid);
      if (!preview?.object) {
        ui.notifications?.warn("Could not load that template item.");
        return;
      }
      const folder = this.state.draft.folder;
      this.state.draft = hydrateDraftFromItem(preview.object, {
        folder,
        isTemplate: true,
        sourceUuid: uuid,
      });
      this.state.stepId = "identity";
      this.render(false);
    });

    html.on("click", ".cts-iw-start-blank", (ev) => {
      ev.preventDefault();
      const { type, folder } = this.state.draft;
      this.state.draft = createBlankDraft(type, { folder });
      this.state.activeTemplateUuid = "";
      this.state.stepId = "identity";
      this.render(false);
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
        resultDoc = await this.existingItem.update(payload);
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
        this.state.activeTemplateUuid = "";
        this.state.stepId = "template";
        this.state.saving = false;
        this.render(false);
        return;
      }

      await this.close();
      if (mode === "open" && resultDoc?.sheet) {
        resultDoc.sheet.render(true);
      }
    } catch (err) {
      console.error("CTS DND 3.5 | ItemWizard submit failed", err);
      ui.notifications?.error(`Could not save item: ${err?.message || err}`);
      this.state.saving = false;
      this.render(false);
    }
  }
}
