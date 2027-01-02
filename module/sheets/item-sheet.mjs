/**
 * CTS 3.5e SRD — Item Sheet
 * Extends ItemSheet to display item data.
 */

import { ItemWizard } from "../apps/item-wizard.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import { characterSkillCatalog } from "../helpers/imported-skills.mjs";
import {
  ITEM_STATUS_PRESETS,
  itemCanHaveStatuses,
  normalizeItemStatuses,
  removeItemStatus,
  upsertItemStatus,
} from "../helpers/item-status.mjs";
import { formatRemainingDuration } from "../helpers/spell-area.mjs";
import { dispatchItemStatusChange } from "../hooks/spell-automation.mjs";
import { getCompendiumItemIndex } from "../helpers/compendium-packs.mjs";
import { isDomainItem, resolveDomainData } from "../helpers/domains.mjs";
import { BONUS_TYPE_LABELS } from "../helpers/house-rules.mjs";
import { SERVICE_EFFECT_TYPES, isServiceItem, isUnlimitedService } from "../helpers/npc-services.mjs";
import { sheetLightSourceData } from "../helpers/light-sources.mjs";
import { changeList } from "../helpers/item-changes.mjs";
import { BODY_SLOTS, effectiveSlot } from "../helpers/gear-effects.mjs";
import { changesFromRows } from "../helpers/gear-edit.mjs";
import { isItemIdentified } from "../helpers/item-identify.mjs";
import { containerCapacityLb, isContainerItem } from "../helpers/containers.mjs";
import { canonicalWeaponSize, sameWeaponSize, weaponDamageFormula } from "../helpers/item-wizard-data.mjs";
import { assignWeaponSizePatch, weaponSizeUpdateData } from "../helpers/weapon-size-sync.mjs";
import {
  DEFAULT_SPELL_CLASS_SUGGESTIONS,
  formatSpellClassLevelEntries,
  getSpellClassLevelEntries,
  normalizeCustomClassSpells,
  upsertSpellLevelInDescription,
} from "../helpers/spell-list.mjs";
import { findWorldMasterFaction, normalizeFactionName } from "../utils/faction-groups.mjs";
import {
  FACTION_RELATIONS_PATH,
  describeRelationPct,
  normalizeFactionRelations,
  readFactionRelations,
} from "../utils/faction-relations.mjs";
import { SAME_RACE_PCT, buildDefaultRaceRelations, hasDefaultRaceRelations } from "../utils/race-relations-data.mjs";
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  ENERGY_KEYS,
  ENERGY_LABELS,
  FLY_MANEUVERABILITIES,
  TEMPLATE_KINDS,
  normalizeTemplateSystem,
  templateSpecialAbilities,
} from "../helpers/creature-templates.mjs";
import { promptApplyTemplate, revertTemplateFromActor } from "../utils/apply-template.mjs";
import {
  actorHasFaction,
  addActorToFaction,
  collectAllWorldAndTokenActors,
  propagateFactionSnapshotToAllActors,
  redrawOpenFactionSheets,
  removeActorFromFaction,
} from "../utils/faction-propagation.mjs";

export class CTSDND35ItemSheet extends foundry.appv1.sheets.ItemSheet {

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["cts-dnd-35", "sheet", "item"],
      width: 720,
      height: 640,
      scrollY: [".sheet-body", ".tab", ".window-content"],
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
  _getHeaderButtons() {
    const buttons = super._getHeaderButtons();
    if (this.isEditable && this.item) {
      buttons.unshift({
        label: game.i18n?.localize?.("CTSDND35.ItemWizard.SheetHeader") || "Wizard",
        class: "cts-open-item-wizard-sheet",
        icon: "fas fa-wand-magic-sparkles",
        onclick: () => ItemWizard.open({ item: this.item }),
      });
    }
    return buttons;
  }

  /** @override */
  get template() {
    const known = new Set(["weapon", "armor", "equipment", "consumable", "feat", "feature", "spell", "class", "race", "template", "buff", "attack", "faction", "skill", "aura", "enhancement", "material"]);
    if (!known.has(this.item.type)) return "systems/cts-dnd-35/templates/item/item-generic-sheet.hbs";
    return `systems/cts-dnd-35/templates/item/item-${this.item.type}-sheet.hbs`;
  }

  /* -------------------------------------------- */

