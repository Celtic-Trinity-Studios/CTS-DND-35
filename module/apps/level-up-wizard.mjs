import { CTSDND35 } from "../helpers/config.mjs";
import { characterSkillCatalog } from "../helpers/imported-skills.mjs";
import {
  actorLanguageList,
  actorStartsIlliterate,
  buildLanguageStepContext,
  classNamesFrom,
  filledLanguagePicks,
  isSpeakLanguageKey,
  actorHasMasterLinguist,
  languageBuildPatch,
  languageSelectionError,
  masterLinguistSlots,
  masterLinguistTakenLevel,
  namesIncludeMasterLinguist,
  normalizeLanguageBuild,
  raceKeyFromLabel,
  resizeLanguagePicks,
  speakLanguagePointCost,
  speakLanguageRankCap,
  speakLanguageRankStep,
  uniqueLanguages,
  LITERACY_SKILL_POINT_COST,
} from "../helpers/languages.mjs";
import {
  classSkillKeyFor,
  listSkillSpecialties,
  skillDefinitionForKey,
  skillEntriesWithSpecialties,
  specialtyCreatePatch,
} from "../helpers/skill-specialties.mjs";
import { promptSkillSpecialty } from "../helpers/skill-specialty-dialog.mjs";
import {
  applyFeatChoiceToData,
  chooseFeatOption,
  featDisplayName,
  featNeedsChoice,
  featSearchKey,
  isRepeatableChoiceFeat,
} from "../helpers/feat-choices.mjs";
import {
  classMatchesBookFilter,
  formatSourceLabel,
  getCompendiumItemChoiceDocs,
  listClassSourceBooks,
  normalizeClassBookFilter,
  WIZARD_CLASS_INDEX_FIELDS,
  WIZARD_FEAT_INDEX_FIELDS,
  WIZARD_FEATURE_INDEX_FIELDS,
  WIZARD_SPELL_INDEX_FIELDS,
} from "../helpers/compendium-packs.mjs";
import { isFlawItem } from "../helpers/flaws.mjs";
import { syncToughnessHp } from "../helpers/toughness-hp.mjs";
import {
  evaluateFeatPrerequisites,
  getClassFeatureGrants,
  hydrateClassSystem,
  getKnownFeatNames,
  actorHasAbleLearner,
  getSkillPointCost,
  getSkillRankCap,
  getSkillRankDrop,
  getSkillRankStep,
  hasAbleLearnerFeat,
  normalizeSkillRanks,
  skillRankBonus,
  getSpellcastingProgression,
  isEpicClass,
  isEpicFeat,
  featTypeMatchesFilter,
  featTypeFilterOptions,
  isEpicFeatType,
  isEpicLevelUnlocked,
  isEpicSpell,
  normalizeClassSkillKeys,
  parseHitDieSides,
  evaluateClassAvailability,
  normalizeClassRequirements
} from "../helpers/progression-rules.mjs";
import {
  canGmOverrideRequirements,
  gmRequirementOverrideActive,
} from "../helpers/requirement-override.mjs";
import {
  getSpellClassLevelEntries,
  maxSpellLevelForClass,
  mergeChoiceListsWithWorld,
  normalizeSpellClassAlias,
  organizeWizardSpells,
  resolveSpellLevelForClass,
  spellClassLevelMap
} from "../helpers/spell-list.mjs";
import {
  artificerInfusionUseSummary,
  grantArtificerInfusions,
} from "../helpers/artificer-infusions.mjs";
import { syncActorClassGrants } from "../helpers/class-grants.mjs";
import {
  invocationChoiceData,
  invocationSpellItemData,
  specialClassKind,
  warlockInvocationPickGain,
  warlockMaxInvocationLevel,
} from "../helpers/special-classes.mjs";
import {
  addMartialManeuversToActor,
  annotateManeuverChoices,
  loadMartialManeuverChoices,
  maneuverAllowedForAdept,
  ownedMartialManeuverNames,
} from "../helpers/martial-maneuvers.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";
import { CHARACTER_WIZARD_FLAG, nextCharacterWizardFlagAfterLevelUp } from "../helpers/character-wizard-access.mjs";
import {
  advanceNpcCrForLevelUp,
  applyLevelUpHpRollFloor,
  isGeneralFeatLevel,
  levelUpHpRollFormula,
  monsterXpForCr,
} from "../helpers/house-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { resolveClassCombatProgression } from "../helpers/combat-rules.mjs";
import {
  ABILITY_KEYS,
  getAbilityPointsForLevel,
  isStandardClassName,
  validateLevel0AbilityAllocations
} from "../helpers/level-zero.mjs";
import {
  getActorClassXpSummary,
  getNextClassUnlockCost,
  syncActorTotalXpFromClasses,
} from "../utils/class-xp.mjs";
import {
  domainClassStub,
  domainTradeFeatSlots,
  filledDomainSlots,
  getDomainAllowanceForClass,
  getSacrificedDomains,
  isDomainItem,
  sumDomainAllowance,
} from "../helpers/domains.mjs";
import { domainChoiceFromDocument, hydrateDomainChoice, loadDomainChoiceDocuments } from "../helpers/domain-choices.mjs";
import {
  groupClassesWithVariants,
  isIncompleteClassVariantShell,
  resolveClassVariant,
} from "../helpers/srd-variant-classes.mjs";

