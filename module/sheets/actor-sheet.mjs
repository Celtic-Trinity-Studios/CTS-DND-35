/**
 * CTS 3.5e SRD — Actor Sheet
 * Extends ActorSheet to display character / NPC data.
 */

import { applySensesToTokens } from "../hooks/token-combat.mjs";
import { applySpellAsBuff } from "../hooks/spell-automation.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import { characterSkillCatalog } from "../helpers/imported-skills.mjs";
import { DEITY_CUSTOM_VALUE, buildDeityPicker, findDeity } from "../helpers/deities.mjs";
import {
  applyLanguageSlotChoice,
  buildActorLanguageSheet,
  classNamesFrom,
  describeSpeakLanguage,
  languageBuildPatch,
  languageKey,
  normalizeLanguageBuild,
  raceKeyFromLabel,
} from "../helpers/languages.mjs";
import { CharacterWizard } from "../apps/character-wizard.mjs";
import { canOpenCharacterWizard } from "../helpers/character-wizard-access.mjs";
import { ActorAddItemDialog, confirmGmOverride } from "../apps/actor-add-item-dialog.mjs";
import { MartialManeuverPicker } from "../apps/martial-maneuver-picker.mjs";
import { evaluateActorItemRequirements } from "../helpers/requirement-override.mjs";
import { LevelUpWizard } from "../apps/level-up-wizard.mjs";
import { CombatWindow } from "../apps/combat-window.mjs";
import { SpellcastingWindow } from "../apps/spellcasting-window.mjs";
import { RestDialog } from "../apps/rest-dialog.mjs";
import { PdfImportDialog } from "../apps/pdf-import-dialog.mjs";
import { LootApp } from "../apps/loot-app.mjs";
import { MerchantApp, resolveDefaultMerchantBuyer } from "../apps/merchant-app.mjs";
import { QuestApp } from "../apps/quest-app.mjs";
import { TalkApp } from "../apps/talk-app.mjs";
import { normalizeQuestList } from "../utils/quest-giver.mjs";
import { getNpcTalkHtml, isActorTalkable } from "../utils/npc-talk.mjs";
import { CompendiumSearchApp } from "../apps/compendium-search-app.mjs";
import { openSkillReference } from "../helpers/skill-reference.mjs";
import { buildClassTabEntries, formatClassLevelSummary } from "../helpers/class-tabs.mjs";
import {
  essentiaCapacity,
  findSoulmeld,
  infusionItemData,
  specialClassKind,
} from "../helpers/special-classes.mjs";
import { parseMartialManeuver, storedSpecialClass } from "../helpers/martial-maneuvers.mjs";
import { initiateMartialManeuver, recoverMartialManeuvers, setMartialStance } from "../helpers/martial-maneuver-use.mjs";
import { grantArtificerInfusions } from "../helpers/artificer-infusions.mjs";
import { armorCheckPenaltyBaseMagnitude, statusSummary } from "../helpers/item-status.mjs";
import { postWarlockBlastChat, resolveWarlockBlastCast } from "../hooks/warlock-combat.mjs";
import {
  clampPreparedSpellCount,
  formatPreparedLimitMessage,
  getPreparedSpellAllowance,
} from "../helpers/combat-rules.mjs";
import { isFlawItem } from "../helpers/flaws.mjs";
import { getSacrificedDomains, isDomainItem, resolveDomainData, sumDomainAllowance } from "../helpers/domains.mjs";
import { getCompendiumItemDocuments } from "../helpers/compendium-packs.mjs";
import {
  evaluateFeatPrerequisites,
  getKnownFeatNames,
} from "../helpers/progression-rules.mjs";
import { findStackableTargetItem, isActorLootable } from "../helpers/loot.mjs";
import {
  canPlaceInContainer,
  isContainerItem,
  itemContainerId,
  itemListedWeightLb,
  organizeContainerInventory,
  packItemPatch,
  sortInventoryItems,
  unpackItemPatch,
} from "../helpers/containers.mjs";
import { normalizeActorSheetDropData } from "../helpers/compendium-drag.mjs";
import { SRD_NPC_SERVICES, buildServiceItemData, isServiceItem, isUnlimitedService } from "../helpers/npc-services.mjs";
import { isMerchantTradableItem } from "../utils/merchant-trade.mjs";
import { findWorldMasterFaction, getFactionSourceUuids, resolveEffectiveFaction } from "../utils/faction-groups.mjs";
import { describeRelationPct, readFactionRelations } from "../utils/faction-relations.mjs";
import { addActorToFaction } from "../utils/faction-propagation.mjs";
import { canOfferPlaceOnMap, startPlaceActorOnMap } from "../hooks/token-placement.mjs";
import { PROCEDURES, hasPowerfulBuild, runProcedure } from "../helpers/phb-rest.mjs";
import { postManeuverChat } from "../helpers/combat-maneuvers.mjs";
import { syncActorRacialTraits } from "../helpers/racial-traits.mjs";
import { syncActorClassGrants } from "../helpers/class-grants.mjs";
import { grantClassStartingGear } from "../helpers/class-starting-gear.mjs";
import { hydrateRegisteredRace, registerCompendiumRaces } from "../helpers/compendium-races.mjs";
import { canConvertActorType, promptConvertActorType } from "../helpers/actor-type.mjs";
import { LEVEL_UP_STATUS_KEY } from "../helpers/status-effects.mjs";
import {
  isSpecialtyParentKey,
  listSkillSpecialties,
  skillDefinitionForKey,
  specialtyCreatePatch,
} from "../helpers/skill-specialties.mjs";
import { promptSkillSpecialty } from "../helpers/skill-specialty-dialog.mjs";
import { removeCritFumbleEffectFromActor } from "../utils/crit-fumble-effects.mjs";
import { promptApplyTemplate, promptDeleteTemplate, repairActorTemplateLevelAdjustment, revertTemplateFromActor, grantAppliedTemplateSpellLikeAbilities, repairAppliedTemplateAbilityChoices } from "../utils/apply-template.mjs";
import { featureIsOn, featureIsToggleable } from "../helpers/feature-toggles.mjs";
import { buildClassXpTable, buildHouseRuleInitiativeFormula, evaluateSkillNaturalRoll, normalizeItemWeightPercent, scaleItemWeightLb } from "../helpers/house-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import {
  applyActorXpGain,
  distributeEqualClassXpSplits,
  setActorCharacterXp,
  setActorLaBuyoffXp,
  setActorSpellCraftingPool,
  setCharacterXpPercent,
  setClassXpPercent,
  setLaBuyoffPercent,
} from "../utils/class-xp.mjs";
import { promptActorPortrait } from "../helpers/actor-portrait.mjs";
import { RIDE_TASKS } from "../helpers/mount-rules.mjs";
import {
  createSrdMountFor,
  linkMount,
  linkedMountActor,
  rollRideTask,
  setMounted,
  unlinkMount,
  vehicleSheetContext,
} from "../helpers/mount-vehicle-actions.mjs";
import { SRD_MOUNTS } from "../helpers/srd-mounts-vehicles.mjs";

const FULL_PAGE_LAYOUT_SETTING = "actorSheetLayout";

function canUseFullPageLayout(actor) {
  return actor?.type === "character" && Boolean(game.user?.isGM || actor.isOwner);
}

function usesFullPageLayout(actor) {
  if (!canUseFullPageLayout(actor)) return false;
  try {
    return game.settings.get("cts-dnd-35", FULL_PAGE_LAYOUT_SETTING) === "fullpage";
  } catch {
    return false;
  }
}

function applyInventoryWeightDisplay(row, weightPercent) {
  const percent = normalizeItemWeightPercent(weightPercent);
  const listedEach = Math.max(0, Number(row.system?.weight) || 0);
  const rawQty = row.system?.quantity;
  const weightQty = rawQty == null || rawQty === "" ? 1 : Math.max(0, Math.floor(Number(rawQty) || 0));
  const listedTotal = Math.round(listedEach * weightQty * 10) / 10;
  row.weightEach = listedEach;
  row.weightQty = weightQty;
  row.weightTotal = scaleItemWeightLb(listedTotal, percent);
  row.weightLabel = `${row.weightTotal} lb`;
  if (percent === 100) {
    row.weightTitle = weightQty > 1 ? `${weightQty} × ${listedEach} lb` : `${listedEach} lb`;
  } else {
    const listedLabel = weightQty > 1 ? `${weightQty} × ${listedEach} lb` : `${listedEach} lb`;
    row.weightTitle = `${percent}% of listed ${listedLabel}`;
  }
}

export class CTSDND35ActorSheet extends foundry.appv1.sheets.ActorSheet {

  constructor(object, options = {}) {
    const tabInitial = "main";
    const tabs = [{ navSelector: ".sheet-tabs", contentSelector: ".sheet-body", initial: tabInitial }];
    if (object?.type === "npc" || object?.type === "trap" || object?.type === "object") {
      tabs.push({ navSelector: ".cts-npc-root-tabs", contentSelector: ".cts-npc-root-body", initial: "character" });
    }
    super(
      object,
      foundry.utils.mergeObject(options, { tabs }),
    );
    this._fullPageLayout = usesFullPageLayout(object);
    this._statusSubTab = "conditions";
    this._detailsSubTab = "identity";
    this._languageGmOverride = false;
    this._deitySettingFilter = "all";
    this._deityAlignmentFilter = "all";
    this._deitySort = "setting";
    this._deityCustomMode = false;
    this._inventorySort = "type";
    this._collapsedContainers = new Set();
  }

  /** @override */
  static get defaultOptions() {
    const base = foundry.utils.duplicate(super.defaultOptions);
    return foundry.utils.mergeObject(base, {
      classes: ["cts-dnd-35", "sheet", "actor"],
      width: 720,
      height: 920,
      scrollY: [".sheet-body", ".tab", ".window-content"],
      /**
       * Accept Item drops on the whole sheet window so Compendium Search, the Items sidebar,
       * and world items can be dropped onto the header, tabs, and empty inventory space.
       */
      dragDrop: [{ dragSelector: ".item[data-item-id]", dropSelector: null }],
    });
  }

  /** @override */
  _getHeaderButtons() {
    const buttons = super._getHeaderButtons();
    if (this.isEditable && canConvertActorType(this.actor)) {
      const toNpc = this.actor.type === "character";
      buttons.unshift({
        label: toNpc
          ? (game.i18n?.localize?.("CTSDND35.ActorType.HeaderToNpc") || "To NPC")
          : (game.i18n?.localize?.("CTSDND35.ActorType.HeaderToCharacter") || "To Character"),
        class: "cts-convert-actor-type",
        icon: "fas fa-right-left",
        onclick: () => promptConvertActorType(this.actor),
      });
    }
    if (canUseFullPageLayout(this.actor)) {
      const fullPage = usesFullPageLayout(this.actor);
      buttons.unshift({
        label: fullPage ? "Classic Layout" : "Tabs on Top",
        class: "cts-toggle-sheet-layout",
        icon: "fas fa-table-columns",
        onclick: () => game.settings.set("cts-dnd-35", FULL_PAGE_LAYOUT_SETTING, fullPage ? "classic" : "fullpage"),
      });
    }
    return buttons;
  }

  /** Reopen this sheet in the chosen layout so the header toggle label refreshes. */
  async applySheetLayout() {
    const fullPage = usesFullPageLayout(this.actor);
    if (fullPage === this._fullPageLayout) return;
    this._fullPageLayout = fullPage;
    const wasOpen = this.rendered;
    if (wasOpen) await this.close({ force: true });
    if (this._tabs?.[0]) this._tabs[0].active = "main";
    if (wasOpen) this.render(true);
  }

  /** @override */
  get template() {
    const limited = !game.user?.isGM && !this.actor?.isOwner;
    if (limited) return "systems/cts-dnd-35/templates/actor/actor-limited-sheet.hbs";
    if (this.actor.type === "trap" || this.actor.type === "object") {
      return "systems/cts-dnd-35/templates/actor/actor-npc-sheet.hbs";
    }
    if (this.actor.type === "vehicle") {
      return "systems/cts-dnd-35/templates/actor/actor-vehicle-sheet.hbs";
    }
    return `systems/cts-dnd-35/templates/actor/actor-${this.actor.type}-sheet.hbs`;
  }

  /* -------------------------------------------- */