  /** @override */
  async getData() {
    const context = await super.getData();

    const itemData = this.document.toObject();
    context.system = this.item.system;
    if (this.item.type === "weapon") context.system = await this._weaponSheetSystem();
    context.flags = itemData.flags;
    context.appliedProgression = this.item.system.appliedProgression || null;
    context.derived = this.item.system.derived || null;

    // Enrich description HTML
    const rawDesc = typeof context.system.description === "object"
      ? (context.system.description?.value ?? "")
      : (context.system.description || "");
    context.enrichedDescription = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
      rawDesc,
      { async: true }
    );

    context.config = CTSDND35;
    if (["weapon", "armor", "equipment", "consumable"].includes(this.item.type)) {
      context.identifiedChecked = isItemIdentified(this.item);
      const slot = effectiveSlot(this.item) || "slotless";
      context.gearSlots = (BODY_SLOTS.includes(slot) ? BODY_SLOTS : [...BODY_SLOTS, slot]).map((k) => ({ key: k, label: k === "slotless" ? "None" : k[0].toUpperCase() + k.slice(1), selected: k === slot }));
      const et = String(this.item.system?.equipmentType || "");
      context.gearOtherType = ["", "service", "wondrous", "ring", "rod", "staff", "treasure"].includes(et) ? "" : et;
      context.showContainerFields = this.item.type === "equipment";
      context.containerChecked = isContainerItem(this.item);
      const storedCap = Number(this.item.system?.containerCapacity);
      context.containerCapacity = Number.isFinite(storedCap) && storedCap > 0
        ? storedCap
        : (context.containerChecked ? containerCapacityLb(this.item) : 0);
      context.system.charges ??= { value: 0, max: 0 };
      context.showItemEquipped = ["weapon", "armor", "equipment"].includes(this.item.type);
      context.itemEquippedChecked = this._itemEquippedChecked(this.item);
    }
    context.itemSheetChips = this._itemSheetChips(context);