import { castingGain, recordAdvanceChoice, storedCastingRow } from "../helpers/progression-casting.mjs";
import { epicAdjustment, isRepeatableFeat, levelUpFeatSlots } from "../helpers/progression-advancement.mjs";
import {
  advancementView,
  assignCasterClass,
  backfillSpellClassLevels,
  canAddFeatCopy,
  casterForSpell,
  castingKey,
  cleanRequirementWarnings,
  confirmRequirements,
  isManifester,
  isWizardCaster,
  wizardCastingMode,
  wizardPickCaps,
  wizardPickTotal,
} from "../helpers/progression-wizard.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export class LevelUpWizard extends BaseApplication {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.initialClassItemId = options.classItemId || "";
    this._appliedInitialClass = false;
    this.classChoices = [];
    this.classSkillMap = {};
    this.featChoices = [];
    this.spellChoices = [];
    this.maneuverChoices = [];
    this.domainChoices = [];
    this._domainsLoaded = false;
    this._domainsHydrated = false;
    this.state = {
      step: "class",
      selectedClassUuid: "",
      divineWarlock: false,
      classSearch: "",
      classTypeFilter: "all",
      classBookFilter: "all",
      expandedClassParents: {},
      activeClassUuid: "",
      showUnavailable: false,
      gmOverrideRequirements: false,
      selectedDomainUuids: [],
      ownedDomainUuids: [],
      unmatchedOwnedDomainNames: [],
      sacrificedDomains: [],
      domainTradeFeatUuids: [],
      domainSearch: "",
      activeDomainUuid: "",
      skillFilter: "all",
      hpMethod: (this._isFreeLevel1() || getHouseRules().levelUpHpRule === "max") ? "max" : "fixed",
      hpManual: 1,
      abilityIncreases: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      skillRanks: this._initSkillRanks(),
      skillSpecialties: listSkillSpecialties(actor?.system?.skills),
      learnedLanguages: [],
      masterLinguistLanguages: [],
      literacyBought: false,
      featSearch: "",
      featTypeFilter: "all",
      activeFeatUuid: "",
      selectedFeatUuid: "",
      selectedFeatChoice: "",
      domainTradeFeatChoices: [],
      extraFeats: [],
      advancePicks: {},
      advanceMode: "",
      spellSearch: "",
      spellSort: "level",
      spellLevelFilter: "all",
      spellClassFilter: "all",
      spellGroupCollapsed: {},
      activeSpellUuid: "",
      selectedSpellUuids: [],
      spellPickCapsByLevel: {},
      selectedManeuverUuids: [],
      activeManeuverUuid: "",
      maneuverSearch: "",
      maneuverDisciplineFilter: "all",
      maneuverLevelFilter: "all"
    };
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "level-up-wizard",
      classes: ["cts-dnd-35", "wizard"],
      template: "systems/cts-dnd-35/templates/apps/level-up-wizard.hbs",
      width: 980,
      height: 740,
      title: "Level Up Wizard",
      resizable: true,
      scrollY: [".wizard-scroll-list", ".wizard-detail-body", ".wizard-skill-table-wrap", ".window-content"]
    });
  }

  _initSkillRanks() {
    const skills = {};
    for (const key of Object.keys(characterSkillCatalog(this.actor?.system?.skills))) skills[key] = 0;
    for (const spec of listSkillSpecialties(this.actor?.system?.skills)) skills[spec.key] = 0;
    return skills;
  }

  async _addSkillSpecialty(parentKey) {
    const specialty = await promptSkillSpecialty(parentKey);
    if (!specialty) return;
    const existing = {};
    for (const spec of this.state.skillSpecialties || []) existing[spec.key] = spec;
    const created = specialtyCreatePatch(existing, parentKey, specialty);
    if (!created.ok) {
      ui.notifications?.warn?.(created.reason);
      return;
    }
    this.state.skillSpecialties = [
      ...(this.state.skillSpecialties || []),
      {
        key: created.key,
        parent: parentKey,
        specialty: created.data.specialty,
        label: `${CTSDND35.skills[parentKey].label} (${created.data.specialty})`,
      },
    ];
    this.state.skillRanks[created.key] = 0;
    this.render();
  }

  _removeSkillSpecialty(skillKey) {
    const onActor = Boolean(this.actor.system?.skills?.[skillKey]);
    if (onActor) {
      ui.notifications?.warn?.("Remove existing specialties from the Skills tab on the character sheet.");
      return;
    }
    this.state.skillSpecialties = (this.state.skillSpecialties || []).filter((spec) => spec.key !== skillKey);
    delete this.state.skillRanks[skillKey];
    this.render();
  }

  _descriptionText(value) {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    return String(value.value ?? value.content ?? value.html ?? value.text ?? "");
  }

  async _hydrateChoiceDescription(list, uuid) {
    const choice = (list || []).find((row) => row?.uuid === uuid);
    if (!choice || choice.description) return choice || null;
    try {
      const doc = await fromUuid(uuid);
      choice.description = this._descriptionText(doc?.system?.description);
    } catch {
      choice.description = "";
    }
    return choice;
  }

  async _enrichHtml(value) {
    const text = String(value || "");
    if (!text) return "";
    const TextEditorImpl = foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    if (TextEditorImpl?.enrichHTML) {
      return TextEditorImpl.enrichHTML(text, { async: true });
    }
    return text;
  }

  _spellcastingTypeFromChoiceDoc(doc) {
    const kind = specialClassKind(doc?.name);
    if (kind === "warlock" || kind === "dragonfire") return "invocation";
    if (kind === "artificer") return "infusion";
    if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") return "incarnum";
    return String(doc?.system?.spellcasting?.type || "none");
  }

  async _loadClassChoices() {
    if (this.classChoices.length) return;
    const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "class",
      preferredIds: ["cts-dnd-35.srd-classes"],
      fields: WIZARD_CLASS_INDEX_FIELDS
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "class");
    const docs = mergeChoiceListsWithWorld(packDocs, worldDocs);
    this.classChoices = docs
      .filter((doc) => !isIncompleteClassVariantShell(doc))
      .map((doc) => {
        const variant = resolveClassVariant(doc);
        return {
          uuid: doc.uuid,
          name: doc.name,
          source: formatSourceLabel(doc.system?.source, { uuid: doc.uuid }),
          rawSource: doc.system?.source || "",
          classType: doc.system?.classType || "",
          isVariant: variant.isVariant,
          variantOf: variant.variantOf,
          domainSlots: getDomainAllowanceForClass({
            name: doc.name,
            variantOf: variant.variantOf,
            system: doc.system
          }),
          description: this._descriptionText(doc.system?.description),
          hitDie: doc.system?.hitDie || "d8",
          skillRanksPerLevel: Number(doc.system?.skillRanksPerLevel) || 2,
          classSkills: normalizeClassSkillKeys(doc.system?.classSkills, characterSkillCatalog(this.actor?.system?.skills)),
          spellcastingType: this._spellcastingTypeFromChoiceDoc(doc),
          requirements: normalizeClassRequirements(doc.system?.requirements)
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    this.classSkillMap = Object.fromEntries(this.classChoices.map((c) => [c.uuid, c.classSkills]));
  }

  async _loadFeatChoices() {
    if (this.featChoices.length) return;
    const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "feat",
      preferredIds: ["cts-dnd-35.srd-feats"],
      fields: WIZARD_FEAT_INDEX_FIELDS
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "feat");
    const docs = mergeChoiceListsWithWorld(packDocs, worldDocs).filter((doc) => !isFlawItem(doc));
    this.featChoices = docs.map((doc) => ({
      uuid: doc.uuid,
      name: doc.name,
      source: formatSourceLabel(doc.system?.source, { uuid: doc.uuid }),
      rawSource: doc.system?.source || "",
      type: "feat",
      featType: doc.system?.featType || "General",
      description: this._descriptionText(doc.system?.description),
      prerequisites: doc.system?.prerequisites || ""
    })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async _loadSpellChoices() {
    if (this.spellChoices.length) return;
    const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
      fields: WIZARD_SPELL_INDEX_FIELDS
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "spell");
    const docs = mergeChoiceListsWithWorld(packDocs, worldDocs);
    const spellRows = docs.map((doc) => ({
      uuid: doc.uuid,
      name: doc.name,
      source: formatSourceLabel(doc.system?.source, { uuid: doc.uuid }),
      rawSource: doc.system?.source || "",
      spellLevel: Number(doc.system?.spellLevel) || 0,
      classLevels: String(doc.system?.classLevels || ""),
      description: this._descriptionText(doc.system?.description)
    }));
    await backfillSpellClassLevels(spellRows);
    const featureDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "feature",
      fields: WIZARD_FEATURE_INDEX_FIELDS
    });
    const worldFeatures = Array.from(game.items ?? []).filter((doc) => doc.type === "feature");
    const invocationRows = [];
    for (const doc of mergeChoiceListsWithWorld(featureDocs, worldFeatures)) {
      const choice = invocationChoiceData(doc, "Warlock");
      if (!choice) continue;
      invocationRows.push({
        ...choice,
        source: formatSourceLabel(choice.source, { uuid: choice.uuid }),
        rawSource: choice.source || "",
        description: this._descriptionText(choice.description),
      });
    }
    this.spellChoices = [...spellRows, ...invocationRows].sort((a, b) => a.name.localeCompare(b.name));
  }

  async _loadManeuverChoices() {
    if (this.maneuverChoices.length) return;
    this.maneuverChoices = await loadMartialManeuverChoices();
  }

  async _loadDomainChoices() {
    if (this._domainsLoaded) return;
    this._domainsLoaded = true;
    const docs = await loadDomainChoiceDocuments();
    this.domainChoices = docs
      .map((doc) => this._mapDomainChoiceDoc(doc))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  _mapDomainChoiceDoc(doc) {
    const mapped = domainChoiceFromDocument(doc, characterSkillCatalog(this.actor?.system?.skills));
    return {
      ...mapped,
      source: formatSourceLabel(mapped.source, { uuid: mapped.uuid }),
      bonusSkillsLabel: (mapped.bonusClassSkills || [])
        .map((k) => characterSkillCatalog(this.actor?.system?.skills)[k]?.label || k)
        .join(", "),
      domainSpellRows: Object.entries(mapped.domainSpells || {})
        .map(([level, name]) => ({ level, name }))
        .sort((a, b) => Number(a.level) - Number(b.level))
    };
  }

  async _hydrateDomainChoice(uuid) {
    const choice = this.domainChoices.find((row) => row.uuid === uuid);
    if (!choice) return null;
    await hydrateDomainChoice(choice, characterSkillCatalog(this.actor?.system?.skills));
    choice.bonusSkillsLabel = (choice.bonusClassSkills || [])
      .map((k) => characterSkillCatalog(this.actor?.system?.skills)[k]?.label || k)
      .join(", ");
    choice.domainSpellRows = Object.entries(choice.domainSpells || {})
      .map(([level, name]) => ({ level, name }))
      .sort((a, b) => Number(a.level) - Number(b.level));
    return choice;
  }

  async _hydrateSelectedDomainChoices() {
    const uuids = [
      ...(this.state.selectedDomainUuids || []),
      ...(this.state.sacrificedDomains || []).map((entry) => entry?.uuid).filter(Boolean),
    ];
    await Promise.all(uuids.map((uuid) => this._hydrateDomainChoice(uuid)));
  }

  _domainMatchesSearch(domain, query) {
    if (!query) return true;
    const haystack = [
      domain?.name,
      domain?.source,
      domain?.grantedPower,
      domain?.bonusSkillsLabel,
      String(domain?.description || "").replace(/<[^>]+>/g, " ")
    ]
      .map((value) => String(value || "").toLowerCase())
      .join(" ");
    return haystack.includes(query);
  }

  _allowedLevelUpSteps() {
    const steps = ["class"];
    if (this._getDomainAllowance().total > 0) steps.push("domains");
    if (this._abilityPointsConfig().budget > 0) steps.push("abilities");
    steps.push("skills", "feats", "spells");
    return steps;
  }

  _addSelectedDomain(uuid) {
    if (!uuid) return;
    const allowance = this._getDomainAllowance().total;
    const current = this.state.selectedDomainUuids || [];
    if (current.includes(uuid) || (this.state.sacrificedDomains || []).some((d) => d.uuid === uuid)) return;
    if (allowance > 0 && this._selectedDomainCount() >= allowance) return;
    this.state.selectedDomainUuids = [...current, uuid];
    this.state.activeDomainUuid = uuid;
    this.render();
  }

  _sacrificeDomain(uuid) {
    if (!uuid) return;
    const allowance = this._getDomainAllowance().total;
    if (allowance <= 0) return;
    const dom = this.domainChoices.find((d) => d.uuid === uuid);
    if (!dom) return;
    const already = (this.state.sacrificedDomains || []).some((d) =>
      d.uuid === uuid || String(d.name || "").trim().toLowerCase() === dom.name.toLowerCase()
    );
    if (already) return;
    const selected = this.state.selectedDomainUuids || [];
    const kept = selected.includes(uuid);
    if (!kept && this._selectedDomainCount() >= allowance) return;
    this.state.selectedDomainUuids = selected.filter((id) => id !== uuid);
    this.state.sacrificedDomains = [
      ...(this.state.sacrificedDomains || []),
      {
        uuid: dom.uuid,
        name: dom.name,
        owned: (this.state.ownedDomainUuids || []).includes(uuid),
        session: true
      }
    ];
    this.state.activeDomainUuid = uuid;
    this.render();
  }

  _restoreSacrificedDomain(uuid, name = "") {
    const key = String(name || "").trim().toLowerCase();
    const row = (this.state.sacrificedDomains || []).find((d) =>
      (uuid && d.uuid === uuid) || (key && String(d.name || "").trim().toLowerCase() === key)
    );
    if (!row?.session) return;
    this.state.sacrificedDomains = (this.state.sacrificedDomains || []).filter((d) => d !== row);
    if (row.owned && row.uuid && !(this.state.selectedDomainUuids || []).includes(row.uuid)) {
      this.state.selectedDomainUuids = [...(this.state.selectedDomainUuids || []), row.uuid];
    }
    const tradeSlots = this._sessionDomainTradeCount();
    if ((this.state.domainTradeFeatUuids || []).length > tradeSlots) {
      this.state.domainTradeFeatUuids = this.state.domainTradeFeatUuids.slice(0, tradeSlots);
    }
    this.render();
  }

  _sessionDomainTradeCount() {
    return (this.state.sacrificedDomains || []).filter((d) => d.session).length;
  }

  async _hydrateActorDomains() {
    if (this._domainsHydrated) return;
    this._domainsHydrated = true;
    const actorDomains = Array.from(this.actor?.items ?? []).filter(isDomainItem);
    const priorSacrifices = getSacrificedDomains(this.actor);
    if (!actorDomains.length && !priorSacrifices.length) return;
    await this._loadDomainChoices();
    const matched = [];
    const unmatched = [];
    for (const dom of actorDomains) {
      const hit = this.domainChoices.find((d) => d.name.toLowerCase() === String(dom.name || "").trim().toLowerCase());
      if (hit) matched.push(hit.uuid);
      else unmatched.push(String(dom.name || "").trim());
    }
    this.state.selectedDomainUuids = [...new Set(matched)];
    this.state.ownedDomainUuids = [...this.state.selectedDomainUuids];
    this.state.unmatchedOwnedDomainNames = unmatched.filter(Boolean);
    this.state.sacrificedDomains = getSacrificedDomains(this.actor).map((name) => {
      const hit = this.domainChoices.find((d) => d.name.toLowerCase() === name.toLowerCase());
      return { uuid: hit?.uuid || "", name: hit?.name || name, owned: false, session: false };
    });
  }

  _domainClassForAllowance() {
    return this._selectedClass()
      || this.classChoices.find((c) => c.uuid === this.state.activeClassUuid)
      || null;
  }

  _classesForDomainAllowance() {
    const selected = this._domainClassForAllowance();
    const selectedKey = String(selected?.name || "").trim().toLowerCase();
    const rows = [];
    const seen = new Set();
    for (const item of Array.from(this.actor?.items ?? []).filter((i) => i.type === "class")) {
      const key = String(item.name || "").trim().toLowerCase();
      if (!key) continue;
      seen.add(key);
      let level = Math.max(0, Math.floor(Number(item.system?.level) || 0));
      if (selectedKey && key === selectedKey) level += 1;
      const choice = this.classChoices.find((c) => String(c.name || "").trim().toLowerCase() === key);
      rows.push({
        name: item.name,
        level,
        variantOf: choice?.variantOf || item.system?.variantOf || "",
        domainSlots: choice?.domainSlots ?? item.system?.spellcasting?.domainSlots ?? 0
      });
    }
    if (selected && selectedKey && !seen.has(selectedKey)) {
      rows.push({
        name: selected.name,
        level: 1,
        variantOf: selected.variantOf || "",
        domainSlots: selected.domainSlots || 0
      });
    }
    return rows;
  }

  _getDomainAllowance() {
    return sumDomainAllowance(this._classesForDomainAllowance());
  }

  _selectedDomainCount() {
    return filledDomainSlots({
      selectedCount: (this.state.selectedDomainUuids || []).length + (this.state.unmatchedOwnedDomainNames || []).length,
      sacrificedCount: (this.state.sacrificedDomains || []).length
    });
  }

  _totalLevel() {
    return this.actor.items.filter((i) => i.type === "class").reduce((sum, cls) => sum + (Number(cls.system?.level) || 0), 0);
  }

  _nextLevel() {
    return this._totalLevel() + 1;
  }

  _isEpicUnlocked() {
    return isEpicLevelUnlocked(this._nextLevel());
  }

  _gmOverrideActive() {
    return gmRequirementOverrideActive(this.state);
  }

  _showUnavailableOptions() {
    return this.state.showUnavailable === true || this._gmOverrideActive();
  }

  _epicContentVisible() {
    return this._isEpicUnlocked() || this._gmOverrideActive();
  }

  _warnUnmetRequirement(kind, reasons = []) {
    const detail = (reasons || []).filter(Boolean).join("; ");
    const suffix = canGmOverrideRequirements()
      ? " Turn on Override requirements to add it anyway."
      : "";
    ui.notifications?.warn(`${kind} requirements not met${detail ? `: ${detail}` : ""}.${suffix}`);
  }

  _isLevel0Origin() {
    return Boolean(this.actor.getFlag?.("cts-dnd-35", "level0Origin"));
  }

  _isFreeLevel1() {
    return (
      this._isLevel0Origin() &&
      Boolean(this.actor.getFlag?.("cts-dnd-35", "level0PendingFreeLevel1")) &&
      this._totalLevel() === 0
    );
  }

  _abilityPointsConfig() {
    const hr = getHouseRules();
    const level = hr.classLevelXp && !this._isLevel0Origin() ? this._classLevelAfterGain() : this._nextLevel();
    return getAbilityPointsForLevel(level, { isLevel0Origin: this._isLevel0Origin() });
  }

  _abilityPointsSpent() {
    return ABILITY_KEYS.reduce((sum, key) => sum + Math.max(0, Math.floor(Number(this.state?.abilityIncreases?.[key]) || 0)), 0);
  }

  _resetAbilityIncreases() {
    this.state.abilityIncreases = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  }

  _projectedAbilityScore(key) {
    const ab = this.actor.system?.abilities?.[key] || {};
    const base = Number(ab.effective ?? ab.value) || 10;
    const add = Math.max(0, Math.floor(Number(this.state?.abilityIncreases?.[key]) || 0));
    return base + add;
  }

  _projectedAbilityMod(key) {
    return Math.floor((this._projectedAbilityScore(key) - 10) / 2);
  }

  _intMod() {
    return this._projectedAbilityMod("int");
  }

  _skillPointBudget() {
    const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    if (!cls) return 0;
    const humanBonus = (this.actor.system?.details?.race || "").toLowerCase() === "human" ? 1 : 0;
    const extra = getHouseRules().extraSkillPointsPerLevel || 0;
    const perLevel = Math.max(1, cls.skillRanksPerLevel + this._intMod() + humanBonus + extra);
    return this._isFreeLevel1() ? perLevel * 4 : perLevel;
  }

  _isClassSkill(skillKey) {
    const selectedClassSkills = this._selectedClassSkillKeys();
    return selectedClassSkills.includes(classSkillKeyFor(skillKey));
  }

  _selectedClassSkillKeys() {
    const keys = new Set(this.classSkillMap[this.state.selectedClassUuid] || []);
    const cls = this._selectedClass();
    if (cls && getDomainAllowanceForClass(domainClassStub(cls), 1) > 0) {
      for (const uuid of this.state.selectedDomainUuids || []) {
        const dom = this.domainChoices.find((d) => d.uuid === uuid);
        for (const skill of dom?.bonusClassSkills || []) keys.add(skill);
      }
    }
    return [...keys];
  }

  _hasAbleLearner() {
    if (actorHasAbleLearner(this.actor)) return true;
    const selected = this.featChoices.find((feat) => feat.uuid === this.state.selectedFeatUuid);
    const traded = [...(this.state.domainTradeFeatUuids || []), ...this._extraFeats().map((f) => f.uuid)]
      .map((uuid) => this.featChoices.find((feat) => feat.uuid === uuid)?.name)
      .filter(Boolean);
    return hasAbleLearnerFeat([selected?.name, ...traded].filter(Boolean));
  }

  /** Skills that are class skills only because of another class this character has. */
  _otherClassSkillKeys() {
    const selected = String(this._selectedClass()?.name || "").trim().toLowerCase();
    if (this._otherSkillsMemo?.selected === selected) return this._otherSkillsMemo.keys;
    const keys = new Set();
    const catalog = characterSkillCatalog(this.actor?.system?.skills);
    for (const item of this.actor.items.filter((i) => i.type === "class")) {
      const name = String(item.name || "").trim().toLowerCase();
      if (name === selected || !(Number(item.system?.level) > 0)) continue;
      const choice = this.classChoices.find((c) => String(c.name || "").trim().toLowerCase() === name);
      for (const k of [...(choice?.classSkills || []), ...normalizeClassSkillKeys(item.system?.classSkills, catalog)]) keys.add(k);
    }
    this._otherSkillsMemo = { selected, keys };
    return keys;
  }

  _buysAsClassSkill(skillKey) {
    if (this._isClassSkill(skillKey)) return true;
    const parent = classSkillKeyFor(skillKey);
    const flagged = Boolean(this.actor.system?.skills?.[skillKey]?.classSkill) || Boolean(this.actor.system?.skills?.[parent]?.classSkill);
    if (!flagged) return false;
    // A flag from another class keeps the higher cap but not the cheaper cost.
    if (!(this.classSkillMap[this.state.selectedClassUuid] || []).length) return true;
    return !this._otherClassSkillKeys().has(parent);
  }

  _skillCostOptions() {
    return {
      crossClassCost1: getHouseRules().crossClassCost1,
      ableLearner: this._hasAbleLearner(),
    };
  }

  _skillPointCostFor(skillKey, rankDelta) {
    if (isSpeakLanguageKey(skillKey)) {
      return speakLanguagePointCost(this._buysAsClassSkill(skillKey), rankDelta, this._skillCostOptions());
    }
    return getSkillPointCost(this._buysAsClassSkill(skillKey), rankDelta, this._skillCostOptions());
  }

  _skillRankCap(skillKey) {
    const everClassSkill =
      this._isClassSkill(skillKey) ||
      Boolean(this.actor.system?.skills?.[skillKey]?.classSkill) ||
      Boolean(this.actor.system?.skills?.[classSkillKeyFor(skillKey)]?.classSkill);
    const racialHd = Math.max(0, Math.floor(Number(this.actor.system?.details?.racialHd) || 0));
    if (isSpeakLanguageKey(skillKey)) {
      return speakLanguageRankCap(this._nextLevel() + racialHd, everClassSkill, {
        crossClassFullCap: getHouseRules().crossClassFullCap,
      });
    }
    return getSkillRankCap(this._nextLevel() + racialHd, everClassSkill, {
      crossClassFullCap: getHouseRules().crossClassFullCap,
    });
  }

  _skillSpent() {
    let spent = 0;
    for (const [key, ranks] of Object.entries(this.state.skillRanks)) {
      spent += this._skillPointCostFor(key, Number(ranks) || 0);
    }
    if (this.state.literacyBought) spent += LITERACY_SKILL_POINT_COST;
    return spent;
  }

  _levelUpClassNames() {
    const names = classNamesFrom(this.actor);
    const selected = this._selectedClass()?.name;
    if (selected && !names.some((name) => name.toLowerCase() === selected.toLowerCase())) names.push(selected);
    return names;
  }

  _levelUpFeatNames() {
    const names = [];
    const selected = this.featChoices.find((feat) => feat.uuid === this.state.selectedFeatUuid);
    if (selected?.name) names.push(selected.name);
    for (const uuid of [...(this.state.domainTradeFeatUuids || []), ...this._extraFeats().map((f) => f.uuid)]) {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      if (feat?.name) names.push(feat.name);
    }
    return names;
  }

  _masterLinguistPlan() {
    const saved = normalizeLanguageBuild(this.actor.system?.details?.languageBuild);
    const already = actorHasMasterLinguist(this.actor);
    const taking = namesIncludeMasterLinguist(this._levelUpFeatNames());
    const nextLevel = this._nextLevel();
    const takenAtLevel = already
      ? masterLinguistTakenLevel(this.actor, saved)
      : (taking ? nextLevel : 0);
    const totalSlots = masterLinguistSlots({
      hasFeat: already || taking,
      characterLevel: nextLevel,
      takenAtLevel,
    });
    const openSlots = Math.max(0, totalSlots - saved.masterLinguist.length);
    return { saved, already, taking, nextLevel, takenAtLevel, totalSlots, openSlots };
  }

  _languageStepContext() {
    const learnedSlots = Math.max(0, Math.floor(Number(this.state.skillRanks?.spl) || 0));
    this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, learnedSlots);
    const plan = this._masterLinguistPlan();
    this.state.masterLinguistLanguages = resizeLanguagePicks(this.state.masterLinguistLanguages, plan.openSlots);
    const classNames = this._levelUpClassNames();
    const alreadyLiterate = this.actor.system?.details?.literate === true
      || !actorStartsIlliterate(classNamesFrom(this.actor));
    const intScore = Number(this.actor.system?.abilities?.int?.effective ?? this.actor.system?.abilities?.int?.value) || 10;
    const saved = plan.saved;
    return buildLanguageStepContext({
      raceKey: raceKeyFromLabel(this.actor.system?.details?.race) || this.actor.system?.details?.race,
      classNames,
      intScore,
      bonusPicks: saved.bonus,
      bonusSlots: saved.bonus.length,
      learnedPicks: this.state.learnedLanguages,
      learnedSlots,
      masterPicks: this.state.masterLinguistLanguages,
      masterSlots: plan.openSlots,
      literacyBought: this.state.literacyBought,
      alreadyLiterate: alreadyLiterate || !actorStartsIlliterate(classNames),
    });
  }

  _languageApplyPatch() {
    const saved = normalizeLanguageBuild(this.actor.system?.details?.languageBuild);
    const classNames = this._levelUpClassNames();
    const raceKey = raceKeyFromLabel(this.actor.system?.details?.race) || this.actor.system?.details?.race;
    const step = this._languageStepContext();
    const learned = uniqueLanguages([...saved.learned, ...filledLanguagePicks(this.state.learnedLanguages)]);
    const plan = this._masterLinguistPlan();
    const masterLinguist = uniqueLanguages([
      ...saved.masterLinguist,
      ...filledLanguagePicks(this.state.masterLinguistLanguages),
    ]);
    const extra = uniqueLanguages([
      ...saved.extra,
      ...actorLanguageList(this.actor),
    ]);
    const literate = this.actor.system?.details?.literate === true
      || step.literate
      || !actorStartsIlliterate(classNames);
    return languageBuildPatch({
      raceKey,
      classNames,
      bonus: saved.bonus,
      learned,
      masterLinguist,
      extra,
      literate,
      literacyBought: saved.literacyBought || this.state.literacyBought,
      masterLinguistTakenLevel: plan.takenAtLevel || saved.masterLinguistTakenLevel,
    });
  }

  _isFeatLevel() {
    if (this._isFreeLevel1()) return false;
    const hr = getHouseRules();
    if (hr.classLevelXp) {
      const nextClassLevel = this._classLevelAfterGain();
      return nextClassLevel > 1 && isGeneralFeatLevel(nextClassLevel, hr.featProgression);
    }
    return isGeneralFeatLevel(this._nextLevel(), hr.featProgression);
  }

  _extraFeats() {
    return this.state.extraFeats || [];
  }

  _getCurrentFeatNames() {
    const known = getKnownFeatNames(this.actor);
    for (const { uuid, choice } of this._extraFeats()) {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      if (!feat?.name) continue;
      known.add(feat.name.toLowerCase());
      known.add(featDisplayName(feat.name, choice || "").toLowerCase());
    }
    if (this.state.selectedFeatUuid) {
      const feat = this.featChoices.find((entry) => entry.uuid === this.state.selectedFeatUuid);
      if (feat?.name) {
        known.add(feat.name.toLowerCase());
        known.add(featDisplayName(feat.name, this.state.selectedFeatChoice || "").toLowerCase());
      }
    }
    for (const [index, uuid] of (this.state.domainTradeFeatUuids || []).entries()) {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      if (!feat?.name) continue;
      known.add(feat.name.toLowerCase());
      known.add(featDisplayName(feat.name, this.state.domainTradeFeatChoices?.[index] || "").toLowerCase());
    }
    return known;
  }

  _pendingFeatChoiceItems() {
    const pending = [];
    for (const { uuid, choice } of this._extraFeats()) {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      if (feat?.name) pending.push({ type: "feat", name: featDisplayName(feat.name, choice || ""), system: { selection: choice || "" } });
    }
    if (this.state.selectedFeatUuid) {
      const feat = this.featChoices.find((entry) => entry.uuid === this.state.selectedFeatUuid);
      if (feat?.name) {
        pending.push({
          type: "feat",
          name: featDisplayName(feat.name, this.state.selectedFeatChoice || ""),
          system: { selection: this.state.selectedFeatChoice || "" },
        });
      }
    }
    for (const [index, uuid] of (this.state.domainTradeFeatUuids || []).entries()) {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      if (!feat?.name) continue;
      pending.push({
        type: "feat",
        name: featDisplayName(feat.name, this.state.domainTradeFeatChoices?.[index] || ""),
        system: { selection: this.state.domainTradeFeatChoices?.[index] || "" },
      });
    }
    return pending;
  }

  async _choiceForFeat(feat) {
    if (!feat || !featNeedsChoice(feat)) return "";
    return chooseFeatOption({
      feat,
      actor: this.actor,
      pending: this._pendingFeatChoiceItems(),
    });
  }

  _isClassAvailable(classChoice) {
    const uuid = classChoice?.uuid || "";
    if (uuid && this._classAvailabilityCache?.has(uuid)) {
      return this._classAvailabilityCache.get(uuid);
    }
    const check = evaluateClassAvailability({
      requirements: classChoice?.requirements || {},
      actor: this.actor,
      knownFeatNames: this._getCurrentFeatNames(),
      ignoreAlignmentRestrictions: getHouseRules().ignoreAlignmentRestrictions,
      skillCatalog: characterSkillCatalog(this.actor?.system?.skills),
      totalLevel: this._nextLevel(),
      source: classChoice?.rawSource ?? classChoice?.source ?? "",
      classType: classChoice?.classType ?? ""
    });
    const result = this._isFreeLevel1() && !isStandardClassName(classChoice?.name)
      ? {
        ...check,
        ok: false,
        reasons: ["Zero to Hero: Level 0 → 1 requires a standard class", ...(check.reasons || [])]
      }
      : check;
    if (uuid) {
      this._classAvailabilityCache ??= new Map();
      this._classAvailabilityCache.set(uuid, result);
    }
    return result;
  }

  _classBabValue(className, system, level) {
    const progression = resolveClassCombatProgression(className, system || {});
    const hr = getHouseRules();
    const fractional = Boolean(this.actor.system?.details?.fractional) || Boolean(hr.fractionalBabSaves);
    const lvl = Math.max(0, Math.floor(Number(level) || 0));
    if (lvl <= 0) return 0;
    if (fractional) {
      if (progression.bab === "high") return lvl;
      if (progression.bab === "low") return lvl / 2;
      return (lvl * 3) / 4;
    }
    const table = CTSDND35.babProgression[progression.bab] || CTSDND35.babProgression.med;
    return table[Math.min(lvl, 20) - 1] || 0;
  }

  /** Base attack bonus after the class level this wizard is about to grant. */
  _projectedBab() {
    const selected = this._selectedClass();
    if (!selected) return Math.floor(Number(this.actor.system?.attributes?.bab?.total) || 0);
    const hr = getHouseRules();
    const fractional = Boolean(this.actor.system?.details?.fractional) || Boolean(hr.fractionalBabSaves);
    const gestalt = Boolean(this.actor.system?.details?.gestalt) || Boolean(hr.gestaltCampaign);
    const selectedName = String(selected.name || "").trim().toLowerCase();
    let total = 0;
    let best = 0;
    let matched = false;
    for (const cls of this.actor.items.filter((item) => item.type === "class")) {
      const name = String(cls.name || "");
      const gaining = name.trim().toLowerCase() === selectedName;
      if (gaining) matched = true;
      const level = Math.floor(Number(cls.system?.level) || 0) + (gaining ? 1 : 0);
      const value = this._classBabValue(name, cls.system, level);
      total += value;
      best = Math.max(best, fractional ? Math.floor(value) : value);
    }
    if (!matched) {
      const value = this._classBabValue(selected.name, selected.system, 1);
      total += value;
      best = Math.max(best, fractional ? Math.floor(value) : value);
    }
    if (fractional) total = Math.floor(total);
    if (gestalt) total = best;
    const racialHd = Math.max(0, Math.floor(Number(this.actor.system?.details?.racialHd) || 0));
    if (racialHd) {
      const racialProg = this.actor.system?.details?.racialBab === "high" || this.actor.system?.details?.racialBab === "low"
        ? this.actor.system.details.racialBab
        : "med";
      const racialTable = CTSDND35.babProgression[racialProg] || CTSDND35.babProgression.med;
      total += racialTable[Math.min(racialHd, 20) - 1] || 0;
    }
    const epic = this._projectedEpic({ gestalt, fractional });
    if (epic) total += epic.babDelta + epic.attack;
    total += Math.floor(Number(this.actor.system?.attributes?.bab?.effectBonus) || 0);
    return total;
  }

  _projectedEpic({ gestalt, fractional }) {
    const rules = this.actor.system?.rules?.progression?.epic || {};
    if (rules.off || this._nextLevel() <= 20) return null;
    const selected = this._selectedClass();
    const key = castingKey(selected?.name);
    const rows = this.actor.items.filter((i) => i.type === "class").map((i) => ({
      name: i.name, type: "class",
      system: { ...i.system, level: (Number(i.system?.level) || 0) + (selected && castingKey(i.name) === key ? 1 : 0) },
    }));
    if (selected && !rows.some((r) => castingKey(r.name) === key)) {
      rows.push({ name: selected.name, type: "class", system: { ...(selected.system || { classType: selected.classType }), level: 1 } });
    }
    return epicAdjustment(rows, { gestalt, fractional, order: this._epicOrder() });
  }

  _epicOrder() {
    const order = [...(this.actor.system?.rules?.progression?.epic?.order || [])];
    const selected = this._selectedClass();
    if (selected && this._nextLevel() > 20 && !order.includes(castingKey(selected.name))) order.push(castingKey(selected.name));
    return order;
  }

  /** Base saves after the class level this wizard is about to grant. */
  _projectedBaseSaves() {
    const selected = this._selectedClass();
    const hr = getHouseRules();
    const fractional = Boolean(this.actor.system?.details?.fractional) || Boolean(hr.fractionalBabSaves);
    const gestalt = Boolean(this.actor.system?.details?.gestalt) || Boolean(hr.gestaltCampaign);
    const selectedName = String(selected?.name || "").trim().toLowerCase();
    const classSave = { fort: 0, ref: 0, will: 0 };
    const bestSave = { fort: 0, ref: 0, will: 0 };
    const hasGoodSave = { fort: false, ref: false, will: false };
    let anyClassSave = false;
    let matched = false;
    for (const cls of this.actor.items.filter((item) => item.type === "class")) {
      const name = String(cls.name || "");
      const gaining = Boolean(selectedName) && name.trim().toLowerCase() === selectedName;
      if (gaining) matched = true;
      const level = Math.floor(Number(cls.system?.level) || 0) + (gaining ? 1 : 0);
      if (level <= 0) continue;
      const progression = resolveClassCombatProgression(name, cls.system || {});
      for (const key of ["fort", "ref", "will"]) {
        const prog = progression.saves?.[key] === "high" ? "high" : "low";
        const table = CTSDND35.saveProgression[prog];
        if (prog === "high") hasGoodSave[key] = true;
        let saveValue = table[Math.min(level, 20) - 1] || 0;
        if (fractional) saveValue = prog === "high" ? level / 2 : level / 3;
        classSave[key] += saveValue;
        bestSave[key] = Math.max(bestSave[key], fractional ? (prog === "high" ? 2 + Math.floor(level / 2) : Math.floor(level / 3)) : saveValue);
      }
      anyClassSave = true;
    }
    if (selected && !matched) {
      const progression = resolveClassCombatProgression(selected.name, selected.system || {});
      for (const key of ["fort", "ref", "will"]) {
        const prog = progression.saves?.[key] === "high" ? "high" : "low";
        const table = CTSDND35.saveProgression[prog];
        if (prog === "high") hasGoodSave[key] = true;
        let saveValue = table[0] || 0;
        if (fractional) saveValue = prog === "high" ? 0.5 : 1 / 3;
        classSave[key] += saveValue;
        bestSave[key] = Math.max(bestSave[key], fractional ? (prog === "high" ? 2 : 0) : saveValue);
      }
      anyClassSave = true;
    }
    if (fractional) {
      for (const key of ["fort", "ref", "will"]) classSave[key] = Math.floor(classSave[key]) + (hasGoodSave[key] ? 2 : 0);
    }
    if (gestalt) {
      for (const key of ["fort", "ref", "will"]) classSave[key] = bestSave[key];
    }
    if (!anyClassSave) {
      return {
        fort: Math.floor(Number(this.actor.system?.attributes?.savingThrows?.fort?.baseUsed ?? this.actor.system?.attributes?.savingThrows?.fort?.base) || 0),
        ref: Math.floor(Number(this.actor.system?.attributes?.savingThrows?.ref?.baseUsed ?? this.actor.system?.attributes?.savingThrows?.ref?.base) || 0),
        will: Math.floor(Number(this.actor.system?.attributes?.savingThrows?.will?.baseUsed ?? this.actor.system?.attributes?.savingThrows?.will?.base) || 0),
      };
    }
    const epic = this._projectedEpic({ gestalt, fractional });
    const racial = this.actor.system?.attributes?.progression?.racial;
    for (const key of ["fort", "ref", "will"]) {
      if (epic) classSave[key] += epic.saveDelta[key] + epic.save;
      if (racial?.applied) classSave[key] += racial.saves[key] || 0;
    }
    return classSave;
  }

  _evaluateFeatPrerequisites(feat) {
    const projectedAbilities = Object.fromEntries(
      ABILITY_KEYS.map((k) => [k, { value: this._projectedAbilityScore(k) }])
    );
    const baseSaves = this._projectedBaseSaves();
    return evaluateFeatPrerequisites({
      prereqText: feat.prerequisites,
      abilities: projectedAbilities,
      bab: this._projectedBab(),
      totalLevel: this._nextLevel(),
      knownFeatNames: this._getCurrentFeatNames(),
      allFeatNames: this._allFeatNames ??= this.featChoices.map((f) => f.name),
      featName: feat.name,
      featType: feat.featType,
      actor: {
        system: {
          ...(this.actor.system || {}),
          attributes: {
            ...(this.actor.system?.attributes || {}),
            savingThrows: {
              fort: { ...(this.actor.system?.attributes?.savingThrows?.fort || {}), base: baseSaves.fort, classBase: baseSaves.fort, baseUsed: baseSaves.fort },
              ref: { ...(this.actor.system?.attributes?.savingThrows?.ref || {}), base: baseSaves.ref, classBase: baseSaves.ref, baseUsed: baseSaves.ref },
              will: { ...(this.actor.system?.attributes?.savingThrows?.will || {}), base: baseSaves.will, classBase: baseSaves.will, baseUsed: baseSaves.will },
            },
          },
        },
        items: this.actor.items,
      },
      skillCatalog: characterSkillCatalog(this.actor?.system?.skills)
    });
  }

  _classLevelAfterGain() {
    const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    if (!cls) return 1;
    const existing = this.actor.items.find((i) => i.type === "class" && i.name.toLowerCase() === cls.name.toLowerCase());
    return (Number(existing?.system?.level) || 0) + 1;
  }

  async _grantArtificerInfusions(classDoc) {
    if (specialClassKind(classDoc?.name) !== "artificer" && !this.actor.items.some((item) => item.type === "class" && specialClassKind(item.name) === "artificer")) {
      return;
    }
    await grantArtificerInfusions(this.actor, { spells: this.spellChoices });
  }

  _spellcastingType() {
    const cls = this._selectedClass();
    return String(cls?.spellcastingType || "").toLowerCase();
  }

  _spellcastingModeForClass(classDoc) {
    const name = classDoc?.name || this._selectedClass()?.name || "";
    hydrateClassSystem(name, classDoc?.system);
    const kind = specialClassKind(name);
    if (kind === "warlock" || kind === "dragonfire") return "invocation";
    if (kind === "artificer") return "infusion";
    if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") return "none";
    if (classDoc?.system?.spellcasting?.knowsAllSpells === true) return "prepared";
    const inferred = wizardCastingMode(classDoc);
    if (inferred) return inferred;
    const preparation = String(classDoc?.system?.spellcasting?.preparation || "").toLowerCase();
    if (preparation === "spontaneous" || preparation === "prepared") return preparation;
    const className = String(name).toLowerCase();
    if (["sorcerer", "bard", "assassin"].includes(className)) return "spontaneous";
    const type = String(classDoc?.system?.spellcasting?.type || this._spellcastingType() || "").toLowerCase();
    if (!type || type === "none" || type === "incarnum") return "none";
    if (type === "invocation") return "invocation";
    if (type === "infusion") return "infusion";
    return "prepared";
  }

  /** Casting changes for this level, including prestige advancement of other classes. */
  _castingGain(classDoc, to = this._classLevelAfterGain()) {
    if (!classDoc) return null;
    hydrateClassSystem(classDoc.name, classDoc.system);
    const classes = this.actor.items.filter((i) => i.type === "class");
    for (const c of classes) hydrateClassSystem(c.name, c.system);
    const system = this.actor.system || {};
    const rules = system.rules?.progression || {};
    let gain = castingGain(classes, system, classDoc, to - 1, to, rules);
    let entry = null;
    if (gain.advancer) {
      const key = gain.advancer.key;
      let state = rules;
      const mode = this.state.advanceMode || undefined;
      if (mode) {
        state = { ...rules, advance: { ...(rules.advance || {}), [key]: { ...(rules.advance?.[key] || {}), mode } } };
        gain = castingGain(classes, system, classDoc, to - 1, to, state);
      }
      entry = recordAdvanceChoice(gain.advancer, to, this.state.advancePicks || {}, mode);
      gain = castingGain(classes, system, classDoc, to - 1, to, { ...state, advance: { ...(state.advance || {}), [key]: entry } });
    }
    const picks = gain.gains.map((g) => ({
      ...g, mode: this._spellcastingModeForClass(g.doc), maxLevel: g.caster.psionic ? g.caster.maxSpellLevel : maxSpellLevelForClass(g.doc.system, g.to, g.doc.name),
    }));
    return { ...gain, entry, picks };
  }

  _castingPickFor(spell, gain) {
    const picks = (gain?.picks || []).filter((g) => g.mode !== "infusion");
    if (!picks.length) return null;
    if (picks.length === 1) return picks[0];
    const filter = this.state.spellPickTargets?.[spell?.uuid] || this.state.spellClassFilter;
    const hit = casterForSpell(spell, picks, filter && filter !== "all" ? filter : "");
    return picks.find((g) => g.caster === hit?.caster) || picks[0];
  }

  _gainAvailability(spell, gain, fallbackDoc) {
    const pick = this._castingPickFor(spell, gain);
    if (!pick) {
      const res = this._spellAvailability(spell, fallbackDoc || "", -1);
      return { ...res, pick: null };
    }
    return { ...this._spellAvailability(spell, pick.doc, pick.maxLevel), pick };
  }

  _gainCaps(gain) {
    const byLevel = {};
    let total = 0;
    let capped = false;
    for (const g of gain?.picks || []) {
      if (g.mode !== "spontaneous" && g.mode !== "invocation") continue;
      capped = true;
      total += this._spellPickCapForLevel(g.doc, g.from, g.to);
      for (const [lvl, n] of Object.entries(this._spellPickCapsByLevelForGain(g.doc, g.from, g.to))) byLevel[lvl] = (byLevel[lvl] || 0) + n;
    }
    return { capped, total, byLevel };
  }

  /** Why the current spell picks exceed what this level allows, or "". */
  _spellCapError(gain, uuids) {
    for (const g of gain?.picks || []) {
      if (g.mode !== "spontaneous" && g.mode !== "invocation") continue;
      const mine = uuids.map((u) => this.spellChoices.find((s) => s.uuid === u)).filter((s) => s && this._castingPickFor(s, gain) === g);
      const cap = this._spellPickCapForLevel(g.doc, g.from, g.to);
      if (mine.length > cap) return `You may pick at most ${cap} new ${isManifester(g.doc) ? "powers" : "spells"} for this level.`;
      const caps = this._spellPickCapsByLevelForGain(g.doc, g.from, g.to);
      const counts = this._selectedSpellCountsByLevel(g.doc, mine.map((s) => s.uuid));
      for (const [lvl, count] of Object.entries(counts)) {
        const max = Number(caps[lvl]) || 0;
        if (count > max) return `Too many level ${lvl} spells selected (${count}/${max}).`;
      }
    }
    return "";
  }

  _maxSpellLevelAfterGain(classDoc) {
    hydrateClassSystem(classDoc?.name, classDoc?.system);
    return maxSpellLevelForClass(classDoc?.system, this._classLevelAfterGain(), classDoc?.name || "");
  }

  _spellPickCapForLevel(classDoc, oldLevel, newLevel) {
    if (this._spellcastingModeForClass(classDoc) === "invocation") return warlockInvocationPickGain(oldLevel, newLevel);
    return wizardPickTotal(classDoc, oldLevel, newLevel);
  }

  _spellPickCapsByLevelForGain(classDoc, oldLevel, newLevel) {
    if (this._spellcastingModeForClass(classDoc) === "invocation") {
      const gain = warlockInvocationPickGain(oldLevel, newLevel);
      const max = warlockMaxInvocationLevel(newLevel);
      const caps = {};
      for (let level = 1; level <= max; level++) caps[String(level)] = gain;
      return caps;
    }
    return wizardPickCaps(classDoc, oldLevel, newLevel);
  }

  _selectedSpellCountsByLevel(classDoc = null, uuids = this.state.selectedSpellUuids) {
    const counts = {};
    const classTarget = classDoc || this._selectedClass()?.name || "";
    for (const uuid of uuids) {
      const spell = this.spellChoices.find((s) => s.uuid === uuid);
      if (!spell) continue;
      const availability = this._spellAvailability(spell, classTarget, Number.POSITIVE_INFINITY);
      const key = String(Number(availability.spellLevel) || 0);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }

  _spellAvailability(spell, classDocOrName, maxSpellLevel) {
    const documentLevel = Number(spell?.spellLevel) || 0;
    if (!classDocOrName) return { available: false, reason: "Select a class first", spellLevel: documentLevel };
    const spellLevel = resolveSpellLevelForClass(spell, classDocOrName);
    if (spellLevel === null) {
      return { available: false, reason: "Not on this class spell list", spellLevel: documentLevel };
    }
    if (!(maxSpellLevel >= 0) || spellLevel > maxSpellLevel) {
      return { available: false, reason: `Spell level ${spellLevel} is above what this class can cast`, spellLevel };
    }
    return { available: true, reason: "", spellLevel };
  }

  _spellMatchesClass(spell, classDocOrName) {
    return resolveSpellLevelForClass(spell, classDocOrName) !== null;
  }

  _spellClassLevelMap(spell) {
    return spellClassLevelMap(spell);
  }

  _normalizeSpellClassAlias(value) {
    return normalizeSpellClassAlias(value);
  }

  _selectedClass() {
    return this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid) || null;
  }

  _needsDivineWarlockChoice(cls = this._selectedClass()) {
    if (getHouseRules().divineHealingWarlock !== true) return false;
    if (specialClassKind(cls?.name) !== "warlock") return false;
    if (this.actor.system?.spellcasting?.warlock?.divineLocked === true) return false;
    return !this.actor.items.some((item) => item.type === "class"
      && specialClassKind(item.name) === "warlock"
      && (Number(item.system?.level) || 0) > 0);
  }

  async _classDocument() {
    const cls = this._selectedClass();
    if (!cls?.uuid) return null;
    return fromUuid(cls.uuid);
  }

  _hpGainForDisplay() {
    const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    if (!cls) return 0;
    const hd = parseHitDieSides(cls.hitDie || "d8");
    const conMod = this._projectedAbilityMod("con");
    const hasFrail = Boolean(this.actor.system?.attributes?.featProfile?.flawFrail) ||
      this.actor.items.some((i) => i.type === "feat" && isFlawItem(i) && /\bfrail\b/i.test(i.name || ""));
    let raw = 1;
    if (this.state.hpMethod === "fixed") raw = Math.floor(hd / 2) + 1;
    else if (this.state.hpMethod === "max") raw = hd;
    else if (this.state.hpMethod === "manual") raw = Math.max(1, Number(this.state.hpManual) || 1);
    else if (this.state.hpMethod === "roll") raw = Math.max(1, Number(this.state.hpManual) || 1);
    const afterCon = Math.max(1, raw + conMod);
    return hasFrail ? Math.max(0, afterCon - 1) : afterCon;
  }

  _featSlots(pendingFeatures = []) {
    return levelUpFeatSlots({ general: this._isFeatLevel(), features: pendingFeatures });
  }

  _requiresFeatSelection(pendingFeatures = []) {
    return this._featSlots(pendingFeatures) > 0;
  }

  async getData() {
    this._classAvailabilityCache = null;
    this._otherSkillsMemo = null;
    this._allFeatNames = null;
    await this._loadClassChoices();
    await this._hydrateActorDomains();
    if (
      this.state.step === "feats"
      || this.state.selectedFeatUuid
      || (this.state.domainTradeFeatUuids || []).length
    ) {
      await this._loadFeatChoices();
    }
    if (this.state.step === "spells" || (this.state.selectedSpellUuids || []).length) {
      await this._loadSpellChoices();
    }
    if (this.state.step === "spells" || (this.state.selectedManeuverUuids || []).length) {
      await this._loadManeuverChoices();
    }

    const context = super.getData() ?? {};
    const showUnavailable = this._showUnavailableOptions();
    const featSearch = featSearchKey(this.state.featSearch);
    const nextLevel = this._nextLevel();

    const hr = getHouseRules();
    const useClassLevelXp = Boolean(hr.classLevelXp);
    const isGM = Boolean(game.user?.isGM);
    context.isGM = isGM;
    context.gmOverrideRequirements = this._gmOverrideActive();
    const classXpSummary = useClassLevelXp ? getActorClassXpSummary(this.actor) : null;
    const classXpByName = new Map(
      (classXpSummary?.rows ?? []).map((r) => [String(r.name || "").trim().toLowerCase(), r])
    );

    const existingClassLevels = new Map();
    const ownedClassNames = new Set();
    for (const item of this.actor.items.filter((i) => i.type === "class")) {
      const key = String(item.name || "").trim().toLowerCase();
      if (!key) continue;
      ownedClassNames.add(key);
      existingClassLevels.set(key, (existingClassLevels.get(key) || 0) + (Number(item.system?.level) || 0));
    }
    const isFreeLevel1Now = this._isFreeLevel1();
    const hasExistingClass = !isFreeLevel1Now && (classXpSummary?.activeClassCount ?? this._totalLevel()) > 0;
    const bypassNpcTrainingGate = this.actor.type === "npc" && isGM;
    const requireTrainer = useClassLevelXp && Boolean(hr.requireTrainerForNewClass) && !bypassNpcTrainingGate;
    const unlockBase = useClassLevelXp && !bypassNpcTrainingGate ? Math.max(0, Math.floor(Number(hr.classUnlockXpBase) || 0)) : 0;
    const nextUnlockCost = useClassLevelXp ? getNextClassUnlockCost(this.actor, hr) : 0;

    if (!this._appliedInitialClass && this.initialClassItemId) {
      this._appliedInitialClass = true;
      const targetItem = this.actor.items.get(this.initialClassItemId);
      const targetKey = String(targetItem?.name || "").trim().toLowerCase();
      const matched = targetKey
        ? this.classChoices.find((c) => String(c.name || "").trim().toLowerCase() === targetKey)
        : null;
      if (matched) {
        this.state.selectedClassUuid = matched.uuid;
        this.state.activeClassUuid = matched.uuid;
      }
    }

    const epicUnlocked = this._epicContentVisible();
    context.isEpicUnlocked = epicUnlocked;
    const visibleBaseClasses = epicUnlocked
      ? this.classChoices
      : this.classChoices.filter((c) => !isEpicClass(c));
    if (this.state.activeClassUuid && !visibleBaseClasses.some((c) => c.uuid === this.state.activeClassUuid)) {
      this.state.activeClassUuid = "";
    }

    const allClassChoices = visibleBaseClasses.map((c) => {
      const check = this._isClassAvailable(c);
      const key = String(c.name || "").trim().toLowerCase();
      const currentLevel = existingClassLevels.get(key) || 0;
      const isOwned = ownedClassNames.has(key);
      const isApprentice = isOwned && currentLevel === 0;
      const xpRow = classXpByName.get(key) || null;
      const isNewAdditional = !isOwned && hasExistingClass;
      const needsTrainerGate = isNewAdditional && requireTrainer;
      const needsTrainingStart = isNewAdditional && (requireTrainer || unlockBase > 0);
      const canStartTraining = needsTrainingStart && (check.ok || this._gmOverrideActive()) && (!requireTrainer || isGM);
      const extraReasons = [];
      let available = check.ok;
      if (needsTrainerGate) {
        available = false;
        extraReasons.push(
          isGM
            ? "Requires a trainer — click \"Begin Training (Lvl 0)\" below once the player finds a trainer."
            : "Requires a trainer (the GM must start Level 0 training for this class first)."
        );
      } else if (needsTrainingStart && unlockBase > 0) {
        available = false;
        extraReasons.push(`Costs ${nextUnlockCost.toLocaleString("en-US")} XP to unlock — click "Start Training (Lvl 0)" below to begin routing XP.`);
      } else if (useClassLevelXp && isApprentice && xpRow && xpRow.xpNext > 0 && !xpRow.ready && !isGM) {
        available = false;
        extraReasons.push(`Training in progress: ${xpRow.xpFormatted} / ${xpRow.xpNextFormatted} XP (${xpRow.xpRemainingFormatted} XP remaining to unlock Level 1).`);
      }
      const combinedReasons = [...(check.reasons || []), ...extraReasons];
      return {
        ...c,
        available,
        baseAvailable: check.ok,
        unavailableReason: combinedReasons.join(" "),
        requirementWarnings: isOwned && currentLevel > 0 ? [] : cleanRequirementWarnings(check.warnings),
        currentLevel,
        isOwned,
        isApprentice,
        isCurrentClass: isOwned,
        needsTrainerGate,
        needsTrainingStart,
        canStartTraining,
        unlockCost: isNewAdditional ? nextUnlockCost : (xpRow?.unlockXp || 0),
        classXp: xpRow,
        isReadyToLevelUp: Boolean(xpRow?.ready),
      };
    });
    // Validate selected class against unfiltered availability so searching never clears it.
    if (this.state.selectedClassUuid && !allClassChoices.some((c) => c.uuid === this.state.selectedClassUuid && (c.available || (this._gmOverrideActive() && c.baseAvailable === false)))) {
      this.state.selectedClassUuid = "";
      this.state.selectedSpellUuids = [];
      this.state.activeSpellUuid = "";
    }
    const domainInfo = this._getDomainAllowance();
    if (domainInfo.total > 0 || (this.state.selectedDomainUuids || []).length > 0 || (this.state.unmatchedOwnedDomainNames || []).length > 0 || (this.state.sacrificedDomains || []).length > 0) {
      await this._loadDomainChoices();
      await this._hydrateSelectedDomainChoices();
    }
    const selectedClassSkills = this._selectedClassSkillKeys();
    const budget = this._skillPointBudget();
    const spent = this._skillSpent();

    const isLevel0Origin = this._isLevel0Origin();
    const isFreeLevel1 = this._isFreeLevel1();
    const abilityCfg = this._abilityPointsConfig();
    const hasAbilityStep = abilityCfg.budget > 0;
    const validSteps = this._allowedLevelUpSteps();
    if (!validSteps.includes(this.state.step)) this.state.step = "class";

    const classDoc = await this._classDocument();
    const pendingFeatures = getClassFeatureGrants(classDoc?.system, this._classLevelAfterGain() - 1, this._classLevelAfterGain());
    const isFeatLevel = this._isFeatLevel();
    const requiresFeatChoice = this._requiresFeatSelection(pendingFeatures);
    const featSlots = this._featSlots(pendingFeatures);
    this.state.extraFeats = this._extraFeats().slice(0, Math.max(0, featSlots - 1));
    if (!this.state.selectedFeatUuid && this.state.extraFeats.length) {
      const [first, ...rest] = this.state.extraFeats;
      this.state.selectedFeatUuid = first.uuid;
      this.state.selectedFeatChoice = first.choice;
      this.state.extraFeats = rest;
    }
    const levelFeatsTaken = (this.state.selectedFeatUuid ? 1 : 0) + this.state.extraFeats.length;
    this._lastRequiresFeatChoice = requiresFeatChoice;

    const isOptionalFeatTradeLevel = hasAbilityStep && abilityCfg.tradable && !requiresFeatChoice;
    if (isOptionalFeatTradeLevel && this.state.selectedFeatUuid && this._abilityPointsSpent() > 0) {
      this.state.selectedFeatUuid = "";
    }
    const tradedPointsForFeat = isOptionalFeatTradeLevel && Boolean(this.state.selectedFeatUuid);
    const effectiveAbilityCfg = tradedPointsForFeat ? { budget: 0, maxPerStat: 0 } : abilityCfg;
    const abilityCheck = validateLevel0AbilityAllocations(this.state.abilityIncreases, effectiveAbilityCfg);
    const featBlockedByAbilities = isOptionalFeatTradeLevel && abilityCheck.spent > 0;

    context.actor = this.actor;
    context.state = this.state;
    context.isLevel0Origin = isLevel0Origin;
    context.isFreeLevel1 = isFreeLevel1;
    context.hasAbilityStep = hasAbilityStep;
    context.abilityTradeAllowed = Boolean(abilityCfg.tradable);
    context.multipleFeatSlots = featSlots > 1;
    context.tradedPointsForFeat = tradedPointsForFeat;
    context.featBlockedByAbilities = featBlockedByAbilities;
    const tradeSlotsPending = Math.max(0, this._sessionDomainTradeCount() - (this.state.domainTradeFeatUuids || []).length);
    context.featSummaryLabel = tradeSlotsPending
      ? `${tradeSlotsPending} domain`
      : featSlots > 1 && levelFeatsTaken < featSlots
        ? `${levelFeatsTaken}/${featSlots}`
      : this.state.selectedFeatUuid
        ? "Chosen"
        : requiresFeatChoice
          ? "Required"
          : featBlockedByAbilities
            ? "None"
            : "Optional";
    context.abilityPointsBudget = abilityCfg.budget;
    context.abilityMaxPerStat = abilityCfg.maxPerStat;
    context.abilityPointsSpent = abilityCheck.spent;
    context.abilityPointsRemaining = tradedPointsForFeat ? 0 : abilityCheck.remaining;
    context.abilityPointsComplete = tradedPointsForFeat || abilityCheck.complete;
    context.abilityIncreaseRows = ABILITY_KEYS.map((key) => {
      const ab = this.actor.system?.abilities?.[key] || {};
      const current = Number(ab.value) || 10;
      const effective = Number(ab.effective ?? ab.value) || 10;
      const add = Math.max(0, Math.floor(Number(this.state.abilityIncreases?.[key]) || 0));
      const nextVal = current + add;
      const nextMod = Math.floor((effective + add - 10) / 2);
      return {
        key,
        label: CTSDND35.abilities[key],
        current,
        add,
        nextVal,
        nextMod,
        nextModLabel: nextMod >= 0 ? `+${nextMod}` : `${nextMod}`,
        canInc: !tradedPointsForFeat && add < abilityCfg.maxPerStat && abilityCheck.remaining > 0,
        canDec: !tradedPointsForFeat && add > 0
      };
    });

    context.isStep1 = this.state.step === "class";
    context.isStepDomains = this.state.step === "domains";
    context.isStepAbilities = this.state.step === "abilities";
    context.isStep2 = this.state.step === "skills";
    context.isStep3 = this.state.step === "feats";
    context.isStep4 = this.state.step === "spells";
    context.showDomainStep = domainInfo.total > 0;
    let visibleClassChoices = showUnavailable
      ? allClassChoices
      : allClassChoices.filter((c) => c.available || c.canStartTraining || c.isOwned);
    const rawTypeFilter = this.state.classTypeFilter || "all";
    const classTypeFilter = ["all", "base", "prestige"].includes(rawTypeFilter) ? rawTypeFilter : "all";
    context.classTypeFilter = classTypeFilter;
    if (classTypeFilter === "base") {
      visibleClassChoices = visibleClassChoices.filter((c) => c.isOwned || String(c.classType || "base").toLowerCase() !== "prestige");
    } else if (classTypeFilter === "prestige") {
      visibleClassChoices = visibleClassChoices.filter((c) => c.isOwned || String(c.classType || "").toLowerCase() === "prestige");
    }
    context.classBookChoices = listClassSourceBooks(visibleClassChoices);
    this.state.classBookFilter = normalizeClassBookFilter(this.state.classBookFilter, context.classBookChoices);
    context.classBookFilter = this.state.classBookFilter;
    if (context.classBookFilter !== "all") {
      visibleClassChoices = visibleClassChoices.filter((c) => c.isOwned || classMatchesBookFilter(c, context.classBookFilter));
    }
    const annotatedClassChoices = visibleClassChoices.map((c) => ({
      ...c,
      isSelected: c.uuid === this.state.selectedClassUuid,
      isActive: c.uuid === (this.state.activeClassUuid || this.state.selectedClassUuid)
    }));
    const ownedUuids = new Set(annotatedClassChoices.filter((c) => c.isOwned).map((c) => c.uuid));
    if (this.state.selectedClassUuid) ownedUuids.add(this.state.selectedClassUuid);
    const groupedClassChoices = groupClassesWithVariants(annotatedClassChoices, {
      searchQuery: this.state.classSearch || "",
      expandedParents: this.state.expandedClassParents || {},
      activeUuid: this.state.activeClassUuid || this.state.selectedClassUuid || "",
      selectedUuids: ownedUuids
    });
    const groupIsCurrent = (group) => Boolean(group.isCurrentClass || (group.variants || []).some((v) => v.isCurrentClass));
    const groupCurrentLevel = (group) => Math.max(
      Number(group.currentLevel) || 0,
      ...(group.variants || []).map((v) => Number(v.currentLevel) || 0)
    );
    context.classChoicesForSelect = groupedClassChoices;
    context.currentClassChoices = groupedClassChoices
      .filter(groupIsCurrent)
      .sort((a, b) => (groupCurrentLevel(b) - groupCurrentLevel(a)) || a.name.localeCompare(b.name));
    context.otherClassChoices = groupedClassChoices.filter((c) => !groupIsCurrent(c));
    const previewUuid = this.state.activeClassUuid || this.state.selectedClassUuid;
    const activeClassRaw = allClassChoices.find((c) => c.uuid === previewUuid) || null;
    context.classListActiveUuid = previewUuid || "";
    if (activeClassRaw) {
      await this._hydrateChoiceDescription(this.classChoices, activeClassRaw.uuid);
      context.activeClass = { ...activeClassRaw, description: await this._enrichHtml(activeClassRaw.description) };
      const trainingBlocked = activeClassRaw.available === false && activeClassRaw.baseAvailable !== false;
      context.activeClassIsAvailable = Boolean(activeClassRaw.available || (this._gmOverrideActive() && !trainingBlocked));
      context.activeClassRequirementText = activeClassRaw.unavailableReason || "";
      context.activeClassWarnings = activeClassRaw.requirementWarnings || [];
      context.activeClassIsSelected = activeClassRaw.uuid === this.state.selectedClassUuid;
      context.activeClassParentName = activeClassRaw.isVariant ? (activeClassRaw.variantOf || "") : "";
      const parentNameKey = activeClassRaw.isVariant && activeClassRaw.variantOf
        ? activeClassRaw.variantOf.trim().toLowerCase()
        : String(activeClassRaw.name || "").trim().toLowerCase();
      const parentDoc = visibleBaseClasses.find(
        (c) => !c.isVariant && String(c.name || "").trim().toLowerCase() === parentNameKey
      );
      const familyVariants = visibleBaseClasses
        .filter((c) => c.isVariant && String(c.variantOf || "").trim().toLowerCase() === parentNameKey)
        .sort((a, b) => a.name.localeCompare(b.name));
      if (parentDoc && familyVariants.length > 0) {
        const makeMember = (cls, isParent) => ({
          uuid: cls.uuid,
          name: cls.name,
          label: isParent ? `Standard ${cls.name}` : cls.name,
          isParent,
          isActive: cls.uuid === previewUuid,
          available: allClassChoices.find((c) => c.uuid === cls.uuid)?.available !== false
        });
        context.activeClassFamily = [
          makeMember(parentDoc, true),
          ...familyVariants.map((v) => makeMember(v, false))
        ];
      } else {
        context.activeClassFamily = [];
      }
    } else {
      context.activeClass = null;
      context.activeClassIsAvailable = true;
      context.activeClassRequirementText = "";
      context.activeClassIsSelected = false;
      context.activeClassParentName = "";
      context.activeClassFamily = [];
    }
    context.domainAllowance = domainInfo.total;
    const selectedClassForDomains = this._domainClassForAllowance();
    context.domainPanelTitle = selectedClassForDomains && /\bcleric\b/i.test(`${selectedClassForDomains.name} ${selectedClassForDomains.variantOf || ""}`)
      ? "Cleric Domains"
      : "Domains";
    context.bonusDomainsHint = domainInfo.bonusDomains.length
      ? `Bonus domain note: ${domainInfo.bonusDomains.join(", ")} is typically taken as a bonus domain.`
      : "";
    const selectedDomainSet = new Set(this.state.selectedDomainUuids || []);
    const ownedDomainSet = new Set(this.state.ownedDomainUuids || []);
    const sacrificedDomains = (this.state.sacrificedDomains || []).map((entry) => ({
      uuid: entry.uuid || "",
      name: entry.name,
      canRestore: entry.session === true
    }));
    const sacrificedUuidSet = new Set(sacrificedDomains.map((d) => d.uuid).filter(Boolean));
    const sacrificedNameSet = new Set(sacrificedDomains.map((d) => String(d.name || "").trim().toLowerCase()));
    const domainQuery = String(this.state.domainSearch || "").trim().toLowerCase();
    context.selectedDomains = [
      ...(this.state.unmatchedOwnedDomainNames || []).map((name) => ({
        uuid: "",
        name,
        source: "",
        grantedPower: "",
        bonusSkillsLabel: "",
        canRemove: false
      })),
      ...(this.state.selectedDomainUuids || [])
        .map((uuid) => this.domainChoices.find((d) => d.uuid === uuid))
        .filter(Boolean)
        .map((dom) => ({ ...dom, canRemove: !ownedDomainSet.has(dom.uuid) }))
    ];
    context.sacrificedDomains = sacrificedDomains;
    context.domainTradeFeatSlots = domainTradeFeatSlots(this._sessionDomainTradeCount(), domainInfo.total);
    context.domainChoicesForList = this.state.step === "domains"
      ? this.domainChoices
          .filter((d) => this._domainMatchesSearch(d, domainQuery))
          .map((d) => ({
            ...d,
            selected: selectedDomainSet.has(d.uuid),
            sacrificed: sacrificedUuidSet.has(d.uuid) || sacrificedNameSet.has(String(d.name || "").trim().toLowerCase())
          }))
      : [];
    const listedDomainUuids = new Set(context.domainChoicesForList.map((d) => d.uuid));
    if (this.state.step === "domains" && this.state.activeDomainUuid && !listedDomainUuids.has(this.state.activeDomainUuid)) {
      this.state.activeDomainUuid = "";
    }
    const activeDomain = this.state.step === "domains"
      ? (this.domainChoices.find((d) => d.uuid === this.state.activeDomainUuid) || context.domainChoicesForList[0] || null)
      : null;
    const activeSacrificed = Boolean(activeDomain && (
      sacrificedUuidSet.has(activeDomain.uuid)
      || sacrificedNameSet.has(String(activeDomain.name || "").trim().toLowerCase())
    ));
    if (activeDomain) await this._hydrateDomainChoice(activeDomain.uuid);
    const hydratedActiveDomain = activeDomain
      ? this.domainChoices.find((d) => d.uuid === activeDomain.uuid) || activeDomain
      : null;
    context.activeDomain = hydratedActiveDomain
      ? { ...hydratedActiveDomain, selected: selectedDomainSet.has(hydratedActiveDomain.uuid), sacrificed: activeSacrificed }
      : null;
    context.activeDomainUuid = context.activeDomain?.uuid || "";
    context.totalDomainsLoaded = this.domainChoices.length;
    context.selectedDomainCount = this._selectedDomainCount();
    context.canAddMoreDomains = domainInfo.total > 0 && context.selectedDomainCount < domainInfo.total;
    context.canSacrificeActiveDomain = Boolean(
      context.activeDomain
      && !context.activeDomain.sacrificed
      && (context.activeDomain.selected || context.canAddMoreDomains)
    );
    context.domainsComplete = domainInfo.total <= 0 || context.selectedDomainCount >= domainInfo.total;
    const selectedClassObj = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    context.selectedClassName = selectedClassObj?.name || "";
    context.showDivineWarlockChoice = this._needsDivineWarlockChoice(selectedClassObj);
    context.divineWarlock = this.state.divineWarlock === true;
    context.classLevelXp = useClassLevelXp;
    context.isGM = isGM;
    context.requireTrainerForNewClass = requireTrainer;
    context.nextUnlockCost = nextUnlockCost;
    context.nextUnlockCostFormatted = nextUnlockCost.toLocaleString("en-US");
    context.activeClassCanStartTraining = Boolean(activeClassRaw?.canStartTraining);
    context.activeClassNeedsTrainer = Boolean(activeClassRaw?.needsTrainerGate);
    context.selectedClassXp = selectedClassObj
      ? classXpByName.get(String(selectedClassObj.name || "").trim().toLowerCase()) || null
      : null;
    context.totalLevel = this._totalLevel();
    context.nextLevel = nextLevel;
    context.classLevelAfterGain = this._classLevelAfterGain();
    context.currentSelectedClassLevel = Math.max(0, context.classLevelAfterGain - 1);
    context.hpGainPreview = this._hpGainForDisplay();
    context.skillPointBudget = budget;
    context.skillPointSpent = spent;
    context.skillPointRemaining = budget - spent;
    context.ableLearnerActive = this._hasAbleLearner();
    context.languageStep = { ...this._languageStepContext(), bonusEditable: false };

    const gain = this._castingGain(classDoc);
    const leadPick = gain?.picks.find((g) => g.mode === "spontaneous") || gain?.picks[0] || null;
    const ownMode = this._spellcastingModeForClass(classDoc);
    const spellcastingMode = leadPick?.mode || (gain && !gain.picks.length && ownMode !== "infusion" ? "none" : ownMode);
    const castingDoc = leadPick?.doc || classDoc;
    context.advancement = gain ? advancementView(gain.advancer, gain.plan, { level: this._classLevelAfterGain() }) : null;
    context.castingGains = (gain?.picks || []).map((g) => ({
      name: g.caster.name, type: g.caster.type, casterLevel: g.caster.casterLevel, ability: g.caster.ability,
      label: g.caster.psionic ? "manifester level" : "caster level", advanced: g.advanced,
    }));
    context.isManifester = Boolean(leadPick && isManifester(leadPick.doc));
    context.spellcastingMode = spellcastingMode;
    context.isPreparedCaster = spellcastingMode === "prepared";
    context.isSpontaneousCaster = spellcastingMode === "spontaneous" || spellcastingMode === "invocation";
    context.knowsAllClassSpells = castingDoc?.system?.spellcasting?.knowsAllSpells === true;
    context.isInfusionCaster = spellcastingMode === "infusion";
    context.infusionUses = context.isInfusionCaster
      ? artificerInfusionUseSummary(leadPick?.to ?? this._classLevelAfterGain(), this.actor.system?.abilities?.int?.effective ?? this.actor.system?.abilities?.int?.value ?? 10)
      : [];
    context.pendingFeatures = pendingFeatures;
    context.isFeatLevel = isFeatLevel;
    context.requiresFeatChoice = requiresFeatChoice;

    const onFeatStep = context.isStep3;
    const visibleBaseFeats = epicUnlocked
      ? this.featChoices
      : this.featChoices.filter((f) => !isEpicFeat(f));
    if (!epicUnlocked && isEpicFeatType(this.state.featTypeFilter)) {
      this.state.featTypeFilter = "all";
    }
    if (this.state.selectedFeatUuid && this.featChoices.length) {
      const existingSelectedFeat = visibleBaseFeats.find((f) => f.uuid === this.state.selectedFeatUuid);
      if (!existingSelectedFeat || (!this._evaluateFeatPrerequisites(existingSelectedFeat).ok && !this._gmOverrideActive())) {
        this.state.selectedFeatUuid = "";
      }
    }
    const allFeatChoices = onFeatStep
      ? visibleBaseFeats.map((f) => {
          const check = this._evaluateFeatPrerequisites(f);
          return { ...f, prereqOk: check.ok, prereqReason: check.reasons.join("; ") };
        })
      : [];
    const availabilityFilteredFeats = onFeatStep
      ? allFeatChoices.filter((f) => showUnavailable || f.prereqOk)
      : [];
    context.featTypes = onFeatStep
      ? featTypeFilterOptions(availabilityFilteredFeats.map((f) => f.featType))
      : [];
    const featTypeFilter = this.state.featTypeFilter || "all";
    const chosenFeatUuids = new Set([
      this.state.selectedFeatUuid,
      ...this._extraFeats().map((f) => f.uuid),
      ...(this.state.domainTradeFeatUuids || [])
    ].filter(Boolean));
    context.featChoices = availabilityFilteredFeats.filter((f) => {
      if (chosenFeatUuids.has(f.uuid) && !(isRepeatableFeat(f) && (levelFeatsTaken < featSlots || tradeSlotsPending > 0))) return false;
      const searchOk = !featSearch || featSearchKey(f.name).includes(featSearch);
      const typeOk = featTypeMatchesFilter(f.featType, featTypeFilter);
      return searchOk && typeOk;
    });
    if (onFeatStep && this.state.activeFeatUuid && !context.featChoices.some((f) => f.uuid === this.state.activeFeatUuid)) {
      this.state.activeFeatUuid = "";
    }
    const activeFeatRaw = onFeatStep
      ? context.featChoices.find((f) => f.uuid === this.state.activeFeatUuid) || null
      : null;
    const activeFeatSource = activeFeatRaw && await this._hydrateChoiceDescription(this.featChoices, activeFeatRaw.uuid);
    context.activeFeat = activeFeatRaw
      ? { ...activeFeatRaw, description: await this._enrichHtml(activeFeatSource?.description) }
      : null;
    context.selectedFeats = [
      ...(this.state.selectedFeatUuid
        ? [this.featChoices.find((f) => f.uuid === this.state.selectedFeatUuid)].filter(Boolean).map((feat) => ({
          ...feat,
          name: featDisplayName(feat.name, this.state.selectedFeatChoice || ""),
          slot: "main",
        }))
        : []),
      ...this._extraFeats().map(({ uuid, choice }, index) => {
        const feat = this.featChoices.find((f) => f.uuid === uuid);
        return feat ? { ...feat, name: featDisplayName(feat.name, choice || ""), slot: `extra:${index}` } : null;
      }).filter(Boolean),
      ...(this.state.domainTradeFeatUuids || [])
        .map((uuid, index) => {
          const feat = this.featChoices.find((f) => f.uuid === uuid);
          if (!feat) return null;
          return { ...feat, name: featDisplayName(feat.name, this.state.domainTradeFeatChoices?.[index] || ""), slot: `trade:${index}` };
        })
        .filter(Boolean)
    ];
    const tradeSlots = context.domainTradeFeatSlots || 0;
    const tradeTaken = (this.state.domainTradeFeatUuids || []).length;
    context.featsRemaining = Math.max(0, featSlots - levelFeatsTaken)
      + Math.max(0, tradeSlots - tradeTaken);
    context.showUnavailableOptions = showUnavailable;
    context.selectedClassSkills = new Set(selectedClassSkills);
    context.skillRows = skillEntriesWithSpecialties(this.state.skillSpecialties).map((def) => {
      const key = def.key;
      const currentRanks = Number(this.actor.system?.skills?.[key]?.ranks) || 0;
      const addRanks = Number(this.state.skillRanks[key]) || 0;
      const abilityMod = this._projectedAbilityMod(def.ability);
      const isClassSkill = selectedClassSkills.includes(classSkillKeyFor(key));
      const rankCap = this._skillRankCap(key);
      const projectedRanks = currentRanks + addRanks;
      const speak = isSpeakLanguageKey(key);
      const nextStep = speak
        ? speakLanguageRankStep(projectedRanks, rankCap)
        : getSkillRankStep(this._buysAsClassSkill(key), projectedRanks, rankCap, this._skillCostOptions());
      return {
        key,
        label: def.label,
        ability: speak ? "—" : def.ability.toUpperCase(),
        currentRanks,
        addRanks,
        isClassSkill,
        isSpecialty: def.isSpecialty,
        canAddSpecialty: def.canAddSpecialty,
        canRemoveSpecialty: def.isSpecialty && !this.actor.system?.skills?.[key],
        rankCap,
        pointCost: nextStep > 0
          ? (this._skillPointCostFor(key, addRanks + nextStep) - this._skillPointCostFor(key, addRanks))
          : this._skillPointCostFor(key, nextStep || 0.5),
        projectedTotal: speak ? projectedRanks : (skillRankBonus(projectedRanks) + abilityMod)
      };
    });
    const skillFilter = this.state.skillFilter || "all";
    context.skillFilter = skillFilter;
    const classSkillsKnown = context.skillRows.some((row) => row.isClassSkill);
    if (skillFilter === "class") {
      context.skillRows = context.skillRows.filter((row) => row.isClassSkill);
    } else if (skillFilter === "cross") {
      context.skillRows = context.skillRows.filter((row) => !row.isClassSkill);
    } else if (!showUnavailable && classSkillsKnown) {
      context.skillRows = context.skillRows.filter((row) => row.isClassSkill || row.currentRanks > 0 || row.addRanks > 0 || row.key === "spl");
    }
    hydrateClassSystem(classDoc?.name, classDoc?.system);
    context.spellcastingPreview = leadPick
      ? { key: leadPick.caster.key, data: { ...storedCastingRow(leadPick.caster), casterLevel: leadPick.caster.casterLevel } }
      : gain ? null : getSpellcastingProgression(classDoc?.system, classDoc?.name || "", this._classLevelAfterGain(), this.actor.system?.spellcasting);
    const maxSpellLevel = gain?.picks.length ? Math.max(...gain.picks.map((g) => g.maxLevel)) : -1;
    const spellSearch = this.state.spellSearch.toLowerCase().trim();
    context.maxSpellLevel = maxSpellLevel;
    const caps = this._gainCaps(gain);
    context.spellPickCap = caps.total;
    context.spellPickCapsByLevel = context.isManifester && gain.picks.length === 1 ? {} : caps.byLevel;
    this.state.spellPickCapsByLevel = caps.byLevel;
    context.spellPickCount = this.state.selectedSpellUuids.length;
    context.spellPickCountByLevel = {};
    for (const uuid of this.state.selectedSpellUuids) {
      const spell = this.spellChoices.find((s) => s.uuid === uuid);
      if (!spell) continue;
      const lvl = String(Number(this._gainAvailability(spell, gain, classDoc).spellLevel) || 0);
      context.spellPickCountByLevel[lvl] = (context.spellPickCountByLevel[lvl] || 0) + 1;
    }
    for (const lvl of Object.keys(context.spellPickCapsByLevel)) {
      if (context.spellPickCountByLevel[lvl] === undefined) context.spellPickCountByLevel[lvl] = 0;
    }

    context.spellSummaryValue =
      context.isInfusionCaster
        ? "All"
        : context.spellPickCap > 0
          ? `${context.spellPickCount}/${context.spellPickCap}`
          : context.spellPickCount
            ? `${context.spellPickCount}`
            : "—";

    const onSpellStep = context.isStep4;
    const actorCastingDocs = [];
    const seenCasting = new Set();
    const pushCastingDoc = (doc) => {
      if (!doc) return;
      const name = String(doc.name || "").trim();
      const key = name.toLowerCase();
      if (!name || seenCasting.has(key)) return;
      hydrateClassSystem(doc.name, doc.system);
      const type = String(doc.system?.spellcasting?.type || "").trim().toLowerCase();
      if (type === "incarnum" || !isWizardCaster(doc)) return;
      seenCasting.add(key);
      actorCastingDocs.push(doc);
    };
    pushCastingDoc(classDoc);
    for (const item of this.actor.items.filter((i) => i.type === "class")) {
      pushCastingDoc(item);
    }
    const actorCastingNames = actorCastingDocs.map((d) => String(d.name || "").trim());
    const actorCastingKeySet = new Set(actorCastingNames.map((n) => n.toLowerCase()));
    const activeClassFilterKey = String(this.state.spellClassFilter || "all").trim().toLowerCase();
    const browsingOtherCasterClass =
      activeClassFilterKey !== "all" && actorCastingKeySet.has(activeClassFilterKey);

    const visibleBaseSpells = epicUnlocked
      ? this.spellChoices
      : this.spellChoices.filter((s) => !isEpicSpell(s));
    if (this.spellChoices.length) {
      const allowedSpellUuids = new Set(visibleBaseSpells.map((s) => s.uuid));
      this.state.selectedSpellUuids = this.state.selectedSpellUuids.filter((uuid) => allowedSpellUuids.has(uuid));
    }
    const annotatedSpells = onSpellStep
      ? visibleBaseSpells.map((s) => {
          const check = this._gainAvailability(s, gain, classDoc);
          const casterClasses = [];
          const casterClassLevels = {};
          for (const doc of actorCastingDocs) {
            const lvl = resolveSpellLevelForClass(s, doc);
            if (lvl !== null) {
              const clsName = String(doc.name || "").trim();
              casterClasses.push(clsName);
              casterClassLevels[clsName.toLowerCase()] = lvl;
            }
          }
          const classNames = getSpellClassLevelEntries(s).map((e) => e.label);
          return {
            ...s,
            spellLevel: check.spellLevel,
            available: check.available,
            unavailableReason: check.reason,
            selected: this.state.selectedSpellUuids.includes(s.uuid),
            casterClasses,
            casterClassLevels,
            classNames,
            classLabel: casterClasses.length ? casterClasses.join(", ") : classNames[0] || ""
          };
        })
      : [];
    const annotatedByUuid = new Map(annotatedSpells.map((s) => [s.uuid, s]));
    const visibleSpells = annotatedSpells
      .filter((s) => !s.selected)
      .filter((s) => {
        if (showUnavailable || s.available) return true;
        if (browsingOtherCasterClass && s.casterClasses.some((c) => c.toLowerCase() === activeClassFilterKey)) {
          return true;
        }
        return false;
      })
      .filter((s) => !spellSearch || s.name.toLowerCase().includes(spellSearch));
    const organized = organizeWizardSpells(visibleSpells, {
      sortBy: this.state.spellSort,
      levelFilter: this.state.spellLevelFilter,
      classFilter: this.state.spellClassFilter,
      casterClassNames: actorCastingNames,
      includeOtherClasses: showUnavailable,
      collapsedMap: this.state.spellGroupCollapsed
    });
    if (onSpellStep) {
      this.state.spellSort = organized.sortBy;
      this.state.spellLevelFilter = organized.levelFilter;
      this.state.spellClassFilter = organized.classFilter;
    }
    context.availableSpells = organized.spells;
    context.availableSpellGroups = organized.groups;
    context.isSpellFlatList = organized.isFlat;
    context.spellSort = organized.sortBy;
    context.spellLevelFilter = organized.levelFilter;
    context.spellClassFilter = organized.classFilter;
    context.spellLevelOptions = organized.levelOptions;
    context.spellClassOptions = organized.classOptions;
    context.showSpellLevelFilter = organized.levelOptions.length > 1;
    context.showSpellClassFilter = organized.classOptions.length > 1;
    context.showSpellClassBadges = actorCastingDocs.length > 1 || organized.sortBy === "class";
    if (onSpellStep && this.state.activeSpellUuid && !context.availableSpells.some((s) => s.uuid === this.state.activeSpellUuid)) {
      this.state.activeSpellUuid = "";
    }
    const activeSpellRaw = onSpellStep && this.state.activeSpellUuid
      ? context.availableSpells.find((s) => s.uuid === this.state.activeSpellUuid) ||
        this.spellChoices.find((s) => s.uuid === this.state.activeSpellUuid) ||
        null
      : null;
    if (activeSpellRaw) await this._hydrateChoiceDescription(this.spellChoices, activeSpellRaw.uuid);
    context.activeSpell = activeSpellRaw
      ? { ...activeSpellRaw, description: await this._enrichHtml(activeSpellRaw.description) }
      : null;
    context.selectedSpells = this.state.selectedSpellUuids
      .map((uuid) => annotatedByUuid.get(uuid) || this.spellChoices.find((s) => s.uuid === uuid))
      .filter(Boolean);
    await this._applyManeuverPickerContext(context, classDoc);
    return context;
  }

  async _applyManeuverPickerContext(context, classDoc) {
    const kind = specialClassKind(classDoc?.name || context.selectedClassName);
    const martial = kind === "crusader" || kind === "swordsage" || kind === "warblade";
    context.showManeuverPicker = martial;
    context.maneuverOnly = martial && !context.spellcastingPreview;
    context.spellStepLabel = context.maneuverOnly ? "Maneuvers" : (context.isInfusionCaster ? "Infusions" : context.isManifester ? "Powers" : "Spells");
    if (!martial) {
      context.availableManeuvers = [];
      context.selectedManeuvers = [];
      return;
    }
    if (this.state.activeManeuverUuid) {
      await this._hydrateChoiceDescription(this.maneuverChoices, this.state.activeManeuverUuid);
    }
    const picker = annotateManeuverChoices(this.maneuverChoices, {
      adeptRows: [{ kind, name: classDoc?.name, level: this._classLevelAfterGain() }],
      ownedNames: ownedMartialManeuverNames(this.actor),
      selectedUuids: this.state.selectedManeuverUuids || [],
      search: this.state.maneuverSearch,
      disciplineFilter: this.state.maneuverDisciplineFilter,
      levelFilter: this.state.maneuverLevelFilter,
      gmOverride: this._gmOverrideActive(),
    });
    Object.assign(context, picker);
    const active = (this.maneuverChoices || []).find((row) => row.uuid === this.state.activeManeuverUuid) || null;
    context.activeManeuver = active
      ? {
        ...active,
        ...(picker.availableManeuvers.find((row) => row.uuid === active.uuid) || {}),
        description: await this._enrichHtml(active.description),
      }
      : null;
    if (context.maneuverOnly) {
      context.spellSummaryValue = `${(this.state.selectedManeuverUuids || []).length}`;
    }
  }

  _isDoubleClick(kind, key) {
    if (!key) return false;
    const now = performance.now();
    const prev = this._lastChoiceClick;
    if (prev && prev.kind === kind && prev.key === key && now - prev.at <= 400) {
      this._lastChoiceClick = null;
      return true;
    }
    this._lastChoiceClick = { kind, key, at: now };
    return false;
  }

  _setLevelUpClass(uuid) {
    if (!uuid) return;
    const choice = this.classChoices.find((c) => c.uuid === uuid);
    const check = choice ? this._isClassAvailable(choice) : { ok: false, reasons: [] };
    if (!choice || (!check.ok && !this._gmOverrideActive())) {
      if (choice) this._warnUnmetRequirement(choice.name, check.reasons);
      return;
    }
    const hr = getHouseRules();
    if (hr.classLevelXp && !this._isFreeLevel1()) {
      const key = String(choice.name || "").trim().toLowerCase();
      const existing = this.actor.items.find((i) => i.type === "class" && String(i.name || "").trim().toLowerCase() === key);
      const summary = getActorClassXpSummary(this.actor);
      const hasActive = summary.activeClassCount > 0;
      const isGM = Boolean(game.user?.isGM);
      const bypassNpcTrainingGate = this.actor.type === "npc" && isGM;
      if (!existing && hasActive && !bypassNpcTrainingGate && (hr.requireTrainerForNewClass || Number(hr.classUnlockXpBase) > 0)) {
        if (hr.requireTrainerForNewClass && !isGM) {
          ui.notifications?.warn(`${choice.name} requires a trainer before you can begin training it.`);
        } else {
          ui.notifications?.info(`Click "${hr.requireTrainerForNewClass ? "Begin" : "Start"} Training (Lvl 0)" to add ${choice.name} as an apprentice class.`);
        }
        return;
      }
      if (existing && (Number(existing.system?.level) || 0) === 0 && !isGM) {
        const row = summary.rows.find((r) => r.id === existing.id);
        if (row && row.xpNext > 0 && !row.ready) {
          ui.notifications?.warn(`${choice.name} needs ${row.xpRemainingFormatted} more XP to unlock Level 1.`);
          return;
        }
      }
    }
    if (this.state.selectedClassUuid !== uuid) {
      this.state.selectedSpellUuids = [];
      this.state.activeSpellUuid = "";
      this.state.spellLevelFilter = "all";
      this.state.spellClassFilter = "all";
      this.state.spellGroupCollapsed = {};
      this.state.selectedManeuverUuids = [];
      this.state.activeManeuverUuid = "";
      this.state.advancePicks = {};
      this.state.advanceMode = "";
      this.state.extraFeats = [];
      const owned = this.actor.items.some((i) => i.type === "class" && String(i.name || "").toLowerCase() === String(choice.name).toLowerCase() && Number(i.system?.level) > 0);
      if (check.ok && check.warnings?.length && !owned && !this._gmOverrideActive() && this._confirmedClass !== uuid) {
        return confirmRequirements(choice.name, check.warnings).then((yes) => {
          if (!yes) return;
          this._confirmedClass = uuid;
          this._setLevelUpClass(uuid);
        });
      }
    }
    this.state.selectedClassUuid = uuid;
    this.render();
  }

  async _startClassTraining(uuid) {
    if (!uuid || this._saving) return;
    const hr = getHouseRules();
    if (!hr.classLevelXp) return;
    if (hr.requireTrainerForNewClass && !game.user?.isGM) {
      ui.notifications?.warn("Only the GM can begin training for an additional class.");
      return;
    }
    const choice = this.classChoices.find((c) => c.uuid === uuid);
    const check = choice ? this._isClassAvailable(choice) : { ok: false, reasons: [] };
    if (!choice || (!check.ok && !this._gmOverrideActive())) {
      if (choice) this._warnUnmetRequirement(choice.name, check.reasons);
      return;
    }
    const savedActor = actorForPersist(this.actor);
    if (!savedActor) return;
    const key = String(choice.name || "").trim().toLowerCase();
    if (savedActor.items.some((i) => i.type === "class" && String(i.name || "").trim().toLowerCase() === key)) {
      return;
    }
    if (check.ok && check.warnings?.length && !this._gmOverrideActive() && !(await confirmRequirements(choice.name, check.warnings))) return;
    const classDoc = await fromUuid(uuid);
    if (!classDoc) return;
    const unlockCost = getNextClassUnlockCost(savedActor, hr);
    const data = classDoc.toObject();
    data.system = data.system || {};
    data.system.level = 0;
    data.system.xp = 0;
    data.system.xpPercent = 0;
    data.system.trained = true;
    data.system.unlockXp = unlockCost;
    await savedActor.createEmbeddedDocuments("Item", [data]);
    ui.notifications?.info(
      unlockCost > 0
        ? `Started Level 0 training in ${choice.name} (${unlockCost.toLocaleString("en-US")} XP required to unlock Level 1).`
        : `Started Level 0 training in ${choice.name}.`
    );
    savedActor.sheet?.render(false);
    this.render();
  }

  async _addFeat(uuid) {
    if (!uuid) return;
    const feat = this.featChoices.find((f) => f.uuid === uuid);
    if (!feat) return;
    let repeatable = isRepeatableFeat(feat);
    const ownedFeat = this.actor.items.find((i) => i.type === "feat" && String(i.name || "").toLowerCase() === String(feat.name).toLowerCase());
    const picked = this.state.selectedFeatUuid === uuid || (this.state.domainTradeFeatUuids || []).includes(uuid) || this._extraFeats().some((f) => f.uuid === uuid);
    if (!repeatable && (picked || ownedFeat)) {
      repeatable = isRepeatableFeat(ownedFeat) || isRepeatableFeat(await this._hydrateChoiceDescription(this.featChoices, uuid));
      if (!repeatable) {
        if (ownedFeat && !picked) ui.notifications?.warn?.(`${feat.name} can be taken only once.`);
        return;
      }
    }
    const check = this._evaluateFeatPrerequisites(feat);
    if (!check.ok && !this._gmOverrideActive()) {
      this._warnUnmetRequirement(feat.name, check.reasons);
      return;
    }
    const tradeSlots = this._sessionDomainTradeCount();
    const tradeTaken = (this.state.domainTradeFeatUuids || []).length;
    const classDoc = await this._classDocument();
    const pending = getClassFeatureGrants(classDoc?.system, this._classLevelAfterGain() - 1, this._classLevelAfterGain());
    const requiresFeat = this._requiresFeatSelection(pending);
    if (this.state.selectedFeatUuid && 1 + this._extraFeats().length < this._featSlots(pending)) {
      const choice = await this._choiceForFeat(feat);
      if (featNeedsChoice(feat) && !choice) return;
      this.state.extraFeats = [...this._extraFeats(), { uuid, choice }];
      this.render();
      return;
    }
    const pointsCfg = this._abilityPointsConfig();
    const abilityCfg = pointsCfg.tradable ? pointsCfg : { budget: 0, maxPerStat: 0 };
    const abilityBlocksLevelFeat = abilityCfg.budget > 0 && !requiresFeat && this._abilityPointsSpent() > 0;
    const levelFeatOpen = !this.state.selectedFeatUuid && !abilityBlocksLevelFeat
      && (requiresFeat || abilityCfg.budget > 0 || tradeTaken >= tradeSlots);
    if (tradeTaken < tradeSlots && !levelFeatOpen) {
      const choice = await this._choiceForFeat(feat);
      if (featNeedsChoice(feat) && !choice) return;
      this.state.domainTradeFeatUuids = [...(this.state.domainTradeFeatUuids || []), uuid];
      this.state.domainTradeFeatChoices = [...(this.state.domainTradeFeatChoices || []), choice];
      this.render();
      return;
    }
    if (!this.state.selectedFeatUuid && (requiresFeat || abilityCfg.budget <= 0 || tradeTaken >= tradeSlots)) {
      if (abilityCfg.budget > 0 && !requiresFeat) {
        if (this._abilityPointsSpent() > 0) {
          ui.notifications.warn("Remove your allocated ability points first to trade them for a feat.");
          return;
        }
        this._resetAbilityIncreases();
      }
      const choice = await this._choiceForFeat(feat);
      if (featNeedsChoice(feat) && !choice) return;
      this.state.selectedFeatUuid = uuid;
      this.state.selectedFeatChoice = choice;
      this.render();
      return;
    }
    if (tradeTaken < tradeSlots) {
      const choice = await this._choiceForFeat(feat);
      if (featNeedsChoice(feat) && !choice) return;
      this.state.domainTradeFeatUuids = [...(this.state.domainTradeFeatUuids || []), uuid];
      this.state.domainTradeFeatChoices = [...(this.state.domainTradeFeatChoices || []), choice];
      this.render();
      return;
    }
    if (this.state.selectedFeatUuid) return;
    if (abilityCfg.budget > 0 && !requiresFeat) {
      if (this._abilityPointsSpent() > 0) {
        ui.notifications.warn("Remove your allocated ability points first to trade them for a feat.");
        return;
      }
      this._resetAbilityIncreases();
    }
    const choice = await this._choiceForFeat(feat);
    if (featNeedsChoice(feat) && !choice) return;
    this.state.selectedFeatUuid = uuid;
    this.state.selectedFeatChoice = choice;
    this.render();
  }

  async _addSpell(uuid) {
    if (!uuid || !this.state.selectedClassUuid) return;
    if (this.state.selectedSpellUuids.includes(uuid)) return;
    const classDoc = await fromUuid(this.state.selectedClassUuid);
    if (!classDoc || this.state.selectedSpellUuids.includes(uuid)) return;
    const gain = this._castingGain(classDoc);
    const spell = this.spellChoices.find((s) => s.uuid === uuid);
    const availability = this._gainAvailability(spell, gain, classDoc);
    if (availability.pick?.mode === "infusion") return;
    if (!availability.available && !this._gmOverrideActive()) {
      this._warnUnmetRequirement(spell?.name || "Spell", [availability.reason]);
      return;
    }
    if (!this._gmOverrideActive() && this._spellCapError(gain, [...this.state.selectedSpellUuids, uuid])) return;
    this.state.selectedSpellUuids.push(uuid);
    this.state.spellPickTargets = { ...(this.state.spellPickTargets || {}), [uuid]: availability.pick?.doc?.name || "" };
    this.render();
  }

  _addManeuver(uuid) {
    if (!uuid || (this.state.selectedManeuverUuids || []).includes(uuid)) return;
    const choice = this.maneuverChoices.find((row) => row.uuid === uuid);
    if (!choice) return;
    const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    const kind = specialClassKind(cls?.name);
    const picker = annotateManeuverChoices(this.maneuverChoices, {
      adeptRows: [{ kind, name: cls?.name, level: this._classLevelAfterGain() }],
      ownedNames: ownedMartialManeuverNames(this.actor),
      selectedUuids: this.state.selectedManeuverUuids || [],
      gmOverride: this._gmOverrideActive(),
    });
    const annotated = picker.availableManeuvers.find((row) => row.uuid === uuid);
    if (!annotated?.available && !this._gmOverrideActive()) {
      this._warnUnmetRequirement(choice.name, [annotated?.unavailableReason || "Not eligible for this class"]);
      return;
    }
    this.state.selectedManeuverUuids = [...(this.state.selectedManeuverUuids || []), uuid];
    this.render();
  }

  activateListeners(html) {
    super.activateListeners(html);

    html.find(".step-indicator").click((ev) => {
      ev.preventDefault();
      const step = String(ev.currentTarget.dataset.step || "class");
      if (!this._allowedLevelUpSteps().includes(step)) return;
      this.state.step = step;
      this.render();
    });

    html.find(".lu-ability-inc").click((ev) => {
      ev.preventDefault();
      const key = ev.currentTarget.dataset.ability;
      if (!key || !ABILITY_KEYS.includes(key)) return;
      const cfg = this._abilityPointsConfig();
      if (cfg.budget <= 0) return;
      if (cfg.tradable && !this._lastRequiresFeatChoice && this.state.selectedFeatUuid) return;
      const cur = Math.max(0, Math.floor(Number(this.state.abilityIncreases?.[key]) || 0));
      if (cur >= cfg.maxPerStat) return;
      const check = validateLevel0AbilityAllocations(this.state.abilityIncreases, cfg);
      if (check.remaining <= 0) return;
      this.state.abilityIncreases[key] = cur + 1;
      this.render();
    });

    html.find(".lu-ability-dec").click((ev) => {
      ev.preventDefault();
      const key = ev.currentTarget.dataset.ability;
      if (!key || !ABILITY_KEYS.includes(key)) return;
      const cur = Math.max(0, Math.floor(Number(this.state.abilityIncreases?.[key]) || 0));
      if (cur <= 0) return;
      this.state.abilityIncreases[key] = cur - 1;
      this.render();
    });

    html.find("input[data-prop='featSearch']").on("input", (ev) => {
      const el = ev.currentTarget;
      this.state.featSearch = el.value;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      Promise.resolve(this.render()).then(() => {
        const next = this.element?.find?.("input[data-prop='featSearch']")?.[0];
        if (!next) return;
        next.focus();
        if (typeof next.setSelectionRange === "function" && start != null && end != null) {
          next.setSelectionRange(start, end);
        }
      });
    });

    html.find("input, select").change((ev) => {
      const el = ev.currentTarget;
      const prop = el.dataset.prop;
      if (!prop) return;
      if (prop === "selectedClassUuid") this.state.selectedClassUuid = el.value;
      else if (prop === "classSearch") this.state.classSearch = el.value;
      else if (prop === "classBookFilter") this.state.classBookFilter = el.value || "all";
      else if (prop === "domainSearch") this.state.domainSearch = el.value;
      else if (prop === "hpMethod") this.state.hpMethod = el.value;
      else if (prop === "hpManual") this.state.hpManual = Math.max(1, Number(el.value) || 1);
      else if (prop === "featSearch") this.state.featSearch = el.value;
      else if (prop === "featTypeFilter") this.state.featTypeFilter = el.value;
      else if (prop === "selectedFeatUuid") this.state.selectedFeatUuid = el.value;
      else if (prop === "spellSearch") this.state.spellSearch = el.value;
      else if (prop === "spellSort") this.state.spellSort = el.value;
      else if (prop === "spellLevelFilter") this.state.spellLevelFilter = el.value;
      else if (prop === "spellClassFilter") this.state.spellClassFilter = el.value;
      else if (prop === "maneuverSearch") this.state.maneuverSearch = el.value;
      else if (prop === "maneuverDisciplineFilter") this.state.maneuverDisciplineFilter = el.value || "all";
      else if (prop === "maneuverLevelFilter") this.state.maneuverLevelFilter = el.value || "all";
      this.render();
    });

    html.find("[data-language-learned]").change((ev) => {
      const slot = Number(ev.currentTarget.dataset.languageLearned);
      this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, Math.max(this.state.learnedLanguages.length, slot + 1));
      this.state.learnedLanguages[slot] = ev.currentTarget.value;
      this.render();
    });
    html.find("[data-language-master]").change((ev) => {
      const slot = Number(ev.currentTarget.dataset.languageMaster);
      this.state.masterLinguistLanguages = resizeLanguagePicks(this.state.masterLinguistLanguages, Math.max(this.state.masterLinguistLanguages.length, slot + 1));
      this.state.masterLinguistLanguages[slot] = ev.currentTarget.value;
      this.render();
    });
    html.find("[data-language-literacy]").change((ev) => {
      this.state.literacyBought = Boolean(ev.currentTarget.checked);
      this.render();
    });

    html.find(".skill-inc").click((ev) => {
      ev.preventDefault();
      const key = ev.currentTarget.dataset.skill;
      if (!key) return;
      const curr = Number(this.state.skillRanks[key]) || 0;
      const currentRanks = Number(this.actor.system?.skills?.[key]?.ranks) || 0;
      const cap = this._skillRankCap(key);
      const speak = isSpeakLanguageKey(key);
      const step = speak
        ? speakLanguageRankStep(currentRanks + curr, cap)
        : getSkillRankStep(this._buysAsClassSkill(key), currentRanks + curr, cap, this._skillCostOptions());
      if (step <= 0) return;
      const nextCost = this._skillPointCostFor(key, curr + step) - this._skillPointCostFor(key, curr);
      if (this._skillSpent() + nextCost > this._skillPointBudget()) return;
      this.state.skillRanks[key] = speak ? Math.floor(curr + step) : normalizeSkillRanks(curr + step);
      if (speak) this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, this.state.skillRanks[key]);
      this.render();
    });

    html.find(".skill-specialty-add").click(async (ev) => {
      ev.preventDefault();
      await this._addSkillSpecialty(ev.currentTarget.dataset.skill);
    });

    html.find(".skill-specialty-remove").click((ev) => {
      ev.preventDefault();
      this._removeSkillSpecialty(ev.currentTarget.dataset.skill);
    });

    html.find(".skill-dec").click((ev) => {
      ev.preventDefault();
      const key = ev.currentTarget.dataset.skill;
      if (!key) return;
      const curr = Number(this.state.skillRanks[key]) || 0;
      const speak = isSpeakLanguageKey(key);
      const drop = speak ? (curr > 0 ? 1 : 0) : getSkillRankDrop(this._buysAsClassSkill(key), curr, this._skillCostOptions());
      this.state.skillRanks[key] = speak ? Math.max(0, Math.floor(curr - drop)) : normalizeSkillRanks(Math.max(0, curr - drop));
      if (speak) this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, this.state.skillRanks[key]);
      this.render();
    });

    html.find(".roll-hp").click(async (ev) => {
      ev.preventDefault();
      const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
      if (!cls) return;
      const hd = cls.hitDie || "d8";
      const sides = parseHitDieSides(hd);
      const hpRule = getHouseRules().levelUpHpRule;
      const formula = levelUpHpRollFormula(hd, hpRule);
      const roll = new foundry.dice.Roll(formula);
      await roll.evaluate();
      this.state.hpMethod = hpRule === "max" ? "max" : "roll";
      this.state.hpManual = applyLevelUpHpRollFloor(roll.total || 1, sides, hpRule);
      this.render();
    });

    html.find(".apply-levelup").click(async (ev) => {
      ev.preventDefault();
      await this._apply();
    });

    html.find(".cancel-levelup").click((ev) => {
      ev.preventDefault();
      this.close();
    });

    html.find(".wizard-summary-chip").click((ev) => {
      ev.preventDefault();
      const step = String(ev.currentTarget.dataset.step || "");
      if (!this._allowedLevelUpSteps().includes(step)) return;
      this.state.step = step;
      this.render();
    });

    html.find(".class-variant-toggle").click((ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const uuid = ev.currentTarget.dataset.parentUuid || "";
      if (!uuid) return;
      const expanded = { ...(this.state.expandedClassParents || {}) };
      expanded[uuid] = !expanded[uuid];
      this.state.expandedClassParents = expanded;
      this.render();
    });

    html.find(".wizard-subclass-pill").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      if (!uuid || this.state.activeClassUuid === uuid) return;
      this.state.activeClassUuid = uuid;
      this.render();
    });

    html.find(".class-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeClassUuid === uuid;
      this.state.activeClassUuid = uuid;
      if (this._isDoubleClick("class", uuid)) {
        this._setLevelUpClass(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".set-levelup-class").click((ev) => {
      ev.preventDefault();
      this._setLevelUpClass(this.state.activeClassUuid);
    });

    html.find("[data-advance-track]").change((ev) => {
      this.state.advancePicks = { ...(this.state.advancePicks || {}), [ev.currentTarget.dataset.advanceTrack]: ev.currentTarget.value };
      this.state.selectedSpellUuids = [];
      this.render();
    });
    html.find("[data-advance-mode]").change((ev) => {
      this.state.advanceMode = ev.currentTarget.value;
      this.state.advancePicks = {};
      this.state.selectedSpellUuids = [];
      this.render();
    });

    html.find("input[name='divineWarlock']").change((ev) => {
      this.state.divineWarlock = String(ev.currentTarget.value || "") === "divine";
    });

    html.find(".start-class-training").click(async (ev) => {
      ev.preventDefault();
      await this._startClassTraining(this.state.activeClassUuid);
    });

    html.find(".gm-override-requirements").change((ev) => {
      if (!canGmOverrideRequirements()) return;
      this.state.gmOverrideRequirements = Boolean(ev.currentTarget.checked);
      if (this.state.gmOverrideRequirements) this.state.showUnavailable = true;
      this.render();
    });

    html.find(".set-availability-view").click((ev) => {
      ev.preventDefault();
      const show = ev.currentTarget.dataset.showUnavailable === "true";
      const resetSkill = ev.currentTarget.dataset.resetSkillFilter === "true" && this.state.skillFilter !== "all";
      if ((this.state.showUnavailable === true) === show && !resetSkill) return;
      this.state.showUnavailable = show;
      if (ev.currentTarget.dataset.resetSkillFilter === "true") this.state.skillFilter = "all";
      this.render();
    });

    html.find(".set-class-type-filter").click((ev) => {
      ev.preventDefault();
      const filter = ev.currentTarget.dataset.classTypeFilter || "all";
      const current = this.state.classTypeFilter || "all";
      this.state.classTypeFilter = current === filter ? "all" : filter;
      this.render();
    });

    html.find(".domain-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      if (!uuid) return;
      const wasActive = this.state.activeDomainUuid === uuid;
      this.state.activeDomainUuid = uuid;
      if (this._isDoubleClick("domain", uuid)) {
        this._addSelectedDomain(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".wizard-add-domain-btn").click((ev) => {
      ev.preventDefault();
      const uuid = this.state.activeDomainUuid || html.find(".domain-choice.active")[0]?.dataset?.uuid || "";
      if (!uuid) {
        ui.notifications?.warn("Select a domain from the list first.");
        return;
      }
      this._addSelectedDomain(uuid);
    });

    html.find(".wizard-sacrifice-domain-btn").click((ev) => {
      ev.preventDefault();
      const uuid = this.state.activeDomainUuid || html.find(".domain-choice.active")[0]?.dataset?.uuid || "";
      if (!uuid) {
        ui.notifications?.warn("Select a domain from the list first.");
        return;
      }
      this._sacrificeDomain(uuid);
    });

    html.find(".wizard-restore-domain-btn").click((ev) => {
      ev.preventDefault();
      this._restoreSacrificedDomain(ev.currentTarget.dataset.uuid || "", ev.currentTarget.dataset.name || "");
    });

    html.find(".wizard-remove-domain-btn").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      if (!uuid || (this.state.ownedDomainUuids || []).includes(uuid)) return;
      this.state.selectedDomainUuids = (this.state.selectedDomainUuids || []).filter((u) => u !== uuid);
      this.render();
    });

    html.find(".set-skill-filter").click((ev) => {
      ev.preventDefault();
      const next = ev.currentTarget.dataset.skillFilter || "all";
      if ((this.state.skillFilter || "all") === next) return;
      this.state.skillFilter = next;
      this.render();
    });

    html.find(".feat-choice").click(async (ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeFeatUuid === uuid;
      this.state.activeFeatUuid = uuid;
      if (this._isDoubleClick("feat", uuid)) {
        await this._addFeat(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".add-feat").click(async (ev) => {
      ev.preventDefault();
      await this._addFeat(this.state.activeFeatUuid);
    });

    html.find(".remove-feat").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      const [slot, at] = String(ev.currentTarget.dataset.slot || "").split(":");
      if (slot === "extra") {
        this.state.extraFeats = this._extraFeats().filter((_, i) => i !== Number(at));
      } else if (slot === "trade") {
        this.state.domainTradeFeatUuids = this.state.domainTradeFeatUuids.filter((_, i) => i !== Number(at));
        this.state.domainTradeFeatChoices = (this.state.domainTradeFeatChoices || []).filter((_, i) => i !== Number(at));
      } else if (slot === "main") {
        this.state.selectedFeatUuid = "";
        this.state.selectedFeatChoice = "";
      } else if (uuid && (this.state.domainTradeFeatUuids || []).includes(uuid)) {
        const removeAt = this.state.domainTradeFeatUuids.indexOf(uuid);
        this.state.domainTradeFeatUuids = this.state.domainTradeFeatUuids.filter((id) => id !== uuid);
        if (removeAt >= 0) this.state.domainTradeFeatChoices = (this.state.domainTradeFeatChoices || []).filter((_, index) => index !== removeAt);
      } else if (!uuid || this.state.selectedFeatUuid === uuid) {
        this.state.selectedFeatUuid = "";
        this.state.selectedFeatChoice = "";
      }
      this.render();
    });

    html.find(".spell-group-toggle").click((ev) => {
      ev.preventDefault();
      const groupKey = String(ev.currentTarget.dataset.group ?? "");
      if (!groupKey) return;
      const now = this.state.spellGroupCollapsed?.[groupKey] === true;
      this.state.spellGroupCollapsed[groupKey] = !now;
      this.render();
    });

    html.find(".spell-choice").click(async (ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeSpellUuid === uuid;
      this.state.activeSpellUuid = uuid;
      if (this._isDoubleClick("spell", uuid)) {
        await this._addSpell(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".add-spell").click(async (ev) => {
      ev.preventDefault();
      await this._addSpell(this.state.activeSpellUuid);
    });

    html.find(".remove-spell").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedSpellUuids = this.state.selectedSpellUuids.filter((u) => u !== uuid);
      this.render();
    });

    html.find(".maneuver-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeManeuverUuid === uuid;
      this.state.activeManeuverUuid = uuid;
      if (this._isDoubleClick("maneuver", uuid)) {
        this._addManeuver(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".add-maneuver").click((ev) => {
      ev.preventDefault();
      this._addManeuver(this.state.activeManeuverUuid);
    });

    html.find(".remove-maneuver").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedManeuverUuids = (this.state.selectedManeuverUuids || []).filter((u) => u !== uuid);
      this.render();
    });
  }

  async _apply() {
    if (this._saving) return;
    this._saving = true;
    try {
      return await this._applyInner();
    } finally {
      this._saving = false;
    }
  }

  async _applyInner() {
    if (!this.state.selectedClassUuid) {
      ui.notifications.warn("Select a class to level up.");
      return;
    }
    if (this.state.selectedFeatUuid || (this.state.domainTradeFeatUuids || []).length) {
      await this._loadFeatChoices();
    }
    if ((this.state.selectedSpellUuids || []).length) {
      await this._loadSpellChoices();
    }
    await this._hydrateActorDomains();
    const domainInfo = this._getDomainAllowance();
    if (domainInfo.total > 0) {
      await this._loadDomainChoices();
      if (this._selectedDomainCount() < domainInfo.total) {
        this.state.step = "domains";
        this.render();
        ui.notifications.warn(
          this.domainChoices.length
            ? `Choose or give up ${domainInfo.total} domain${domainInfo.total === 1 ? "" : "s"} before applying this level.`
            : "This class needs domains, but no domain compendium is available."
        );
        return;
      }
    }
    const abilityCfg = this._abilityPointsConfig();
    if (this._skillSpent() > this._skillPointBudget()) {
      ui.notifications.warn("You have spent more skill points than available.");
      return;
    }
    const languageError = languageSelectionError(this._languageStepContext(), { requireBonus: false });
    if (languageError && !this._gmOverrideActive()) {
      this.state.step = /Master Linguist/.test(languageError) && this._masterLinguistPlan().taking && !this._masterLinguistPlan().already
        ? "feats"
        : "skills";
      this.render();
      ui.notifications.warn(languageError);
      return;
    }
    for (const [key, add] of Object.entries(this.state.skillRanks)) {
      const addNum = Number(add) || 0;
      if (addNum < 0) {
        ui.notifications.warn("Skill rank changes cannot be negative.");
        return;
      }
      if (addNum === 0) continue;
      const current = Number(this.actor.system?.skills?.[key]?.ranks) || 0;
      const cap = this._skillRankCap(key);
      if (current + addNum > cap) {
        const specialty = (this.state.skillSpecialties || []).find((row) => row.key === key);
        const label = specialty?.label || skillDefinitionForKey(key, this.actor.system?.skills)?.label || CTSDND35.skills[key]?.label || key;
        ui.notifications.warn(`${label} exceeds maximum rank cap (${cap}).`);
        return;
      }
    }
    const classDoc = await fromUuid(this.state.selectedClassUuid);
    const pendingFeaturePreview = getClassFeatureGrants(classDoc?.system, this._classLevelAfterGain() - 1, this._classLevelAfterGain());
    const requiresFeatChoice = this._requiresFeatSelection(pendingFeaturePreview);
    const tradedPointsForFeat = abilityCfg.tradable && !requiresFeatChoice && Boolean(this.state.selectedFeatUuid);
    if (abilityCfg.budget > 0) {
      const effectiveCfg = tradedPointsForFeat ? { budget: 0, maxPerStat: 0 } : abilityCfg;
      const abilityCheck = validateLevel0AbilityAllocations(this.state.abilityIncreases, effectiveCfg);
      if (!abilityCheck.ok || !abilityCheck.complete) {
        if (!abilityCfg.tradable) {
          this.state.step = "abilities";
          this.render();
          ui.notifications.warn("Choose an ability score to increase before applying this level.");
          return;
        }
        ui.notifications.warn(
          tradedPointsForFeat
            ? "Cannot allocate ability points and also trade them for an optional feat."
            : (abilityCheck.reason || `Allocate all ${abilityCfg.budget} ability points (or pick an optional feat) before applying.`)
        );
        return;
      }
    }
    if (requiresFeatChoice && !this.state.selectedFeatUuid) {
      ui.notifications.warn("This level grants a feat choice. Please choose one.");
      return;
    }
    const featSlots = this._featSlots(pendingFeaturePreview);
    const extraFeats = this._extraFeats().slice(0, Math.max(0, featSlots - 1));
    if (featSlots > 1 && 1 + extraFeats.length < featSlots) {
      this.state.step = "feats";
      this.render();
      ui.notifications.warn(`This level grants ${featSlots} feat choices. Please choose them all.`);
      return;
    }
    const tradeSlots = this._sessionDomainTradeCount();
    if ((this.state.domainTradeFeatUuids || []).length < tradeSlots) {
      this.state.step = "feats";
      this.render();
      ui.notifications.warn(`Choose ${tradeSlots} bonus feat${tradeSlots === 1 ? "" : "s"} for the domain${tradeSlots === 1 ? "" : "s"} given up.`);
      return;
    }
    for (const uuid of [...(this.state.domainTradeFeatUuids || []), ...extraFeats.map((f) => f.uuid)]) {
      const selectedFeat = this.featChoices.find((f) => f.uuid === uuid);
      if (!selectedFeat) continue;
      const check = this._evaluateFeatPrerequisites(selectedFeat);
      if (!check.ok && !this._gmOverrideActive()) {
        ui.notifications.warn(`Feat prerequisites not met: ${check.reasons.join(", ")}`);
        return;
      }
    }
    if (this.state.selectedFeatUuid) {
      const selectedFeat = this.featChoices.find((f) => f.uuid === this.state.selectedFeatUuid);
      if (selectedFeat) {
        const check = this._evaluateFeatPrerequisites(selectedFeat);
        if (!check.ok && !this._gmOverrideActive()) {
          ui.notifications.warn(`Feat prerequisites not met: ${check.reasons.join(", ")}`);
          return;
        }
      }
    }
    const newClassLevelPreview = this._classLevelAfterGain();
    const cls = this.classChoices.find((c) => c.uuid === this.state.selectedClassUuid);
    const gain = this._castingGain(classDoc, newClassLevelPreview);
    const spellTargets = {};
    for (const uuid of this.state.selectedSpellUuids) {
      const spell = this.spellChoices.find((s) => s.uuid === uuid);
      const avail = this._gainAvailability(spell, gain, classDoc);
      if (!avail.available && !this._gmOverrideActive()) {
        ui.notifications.warn(`Selected spell "${spell?.name || uuid}" is not eligible for this class/level.`);
        return;
      }
      spellTargets[uuid] = avail.pick?.doc || classDoc;
    }
    const capError = this._gmOverrideActive() ? "" : this._spellCapError(gain, this.state.selectedSpellUuids);
    if (capError) {
      ui.notifications.warn(capError);
      return;
    }
    const epicOrder = this._epicOrder();

    if (!cls) return;
    if (!classDoc) return;
    const warlockChoice = this._needsDivineWarlockChoice(cls);

    const savedActor = actorForPersist(this.actor);
    if (!savedActor) {
      ui.notifications.error("This token was deleted, so the level-up was not saved. Open the actor from the Actors sidebar and level up there.");
      return;
    }
    const isFreeLevel1 = this._isFreeLevel1();
    const newTotalLevel = this._nextLevel();
    const sheetActor = this.actor;
    this.actor = savedActor;
    this._saving = true;
    let npcCrXpNote = "";

    try {
    if (isFreeLevel1) {
      const commonerIds = this.actor.items
        .filter((i) => i.type === "class" && i.name.toLowerCase() === "commoner")
        .map((i) => i.id);
      if (commonerIds.length) {
        await this.actor.deleteEmbeddedDocuments("Item", commonerIds);
      }
    }
    const existingClass = this.actor.items.find((i) => i.type === "class" && i.name.toLowerCase() === cls.name.toLowerCase());
    const oldClassLevel = Number(existingClass?.system?.level) || 0;
    const newClassLevel = oldClassLevel + 1;
    const hrApply = getHouseRules();
    let deductedUnlockXp = 0;
    if (existingClass) {
      const clsUpdate = { "system.level": newClassLevel };
      if (hrApply.classLevelXp && oldClassLevel === 0 && newClassLevel === 1) {
        const rawUnlock = existingClass.system?.unlockXp;
        const unlockXp = rawUnlock !== undefined && rawUnlock !== null && rawUnlock !== ""
          ? Math.max(0, Math.floor(Number(rawUnlock) || 0))
          : 0;
        if (unlockXp > 0) {
          const curXp = Math.max(0, Math.floor(Number(existingClass.system?.xp) || 0));
          deductedUnlockXp = Math.min(curXp, unlockXp);
          clsUpdate["system.xp"] = Math.max(0, curXp - unlockXp);
        }
        clsUpdate["system.trained"] = true;
      }
      await existingClass.update(clsUpdate);
      if (deductedUnlockXp > 0) {
        await syncActorTotalXpFromClasses(this.actor);
      }
    } else {
      const data = classDoc.toObject();
      data.system = data.system || {};
      hydrateClassSystem(data.name, data.system);
      data.system.level = 1;
      await this.actor.createEmbeddedDocuments("Item", [data]);
    }

    let hpGain = this._hpGainForDisplay();
    const conAdd = abilityCfg.budget > 0 && !tradedPointsForFeat ? Math.max(0, Math.floor(Number(this.state.abilityIncreases?.con) || 0)) : 0;
    if (conAdd && this.actor.type === "character" && !isFreeLevel1) {
      // The Con hook adds the change for every level, this one included.
      const con = Number(this.actor.system?.abilities?.con?.value) || 10;
      const hookDelta = Math.floor((con + conAdd - 10) / 2) - Math.floor((con - 10) / 2);
      hpGain = Math.max(0, hpGain - hookDelta);
    }
    const hpValue = Number(this.actor.system?.attributes?.hp?.value) || 0;
    const hpMax = Number(this.actor.system?.attributes?.hp?.max) || 0;
    const nextHpMax = isFreeLevel1 ? hpGain : (hpMax + hpGain);
    const nextHpValue = isFreeLevel1
      ? Math.min(nextHpMax, hpValue + Math.max(0, nextHpMax - hpMax))
      : (hpValue + hpGain);
    const languagePatch = this._languageApplyPatch();
    const updates = {
      "system.attributes.hp.max": nextHpMax,
      "system.attributes.hp.value": nextHpValue,
      "system.spellcasting.classes": foundry.utils.deepClone(this.actor.system?.spellcasting?.classes || {}),
      ...languagePatch,
    };
    if (isFreeLevel1) {
      updates["flags.cts-dnd-35.level0PendingFreeLevel1"] = false;
    }
    updates[`flags.cts-dnd-35.${CHARACTER_WIZARD_FLAG}`] = nextCharacterWizardFlagAfterLevelUp(this.actor, { isFreeLevel1 });
    if (abilityCfg.budget > 0 && !tradedPointsForFeat) {
      for (const key of ABILITY_KEYS) {
        const add = Math.max(0, Math.floor(Number(this.state.abilityIncreases?.[key]) || 0));
        if (add > 0) {
          const curVal = Number(this.actor.system?.abilities?.[key]?.value) || 10;
          updates[`system.abilities.${key}.value`] = curVal + add;
        }
      }
    }
    for (const [key, add] of Object.entries(this.state.skillRanks)) {
      const addNum = Number(add) || 0;
      if (addNum === 0) continue;
      updates[`system.skills.${key}.ranks`] = normalizeSkillRanks((Number(this.actor.system?.skills?.[key]?.ranks) || 0) + addNum);
    }
    for (const spec of this.state.skillSpecialties || []) {
      if (this.actor.system?.skills?.[spec.key]) continue;
      updates[`system.skills.${spec.key}.ranks`] = normalizeSkillRanks(this.state.skillRanks[spec.key]);
      updates[`system.skills.${spec.key}.misc`] = 0;
      updates[`system.skills.${spec.key}.parent`] = spec.parent;
      updates[`system.skills.${spec.key}.specialty`] = spec.specialty;
      updates[`system.skills.${spec.key}.classSkill`] = this._isClassSkill(spec.key);
    }
    hydrateClassSystem(classDoc.name, classDoc.system);
    const storedRows = updates["system.spellcasting.classes"];
    for (const g of gain?.picks || []) {
      const c = g.caster;
      const row = storedCastingRow(c);
      if (!g.advanced && !c.profile.special) {
        // The class being leveled always takes its own table row.
        const fresh = getSpellcastingProgression(classDoc.system, classDoc.name, c.effectiveLevel, this.actor.system?.spellcasting);
        if (fresh && c.profile.hasTable) {
          row.spellsPerDay = fresh.data.spellsPerDay;
          row.spellsKnown = fresh.data.spellsKnown;
          row.effectiveLevel = c.effectiveLevel;
        }
      } else if (!g.advanced) {
        const fresh = getSpellcastingProgression(classDoc.system, classDoc.name, c.effectiveLevel, this.actor.system?.spellcasting);
        if (fresh) storedRows[fresh.key] = { ...fresh.data, classLevel: newClassLevel };
        continue;
      }
      if (c.legacyCasterLevel) row.casterLevel = c.autoCasterLevel + (g.to - g.from);
      storedRows[c.key] = row;
    }
    if (gain?.advancer && gain.entry && (gain.advancer.tracks.length || this.state.advanceMode)) {
      updates[`system.rules.progression.advance.${gain.advancer.key}`] = gain.entry;
    }
    if (epicOrder.length) updates["system.rules.progression.epic.order"] = epicOrder;
    if (this.actor.type === "npc") {
      const currentCr = this.actor.system?.details?.cr ?? this.actor.system?.details?.challengeRating;
      const nextCr = advanceNpcCrForLevelUp(currentCr, newTotalLevel, { isFreeLevel1 });
      const nextXp = monsterXpForCr(nextCr, hrApply.xpCurve);
      updates["system.details.cr"] = nextCr;
      if (nextXp > 0) updates["system.details.xpValue"] = nextXp;
      npcCrXpNote = nextXp > 0 ? ` (CR ${nextCr}, ${nextXp} XP)` : ` (CR ${nextCr})`;
    }
    if (warlockChoice) {
      updates["system.spellcasting.warlock.divine"] = this.state.divineWarlock === true;
      updates["system.spellcasting.warlock.divineLocked"] = true;
    }
    await this.actor.update(updates, warlockChoice ? { ctsWarlockDivineChoice: true } : {});

    const pendingFeatures = getClassFeatureGrants(classDoc.system, oldClassLevel, newClassLevel);
    if (pendingFeatures.length) {
      const existingFeatureNames = new Set(this.actor.items.filter((i) => i.type === "feature").map((i) => i.name.toLowerCase()));
      const newFeatures = pendingFeatures
        .filter((f) => !existingFeatureNames.has(f.name.toLowerCase()))
        .map((f) => ({
          name: f.name,
          type: "feature",
          img: "icons/svg/book.svg",
          system: {
            description: `<p>Granted by ${classDoc.name} at class level ${f.level}.</p>`,
            source: classDoc.name,
            featureType: "class",
            classSource: classDoc.name
          }
        }));
      if (newFeatures.length) await this.actor.createEmbeddedDocuments("Item", newFeatures);
    }

    for (const { uuid, choice } of [{ uuid: this.state.selectedFeatUuid, choice: this.state.selectedFeatChoice }, ...extraFeats]) {
      const featDoc = uuid ? await fromUuid(uuid) : null;
      if (featDoc) {
        const featData = featDoc.toObject();
        applyFeatChoiceToData(featData, choice || "");
        const exists = this.actor.items.some((i) => i.type === "feat" && i.name.toLowerCase() === String(featData.name || "").toLowerCase());
        if (!exists || canAddFeatCopy(featData)) await this.actor.createEmbeddedDocuments("Item", [featData]);
      }
    }
    for (const [index, uuid] of (this.state.domainTradeFeatUuids || []).entries()) {
      const featDoc = await fromUuid(uuid);
      if (!featDoc) continue;
      const featData = featDoc.toObject();
      applyFeatChoiceToData(featData, this.state.domainTradeFeatChoices?.[index] || "");
      const exists = this.actor.items.some((i) => i.type === "feat" && i.name.toLowerCase() === String(featData.name || "").toLowerCase());
      if (!exists || canAddFeatCopy(featData)) await this.actor.createEmbeddedDocuments("Item", [featData]);
    }
    const sacrificedOwned = (this.state.sacrificedDomains || []).filter((d) => d.session && d.owned);
    if (sacrificedOwned.length) {
      const dropIds = this.actor.items
        .filter((item) => isDomainItem(item) && sacrificedOwned.some((d) => String(d.name || "").trim().toLowerCase() === String(item.name || "").trim().toLowerCase()))
        .map((item) => item.id);
      if (dropIds.length) await this.actor.deleteEmbeddedDocuments("Item", dropIds);
    }
    if (domainInfo.total > 0) {
      await this.actor.setFlag(
        "cts-dnd-35",
        "sacrificedDomains",
        (this.state.sacrificedDomains || []).map((d) => String(d.name || "").trim()).filter(Boolean)
      );
    }
    if (domainInfo.total > 0 && (this.state.selectedDomainUuids || []).length) {
      const existingDomainNames = new Set(
        this.actor.items.filter(isDomainItem).map((i) => String(i.name || "").trim().toLowerCase())
      );
      const domainItems = [];
      for (const uuid of this.state.selectedDomainUuids) {
        const domDoc = await fromUuid(uuid);
        if (!domDoc) continue;
        const key = String(domDoc.name || "").trim().toLowerCase();
        if (existingDomainNames.has(key)) continue;
        existingDomainNames.add(key);
        const domData = domDoc.toObject();
        domData.type = "feature";
        domData.system = domData.system || {};
        domData.system.featureType = "domain";
        domainItems.push(domData);
      }
      if (domainItems.length) await this.actor.createEmbeddedDocuments("Item", domainItems);
    }
    for (const uuid of this.state.selectedSpellUuids) {
      const spellDoc = await fromUuid(uuid);
      if (!spellDoc) continue;
      const exists = this.actor.items.some((i) => i.type === "spell" && i.name.toLowerCase() === spellDoc.name.toLowerCase());
      if (!exists) {
        const choice = this.spellChoices.find((row) => row.uuid === uuid);
        const target = spellTargets[uuid] || classDoc;
        const isInvocation = Boolean(choice?.invocation || spellDoc.type === "feature");
        const spellData = isInvocation
          ? invocationSpellItemData(spellDoc, target?.name || "Warlock")
          : spellDoc.toObject();
        const resolvedLevel = isInvocation ? choice?.spellLevel : (resolveSpellLevelForClass(spellDoc, target) ?? choice?.spellLevel);
        if (resolvedLevel !== null && resolvedLevel !== undefined) {
          spellData.system = spellData.system || {};
          spellData.system.spellLevel = resolvedLevel;
        }
        if (!isInvocation) assignCasterClass(spellData, target?.name);
        await this.actor.createEmbeddedDocuments("Item", [spellData]);
      }
    }
    if ((this.state.selectedManeuverUuids || []).length) {
      await this._loadManeuverChoices();
      const kind = specialClassKind(classDoc?.name);
      const selected = (this.state.selectedManeuverUuids || [])
        .map((uuid) => this.maneuverChoices.find((row) => row.uuid === uuid))
        .filter((choice) => choice && (this._gmOverrideActive() || maneuverAllowedForAdept(choice, kind, this._classLevelAfterGain()).ok));
      await addMartialManeuversToActor(this.actor, selected, { kind, level: this._classLevelAfterGain() });
    }
    await this._loadSpellChoices();
    await this._grantArtificerInfusions(classDoc);
    await syncActorClassGrants(this.actor);
    await syncToughnessHp(this.actor);

    savedActor.sheet?.render(true);
    } finally {
      this._saving = false;
      this.actor = sheetActor;
    }
    const savedName = savedActor.name;
    const advancedText = (getHouseRules().classLevelXp
      ? `${savedName}'s ${cls.name} advanced to level ${newClassLevelPreview}`
      : `${savedName} advanced to level ${newTotalLevel}`) + npcCrXpNote;
    if (savedActor !== sheetActor) {
      ui.notifications.info(`${advancedText} on the world actor because its token was deleted.`);
    } else {
      ui.notifications.info(`${advancedText}.`);
    }
    this.close();
  }
}