  /** @override */
  async getData() {
    if (this.actor?.isOwner || game.user?.isGM) {
      try {
        await repairActorTemplateLevelAdjustment(this.actor);
        const granted = await grantAppliedTemplateSpellLikeAbilities(this.actor);
        const repairedChoices = await repairAppliedTemplateAbilityChoices(this.actor);
        if (granted?.length || repairedChoices) this.actor.prepareData();
        const { ensureMonsterCasting } = await import("../utils/monster-cast-sync.mjs");
        if (await ensureMonsterCasting(this.actor)) this.actor.prepareData();
      } catch (err) {
        console.warn("CTS 3.5e SRD | Unable to repair template level adjustment.", err);
      }
      if (this.actor.type === "character") {
        try {
          await registerCompendiumRaces();
          await hydrateRegisteredRace(this.actor.system?.details?.race);
          await syncActorRacialTraits(this.actor);
          await syncActorClassGrants(this.actor);
          await grantClassStartingGear(this.actor);
          this.actor.prepareData();
        } catch (err) {
          console.warn("CTS 3.5e SRD | Unable to grant racial traits or class features.", err);
        }
      }
    }
    const context = await super.getData();

    // Add the actor's data to context for easier access in templates
    context.system = this.actor.system;
    context.flags = this.actor.flags;
    if (this.actor.type === "npc") {
      context.system.merchant ??= {
        enabled: false,
        purchaseOnly: false,
        buyMultiplier: 1,
        sellMultiplier: 0.5,
      };
      context.system.questGiver ??= { enabled: false, quests: [] };
      context.system.questGiver.quests = normalizeQuestList(context.system.questGiver.quests);
      const talkHtml = getNpcTalkHtml(this.actor);
      context.canTalk = isActorTalkable(this.actor);
      if (talkHtml) {
        const enrich = foundry.applications?.ux?.TextEditor?.implementation?.enrichHTML
          ?? TextEditor.enrichHTML;
        context.talkBiography = await enrich(talkHtml, { async: true, secrets: false });
      }
    }

    // Add system config
    context.config = CTSDND35;

    // Organize items by type
    context.items = this._organizeItems(context);
    context.toggleableFeatures = (context.items.features || []).filter((row) => row.toggleable);
    this._prepareInventoryContext(context);

    // Resolve each embedded faction against its canonical world Faction item so Gear % / name stay live,
    // and build the one-click add picker excluding already-attached factions.
    const allWorldFactions = (game.items ?? []).filter((i) => i.type === "faction");
    const existingFactionSourceIds = new Set();
    const existingFactionNames = new Set();
    for (const f of context.items.factions) {
      const rawName = String(f.name ?? "").trim().toLowerCase();
      if (rawName) existingFactionNames.add(rawName);
      for (const src of getFactionSourceUuids(f)) existingFactionSourceIds.add(src);
      const resolved = resolveEffectiveFaction(f, allWorldFactions);
      f.name = resolved.name;
      if (resolved.img) f.img = resolved.img;
      f.system = { ...(f.system ?? {}), gearPct: resolved.gearPct, description: resolved.description };
      const rel = readFactionRelations(resolved.master ?? f);
      if (rel.enabled) {
        const names = new Map(allWorldFactions.map((w) => [w.uuid, w.name]));
        f.system.gearPct = rel.samePct;
        f.relations = {
          rows: rel.relations
            .map((r) => ({
              name: names.get(r.uuid) ?? r.name,
              pct: r.pct,
              text: r.pct > 0 ? `+${r.pct}%` : `${r.pct}%`,
              label: describeRelationPct(r.pct),
              tone: r.pct < 0 ? "is-liked" : r.pct > 0 ? "is-disliked" : "",
            }))
            .sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name)),
        };
      }
      if (resolved.master?.uuid) existingFactionSourceIds.add(resolved.master.uuid);
      const resolvedName = String(resolved.name ?? "").trim().toLowerCase();
      if (resolvedName) existingFactionNames.add(resolvedName);
    }
    context.hasWorldFactions = allWorldFactions.length > 0;
    context.availableWorldFactions = allWorldFactions
      .filter((f) => {
        if (existingFactionSourceIds.has(f.uuid)) return false;
        const nm = String(f.name ?? "").trim().toLowerCase();
        if (nm && existingFactionNames.has(nm)) return false;
        return true;
      })
      .map((f) => {
        const rel = readFactionRelations(f);
        const gearPct = rel.enabled ? rel.samePct : Number(f.system?.gearPct) || 0;
        return { id: f.id, name: f.name, gearPct, hasPct: gearPct !== 0 };
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    if (this.actor.type === "npc") {
      const typeLabels = {
        weapon: "Weapon",
        armor: "Armor",
        equipment: "Equipment",
        consumable: "Consumable",
      };
      const stock = [];
      for (const item of this.actor.items) {
        if (!isMerchantTradableItem(item)) continue;
        const service = isServiceItem(item);
        const unlimitedService = service && isUnlimitedService(item);
        const rawQty = item.system?.quantity;
        const qty = rawQty === undefined || rawQty === null || rawQty === "" ? 1 : Math.max(0, Math.floor(Number(rawQty) || 0));
        const price = Math.max(0, Number(item.system?.price) || 0);
        stock.push({
          id: item.id,
          name: item.name,
          img: item.img || "icons/svg/item-bag.svg",
          type: item.type,
          typeLabel: service ? "Service" : (typeLabels[item.type] ?? item.type),
          isService: service,
          unlimitedService,
          qty,
          price,
        });
      }
      stock.sort((a, b) => {
        if (a.isService !== b.isService) return a.isService ? -1 : 1;
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      });
      context.merchantStock = stock;

      const existingServiceNames = new Set(
        this.actor.items.filter(isServiceItem).map((i) => String(i.name || "").trim().toLowerCase())
      );
      context.availableMerchantServices = SRD_NPC_SERVICES
        .filter((s) => !existingServiceNames.has(s.name.toLowerCase()))
        .map((s) => ({
          key: s.key,
          name: s.name.replace(/^Service:\s*/i, ""),
          priceLabel: `${Number(s.price).toLocaleString("en-US")} gp`,
        }));

      context.availableMerchantWorldItems = (game.items ?? [])
        .filter((i) => isMerchantTradableItem(i))
        .map((i) => {
          const p = Number(i.system?.price) || 0;
          return {
            id: i.id,
            name: i.name,
            typeLabel: typeLabels[i.type] ?? i.type,
            priceLabel: `${p} gp`,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    }

    // Enrich biography HTML
    const enricher = foundry.applications.ux.TextEditor.implementation;
    context.enrichedBiography = await enricher.enrichHTML(
      context.system.details?.biography || "",
      { async: true }
    );
    context.enrichedNotes = await enricher.enrichHTML(
      context.system.details?.notes || "",
      { async: true }
    );
    context.raceTradeMods = this._raceTradeRowsForDisplay(this.actor);
    context.raceModsSelling = this._raceModsSellingForDisplay(this.actor);

    // Build skill list for the template
    const skillList = [];
    const pushSkillRow = (key, skillDef, extras = {}) => {
      const skillData = context.system.skills?.[key] || { ranks: 0, misc: 0, classSkill: false };
      const abilityMod = context.system.abilities?.[skillDef.ability]?.mod || 0;
      skillList.push({
        key,
        label: skillDef.label,
        ability: skillDef.ability.toUpperCase(),
        abilityMod,
        ranks: skillData.ranks || 0,
        misc: skillData.misc || 0,
        circumstance: skillData.circumstance || 0,
        competence: skillData.competence || 0,
        insight: skillData.insight || 0,
        effectBonus: skillData.effectBonus || 0,
        total: skillData.total || 0,
        classSkill: skillData.classSkill || false,
        untrained: skillDef.untrained,
        synergy: skillData.synergy || 0,
        armorCheckPenalty: skillData.armorCheckPenalty || 0,
        take10: skillData.take10 === null ? "—" : (skillData.take10 ?? 0),
        take20: skillData.take20 || 0,
        untrainedBlocked: !!skillData.untrainedBlocked,
        noCheck: !!skillData.noCheck,
        parent: extras.parent || "",
        specialty: extras.specialty || "",
        isSpecialty: Boolean(extras.isSpecialty),
        canAddSpecialty: Boolean(extras.canAddSpecialty),
      });
    };
    for (const [key, skillDef] of Object.entries(characterSkillCatalog(context.system.skills))) {
      pushSkillRow(key, skillDef, { canAddSpecialty: isSpecialtyParentKey(key) });
      for (const spec of listSkillSpecialties(context.system.skills, key)) {
        const specDef = skillDefinitionForKey(spec.key, context.system.skills);
        if (!specDef) continue;
        pushSkillRow(spec.key, specDef, {
          isSpecialty: true,
          parent: spec.parent,
          specialty: spec.specialty,
        });
      }
    }
    context.skillList = skillList;

    const autoConditions = new Set(this.actor.getFlag?.("cts-dnd-35", "autoConditions") ?? []);
    context.statusConditionRows = CTSDND35.statusConditions.map(({ key, label, img, summary }) => ({
      key,
      label,
      img: img || "icons/svg/aura.svg",
      summary: summary || label,
      on: !!(context.system.details?.status?.conditions?.[key]),
      auto: autoConditions.has(key),
      positive: key === LEVEL_UP_STATUS_KEY,
    }));
    context.activeConditions = context.statusConditionRows.filter((row) => row.on);
    context.isLootable = isActorLootable(this.actor);
    context.canPlaceOnMap = canOfferPlaceOnMap({ actor: this.actor });

    const spellBuckets = context.items?.spells ?? {};
    const flatSpells = Object.values(spellBuckets).flat();
    context.hasActorSpells = flatSpells.length > 0;
    context.isStatusSpellsTab = this._statusSubTab === "spells";
    context.detailsSubTab = this._detailsSubTab || "identity";
    context.languageSummary = this._languageSummary();
    context.languageOpenSlots = context.languageSummary.openSlots || 0;
    if (this.actor.type === "character") {
      const currentDeity = this.actor.system?.details?.deity || "";
      const customMode = this._deityCustomMode === true || (Boolean(String(currentDeity).trim()) && !findDeity(currentDeity));
      context.deityPicker = buildDeityPicker({
        current: currentDeity,
        setting: this._deitySettingFilter,
        alignment: this._deityAlignmentFilter,
        sort: this._deitySort,
        customMode,
        label: "Deity",
        disabled: !this.isEditable,
      });
      context.headerDeityPicker = buildDeityPicker({
        current: currentDeity,
        setting: this._deitySettingFilter,
        alignment: this._deityAlignmentFilter,
        sort: this._deitySort,
        customMode,
        compact: true,
        hideLabel: true,
        disabled: !this.isEditable,
      });
    }

    if (this.actor.type === "character" || this.actor.type === "npc") {
      const classTabs = buildClassTabEntries({
        classes: context.items.classes,
        features: [...(context.items.features || []), ...(context.items.domains || [])],
        spells: flatSpells,
        spellcastingSummary: context.system.spellcasting?.summary ?? [],
        specialClasses: context.system.specialClasses ?? null,
        actorSystem: context.system,
        sacrificedDomains: getSacrificedDomains(this.actor),
        config: CTSDND35,
      });
      await Promise.all(
        classTabs.map(async (entry) => {
          if (entry.hasDescription) {
            entry.enrichedDescription = await enricher.enrichHTML(entry.rawDescription, { async: true });
          }
        }),
      );
      context.classTabs = classTabs;
      context.classLevelSummary = formatClassLevelSummary(classTabs);
    } else {
      context.classTabs = [];
      context.classLevelSummary = "";
    }

    context.sheetVisualTheme = game.settings.get("cts-dnd-35", "actorSheetVisualTheme") || "angled";
    context.isGM = Boolean(game.user?.isGM);
    context.partyWindowMember = this.actor?.getFlag?.("cts-dnd-35", "partyWindow") === true;
    context.canGmAddItems = Boolean(this.isEditable && game.user?.isGM);
    context.gmAddKinds = [
      { kind: "class", label: "Class", title: "Add a class to this character" },
      { kind: "feat", label: "Feat", title: "Add a feat to this character" },
      { kind: "flaw", label: "Flaw", title: "Add a flaw to this character" },
      { kind: "feature", label: "Feature", title: "Add a feature to this character" },
      { kind: "domain", label: "Domain", title: "Add a domain to this character" },
      { kind: "spell", label: "Spell", title: "Add a spell to this character" },
      { kind: "gear", label: "Gear", title: "Add gear to this character" },
      { kind: "template", label: "Template", title: "Add a creature template to this character" },
    ];
    const hr = getHouseRules();
    context.stackAllBonuses = Boolean(hr.stackAllBonuses);
    context.classLevelXp = Boolean(hr.classLevelXp);
    context.classXp = context.system.details?.classXp ?? { enabled: true, classLevelXp: context.classLevelXp, rows: [], characterRow: null, classTotalXp: 0, classTotalXpFormatted: "0", poolXp: 0, poolXpFormatted: "0", laXp: 0, laXpFormatted: "0", laPercent: 0, allocatedPercent: 0, totalXp: 0, totalXpFormatted: "0", totalPercent: 0, poolPercent: 0, isBalanced: true, isOverAllocated: false, readyClasses: [], anyReady: false, xpCurve: hr.xpCurve, xpCurveLabel: "", multiplier: 1, multiplierLabel: "1×", hasMultiplier: false, nextUnlockCost: 0, requireTrainerForNewClass: false, classUnlockXpBase: 0, levelAdjustment: 0, nextBuyoffCost: 0, nextBuyoffCostFormatted: "0", buyoffReady: false };
    context.classXpTable = buildClassXpTable(20, { curve: context.classXp.xpCurve || hr.xpCurve, multiplier: context.classLevelXp ? (context.classXp.multiplier || 1) : 1 });
    if (context.classLevelXp && context.classTabs.length) {
      const xpById = new Map((context.classXp.rows ?? []).map((r) => [r.id, r]));
      for (const entry of context.classTabs) {
        const xpRow = xpById.get(entry.id) || null;
        if (xpRow) entry.classXp = xpRow;
      }
    }
    context.isLevel0Origin = Boolean(this.actor.getFlag?.("cts-dnd-35", "level0Origin"));
    context.isLevel0PendingFreeLevel1 = Boolean(
      context.isLevel0Origin &&
      this.actor.getFlag?.("cts-dnd-35", "level0PendingFreeLevel1") &&
      Number(context.system?.details?.level?.value || 0) === 0
    );
    context.canOpenCharacterWizard = canOpenCharacterWizard(this.actor);
    context.characterWizardButtonTitle = context.canOpenCharacterWizard && Number(context.system?.details?.level?.value || 0) > 0
      ? "Reopen the Character Wizard to tweak this character before gaining a level"
      : "Open the Character Wizard";
    context.procedures = PROCEDURES;
    context.rideTasks = RIDE_TASKS;
    const linkedMount = linkedMountActor(this.actor);
    context.mountSummary = linkedMount
      ? {
          linked: true,
          name: linkedMount.name,
          speed: linkedMount.system?.attributes?.speed?.land?.total || 0,
          hp: linkedMount.system?.attributes?.hp?.value || 0,
          hpMax: linkedMount.system?.attributes?.hp?.max || 0,
        }
      : { linked: false };
    context.isMountCreature = this.actor.type === "npc";
    if (this.actor.type === "vehicle") {
      const vehicleCtx = vehicleSheetContext(this.actor);
      const kind = vehicleCtx.vehicle.kind;
      const speed = kind === "void"
        ? this.actor.system?.attributes?.speed?.fly?.total
        : kind === "water"
          ? this.actor.system?.attributes?.speed?.swim?.total
          : kind === "air"
            ? this.actor.system?.attributes?.speed?.fly?.total
            : this.actor.system?.attributes?.speed?.land?.total;
      context.vehicleSummary = { ...vehicleCtx, speed: speed || 0 };
    }

    context.editable = this.isEditable;
    context.canEditXp = Boolean(this.isEditable && game.user?.isGM);

    context.fullPage = usesFullPageLayout(this.actor);

    return context;
  }

  /**
   * Organize items into categories for the sheet.
   */
  _organizeItems(context) {
    const items = {
      weapons: [],
      armor: [],
      equipment: [],
      consumables: [],
      feats: [],
      flaws: [],
      factions: [],
      templates: [],
      domains: [],
      features: [],
      racialFeatures: [],
      sheetFeatures: [],
      spells: {},
      classes: [],
      attacks: [],
      buffs: [],
    };

    for (const item of this.actor.items) {
      const i = item.toObject();
      i.img = i.img || foundry.documents.BaseItem.DEFAULT_ICON;
      if (item.system?.derived) {
        i.system ??= {};
        i.system.derived = item.system.derived;
      }
      const equipped = i.system?.equipped;
      i.equippedChecked =
        i.type === "weapon"
          ? equipped !== false && equipped !== "false"
          : equipped === true || equipped === "true";
      i.statusText = statusSummary(item.system).join(", ");
      if (i.type === "armor") i.acpMag = armorCheckPenaltyBaseMagnitude(item.system);
      if (["weapon", "armor", "equipment", "consumable"].includes(i.type)) {
        applyInventoryWeightDisplay(i, getHouseRules().itemWeightPercent);
      }
      i.isLightSource = Boolean(item.system?.isLightSource);
      if (["weapon", "armor", "equipment", "consumable"].includes(i.type)) {
        i.packed = Boolean(itemContainerId(item));
        i.containerId = itemContainerId(item);
        i.canPack = !isContainerItem(item);
        i.showEquip = i.type !== "consumable";
        if (i.type === "weapon") {
          i.inventoryMeta = i.system?.derived?.attackLabel || "";
          i.inventoryMetaTitle = i.system?.derived?.damageFormula || "";
        } else if (i.type === "armor") {
          const ac = i.system?.acBonus ? `+${i.system.acBonus} AC` : "";
          const acp = i.acpMag ? ` · ACP −${i.acpMag}` : "";
          i.inventoryMeta = `${i.system?.armorType || ""} ${ac}${acp}`.trim();
        } else {
          i.inventoryMeta = `x${i.system?.quantity ?? 1}`;
        }
      }

      switch (i.type) {
        case "weapon": items.weapons.push(i); break;
        case "armor": items.armor.push(i); break;
        case "equipment": items.equipment.push(i); break;
        case "consumable": items.consumables.push(i); break;
        case "feat":
          if (isFlawItem(i)) items.flaws.push(i);
          else items.feats.push(i);
          break;
        case "faction": items.factions.push(i); break;
        case "template": items.templates.push(i); break;
        case "feature":
          i.toggleable = featureIsToggleable(item);
          i.featureOn = featureIsOn(item);
          if (isDomainItem(i)) {
            i.domainData = resolveDomainData(i, characterSkillCatalog(this.actor.system?.skills));
            items.domains.push(i);
          } else {
            items.features.push(i);
          }
          break;
        case "class": {
          const xpRow = this.actor.system?.details?.classXp?.rows?.find((r) => r.id === i._id);
          if (xpRow) i.classXp = xpRow;
          items.classes.push(i);
          break;
        }
        case "attack": items.attacks.push(i); break;
        case "buff": items.buffs.push(i); break;
        case "aura": items.buffs.push(i); break;
        case "spell": {
          const level = i.system.spellLevel || 0;
          if (!items.spells[level]) items.spells[level] = [];
          items.spells[level].push(i);
          break;
        }
      }
    }

    const raceLabel = String(this.actor.system?.details?.race || "").trim().toLowerCase();
    const classNames = new Set(items.classes.map((cls) => String(cls.name || "").trim().toLowerCase()).filter(Boolean));
    for (const feat of items.features) {
      const featureType = String(feat.system?.featureType || "").trim().toLowerCase();
      const source = String(feat.system?.classSource || feat.system?.source || "").trim().toLowerCase();
      const racial = feat.flags?.["cts-dnd-35"]?.racialTrait === true
        || featureType === "racial"
        || Boolean(raceLabel && source === raceLabel);
      if (racial) {
        items.racialFeatures.push(feat);
        continue;
      }
      const classFeature = featureType === "class" || Boolean(source && classNames.has(source));
      if (!classFeature) items.sheetFeatures.push(feat);
    }

    const sortBy = this._inventorySort || "type";
    const weightPercent = getHouseRules().itemWeightPercent;
    items.weapons = sortInventoryItems(items.weapons, sortBy === "type" ? "name" : sortBy, weightPercent);
    items.armor = sortInventoryItems(items.armor, sortBy === "type" ? "name" : sortBy, weightPercent);
    items.equipment = sortInventoryItems(items.equipment, sortBy === "type" ? "name" : sortBy, weightPercent);
    items.consumables = sortInventoryItems(items.consumables, sortBy === "type" ? "name" : sortBy, weightPercent);

    return items;
  }

  _prepareInventoryContext(context) {
    const sortBy = this._inventorySort || "type";
    const weightPercent = normalizeItemWeightPercent(getHouseRules().itemWeightPercent);
    context.inventorySort = sortBy;
    context.itemWeightPercent = weightPercent;
    context.itemWeightScaled = weightPercent !== 100;
    context.itemWeightPercentHint = weightPercent === 100
      ? ""
      : game.i18n.format("CTSDND35.InventoryLoadWeightPercentHint", { percent: weightPercent });
    const organized = organizeContainerInventory(this.actor.items, weightPercent);
    const packed = organized.packedIds;
    const loose = (row) => !packed.has(String(row._id));
    context.items.weapons = context.items.weapons.filter(loose);
    context.items.armor = context.items.armor.filter(loose);
    context.items.equipment = context.items.equipment.filter((row) => loose(row) && !isContainerItem(row));
    context.items.consumables = context.items.consumables.filter(loose);

    const byId = new Map();
    for (const list of [context.items.weapons, context.items.armor, context.items.equipment, context.items.consumables]) {
      for (const row of list) byId.set(String(row._id), row);
    }
    for (const item of this.actor.items) {
      if (!["weapon", "armor", "equipment", "consumable"].includes(item.type)) continue;
      if (byId.has(item.id)) continue;
      const packedRow = item.toObject();
      packedRow.img = packedRow.img || foundry.documents.BaseItem.DEFAULT_ICON;
      if (item.system?.derived) {
        packedRow.system ??= {};
        packedRow.system.derived = item.system.derived;
      }
      const equipped = packedRow.system?.equipped;
      packedRow.equippedChecked =
        packedRow.type === "weapon"
          ? equipped !== false && equipped !== "false"
          : equipped === true || equipped === "true";
      packedRow.statusText = statusSummary(item.system).join(", ");
      if (packedRow.type === "armor") packedRow.acpMag = armorCheckPenaltyBaseMagnitude(item.system);
      applyInventoryWeightDisplay(packedRow, weightPercent);
      packedRow.isLightSource = Boolean(item.system?.isLightSource);
      packedRow.packed = Boolean(itemContainerId(item));
      packedRow.containerId = itemContainerId(item);
      packedRow.canPack = !isContainerItem(item);
      packedRow.showEquip = packedRow.type !== "consumable";
      if (packedRow.type === "weapon") {
        packedRow.inventoryMeta = packedRow.system?.derived?.attackLabel || "";
        packedRow.inventoryMetaTitle = packedRow.system?.derived?.damageFormula || "";
      } else if (packedRow.type === "armor") {
        const ac = packedRow.system?.acBonus ? `+${packedRow.system.acBonus} AC` : "";
        const acp = packedRow.acpMag ? ` · ACP −${packedRow.acpMag}` : "";
        packedRow.inventoryMeta = `${packedRow.system?.armorType || ""} ${ac}${acp}`.trim();
      } else {
        packedRow.inventoryMeta = `x${packedRow.system?.quantity ?? 1}`;
      }
      byId.set(item.id, packedRow);
    }

    context.inventoryContainers = organized.containers.map((row) => {
      const item = byId.get(String(row.id)) || row.item;
      return {
        id: row.id,
        item,
        children: row.children.map((child) => byId.get(String(child.id || child._id))).filter(Boolean),
        capacityLb: row.capacityLb,
        weightLb: row.weightLb,
        capacityLabel: row.capacityLabel,
        overCapacity: row.overCapacity,
        collapsed: this._collapsedContainers.has(String(row.id)),
      };
    });
    context.inventoryContainerChoices = organized.containers.map((row) => ({
      id: row.id,
      name: row.item?.name || "Container",
    }));
    context.inventoryHasContainers = context.inventoryContainerChoices.length > 0;
  }

  async _placeItemInContainer(item, containerId) {
    if (!item || !this.isEditable) return false;
    const id = String(containerId || "").trim();
    if (!id) {
      if (itemContainerId(item)) await item.update(unpackItemPatch());
      return true;
    }
    const container = this.actor.items.get(id);
    if (!container) return false;
    const weightPercent = getHouseRules().itemWeightPercent;
    const organized = organizeContainerInventory(this.actor.items, weightPercent);
    const row = organized.containers.find((entry) => entry.id === container.id);
    const alreadyInside = itemContainerId(item) === container.id;
    const currentWeight = alreadyInside
      ? Math.max(0, (row?.weightLb ?? 0) - scaleItemWeightLb(itemListedWeightLb(item), weightPercent))
      : (row?.weightLb ?? 0);
    const check = canPlaceInContainer(item, container, currentWeight, weightPercent);
    if (!check.ok) {
      ui.notifications?.warn(check.reason);
      return false;
    }
    await item.update(packItemPatch(container.id));
    return true;
  }

  _raceTradeRowsForDisplay(actor) {
    const stored = actor.system?.details?.raceTradeMods;
    if (!Array.isArray(stored) || !stored.length) return [{ race: "", tradePct: 0, notes: "" }];
    const rows = stored.map((r) => ({
      race: r?.race ?? "",
      tradePct: Number(r?.tradePct) || 0,
      notes: r?.notes ?? "",
    }));
    return rows.length ? rows : [{ race: "", tradePct: 0, notes: "" }];
  }

  _raceModsSellingForDisplay(actor) {
    const stored = actor.system?.details?.raceModsSelling;
    if (!Array.isArray(stored) || !stored.length) return [{ race: "", tradePct: 0, notes: "" }];
    const rows = stored.map((r) => ({
      race: r?.race ?? "",
      tradePct: Number(r?.tradePct) || 0,
      notes: r?.notes ?? "",
    }));
    return rows.length ? rows : [{ race: "", tradePct: 0, notes: "" }];
  }

  _normalizeRaceTradeSubmitData(details) {
    if (!details) return;
    let rm = details.raceTradeMods;
    if (rm && typeof rm === "object" && !Array.isArray(rm)) {
      rm = Object.keys(rm)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => rm[k]);
    }
    if (Array.isArray(rm)) {
      details.raceTradeMods = rm
        .map((r) => ({
          race: String(r?.race ?? "").trim(),
          tradePct: Number(r?.tradePct) || 0,
          notes: String(r?.notes ?? "").trim(),
        }))
        .filter((r) => r.race.length > 0 || r.tradePct !== 0 || r.notes.length > 0);
    }
    let ms = details.raceModsSelling;
    if (ms && typeof ms === "object" && !Array.isArray(ms)) {
      ms = Object.keys(ms)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => ms[k]);
    }
    if (Array.isArray(ms)) {
      details.raceModsSelling = ms
        .map((r) => ({
          race: String(r?.race ?? "").trim(),
          tradePct: Number(r?.tradePct) || 0,
          notes: String(r?.notes ?? "").trim(),
        }))
        .filter((r) => r.race.length > 0 || r.tradePct !== 0 || r.notes.length > 0);
    }
  }

  /** @override */
  async _onEditImage(event) {
    const attr = event.currentTarget?.dataset?.edit;
    if (attr === "img") {
      if (!this.isEditable) return;
      event.preventDefault();
      return promptActorPortrait(this.actor, { token: this.token ?? null });
    }
    return super._onEditImage(event);
  }

  /** @override */
  async _updateObject(event, formData) {
    const updateData =
      formData && typeof formData === "object" && formData.system !== undefined
        ? foundry.utils.deepClone(formData)
        : foundry.utils.expandObject(formData);
    if (!game.user?.isGM && updateData.system?.details) {
      if (updateData.system.details.level && typeof updateData.system.details.level === "object") {
        delete updateData.system.details.level.xp;
      }
      delete updateData.system.details.spellCraftingXpPool;
      delete updateData.system.details.laBuyoffXp;
      delete updateData.system.details.xpValue;
    }
    if (updateData.system?.details) this._normalizeRaceTradeSubmitData(updateData.system.details);
    if (updateData.system?.merchant) this._normalizeMerchantSubmitData(updateData.system.merchant);
    if (updateData.system?.questGiver) this._normalizeQuestGiverSubmitData(updateData.system.questGiver);
    this._normalizeIndexedArrays(updateData.system?.attributes);
    return super._updateObject(event, updateData);
  }

  _normalizeIndexedArrays(attributes) {
    if (!attributes || typeof attributes !== "object") return;
    const toArray = (raw) => {
      if (Array.isArray(raw)) return raw;
      if (!raw || typeof raw !== "object") return raw;
      return Object.keys(raw)
        .sort((a, b) => Number(a) - Number(b))
        .map((k) => raw[k]);
    };
    if (attributes.dr && !Array.isArray(attributes.dr) && typeof attributes.dr === "object") {
      attributes.dr = toArray(attributes.dr);
    }
    if (attributes.hp?.tempSources && !Array.isArray(attributes.hp.tempSources) && typeof attributes.hp.tempSources === "object") {
      attributes.hp.tempSources = toArray(attributes.hp.tempSources);
    }
  }

  _normalizeMerchantSubmitData(merchant) {
    if (!merchant || typeof merchant !== "object") return;
    merchant.enabled = merchant.enabled === true || merchant.enabled === "true";
    merchant.purchaseOnly = merchant.purchaseOnly === true || merchant.purchaseOnly === "true";
    if (merchant.buyMultiplier != null && merchant.buyMultiplier !== "") {
      const n = Number(merchant.buyMultiplier);
      merchant.buyMultiplier = Number.isFinite(n) ? Math.max(0, n) : 1;
    }
    if (merchant.sellMultiplier != null && merchant.sellMultiplier !== "") {
      const n = Number(merchant.sellMultiplier);
      merchant.sellMultiplier = Number.isFinite(n) ? Math.max(0, n) : 0.5;
    }
  }

  _normalizeQuestGiverSubmitData(questGiver) {
    if (!questGiver || typeof questGiver !== "object") return;
    questGiver.enabled = questGiver.enabled === true || questGiver.enabled === "true";
    questGiver.quests = normalizeQuestList(questGiver.quests);
  }

  /** Buyer for shop UI: controlled token character, assigned character, or first owned PC. */
  _resolveMerchantBuyerActor() {
    return resolveDefaultMerchantBuyer(this.actor?.uuid);
  }

  /* -------------------------------------------- */

  /** @override */
  async _onChangeInput(event) {
    const classList = event?.target?.classList;
    if (classList?.contains?.("cts-faction-add-select") || classList?.contains?.("cts-merchant-add-item-select")) {
      return;
    }
    return super._onChangeInput(event);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    html.find(".cts-limited-talk").click((ev) => {
      ev.preventDefault();
      TalkApp.open(this.actor);
    });
    if (this.isEditable && !this._grantingArtificerInfusions) {
      this._grantingArtificerInfusions = true;
      grantArtificerInfusions(this.actor)
        .catch((err) => console.warn("CTS D&D 3.5 | Artificer infusion grant failed", err))
        .finally(() => {
          this._grantingArtificerInfusions = false;
        });
    }

    const form = this.form;
    const dropRoot = this.element?.[0] ?? form;
    if (dropRoot && !dropRoot.dataset.ctsDragAccept) {
      dropRoot.dataset.ctsDragAccept = "1";
      dropRoot.addEventListener(
        "dragover",
        (ev) => {
          if (!this.isEditable) return;
          ev.preventDefault();
          try {
            ev.dataTransfer.dropEffect = "copy";
          } catch {
            /* ignore */
          }
        },
        { passive: false },
      );
    }

    const bindDropHighlightEl = (zone) => {
      if (!zone || zone.dataset.ctsDropHighlightBound) return;
      zone.dataset.ctsDropHighlightBound = "1";
      let dragDepth = 0;
      const clearHighlight = () => {
        dragDepth = 0;
        zone.classList.remove("is-drag-over");
      };
      zone.addEventListener("dragenter", () => {
        if (!this.isEditable) return;
        dragDepth += 1;
        zone.classList.add("is-drag-over");
      });
      zone.addEventListener("dragleave", () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) zone.classList.remove("is-drag-over");
      });
      zone.addEventListener("drop", clearHighlight);
      zone.addEventListener("dragend", clearHighlight);
    };
    const bindDropHighlight = (selector) => {
      bindDropHighlightEl(form?.querySelector(selector));
    };
    bindDropHighlight(".cts-status-buffs");
    bindDropHighlight(".cts-factions-column");
    bindDropHighlight(".cts-merchant-stock");
    bindDropHighlight(".cts-inventory-tab");
    html.find(".cts-container-card").each((_, el) => bindDropHighlightEl(el));

    // Rollable ability checks
    html.on("click", ".ability-roll", this._onAbilityRoll.bind(this));

    // Rollable saves
    html.on("click", ".save-roll", this._onSaveRoll.bind(this));

    // Rollable initiative
    html.on("click", ".init-roll", this._onInitRoll.bind(this));

    // Rollable skills
    html.on("click", ".skill-roll", this._onSkillRoll.bind(this));
    html.on("click", ".skill-info", this._onSkillInfo.bind(this));
    html.on("contextmenu", ".skill-roll", this._onSkillInfo.bind(this));
    html.on("change", ".cts-language-pick", this._onAddLanguage.bind(this));
    html.on("click", ".cts-language-remove", this._onRemoveLanguage.bind(this));
    html.on("click", ".cts-language-apply-racial", this._onApplyRacialLanguages.bind(this));
    html.on("change", ".cts-language-slot", this._onLanguageSlot.bind(this));
    html.on("click", ".cts-language-override", this._onLanguageOverride.bind(this));
    html.on("change", ".cts-master-linguist-level", this._onMasterLinguistLevel.bind(this));
    html.on("click", ".skill-specialty-add", this._onAddSkillSpecialty.bind(this));
    html.on("click", ".skill-specialty-remove", this._onRemoveSkillSpecialty.bind(this));

    // Toggle buff active state
    html.on("change", ".cts-item-equipped", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable) return;
      const itemId = ev.currentTarget.dataset.itemId;
      const item = this.actor.items.get(itemId);
      if (!item) return;
      const equipped = Boolean(ev.currentTarget.checked);
      const patch = { "system.equipped": equipped };
      if (equipped && itemContainerId(item)) patch["system.containerId"] = "";
      await item.update(patch);
    });

    html.on("change", ".cts-inventory-sort-select", (ev) => {
      ev.preventDefault();
      this._inventorySort = String(ev.currentTarget.value || "type");
      this.render(false);
    });

    html.on("click", ".cts-container-toggle", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const id = String(ev.currentTarget.dataset.containerId || "");
      if (!id) return;
      if (this._collapsedContainers.has(id)) this._collapsedContainers.delete(id);
      else this._collapsedContainers.add(id);
      this.render(false);
    });

    html.on("change", ".cts-inventory-put", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable) return;
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      await this._placeItemInContainer(item, ev.currentTarget.value);
    });

    html.on("click", ".cts-inventory-take-out", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable) return;
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      await item.update(unpackItemPatch());
    });

    html.on("click", ".cts-buff-toggle", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item || item.type !== "buff") return;
      const cur = item.system?.active === true || item.system?.active === "true";
      await item.update({ "system.active": !cur });
    });

    html.on("click", ".cts-feature-toggle", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable) return;
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item || item.type !== "feature" || !featureIsToggleable(item)) return;
      if (parseMartialManeuver(item)?.stance) {
        await setMartialStance(this.actor, item, !featureIsOn(item));
        return;
      }
      await item.update({
        "system.toggleable": true,
        "system.active": !featureIsOn(item),
      });
    });

    // Rollable item
    html.on("click", ".item-roll", (ev) => {
      ev.preventDefault();
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (item) item.roll(ev);
    });

    // Accessible on non-editable sheets (e.g., player looting a corpse or browsing a merchant)
    html.find(".cts-open-loot").click((ev) => {
      ev.preventDefault();
      LootApp.open(this.actor);
    });

    html.find(".cts-open-merchant-shop").click((ev) => {
      ev.preventDefault();
      if (this.actor.type !== "npc") return;
      const en = this.actor.system?.merchant?.enabled;
      if (!(en === true || en === "true")) {
        ui.notifications.warn(game.i18n.localize("CTSDND35.MerchantErrorNotEnabled"));
        return;
      }
      const buyer = this._resolveMerchantBuyerActor();
      if (!buyer) {
        ui.notifications.warn(game.i18n.localize("CTSDND35.MerchantErrorNoBuyer"));
        return;
      }
      MerchantApp.open(this.actor, buyer);
    });

    html.find(".cts-open-quest-board").click((ev) => {
      ev.preventDefault();
      if (this.actor.type !== "npc") return;
      QuestApp.open(this.actor);
    });

    html.find(".cts-quest-add").click(async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || this.actor.type !== "npc") return;
      const quests = normalizeQuestList(this.actor.system?.questGiver?.quests);
      quests.push({
        id: foundry.utils.randomID(),
        title: "New quest",
        summary: "",
        details: "",
        rewardGp: 0,
        rewardText: "",
        status: "available",
        acceptedBy: "",
      });
      await this.actor.update({
        "system.questGiver.enabled": true,
        "system.questGiver.quests": quests,
      });
    });

    html.find(".cts-quest-remove").click(async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || this.actor.type !== "npc") return;
      const index = Number(ev.currentTarget.dataset.questIndex);
      const quests = normalizeQuestList(this.actor.system?.questGiver?.quests).filter((_, i) => i !== index);
      await this.actor.update({ "system.questGiver.quests": quests });
    });

    const primaryTab = this._tabs?.[0];
    if (primaryTab?.active && html[0]) {
      const escaped = typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(primaryTab.active)
        : primaryTab.active.replace(/"/g, '\\"');
      if (!html[0].querySelector(`.sheet-tabs [data-tab="${escaped}"]`)) {
        primaryTab.activate("main");
      }
    }

    html.on("click", "[data-cts-jump-status]", () => {
      this._tabs?.[0]?.activate?.("status");
    });

    html.on("click", "[data-cts-jump-tab]", (ev) => {
      ev.preventDefault();
      const tab = ev.currentTarget.dataset.ctsJumpTab;
      if (tab) this._tabs?.[0]?.activate?.(tab);
    });

    html.on("click", ".cts-status-subtabs [data-cts-status-sub]", (ev) => {
      ev.preventDefault();
      const sub = ev.currentTarget.dataset.ctsStatusSub;
      if (!sub) return;
      this._statusSubTab = sub;
      const root = ev.currentTarget.closest(".cts-status-panel");
      if (!root) return;
      root.querySelectorAll(".cts-status-subtabs [data-cts-status-sub]").forEach((el) => {
        el.classList.toggle("active", el === ev.currentTarget);
      });
      root.querySelectorAll(".cts-status-subpane").forEach((pane) => {
        pane.classList.toggle("is-active", pane.dataset.ctsStatusSub === sub);
      });
    });

    html.on("click", ".cts-details-subtabs [data-cts-details-sub]", (ev) => {
      ev.preventDefault();
      const sub = ev.currentTarget.dataset.ctsDetailsSub;
      if (!sub) return;
      this._detailsSubTab = sub;
      const root = ev.currentTarget.closest(".cts-details-panel");
      if (!root) return;
      root.querySelectorAll(".cts-details-subtabs [data-cts-details-sub]").forEach((el) => {
        el.classList.toggle("active", el === ev.currentTarget);
      });
      root.querySelectorAll(".cts-details-subpane").forEach((pane) => {
        pane.classList.toggle("is-active", pane.dataset.ctsDetailsSub === sub);
      });
    });

    // Everything below here is only for editable sheets
    if (!this.isEditable) return;

    html.on("change", ".cts-deity-setting", (ev) => {
      ev.stopPropagation();
      this._deitySettingFilter = ev.currentTarget.value || "all";
      this.render();
    });
    html.on("change", ".cts-deity-alignment", (ev) => {
      ev.stopPropagation();
      this._deityAlignmentFilter = ev.currentTarget.value || "all";
      this.render();
    });
    html.on("change", ".cts-deity-sort", (ev) => {
      ev.stopPropagation();
      this._deitySort = ev.currentTarget.value || "setting";
      this.render();
    });
    html.on("change", ".cts-deity-select", async (ev) => {
      ev.stopPropagation();
      const value = String(ev.currentTarget.value ?? "");
      if (value === DEITY_CUSTOM_VALUE) {
        this._deityCustomMode = true;
        const current = String(this.actor.system?.details?.deity ?? "").trim();
        if (findDeity(current)) await this.actor.update({ "system.details.deity": "" });
        else this.render();
        return;
      }
      this._deityCustomMode = false;
      await this.actor.update({ "system.details.deity": value });
    });
    html.on("change", ".cts-deity-custom", async (ev) => {
      ev.stopPropagation();
      this._deityCustomMode = true;
      await this.actor.update({ "system.details.deity": String(ev.currentTarget.value ?? "").trim() });
    });

    // Edit item
    html.on("click", ".item-edit", (ev) => {
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item) return;
      if (item.type === "faction") {
        const master = findWorldMasterFaction(item);
        if (master && (game.user?.isGM || master.testUserPermission?.(game.user, "OBSERVER"))) {
          master.sheet.render(true);
          return;
        }
      }
      item.sheet.render(true);
    });

    html.on("click", ".domain-give-up-feat", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item || !isDomainItem(item)) return;
      await this._tradeDomainForFeat(item);
    });

    // Delete item
    html.on("click", ".item-delete", async (ev) => {
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item) return;
      if (item.type === "template") {
        await promptDeleteTemplate(this.actor, item);
        return;
      }
      item.delete();
      li.slideUp(200, () => this.render(false));
    });

    html.on("click", ".cts-actor-tpl-apply", async (ev) => {
      ev.preventDefault();
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item || item.type !== "template") return;
      await promptApplyTemplate(this.actor, item);
    });

    html.on("click", ".cts-actor-tpl-revert", async (ev) => {
      ev.preventDefault();
      const li = $(ev.currentTarget).closest(".item");
      const item = this.actor.items.get(li.data("item-id"));
      if (!item || item.type !== "template") return;
      await revertTemplateFromActor(this.actor, item);
    });

    html.on("click", ".cts-browse-templates", (ev) => {
      ev.preventDefault();
      CompendiumSearchApp.open({ category: "template" });
    });

    html.on("click", ".cts-gm-add-item", (ev) => {
      ev.preventDefault();
      if (!this.isEditable || !game.user?.isGM) return;
      const kind = ev.currentTarget.dataset.addKind || "feat";
      ActorAddItemDialog.open(this.actor, kind);
    });

    // Wizard buttons
    html.find(".open-wizard").click(ev => {
      ev.preventDefault();
      if (!canOpenCharacterWizard(this.actor)) {
        ui.notifications?.warn("The Character Wizard is only available until this character gains a level.");
        return;
      }
      new CharacterWizard(this.actor).render(true);
    });

    html.find(".cts-open-pdf-import").click(ev => {
      ev.preventDefault();
      PdfImportDialog.open({ actor: this.actor });
    });

    html.on("click", ".open-levelup", ev => {
      ev.preventDefault();
      const classItemId = ev.currentTarget.dataset.classItemId || "";
      new LevelUpWizard(this.actor, classItemId ? { classItemId } : {}).render(true);
    });

    // Prevent submitOnChange from re-rendering the actor sheet and wiping transient +XP input
    html.on("change", ".cts-class-xp-award-input", (ev) => {
      ev.stopPropagation();
    });

    html.on("keydown", ".cts-class-xp-award-input", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable || !game.user?.isGM) return;
      const container = ev.currentTarget.closest(".cts-class-xp-award-wrap");
      container?.querySelector(".cts-class-xp-award-btn")?.click();
    });

    html.on("change", ".cts-class-xp-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable || !game.user?.isGM) return;
      const itemId = ev.currentTarget.dataset.itemId;
      const item = this.actor.items.get(itemId);
      if (!item || item.type !== "class") return;
      const val = Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0));
      await item.update({ "system.xp": val });
    });

    html.on("change", ".cts-class-xp-pct-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable) return;
      const itemId = ev.currentTarget.dataset.itemId;
      const val = Math.max(0, Math.min(100, Math.round(Number(ev.currentTarget.value) || 0)));
      await setClassXpPercent(this.actor, itemId, val);
    });

    html.on("click", ".cts-class-xp-pct-step", async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (!this.isEditable) return;
      const btn = ev.currentTarget;
      const itemId = btn.dataset.itemId;
      const rawDelta = Number(btn.dataset.delta) || 0;
      if (!rawDelta) return;
      const step = ev.shiftKey ? (rawDelta > 0 ? 1 : -1) : rawDelta;
      const stepper = btn.closest(".cts-class-xp-pct-stepper");
      const input = stepper?.querySelector(".cts-class-xp-pct-input, .cts-character-xp-pct-input, .cts-la-buyoff-pct-input");
      const current = input
        ? Math.max(0, Math.min(100, Math.round(Number(input.value) || 0)))
        : Math.max(0, Math.min(100, Math.round(Number(this.actor.items.get(itemId)?.system?.xpPercent) || 0)));
      const next = Math.max(0, Math.min(100, current + step));
      if (next === current) return;
      const kind = btn.dataset.kind || (itemId ? "class" : "");
      if (kind === "character") {
        await setCharacterXpPercent(this.actor, next);
        return;
      }
      if (kind === "la") {
        await setLaBuyoffPercent(this.actor, next);
        return;
      }
      if (!itemId) return;
      await setClassXpPercent(this.actor, itemId, next);
    });

    html.on("change", ".cts-spell-crafting-pool-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable || !game.user?.isGM) return;
      const val = Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0));
      await setActorSpellCraftingPool(this.actor, val);
    });

    html.on("change", ".cts-la-buyoff-xp-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable || !game.user?.isGM) return;
      const val = Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0));
      await setActorLaBuyoffXp(this.actor, val);
    });

    html.on("change", ".cts-character-xp-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable || !game.user?.isGM) return;
      const val = Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0));
      await setActorCharacterXp(this.actor, val);
    });

    html.on("change", ".cts-character-xp-pct-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable) return;
      const val = Math.max(0, Math.min(100, Math.round(Number(ev.currentTarget.value) || 0)));
      await setCharacterXpPercent(this.actor, val);
    });

    html.on("change", ".cts-la-buyoff-pct-input", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable) return;
      const val = Math.max(0, Math.min(100, Math.round(Number(ev.currentTarget.value) || 0)));
      await setLaBuyoffPercent(this.actor, val);
    });

    html.on("click", ".cts-class-xp-equal", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      await distributeEqualClassXpSplits(this.actor);
    });

    html.on("click", ".cts-class-xp-award-btn", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || !game.user?.isGM) return;
      const container = ev.currentTarget.closest(".cts-class-xp-award-wrap");
      const input = container?.querySelector(".cts-class-xp-award-input");
      const amount = Math.max(0, Math.floor(Number(input?.value) || 0));
      if (!amount) return;
      const result = await applyActorXpGain(this.actor, amount);
      if (input) input.value = "";
      if (result.totalAllocated > 0) {
        const parts = result.allocations
          .filter((a) => a.gained > 0)
          .map((a) => `${a.name} +${a.gained} (${a.percent}%)`);
        if (result.laGained > 0) {
          parts.push(`LA Buyoff +${result.laGained} (${result.laPercent}%)`);
        }
        if (result.poolGained > 0) {
          parts.push(`Spell & Crafting Pool +${result.poolGained} (${result.poolPercent}%)`);
        }
        ui.notifications?.info(`Awarded ${result.totalAllocated} XP: ${parts.join(", ")}.`);
      } else {
        ui.notifications?.warn("No XP destinations available.");
      }
    });

    html.find(".cts-open-combat-window").click((ev) => {
      ev.preventDefault();
      const token = this.token?.object ?? this.actor.getActiveTokens?.()?.[0] ?? null;
      CombatWindow.open({ attacker: this.actor, attackerToken: token });
    });

    html.on("click", ".cts-open-rest-dialog", (ev) => {
      ev.preventDefault();
      RestDialog.open(this.actor);
    });

    html.find(".cts-place-on-map").click((ev) => {
      ev.preventDefault();
      startPlaceActorOnMap(this.actor, { minimizeSheet: this });
    });

    html.on("click", ".cts-open-spellcasting-window", (ev) => {
      ev.preventDefault();
      const token = this.token?.object ?? this.actor.getActiveTokens?.()?.[0] ?? null;
      SpellcastingWindow.open({ caster: this.actor, casterToken: token });
    });

    html.on("change", ".cts-faction-add-select, .cts-merchant-add-item-select", (ev) => {
      ev.stopPropagation();
    });

    html.on("click", ".cts-faction-add-btn", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const row = ev.currentTarget.closest(".cts-faction-add-row");
      const sel = row?.querySelector(".cts-faction-add-select");
      const itemId = sel?.value;
      if (!itemId) return;
      const master = game.items?.get(itemId);
      if (!master || master.type !== "faction") return;
      await addActorToFaction(this.actor, master);
    });

    html.on("change", ".cts-party-window-member", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || !game.user?.isGM) return;
      const listed = Boolean(ev.currentTarget.checked);
      if (listed) await this.actor.setFlag("cts-dnd-35", "partyWindow", true);
      else await this.actor.unsetFlag("cts-dnd-35", "partyWindow");
    });

    html.on("click", ".cts-merchant-add-item-btn", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || this.actor.type !== "npc") return;
      const row = ev.currentTarget.closest(".cts-merchant-add-row");
      const sel = row?.querySelector(".cts-merchant-add-item-select");
      const itemId = sel?.value;
      if (!itemId) return;
      const src = game.items?.get(itemId);
      if (!src || !isMerchantTradableItem(src)) return;
      const data = src.toObject();
      delete data._id;
      const existing = findStackableTargetItem(this.actor.items, data);
      if (existing) {
        const curQty = Math.max(0, Math.floor(Number(existing.system?.quantity) || 0));
        await existing.update({ "system.quantity": curQty + 1 });
      } else {
        data.system = data.system && typeof data.system === "object" ? data.system : {};
        if (data.system.quantity === undefined || data.system.quantity === null || data.system.quantity === "") {
          data.system.quantity = 1;
        }
        await this.actor.createEmbeddedDocuments("Item", [data]);
      }
      if (sel) sel.value = "";
    });

    html.on("change", ".cts-merchant-add-service-select", (ev) => ev.stopPropagation());
    html.on("click", ".cts-merchant-add-service-btn", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable || this.actor.type !== "npc") return;
      const row = ev.currentTarget.closest(".cts-merchant-add-row");
      const sel = row?.querySelector(".cts-merchant-add-service-select");
      const key = sel?.value;
      if (!key) return;
      const preset = SRD_NPC_SERVICES.find((s) => s.key === key);
      if (!preset) return;
      const existing = this.actor.items.find(
        (i) => isServiceItem(i) && String(i.name || "").trim().toLowerCase() === preset.name.toLowerCase()
      );
      if (!existing) {
        await this.actor.createEmbeddedDocuments("Item", [buildServiceItemData(preset)]);
      }
      if (sel) sel.value = "";
    });

    html.on("change", ".cts-merchant-stock-qty", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable) return;
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      const val = Math.max(0, Math.floor(Number(ev.currentTarget.value) || 0));
      await item.update({ "system.quantity": val });
    });

    html.on("change", ".cts-merchant-stock-price", async (ev) => {
      ev.stopPropagation();
      if (!this.isEditable) return;
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      const raw = Number(ev.currentTarget.value);
      const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
      await item.update({ "system.price": val });
    });

    html.on("click", ".cts-open-compendium-search", (ev) => {
      ev.preventDefault();
      CompendiumSearchApp.open();
    });

    html.find(".cts-add-race-trade-row").click(async (ev) => {
      ev.preventDefault();
      const rows = [...(this.actor.system.details?.raceTradeMods || [])];
      rows.push({ race: "", tradePct: 0, notes: "" });
      await this.actor.update({ "system.details.raceTradeMods": rows });
      this.render(false);
    });

    html.find(".cts-remove-race-trade-row").click(async (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      const rows = [...(this.actor.system.details?.raceTradeMods || [])];
      rows.splice(idx, 1);
      await this.actor.update({ "system.details.raceTradeMods": rows });
      this.render(false);
    });

    html.find(".cts-add-race-selling-row").click(async (ev) => {
      ev.preventDefault();
      const rows = [...(this.actor.system.details?.raceModsSelling || [])];
      rows.push({ race: "", tradePct: 0, notes: "" });
      await this.actor.update({ "system.details.raceModsSelling": rows });
      this.render(false);
    });

    html.find(".cts-remove-race-selling-row").click(async (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      const rows = [...(this.actor.system.details?.raceModsSelling || [])];
      rows.splice(idx, 1);
      await this.actor.update({ "system.details.raceModsSelling": rows });
      this.render(false);
    });

    html.on("change", "input[data-sync-field]", async (ev) => {
      if (!this.isEditable) return;
      const input = ev.currentTarget;
      const field = input.dataset.syncField;
      if (!field) return;
      const raw = input.value;
      const target = this.form?.querySelector(`[name="${field}"]`);
      if (target) target.value = raw;
      const parsed = input.type === "number" ? Number(raw) : raw;
      if (input.type === "number" && !Number.isFinite(parsed)) return;
      await this.actor.update({ [field]: parsed });
    });

    html.find(".cts-add-temp-hp").click(async (ev) => {
      ev.preventDefault();
      const raw = this.actor.system.attributes?.hp?.tempSources;
      const src = Array.isArray(raw) ? foundry.utils.deepClone(raw) : [];
      src.push({ label: "", amount: 0 });
      await this.actor.update({ "system.attributes.hp.tempSources": src });
      this.render(false);
    });

    html.on("click", ".cts-slot-spend, .cts-slot-recover", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const key = ev.currentTarget.dataset.classKey;
      const level = String(ev.currentTarget.dataset.level ?? "");
      if (!key || key === "combined" || level === "") return;
      const summary = (this.actor.system.spellcasting?.summary || []).find((row) => row.key === key);
      const stored = foundry.utils.deepClone(this.actor.system.spellcasting?.classes?.[key] || {});
      stored.className = stored.className || summary?.className || key;
      stored.type = stored.type || summary?.type || "";
      stored.ability = stored.ability || summary?.ability || "";
      stored.casterLevel = stored.casterLevel ?? summary?.casterLevel ?? 0;
      stored.spellsPerDay = stored.spellsPerDay || {};
      stored.expended = stored.expended || {};
      const current = Math.max(0, Math.floor(Number(stored.expended[level]) || 0));
      const spend = ev.currentTarget.classList.contains("cts-slot-spend");
      stored.expended[level] = spend ? current + 1 : Math.max(0, current - 1);
      await this.actor.update({ [`system.spellcasting.classes.${key}`]: stored });
    });

    html.find(".cts-add-dr").click(async (ev) => {
      ev.preventDefault();
      const raw = this.actor.system.attributes?.dr;
      const rows = Array.isArray(raw) ? foundry.utils.deepClone(raw) : [];
      rows.push({ amount: 0, bypass: "" });
      await this.actor.update({ "system.attributes.dr": rows });
      this.render(false);
    });

    html.on("click", ".cts-remove-dr", async (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      const raw = this.actor.system.attributes?.dr;
      const rows = Array.isArray(raw) ? foundry.utils.deepClone(raw) : [];
      rows.splice(idx, 1);
      await this.actor.update({ "system.attributes.dr": rows });
      this.render(false);
    });

    html.on("click", ".cts-remove-temp-hp", async (ev) => {
      ev.preventDefault();
      const idx = Number(ev.currentTarget.dataset.index);
      const raw = this.actor.system.attributes?.hp?.tempSources;
      const src = Array.isArray(raw) ? foundry.utils.deepClone(raw) : [];
      src.splice(idx, 1);
      await this.actor.update({ "system.attributes.hp.tempSources": src });
      this.render(false);
    });

    html.on("click", ".cts-remove-cf-effect", async (ev) => {
      ev.preventDefault();
      const effectId = ev.currentTarget.dataset.effectId;
      if (!effectId) return;
      await removeCritFumbleEffectFromActor(this.actor, effectId);
      this.render(false);
    });

    html.on("click", ".cts-aoo-spend", async (ev) => {
      ev.preventDefault();
      const spent = Math.max(0, Math.floor(Number(this.actor.system.attributes?.combat?.aooSpent) || 0));
      await this.actor.update({ "system.attributes.combat.aooSpent": spent + 1 });
    });
    html.on("click", ".cts-aoo-reset", async (ev) => {
      ev.preventDefault();
      await this.actor.update({ "system.attributes.combat.aooSpent": 0 });
    });
    html.on("click", ".cts-turn-undead", (ev) => {
      ev.preventDefault();
      this._onTurnUndead();
    });
    html.on("click", ".cts-concentration", (ev) => {
      ev.preventDefault();
      this._onConcentration();
    });
    html.on("click", ".cts-maneuver", (ev) => {
      ev.preventDefault();
      this._onManeuver(ev.currentTarget.dataset.maneuver);
    });
    html.on("click", ".cts-apply-senses", async (ev) => {
      ev.preventDefault();
      await applySensesToTokens(this.actor);
      ui.notifications.info(`Senses applied for ${this.actor.name}.`);
    });
    html.on("click", ".cts-prepare-plus, .cts-prepare-minus", async (ev) => {
      ev.preventDefault();
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      const isPlus = ev.currentTarget.classList.contains("cts-prepare-plus");
      const current = Math.max(0, Math.floor(Number(item.system.derived?.prepared ?? item.system.prepared) || 0));
      const requested = isPlus ? current + 1 : Math.max(0, current - 1);
      const allowance = getPreparedSpellAllowance({
        spell: item,
        allSpells: [...this.actor.items],
        summary: this.actor.system?.spellcasting?.summary || [],
      });
      const next = clampPreparedSpellCount(requested, allowance);
      if (isPlus && next === current && allowance.enforced) {
        ui.notifications?.warn(formatPreparedLimitMessage(allowance));
        return;
      }
      if (next !== current) await item.update({ "system.prepared": next });
    });

    html.on("click", ".cts-prepare-clear", async (ev) => {
      ev.preventDefault();
      const classKey = String(ev.currentTarget.dataset.classKey || "").trim();
      const updates = [];
      for (const item of this.actor.items) {
        if (item.type !== "spell") continue;
        const prep = Math.max(0, Math.floor(Number(item.system.derived?.prepared ?? item.system.prepared) || 0));
        if (prep <= 0) continue;
        const dKey = String(item.system.derived?.classKey || "").trim();
        if (classKey && dKey && dKey !== "combined" && dKey !== classKey) continue;
        updates.push({ _id: item.id, "system.prepared": 0 });
      }
      if (updates.length) await this.actor.updateEmbeddedDocuments("Item", updates);
    });

    html.on("click", ".cts-maneuver-choose", (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const classId = String(ev.currentTarget.dataset.classId || "").trim();
      const classItem = this.actor.items.get(classId);
      if (!classItem) return;
      MartialManeuverPicker.open(this.actor, classItem);
    });
    html.on("click", ".cts-maneuver-initiate", async (ev) => {
      ev.preventDefault();
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (item) await initiateMartialManeuver(this.actor, item);
    });
    html.on("click", ".cts-maneuver-stance", async (ev) => {
      ev.preventDefault();
      const item = this.actor.items.get(ev.currentTarget.dataset.itemId);
      if (!item) return;
      await setMartialStance(this.actor, item, item.system?.active !== true && item.system?.active !== "true");
    });
    html.on("click", ".cts-maneuver-recover", async (ev) => {
      ev.preventDefault();
      const kind = String(ev.currentTarget.dataset.kind || "").trim();
      if (kind) await recoverMartialManeuvers(this.actor, kind);
    });
    html.on("click", ".cts-maneuver-ready", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const kind = String(ev.currentTarget.dataset.kind || "").trim();
      const name = String(ev.currentTarget.dataset.name || "").trim();
      if (!kind || !name) return;
      const stored = storedSpecialClass(this.actor, kind);
      const readied = Array.isArray(stored.maneuversReadied) ? [...stored.maneuversReadied] : [];
      const key = name.toLowerCase();
      const index = readied.findIndex((row) => String(row).toLowerCase() === key);
      if (index >= 0) readied.splice(index, 1);
      else readied.push(name);
      await this.actor.update({ [`system.specialClasses.${kind}.maneuversReadied`]: readied });
    });
    html.on("click", ".cts-pact-active", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const kind = String(ev.currentTarget.dataset.kind || "").trim();
      const name = String(ev.currentTarget.dataset.name || "").trim();
      if (!kind || !name) return;
      const stored = this.actor.system.specialClasses?.[kind] || {};
      const active = Array.isArray(stored.active) ? [...stored.active] : [];
      const key = name.toLowerCase();
      const index = active.findIndex((row) => String(row).toLowerCase() === key);
      if (index >= 0) active.splice(index, 1);
      else active.push(name);
      await this.actor.update({ [`system.specialClasses.${kind}.active`]: active });
    });
    html.on("click", ".cts-warlock-blast", async (ev) => {
      ev.preventDefault();
      const divine = this.actor.system.specialClasses?.warlock?.divine === true;
      await this._rollEldritchBlast({ healing: divine });
    });
    html.on("change", ".cts-warlock-divine", async (ev) => {
      if (!game.user?.isGM) return;
      if (!getHouseRules().divineHealingWarlock) return;
      await this.actor.update({
        "system.spellcasting.warlock.divine": ev.currentTarget.checked === true,
        "system.spellcasting.warlock.divineLocked": true,
      });
    });
    html.on("click", ".cts-warlock-resilience", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const warlock = this.actor.system.specialClasses?.warlock;
      if (!warlock?.resilience || warlock.resilienceUsed) return;
      await this.actor.update({ "system.spellcasting.warlock.resilienceUsed": true });
      await ChatMessage.create({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        content: `<p><strong>Fiendish resilience</strong>: fast healing ${warlock.resilience} for 2 minutes.</p>`,
      });
    });
    html.on("change", ".cts-warlock-energy", async (ev) => {
      if (!this.isEditable) return;
      const selects = [...html[0].querySelectorAll(".cts-warlock-energy")];
      const energyTypes = selects.map((el) => String(el.value || "").trim()).filter(Boolean).slice(0, 2);
      await this.actor.update({ "system.spellcasting.warlock.energyTypes": energyTypes });
    });
    html.on("click", ".cts-craft-reserve-use", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const panel = ev.currentTarget.closest(".cts-special-class");
      const amount = Math.max(0, Math.floor(Number(panel?.querySelector(".cts-craft-reserve-spend")?.value) || 0));
      const artificer = this.actor.system.specialClasses?.artificer;
      if (!artificer || amount <= 0) return;
      if (amount > artificer.craftReserve) {
        ui.notifications.warn(`Craft reserve has only ${artificer.craftReserve} points left.`);
        return;
      }
      await this.actor.update({
        "system.spellcasting.craftReserve": {
          level: artificer.level,
          current: artificer.craftReserve - amount,
          max: artificer.craftReserveMax,
        },
      });
    });
    html.on("click", ".cts-infusion-ready", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const name = String(ev.currentTarget.dataset.name || "").trim();
      const level = Math.max(1, Math.floor(Number(ev.currentTarget.dataset.level) || 1));
      const uuid = String(ev.currentTarget.dataset.uuid || "").trim();
      if (!name) return;
      if (this.actor.items.some((item) => item.type === "spell" && item.name.toLowerCase() === name.toLowerCase())) return;
      let data = null;
      if (uuid) {
        try {
          const doc = await fromUuid(uuid);
          if (doc) {
            data = doc.toObject();
            data.system = data.system || {};
            data.system.spellLevel = level;
            data.system.casterClass = "Artificer";
            data.system.school = data.system.school || "infusion";
          }
        } catch {
          data = null;
        }
      }
      if (!data) data = infusionItemData({ name, level, uuid });
      await this.actor.createEmbeddedDocuments("Item", [data]);
    });
    html.on("click", ".cts-soulmeld-shape", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const className = String(ev.currentTarget.dataset.className || "").trim();
      const panel = ev.currentTarget.closest(".cts-special-class");
      const chosen = String(panel?.querySelector(".cts-soulmeld-choice")?.value || "").trim();
      const custom = String(panel?.querySelector(".cts-soulmeld-custom")?.value || "").trim();
      const meldName = custom || chosen;
      if (!meldName) return;
      const kind = specialClassKind(className);
      const profile = (this.actor.system.specialClasses?.meldshapers || []).find((row) => row.kind === kind);
      if (!profile) return;
      const shaped = foundry.utils.deepClone(this.actor.system.incarnum?.shaped || []);
      const owned = shaped.filter((row) => !row.className || String(row.className).toLowerCase() === className.toLowerCase());
      if (owned.length >= profile.soulmeldLimit) {
        ui.notifications.warn(`You can keep ${profile.soulmeldLimit} soulmeld(s) shaped.`);
        return;
      }
      if (shaped.some((row) => String(row.name || "").toLowerCase() === meldName.toLowerCase())) {
        ui.notifications.warn(`${meldName} is already shaped.`);
        return;
      }
      const catalog = findSoulmeld(kind, meldName);
      if (catalog && !profile.soulmeldChoices?.some((row) => row.name === catalog.name) && catalog.alignment) {
        ui.notifications.warn(`${meldName} does not match this character's alignment.`);
        return;
      }
      const occupied = new Set(shaped.map((row) => String(row.chakra || "").toLowerCase()).filter(Boolean));
      const chakra = (catalog?.chakras || []).find((key) => !occupied.has(key)) || "";
      if (catalog && !chakra) {
        ui.notifications.warn(`No free chakra is available for ${meldName}.`);
        return;
      }
      shaped.push({ name: meldName, className, chakra, bind: "", essentia: 0 });
      await this.actor.update({ "system.incarnum.shaped": shaped });
    });
    html.on("click", ".cts-soulmeld-unshape", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const index = Number(ev.currentTarget.dataset.index);
      const shaped = foundry.utils.deepClone(this.actor.system.incarnum?.shaped || []);
      if (!Number.isInteger(index) || index < 0 || index >= shaped.length) return;
      shaped.splice(index, 1);
      await this.actor.update({ "system.incarnum.shaped": shaped });
    });
    html.on("click", ".cts-soulmeld-essentia", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const index = Number(ev.currentTarget.dataset.index);
      const delta = Number(ev.currentTarget.dataset.delta) || 0;
      const shaped = foundry.utils.deepClone(this.actor.system.incarnum?.shaped || []);
      const row = shaped[index];
      if (!row) return;
      const current = Math.max(0, Math.floor(Number(row.essentia) || 0));
      const next = Math.max(0, current + delta);
      const capacity = essentiaCapacity(this.actor.system.details?.level?.value || 1);
      if (next > capacity) {
        ui.notifications.warn(`Essentia capacity is ${capacity}.`);
        return;
      }
      const invested = shaped.reduce((sum, entry, i) => sum + (i === index ? next : Math.max(0, Math.floor(Number(entry.essentia) || 0))), 0);
      const pool = Math.max(0, Math.floor(Number(this.actor.system.specialClasses?.essentiaPool) || 0));
      if (invested > pool) {
        ui.notifications.warn("Not enough free essentia.");
        return;
      }
      row.essentia = next;
      await this.actor.update({ "system.incarnum.shaped": shaped });
    });
    html.on("change", ".cts-soulmeld-bind", async (ev) => {
      if (!this.isEditable) return;
      const index = Number(ev.currentTarget.dataset.index);
      const bind = String(ev.currentTarget.value || "").trim().toLowerCase();
      const shaped = foundry.utils.deepClone(this.actor.system.incarnum?.shaped || []);
      const row = shaped[index];
      if (!row) return;
      const className = String(row.className || "");
      const kind = specialClassKind(className);
      const profile = (this.actor.system.specialClasses?.meldshapers || []).find((entry) => entry.kind === kind);
      if (bind) {
        if (!profile?.chakras?.includes(bind) && !(kind === "totemist" && bind === "totem")) {
          ui.notifications.warn(`${bind} is not an unlocked chakra.`);
          ev.currentTarget.value = row.bind || "";
          return;
        }
        const catalog = findSoulmeld(kind, row.name);
        if (catalog && bind !== "totem" && !catalog.chakras.includes(bind)) {
          ui.notifications.warn(`${row.name} cannot bind to the ${bind} chakra.`);
          ev.currentTarget.value = row.bind || "";
          return;
        }
        const bindsUsed = shaped.filter((entry, i) => i !== index && entry.bind).length;
        if (bindsUsed >= (profile?.binds || 0)) {
          ui.notifications.warn(`You can maintain ${profile?.binds || 0} chakra bind(s).`);
          ev.currentTarget.value = row.bind || "";
          return;
        }
        if (bind !== "totem" && shaped.some((entry, i) => i !== index && entry.bind === bind)) {
          ui.notifications.warn(`The ${bind} chakra is already bound.`);
          ev.currentTarget.value = row.bind || "";
          return;
        }
      }
      row.bind = bind;
      await this.actor.update({ "system.incarnum.shaped": shaped });
    });

    html.on("change", "input[type='checkbox'][data-condition-key]", async (ev) => {
      if (!this.isEditable) return;
      const key = ev.currentTarget.dataset.conditionKey;
      if (!key) return;
      await this.actor.update({ [`system.details.status.conditions.${key}`]: ev.currentTarget.checked });
    });

    html.on("change", "input[type='checkbox'][data-energy-immune]", async (ev) => {
      if (!this.isEditable) return;
      const key = ev.currentTarget.dataset.energyImmune;
      if (!key) return;
      await this.actor.update({ [`system.attributes.energy.immune.${key}`]: ev.currentTarget.checked });
    });
    html.on("change", "input[type='checkbox'][data-energy-vulnerable]", async (ev) => {
      if (!this.isEditable) return;
      const key = ev.currentTarget.dataset.energyVulnerable;
      if (!key) return;
      await this.actor.update({ [`system.attributes.energy.vulnerable.${key}`]: ev.currentTarget.checked });
    });
    html.on("click", ".cts-procedure-run", (ev) => {
      ev.preventDefault();
      const root = ev.currentTarget.closest(".tab") || html[0];
      const id = root.querySelector(".cts-procedure")?.value;
      const amount = Number(root.querySelector(".cts-procedure-amount")?.value) || 0;
      this._onProcedure(id, amount);
    });
    html.on("click", ".cts-pp-spend", async (ev) => {
      ev.preventDefault();
      const current = Math.max(0, Math.floor(Number(this.actor.system.spellcasting?.powerPointsCurrent) || 0));
      await this.actor.update({ "system.spellcasting.powerPointsCurrent": Math.max(0, current - 1) });
    });
    html.on("click", ".cts-pp-rest", async (ev) => {
      ev.preventDefault();
      const max = Math.max(0, Math.floor(Number(this.actor.system.spellcasting?.powerPoints) || 0));
      await this.actor.update({ "system.spellcasting.powerPointsCurrent": max });
    });
    html.on("click", ".cts-mount-link", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const token = canvas.tokens?.controlled?.find((row) => row.actor && row.actor.id !== this.actor.id);
      if (!token?.actor) {
        ui.notifications?.warn("Select the mount token, then click Link.");
        return;
      }
      await linkMount(this.actor, token.actor);
    });
    html.on("click", ".cts-mount-create", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const names = SRD_MOUNTS.map((row) => row.name);
      const pick = names.includes("Warhorse, light") ? "Warhorse, light" : names[0];
      await createSrdMountFor(this.actor, pick);
    });
    html.on("click", ".cts-mount-ride", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      await setMounted(this.actor, !this.actor.system?.details?.mount?.mounted);
    });
    html.on("click", ".cts-mount-unlink", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      await unlinkMount(this.actor);
    });
    html.on("click", ".cts-ride-roll", async (ev) => {
      ev.preventDefault();
      const taskId = html.find(".cts-ride-task").val();
      await rollRideTask(this.actor, taskId);
    });
    html.on("click", ".cts-vehicle-link-draft", async (ev) => {
      ev.preventDefault();
      if (!this.isEditable) return;
      const ids = (canvas.tokens?.controlled ?? []).map((token) => token.actor?.id).filter(Boolean);
      if (!ids.length) {
        ui.notifications?.warn("Select the draft animal tokens first.");
        return;
      }
      await this.actor.update({ "system.details.vehicle.draftIds": ids.join(", ") });
    });
  }

  _procedureContext() {
    const system = this.actor.system;
    const skills = {};
    for (const [key, skill] of Object.entries(system.skills || {})) skills[key] = skill.total || 0;
    const classes = this.actor.items
      .filter((item) => item.type === "class")
      .map((item) => ({ name: item.name, level: item.system?.level || 0 }));
    return {
      classes,
      level: system.details?.level?.value || 0,
      bab: system.attributes?.bab?.total || 0,
      str: system.abilities?.str?.mod || 0,
      dex: system.abilities?.dex?.mod || 0,
      con: system.abilities?.con?.mod || 0,
      conScore: system.abilities?.con?.effective || system.abilities?.con?.value || 10,
      int: system.abilities?.int?.mod || 0,
      wis: system.abilities?.wis?.mod || 0,
      cha: system.abilities?.cha?.mod || 0,
      fort: system.attributes?.savingThrows?.fort?.total || 0,
      ref: system.attributes?.savingThrows?.ref?.total || 0,
      will: system.attributes?.savingThrows?.will?.total || 0,
      skills,
      grapple: system.attributes?.grapple?.total || 0,
      speed: system.attributes?.speed?.land?.total || 0,
      fly: system.attributes?.speed?.fly?.total || 0,
      reach: system.traits?.reachFt || 0,
      size: system.traits?.effectiveSize || system.traits?.size || "med",
      powerfulBuild: hasPowerfulBuild({ race: system.details?.race || "", items: this.actor.items }),
      sizeMod: (() => {
        const sizeKey = system.traits?.effectiveSize || system.traits?.size || "med";
        const powerful = hasPowerfulBuild({ race: system.details?.race || "", items: this.actor.items });
        const order = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];
        const index = order.indexOf(sizeKey);
        const grappleKey = powerful && index >= 0 ? (order[index + 1] || sizeKey) : sizeKey;
        return (CTSDND35.sizeMods[grappleKey] || CTSDND35.sizeMods.med).grapple || 0;
      })(),
      hp: system.attributes?.hp?.value || 0,
      hpMax: system.attributes?.hp?.max || 0,
      ac: system.attributes?.ac?.normal || 0,
      touchAc: system.attributes?.ac?.touch || 0,
      nonlethal: system.attributes?.hp?.nonlethal || 0,
      negativeLevels: system.attributes?.negativeLevels || 0,
      fortification: system.attributes?.fortification || 0,
      creatureType: system.details?.creatureType || system.traits?.type || "",
      casterLevel: system.spellcasting?.summary?.[0]?.casterLevel || 0,
      clericLevel: system.attributes?.turning?.level || 0,
      hd: system.details?.level?.value || 0,
      powerPoints: system.spellcasting?.powerPoints || 0,
      powerPointsCurrent: system.spellcasting?.powerPointsCurrent || 0,
      manifesterLevel: system.spellcasting?.summary?.[0]?.casterLevel || 0,
      xpPenalty: system.details?.xpPenalty?.percent || 0,
      gestalt: !!system.details?.gestalt,
      companion: system.details?.companionId || "",
      forbidden: system.spellcasting?.forbiddenSchools || "",
      distracted: !!system.attributes?.combat?.distracted,
      literate: !!system.details?.literate,
      standard: system.attributes?.combat?.standardLeft !== false,
      move: system.attributes?.combat?.moveLeft !== false,
      swift: system.attributes?.combat?.swiftLeft !== false,
    };
  }

  async _onProcedure(id, amount) {
    const result = runProcedure(id, this._procedureContext(), amount);
    const rolls = [];
    if (result.formula) {
      const roll = new foundry.dice.Roll(result.formula.replace("%", "100"));
      await roll.evaluate();
      rolls.push(roll);
    }
    const label = PROCEDURES.find((row) => row.id === id)?.label || id;
    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    return ChatMessageDoc.create({
      speaker: ChatMessageDoc.getSpeaker({ actor: this.actor }),
      rolls,
      flavor: esc(label),
      content: `<div class="cts-dnd-35 chat-card"><h3>${esc(label)}</h3>${result.lines.map((line) => `<p>${esc(line)}</p>`).join("")}</div>`,
    });
  }

  async _onTurnUndead() {
    const turning = this.actor.system.attributes?.turning || {};
    const cha = this.actor.system.abilities?.cha?.mod || 0;
    const speaker = foundry.documents.ChatMessage.getSpeaker({ actor: this.actor });
    if (!turning.pool) {
      ui.notifications.warn(`${this.actor.name} has no turn undead uses.`);
      return;
    }
    const check = new foundry.dice.Roll(`1d20 + ${cha}`);
    const damage = new foundry.dice.Roll(`2d6 + ${Math.floor(turning.level || 0) + cha}`);
    await check.evaluate();
    await damage.evaluate();
    const spent = Math.max(0, Math.floor(Number(turning.expended) || 0)) + 1;
    await this.actor.update({ "system.attributes.turning.expended": spent });
    return foundry.documents.ChatMessage.create({
      speaker,
      rolls: [check, damage],
      flavor: "Turn undead",
      content: `<div class="cts-dnd-35 chat-card"><h3>Turn undead</h3><p>Check <strong>${check.total}</strong> · damage <strong>${damage.total}</strong></p><p>Uses left after this: ${Math.max(0, (turning.pool || 0) - spent)}</p></div>`,
    });
  }

  async _onConcentration() {
    const skill = Math.floor(Number(this.actor.system.skills?.con?.total) || 0);
    const dc = Math.floor(Number(this.actor.system.attributes?.combat?.concentrationDc) || 0);
    const roll = new foundry.dice.Roll(`1d20 + ${skill}`);
    await roll.evaluate();
    return roll.toMessage({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
      flavor: `Concentration vs DC ${dc} — ${roll.total >= dc ? "success" : "failure"}`,
    });
  }

  async _onManeuver(kind) {
    const targetToken = game.user?.targets?.size ? Array.from(game.user.targets)[0] : null;
    const result = await postManeuverChat(kind, this.actor, {
      targetToken,
      targetActor: targetToken?.actor ?? null,
    });
    return result.message;
  }

  async _allowDroppedItemRequirements(item) {
    if (!item || !["class", "feat"].includes(item.type)) return true;
    const check = evaluateActorItemRequirements(item, this.actor);
    if (check.ok) return true;
    if (!game.user?.isGM) {
      ui.notifications?.warn(`${item.name} requirements not met: ${(check.reasons || []).join("; ")}. Ask the GM to add it.`);
      return false;
    }
    return confirmGmOverride(item.name, check.reasons || []);
  }

  async _resolveDroppedItem(data) {
    try {
      const item = await Item.implementation.fromDropData(data);
      if (item?.documentName === "Item") return item;
    } catch {
      /* fall through to UUID lookup */
    }
    if (data?.uuid) {
      try {
        const doc = await fromUuid(data.uuid);
        if (doc?.documentName === "Item") return doc;
      } catch {
        /* ignore */
      }
    }
    return null;
  }

  /** @override */
  async _onDrop(event) {
    const TextEditorImpl = foundry.applications?.ux?.TextEditor ?? globalThis.TextEditor;
    let data = TextEditorImpl?.implementation?.getDragEventData?.(event)
      ?? TextEditorImpl?.getDragEventData?.(event)
      ?? {};
    data = normalizeActorSheetDropData(data) ?? {};
    const allowed = Hooks.call("dropActorSheetData", this.actor, this, data);
    if (allowed === false) return;

    switch (data.type) {
      case "ActiveEffect":
        return this._onDropActiveEffect(event, data);
      case "Actor":
        return this._onDropActor(event, data);
      case "Item":
        return this._onDropItem(event, data);
      case "Folder":
        return this._onDropFolder(event, data);
      default:
        return undefined;
    }
  }

  /** @override */
  async _onDropItem(event, data) {
    if (!this.actor.isOwner || !this.isEditable) return false;
    data = normalizeActorSheetDropData(data) ?? data;
    const dropZone = event?.target instanceof Element ? event.target.closest(".cts-status-buffs") : null;
    if (dropZone) {
      dropZone.classList.remove("is-drag-over");
      const item = await this._resolveDroppedItem(data);
      if (item?.type === "spell") {
        const res = await applySpellAsBuff({
          targetActor: this.actor,
          spell: item,
          targetToken: this.token ?? null,
        });
        if (!res?.ok) {
          ui.notifications?.warn(res?.error || `Could not apply ${item.name} as a buff.`);
          return false;
        }
        const detailParts = [...(res.modSummary || [])];
        if (res.durationText) detailParts.push(res.durationText);
        if (detailParts.length) {
          ui.notifications?.info(`Applied buff ${res.buffName} (${detailParts.join(", ")}).`);
        } else {
          ui.notifications?.info(`Added buff ${res.buffName} (no automatic modifiers — edit to add bonuses).`);
        }
        return true;
      }
    }
    const droppedItem = await this._resolveDroppedItem(data);
    if (!droppedItem) return false;
    if (droppedItem.type === "skill") {
      droppedItem.sheet?.render(true);
      ui.notifications?.info(`${droppedItem.name} is a rules reference. Skill ranks stay on the Skills tab.`);
      return false;
    }
    if (droppedItem.parent?.id !== this.actor.id) {
      const allowed = await this._allowDroppedItemRequirements(droppedItem);
      if (!allowed) return false;
    }
    let dropContainerId = event?.target instanceof Element
      ? String(event.target.closest(".cts-container-card")?.dataset?.containerId || "")
      : "";
    if (dropContainerId && isContainerItem(droppedItem)) dropContainerId = "";
    if (droppedItem.type === "template" && droppedItem.parent?.id !== this.actor.id) {
      const itemData = droppedItem.toObject();
      delete itemData._id;
      itemData.system ??= {};
      itemData.system.applied = false;
      itemData.system.snapshot = null;
      const created = await this.actor.createEmbeddedDocuments("Item", [itemData]);
      const embedded = created?.[0];
      if (embedded) {
        await promptApplyTemplate(this.actor, embedded);
      }
      return created;
    }
    if (this.actor.uuid === droppedItem.parent?.uuid) {
      if (dropContainerId) {
        await this._placeItemInContainer(droppedItem, dropContainerId);
        return true;
      }
      if (itemContainerId(droppedItem) && event?.target instanceof Element && event.target.closest(".cts-inventory-tab")) {
        await droppedItem.update(unpackItemPatch());
        return true;
      }
      return this._onSortItem(event, droppedItem.toObject());
    }
    const itemData = droppedItem.toObject();
    delete itemData._id;
    itemData.system ??= {};
    if (dropContainerId) itemData.system.containerId = dropContainerId;
    else itemData.system.containerId = "";
    const existing = findStackableTargetItem(this.actor.items, itemData);
    if (existing) {
      const addQty = Math.max(1, Math.floor(Number(itemData.system?.quantity) || 1));
      const curQty = Math.max(0, Math.floor(Number(existing.system?.quantity) || 0));
      await existing.update({ "system.quantity": curQty + addQty });
      if (dropContainerId) await this._placeItemInContainer(existing, dropContainerId);
      return [existing];
    }
    if (dropContainerId) {
      const container = this.actor.items.get(dropContainerId);
      const weightPercent = getHouseRules().itemWeightPercent;
      const organized = organizeContainerInventory(this.actor.items, weightPercent);
      const row = organized.containers.find((entry) => entry.id === dropContainerId);
      const check = canPlaceInContainer({ ...itemData, id: "dropped" }, container, row?.weightLb ?? 0, weightPercent);
      if (!check.ok) {
        ui.notifications?.warn(check.reason);
        return false;
      }
      itemData.system.equipped = false;
    }
    return this.actor.createEmbeddedDocuments("Item", [itemData]);
  }

  /**
   * Handle ability check rolls.
   */
  async _onAbilityRoll(event) {
    event.preventDefault();
    const ability = event.currentTarget.dataset.ability;
    const abilityData = this.actor.system.abilities?.[ability];
    if (!abilityData) return;
    const label = CTSDND35.abilities[ability] ?? ability;

    const penalty = Math.floor(Number(this.actor.system.attributes?.abilityCheckPenalty) || 0);
    const hr = getHouseRules();
    const mod = (abilityData.mod || 0) - penalty;
    const roll = new foundry.dice.Roll("1d20 + @mod", { mod });
    await roll.evaluate();
    const nat = roll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
    const natEval = evaluateSkillNaturalRoll(nat, hr.nat20Nat1Skills);
    let finalRoll = roll;
    let flavor = `${label} Check`;
    if (natEval.bonus !== 0) {
      finalRoll = new foundry.dice.Roll(`1d20 + @mod + @hr`, { mod, hr: natEval.bonus });
      await finalRoll.evaluate();
      const d20 = finalRoll.terms.find((t) => t.faces === 20);
      if (d20?.results?.[0]) {
        d20.results[0].result = nat;
        finalRoll._total = nat + mod + natEval.bonus;
      }
    }
    if (natEval.label) {
      flavor += ` — <span class="cts-cf-tag ${natEval.cssClass}">${natEval.label}</span>`;
    }
    return finalRoll.toMessage({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
      flavor,
    });
  }

  /**
   * Handle saving throw rolls.
   */
  async _onSaveRoll(event) {
    event.preventDefault();
    const save = event.currentTarget.dataset.save;
    const saveData = this.actor.system.attributes?.savingThrows?.[save];
    if (!saveData) return;
    const label = CTSDND35.saves[save] ?? save;

    const hr = getHouseRules();
    const roll = new foundry.dice.Roll("1d20 + @total", { total: saveData.total });
    await roll.evaluate();
    let flavor = `${label} Save`;
    if (hr.nat20Nat1SavesBadge) {
      const nat = roll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
      if (nat === 20) flavor += ` — <span class="cts-cf-tag cts-cf-tag--crit">Natural 20 — Automatic Success!</span>`;
      else if (nat === 1) flavor += ` — <span class="cts-cf-tag cts-cf-tag--fumble">Natural 1 — Automatic Failure!</span>`;
    }
    return roll.toMessage({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
      flavor,
    });
  }

  /**
   * Handle initiative rolls.
   */
  async _onInitRoll(event) {
    event.preventDefault();
    if (!game.combat && !game.user?.isGM) {
      const total = Math.trunc(Number(this.actor.system?.attributes?.init?.total) || 0);
      const hr = getHouseRules();
      const formula = buildHouseRuleInitiativeFormula(total, hr.initiativeDie);
      return new foundry.dice.Roll(formula).toMessage({
        speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: "Initiative",
      });
    }
    return this.actor.rollInitiative({ createCombatants: true });
  }

  async _onAddSkillSpecialty(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable) return;
    const parentKey = event.currentTarget.dataset.skill;
    const specialty = await promptSkillSpecialty(parentKey);
    if (!specialty) return;
    const created = specialtyCreatePatch(this.actor.system?.skills, parentKey, specialty);
    if (!created.ok) {
      ui.notifications?.warn?.(created.reason);
      return;
    }
    const patch = {};
    for (const [field, value] of Object.entries(created.data)) {
      patch[`system.skills.${created.key}.${field}`] = value;
    }
    await this.actor.update(patch);
  }

  async _onRemoveSkillSpecialty(event) {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isEditable) return;
    const skillKey = event.currentTarget.dataset.skill;
    if (!skillDefinitionForKey(skillKey, this.actor.system?.skills)?.parent) return;
    const label = skillDefinitionForKey(skillKey, this.actor.system?.skills)?.label || skillKey;
    const safeLabel = String(label)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
    const DialogV2 = foundry?.applications?.api?.DialogV2;
    let confirmed = true;
    if (typeof DialogV2?.confirm === "function") {
      confirmed = await DialogV2.confirm({
        window: { title: "Remove Specialty" },
        content: `<p>Remove <strong>${safeLabel}</strong> from this sheet?</p>`,
      });
    }
    if (!confirmed) return;
    await this.actor.update({ [`system.skills.-=${skillKey}`]: null });
  }

  async _rollEldritchBlast({ healing = false } = {}) {
    const warlock = this.actor.system.specialClasses?.warlock;
    if (!warlock?.blast) return;
    const divine = warlock.divine === true;
    const heal = healing || divine;
    if (heal && !divine) {
      ui.notifications.warn("Eldritch heal is available to a divine warlock.");
      return;
    }
    const blastName = divine ? "Eldritch Heal" : "Eldritch Blast";
    const casterToken = this.actor.getActiveTokens?.()?.[0] ?? null;
    const targetToken = game.user?.targets?.size ? Array.from(game.user.targets)[0] : null;
    const result = await resolveWarlockBlastCast({
      caster: this.actor,
      casterToken,
      targetToken,
      kind: heal ? "heal" : "blast",
      spellName: blastName,
    });
    if (!result.ok && !result.lines.length) return;
    await postWarlockBlastChat({
      caster: this.actor,
      casterToken,
      title: blastName,
      result,
    });
  }

  async _tradeDomainForFeat(domainItem) {
    if (!this.isEditable || !domainItem) return;
    const domainName = String(domainItem.name || "Domain").trim() || "Domain";
    const allowance = sumDomainAllowance(
      this.actor.items
        .filter((item) => item.type === "class")
        .map((item) => ({
          name: item.name,
          level: item.system?.level,
          domainSlots: item.system?.spellcasting?.domainSlots
        }))
    ).total;
    const sacrificedNow = getSacrificedDomains(this.actor);
    if (allowance <= 0 || sacrificedNow.length >= allowance) {
      ui.notifications.warn("No domain slot remains to give up for a feat.");
      return;
    }
    const packDocs = await getCompendiumItemDocuments(game.packs, {
      itemType: "feat",
      preferredIds: ["cts-dnd-35.srd-feats"]
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "feat" && !isFlawItem(doc));
    const known = getKnownFeatNames(this.actor);
    const featDocs = [...packDocs, ...worldDocs].filter((doc) => doc?.name);
    const allFeatNames = featDocs.map((doc) => doc.name);
    const seenFeatNames = new Set();
    const abilities = Object.fromEntries(
      Object.entries(this.actor.system?.abilities || {}).map(([key, ability]) => [
        key,
        { value: Number(ability?.effective ?? ability?.value) || 0 }
      ])
    );
    const choices = featDocs
      .filter((doc) => {
        const key = String(doc.name).toLowerCase();
        if (known.has(key) || seenFeatNames.has(key)) return false;
        seenFeatNames.add(key);
        return true;
      })
      .map((doc) => {
        const check = evaluateFeatPrerequisites({
          prereqText: doc.system?.prerequisites || "",
          abilities,
          bab: this.actor.system?.attributes?.bab?.total || 0,
          totalLevel: this.actor.system?.details?.level?.value || 1,
          knownFeatNames: known,
          allFeatNames,
          featName: doc.name,
          featType: doc.system?.featType || "General",
          actor: this.actor,
          skillCatalog: characterSkillCatalog(this.actor.system?.skills)
        });
        return { uuid: doc.uuid, name: doc.name, ok: check.ok, reason: (check.reasons || []).join("; ") };
      })
      .filter((row) => row.ok || game.user?.isGM)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!choices.length) {
      ui.notifications.warn("No eligible feats are available to take in place of this domain.");
      return;
    }
    const escape = (value) => String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
    const options = choices.map((row) => {
      const label = row.ok ? row.name : `${row.name} (requirements not met)`;
      return `<option value="${escape(row.uuid)}">${escape(label)}</option>`;
    }).join("");
    const featUuid = await new Promise((resolve) => {
      const dlg = new foundry.appv1.api.Dialog({
        title: `Give Up ${domainName}`,
        content: `<p>Give up the <strong>${escape(domainName)}</strong> domain for a bonus feat. You lose its granted power, bonus class skills, and domain spells.</p>
          <div class="form-group"><label>Bonus feat</label><select name="featUuid">${options}</select></div>`,
        buttons: {
          trade: {
            label: "Give Up Domain",
            callback: (html) => resolve(html.find("[name=featUuid]").val() || "")
          },
          cancel: { label: "Cancel", callback: () => resolve("") }
        },
        default: "trade",
        close: () => resolve("")
      });
      dlg.render(true);
    });
    if (!featUuid) return;
    const featDoc = await fromUuid(featUuid);
    if (!featDoc) {
      ui.notifications.warn("That feat could not be loaded.");
      return;
    }
    const chosen = choices.find((row) => row.uuid === featUuid);
    if (chosen && !chosen.ok) {
      if (!game.user?.isGM) {
        ui.notifications.warn(`Feat prerequisites not met: ${chosen.reason}`);
        return;
      }
      const allowed = await confirmGmOverride(featDoc.name, chosen.reason ? [chosen.reason] : []);
      if (!allowed) return;
    }
    const already = this.actor.items.some((item) => item.type === "feat" && item.name.toLowerCase() === featDoc.name.toLowerCase());
    if (!already) await this.actor.createEmbeddedDocuments("Item", [featDoc.toObject()]);
    await domainItem.delete();
    const sacrificed = getSacrificedDomains(this.actor);
    if (!sacrificed.some((name) => name.toLowerCase() === domainName.toLowerCase())) {
      sacrificed.push(domainName);
    }
    await this.actor.setFlag("cts-dnd-35", "sacrificedDomains", sacrificed.slice(0, allowance));
    ui.notifications.info(`${domainName} given up for ${featDoc.name}.`);
  }

  /**
   * Handle skill check rolls.
   */
  _languageSummary() {
    return buildActorLanguageSheet({
      actor: this.actor,
      canEdit: this.isEditable,
      isGM: Boolean(game.user?.isGM),
      gmOverride: this._languageGmOverride === true,
    });
  }

  _languageWriteAllowed({ changingLocked = false } = {}) {
    if (!this.isEditable) return false;
    if (!changingLocked) return true;
    return Boolean(game.user?.isGM && this._languageGmOverride);
  }

  async _saveLanguageSheet(build, extraPatch = {}) {
    const raceKey = raceKeyFromLabel(this.actor.system?.details?.race) || this.actor.system?.details?.race;
    const classNames = classNamesFrom(this.actor);
    const literate = this.actor.system?.details?.literate === true || this.actor.system?.details?.literate === "true";
    await this.actor.update({
      ...languageBuildPatch({
        raceKey,
        classNames,
        bonus: build.bonus,
        learned: build.learned,
        masterLinguist: build.masterLinguist,
        extra: build.extra,
        literate,
        literacyBought: build.literacyBought,
        masterLinguistTakenLevel: build.masterLinguistTakenLevel,
      }),
      ...extraPatch,
    });
  }

  async _onLanguageSlot(event) {
    event.preventDefault();
    const group = String(event.currentTarget.dataset.languageGroup || "");
    const slot = Number(event.currentTarget.dataset.languageSlot);
    const summary = this._languageSummary();
    const row = [...summary.bonusRows, ...summary.learnedRows, ...summary.masterRows]
      .find((entry) => entry.group === group && entry.slot === slot);
    if (!row || !this._languageWriteAllowed({ changingLocked: Boolean(row.selected) })) {
      this.render(false);
      return;
    }
    const next = applyLanguageSlotChoice(summary, {
      group,
      slot,
      name: event.currentTarget.value,
    });
    if (!next) {
      ui.notifications.warn("That language is already known.");
      this.render(false);
      return;
    }
    const saved = normalizeLanguageBuild(this.actor.system?.details?.languageBuild);
    next.literacyBought = saved.literacyBought;
    next.masterLinguistTakenLevel = summary.masterLinguistTakenLevel || saved.masterLinguistTakenLevel;
    await this._saveLanguageSheet(next);
  }

  _onLanguageOverride(event) {
    event.preventDefault();
    if (!this.isEditable || !game.user?.isGM) return;
    this._languageGmOverride = !this._languageGmOverride;
    this.render(false);
  }

  async _onMasterLinguistLevel(event) {
    event.preventDefault();
    if (!this.isEditable || !game.user?.isGM) return;
    const summary = this._languageSummary();
    if (!summary.hasMasterLinguist) return;
    const level = Math.max(1, Math.floor(Number(this.actor.system?.details?.level?.value) || 1));
    const taken = Math.max(1, Math.min(level, Math.floor(Number(event.currentTarget.value) || level)));
    const build = normalizeLanguageBuild({
      ...summary.assigned,
      extra: summary.extra,
      literacyBought: this.actor.system?.details?.languageBuild?.literacyBought,
      masterLinguistTakenLevel: taken,
    });
    const feat = this.actor.items.find((item) => item.type === "feat" && /^master linguist\b/i.test(item.name));
    if (feat) await feat.setFlag("cts-dnd-35", "takenAtLevel", taken);
    await this._saveLanguageSheet(build);
  }

  async _onAddLanguage(event) {
    event.preventDefault();
    if (!this._languageWriteAllowed({ changingLocked: true })) return;
    const name = String(event.currentTarget.value || "").trim();
    event.currentTarget.value = "";
    if (!name) return;
    const summary = this._languageSummary();
    const build = normalizeLanguageBuild({
      ...summary.assigned,
      extra: [...summary.extra, name],
      literacyBought: this.actor.system?.details?.languageBuild?.literacyBought,
      masterLinguistTakenLevel: summary.masterLinguistTakenLevel,
    });
    await this._saveLanguageSheet(build);
  }

  async _onRemoveLanguage(event) {
    event.preventDefault();
    if (!this._languageWriteAllowed({ changingLocked: true })) return;
    const name = event.currentTarget.dataset.language;
    const summary = this._languageSummary();
    const build = normalizeLanguageBuild({
      ...summary.assigned,
      extra: summary.extra.filter((entry) => languageKey(entry) !== languageKey(name)),
      literacyBought: this.actor.system?.details?.languageBuild?.literacyBought,
      masterLinguistTakenLevel: summary.masterLinguistTakenLevel,
    });
    await this._saveLanguageSheet(build);
  }

  async _onApplyRacialLanguages(event) {
    event.preventDefault();
    if (!this.isEditable || !game.user?.isGM) return;
    const summary = this._languageSummary();
    const build = normalizeLanguageBuild({
      ...summary.assigned,
      extra: summary.extra,
      literacyBought: this.actor.system?.details?.languageBuild?.literacyBought,
      masterLinguistTakenLevel: summary.masterLinguistTakenLevel,
    });
    await this._saveLanguageSheet(build);
  }

  async _onSkillInfo(event) {
    event.preventDefault();
    event.stopPropagation();
    const skillKey = event.currentTarget?.dataset?.skill;
    if (!skillKey) return;
    await openSkillReference(skillKey);
  }

  async _onSkillRoll(event) {
    event.preventDefault();
    const skillKey = event.currentTarget.dataset.skill;
    const skillDef = skillDefinitionForKey(skillKey, this.actor.system?.skills);
    const skillData = this.actor.system.skills?.[skillKey];
    if (!skillDef || !skillData) return;
    if (skillData.noCheck || skillKey === "spl") {
      return ChatMessage.create({
        speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: "Speak Language",
        content: `<p>${describeSpeakLanguage(this.actor)}</p>`,
      });
    }

    const hr = getHouseRules();
    const total = skillData.total;
    const roll = new foundry.dice.Roll("1d20 + @total", { total });
    await roll.evaluate();
    const nat = roll.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
    const natEval = evaluateSkillNaturalRoll(nat, hr.nat20Nat1Skills);
    let finalRoll = roll;
    let flavor = `${skillDef.label} Check`;
    if (natEval.bonus !== 0) {
      finalRoll = new foundry.dice.Roll("1d20 + @total + @hr", { total, hr: natEval.bonus });
      await finalRoll.evaluate();
      const d20 = finalRoll.terms.find((t) => t.faces === 20);
      if (d20?.results?.[0]) {
        d20.results[0].result = nat;
        finalRoll._total = nat + total + natEval.bonus;
      }
    }
    if (natEval.label) {
      flavor += ` — <span class="cts-cf-tag ${natEval.cssClass}">${natEval.label}</span>`;
    }
    return finalRoll.toMessage({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: this.actor }),
      flavor,
    });
  }
}