    if (itemCanHaveStatuses(this.item.type)) {
      context.itemStatusPresets = ITEM_STATUS_PRESETS;
      context.itemStatuses = normalizeItemStatuses(this.item.system?.statuses).map((status) => ({
        ...status,
        durationText: status.roundsRemaining != null
          ? formatRemainingDuration(status.roundsRemaining, status.durationLabel)
          : status.durationLabel,
      }));
    }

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
    } else if (this.item.type === "buff") {
      context.bonusTypeOptions = BONUS_TYPE_LABELS;
    } else if (this.item.type === "weapon") {
      context.lightSource = sheetLightSourceData(this.item);
    } else if (this.item.type === "equipment") {
      context.lightSource = sheetLightSourceData(this.item);
      context.isServiceItem = isServiceItem(this.item);
      context.serviceEffectOptions = SERVICE_EFFECT_TYPES;
      context.serviceEffect = String(this.item.system?.service?.effect || "none");
      context.serviceUnlimited = isUnlimitedService(this.item);
      const conds = this.item.system?.service?.conditions;
      context.serviceConditionsText = Array.isArray(conds) ? conds.join(", ") : String(conds || "");
    } else if (this.item.type === "feature") {
      context.isDomainFeature = isDomainItem(this.item);
      if (context.isDomainFeature) {
        const domainData = resolveDomainData(this.item, characterSkillCatalog());
        context.domainData = domainData;
        context.domainSpellRows = Array.from({ length: 9 }, (_, i) => ({
          level: i + 1,
          name: domainData.domainSpells[String(i + 1)] || "",
        }));
        context.domainBonusSkillsLabel = domainData.bonusClassSkills
          .map((k) => characterSkillCatalog()[k]?.label || k)
          .join(", ");
      }
    } else if (this.item.type === "template") {
      const tpl = normalizeTemplateSystem(this.item.system);
      context.system = tpl;
      context.templateKinds = TEMPLATE_KINDS;
      context.flyManeuverabilities = FLY_MANEUVERABILITIES;
      context.templateAbilityRows = ABILITY_KEYS.map((key) => ({
        key,
        label: ABILITY_LABELS[key],
        delta: tpl.abilities[key],
        nonability: tpl.nonabilities[key],
      }));
      context.templateEnergyRows = ENERGY_KEYS.map((key) => ({
        key,
        label: ENERGY_LABELS[key],
        resist: tpl.energy.resist[key],
        immune: tpl.energy.immune[key],
        vulnerable: tpl.energy.vulnerable[key],
      }));
      const skillCatalog = characterSkillCatalog();
      context.templateSkillRows = Object.entries(tpl.skills || {}).map(([key, amount]) => ({
        key,
        label: skillCatalog[key]?.label || CTSDND35.skills?.[key]?.label || key,
        amount,
      }));
      context.templateSpecialAbilityRows = templateSpecialAbilities(this.item);
      context.isEmbeddedTemplate = Boolean(this.item.parent?.documentName === "Actor");
      context.parentActorName = this.item.parent?.name || "";
    } else if (this.item.type === "faction") {
      const canonical = this.item.parent ? (findWorldMasterFaction(this.item) ?? this.item) : this.item;
      const allActors = collectAllWorldAndTokenActors();
      const members = [];
      for (const actor of allActors) {
        if (!actorHasFaction(actor, canonical)) continue;
        const isToken = Boolean(actor.isToken);
        const sceneName = isToken ? (actor.token?.parent?.name ?? "") : "";
        members.push({
          uuid: actor.uuid,
          name: actor.name,
          img: actor.img || "icons/svg/mystery-man.svg",
          isCharacter: actor.type === "character",
          isToken,
          sceneName,
          typeLabel: actor.type === "character" ? "PC" : "NPC",
          canRemove: Boolean(this.isEditable && (game.user?.isGM || actor.isOwner)),
        });
      }
      members.sort((a, b) => {
        if (a.isCharacter !== b.isCharacter) return a.isCharacter ? -1 : 1;
        if (a.isToken !== b.isToken) return a.isToken ? 1 : -1;
        return String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { sensitivity: "base" });
      });

      const availablePcs = [];
      const availableNpcs = [];
      for (const actor of game.actors ?? []) {
        if (actorHasFaction(actor, canonical)) continue;
        const entry = { uuid: actor.uuid, name: actor.name };
        if (actor.type === "character") availablePcs.push(entry);
        else availableNpcs.push(entry);
      }
      const byName = (a, b) => String(a.name ?? "").localeCompare(String(b.name ?? ""), undefined, { sensitivity: "base" });
      availablePcs.sort(byName);
      availableNpcs.sort(byName);

      context.isGM = Boolean(game.user?.isGM);
      context.canManageMembers = Boolean(this.isEditable && game.user?.isGM);
      context.factionMembers = members;
      context.factionAvailablePcs = availablePcs;
      context.factionAvailableNpcs = availableNpcs;
      context.hasAvailableFactionActors = availablePcs.length > 0 || availableNpcs.length > 0;
      context.factionRelations = this._factionRelationsContext(canonical);
    }

    return context;
  }

  _assignSubmittedCheckbox(formData, key) {
    const raw = foundry.utils.getProperty(formData, key) ?? formData[key];
    formData[key] = raw === true || raw === "true" || raw === "on";
  }

  _itemEquippedChecked(item) {
    const equipped = item?.system?.equipped;
    if (item?.type === "weapon") return equipped !== false && equipped !== "false";
    return equipped === true || equipped === "true";
  }

  _itemSheetChips(context) {
    const type = String(this.item.type || "");
    const sys = context.system ?? this.item.system ?? {};
    const chips = [{ label: this._itemTypeLabel(type), kind: "is-type" }];
    const push = (label, kind = "is-sub") => {
      const text = String(label || "").trim();
      if (text) chips.push({ label: text, kind });
    };

    if (type === "weapon") {
      push(CTSDND35.weaponTypes?.[sys.weaponType] || sys.weaponType);
      push(this._weaponModeLabel(sys.weaponSubtype));
      if (sys.twoHanded === true || sys.twoHanded === "true") push("Two-handed");
      else if (sys.light === true || sys.light === "true") push("Light");
      else if (!["ranged", "rangedTouch"].includes(String(sys.weaponSubtype || ""))) push("One-handed");
      const enhancement = Math.floor(Number(sys.enhancement) || 0);
      if (enhancement > 0) push(`+${enhancement}`, "is-magic");
    } else if (type === "armor") {
      push(CTSDND35.armorTypes?.[sys.armorType] || sys.armorType);
      if (sys.slot) push(sys.slot);
      const enhancement = Math.floor(Number(sys.enhancement) || 0);
      if (enhancement > 0) push(`+${enhancement}`, "is-magic");
    } else if (type === "equipment") {
      push(sys.equipmentType || "Standard");
      const slot = effectiveSlot(this.item);
      if (slot && slot !== "slotless") push(slot);
    } else if (type === "enhancement") {
      push(sys.slot);
      if (Number(sys.bonus) > 0) push(`+${sys.bonus} bonus`, "is-magic");
    } else if (type === "consumable") {
      push(sys.consumableType || "consumable");
    } else if (type === "spell") {
      push(`Level ${Math.max(0, Math.floor(Number(sys.spellLevel) || 0))}`);
      push(sys.school);
    } else if (type === "feat") {
      push(sys.featType);
    } else if (type === "feature") {
      push(sys.featureType);
    } else if (type === "class") {
      push(`Level ${Math.max(0, Math.floor(Number(sys.level) || 0))}`);
    } else if (type === "buff") {
      push(sys.active === true || sys.active === "true" ? "Active" : "Inactive", sys.active === true || sys.active === "true" ? "is-on" : "is-off");
    }

    if (["weapon", "armor", "equipment"].includes(type) && this.item.parent) {
      const equipped = this._itemEquippedChecked(this.item);
      push(equipped ? "Equipped" : "Carried", equipped ? "is-on" : "is-off");
    }
    if (["weapon", "armor", "equipment", "consumable"].includes(type) && context.identifiedChecked === false) {
      push("Unidentified", "is-warn");
    }
    return chips;
  }

  _itemTypeLabel(type) {
    const labels = {
      weapon: "Weapon",
      armor: "Armor",
      equipment: "Equipment",
      consumable: "Consumable",
      feat: "Feat",
      feature: "Feature",
      spell: "Spell",
      class: "Class",
      race: "Race",
      template: "Template",
      buff: "Buff",
      attack: "Attack",
      faction: "Faction",
      skill: "Skill",
      aura: "Aura",
      enhancement: "Enhancement",
      material: "Material",
    };
    return labels[type] || type;
  }

  _weaponModeLabel(mode) {
    const labels = {
      melee: "Melee",
      ranged: "Ranged",
      touch: "Touch",
      rangedTouch: "Ranged touch",
      thrown: "Thrown",
    };
    return labels[mode] || mode || "Melee";
  }

  /**
   * Show the size dropdown and damage that belong to this weapon.
   * A weapon missing its own damage is filled from the matching weapon in the game.
   */
  async _weaponSheetSystem() {
    const system = foundry.utils.deepClone(this.item.system ?? {});
    system.weaponSize = canonicalWeaponSize(system.weaponSize);
    if (system.damageSize) system.damageSize = canonicalWeaponSize(system.damageSize) || system.damageSize;
    const written = weaponDamageFormula(system);
    if (written) {
      system.damageFormula = written;
      if (!String(system.damageType || "").trim()) {
        system.damageType = String(system.damage?.parts?.[0]?.[1] || "");
      }
    } else {
      const patch = await weaponSizeUpdateData(this.item, system.weaponSize);
      if (patch.damageFormula) {
        system.damageFormula = patch.damageFormula;
        system.damageSize = patch.damageSize || system.damageSize;
        system.damageType = patch.damageType || system.damageType;
        system.weight = patch.weight;
        system.critRange = patch.critRange;
        system.critMultiplier = patch.critMultiplier;
      }
    }
    this._weaponDamageBaseline = String(system.damageFormula || "");
    this._weaponWeightBaseline = Number(system.weight) || 0;
    return system;
  }

  /** @override */
  async _updateObject(event, formData) {
    if (this.item.type === "feature") {
      for (const key of ["system.toggleable", "system.active"]) {
        if (!foundry.utils.hasProperty(formData, key) && !(key in formData)) continue;
        const raw = foundry.utils.getProperty(formData, key) ?? formData[key];
        formData[key] = raw === true || raw === "true" || raw === "on";
      }
    }
    if (this.item.type === "equipment" || this.item.type === "weapon") {
      const enabled = foundry.utils.getProperty(formData, "system.lightSource.enabled")
        ?? formData["system.lightSource.enabled"];
      formData["system.lightSource.enabled"] = enabled === true || enabled === "true" || enabled === "on";
    }
    if (["weapon", "armor", "equipment", "consumable"].includes(this.item.type)) {
      this._assignSubmittedCheckbox(formData, "system.identified");
      if (["weapon", "armor", "equipment"].includes(this.item.type)) {
        this._assignSubmittedCheckbox(formData, "system.equipped");
      }
      if (this.item.type === "equipment") this._assignSubmittedCheckbox(formData, "system.container");
      if (this.item.type === "armor") this._assignSubmittedCheckbox(formData, "system.barding");
    }
    const changeKeys = Object.keys(formData).filter((k) => k.startsWith("system.changes."));
    if (changeKeys.length) {
      const rows = foundry.utils.expandObject(Object.fromEntries(changeKeys.map((k) => [k, formData[k]]))).system.changes;
      for (const k of changeKeys) delete formData[k];
      formData["system.changes"] = changesFromRows(changeList(rows));
    }
    if (this.item.type === "equipment" && "system.slot" in formData) {
      const slot = String(formData["system.slot"] || "slotless");
      if (slot === (effectiveSlot(this.item) || "slotless")) delete formData["system.slot"];
      else formData["system.slotFixed"] = true;
    }
    if (this.item.type === "armor") {
      // Legacy copies of these fields would otherwise override a value cleared to 0.
      for (const [key, legacy] of [["checkPenalty", "acp"], ["arcaneSpellFailure", "spellFailure"]]) {
        const next = formData[`system.${key}`];
        const cur = this.item.system[key];
        if (next != null && cur != null && this.item.system[legacy] != null && Number(next) !== Number(cur)) formData[`system.${legacy}`] = next;
      }
    }
    if (this.item.type === "weapon" && foundry.utils.hasProperty(formData, "system.weaponSize")) {
      const nextSize = String(foundry.utils.getProperty(formData, "system.weaponSize") ?? "");
      const submittedFormula = String(foundry.utils.getProperty(formData, "system.damageFormula") ?? "").trim();
      const submittedWeight = Number(foundry.utils.getProperty(formData, "system.weight"));
      const sizeChanged = !sameWeaponSize(nextSize, this.item.system?.weaponSize);
      const missingDamage = !weaponDamageFormula(this.item.system);
      const damageUntouched = submittedFormula === String(this._weaponDamageBaseline ?? submittedFormula);
      if (sizeChanged || (missingDamage && submittedFormula && damageUntouched)) {
        const patch = await weaponSizeUpdateData(this.item, nextSize, {
          submittedFormula: damageUntouched ? null : submittedFormula,
          submittedWeight: Number.isFinite(submittedWeight) && submittedWeight !== this._weaponWeightBaseline
            ? submittedWeight
            : null,
        });
        assignWeaponSizePatch(formData, patch);
      }
    }
    return super._updateObject(event, formData);
  }

  /* -------------------------------------------- */

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.on("click", ".cts-faction-refresh-actor-sheets", this._onFactionRefreshActorSheets.bind(this));
    html.on("click", ".cts-faction-member-open", this._onFactionMemberOpen.bind(this));
    html.on("change", ".cts-faction-member-select", (ev) => ev.stopPropagation());
    html.on("click", ".cts-class-spell-open", this._onClassSpellOpen.bind(this));
    if (this.isEditable) {
      html.on("click", ".cts-item-status-add", this._onItemStatusAdd.bind(this));
      html.on("click", ".cts-item-status-remove", this._onItemStatusRemove.bind(this));
    }

    // Everything below here is only for editable sheets
    if (!this.isEditable) return;

    if (this.item.type === "template") {
      html.on("click", ".cts-tpl-apply-btn", async (ev) => {
        ev.preventDefault();
        if (this.item.parent?.documentName !== "Actor") return;
        await this.submit({ preventClose: true });
        await promptApplyTemplate(this.item.parent, this.item);
        this.render(false);
      });
      html.on("click", ".cts-tpl-revert-btn", async (ev) => {
        ev.preventDefault();
        if (this.item.parent?.documentName !== "Actor") return;
        await revertTemplateFromActor(this.item.parent, this.item);
        this.render(false);
      });
    } else if (this.item.type === "faction") {
      html.on("click", ".cts-faction-member-add", this._onFactionMemberAdd.bind(this));
      html.on("click", ".cts-faction-member-add-all-pcs", this._onFactionMemberAddAllPcs.bind(this));
      html.on("click", ".cts-faction-member-remove", this._onFactionMemberRemove.bind(this));
      html.on("change", ".cts-frel-enabled", (ev) => this._onFactionRelationsToggle(ev));
      html.on("change", ".cts-frel-same", (ev) => this._saveFactionRelations((d) => { d.samePct = Number(ev.currentTarget.value) || 0; }));
      html.on("change", ".cts-frel-pct", (ev) => {
        const index = Number(ev.currentTarget.closest("[data-index]")?.dataset.index);
        const pct = Number(ev.currentTarget.value) || 0;
        return this._saveFactionRelations((d) => { if (d.relations[index]) d.relations[index].pct = pct; });
      });
      html.on("click", ".cts-frel-remove", (ev) => {
        const index = Number(ev.currentTarget.closest("[data-index]")?.dataset.index);
        return this._saveFactionRelations((d) => { d.relations.splice(index, 1); });
      });
      html.on("click", ".cts-frel-add", () => this._onFactionRelationAdd());
      html.on("click", ".cts-frel-defaults", () => this._onFactionRelationDefaults());
      if (!this.options?.submitOnChange) {
        html.on("change", 'input[name="name"], input[name="system.gearPct"]', () => {
          this.submit({ preventClose: true });
        });
      }
    } else if (this.item.type === "spell") {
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
  async _onChangeInput(event) {
    if (
      event?.currentTarget?.closest?.(".cts-spell-list-editor") ||
      event?.target?.closest?.(".cts-spell-list-editor") ||
      event?.target?.closest?.(".cts-frel") ||
      event?.target?.classList?.contains?.("cts-faction-member-select")
    ) {
      return;
    }
    return super._onChangeInput(event);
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
    const level = Math.min(9, Math.max(0, Math.floor(Number(doc.system?.spellLevel) || 0)));
    const next = normalizeCustomClassSpells([
      ...normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells),
      { name: doc.name, level, uuid: doc.uuid },
    ]);
    await this.item.update({ "system.spellcasting.customSpells": next });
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
    for (const { entry } of await getCompendiumItemIndex(game.packs, {
      itemType: "class",
      preferredIds: ["cts-dnd-35.srd-classes"],
    })) {
      add(entry.name);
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
    for (const { entry } of await getCompendiumItemIndex(game.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
    })) {
      add(entry.name);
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
    const rows = await getCompendiumItemIndex(game.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
    });
    const packHit = rows.find(({ entry }) => String(entry.name || "").trim().toLowerCase() === target);
    if (packHit) return packHit.uuid;
    return "";
  }

  async _saveSpellClassEntries(entries) {
    const formatted = formatSpellClassLevelEntries(entries);
    const rawDesc = this.item.system?.description;
    const isDescObj = rawDesc && typeof rawDesc === "object";
    const currentDesc = isDescObj ? String(rawDesc.value ?? "") : String(rawDesc ?? "");
    const nextDesc = upsertSpellLevelInDescription(currentDesc, entries);
    const update = { "system.classLevels": formatted };
    update[isDescObj ? "system.description.value" : "system.description"] = nextDesc;
    await this.item.update(update);
  }

  async _onSpellClassAdd(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "spell") return;
    const container = event.currentTarget?.closest?.(".cts-spell-list-add") ?? this.element?.[0] ?? this.element;
    const nameEl = container?.querySelector?.(".cts-spell-class-name");
    const levelEl = container?.querySelector?.(".cts-spell-class-level");
    const label = String(nameEl?.value ?? "").replace(/\s+/g, " ").trim();
    if (!label) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(levelEl?.value) || 0)));
    const entries = getSpellClassLevelEntries(this.item);
    const idx = entries.findIndex((e) => e.label.toLowerCase() === label.toLowerCase());
    if (idx >= 0) entries[idx] = { label, level };
    else entries.push({ label, level });
    if (nameEl) nameEl.value = "";
    await this._saveSpellClassEntries(entries);
  }

  async _onSpellClassRemove(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "spell") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const entries = getSpellClassLevelEntries(this.item).filter((_, i) => i !== index);
    await this._saveSpellClassEntries(entries);
  }

  async _onSpellClassLevelChange(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "spell") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(event.currentTarget?.value) || 0)));
    const entries = getSpellClassLevelEntries(this.item);
    if (!entries[index]) return;
    entries[index] = { ...entries[index], level };
    await this._saveSpellClassEntries(entries);
  }

  async _onClassSpellAdd(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "class") return;
    const container = event.currentTarget?.closest?.(".cts-spell-list-add") ?? this.element?.[0] ?? this.element;
    const nameEl = container?.querySelector?.(".cts-class-spell-name");
    const levelEl = container?.querySelector?.(".cts-class-spell-level");
    const name = String(nameEl?.value ?? "").replace(/\s+/g, " ").trim();
    if (!name) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(levelEl?.value) || 0)));
    const uuid = await this._findSpellUuidByName(name);
    const current = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells);
    const next = normalizeCustomClassSpells([...current, { name, level, uuid }]);
    if (nameEl) nameEl.value = "";
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _onClassSpellRemove(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "class") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const current = normalizeCustomClassSpells(this.item.system?.spellcasting?.customSpells);
    const next = current.filter((_, i) => i !== index);
    await this.item.update({ "system.spellcasting.customSpells": next });
  }

  async _onClassSpellLevelChange(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable || this.item.type !== "class") return;
    const index = Number(event.currentTarget?.dataset?.index);
    if (!Number.isInteger(index) || index < 0) return;
    const level = Math.min(9, Math.max(0, Math.floor(Number(event.currentTarget?.value) || 0)));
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

  async _onFactionMemberOpen(event) {
    event.preventDefault();
    const uuid = event.currentTarget?.closest("[data-actor-uuid]")?.dataset?.actorUuid;
    if (!uuid) return;
    const doc = await fromUuid(uuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    actor?.sheet?.render(true);
  }

  async _onFactionMemberAdd(event) {
    event.preventDefault();
    if (!this.isEditable || !game.user?.isGM || this.item.type !== "faction") return;
    const sel =
      event.currentTarget?.closest?.("form")?.querySelector?.(".cts-faction-member-select")
      ?? (this.element?.[0] ?? this.element)?.querySelector?.(".cts-faction-member-select");
    const uuid = sel?.value;
    if (!uuid) {
      ui.notifications?.warn(
        game.i18n?.localize?.("CTSDND35.FactionMemberChoose") || "Choose an actor to add.",
      );
      return;
    }
    const doc = await fromUuid(uuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") return;
    try {
      const { added } = await addActorToFaction(actor, this.item);
      if (added) await this.render(false);
      else {
        ui.notifications?.info(
          game.i18n?.format?.("CTSDND35.FactionMemberAlready", { name: actor.name })
            || `${actor.name} is already in this faction.`,
        );
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not add faction member:", err);
      ui.notifications?.error(
        game.i18n?.format?.("CTSDND35.FactionMemberAddFailed", { name: actor.name })
          || `Could not add ${actor.name} to this faction.`,
      );
    }
  }

  async _onFactionMemberAddAllPcs(event) {
    event.preventDefault();
    if (!this.isEditable || !game.user?.isGM || this.item.type !== "faction") return;
    let addedCount = 0;
    for (const actor of game.actors ?? []) {
      if (actor.type !== "character") continue;
      try {
        const { added } = await addActorToFaction(actor, this.item);
        if (added) addedCount++;
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not add ${actor.name} to faction:`, err);
      }
    }
    if (addedCount > 0) await this.render(false);
  }

  async _onFactionMemberRemove(event) {
    event.preventDefault();
    if (!this.isEditable || this.item.type !== "faction") return;
    const uuid = event.currentTarget?.closest("[data-actor-uuid]")?.dataset?.actorUuid;
    if (!uuid) return;
    const doc = await fromUuid(uuid);
    const actor = doc?.documentName === "Token" ? doc.actor : doc;
    if (!actor || actor.documentName !== "Actor") return;
    if (!game.user?.isGM && !actor.isOwner) return;
    const { removed } = await removeActorFromFaction(actor, this.item);
    if (removed > 0) await this.render(false);
  }

  _canonicalFaction() {
    return this.item.parent ? (findWorldMasterFaction(this.item) ?? this.item) : this.item;
  }

  _otherWorldFactions(canonical) {
    const self = normalizeFactionName(canonical.name);
    return [...(game.items ?? [])].filter(
      (f) => f.type === "faction" && f.uuid !== canonical.uuid && normalizeFactionName(f.name) !== self,
    );
  }

  _factionRelationsContext(canonical) {
    const data = readFactionRelations(canonical);
    const others = this._otherWorldFactions(canonical);
    const byUuid = new Map(others.map((f) => [f.uuid, f]));
    const rows = data.relations
      .map((r, index) => ({
        index,
        name: byUuid.get(r.uuid)?.name ?? r.name,
        pct: r.pct,
        label: describeRelationPct(r.pct),
        tone: r.pct < 0 ? "is-liked" : r.pct > 0 ? "is-disliked" : "",
      }))
      .sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name));
    const used = new Set(rows.map((r) => normalizeFactionName(r.name)));
    const available = others
      .filter((f) => !used.has(normalizeFactionName(f.name)))
      .map((f) => ({ id: f.id, name: f.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      enabled: data.enabled,
      samePct: data.samePct,
      rows,
      available,
      canEdit: Boolean(this.isEditable && game.user?.isGM),
      canFillDefaults: buildDefaultRaceRelations(canonical.name, others).some((r) => !used.has(normalizeFactionName(r.name))),
    };
  }

  async _saveFactionRelations(mutate) {
    if (!this.isEditable || !game.user?.isGM) return;
    const canonical = this._canonicalFaction();
    const data = readFactionRelations(canonical);
    mutate(data);
    await canonical.update({ [FACTION_RELATIONS_PATH]: normalizeFactionRelations(data) });
    if (canonical !== this.item) this.render(false);
  }

  async _onFactionRelationsToggle(ev) {
    const enabled = Boolean(ev.currentTarget.checked);
    const canonical = this._canonicalFaction();
    const firstTime = !canonical.flags?.["cts-dnd-35"]?.factionRelations;
    await this._saveFactionRelations((d) => {
      d.enabled = enabled;
      if (enabled && firstTime) {
        d.samePct = Number(canonical.system?.gearPct) || (hasDefaultRaceRelations(canonical.name) ? SAME_RACE_PCT : 0);
      }
    });
  }

  async _onFactionRelationAdd() {
    const root = this.element?.[0] ?? this.element;
    const target = game.items?.get(root?.querySelector?.(".cts-frel-select")?.value);
    if (!target) {
      ui.notifications?.warn("Choose a faction to add.");
      return;
    }
    const pct = Number(root.querySelector(".cts-frel-new-pct")?.value) || 0;
    await this._saveFactionRelations((d) => { d.relations.push({ name: target.name, uuid: target.uuid, pct }); });
  }

  async _onFactionRelationDefaults() {
    const canonical = this._canonicalFaction();
    const defaults = buildDefaultRaceRelations(canonical.name, this._otherWorldFactions(canonical));
    await this._saveFactionRelations((d) => {
      const have = new Set(d.relations.map((r) => normalizeFactionName(r.name)));
      d.relations.push(...defaults.filter((r) => !have.has(normalizeFactionName(r.name))));
    });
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

  async _writeItemStatuses(statuses) {
    const actor = this.item.parent;
    if (actor?.documentName === "Actor") {
      const result = await dispatchItemStatusChange(actor, { itemId: this.item.id, statuses });
      if (result?.ok === false) ui.notifications?.warn(result.error || "Could not update item status.");
      return;
    }
    await this.item.update({ "system.statuses": statuses });
  }

  async _onItemStatusAdd(event) {
    event.preventDefault();
    if (!this.isEditable || !itemCanHaveStatuses(this.item.type)) return;
    const root = event.currentTarget.closest(".cts-item-status-block");
    const preset = String(root?.querySelector?.(".cts-item-status-preset")?.value || "custom");
    const custom = String(root?.querySelector?.(".cts-item-status-custom")?.value || "").trim();
    const chosen = ITEM_STATUS_PRESETS.find((entry) => entry.key === preset);
    const label = preset === "custom" ? custom : (chosen?.label || custom);
    if (!label) {
      ui.notifications?.warn("Enter a status label.");
      return;
    }
    const key = preset === "custom" ? label : preset;
    const next = upsertItemStatus(this.item.system?.statuses, {
      key,
      label,
      source: "manual",
    });
    await this._writeItemStatuses(next);
  }

  async _onItemStatusRemove(event) {
    event.preventDefault();
    if (!this.isEditable) return;
    const statusId = event.currentTarget?.dataset?.statusId || event.currentTarget?.closest?.("[data-status-id]")?.dataset?.statusId;
    if (!statusId) return;
    await this._writeItemStatuses(removeItemStatus(this.item.system?.statuses, statusId));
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
    const { embeddedUpdated, actorsTotal } = await propagateFactionSnapshotToAllActors(this.item, snapshot);

    // Let embedded collections + hooks settle before actor sheets read getData (avoids needing a second click).
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });

    const sheetsRedrawn = await redrawOpenFactionSheets();

    ui.notifications?.info(
      game.i18n.format("CTSDND35.FactionRefreshSheetsDone", {
        embeddedUpdated,
        actorsTotal,
        sheetsRedrawn,
      })
    );
  }
}
