import { CTSDND35 } from "../helpers/config.mjs";
import { characterSkillCatalog } from "../helpers/imported-skills.mjs";
import { DEITY_CUSTOM_VALUE, buildDeityPicker, findDeity } from "../helpers/deities.mjs";
import {
  actorStartsIlliterate,
  bonusLanguageSlots,
  buildLanguageStepContext,
  filledLanguagePicks,
  isSpeakLanguageKey,
  languageBuildPatch,
  languageSelectionError,
  masterLinguistSlots,
  namesIncludeMasterLinguist,
  normalizeLanguageBuild,
  resizeLanguagePicks,
  speakLanguagePointCost,
  speakLanguageRankCap,
  speakLanguageRankStep,
  LITERACY_SKILL_POINT_COST,
} from "../helpers/languages.mjs";
import {
  classSkillKeyFor,
  isSpecialtySkillKey,
  listSkillSpecialties,
  skillEntriesWithSpecialties,
  specialtyCreatePatch,
} from "../helpers/skill-specialties.mjs";
import {
  CHARACTER_WIZARD_FLAG,
  actorLooksCreated,
  canOpenCharacterWizard,
  getCharacterWizardFlag,
  nextCharacterWizardFlagAfterApply,
  preservedHitPoints,
} from "../helpers/character-wizard-access.mjs";
import { beginToughnessHpBatch, endToughnessHpBatch, rebaseToughnessHp } from "../helpers/toughness-hp.mjs";
import { promptSkillSpecialty } from "../helpers/skill-specialty-dialog.mjs";
import {
  applyFeatChoiceToData,
  baseFeatName,
  chooseFeatOption,
  featChoiceValue,
  featChoiceOptions,
  featDisplayName,
  featNeedsChoice,
  featSearchKey,
  isRepeatableChoiceFeat,
} from "../helpers/feat-choices.mjs";
import {
  domainClassStub,
  domainTradeFeatSlots,
  filledDomainSlots,
  getDomainAllowanceForClass,
  getSacrificedDomains,
  isDomainItem,
  sumDomainAllowance
} from "../helpers/domains.mjs";
import { domainChoiceFromDocument, hydrateDomainChoice, loadDomainChoiceDocuments } from "../helpers/domain-choices.mjs";
import { groupRacesWithAlternates, hydrateRegisteredRace, raceChoiceMatchesSearch, registerCompendiumRaces } from "../helpers/compendium-races.mjs";
import { racialProfile, syncActorRacialTraits } from "../helpers/racial-traits.mjs";
import {
  computeStartingGold,
  formatGp,
  resolveStartingGoldSpecForClasses
} from "../helpers/starting-gold.mjs";
import {
  addPurchase,
  applyStartingGearSize,
  canAffordGear,
  clampPurchaseQty,
  isSizedStartingGear,
  isStartingGearItem,
  maxAffordableQty,
  organizeStartingGear,
  purchaseSize,
  remainingBudgetCp,
  removePurchase,
  setPurchaseQty,
  sizeStartingGear,
  unsizedGearName,
  STARTING_GEAR_TYPE_LABELS,
  STARTING_GEAR_TYPES
} from "../helpers/starting-equipment.mjs";
import { baseWeaponName, canonicalWeaponSize, weaponDamageFormula } from "../helpers/item-wizard-data.mjs";
import {
  appendMissingClassWeapons,
  buildClassWeaponItem,
  generatedWeaponKey,
  grantClassStartingGear,
  isGeneratedWeaponUuid,
} from "../helpers/class-starting-gear.mjs";
import { findBaseWeapon, findBaseWeapons } from "../helpers/weapon-size-sync.mjs";
import { gpToCp, walletFromCp, walletToCp } from "../utils/currency.mjs";
import {
  groupClassesWithVariants,
  isIncompleteClassVariantShell,
  resolveClassVariant,
} from "../helpers/srd-variant-classes.mjs";
import { TEMPLATE_KINDS, chosenTemplateAbilityKeys, formatTemplateSummary, normalizeTemplateSystem, templateAbilityPickCount, templateSpecialAbilityChoices } from "../helpers/creature-templates.mjs";
import { applyTemplateToActor, raiseCharacterXpToEclFloor, reconcileTemplateAbilityChoices, revertTemplateFromActor } from "../utils/apply-template.mjs";
import { templateLevelAdjustmentDelta } from "../utils/class-xp.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { additionalGeneralFeats } from "../helpers/house-rules.mjs";
import { promptActorPortrait } from "../helpers/actor-portrait.mjs";
import { createEmptyGridState, getGridLine, getLineSum, getLineValues, gridHasUnrerolledLowFaces } from "../helpers/ability-grid.mjs";
import { AbilityGridApp } from "./ability-grid-app.mjs";
import {
  classMatchesBookFilter,
  formatSourceLabel,
  getCompendiumItemChoiceDocs,
  listClassSourceBooks,
  normalizeClassBookFilter,
  WIZARD_CLASS_INDEX_FIELDS,
  WIZARD_FEAT_INDEX_FIELDS,
  WIZARD_FEATURE_INDEX_FIELDS,
  WIZARD_GEAR_INDEX_FIELDS,
  WIZARD_SPELL_INDEX_FIELDS,
  WIZARD_TEMPLATE_INDEX_FIELDS,
} from "../helpers/compendium-packs.mjs";
import {
  computeFeatSlotBudget,
  evaluateFlawEligibility,
  flawNamesMatch,
  isFlawItem,
  isFlawType,
  normalizeFlawName,
  normalizeMaxFlaws
} from "../helpers/flaws.mjs";
import {
  alignmentRequirementMatches,
  computeStartingHp,
  evaluateFeatPrerequisites,
  racialCreatureIdentity,
  getClassFeatureGrants,
  hydrateClassSystem,
  getKnownFeatNames,
  getSkillPointCost,
  getSkillRankCap,
  getSkillRankDrop,
  getSkillRankStep,
  hasAbleLearnerFeat,
  normalizeSkillRanks,
  skillRankBonus,
  getSpellcastingProgression,
  isEpicClass,
  normalizeClassRequirements,
  isEpicFeat,
  featTypeMatchesFilter,
  featTypeFilterOptions,
  isEpicFeatType,
  isEpicLevelUnlocked,
  isEpicSpell,
  normalizeClassSkillKeys,
  evaluateClassAvailability,
  classRaceRequirementMet
} from "../helpers/progression-rules.mjs";
import {
  canGmOverrideRequirements,
  gmRequirementOverrideActive,
} from "../helpers/requirement-override.mjs";
import { resolveClassCombatProgression } from "../helpers/combat-rules.mjs";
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
  warlockInvocationsKnown,
  warlockMaxInvocationLevel,
} from "../helpers/special-classes.mjs";
import {
  addMartialManeuversToActor,
  annotateManeuverChoices,
  loadMartialManeuverChoices,
  maneuverAllowedForAdept,
} from "../helpers/martial-maneuvers.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";
import {
  LEVEL0_COMMONER_CLASS_SKILLS,
  LEVEL0_MAX_SCORE,
  LEVEL0_MIN_SCORE,
  computeLevel0CommonerHp,
  computeLevel0CommonerSkillBudget,
  computeLevel0PointBuy,
  defaultLevel0Abilities,
  level0AbilityCost,
  level0NextFeatCost
} from "../helpers/level-zero.mjs";
import { storedCastingRow } from "../helpers/progression-casting.mjs";
import {
  abilityIncreasesByLevel,
  clampAbilityIncreases,
  countBonusFeats,
  epicAdjustment,
  isRepeatableFeat,
  racialHitDiceHp,
  racialHitDiceProfile,
  sumAbilityIncreases,
} from "../helpers/progression-advancement.mjs";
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
  planFor,
  wizardCastingMode,
  wizardPickCaps,
  wizardPickTotal,
} from "../helpers/progression-wizard.mjs";

const GENDER_DESCRIPTIONS = {
  male: "Gender is primarily aesthetic in 3.5e SRD and does not change class abilities or mechanical options.",
  female: "Gender is primarily aesthetic in 3.5e SRD and does not change class abilities or mechanical options."
};

const RACE_DESCRIPTIONS = {
  human: "Humans are adaptable and ambitious, gaining an extra feat at level 1 and additional skill flexibility.",
  dwarf: "Dwarves are sturdy and tradition-bound, known for resilience, stonecraft, and combat toughness.",
  elf: "Elves are graceful and perceptive, with natural agility and a deep connection to arcane culture.",
  gnome: "Gnomes are curious tricksters with sharp minds and a knack for illusion and invention.",
  halfElf: "Half-elves blend human drive with elven grace, often serving as versatile diplomats and wanderers.",
  halfOrc: "Half-orcs are physically powerful and intimidating, often excelling in direct martial roles.",
  halfling: "Halflings are quick and stealthy, relying on agility, luck, and careful movement.",
  aasimar: "Planetouched descendants of celestial beings, blessed with insight, presence, and resistance to energy.",
  tiefling: "Planetouched heirs to fiendish bloodlines, clever and nimble with an affinity for shadow and guile.",
  drow: "Dark elves of the Underdark, known for spell resistance, darkvision, and deadly elegance (LA +2).",
  duergar: "Gray dwarves hardened by subterranean realms, grim and resilient with innate invisibility and enlargement (LA +1).",
  svirfneblin: "Deep gnomes of the Underdark, remarkably stealthy and magic-resistant artisans (LA +3).",
  goblin: "Small, quick, and cunning humanoids with darkvision and a knack for stealth and riding.",
  hobgoblin: "Disciplined, militaristic goblinoids prized for toughness, agility, and darkvision (LA +1).",
  kobold: "Small, clever reptilian humanoids gifted at trapmaking, mining, and ambushes.",
  orc: "Fierce, muscular warriors with immense raw strength, darkvision, and light sensitivity.",
  lizardfolk: "Semi-aquatic reptilian hunters with natural armor, claws, and strong swimming ability (2 RHD, LA +1).",
  gnoll: "Hyena-headed nomadic raiders boasting impressive strength, tough hides, and darkvision (2 RHD, LA +1).",
  minotaur: "Towering horned warriors with unmatched physical power and an unerring sense of direction (6 RHD, LA +2).",
  centaur: "Swift, proud equine-bodied guardians combining immense strength with high overland speed (4 RHD, LA +2).",
  elan: "Mortals transformed through psionic ritual into ageless, resilient aberrations.",
  maenad: "Disciplined seafarers who hold back fierce emotion until it erupts in a burst of strength.",
  xeph: "Quick, good-humored forest dwellers capable of sudden bursts of speed.",
  dromite: "Small chitin-armored folk with compound eyes and an affinity for one kind of energy (LA +1).",
  blue: "Rare, clever goblinoids born with psionic talent (LA +1).",
  halfGiant: "Massive desert-born folk with powerful build, heat endurance, and innate psionic talent (LA +1).",
  custom: "Define a GM-approved custom race by entering its name, size, land speed, optional level adjustment, and ability score modifiers below."
};

function racialIdentityUpdates(raceLabel, details = {}) {
  const next = racialProfile(raceLabel).identity || racialCreatureIdentity(raceLabel);
  if (next) {
    return {
      "system.details.creatureType": next.creatureType,
      "system.details.creatureSubtype": next.creatureSubtype,
    };
  }
  const currentType = String(details?.creatureType || "").trim();
  const currentSubtype = String(details?.creatureSubtype || "").trim();
  const previous = racialProfile(details?.race).identity || racialCreatureIdentity(details?.race);
  const stale = Boolean(
    previous
    && previous.creatureType === currentType
    && String(previous.creatureSubtype || "") === currentSubtype
  ) || ["Kobold", "Spellscale", "Dragonborn", "Draconian"].some((label) => {
    const identity = racialCreatureIdentity(label);
    return identity
      && identity.creatureType === currentType
      && identity.creatureSubtype === currentSubtype;
  });
  if (!stale) return {};
  return {
    "system.details.creatureType": "Humanoid",
    "system.details.creatureSubtype": "",
  };
}

const ALIGNMENT_DESCRIPTIONS = {
  lg: "Lawful Good combines compassion with discipline, valuing justice, order, and duty.",
  ng: "Neutral Good pursues kindness and mercy above all, helping others without strong ideological extremes.",
  cg: "Chaotic Good follows conscience over rigid systems, fighting oppression with personal freedom.",
  ln: "Lawful Neutral values structure, reliability, and code, regardless of moral ideology.",
  tn: "True Neutral seeks balance, pragmatism, and moderation between moral and ethical extremes.",
  cn: "Chaotic Neutral favors independence and spontaneity, resisting strict authority and expectations.",
  le: "Lawful Evil uses order and hierarchy for personal gain, often through calculated control.",
  ne: "Neutral Evil is driven by self-interest, pursuing advantage without loyalty to law or chaos.",
  ce: "Chaotic Evil embraces destruction and cruelty, rejecting restraint and structure."
};

const WIZARD_LAST_STEP = 10;
const WIZARD_DOMAIN_STEP = 11;

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

export class CharacterWizard extends BaseApplication {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
    this.featChoices = [];
    this.flawChoices = [];
    this.spellChoices = [];
    this.maneuverChoices = [];
    this.equipmentChoices = [];
    this._equipmentLoaded = false;
    this.classChoices = [];
    this.domainChoices = [];
    this._domainsLoaded = false;
    this.templateChoices = [];
    this._templatesLoaded = false;
    this.classSkillMap = {};
    this._availableSpellLevelsByUuid = {};
    this._hydratedFromActor = false;
    this._tweakMode = false;
    this._rebuildOnApply = false;
    this._lockedCharacterLevel = 0;
    this.state = {
      step: 5,
      level0Mode: false,
      boughtFeats: 0,
      basics: {
        name: actor.name || "New Character",
        gender: "male",
        race: "human",
        alignment: "tn",
        deity: "",
        size: "med",
        img: actor.img || "icons/svg/mystery-man.svg"
      },
      raceFilter: "all",
      raceSearch: "",
      deitySettingFilter: "all",
      deityAlignmentFilter: "all",
      deitySort: "setting",
      deityCustomMode: false,
      customRace: {
        label: "",
        size: "med",
        speed: 30,
        la: 0,
        abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }
      },
      abilityMethod: "array",
      abilities: {
        str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8
      },
      rolls: [],
      abilityGrid: createEmptyGridState(),
      classes: {
        primary: "",
        secondary: ""
      },
      classLevels: {
        primary: 1,
        secondary: 0
      },
      selectedClasses: [],
      divineWarlock: false,
      classSearch: "",
      classTypeFilter: "all",
      classBookFilter: "all",
      expandedClassParents: {},
      expandedRaceParents: {},
      activeClassUuid: "",
      selectedDomainUuids: [],
      sacrificedDomains: [],
      domainSearch: "",
      activeDomainUuid: "",
      templateSearch: "",
      templateKindFilter: "all",
      selectedTemplateUuids: [],
      activeTemplateUuid: "",
      templateRename: false,
      templateAbilityChoices: {},
      startingGold: {
        mode: "average",
        rolledGp: null,
        customGp: 0
      },
      startingPurchases: [],
      equipmentSearch: "",
      equipmentTypeFilter: "all",
      equipmentSort: "name",
      activeEquipmentUuid: "",
      activeEquipmentSize: "",
      equipmentSize: "",
      equipmentBuyQty: 1,
      showUnavailable: false,
      gmOverrideRequirements: false,
      skillFilter: "all",
      skillRanks: {
        primary: this._initSkillRanks(),
        secondary: this._initSkillRanks()
      },
      skillSpecialties: [],
      bonusLanguages: [],
      learnedLanguages: [],
      masterLinguistLanguages: [],
      literacyBought: false,
      featTab: "feats",
      featSearch: "",
      featTypeFilter: "all",
      selectedFeatUuids: [],
      selectedFeatChoices: [],
      activeFeatUuid: "",
      featSlots: 1,
      flawSearch: "",
      selectedFlawUuids: [],
      activeFlawUuid: "",
      spellSearch: "",
      spellSort: "level",
      spellLevelFilter: "all",
      spellClassFilter: "all",
      selectedSpellUuids: [],
      activeSpellUuid: "",
      spellPickCap: 0,
      spellPickCapsByLevel: {},
      spellLevelCollapsed: {},
      selectedManeuverUuids: [],
      activeManeuverUuid: "",
      maneuverSearch: "",
      maneuverDisciplineFilter: "all",
      maneuverLevelFilter: "all"
    };
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "character-wizard",
      classes: ["cts-dnd-35", "wizard"],
      template: "systems/cts-dnd-35/templates/apps/character-wizard.hbs",
      width: 1080,
      height: 760,
      title: "Create Character Wizard",
      resizable: true,
      scrollY: [".wizard-scroll-list", ".wizard-detail-body", ".wizard-skill-table-wrap", ".wizard-merchant-table-wrap", ".wizard-merchant-inspect-body", ".window-content"]
    });
  }

  _clearWizardRenderCaches() {
    this._projectedFeatCheckStateCache = null;
    this._castingPlanCache = null;
    this._classAvailabilityCache = null;
    this._classListFilterCache = null;
    this._allFeatNames = null;
  }

  async getData() {
    this._clearWizardRenderCaches();
    // Abilities and identity only need the actor. In particular, opening the
    // window must not depend on a socket response from any compendium.
    if (!this._basicsLoaded) this._hydrateActorBasics();
    const intro = !this._hydratedFromActor && [5, 1].includes(this.state.step);
    if (!intro) {
      if (this.state.step === 2 || (!this._hydratedFromActor && this.state.basics.race === "custom") || this.state.basics.race) {
        await registerCompendiumRaces();
        if (!this._hydratedFromActor && this.state.basics.race === "custom") this._resolveSavedRace();
        await hydrateRegisteredRace(this.state.basics.race);
      }
      await this._hydrateFromActor();
    }
    if (this.state.step === 6 || (this.state.selectedTemplateUuids || []).length) {
      await this._loadTemplateChoices();
    }
    if (this.state.step === 9 || this.state.selectedSpellUuids.length) {
      await this._loadSpellChoices();
    }
    if (this.state.step === 9 || (this.state.selectedManeuverUuids || []).length) {
      await this._loadManeuverChoices();
    }
    if (this.state.step === 10 || (!intro && this.state.startingPurchases.length)) {
      await this._loadEquipmentChoices();
    }
    const context = super.getData() ?? {};
    const isLevel0 = this.state.level0Mode === true;
    const allowGestalt = !isLevel0 && game.settings.get("cts-dnd-35", "enableGestalt");
    const showUnavailable = this._showUnavailableOptions();
    context.actor = this.actor;
    context.isGM = canGmOverrideRequirements();
    context.gmOverrideRequirements = this._gmOverrideActive();
    context.state = this.state;
    context.isTweakMode = this._tweakMode === true;
    context.lockClassLevels = this._tweakMode === true;
    context.applyWizardLabel = this._tweakMode ? "Save" : "Play";
    this.options.title = this._tweakMode ? "Character Wizard" : "Create Character Wizard";
    context.portraitImg = this.state.basics.img || this.actor.img || "icons/svg/mystery-man.svg";
    context.config = CTSDND35;
    context.isLevel0 = isLevel0;
    context.allowGestalt = allowGestalt;
    
    context.isStep1 = this.state.step === 1;
    context.isStep2 = this.state.step === 2;
    context.isStep3 = this.state.step === 3;
    context.isStep4 = this.state.step === 4;
    context.isStep5 = this.state.step === 5;
    context.isStep6 = this.state.step === 6;
    context.isStep7 = this.state.step === 7;
    context.isStep8 = this.state.step === 8;
    context.isStep9 = this.state.step === 9;
    context.isStep10 = this.state.step === 10;
    context.isStep11 = this.state.step === WIZARD_DOMAIN_STEP;
    context.isLastStep = this.state.step === WIZARD_LAST_STEP;
    context.genderChoices = [
      { key: "male", label: "Male", selected: this.state.basics.gender === "male" },
      { key: "female", label: "Female", selected: this.state.basics.gender === "female" }
    ];
    context.activeGenderLabel = this.state.basics.gender === "female" ? "Female Gender Selection" : "Male Gender Selection";
    context.activeGenderDescription = GENDER_DESCRIPTIONS[this.state.basics.gender] || GENDER_DESCRIPTIONS.male;
    const allowNonStandard = this._allowNonStandardRaces();
    const allowCustom = this._allowCustomRace();
    context.allowNonStandardRaces = allowNonStandard;
    context.allowCustomRace = allowCustom;
    context.raceFilter = allowNonStandard ? (this.state.raceFilter || "all") : "standard";
    const currentRace = this._getActiveRaceDef();
    context.isCustomRace = this.state.basics.race === "custom";
    context.activeRaceLabel = currentRace.label || "Race";
    const importedRaceDescription = String(currentRace.description || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    context.activeRaceDescription = RACE_DESCRIPTIONS[this.state.basics.race]
      || importedRaceDescription
      || "Choose a race to see its overview.";
    const raceMods = currentRace.abilities || {};
    context.activeRaceAbilityMods = Object.entries(raceMods).filter(([, v]) => Number(v) !== 0).length
      ? Object.entries(raceMods).filter(([, v]) => Number(v) !== 0).map(([k, v]) => `${k.toUpperCase()} ${v >= 0 ? `+${v}` : v}`).join(", ")
      : "None";
    context.activeRaceSizeLabel = CTSDND35.sizes[currentRace.size] || currentRace.size || "Medium";
    context.activeRaceLa = Number(currentRace.la) || 0;
    context.activeRaceRhd = Number(currentRace.rhd) || 0;
    context.activeRaceSource = currentRace.source || "";
    context.activeRaceParentName = currentRace.isVariant ? (currentRace.variantOf || "") : "";
    context.activeRaceFamily = [];
    context.customRaceAbilityEntries = ["str", "dex", "con", "int", "wis", "cha"].map((k) => ({
      key: k,
      abbr: CTSDND35.abilityAbbreviations[k],
      value: Number(this.state.customRace?.abilities?.[k]) || 0
    }));
    context.alignmentChoices = Object.entries(CTSDND35.alignments).map(([key, label]) => ({
      key,
      label,
      selected: key === this.state.basics.alignment
    }));
    context.activeAlignmentLabel = CTSDND35.alignments[this.state.basics.alignment] || "Alignment";
    context.activeAlignmentDescription = ALIGNMENT_DESCRIPTIONS[this.state.basics.alignment] || "Choose an alignment.";
    context.deityPicker = buildDeityPicker({
      current: this.state.basics.deity,
      setting: this.state.deitySettingFilter,
      alignment: this.state.deityAlignmentFilter,
      sort: this.state.deitySort,
      customMode: this.state.deityCustomMode === true,
    });
    context.abilityStepDescription = "Ability scores define your character's core strengths. Choose a method, then adjust scores to fit your class concept.";
    
    // Calculate point buy
    const pbCost = { 8:0, 9:1, 10:2, 11:3, 12:4, 13:5, 14:6, 15:8, 16:10, 17:13, 18:16 };
    let spent = 0;
    for(let a in this.state.abilities) {
      const val = this.state.abilities[a];
      spent += pbCost[val] || 0;
    }
    const level0BoughtFeats = isLevel0 ? Math.max(0, Math.floor(Number(this.state.boughtFeats) || 0)) : 0;
    const level0Pb = isLevel0 ? computeLevel0PointBuy(this.state.abilities, level0BoughtFeats) : null;
    context.level0Pb = level0Pb;
    context.level0BoughtFeats = level0BoughtFeats;
    context.level0NextFeatCost = level0NextFeatCost(level0BoughtFeats);
    context.level0CanBuyFeat = isLevel0 && Boolean(level0Pb && level0Pb.valid && level0Pb.remaining >= context.level0NextFeatCost);
    context.pointBuyRemaining = isLevel0 ? (level0Pb?.remaining ?? 0) : (25 - spent);
    context.isPointBuy = !isLevel0 && this.state.abilityMethod === "pointbuy";
    context.isPointBuyOver = context.pointBuyRemaining < 0;
    context.isRollMethod = !isLevel0 && this.state.abilityMethod === "roll";
    context.isGridMethod = !isLevel0 && this.state.abilityMethod === "grid6x6";
    context.abilityMin = isLevel0 ? LEVEL0_MIN_SCORE : (context.isPointBuy ? 8 : 3);
    context.abilityMax = isLevel0 ? LEVEL0_MAX_SCORE : (context.isPointBuy ? 18 : 24);
    context.showAbilityCost = isLevel0;

    const gridState = this.state.abilityGrid || createEmptyGridState();
    const gridRolledCount = Array.isArray(gridState.cells) ? gridState.cells.filter((c) => c !== null).length : 0;
    const gridLine = gridState.selectedLineId ? getGridLine(gridState.selectedLineId) : null;
    const gridLineVals = gridLine ? getLineValues(gridState.cells, gridLine.id) : null;
    context.abilityGridSummary = {
      rolledCount: gridRolledCount,
      isComplete: gridRolledCount >= 36,
      applied: Boolean(gridState.applied),
      lineLabel: gridLine?.label || "",
      lineSum: gridLine ? getLineSum(gridState.cells, gridLine.id) : null,
      values: gridLineVals ? gridLineVals.map((c) => ({ total: c.total, keptAll: c.keptAll })) : []
    };

    // Racial mods
    context.currentRace = currentRace;

    // Final abilities
    context.finalAbilities = {};
    context.abilityMods = {};
    context.abilityRows = [];
    const levelIncreases = this._levelAbilityIncreases();
    const increaseBudget = this._levelAbilityBudget();
    const increaseLeft = increaseBudget - sumAbilityIncreases(levelIncreases);
    context.levelIncreases = increaseBudget > 0 ? { budget: increaseBudget, remaining: increaseLeft, rows: [] } : null;
    for (let a of ["str", "dex", "con", "int", "wis", "cha"]) {
      const base = Number(this.state.abilities[a]) || 10;
      const racial = Math.trunc(Number(currentRace.abilities[a]) || 0);
      const increase = levelIncreases[a] || 0;
      const total = base + racial + increase;
      context.levelIncreases?.rows.push({ key: a, abbr: CTSDND35.abilityAbbreviations[a], add: increase, total, canInc: increaseLeft > 0, canDec: increase > 0 });
      const mod = Math.floor((total - 10) / 2);
      const rawCost = isLevel0 ? level0AbilityCost(base) : null;
      context.finalAbilities[a] = total;
      context.abilityMods[a] = mod;
      context.abilityRows.push({
        key: a,
        label: CTSDND35.abilities[a],
        abbr: CTSDND35.abilityAbbreviations[a],
        base,
        cost: rawCost,
        costLabel: rawCost === null ? "—" : rawCost > 0 ? `+${rawCost}` : rawCost < 0 ? `−${Math.abs(rawCost)}` : "0",
        costClass: rawCost === null ? "" : rawCost > 0 ? "is-spend" : rawCost < 0 ? "is-gain" : "",
        racial,
        increase,
        hasRacial: racial !== 0,
        racialLabel: racial >= 0 ? `+${racial}` : `${racial}`,
        total,
        mod,
        modLabel: mod >= 0 ? `+${mod}` : `${mod}`
      });
    }

    if (intro) {
      context.selectedClassesList = this.actor.items.filter((i) => i.type === "class")
        .map((i) => ({ name: i.name, level: i.system?.level || 1 }));
      context.primaryClassLabel = context.selectedClassesList[0]?.name;
      context.secondaryClassLabel = context.selectedClassesList[1]?.name;
      context.selectedTemplates = this.actor.items.filter((i) => i.type === "template");
      context.wizardSummaryChips = this._buildWizardSummaryChips(context, allowGestalt);
      return context;
    }

    const intMod = Math.floor(((context.finalAbilities.int || 10) - 10) / 2);
    if (this.state.step === 3 || isLevel0) await this._loadClassChoices();
    await this._ensureHydratedClassSystems(this._classUuidsNeedingFullSystem(allowGestalt));
    if (
      (this.state.selectedFeatUuids || []).length
      || (this.state.selectedFlawUuids || []).length
      || this.state.step === 7
      || this.state.step === 8
    ) {
      await this._loadFeatChoices();
    }
    context.raceChoices = this._filteredRaceChoices(showUnavailable);
    context.activeRaceFamily = this._activeRaceFamily(context.raceChoices);
    context.alignmentChoices = this._filteredAlignmentChoices(showUnavailable);
    const activeRaceCheck = this._raceAvailability(currentRace.label || "");
    context.activeRaceAvailable = activeRaceCheck.ok;
    context.activeRaceRequirementText = activeRaceCheck.reasons.join("; ");
    const activeAlignmentCheck = this._alignmentAvailability(this.state.basics.alignment);
    context.activeAlignmentAvailable = activeAlignmentCheck.ok;
    context.activeAlignmentRequirementText = activeAlignmentCheck.reasons.join("; ");
    this._syncLanguageState(context.finalAbilities?.int);
    const primaryBudget = this._computeTrackSkillBudget("primary", intMod);
    const secondaryBudget = allowGestalt ? this._computeTrackSkillBudget("secondary", intMod) : 0;
    const primarySpent = this._skillCostSpent("primary");
    const secondarySpent = this._skillCostSpent("secondary");
    context.skillBudget = {
      primary: primaryBudget,
      secondary: secondaryBudget,
      primarySpent,
      secondarySpent: allowGestalt ? secondarySpent : 0,
      primaryRemaining: primaryBudget - primarySpent,
      secondaryRemaining: allowGestalt ? (secondaryBudget - secondarySpent) : 0
    };
    context.ableLearnerActive = this._hasAbleLearner();
    context.languageStep = { ...this._languageStepContext(context.finalAbilities?.int), bonusEditable: true };

    const epicUnlocked = this._epicContentVisible(allowGestalt);
    context.isEpicUnlocked = epicUnlocked;
    const visibleBaseClasses = epicUnlocked
      ? this.classChoices
      : this.classChoices.filter((c) => !isEpicClass(c));
    const rawClassTypeFilter = this.state.classTypeFilter || "all";
    context.classTypeFilter = ["all", "base", "prestige"].includes(rawClassTypeFilter) ? rawClassTypeFilter : "all";
    context.classChoicesForSelect = [];
    if (context.isStep3) {
      context.classBookChoices = listClassSourceBooks(this._classChoicesMatchingListFilters());
      this.state.classBookFilter = normalizeClassBookFilter(this.state.classBookFilter, context.classBookChoices);
      context.classBookFilter = this.state.classBookFilter;
      context.classChoicesForSelect = this._filteredClassesList();
    }
    const keepClassUuid = (uuid) => {
      const choice = visibleBaseClasses.find((c) => c.uuid === uuid);
      if (!choice) return false;
      return this._isClassAvailable(choice).ok || this._gmOverrideActive();
    };
    if (allowGestalt) {
      if (this.state.classes.primary && !keepClassUuid(this.state.classes.primary)) {
        this.state.classes.primary = "";
      }
      if (this.state.classes.secondary && !keepClassUuid(this.state.classes.secondary)) {
        this.state.classes.secondary = "";
      }
    } else {
      this.state.selectedClasses = (this.state.selectedClasses || []).filter((entry) => keepClassUuid(entry.uuid));
      this._syncPrimaryFromSelected();
    }
    if (this.state.activeClassUuid && !visibleBaseClasses.some((c) => c.uuid === this.state.activeClassUuid)) {
      this.state.activeClassUuid = "";
    }
    const chosenClasses = this._getChosenClasses(allowGestalt);
    const chosenLevelMap = new Map(chosenClasses.map((c) => [c.uuid, c.level]));
    const classPreviewUuid = this.state.activeClassUuid || chosenClasses[0]?.uuid || "";
    context.activeClass = classPreviewUuid ? visibleBaseClasses.find((c) => c.uuid === classPreviewUuid) : null;
    context.classListActiveUuid = classPreviewUuid || "";
    context.activeClassParentName = context.activeClass?.isVariant ? (context.activeClass.variantOf || "") : "";
    context.activeClassFamily = [];
    if (context.activeClass) {
      const parentNameKey = context.activeClass.isVariant && context.activeClass.variantOf
        ? context.activeClass.variantOf.trim().toLowerCase()
        : context.activeClass.name.trim().toLowerCase();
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
          isActive: cls.uuid === classPreviewUuid,
          available: this._isClassAvailable(cls).ok,
          selectedLevel: chosenLevelMap.get(cls.uuid) || 0
        });
        context.activeClassFamily = [
          makeMember(parentDoc, true),
          ...familyVariants.map((v) => makeMember(v, false))
        ];
      }
    }
    context.activeClassSelectedLevel = chosenLevelMap.get(classPreviewUuid) || 0;
    const hasOtherClassSelected = !allowGestalt && chosenClasses.length >= 1 && !context.activeClassSelectedLevel;
    const tweakBlocksAddLevel = this._tweakMode && Boolean(context.activeClassSelectedLevel);
    context.addClassDisabled = hasOtherClassSelected || tweakBlocksAddLevel;
    context.addClassDisabledReason = hasOtherClassSelected
      ? "Only one class can be selected unless Gestalt is enabled. Remove the current class to choose another."
      : (tweakBlocksAddLevel ? "Class levels stay the same until this character gains a level." : "");
    context.selectedClassesList = chosenClasses.map((entry) => ({
      uuid: entry.uuid,
      name: this._classLabel(entry.uuid),
      level: entry.level
    }));
    context.totalCharacterLevel = this._getTotalCharacterLevel(allowGestalt);
    context.showDivineWarlockChoice = getHouseRules().divineHealingWarlock === true && this._chosenIncludesWarlock(chosenClasses);
    context.divineWarlock = this.state.divineWarlock === true;

    // Cleric / Class Domains (lazy-loaded only when a domain-granting class is chosen or actor already has domains)
    const domainInfo = this._getDomainAllowance(allowGestalt);
    context.domainAllowance = domainInfo.total;
    const hasClericChosen = chosenClasses.some((entry) => {
      const cls = this.classChoices.find((c) => c.uuid === entry.uuid);
      return cls && /\bcleric\b/i.test(`${cls.name} ${cls.variantOf || ""}`);
    });
    context.domainPanelTitle = hasClericChosen ? "Cleric Domains" : "Domains";
    context.bonusDomainsHint = domainInfo.bonusDomains.length
      ? `Bonus domain note: ${domainInfo.bonusDomains.join(", ")} is typically taken as a bonus domain.`
      : "";
    if (domainInfo.total > 0 || (this.state.selectedDomainUuids || []).length > 0 || (this.state.sacrificedDomains || []).length > 0) {
      await this._loadDomainChoices();
      await this._hydrateSelectedDomainChoices();
    }
    if (this.state.step === WIZARD_DOMAIN_STEP && domainInfo.total <= 0) {
      this.state.step = 3;
      context.isStep3 = true;
      context.isStep11 = false;
    }
    context.showDomainStep = domainInfo.total > 0;
    const selectedDomainSet = new Set(this.state.selectedDomainUuids || []);
    const sacrificedDomains = this._sacrificedDomainRows();
    const sacrificedUuidSet = new Set(sacrificedDomains.map((d) => d.uuid).filter(Boolean));
    const sacrificedNameSet = new Set(sacrificedDomains.map((d) => String(d.name || "").trim().toLowerCase()));
    const domainQuery = String(this.state.domainSearch || "").trim().toLowerCase();
    context.selectedDomains = (this.state.selectedDomainUuids || [])
      .map((uuid) => this.domainChoices.find((d) => d.uuid === uuid))
      .filter(Boolean)
      .map((dom) => ({ ...dom, canRemove: true }));
    context.sacrificedDomains = sacrificedDomains;
    context.domainChoicesForList = this.state.step === WIZARD_DOMAIN_STEP
      ? this.domainChoices
          .filter((d) => this._domainMatchesSearch(d, domainQuery))
          .map((d) => ({
            ...d,
            selected: selectedDomainSet.has(d.uuid),
            sacrificed: sacrificedUuidSet.has(d.uuid) || sacrificedNameSet.has(String(d.name || "").trim().toLowerCase())
          }))
      : [];
    const listedDomainUuids = new Set(context.domainChoicesForList.map((d) => d.uuid));
    if (this.state.step === WIZARD_DOMAIN_STEP && this.state.activeDomainUuid && !listedDomainUuids.has(this.state.activeDomainUuid)) {
      this.state.activeDomainUuid = "";
    }
    const activeDomain = this.state.step === WIZARD_DOMAIN_STEP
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
    const filledSlots = filledDomainSlots({
      selectedCount: context.selectedDomains.length,
      sacrificedCount: sacrificedDomains.length
    });
    context.selectedDomainCount = filledSlots;
    context.canAddMoreDomains = domainInfo.total > 0 && filledSlots < domainInfo.total;
    context.canSacrificeActiveDomain = Boolean(
      context.activeDomain
      && !context.activeDomain.sacrificed
      && (context.activeDomain.selected || context.canAddMoreDomains)
    );
    context.domainsComplete = domainInfo.total <= 0 || filledSlots >= domainInfo.total;
    context.domainTradeFeatSlots = domainTradeFeatSlots(sacrificedDomains.length, domainInfo.total);

    context.startingGold = this._startingGoldContext({
      isLevel0,
      chosenClasses,
      totalLevel: context.totalCharacterLevel || 1
    });
    await this._populateEquipmentContext(context, context.startingGold);
    context.primaryClassLabel = isLevel0
      ? "Commoner"
      : allowGestalt
        ? this._classLabel(this.state.classes.primary)
        : (chosenClasses.length > 1 ? "Total" : this._classLabel(chosenClasses[0]?.uuid || ""));
    context.secondaryClassLabel = allowGestalt ? this._classLabel(this.state.classes.secondary) : "Secondary";
    context.level0CommonerSkillLabels = Array.from(this._getLevel0CommonerSkillKeys())
      .map((k) => CTSDND35.skills[k]?.label || k)
      .sort()
      .join(", ");
    const annotateClassChoice = (c) => {
      const selectedLevel = chosenLevelMap.get(c.uuid) || 0;
      const variants = Array.isArray(c.variants) ? c.variants.map(annotateClassChoice) : [];
      const hasSelectedVariant = variants.some((v) => v.selectedLevel > 0 || v.isPrimary || v.isSecondary);
      return {
        ...c,
        isPrimary: allowGestalt ? c.uuid === this.state.classes.primary : selectedLevel > 0,
        isSecondary: allowGestalt && c.uuid === this.state.classes.secondary,
        selectedLevel,
        variants,
        hasSelectedVariant
      };
    };
    context.classChoicesForSelect = context.classChoicesForSelect.map(annotateClassChoice);
    const activeClsForReq = this.classChoices.find((c) => c.uuid === classPreviewUuid);
    const activeClassCheck = activeClsForReq ? this._isClassAvailable(activeClsForReq) : { ok: true, reasons: [] };
    context.activeClassIsAvailable = activeClassCheck.ok;
    context.activeClassRequirementText = activeClassCheck.ok ? "" : activeClassCheck.reasons.join("; ");
    context.activeClassWarnings = cleanRequirementWarnings(activeClassCheck.warnings);
    const primaryClassSkills = this._classSkillsForTrack("primary", allowGestalt);
    const secondaryClassSkills = allowGestalt ? this._classSkillsForTrack("secondary", allowGestalt) : new Set();
    context.skillRows = skillEntriesWithSpecialties(this.state.skillSpecialties).map((skill) => {
      const classKey = classSkillKeyFor(skill.key);
      const pRanks = this.state.skillRanks.primary[skill.key] || 0;
      const sRanks = allowGestalt ? (this.state.skillRanks.secondary[skill.key] || 0) : 0;
      const totalRanks = pRanks + sRanks;
      const abilityMod = Math.floor(((context.finalAbilities[skill.ability] || 10) - 10) / 2);
      const primaryIsClass = primaryClassSkills.has(classKey);
      const secondaryIsClass = secondaryClassSkills.has(classKey);
      const noCheck = isSpeakLanguageKey(skill.key);
      return {
        key: skill.key,
        label: skill.label,
        ability: noCheck ? "—" : skill.ability.toUpperCase(),
        primaryRanks: pRanks,
        secondaryRanks: sRanks,
        isClassSkill: primaryIsClass || secondaryIsClass,
        isSpecialty: skill.isSpecialty,
        canAddSpecialty: skill.canAddSpecialty,
        total: noCheck ? totalRanks : (skillRankBonus(totalRanks) + abilityMod)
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
      context.skillRows = context.skillRows.filter((row) => row.isClassSkill || row.primaryRanks > 0 || row.secondaryRanks > 0 || row.key === "spl");
    }
    const allFeaturePreviews = chosenClasses.flatMap((entry) => {
      const cls = this.classChoices.find((c) => c.uuid === entry.uuid);
      return getClassFeatureGrants(cls?.system, 0, entry.level || 0).map((f) => ({ ...f, className: cls?.name }));
    });

    const maxFlaws = normalizeMaxFlaws(game.settings.get("cts-dnd-35", "maxFlawsPerCharacter"));
    const flawsEnabled = maxFlaws > 0;
    if (!flawsEnabled) {
      this.state.selectedFlawUuids = [];
      this.state.featTab = "feats";
    } else if (this.state.selectedFlawUuids.length > maxFlaws) {
      this.state.selectedFlawUuids = this.state.selectedFlawUuids.slice(0, maxFlaws);
    }
    const knownFeatNames = this._projectedKnownFeatNames();
    const visibleBaseFeats = epicUnlocked
      ? this.featChoices
      : this.featChoices.filter((f) => !isEpicFeat(f));
    if (this.featChoices.length || this.flawChoices.length) {
      const allowedFeatUuids = new Set(visibleBaseFeats.map((f) => f.uuid));
      this.state.selectedFeatChoices = (this.state.selectedFeatUuids || [])
        .map((uuid, index) => allowedFeatUuids.has(uuid) ? (this.state.selectedFeatChoices?.[index] || "") : null)
        .filter((choice) => choice !== null);
      this.state.selectedFeatUuids = this.state.selectedFeatUuids.filter((uuid) => allowedFeatUuids.has(uuid));
      const allFlawUuids = new Set(this.flawChoices.map((f) => f.uuid));
      this.state.selectedFlawUuids = this.state.selectedFlawUuids.filter((uuid) => allFlawUuids.has(uuid));
    }
    if (!epicUnlocked && isEpicFeatType(this.state.featTypeFilter)) {
      this.state.featTypeFilter = "all";
    }
    // Creature Templates (optional step 6, lazy-loaded when on step 6 or templates are already chosen)
    const onTemplateStep = this.state.step === 6;
    const templateKindFilter = this.state.templateKindFilter || "all";
    const templateQuery = String(this.state.templateSearch || "").trim().toLowerCase();
    const selectedTemplateSet = new Set(this.state.selectedTemplateUuids || []);
    const estimatedHd = Math.max(1, (context.totalCharacterLevel || 1) + (Number(currentRace.rhd) || 0));
    this._templateChoiceHd = estimatedHd;
    context.templateKindFilter = templateKindFilter;
    context.templateRename = Boolean(this.state.templateRename);
    context.selectedTemplates = (this.state.selectedTemplateUuids || [])
      .map((uuid) => this.templateChoices.find((t) => t.uuid === uuid))
      .filter(Boolean);
    context.templateChoices = onTemplateStep
      ? this.templateChoices
          .filter((t) => {
            if (templateKindFilter === "inherited" && t.kind !== "inherited" && t.kind !== "either") return false;
            if (templateKindFilter === "acquired" && t.kind !== "acquired" && t.kind !== "either") return false;
            if (!templateQuery) return true;
            return (
              t.name.toLowerCase().includes(templateQuery) ||
              t.source.toLowerCase().includes(templateQuery) ||
              t.badges.some((b) => b.toLowerCase().includes(templateQuery))
            );
          })
          .map((t) => ({
            ...t,
            selected: selectedTemplateSet.has(t.uuid)
          }))
      : [];
    const activeTpl = onTemplateStep
      ? (this.templateChoices.find((t) => t.uuid === this.state.activeTemplateUuid) || context.templateChoices[0] || null)
      : null;
    if (activeTpl) await this._hydrateTemplateChoice(activeTpl.uuid);
    const hydratedActiveTpl = activeTpl
      ? this.templateChoices.find((t) => t.uuid === activeTpl.uuid) || activeTpl
      : null;
    context.activeTemplate = hydratedActiveTpl
      ? {
          ...hydratedActiveTpl,
          badges: formatTemplateSummary(hydratedActiveTpl.system, { hd: estimatedHd }),
          selected: selectedTemplateSet.has(hydratedActiveTpl.uuid)
        }
      : null;
    context.activeTemplateUuid = activeTpl?.uuid || "";
    context.templateAbilityChoiceRows = [];
    for (const tpl of context.selectedTemplates || []) {
      await this._hydrateTemplateChoice(tpl.uuid);
      const hydrated = this.templateChoices.find((row) => row.uuid === tpl.uuid) || tpl;
      const group = templateSpecialAbilityChoices(hydrated);
      if (!group) continue;
      const picks = templateAbilityPickCount(hydrated, estimatedHd);
      const chosen = new Set(this.state.templateAbilityChoices?.[tpl.uuid] || []);
      context.templateAbilityChoiceRows.push({
        uuid: tpl.uuid,
        name: hydrated.name,
        picks,
        pickLabel: picks === 1 ? "Choose 1 special ability" : `Choose ${picks} special abilities`,
        inputType: picks === 1 ? "radio" : "checkbox",
        options: group.options.map((option) => ({
          key: option.key,
          name: option.name,
          selected: chosen.has(option.key),
        })),
      });
    }

    const onFeatStep = this.state.step === 8;
    context.featChoices = onFeatStep
      ? this._filteredFeatsList(context.finalAbilities, knownFeatNames)
      : [];
    if (onFeatStep) {
      const visibleFeatUuids = new Set(context.featChoices.map((f) => f.uuid));
      if (this.state.activeFeatUuid && !visibleFeatUuids.has(this.state.activeFeatUuid)) this.state.activeFeatUuid = "";
    }
    context.showUnavailableOptions = showUnavailable;
    context.featTypes = onFeatStep
      ? featTypeFilterOptions(visibleBaseFeats.map((f) => f.featType))
      : [];
    context.selectedFeats = this.state.selectedFeatUuids
      .map((uuid, index) => {
        const feat = this.featChoices.find((f) => f.uuid === uuid);
        if (!feat) return null;
        const choice = this.state.selectedFeatChoices?.[index] || "";
        return { ...feat, name: featDisplayName(feat.name, choice), choice, index };
      })
      .filter(Boolean);
    const active = onFeatStep ? context.featChoices.find((f) => f.uuid === this.state.activeFeatUuid) : null;
    if (active) {
      const source = await this._hydrateChoiceDescription(this.featChoices, active.uuid);
      active.description = source?.description || "";
    }
    context.activeFeat = active ?? null;

    const baseSpeed = Number(currentRace.speed) || 30;
    context.flawChoices = onFeatStep && flawsEnabled
      ? this._filteredFlawsList(context.finalAbilities, baseSpeed, knownFeatNames, showUnavailable)
      : [];
    if (onFeatStep && flawsEnabled) {
      const visibleFlawUuids = new Set(context.flawChoices.map((f) => f.uuid));
      if (this.state.activeFlawUuid && !visibleFlawUuids.has(this.state.activeFlawUuid)) this.state.activeFlawUuid = "";
    }
    context.selectedFlaws = this.state.selectedFlawUuids
      .map((uuid) => this.flawChoices.find((f) => f.uuid === uuid))
      .filter(Boolean);
    context.activeFlaw = onFeatStep && flawsEnabled
      ? context.flawChoices.find((f) => f.uuid === this.state.activeFlawUuid) ?? null
      : null;
    if (context.activeFlaw) {
      const source = await this._hydrateChoiceDescription(this.flawChoices, context.activeFlaw.uuid);
      context.activeFlaw = { ...context.activeFlaw, description: source?.description || "" };
    }
    context.flawsEnabled = flawsEnabled;
    context.maxFlaws = maxFlaws;
    context.flawsRemaining = Math.max(0, maxFlaws - this.state.selectedFlawUuids.length);
    context.featTab = this.state.featTab === "flaws" && flawsEnabled ? "flaws" : "feats";
    context.isFeatTabFeats = context.featTab === "feats";
    context.isFeatTabFlaws = context.featTab === "flaws";

    const bonusFeatSlots = isLevel0
      ? 0
      : this._countBonusFeatGrants(allFeaturePreviews) + (context.domainTradeFeatSlots || 0);
    const featBudget = computeFeatSlotBudget({
      isHuman: this.state.basics.race === "human",
      bonusFeatSlots,
      flawCount: this.state.selectedFlawUuids.length,
      maxFlaws
    });
    const { classLevelXp, featProgression } = getHouseRules();
    const levelFeats = classLevelXp && !allowGestalt
      ? chosenClasses.reduce((sum, cls) => sum + additionalGeneralFeats(cls.level, featProgression), 0)
      : additionalGeneralFeats(this._getTotalCharacterLevel(allowGestalt), featProgression);
    context.featSlots = featBudget.total + levelFeats + level0BoughtFeats;
    context.flawBonusFeats = featBudget.flawBonus;
    this.state.featSlots = context.featSlots;
    context.featsRemaining = context.featSlots - this.state.selectedFeatUuids.length;
    context.featsOverspent = context.featsRemaining < 0;
    const onSpellStep = this.state.step === 9;
    const spellSearch = this.state.spellSearch.toLowerCase().trim();
    const castingDocs = chosenClasses
      .map((entry) => this.classChoices.find((c) => c.uuid === entry.uuid))
      .filter(Boolean)
      .map((cls) => {
        hydrateClassSystem(cls.name, cls.system);
        return { name: cls.name, uuid: cls.uuid, system: cls.system, flags: cls.flags, type: "class" };
      });
    const activeCastingDocs = castingDocs.filter((doc) => {
      const type = String(doc?.system?.spellcasting?.type || "").trim().toLowerCase();
      return type !== "incarnum" && isWizardCaster(doc);
    });
    this._castingPlanCache = null;
    const castingPlan = this._castingPlan();
    context.advancements = castingPlan.advancers.map((a) => advancementView(a, castingPlan)).filter(Boolean);
    const activeCastingNames = activeCastingDocs.map((doc) => String(doc.name || "").trim()).filter(Boolean);
    const visibleBaseSpells = epicUnlocked
      ? this.spellChoices
      : this.spellChoices.filter((spell) => !isEpicSpell(spell));
    if (this.spellChoices.length) {
      const allowedSpellUuids = new Set(visibleBaseSpells.map((spell) => spell.uuid));
      this.state.selectedSpellUuids = this.state.selectedSpellUuids.filter((uuid) => allowedSpellUuids.has(uuid));
    }
    const annotatedSpells = onSpellStep
      ? visibleBaseSpells.map((spell) => {
          const check = this._spellAvailability(spell, castingDocs);
          const casterClasses = [];
          const casterClassLevels = {};
          for (const doc of activeCastingDocs) {
            const lvl = resolveSpellLevelForClass(spell, doc);
            if (lvl !== null) {
              const clsName = String(doc.name || "").trim();
              if (!casterClasses.some((c) => c.toLowerCase() === clsName.toLowerCase())) {
                casterClasses.push(clsName);
              }
              casterClassLevels[clsName.toLowerCase()] = lvl;
            }
          }
          const classNames = getSpellClassLevelEntries(spell).map((e) => e.label);
          return {
            ...spell,
            spellLevel: check.spellLevel,
            available: check.ok,
            unavailableReason: check.reason,
            casterClasses,
            casterClassLevels,
            classNames,
            classLabel: casterClasses.length ? casterClasses.join(", ") : classNames[0] || ""
          };
        })
      : [];
    const allowedSpellMap = new Map(
      annotatedSpells
        .filter((spell) => spell.available || this._gmOverrideActive())
        .map((spell) => [spell.uuid, spell])
    );
    if (onSpellStep) {
      this._availableSpellLevelsByUuid = Object.fromEntries(
        Array.from(allowedSpellMap.values()).map((spell) => [spell.uuid, Number(spell.spellLevel) || 0])
      );
    }
    const selectedSpellSet = new Set(this.state.selectedSpellUuids || []);
    const visibleSpells = annotatedSpells
      .filter((spell) => !selectedSpellSet.has(spell.uuid))
      .filter((spell) => showUnavailable || spell.available)
      .filter((s) => !spellSearch || s.name.toLowerCase().includes(spellSearch));
    const organizedSpells = organizeWizardSpells(visibleSpells, {
      sortBy: this.state.spellSort,
      levelFilter: this.state.spellLevelFilter,
      classFilter: this.state.spellClassFilter,
      casterClassNames: activeCastingNames,
      includeOtherClasses: showUnavailable,
      collapsedMap: this.state.spellLevelCollapsed
    });
    if (onSpellStep) {
      this.state.spellSort = organizedSpells.sortBy;
      this.state.spellLevelFilter = organizedSpells.levelFilter;
      this.state.spellClassFilter = organizedSpells.classFilter;
    }
    context.availableSpells = organizedSpells.spells;
    context.availableSpellsByLevel = organizedSpells.groups;
    context.isSpellFlatList = organizedSpells.isFlat;
    context.spellSort = organizedSpells.sortBy;
    context.spellLevelFilter = organizedSpells.levelFilter;
    context.spellClassFilter = organizedSpells.classFilter;
    context.spellLevelOptions = organizedSpells.levelOptions;
    context.spellClassOptions = organizedSpells.classOptions;
    context.showSpellLevelFilter = organizedSpells.levelOptions.length > 1;
    context.showSpellClassFilter = organizedSpells.classOptions.length > 1;
    context.showSpellClassBadges = activeCastingDocs.length > 1 || organizedSpells.sortBy === "class";
    if (this.state.activeSpellUuid && !context.availableSpells.some((s) => s.uuid === this.state.activeSpellUuid)) {
      this.state.activeSpellUuid = "";
    }
    context.activeSpell = this.state.activeSpellUuid
      ? context.availableSpells.find((s) => s.uuid === this.state.activeSpellUuid) ||
        this.spellChoices.find((s) => s.uuid === this.state.activeSpellUuid) ||
        null
      : null;
    if (context.activeSpell) {
      await this._hydrateChoiceDescription(this.spellChoices, context.activeSpell.uuid);
      context.activeSpell = this.spellChoices.find((s) => s.uuid === context.activeSpell.uuid) || context.activeSpell;
    }
    context.selectedSpells = this.state.selectedSpellUuids
      .map((uuid) => allowedSpellMap.get(uuid) || this.spellChoices.find((s) => s.uuid === uuid))
      .filter(Boolean);
    const spontaneousDocs = castingDocs.filter((d) => ["spontaneous", "invocation"].includes(this._spellcastingModeForClass(d)));
    const preparedDocs = castingDocs.filter((d) => this._spellcastingModeForClass(d) === "prepared");
    const infusionDocs = castingDocs.filter((d) => this._spellcastingModeForClass(d) === "infusion");
    context.isSpontaneousCaster = spontaneousDocs.length > 0;
    context.isPreparedCaster = preparedDocs.length > 0;
    context.knowsAllClassSpells = activeCastingDocs.some((doc) => doc?.system?.spellcasting?.knowsAllSpells === true);
    context.isInfusionCaster = infusionDocs.length > 0;
    context.infusionOnly = infusionDocs.length > 0 && preparedDocs.length === 0 && spontaneousDocs.length === 0;
    context.infusionUses = [];
    if (infusionDocs.length) {
      const infusionDoc = infusionDocs[0];
      const infusionLevel = this._getLevelForClassUuid(infusionDoc?.uuid, allowGestalt) || 1;
      context.infusionUses = artificerInfusionUseSummary(infusionLevel, context.finalAbilities?.int || 10);
    }
    this.state.infusionOnly = context.infusionOnly;
    if (context.infusionOnly) this.state.selectedSpellUuids = [];
    context.spellPickCap = spontaneousDocs.reduce((sum, classDoc) => {
      const level = this._castingLevelFor(classDoc, allowGestalt);
      return sum + this._spellPickCapForClass(classDoc, level || 0);
    }, 0);
    context.spellPickCapsByLevel = spontaneousDocs.reduce((acc, classDoc) => {
      const level = this._castingLevelFor(classDoc, allowGestalt);
      const caps = this._spellPickCapsByLevelForClass(classDoc, level || 0);
      for (const [lvl, n] of Object.entries(caps)) acc[lvl] = (acc[lvl] || 0) + (Number(n) || 0);
      return acc;
    }, {});
    context.isManifester = spontaneousDocs.some((d) => isManifester(d));
    context.manifesterOnly = context.isManifester && spontaneousDocs.every((d) => isManifester(d));
    this.state.spellPickCapsByLevel = context.spellPickCapsByLevel;
    this.state.spellPickCap = context.spellPickCap;
    this.state.isSpontaneousOnly = spontaneousDocs.length > 0 && preparedDocs.length === 0;
    context.spellPickCount = this.state.selectedSpellUuids.length;
    context.spellPickCountByLevel = this._selectedSpellCountsByLevel();
    for (const lvl of Object.keys(context.spellPickCapsByLevel)) {
      if (context.spellPickCountByLevel[lvl] === undefined) context.spellPickCountByLevel[lvl] = 0;
    }

    if (onSpellStep && this.state.activeManeuverUuid) {
      await this._hydrateChoiceDescription(this.maneuverChoices, this.state.activeManeuverUuid);
    }
    this._applyManeuverPickerContext(context, chosenClasses, allowGestalt, onSpellStep);

    context.wizardSummaryChips = this._buildWizardSummaryChips(context, allowGestalt);

    return context;
  }

  _martialAdeptRows(chosenClasses = []) {
    const rows = [];
    for (const entry of chosenClasses || []) {
      const cls = this.classChoices.find((choice) => choice.uuid === entry.uuid);
      const kind = specialClassKind(cls?.name);
      if (kind !== "crusader" && kind !== "swordsage" && kind !== "warblade") continue;
      rows.push({ kind, name: cls.name, level: entry.level, uuid: entry.uuid });
    }
    return rows;
  }

  async _loadManeuverChoices() {
    if (this.maneuverChoices.length) return;
    this.maneuverChoices = await loadMartialManeuverChoices();
  }

  _applyManeuverPickerContext(context, chosenClasses, allowGestalt, onSpellStep) {
    const adeptRows = this._martialAdeptRows(chosenClasses);
    context.showManeuverPicker = adeptRows.length > 0;
    context.maneuverOnly = context.showManeuverPicker && !(context.spellPickCap > 0 || context.isPreparedCaster || context.isInfusionCaster || context.knowsAllClassSpells);
    context.spellStepLabel = context.maneuverOnly ? "Maneuvers" : (context.infusionOnly ? "Infusions" : context.manifesterOnly && !context.isPreparedCaster ? "Powers" : "Spells");
    if (!context.showManeuverPicker) {
      context.availableManeuvers = [];
      context.selectedManeuvers = [];
      return;
    }
    const picker = annotateManeuverChoices(this.maneuverChoices, {
      adeptRows,
      selectedUuids: this.state.selectedManeuverUuids || [],
      search: this.state.maneuverSearch,
      disciplineFilter: this.state.maneuverDisciplineFilter,
      levelFilter: this.state.maneuverLevelFilter,
      gmOverride: this._gmOverrideActive(),
    });
    Object.assign(context, picker);
    const active = (this.maneuverChoices || []).find((row) => row.uuid === this.state.activeManeuverUuid) || null;
    context.activeManeuver = active
      ? { ...active, ...(picker.availableManeuvers.find((row) => row.uuid === active.uuid) || {}) }
      : null;
    if (onSpellStep && context.activeManeuver && !context.activeManeuver.description) {
      // Description is filled after getData returns; hydrate below in the caller if needed.
    }
  }

  _buildWizardSummaryChips(context, allowGestalt) {
    const name = (this.state.basics.name || "").trim() || "—";
    const gender = context.genderChoices?.find((g) => g.selected)?.label || "—";
    const race = this._getActiveRaceDef().label || "—";
    const align = CTSDND35.alignments[this.state.basics.alignment] || "—";
    const isLevel0 = this.state.level0Mode === true;
    const chosen = context.selectedClassesList || [];
    const primary = isLevel0
      ? "Commoner 0"
      : allowGestalt
        ? (this.state.classes.primary && context.primaryClassLabel && context.primaryClassLabel !== "Class"
            ? context.primaryClassLabel
            : "—")
        : (chosen.length
            ? chosen.map((c) => `${c.name} ${c.level}`).join(" / ")
            : "—");
    const method = this.state.abilityMethod || "array";
    const chips = [
      {
        label: "Abilities",
        value: isLevel0
          ? `Pt Buy (${context.pointBuyRemaining})`
          : method === "pointbuy" ? "Point buy" : method === "roll" ? "Roll" : method === "grid6x6" ? "6×6 Grid" : "Array",
        step: 5
      },
      { label: "Name", value: name, step: 1 },
      { label: "Gender", value: gender, step: 1 },
      { label: "Race", value: race, step: 2 },
      { label: "Class", value: primary, step: 3 }
    ];
    if (allowGestalt) {
      const secondary =
        this.state.classes.secondary && context.secondaryClassLabel && context.secondaryClassLabel !== "Secondary"
          ? context.secondaryClassLabel
          : "—";
      chips.push({ label: "2nd", value: secondary, step: 3 });
    }
    if (context.showDomainStep) {
      chips.push({
        label: "Domains",
        value: `${context.selectedDomainCount || 0}/${context.domainAllowance || 0}`,
        step: WIZARD_DOMAIN_STEP
      });
    }
    chips.push({ label: "Align", value: align, step: 4 });
    const tplList = context.selectedTemplates || [];
    chips.push({
      label: "Templates",
      value: tplList.length === 0 ? "—" : tplList.length === 1 ? tplList[0].name : `${tplList.length} selected`,
      step: 6
    });
    const skPri = context.skillBudget?.primary;
    const skRem = context.skillBudget?.primaryRemaining;
    chips.push({
      label: "Skills",
      value: skPri != null ? `${skRem}/${skPri}` : "—",
      step: 7
    });
    const savedFeats = !this._hydratedFromActor ? this.actor.items.filter((i) => i.type === "feat") : null;
    const featTaken = savedFeats ? savedFeats.filter((i) => !isFlawItem(i)).length : this.state.selectedFeatUuids.length;
    const featCap = context.featSlots ?? 0;
    const flawTaken = savedFeats ? savedFeats.length - featTaken : this.state.selectedFlawUuids.length;
    const featSummary = featCap ? `${featTaken}/${featCap}` : `${featTaken}`;
    chips.push({
      label: "Feats",
      value: flawTaken > 0 ? `${featSummary} · ${flawTaken}F` : featSummary,
      step: 8
    });
    const spellTaken = this._hydratedFromActor ? this.state.selectedSpellUuids.length
      : this.actor.items.filter((i) => i.type === "spell").length;
    const spellCap = context.spellPickCap ?? 0;
    chips.push({
      label: context.spellStepLabel || (context.infusionOnly ? "Infusions" : "Spells"),
      value: context.maneuverOnly
        ? `${(this.state.selectedManeuverUuids || []).length}`
        : context.infusionOnly ? "All" : spellCap > 0 ? `${spellTaken}/${spellCap}` : spellTaken ? `${spellTaken}` : "—",
      step: 9
    });
    const bought = (this.state.startingPurchases || []).reduce((sum, line) => sum + (Number(line.qty) || 0), 0);
    const remainLabel = context.startingEquipment?.remainingLabel || context.startingGold?.gpLabel || "—";
    chips.push({
      label: "Equipment",
      value: bought ? `${bought} · ${remainLabel}` : remainLabel,
      step: 10
    });
    return chips;
  }

  _startingGoldClassStubs(chosenClasses, isLevel0 = false) {
    if (isLevel0) return [{ name: "Commoner", system: { startingGold: "", variantOf: "" } }];
    return (chosenClasses || [])
      .map((entry) => this.classChoices.find((c) => c.uuid === entry.uuid))
      .filter(Boolean)
      .map((c) => ({ name: c.name, system: { startingGold: c.startingGold, variantOf: c.variantOf } }));
  }

  _startingGoldContext({ isLevel0 = false, chosenClasses = [], totalLevel = 1 } = {}) {
    const chosenClassStubs = this._startingGoldClassStubs(chosenClasses, isLevel0);
    const goldSpec = resolveStartingGoldSpecForClasses(chosenClassStubs, { isLevel0 });
    const goldState = this.state.startingGold || { mode: "average", rolledGp: null, customGp: 0 };
    const effectiveMode = goldState.mode === "wbl" && totalLevel < 2 ? "average" : (goldState.mode || "average");
    const goldResult = computeStartingGold({
      mode: effectiveMode,
      classes: chosenClassStubs,
      totalLevel: isLevel0 ? 0 : (totalLevel || 1),
      rolledGp: goldState.rolledGp,
      customGp: goldState.customGp,
      isLevel0
    });
    return {
      mode: effectiveMode,
      formula: goldSpec.formula,
      formulaDisplay: goldSpec.formula.replace(/\*/g, " × "),
      sourceClass: chosenClassStubs[0]?.name || "Default",
      averageGp: goldSpec.average,
      maxGp: goldSpec.max,
      gp: goldResult.gp,
      gpLabel: effectiveMode === "none" ? "Keep existing" : `${formatGp(goldResult.gp)} gp`,
      rolledGp: goldState.rolledGp,
      hasRoll: goldState.rolledGp !== null && goldState.rolledGp !== undefined,
      customGp: Number(goldState.customGp) || 0,
      showWbl: !isLevel0 && totalLevel >= 2
    };
  }

  _wizardBudgetCp(startingGold) {
    if (startingGold?.mode === "none") return walletToCp(this.actor?.system?.currency);
    if (startingGold?.mode === "roll" && !startingGold.hasRoll) return 0;
    return gpToCp(startingGold?.gp);
  }

  _equipmentCatalogMap() {
    return new Map((this.equipmentChoices || []).map((item) => [item.uuid, item]));
  }

  _characterGearSize() {
    const raceDef = this._getActiveRaceDef();
    const size = this.state.basics.race === "custom"
      ? (this.state.basics.size || this.state.customRace?.size || raceDef.size || "med")
      : (raceDef.size || this.state.basics.size || "med");
    return canonicalWeaponSize(size) || "med";
  }

  _shopGearSize() {
    return purchaseSize(this.state.equipmentSize) || this._characterGearSize();
  }

  async _populateEquipmentContext(context, startingGold) {
    const catalog = this._equipmentCatalogMap();
    const purchases = Array.isArray(this.state.startingPurchases) ? this.state.startingPurchases : [];
    const budgetCp = this._wizardBudgetCp(startingGold);
    const budget = remainingBudgetCp(budgetCp, purchases, catalog);
    const remainingGp = Math.max(0, budget.remainingCp) / 100;
    const spentGp = budget.spentCp / 100;
    const shopSize = this._shopGearSize();
    const sizedCatalog = [];
    const seenGear = new Map();
    const catalogSizeOf = (item) => canonicalWeaponSize(item?.weaponSize || item?.itemSize || item?.damageSize || "med") || "med";
    for (const item of this.equipmentChoices || []) {
      if (!isSizedStartingGear(item)) {
        sizedCatalog.push(item);
        continue;
      }
      const key = `${item.type}:${unsizedGearName(item.name).toLowerCase()}`;
      const sized = sizeStartingGear(item, shopSize);
      const previousIndex = seenGear.get(key);
      if (previousIndex === undefined) {
        seenGear.set(key, sizedCatalog.length);
        sizedCatalog.push(sized);
        continue;
      }
      const previousItem = catalog.get(sizedCatalog[previousIndex].uuid);
      const previousSize = catalogSizeOf(previousItem);
      const nextSize = catalogSizeOf(item);
      const previousScore = previousSize === shopSize ? 2 : previousSize === "med" ? 1 : 0;
      const nextScore = nextSize === shopSize ? 2 : nextSize === "med" ? 1 : 0;
      if (nextScore > previousScore) sizedCatalog[previousIndex] = sized;
    }
    const list = organizeStartingGear(sizedCatalog, {
      remainingCp: Math.max(0, budget.remainingCp),
      search: this.state.equipmentSearch,
      typeFilter: this.state.equipmentTypeFilter,
      sort: this.state.equipmentSort
    }).map((item) => ({
      ...item,
      gearSize: item.gearSize || "",
      priceLabel: `${formatGp(item.price)} gp`,
      maxQty: maxAffordableQty(item, Math.max(0, budget.remainingCp))
    }));
    const activeSize = purchaseSize(this.state.activeEquipmentSize) || shopSize;
    let active = null;
    if (this.state.activeEquipmentUuid) {
      const listed = list.find((item) => item.uuid === this.state.activeEquipmentUuid);
      if (listed && (!purchaseSize(this.state.activeEquipmentSize) || activeSize === shopSize || !isSizedStartingGear(listed))) {
        active = listed;
      } else {
        const catalogItem = catalog.get(this.state.activeEquipmentUuid);
        if (catalogItem) {
          const sized = isSizedStartingGear(catalogItem) ? sizeStartingGear(catalogItem, activeSize) : catalogItem;
          active = {
            ...sized,
            gearSize: sized.gearSize || "",
            priceLabel: `${formatGp(sized.price)} gp`,
            maxQty: maxAffordableQty(sized, Math.max(0, budget.remainingCp))
          };
        }
      }
    }
    if (!active) {
      this.state.activeEquipmentUuid = list[0]?.uuid || "";
      this.state.activeEquipmentSize = list[0]?.gearSize || "";
      active = list[0] || null;
    }
    if (active?.uuid) {
      await this._hydrateChoiceDescription(this.equipmentChoices, active.uuid);
      const hydrated = this.equipmentChoices.find((item) => item.uuid === active.uuid);
      if (hydrated?.description) active = { ...active, description: hydrated.description };
    }
    const buyQty = clampPurchaseQty(this.state.equipmentBuyQty) || 1;
    const maxQty = active ? maxAffordableQty(active, Math.max(0, budget.remainingCp)) : 0;
    const safeBuyQty = maxQty > 0 ? Math.min(buyQty, maxQty) : 1;
    this.state.equipmentBuyQty = safeBuyQty;
    context.startingEquipment = {
      remainingCp: budget.remainingCp,
      remainingGp,
      remainingLabel: `${formatGp(remainingGp)} gp`,
      spentGp,
      spentLabel: `${formatGp(spentGp)} gp`,
      budgetGp: budgetCp / 100,
      budgetLabel: `${formatGp(budgetCp / 100)} gp`,
      overspent: budget.overspent,
      needsRoll: startingGold?.mode === "roll" && !startingGold.hasRoll,
      canShop: !budget.overspent && budget.remainingCp > 0 && !(startingGold?.mode === "roll" && !startingGold.hasRoll),
      list,
      active,
      shopSize,
      shopSizeLabel: CTSDND35.sizes[shopSize] || shopSize,
      sizeChoices: Object.entries(CTSDND35.sizes).map(([key, label]) => ({
        key,
        label,
        selected: key === shopSize
      })),
      buyQty: safeBuyQty,
      maxQty,
      canBuy: Boolean(active && canAffordGear(active, Math.max(0, budget.remainingCp), safeBuyQty)),
      cart: purchases.map((line) => {
        const item = catalog.get(line.uuid);
        const sized = item && line.size ? sizeStartingGear(item, line.size) : item;
        const qty = clampPurchaseQty(line.qty) || 1;
        const unit = sized ? Number(sized.price) || 0 : 0;
        return {
          uuid: line.uuid,
          size: purchaseSize(line.size),
          name: sized?.name || item?.name || "Unknown item",
          img: item?.img || "icons/svg/item-bag.svg",
          qty,
          priceLabel: `${formatGp(unit)} gp`,
          lineLabel: `${formatGp(unit * qty)} gp`
        };
      }),
      typeFilters: [
        { key: "all", label: "All" },
        { key: "weapon", label: "Weapons" },
        { key: "armor", label: "Armor" },
        { key: "equipment", label: "Gear" },
        { key: "consumable", label: "Consumables" }
      ]
    };
    context.equipmentSearch = this.state.equipmentSearch || "";
    context.equipmentTypeFilter = this.state.equipmentTypeFilter || "all";
    context.equipmentSort = this.state.equipmentSort || "name";
  }

  _initSkillRanks() {
    const skills = {};
    for (const key of Object.keys(characterSkillCatalog())) {
      skills[key] = 0;
    }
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
      { key: created.key, parent: parentKey, specialty: created.data.specialty, label: `${CTSDND35.skills[parentKey].label} (${created.data.specialty})` },
    ];
    this.state.skillRanks.primary[created.key] = 0;
    this.state.skillRanks.secondary[created.key] = 0;
    this.render();
  }

  _removeSkillSpecialty(skillKey) {
    this.state.skillSpecialties = (this.state.skillSpecialties || []).filter((spec) => spec.key !== skillKey);
    delete this.state.skillRanks.primary[skillKey];
    delete this.state.skillRanks.secondary[skillKey];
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

  _spellcastingTypeFromChoiceDoc(doc) {
    const kind = specialClassKind(doc?.name);
    if (kind === "warlock" || kind === "dragonfire") return "invocation";
    if (kind === "artificer") return "infusion";
    if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") return "incarnum";
    return String(doc?.system?.spellcasting?.type || "none");
  }

  _mapClassChoiceDoc(doc) {
    const variant = resolveClassVariant(doc);
    const system = doc.system || {};
    return {
      uuid: doc.uuid,
      name: doc.name,
      source: formatSourceLabel(system.source, { uuid: doc.uuid }),
      rawSource: system.source || "",
      classType: system.classType || "",
      isVariant: variant.isVariant,
      variantOf: variant.variantOf,
      startingGold: system.startingGold || "",
      domainSlots: getDomainAllowanceForClass({
        name: doc.name,
        variantOf: variant.variantOf,
        system
      }),
      description: this._descriptionText(system.description),
      skillRanksPerLevel: Number(system.skillRanksPerLevel) || 2,
      classSkills: normalizeClassSkillKeys(system.classSkills, characterSkillCatalog()),
      system,
      _fullSystem: false,
      spellcastingType: this._spellcastingTypeFromChoiceDoc(doc),
      requirements: normalizeClassRequirements(system.requirements)
    };
  }

  _classUuidsNeedingFullSystem(allowGestalt = !this.state.level0Mode && game.settings.get("cts-dnd-35", "enableGestalt")) {
    const uuids = new Set();
    for (const entry of this._getChosenClasses(allowGestalt)) {
      if (entry?.uuid) uuids.add(entry.uuid);
    }
    if (this.state.activeClassUuid) uuids.add(this.state.activeClassUuid);
    if (this.state.classes?.primary) uuids.add(this.state.classes.primary);
    if (this.state.classes?.secondary) uuids.add(this.state.classes.secondary);
    if (this.state.level0Mode) {
      const commoner = this._findCommonerClassChoice();
      if (commoner?.uuid) uuids.add(commoner.uuid);
    }
    return [...uuids];
  }

  async _ensureHydratedClassSystems(uuids = []) {
    const want = [...new Set((uuids || []).filter(Boolean))];
    if (!want.length) return;
    await Promise.all(want.map(async (uuid) => {
      const choice = this.classChoices.find((c) => c.uuid === uuid);
      if (!choice || choice._fullSystem) return;
      const actorItem = this.actor.items.find(
        (i) => i.type === "class" && String(i.name || "").toLowerCase() === String(choice.name || "").toLowerCase()
      );
      let system = null;
      if (actorItem?.system) {
        system = foundry.utils.deepClone(actorItem.system);
        choice.flags = actorItem.flags;
      } else {
        const doc = await fromUuid(uuid);
        if (doc?.system) system = foundry.utils.deepClone(doc.system);
        choice.flags = doc?.flags;
      }
      if (!system) {
        choice._fullSystem = true;
        return;
      }
      hydrateClassSystem(choice.name, system);
      choice.system = system;
      choice._fullSystem = true;
      const variant = resolveClassVariant({ ...choice, system, description: choice.description || system.description });
      if (variant.variantOf) {
        choice.isVariant = true;
        choice.variantOf = variant.variantOf;
      }
      choice.domainSlots = getDomainAllowanceForClass({
        name: choice.name,
        variantOf: choice.variantOf,
        system
      });
      choice.skillRanksPerLevel = Number(system.skillRanksPerLevel) || choice.skillRanksPerLevel || 2;
      choice.classSkills = normalizeClassSkillKeys(system.classSkills, characterSkillCatalog());
      choice.spellcastingType = system.spellcasting?.type || choice.spellcastingType || "none";
      choice.startingGold = system.startingGold || choice.startingGold || "";
      choice.requirements = normalizeClassRequirements(system.requirements);
      if (!choice.description) choice.description = this._descriptionText(system.description);
      this.classSkillMap[uuid] = choice.classSkills;
    }));
  }

  async _loadFeatChoices() {
    if (this.featChoices.length || this.flawChoices.length) return;
    const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "feat",
      preferredIds: ["cts-dnd-35.srd-feats"],
      fields: WIZARD_FEAT_INDEX_FIELDS
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "feat");
    const docs = mergeChoiceListsWithWorld(packDocs, worldDocs);
    const mapped = docs
      .map((doc) => ({
        uuid: doc.uuid,
        name: doc.name,
        source: formatSourceLabel(doc.system?.source, { uuid: doc.uuid }),
        rawSource: doc.system?.source || "",
        type: "feat",
        featType: doc.system?.featType || "General",
        description: this._descriptionText(doc.system?.description),
        prerequisites: doc.system?.prerequisites || ""
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.flawChoices = mapped.filter((entry) => isFlawType(entry.featType));
    this.featChoices = mapped.filter((entry) => !isFlawType(entry.featType));
    const catalogFlawKeys = new Set(this.flawChoices.map((entry) => normalizeFlawName(entry.name)).filter(Boolean));
    for (const item of this.actor?.items ?? []) {
      if (!isFlawItem(item)) continue;
      const key = normalizeFlawName(item.name);
      if (!key || catalogFlawKeys.has(key)) continue;
      catalogFlawKeys.add(key);
      this.flawChoices.push({
        uuid: item.uuid,
        name: item.name,
        source: formatSourceLabel(item.system?.source, { uuid: item.uuid }),
        rawSource: item.system?.source || "",
        type: "feat",
        featType: item.system?.featType || "flaw",
        description: this._descriptionText(item.system?.description),
        prerequisites: item.system?.prerequisites || ""
      });
    }
    this.flawChoices.sort((a, b) => a.name.localeCompare(b.name));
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
      .map((doc) => this._mapClassChoiceDoc(doc))
      .sort((a, b) => a.name.localeCompare(b.name));

    this.classSkillMap = Object.fromEntries(this.classChoices.map((c) => [c.uuid, c.classSkills]));
  }

  async _loadTemplateChoices() {
    if (this._templatesLoaded) return;
    this._templatesLoaded = true;
    const packDocs = await getCompendiumItemChoiceDocs(game.packs, {
      itemType: "template",
      preferredIds: ["cts-dnd-35.srd-templates"],
      fields: WIZARD_TEMPLATE_INDEX_FIELDS
    });
    const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === "template");
    const docs = mergeChoiceListsWithWorld(packDocs, worldDocs);
    this.templateChoices = docs
      .map((doc) => this._mapTemplateChoiceDoc(doc))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  _mapTemplateChoiceDoc(doc, { hydrated = false } = {}) {
    const sys = normalizeTemplateSystem(doc.system);
    const worldHydrated = hydrated || Boolean(this._descriptionText(sys.description || doc.system?.description) || doc.system?.abilities);
    return {
      uuid: doc.uuid,
      name: doc.name,
      img: doc.img || "",
      source: formatSourceLabel(sys.source || doc.system?.source, { uuid: doc.uuid }),
      kind: sys.templateKind,
      kindLabel: TEMPLATE_KINDS[sys.templateKind] || "Inherited",
      levelAdjustment: sys.levelAdjustment || "",
      crAdjustment: sys.crAdjustment || (sys.crDelta ? `${sys.crDelta > 0 ? "+" : ""}${sys.crDelta}` : ""),
      badges: worldHydrated ? formatTemplateSummary(sys, { hd: 1 }) : [],
      description: worldHydrated ? this._descriptionText(sys.description || doc.system?.description) : "",
      system: sys,
      hydrated: worldHydrated
    };
  }

  async _hydrateTemplateChoice(uuid) {
    const choice = this.templateChoices.find((row) => row.uuid === uuid);
    if (!choice || choice.hydrated) return choice || null;
    try {
      const doc = await fromUuid(uuid);
      if (doc) Object.assign(choice, this._mapTemplateChoiceDoc(doc, { hydrated: true }));
      else choice.hydrated = true;
    } catch {
      choice.hydrated = true;
    }
    return choice;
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
    const mapped = domainChoiceFromDocument(doc, characterSkillCatalog());
    return {
      ...mapped,
      source: formatSourceLabel(mapped.source, { uuid: mapped.uuid }),
      bonusSkillsLabel: (mapped.bonusClassSkills || [])
        .map((k) => characterSkillCatalog()[k]?.label || k)
        .join(", "),
      domainSpellRows: Object.entries(mapped.domainSpells || {})
        .map(([level, name]) => ({ level, name }))
        .sort((a, b) => Number(a.level) - Number(b.level))
    };
  }

  async _hydrateDomainChoice(uuid) {
    const choice = this.domainChoices.find((row) => row.uuid === uuid);
    if (!choice) return null;
    await hydrateDomainChoice(choice, characterSkillCatalog());
    choice.bonusSkillsLabel = (choice.bonusClassSkills || [])
      .map((k) => characterSkillCatalog()[k]?.label || k)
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

  _sacrificedDomainRows() {
    return (this.state.sacrificedDomains || []).map((entry) => {
      const uuid = String(entry?.uuid || "");
      const name = String(entry?.name || "").trim();
      const match = this.domainChoices.find((d) => d.uuid === uuid)
        || this.domainChoices.find((d) => d.name.toLowerCase() === name.toLowerCase());
      return {
        uuid: match?.uuid || uuid,
        name: match?.name || name,
        canRestore: true
      };
    }).filter((row) => row.name);
  }

  _filledDomainSlots() {
    return filledDomainSlots({
      selectedCount: (this.state.selectedDomainUuids || []).length,
      sacrificedCount: (this.state.sacrificedDomains || []).length
    });
  }

  _addSelectedDomain(uuid) {
    if (!uuid) return;
    const allowance = this._getDomainAllowance().total;
    const current = this.state.selectedDomainUuids || [];
    const sacrificed = this.state.sacrificedDomains || [];
    if (current.includes(uuid) || sacrificed.some((d) => d.uuid === uuid)) return;
    if (allowance > 0 && this._filledDomainSlots() >= allowance) return;
    this.state.selectedDomainUuids = [...current, uuid];
    this.state.activeDomainUuid = uuid;
    this.render();
  }

  _sacrificeActiveDomain(uuid) {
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
    if (!kept && this._filledDomainSlots() >= allowance) return;
    this.state.selectedDomainUuids = selected.filter((id) => id !== uuid);
    this.state.sacrificedDomains = [...(this.state.sacrificedDomains || []), { uuid: dom.uuid, name: dom.name }];
    this.state.activeDomainUuid = uuid;
    this.render();
  }

  _restoreSacrificedDomain(uuid, name = "") {
    const key = String(name || "").trim().toLowerCase();
    this.state.sacrificedDomains = (this.state.sacrificedDomains || []).filter((d) => {
      if (uuid && d.uuid === uuid) return false;
      if (key && String(d.name || "").trim().toLowerCase() === key) return false;
      return true;
    });
    this.render();
  }

  _goToWizardStep(step) {
    let next = Number(step);
    if (!Number.isFinite(next)) next = 5;
    next = Math.min(WIZARD_DOMAIN_STEP, Math.max(1, next));
    if (next === WIZARD_DOMAIN_STEP && this._getDomainAllowance().total <= 0) next = 3;
    this.state.step = next;
    this.render();
  }

  _getDomainAllowance(allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    if (this.state.level0Mode) return { total: 0, bonusDomains: [] };
    const chosen = this._getChosenClasses(allowGestalt);
    return sumDomainAllowance(chosen.map((entry) => {
      const cls = this.classChoices.find((c) => c.uuid === entry.uuid);
      if (!cls) return null;
      return {
        name: cls.name,
        level: entry.level,
        variantOf: cls.variantOf,
        domainSlots: cls.domainSlots,
        system: cls.system
      };
    }).filter(Boolean));
  }

  async _revertWizardGear(snapshot) {
    const gear = Array.isArray(snapshot?.gear) ? snapshot.gear : [];
    if (!gear.length) {
      await this.actor.unsetFlag("cts-dnd-35", "classStartingGear");
      return;
    }
    const deletes = [];
    for (const row of gear) {
      const byId = row?.id ? this.actor.items.get(row.id) : null;
      const item = byId || this.actor.items.find((entry) =>
        entry.type === row?.type && String(entry.name || "").trim().toLowerCase() === String(row?.name || "").trim().toLowerCase()
      );
      if (!item) continue;
      if (row.created) {
        deletes.push(item.id);
        continue;
      }
      const previousQty = Math.max(0, Math.floor(Number(row.previousQty) || 0));
      if (previousQty <= 0) deletes.push(item.id);
      else await item.update({ "system.quantity": previousQty });
    }
    if (deletes.length) await this.actor.deleteEmbeddedDocuments("Item", [...new Set(deletes)]);
    await this.actor.unsetFlag("cts-dnd-35", "classStartingGear");
  }

  async _removeDeselectedWizardItems({ isLevel0 = false, chosenClasses = [] } = {}) {
    await this._loadFeatChoices();
    await this._loadSpellChoices();
    const chosenNames = new Set();
    if (isLevel0) chosenNames.add("commoner");
    for (const cls of chosenClasses) {
      const choice = this.classChoices.find((c) => c.uuid === cls.uuid);
      const name = String(choice?.name || "").trim().toLowerCase();
      if (name) chosenNames.add(name);
    }
    const keepFeatNames = new Set();
    for (const [index, uuid] of (this.state.selectedFeatUuids || []).entries()) {
      const hit = this.featChoices.find((f) => f.uuid === uuid);
      if (!hit?.name) continue;
      keepFeatNames.add(hit.name.toLowerCase());
      keepFeatNames.add(featDisplayName(hit.name, this.state.selectedFeatChoices?.[index] || "").toLowerCase());
    }
    for (const uuid of this.state.selectedFlawUuids || []) {
      const hit = this.flawChoices.find((f) => f.uuid === uuid);
      if (!hit?.name) continue;
      keepFeatNames.add(hit.name.toLowerCase());
      keepFeatNames.add(normalizeFlawName(hit.name));
    }
    const catalogFeatNames = new Set(
      [...this.featChoices, ...this.flawChoices].flatMap((f) => {
        const name = String(f.name || "").trim().toLowerCase();
        const flawKey = isFlawType(f.featType) ? normalizeFlawName(f.name) : "";
        return [name, flawKey].filter(Boolean);
      })
    );
    const keepDomainNames = new Set();
    if (!isLevel0) {
      await this._loadDomainChoices();
      for (const uuid of this.state.selectedDomainUuids || []) {
        const hit = this.domainChoices.find((d) => d.uuid === uuid);
        if (hit?.name) keepDomainNames.add(hit.name.toLowerCase());
      }
    }
    const keepSpellNames = new Set();
    for (const uuid of this.state.selectedSpellUuids || []) {
      const hit = this.spellChoices.find((s) => s.uuid === uuid);
      if (hit?.name) keepSpellNames.add(hit.name.toLowerCase());
    }
    const catalogSpellNames = new Set(this.spellChoices.map((s) => String(s.name || "").trim().toLowerCase()).filter(Boolean));
    const keepTemplateNames = new Set();
    if ((this.state.selectedTemplateUuids || []).length || this.actor.items.some((i) => i.type === "template")) {
      await this._loadTemplateChoices();
      for (const uuid of this.state.selectedTemplateUuids || []) {
        const hit = this.templateChoices.find((t) => t.uuid === uuid);
        if (hit?.name) keepTemplateNames.add(hit.name.toLowerCase());
      }
    }
    const chosenClassDocs = chosenClasses
      .map((cls) => this.classChoices.find((c) => c.uuid === cls.uuid))
      .filter(Boolean);
    const keepsArtificer = chosenClassDocs.some((cls) => specialClassKind(cls.name) === "artificer");
    const keepsInvocations = chosenClassDocs.some((cls) => {
      const kind = specialClassKind(cls.name);
      return kind === "warlock" || kind === "dragonfire";
    });

    const wantedCopies = new Map();
    for (const uuid of this.state.selectedFeatUuids || []) {
      const key = String(this.featChoices.find((f) => f.uuid === uuid)?.name || "").trim().toLowerCase();
      if (key) wantedCopies.set(key, (wantedCopies.get(key) || 0) + 1);
    }
    const deletes = [];
    for (const item of this.actor.items) {
      const nameKey = String(item.name || "").trim().toLowerCase();
      if (item.type === "class" && !chosenNames.has(nameKey)) {
        deletes.push(item.id);
        continue;
      }
      if (item.type === "feature" && String(item.system?.featureType || "") === "class") {
        const source = String(item.system?.classSource || "").trim().toLowerCase();
        if (source && !chosenNames.has(source)) deletes.push(item.id);
        continue;
      }
      if (item.type === "feat") {
        const baseKey = baseFeatName(item.name).toLowerCase();
        const flawKey = isFlawItem(item) ? normalizeFlawName(item.name) : "";
        const inCatalog = catalogFeatNames.has(nameKey) || catalogFeatNames.has(baseKey) || (flawKey && catalogFeatNames.has(flawKey));
        const kept = keepFeatNames.has(nameKey) || keepFeatNames.has(baseKey) || (flawKey && keepFeatNames.has(flawKey));
        if (inCatalog && !kept) {
          deletes.push(item.id);
          continue;
        }
        if (wantedCopies.has(nameKey) && canAddFeatCopy(item)) {
          const left = wantedCopies.get(nameKey);
          wantedCopies.set(nameKey, left - 1);
          if (left <= 0) {
            deletes.push(item.id);
            continue;
          }
        }
      }
      if (isDomainItem(item) && !keepDomainNames.has(nameKey)) {
        deletes.push(item.id);
        continue;
      }
      const school = String(item.system?.school || "").trim().toLowerCase();
      const caster = String(item.system?.casterClass || "").trim().toLowerCase();
      const infusion = item.type === "spell" && (school === "infusion" || caster === "artificer");
      const invocation = item.type === "spell" && (school === "invocation" || caster === "warlock" || caster === "dragonfire adept");
      if (infusion && !keepsArtificer) {
        deletes.push(item.id);
        continue;
      }
      if (invocation && !keepsInvocations) {
        deletes.push(item.id);
        continue;
      }
      if ((item.type === "spell" || item.type === "feature") && catalogSpellNames.has(nameKey) && !keepSpellNames.has(nameKey) && !infusion) {
        deletes.push(item.id);
      }
    }
    if (deletes.length) await this.actor.deleteEmbeddedDocuments("Item", [...new Set(deletes)]);

    for (const tpl of this.actor.items.filter((item) => item.type === "template")) {
      const key = String(tpl.name || "").trim().toLowerCase();
      if (keepTemplateNames.has(key)) continue;
      await revertTemplateFromActor(this.actor, tpl);
      await tpl.delete();
    }
  }

  async _applyStartingPurchases() {
    const creates = [];
    const gear = [];
    for (const line of this.state.startingPurchases || []) {
      const qty = clampPurchaseQty(line.qty);
      if (!line?.uuid || !qty) continue;
      let data = null;
      if (isGeneratedWeaponUuid(line.uuid)) {
        const key = generatedWeaponKey(line.uuid);
        const row = (this.equipmentChoices || []).find((entry) => entry.uuid === line.uuid);
        data = buildClassWeaponItem({
          name: row?.name || key,
          key,
          masterwork: row?.masterwork === true,
          equivalent: row?.equivalent || "",
        }, this._weaponCatalogDocs || []);
      } else {
        const doc = await fromUuid(line.uuid);
        if (!doc || !STARTING_GEAR_TYPES.includes(doc.type)) continue;
        data = doc.toObject();
      }
      if (!data || !STARTING_GEAR_TYPES.includes(data.type)) continue;
      data.system = data.system || {};
      if (data.type === "weapon" && !weaponDamageFormula(data.system)) {
        const catalogRow = this.equipmentChoices.find((entry) => entry.uuid === line.uuid);
        if (catalogRow?.damageFormula) {
          data.system.damageFormula = catalogRow.damageFormula;
          data.system.damageSize = catalogRow.damageSize || catalogRow.weaponSize || "med";
          data.system.weaponSize = data.system.weaponSize || catalogRow.weaponSize || "med";
          if (!Number(data.system.weight) && catalogRow.weight) data.system.weight = catalogRow.weight;
          if (catalogRow.damageType) data.system.damageType = catalogRow.damageType;
        } else {
          const match = await findBaseWeapon(data.name, { excludeUuid: line.uuid });
          if (match) {
            data.system.damageFormula = weaponDamageFormula(match.system);
            data.system.damageSize = match.system?.damageSize || match.system?.weaponSize || "med";
            data.system.weaponSize = data.system.weaponSize || match.system?.weaponSize || "med";
            if (!Number(data.system.weight) && match.system?.weight) data.system.weight = match.system.weight;
            if (match.system?.damageType) data.system.damageType = match.system.damageType;
          }
        }
      }
      if (line.size) applyStartingGearSize(data, line.size);
      const existing = this.actor.items.find((item) =>
        item.type === data.type && String(item.name || "").trim().toLowerCase() === String(data.name || "").trim().toLowerCase()
      );
      if (existing) {
        const currentQty = Math.max(0, Math.floor(Number(existing.system?.quantity) || 1));
        await existing.update({ "system.quantity": currentQty + qty });
        gear.push({
          id: existing.id,
          name: existing.name,
          type: existing.type,
          created: false,
          previousQty: currentQty,
          addedQty: qty
        });
        continue;
      }
      data.system.quantity = qty;
      if ("equipped" in data.system) data.system.equipped = false;
      creates.push(data);
    }
    if (creates.length) {
      const created = await this.actor.createEmbeddedDocuments("Item", creates);
      for (const item of created || []) {
        gear.push({
          id: item.id,
          name: item.name,
          type: item.type,
          created: true,
          previousQty: 0,
          addedQty: Math.max(1, Math.floor(Number(item.system?.quantity) || 1))
        });
      }
    }
    return gear;
  }

  async _loadEquipmentChoices() {
    if (this._equipmentLoaded) return;
    this._equipmentLoaded = true;
    const packGroups = await Promise.all(
      STARTING_GEAR_TYPES.map((itemType) => getCompendiumItemChoiceDocs(game.packs, {
        itemType,
        preferredIds: ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"],
        fields: WIZARD_GEAR_INDEX_FIELDS,
      }))
    );
    const mapped = [];
    const seen = new Set();
    const weaponDonors = new Map();
    for (let i = 0; i < STARTING_GEAR_TYPES.length; i++) {
      const itemType = STARTING_GEAR_TYPES[i];
      const packDocs = packGroups[i] || [];
      const worldDocs = Array.from(game.items ?? []).filter((doc) => doc.type === itemType);
      const docs = mergeChoiceListsWithWorld(packDocs, worldDocs);
      if (itemType === "weapon") {
        for (const doc of docs) {
          const formula = weaponDamageFormula(doc.system);
          if (!formula) continue;
          const key = baseWeaponName(doc.name).toLowerCase();
          if (!key) continue;
          const plainName = String(doc.name || "").trim().toLowerCase() === key;
          const medium = (canonicalWeaponSize(doc.system?.weaponSize || doc.system?.damageSize || "med") || "med") === "med";
          const score = (plainName ? 2 : 0) + (medium ? 1 : 0);
          const previous = weaponDonors.get(key);
          if (previous && previous.score >= score) continue;
          weaponDonors.set(key, {
            score,
            damageFormula: formula,
            damageSize: doc.system?.damageSize || doc.system?.weaponSize || "med",
            weaponSize: doc.system?.weaponSize || "med",
            damageType: doc.system?.damageType || doc.system?.damage?.parts?.[0]?.[1] || "",
            weight: Number(doc.system?.weight) || 0
          });
        }
      }
      for (const doc of docs) {
        const description = this._descriptionText(doc.system?.description);
        let damageFormula = doc.type === "weapon" ? weaponDamageFormula(doc.system) : "";
        let damageSize = doc.system?.damageSize || "";
        let weaponSize = doc.system?.weaponSize || "";
        let damageType = doc.system?.damageType || "";
        let weight = Number(doc.system?.weight) || 0;
        if (doc.type === "weapon" && !damageFormula) {
          const donor = weaponDonors.get(baseWeaponName(doc.name).toLowerCase());
          if (donor) {
            damageFormula = donor.damageFormula;
            damageSize = damageSize || donor.damageSize;
            weaponSize = weaponSize || donor.weaponSize;
            damageType = damageType || donor.damageType;
            if (!weight && donor.weight) weight = donor.weight;
          }
        }
        const row = {
          uuid: doc.uuid,
          name: doc.name,
          type: doc.type,
          typeLabel: STARTING_GEAR_TYPE_LABELS[doc.type] || doc.type,
          img: doc.img || "",
          source: formatSourceLabel(doc.system?.source, { uuid: doc.uuid }),
          price: Number(doc.system?.price) || 0,
          weight,
          equipmentType: doc.system?.equipmentType || "",
          weaponSize,
          damageSize,
          damageFormula,
          damageType,
          itemSize: doc.system?.size || "",
          description
        };
        row.img = row.img || "icons/svg/item-bag.svg";
        if (!isStartingGearItem(row)) continue;
        const key = `${row.type}:${String(row.name || "").trim().toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        mapped.push(row);
      }
    }
    const missingDamage = mapped.filter((row) => row.type === "weapon" && !row.damageFormula).map((row) => row.name);
    const damageCache = await findBaseWeapons(missingDamage);
    for (const row of mapped) {
      if (row.type !== "weapon" || row.damageFormula) continue;
      const match = damageCache.get(baseWeaponName(row.name).toLowerCase());
      if (!match) continue;
      row.damageFormula = weaponDamageFormula(match.system);
      row.damageSize = row.damageSize || match.system?.damageSize || match.system?.weaponSize || "med";
      row.weaponSize = row.weaponSize || match.system?.weaponSize || "med";
      row.damageType = row.damageType || match.system?.damageType || match.system?.damage?.parts?.[0]?.[1] || "";
      if (!row.weight && Number(match.system?.weight)) row.weight = Number(match.system.weight);
    }
    await this._loadClassChoices();
    await this._ensureHydratedClassSystems(this._classUuidsNeedingFullSystem());
    this._weaponCatalogDocs = mapped
      .filter((row) => row.type === "weapon")
      .map((row) => ({
        name: row.name,
        type: "weapon",
        img: row.img,
        system: {
          price: row.price,
          weight: row.weight,
          damageFormula: row.damageFormula,
          damageType: row.damageType,
          weaponSize: row.weaponSize,
          damageSize: row.damageSize,
          description: row.description,
          source: row.source,
        },
      }));
    appendMissingClassWeapons(
      mapped,
      (this.classChoices || []).map((choice) => choice.system?.description || choice.description || ""),
      this._weaponCatalogDocs
    );
    this.equipmentChoices = mapped.sort((a, b) => a.name.localeCompare(b.name));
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

  _addManeuver(uuid) {
    if (!uuid || (this.state.selectedManeuverUuids || []).includes(uuid)) return;
    const choice = this.maneuverChoices.find((row) => row.uuid === uuid);
    if (!choice) return;
    const adeptRows = this._martialAdeptRows(this._getChosenClasses());
    const picker = annotateManeuverChoices(this.maneuverChoices, {
      adeptRows,
      selectedUuids: this.state.selectedManeuverUuids || [],
      gmOverride: this._gmOverrideActive(),
    });
    const annotated = picker.availableManeuvers.find((row) => row.uuid === uuid)
      || { ...choice, available: false, unavailableReason: "Not eligible for the chosen class." };
    if (!annotated.available && !this._gmOverrideActive()) {
      this._warnUnmetRequirement(choice.name, [annotated.unavailableReason || "Not eligible for the chosen class"]);
      return;
    }
    this.state.selectedManeuverUuids = [...(this.state.selectedManeuverUuids || []), uuid];
    this.render();
  }

  _spellClassLevelMap(spell) {
    return spellClassLevelMap(spell);
  }

  _normalizeSpellClassAlias(value) {
    return normalizeSpellClassAlias(value);
  }

  _spellLevelForClass(spell, classDocOrName) {
    return resolveSpellLevelForClass(spell, classDocOrName);
  }

  _maxSpellLevelForClass(classDoc, classLevel) {
    hydrateClassSystem(classDoc?.name, classDoc?.system);
    if (classDoc?.flags && isManifester(classDoc)) return this._castingPlan().byKey[castingKey(classDoc.name)]?.maxSpellLevel ?? -1;
    return maxSpellLevelForClass(classDoc?.system, classLevel, classDoc?.name || "");
  }

  _progressionRules() {
    const saved = this.actor.system?.rules?.progression || {};
    return { ...saved, advance: this.state.advance || saved.advance || {} };
  }

  _chosenClassItems() {
    return this._getChosenClasses().map((entry) => {
      const cls = this.classChoices.find((c) => c.uuid === entry.uuid);
      if (!cls) return null;
      hydrateClassSystem(cls.name, cls.system);
      return { name: cls.name, type: "class", flags: cls.flags, system: { ...(cls.system || {}), level: entry.level } };
    }).filter(Boolean);
  }

  _castingPlan() {
    const sig = JSON.stringify([this._getChosenClasses(), this.state.advance || {}]);
    if (this._castingPlanCache?.sig !== sig) {
      this._castingPlanCache = { sig, plan: planFor(this._chosenClassItems(), {}, this._progressionRules()) };
    }
    return this._castingPlanCache.plan;
  }

  /** Class level plus levels advanced by prestige classes. */
  _castingLevelFor(classDoc, allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    const level = this._getLevelForClassUuid(classDoc?.uuid, allowGestalt);
    if (!level || !classDoc?.name) return level;
    return this._castingPlan().byKey[castingKey(classDoc.name)]?.effectiveLevel ?? level;
  }

  _levelAbilityBudget() {
    if (this.state.level0Mode || this._increasesBakedIn) return 0;
    const allowGestalt = Boolean(game.settings.get("cts-dnd-35", "enableGestalt"));
    if (getHouseRules().classLevelXp && !allowGestalt) {
      return this._getChosenClasses(false).reduce((sum, c) => sum + abilityIncreasesByLevel(c.level), 0);
    }
    return abilityIncreasesByLevel(this._getTotalCharacterLevel(allowGestalt));
  }

  _levelAbilityIncreases() {
    return clampAbilityIncreases(this.state.levelIncreases, this._levelAbilityBudget());
  }

  _racialHitDice() {
    const raceDef = this._getActiveRaceDef();
    const hd = Math.max(0, Math.floor(Number(raceDef?.rhd) || 0));
    if (!hd) return null;
    return racialHitDiceProfile({ hd, race: raceDef.label, raceDef, choice: this.actor.system?.rules?.progression?.racial || {} });
  }

  async _grantArtificerInfusions() {
    await grantArtificerInfusions(this.actor, { spells: this.spellChoices });
  }

  _spellPickCapForClass(classDoc, classLevel) {
    if (this._spellcastingModeForClass(classDoc) === "invocation") return warlockInvocationsKnown(classLevel);
    return wizardPickTotal(classDoc, 0, classLevel);
  }

  _spellPickCapsByLevelForClass(classDoc, classLevel) {
    if (this._spellcastingModeForClass(classDoc) === "invocation") {
      const known = warlockInvocationsKnown(classLevel);
      const max = warlockMaxInvocationLevel(classLevel);
      const caps = {};
      for (let level = 1; level <= max; level++) caps[String(level)] = known;
      return caps;
    }
    return wizardPickCaps(classDoc, 0, classLevel);
  }

  _spellcastingModeForClass(classDoc) {
    hydrateClassSystem(classDoc?.name, classDoc?.system);
    const kind = specialClassKind(classDoc?.name);
    if (kind === "warlock" || kind === "dragonfire") return "invocation";
    if (kind === "artificer") return "infusion";
    if (kind === "incarnate" || kind === "soulborn" || kind === "totemist") return "none";
    if (classDoc?.system?.spellcasting?.knowsAllSpells === true) return "prepared";
    const inferred = wizardCastingMode(classDoc);
    if (inferred) return inferred;
    const preparation = String(classDoc?.system?.spellcasting?.preparation || "").toLowerCase();
    if (preparation === "spontaneous" || preparation === "prepared") return preparation;
    const className = String(classDoc?.name || "").toLowerCase();
    if (["sorcerer", "bard", "assassin"].includes(className)) return "spontaneous";
    const type = String(classDoc?.system?.spellcasting?.type || "").toLowerCase();
    if (!type || type === "none" || type === "incarnum") return "none";
    return "prepared";
  }

  _selectedSpellCountsByLevel() {
    const counts = {};
    for (const uuid of this.state.selectedSpellUuids) {
      const level = this._availableSpellLevelsByUuid?.[uuid];
      const fallbackSpell = this.spellChoices.find((s) => s.uuid === uuid);
      const key = String(Number(level ?? fallbackSpell?.spellLevel ?? 0) || 0);
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }

  _allowNonStandardRaces() {
    try {
      return game.settings.get("cts-dnd-35", "allowNonStandardRaces") !== false;
    } catch {
      return true;
    }
  }

  _allowCustomRace() {
    try {
      return game.settings.get("cts-dnd-35", "allowCustomRace") === true;
    } catch {
      return false;
    }
  }

  _getActiveRaceDef() {
    if (this.state.basics.race === "custom") {
      const c = this.state.customRace || {};
      const abilities = {};
      for (const a of ["str", "dex", "con", "int", "wis", "cha"]) {
        abilities[a] = Math.trunc(Number(c.abilities?.[a]) || 0);
      }
      return {
        label: String(c.label || "").trim() || "Custom Race",
        size: CTSDND35.sizes[c.size] ? c.size : "med",
        speed: Math.max(5, Math.floor(Number(c.speed) || 30)),
        la: Math.max(0, Math.floor(Number(c.la) || 0)),
        rhd: 0,
        category: "custom",
        source: "Custom",
        isCustom: true,
        abilities
      };
    }
    return CTSDND35.races[this.state.basics.race] || { label: "Race", size: "med", speed: 30, la: 0, abilities: {} };
  }

  _getRaceKeyFromActor() {
    const actorRace = (this.actor.system?.details?.race || "").toLowerCase().trim();
    if (!actorRace) return this.state.basics.race;
    for (const [key, def] of Object.entries(CTSDND35.races)) {
      if (def.label.toLowerCase() === actorRace) return key;
    }
    return "custom";
  }

  _hydrateActorBasics() {
    const actorSystem = this.actor.system || {};
    const savedLevel0 = Boolean(
      this.actor.getFlag?.("cts-dnd-35", "level0Origin") &&
      this.actor.getFlag?.("cts-dnd-35", "level0PendingFreeLevel1")
    );
    this._rebuildOnApply = actorLooksCreated(this.actor);
    this._tweakMode = this._rebuildOnApply && canOpenCharacterWizard(this.actor);
    this._lockedCharacterLevel = Math.max(
      savedLevel0 ? 0 : 1,
      Math.floor(Number(this.actor.system?.details?.level?.value) || 0)
    );
    const wizardFlag = getCharacterWizardFlag(this.actor);
    if (wizardFlag?.startingGold && typeof wizardFlag.startingGold === "object") {
      this.state.startingGold = {
        mode: wizardFlag.startingGold.mode || "average",
        rolledGp: wizardFlag.startingGold.rolledGp ?? null,
        customGp: Number(wizardFlag.startingGold.customGp) || 0
      };
    } else if (this._rebuildOnApply) {
      this.state.startingGold = { mode: "none", rolledGp: null, customGp: 0 };
    }
    if (Array.isArray(wizardFlag?.purchases)) {
      this.state.startingPurchases = wizardFlag.purchases
        .map((line) => {
          const next = { uuid: line.uuid, qty: Math.max(0, Math.floor(Number(line.qty) || 0)) };
          const size = purchaseSize(line.size);
          if (size) next.size = size;
          return next;
        })
        .filter((line) => line.uuid && line.qty > 0);
    }
    this.state.divineWarlock = this.actor.system?.spellcasting?.warlock?.divine === true;
    this.state.level0Mode = savedLevel0;
    this.state.boughtFeats = savedLevel0
      ? Math.max(0, Math.floor(Number(this.actor.getFlag?.("cts-dnd-35", "level0BoughtFeats")) || 0))
      : 0;
    if (savedLevel0) {
      this.state.abilityMethod = "level0";
    }
    const raceKey = this._getRaceKeyFromActor();
    if (raceKey === "custom") {
      const savedMods = actorSystem.details?.appliedRaceAbilities ?? actorSystem.details?.customRaceAbilities ?? {};
      this.state.customRace = {
        label: String(actorSystem.details?.race || "").trim(),
        size: CTSDND35.sizes[actorSystem.traits?.size] ? actorSystem.traits.size : "med",
        speed: Math.max(5, Math.floor(Number(actorSystem.attributes?.speed?.land?.base) || 30)),
        la: 0,
        abilities: {
          str: Math.trunc(Number(savedMods.str) || 0),
          dex: Math.trunc(Number(savedMods.dex) || 0),
          con: Math.trunc(Number(savedMods.con) || 0),
          int: Math.trunc(Number(savedMods.int) || 0),
          wis: Math.trunc(Number(savedMods.wis) || 0),
          cha: Math.trunc(Number(savedMods.cha) || 0),
        }
      };
    }
    const hydratedDef = raceKey === "custom" ? this.state.customRace : CTSDND35.races[raceKey];
    this.state.basics = {
      name: this.actor.name || "New Character",
      gender: actorSystem.details?.gender || "male",
      race: raceKey,
      alignment: actorSystem.details?.alignment || "tn",
      deity: actorSystem.details?.deity || "",
      size: actorSystem.traits?.size || hydratedDef?.size || "med",
      img: this.actor.img || "icons/svg/mystery-man.svg",
    };
    this.state.deityCustomMode = Boolean(this.state.basics.deity) && !findDeity(this.state.basics.deity);

    const raceMods = hydratedDef?.abilities || {};
    const appliedMods = actorSystem.details?.appliedRaceAbilities;
    const hasSavedRace = Boolean(actorSystem.details?.race);
    // Older imported races sometimes stored no ability adjustments, so a saved
    // score does not yet include them. Subtract only adjustments that were applied.
    const subtractMods = appliedMods && typeof appliedMods === "object"
      ? appliedMods
      : (hydratedDef?.abilitiesFromText ? {} : raceMods);
    for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
      const rawVal = actorSystem.abilities?.[key]?.value;
      if (rawVal === undefined || rawVal === null || rawVal === "") continue;
      const num = Number(rawVal);
      if (!Number.isFinite(num)) continue;
      this.state.abilities[key] = hasSavedRace ? num - (Number(subtractMods[key]) || 0) : num;
    }
    const progression = actorSystem.rules?.progression || {};
    const savedIncreases = clampAbilityIncreases(progression.abilityIncreases, 99);
    // Scores of older characters already include their increases.
    this._increasesBakedIn = this._rebuildOnApply && !progression.abilityIncreases && this._lockedCharacterLevel >= 4;
    this.state.levelIncreases = savedIncreases;
    for (const [key, n] of Object.entries(savedIncreases)) this.state.abilities[key] -= n;
    this.state.advance = JSON.parse(JSON.stringify(progression.advance || {}));

    this._basicsLoaded = true;
  }

  _resolveSavedRace() {
    const key = this._getRaceKeyFromActor();
    if (key === "custom") return;
    const race = CTSDND35.races[key];
    // Legacy characters may predate the saved adjustment breakdown. Preserve
    // edits made on Abilities while their imported race was not yet registered.
    if (!this.actor.system?.details?.appliedRaceAbilities && !race?.abilitiesFromText) {
      for (const ability of Object.keys(this.state.abilities)) {
        const value = this.actor.system?.abilities?.[ability]?.value;
        if (value == null || value === "") continue;
        this.state.abilities[ability] += (Number(this.state.customRace.abilities[ability]) || 0)
          - (Number(race?.abilities?.[ability]) || 0);
      }
    }
    this.state.basics.race = key;
  }

  async _hydrateFromActor() {
    if (this._hydratedFromActor) return;
    const actorSystem = this.actor.system || {};
    const classItems = this.state.level0Mode
      ? []
      : this.actor.items
          .filter((i) => i.type === "class")
          .map((i) => ({ name: i.name, level: Number(i.system?.level) || 1 }))
          .sort((a, b) => b.level - a.level);

    const actorFeats = this.actor.items.filter((i) => i.type === "feat");
    await Promise.all([
      classItems.length ? this._loadClassChoices() : null,
      actorFeats.length ? this._loadFeatChoices() : null,
    ]);
    const matchClassUuid = (name) => {
      const hit = this.classChoices.find((c) => c.name.toLowerCase() === (name || "").toLowerCase());
      return hit?.uuid || "";
    };

    this.state.selectedClasses = [];
    for (const ci of classItems) {
      const uuid = matchClassUuid(ci.name);
      if (uuid && !this.state.selectedClasses.some((e) => e.uuid === uuid)) {
        this.state.selectedClasses.push({ uuid, level: Math.max(1, ci.level || 1) });
      }
    }
    if (classItems[0]) {
      this.state.classes.primary = matchClassUuid(classItems[0].name);
      this.state.classLevels.primary = classItems[0].level;
    }
    if (classItems[1]) {
      this.state.classes.secondary = matchClassUuid(classItems[1].name);
      this.state.classLevels.secondary = classItems[1].level;
    }

    for (const key of Object.keys(characterSkillCatalog(actorSystem.skills))) {
      this.state.skillRanks.primary[key] = normalizeSkillRanks(actorSystem.skills?.[key]?.ranks);
      this.state.skillRanks.secondary[key] = 0;
    }
    this.state.skillSpecialties = listSkillSpecialties(actorSystem.skills);
    for (const spec of this.state.skillSpecialties) {
      this.state.skillRanks.primary[spec.key] = normalizeSkillRanks(actorSystem.skills?.[spec.key]?.ranks);
      this.state.skillRanks.secondary[spec.key] = 0;
    }
    const savedLanguages = normalizeLanguageBuild(actorSystem.details?.languageBuild);
    this.state.bonusLanguages = savedLanguages.bonus;
    this.state.learnedLanguages = savedLanguages.learned;
    this.state.masterLinguistLanguages = savedLanguages.masterLinguist;
    this.state.literacyBought = savedLanguages.literacyBought;

    const selectedFeats = [];
    const selectedFlaws = [];
    const matchIn = (list, feat, { flaws = false } = {}) => {
      const sourceUuid = feat._stats?.compendiumSource ?? feat.flags?.core?.sourceId;
      return (
        list.find((f) => f.uuid === sourceUuid) ||
        list.find((f) => f.uuid === feat.uuid) ||
        list.find((f) => f.name.toLowerCase() === feat.name.toLowerCase()) ||
        list.find((f) => f.name.toLowerCase() === baseFeatName(feat.name).toLowerCase()) ||
        (flaws ? list.find((f) => flawNamesMatch(f.name, feat.name)) : null) ||
        null
      );
    };
    const selectedFeatChoices = [];
    for (const feat of actorFeats) {
      const flawHit = matchIn(this.flawChoices, feat, { flaws: true });
      if (flawHit) {
        selectedFlaws.push(flawHit.uuid);
        continue;
      }
      if (isFlawItem(feat)) {
        selectedFlaws.push(feat.uuid);
        continue;
      }
      const featHit = matchIn(this.featChoices, feat);
      if (featHit) {
        selectedFeats.push(featHit.uuid);
        selectedFeatChoices.push(featChoiceValue(feat));
      }
    }
    this.state.selectedFeatUuids = selectedFeats;
    this.state.selectedFeatChoices = selectedFeatChoices;
    this.state.activeFeatUuid = this.state.selectedFeatUuids[0] || "";
    this.state.selectedFlawUuids = [...new Set(selectedFlaws)];
    this.state.activeFlawUuid = this.state.selectedFlawUuids[0] || "";

    const actorDomains = this.actor.items.filter(isDomainItem);
    const sacrificedNames = getSacrificedDomains(this.actor);
    if (actorDomains.length || sacrificedNames.length) {
      await this._loadDomainChoices();
    }
    if (actorDomains.length) {
      const matchedDomains = [];
      for (const dom of actorDomains) {
        const hit = this.domainChoices.find((d) => d.name.toLowerCase() === String(dom.name || "").trim().toLowerCase());
        if (hit) matchedDomains.push(hit.uuid);
      }
      this.state.selectedDomainUuids = [...new Set(matchedDomains)];
    }
    this.state.sacrificedDomains = sacrificedNames.map((name) => {
      const hit = this.domainChoices.find((d) => d.name.toLowerCase() === name.toLowerCase());
      return { uuid: hit?.uuid || "", name: hit?.name || name };
    });

    const actorTemplates = this.actor.items.filter((i) => i.type === "template");
    if (actorTemplates.length) {
      await this._loadTemplateChoices();
      const matchedTemplates = [];
      for (const tpl of actorTemplates) {
        const hit = this.templateChoices.find((t) => t.name.toLowerCase() === String(tpl.name || "").trim().toLowerCase());
        if (hit) matchedTemplates.push(hit.uuid);
      }
      this.state.selectedTemplateUuids = [...new Set(matchedTemplates)];
      this.state.activeTemplateUuid = this.state.selectedTemplateUuids[0] || "";
      const restored = { ...(this.state.templateAbilityChoices || {}) };
      for (const tpl of actorTemplates) {
        const hit = this.templateChoices.find((t) => t.name.toLowerCase() === String(tpl.name || "").trim().toLowerCase());
        if (!hit) continue;
        const keys = chosenTemplateAbilityKeys(tpl);
        if (keys.length) restored[hit.uuid] = keys;
      }
      this.state.templateAbilityChoices = restored;
    }

    const actorSpellItems = this.actor.items.filter((item) => {
      if (item.type !== "spell" && item.type !== "feature") return false;
      const school = String(item.system?.school || "").trim().toLowerCase();
      const caster = String(item.system?.casterClass || "").trim().toLowerCase();
      if (school === "infusion" || caster === "artificer") return false;
      if (caster === "spell-like" || item.flags?.["cts-dnd-35"]?.spellLike || item.flags?.["cts-dnd-35"]?.templateSource) return false;
      return item.type === "spell" || Boolean(invocationChoiceData(item, "Warlock"));
    });
    if (actorSpellItems.length) {
      await this._loadSpellChoices();
      const matchedSpells = [];
      for (const spell of actorSpellItems) {
        const sourceUuid = spell._stats?.compendiumSource ?? spell.flags?.core?.sourceId;
        const hit = this.spellChoices.find((row) => row.uuid === sourceUuid)
          || this.spellChoices.find((row) => row.name.toLowerCase() === String(spell.name || "").trim().toLowerCase());
        if (hit) matchedSpells.push(hit.uuid);
        if (hit && spell.system?.casterClass) (this.state.spellPickTargets ??= {})[hit.uuid] = spell.system.casterClass;
      }
      this.state.selectedSpellUuids = [...new Set(matchedSpells)];
      this.state.activeSpellUuid = this.state.selectedSpellUuids[0] || "";
    }

    this._hydratedFromActor = true;
  }

  _tweakClassLevel() {
    if (!this._tweakMode) return 1;
    return Math.max(1, Math.floor(Number(this._lockedCharacterLevel) || 1));
  }

  _syncPrimaryFromSelected() {
    const first = (this.state.selectedClasses || [])[0];
    this.state.classes.primary = first?.uuid || "";
    this.state.classLevels.primary = first?.level || 1;
  }

  _findCommonerClassChoice() {
    return this.classChoices.find((c) => String(c.name || "").trim().toLowerCase() === "commoner") || null;
  }

  _getLevel0CommonerSkillKeys() {
    const commoner = this._findCommonerClassChoice();
    const keys = commoner?.classSkills?.length ? commoner.classSkills : LEVEL0_COMMONER_CLASS_SKILLS;
    return new Set(keys);
  }

  _chosenIncludesWarlock(chosenClasses = this._getChosenClasses()) {
    return (chosenClasses || []).some((entry) => {
      const cls = this.classChoices.find((c) => c.uuid === entry.uuid);
      return specialClassKind(cls?.name || this._classLabel(entry.uuid)) === "warlock";
    });
  }

  _getChosenClasses(allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    if (this.state.level0Mode) return [];
    if (allowGestalt) {
      return [
        { uuid: this.state.classes.primary, level: Math.max(1, Number(this.state.classLevels.primary) || 1) },
        { uuid: this.state.classes.secondary, level: Math.max(1, Number(this.state.classLevels.secondary) || 0) }
      ].filter((c) => c.uuid && c.level > 0);
    }
    return (this.state.selectedClasses || [])
      .map((c) => ({ uuid: c.uuid, level: Math.max(1, Math.floor(Number(c.level) || 1)) }))
      .filter((c) => c.uuid);
  }

  _getTotalCharacterLevel(allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    if (this.state.level0Mode) return 0;
    const chosen = this._getChosenClasses(allowGestalt);
    if (!chosen.length) return 1;
    if (allowGestalt) return Math.max(1, ...chosen.map((c) => c.level));
    return Math.max(1, chosen.reduce((sum, c) => sum + c.level, 0));
  }

  _isEpicUnlocked(allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    return isEpicLevelUnlocked(this._getTotalCharacterLevel(allowGestalt));
  }

  _gmOverrideActive() {
    return gmRequirementOverrideActive(this.state);
  }

  _showUnavailableOptions() {
    return this.state.showUnavailable === true || this._gmOverrideActive();
  }

  _epicContentVisible(allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    return this._isEpicUnlocked(allowGestalt) || this._gmOverrideActive();
  }

  _warnUnmetRequirement(kind, reasons = []) {
    const detail = (reasons || []).filter(Boolean).join("; ");
    const suffix = canGmOverrideRequirements()
      ? " Turn on Override requirements to add it anyway."
      : "";
    ui.notifications?.warn(`${kind} requirements not met${detail ? `: ${detail}` : ""}.${suffix}`);
  }

  _getLevelForClassUuid(uuid, allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    if (!uuid) return 0;
    const hit = this._getChosenClasses(allowGestalt).find((c) => c.uuid === uuid);
    return hit ? hit.level : 0;
  }

  _classSkillsForTrack(which, allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt")) {
    const set = new Set();
    if (this.state.level0Mode) {
      return which === "primary" ? this._getLevel0CommonerSkillKeys() : set;
    }
    if (allowGestalt) {
      const uuid = which === "primary" ? this.state.classes.primary : this.state.classes.secondary;
      for (const s of this.classSkillMap[uuid] || []) set.add(s);
      const cls = this.classChoices.find((c) => c.uuid === uuid);
      if (cls && getDomainAllowanceForClass(domainClassStub(cls)) > 0) {
        for (const dUuid of this.state.selectedDomainUuids || []) {
          const dom = this.domainChoices.find((d) => d.uuid === dUuid);
          for (const s of dom?.bonusClassSkills || []) set.add(s);
        }
      }
      return set;
    }
    if (which !== "primary") return set;
    for (const entry of this._getChosenClasses(false)) {
      for (const s of this.classSkillMap[entry.uuid] || []) set.add(s);
    }
    for (const dUuid of this.state.selectedDomainUuids || []) {
      const dom = this.domainChoices.find((d) => d.uuid === dUuid);
      for (const s of dom?.bonusClassSkills || []) set.add(s);
    }
    return set;
  }

  _computeClassSkillBudget(classUuid, intMod, level = 1, isFirstClass = true) {
    if (!classUuid) return 0;
    const cls = this.classChoices.find((c) => c.uuid === classUuid);
    if (!cls) return 0;
    const humanBonus = this.state.basics.race === "human" ? 1 : 0;
    const extra = getHouseRules().extraSkillPointsPerLevel || 0;
    const perLevel = Math.max(1, cls.skillRanksPerLevel + intMod + humanBonus + extra);
    const lvl = Math.max(1, Math.floor(Number(level) || 1));
    if (isFirstClass) return perLevel * 4 + perLevel * (lvl - 1);
    return perLevel * lvl;
  }

  _computeTrackSkillBudget(which, intMod) {
    if (this.state.level0Mode) {
      if (which !== "primary") return 0;
      return computeLevel0CommonerSkillBudget(intMod, {
        isHuman: this.state.basics.race === "human",
        extraSkillPointsPerLevel: getHouseRules().extraSkillPointsPerLevel || 0
      });
    }
    const allowGestalt = game.settings.get("cts-dnd-35", "enableGestalt");
    if (allowGestalt) {
      const uuid = which === "primary" ? this.state.classes.primary : this.state.classes.secondary;
      const lvl = which === "primary" ? this.state.classLevels.primary : this.state.classLevels.secondary;
      return this._computeClassSkillBudget(uuid, intMod, lvl, true);
    }
    if (which !== "primary") return 0;
    const chosen = this._getChosenClasses(false);
    return chosen.reduce(
      (sum, entry, idx) => sum + this._computeClassSkillBudget(entry.uuid, intMod, entry.level, idx === 0),
      0
    );
  }

  _hasAbleLearner() {
    return hasAbleLearnerFeat(this._projectedKnownFeatNames());
  }

  _languageClassNames() {
    if (this.state.level0Mode) return ["Commoner"];
    return this._getChosenClasses().map((entry) => this.classChoices.find((cls) => cls.uuid === entry.uuid)?.name).filter(Boolean);
  }

  _speakLanguageRanks() {
    const allowGestalt = !this.state.level0Mode && game.settings.get("cts-dnd-35", "enableGestalt");
    const primary = Number(this.state.skillRanks?.primary?.spl) || 0;
    const secondary = allowGestalt ? (Number(this.state.skillRanks?.secondary?.spl) || 0) : 0;
    return Math.max(0, Math.floor(primary + secondary));
  }

  _selectedFeatNames() {
    return (this.state.selectedFeatUuids || [])
      .map((uuid, index) => {
        const name = this.featChoices.find((feat) => feat.uuid === uuid)?.name;
        return name ? featDisplayName(name, this.state.selectedFeatChoices?.[index] || "") : "";
      })
      .filter(Boolean);
  }

  _pendingFeatChoiceItems() {
    return (this.state.selectedFeatUuids || []).map((uuid, index) => {
      const feat = this.featChoices.find((entry) => entry.uuid === uuid);
      const choice = this.state.selectedFeatChoices?.[index] || "";
      return {
        type: "feat",
        name: featDisplayName(feat?.name || "", choice),
        system: { selection: choice },
      };
    }).filter((item) => item.name);
  }

  _masterLinguistSlots() {
    const hasFeat = namesIncludeMasterLinguist(this._selectedFeatNames())
      || this.actor.items.some((item) => item.type === "feat" && /^master linguist\b/i.test(item.name));
    return masterLinguistSlots({
      hasFeat,
      characterLevel: this._getTotalCharacterLevel(),
      takenAtLevel: this._getTotalCharacterLevel() || 1,
    });
  }

  _syncLanguageState(intScore) {
    this.state.bonusLanguages = resizeLanguagePicks(this.state.bonusLanguages, bonusLanguageSlots(intScore));
    this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, this._speakLanguageRanks());
    this.state.masterLinguistLanguages = resizeLanguagePicks(this.state.masterLinguistLanguages, this._masterLinguistSlots());
    if (!actorStartsIlliterate(this._languageClassNames())) this.state.literacyBought = false;
  }

  _languageStepContext(intScore) {
    return buildLanguageStepContext({
      raceKey: this.state.basics.race,
      classNames: this._languageClassNames(),
      intScore,
      bonusPicks: this.state.bonusLanguages,
      learnedPicks: this.state.learnedLanguages,
      learnedSlots: this._speakLanguageRanks(),
      masterPicks: this.state.masterLinguistLanguages,
      masterSlots: this._masterLinguistSlots(),
      literacyBought: this.state.literacyBought,
    });
  }

  _languageSelectionError() {
    const raceDef = this._getActiveRaceDef();
    const intScore = (Number(this.state.abilities.int) || 10) + (Number(raceDef?.abilities?.int) || 0) + (this._levelAbilityIncreases().int || 0);
    this._syncLanguageState(intScore);
    return languageSelectionError(this._languageStepContext(intScore));
  }

  _languageApplyPatch() {
    const raceDef = this._getActiveRaceDef();
    const intScore = (Number(this.state.abilities.int) || 10) + (Number(raceDef?.abilities?.int) || 0) + (this._levelAbilityIncreases().int || 0);
    const step = this._languageStepContext(intScore);
    return languageBuildPatch({
      raceKey: this.state.basics.race,
      classNames: this._languageClassNames(),
      bonus: filledLanguagePicks(step.bonus),
      learned: filledLanguagePicks(step.learned),
      masterLinguist: filledLanguagePicks(step.master),
      literate: step.literate,
      literacyBought: this.state.literacyBought,
      masterLinguistTakenLevel: this._masterLinguistSlots() ? (this._getTotalCharacterLevel() || 1) : 0,
    });
  }

  _skillCostOptions() {
    return {
      crossClassCost1: getHouseRules().crossClassCost1,
      ableLearner: this._hasAbleLearner()
    };
  }

  _skillCostSpent(which) {
    let spent = 0;
    const classSkills = this._classSkillsForTrack(which);
    const costOpts = this._skillCostOptions();
    for (const [key, ranks] of Object.entries(this.state.skillRanks[which])) {
      if (isSpeakLanguageKey(key)) {
        spent += speakLanguagePointCost(classSkills.has(classSkillKeyFor(key)), ranks, costOpts);
      } else {
        spent += getSkillPointCost(classSkills.has(classSkillKeyFor(key)), Number(ranks) || 0, costOpts);
      }
    }
    if (which === "primary" && this.state.literacyBought) spent += LITERACY_SKILL_POINT_COST;
    return spent;
  }

  _remainingSkillPoints(which) {
    const intBonus = (this._getActiveRaceDef().abilities?.int || 0) + (this._levelAbilityIncreases().int || 0);
    const intMod = Math.floor((((this.state.abilities.int || 10) + intBonus) - 10) / 2);
    const budget = this._computeTrackSkillBudget(which, intMod);
    return budget - this._skillCostSpent(which);
  }

  _classLabel(classUuid) {
    if (!classUuid) return "Class";
    const cls = this.classChoices.find((c) => c.uuid === classUuid);
    return cls?.name || "Class";
  }

  _isClassSkillForSelected(skillKey) {
    const key = classSkillKeyFor(skillKey);
    if (this.state.level0Mode) {
      return this._getLevel0CommonerSkillKeys().has(key);
    }
    for (const entry of this._getChosenClasses()) {
      if ((this.classSkillMap[entry.uuid] || []).includes(key)) return true;
    }
    return false;
  }

  _countBonusFeatGrants(featureGrants = []) {
    return countBonusFeats(featureGrants.map((f) => ({ name: f.name, level: f.level === undefined ? undefined : `${f.className || ""}:${f.level}` })));
  }

  _isClassAvailable(classChoice) {
    const uuid = classChoice?.uuid || "";
    if (uuid && this._classAvailabilityCache?.has(uuid)) {
      return this._classAvailabilityCache.get(uuid);
    }
    const projected = this._projectedFeatCheckState();
    const result = evaluateClassAvailability({
      requirements: classChoice?.requirements || {},
      actor: projected.actor,
      knownFeatNames: this._projectedKnownFeatNames(),
      ignoreAlignmentRestrictions: getHouseRules().ignoreAlignmentRestrictions,
      skillCatalog: characterSkillCatalog(),
      totalLevel: this._getTotalCharacterLevel(),
      source: classChoice?.rawSource ?? classChoice?.source ?? "",
      classType: classChoice?.classType ?? ""
    });
    if (uuid) {
      this._classAvailabilityCache ??= new Map();
      this._classAvailabilityCache.set(uuid, result);
    }
    return result;
  }

  _selectedClassRequirements() {
    return this._getChosenClasses()
      .map((entry) => this.classChoices.find((choice) => choice.uuid === entry.uuid)?.requirements || null)
      .filter(Boolean);
  }

  _raceAvailability(label) {
    const reasons = [];
    const race = String(label || "").toLowerCase();
    for (const requirements of this._selectedClassRequirements()) {
      const reqRace = String(requirements.req_race || "").trim();
      if (!reqRace || reqRace.toLowerCase() === "none") continue;
      if (!classRaceRequirementMet(reqRace, race).ok) {
        reasons.push(`Race requirement: ${reqRace}`);
      }
    }
    return { ok: reasons.length === 0, reasons };
  }

  _alignmentAvailability(alignmentKey) {
    if (getHouseRules().ignoreAlignmentRestrictions) return { ok: true, reasons: [] };
    const reasons = [];
    for (const requirements of this._selectedClassRequirements()) {
      const reqAlign = String(requirements.req_alignment || "").trim();
      if (!reqAlign || reqAlign.toLowerCase() === "none" || reqAlign.toLowerCase() === "any") continue;
      if (!alignmentRequirementMatches(reqAlign, alignmentKey)) {
        reasons.push(`Alignment requirement: ${reqAlign}`);
      }
    }
    return { ok: reasons.length === 0, reasons };
  }

  _filteredRaceChoices(showUnavailable) {
    const allowNonStandard = this._allowNonStandardRaces();
    const allowCustom = this._allowCustomRace();
    const filter = allowNonStandard ? (this.state.raceFilter || "all") : "standard";
    const list = Object.entries(CTSDND35.races)
      .filter(([key, race]) => {
        if (key === this.state.basics.race) return true;
        const cat = race.category || "standard";
        if (cat === "nonstandard" && !allowNonStandard) return false;
        if (filter !== "all" && cat !== filter) return false;
        return true;
      })
      .map(([key, race]) => {
        const check = this._raceAvailability(race.label);
        const la = Number(race.la) || 0;
        const rhd = Number(race.rhd) || 0;
        const tag = rhd > 0 ? `${rhd} HD, LA +${la}` : la > 0 ? `LA +${la}` : (race.category === "nonstandard" ? (race.source || "") : "");
        return {
          key,
          label: race.label,
          tag,
          source: race.source || "",
          variantOf: race.variantOf || "",
          isVariant: race.isVariant === true,
          isNonStandard: race.category === "nonstandard",
          isCustom: false,
          selected: key === this.state.basics.race,
          available: check.ok,
          unavailableReason: check.reasons.join("; ")
        };
      });
    if (allowCustom || this.state.basics.race === "custom") {
      const customLabel = String(this.state.customRace?.label || "").trim();
      list.push({
        key: "custom",
        label: customLabel ? `Custom: ${customLabel}` : "Custom…",
        tag: "Custom",
        source: "Custom",
        isNonStandard: false,
        isCustom: true,
        selected: this.state.basics.race === "custom",
        available: true,
        unavailableReason: ""
      });
    }
    const visible = showUnavailable ? list : list.filter((race) => race.available || race.selected);
    const selectedKeys = new Set(visible.filter((race) => race.selected).map((race) => race.key));
    return groupRacesWithAlternates(visible, {
      searchQuery: this.state.raceSearch || "",
      expandedParents: this.state.expandedRaceParents || {},
      activeKey: this.state.basics.race,
      selectedKeys,
    });
  }

  _activeRaceFamily(raceChoices) {
    const currentKey = this.state.basics.race;
    if (!currentKey || currentKey === "custom") return [];
    const current = CTSDND35.races[currentKey];
    if (!current) return [];
    const parentName = current.isVariant ? String(current.variantOf || "").trim() : String(current.label || "").trim();
    if (!parentName) return [];
    const parentNameKey = parentName.toLowerCase();
    const flat = [];
    for (const race of raceChoices || []) {
      flat.push(race);
      for (const variant of race.variants || []) flat.push(variant);
    }
    const parent = flat.find((race) => !race.isVariant && String(race.label || "").trim().toLowerCase() === parentNameKey)
      || Object.entries(CTSDND35.races).map(([key, race]) => ({ key, ...race })).find((race) => !race.isVariant && String(race.label || "").trim().toLowerCase() === parentNameKey);
    const variants = Object.entries(CTSDND35.races)
      .filter(([, race]) => race?.isVariant && String(race.variantOf || "").trim().toLowerCase() === parentNameKey)
      .map(([key, race]) => ({ key, label: race.label, available: this._raceAvailability(race.label).ok }))
      .sort((a, b) => String(a.label || "").localeCompare(String(b.label || "")));
    if (!parent || !variants.length) return [];
    const makeMember = (race, isParent) => ({
      key: race.key,
      label: isParent ? `Standard ${race.label}` : race.label,
      isParent,
      isActive: race.key === currentKey,
      available: race.available !== false && this._raceAvailability(race.label).ok,
    });
    return [
      makeMember(parent, true),
      ...variants.map((variant) => makeMember(variant, false)),
    ];
  }

  _filteredAlignmentChoices(showUnavailable) {
    const list = Object.entries(CTSDND35.alignments).map(([key, label]) => {
      const check = this._alignmentAvailability(key);
      return {
        key,
        label,
        selected: key === this.state.basics.alignment,
        available: check.ok,
        unavailableReason: check.reasons.join("; ")
      };
    });
    if (showUnavailable) return list;
    return list.filter((alignment) => alignment.available || alignment.selected);
  }

  _spellAvailability(spell, castingDocs) {
    const documentLevel = Number(spell?.spellLevel) || 0;
    if (!castingDocs.length) {
      return { ok: false, reason: "No spellcasting class selected", spellLevel: documentLevel };
    }
    let bestLevel = null;
    let tooHigh = null;
    for (const classDoc of castingDocs) {
      const classLevel = this._castingLevelFor(classDoc);
      const maxLvl = this._maxSpellLevelForClass(classDoc, classLevel || 0);
      const classSpellLevel = this._spellLevelForClass(spell, classDoc);
      if (classSpellLevel === null) continue;
      if (maxLvl < 0 || classSpellLevel > maxLvl) {
        if (tooHigh === null || classSpellLevel < tooHigh) tooHigh = classSpellLevel;
        continue;
      }
      if (bestLevel === null || classSpellLevel < bestLevel) bestLevel = classSpellLevel;
    }
    if (bestLevel !== null) {
      const preferred = this.state.spellPickTargets?.[spell?.uuid];
      const doc = preferred && castingDocs.length > 1 ? castingDocs.find((d) => d.name === preferred) : null;
      const own = doc ? this._spellLevelForClass(spell, doc) : null;
      if (own !== null && own <= this._maxSpellLevelForClass(doc, this._castingLevelFor(doc))) bestLevel = own;
      return { ok: true, reason: "", spellLevel: bestLevel };
    }
    if (tooHigh !== null) {
      return { ok: false, reason: `Spell level ${tooHigh} is above what this class can cast`, spellLevel: tooHigh };
    }
    return { ok: false, reason: "Not on this class spell list", spellLevel: documentLevel };
  }

  _classChoicesMatchingListFilters() {
    if (this._classListFilterCache) return this._classListFilterCache;
    const showUnavailable = this._showUnavailableOptions();
    const epicUnlocked = this._epicContentVisible();
    const baseClasses = epicUnlocked
      ? this.classChoices
      : this.classChoices.filter((c) => !isEpicClass(c));
    let list = baseClasses.map((c) => {
      const check = this._isClassAvailable(c);
      return { ...c, available: check.ok };
    });
    if (!showUnavailable) {
      list = list.filter((c) => c.available);
    }
    const rawTypeFilter = this.state.classTypeFilter || "all";
    const typeFilter = ["all", "base", "prestige"].includes(rawTypeFilter) ? rawTypeFilter : "all";
    if (typeFilter === "base") {
      list = list.filter((c) => String(c.classType || "base").toLowerCase() !== "prestige");
    } else if (typeFilter === "prestige") {
      list = list.filter((c) => String(c.classType || "").toLowerCase() === "prestige");
    }
    this._classListFilterCache = list;
    return list;
  }

  _filteredClassesList() {
    let list = this._classChoicesMatchingListFilters();
    const bookFilter = normalizeClassBookFilter(
      this.state.classBookFilter,
      listClassSourceBooks(list)
    );
    if (bookFilter !== "all") {
      list = list.filter((c) => classMatchesBookFilter(c, bookFilter));
    }
    const selectedUuids = new Set(this._getChosenClasses().map((c) => c.uuid));
    const activeUuid = this.state.activeClassUuid || this._getChosenClasses()[0]?.uuid || "";
    return groupClassesWithVariants(list, {
      searchQuery: this.state.classSearch || "",
      expandedParents: this.state.expandedClassParents || {},
      activeUuid,
      selectedUuids
    });
  }

  _projectedKnownFeatNames() {
    const known = getKnownFeatNames(this.actor);
    for (const [index, uuid] of (this.state.selectedFeatUuids || []).entries()) {
      const feat = this.featChoices.find((f) => f.uuid === uuid);
      if (!feat?.name) continue;
      known.add(String(feat.name).toLowerCase());
      known.add(featDisplayName(feat.name, this.state.selectedFeatChoices?.[index] || "").toLowerCase());
    }
    for (const uuid of this.state.selectedFlawUuids || []) {
      const feat = this.flawChoices.find((f) => f.uuid === uuid);
      if (feat?.name) known.add(String(feat.name).toLowerCase());
    }
    return known;
  }

  _projectedFeatCheckState() {
    if (this._projectedFeatCheckStateCache) return this._projectedFeatCheckStateCache;
    const raceDef = this._getActiveRaceDef();
    const allowGestalt = !this.state.level0Mode && game.settings.get("cts-dnd-35", "enableGestalt");
    const chosen = this._getChosenClasses(allowGestalt);
    const skills = foundry.utils.deepClone(this.actor.system?.skills || {});
    const writeRanks = (key, label) => {
      const primary = Number(this.state.skillRanks?.primary?.[key]) || 0;
      const secondary = allowGestalt ? (Number(this.state.skillRanks?.secondary?.[key]) || 0) : 0;
      skills[key] = { ...(skills[key] || {}), ranks: primary + secondary, label: label || skills[key]?.label || key };
    };
    for (const [key, def] of Object.entries(characterSkillCatalog())) writeRanks(key, def.label);
    for (const spec of this.state.skillSpecialties || []) writeRanks(spec.key, spec.label || spec.specialty);

    const chosenItems = this._chosenClassItems();
    const items = Array.from(this.actor.items || []).filter((item) => !(chosenItems.length && this._hydratedFromActor && item.type === "class"));
    const seen = new Set(items.map((item) => `${item.type}:${String(item.name || "").toLowerCase()}`));
    const pushItem = (item) => {
      const key = `${item.type}:${String(item.name || "").toLowerCase()}`;
      if (!item.name || seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    let totalBab = 0;
    let bestBab = 0;
    const classSave = { fort: 0, ref: 0, will: 0 };
    const bestSave = { fort: 0, ref: 0, will: 0 };
    const spellClasses = chosenItems.length && this._hydratedFromActor ? {} : { ...(this.actor.system?.spellcasting?.classes || {}) };
    for (const entry of chosen) {
      const cls = this.classChoices.find((choice) => choice.uuid === entry.uuid);
      if (!cls) continue;
      const system = cls.system || {};
      pushItem({ type: "class", name: cls.name, flags: cls.flags, system: { ...system, level: entry.level } });
      const progression = resolveClassCombatProgression(cls.name, system);
      const level = Math.max(0, Math.floor(Number(entry.level) || 0));
      const babTable = CTSDND35.babProgression[progression.bab] || CTSDND35.babProgression.med;
      const babValue = level > 0 ? (babTable[Math.min(level, 20) - 1] || 0) : 0;
      totalBab += babValue;
      bestBab = Math.max(bestBab, babValue);
      for (const saveKey of ["fort", "ref", "will"]) {
        const prog = progression.saves?.[saveKey] === "high" ? "high" : "low";
        const table = CTSDND35.saveProgression[prog] || CTSDND35.saveProgression.low;
        const saveValue = level > 0 ? (table[Math.min(level, 20) - 1] || 0) : 0;
        classSave[saveKey] += saveValue;
        bestSave[saveKey] = Math.max(bestSave[saveKey], saveValue);
      }
      for (const grant of getClassFeatureGrants(system, 0, level)) {
        pushItem({ type: "feature", name: grant.name, system: {} });
      }
      const casting = getSpellcastingProgression(system, cls.name, level, this.actor.system?.spellcasting);
      if (casting) spellClasses[casting.key] = casting.data;
    }
    if (allowGestalt && chosen.length > 1) {
      totalBab = bestBab;
      classSave.fort = bestSave.fort;
      classSave.ref = bestSave.ref;
      classSave.will = bestSave.will;
    }
    const epic = epicAdjustment(chosenItems, { gestalt: Boolean(allowGestalt) });
    totalBab += epic.babDelta + epic.attack;
    for (const key of ["fort", "ref", "will"]) classSave[key] += epic.saveDelta[key] + epic.save;
    const racialHd = Math.max(0, Math.floor(Number(raceDef.rhd) || 0));
    if (racialHd) {
      const racial = this._racialHitDice();
      const racialTable = CTSDND35.babProgression[this._racialBabFor(racial)] || CTSDND35.babProgression.med;
      totalBab += racialTable[Math.min(racialHd, 20) - 1] || 0;
      if (chosen.length && this.actor.system?.rules?.progression?.racial?.saves !== "off") {
        for (const key of ["fort", "ref", "will"]) classSave[key] += racial.saves[key];
      }
    }

    for (const [index, uuid] of (this.state.selectedFeatUuids || []).entries()) {
      const feat = this.featChoices.find((f) => f.uuid === uuid);
      if (!feat?.name) continue;
      const choice = this.state.selectedFeatChoices?.[index] || "";
      pushItem({ type: "feat", name: featDisplayName(feat.name, choice), system: { selection: choice, featType: feat.featType } });
    }
    for (const uuid of this.state.selectedFlawUuids || []) {
      const feat = this.flawChoices.find((f) => f.uuid === uuid);
      if (feat?.name) pushItem({ type: "feat", name: feat.name, system: {} });
    }
    for (const uuid of this.state.selectedDomainUuids || []) {
      const dom = this.domainChoices.find((d) => d.uuid === uuid);
      if (!dom?.name) continue;
      pushItem({ type: "feature", name: dom.name, system: {} });
      pushItem({ type: "feature", name: `${dom.name} Domain`, system: {} });
    }

    const size = this.state.basics.race === "custom"
      ? (this.state.basics.size || raceDef.size || "med")
      : (raceDef.size || this.state.basics.size || "med");
    const speed = Math.max(5, Math.floor(Number(raceDef.speed) || 30));
    const result = {
      bab: totalBab,
      actor: {
        system: {
          ...(this.actor.system || {}),
          details: {
            ...(this.actor.system?.details || {}),
            race: raceDef.label || this.actor.system?.details?.race || "",
            alignment: this.state.basics.alignment || this.actor.system?.details?.alignment || "",
            languages: this._languageApplyPatch()["system.details.languages"],
            racialHd,
            ...(racialCreatureIdentity(raceDef.label || this.actor.system?.details?.race) || {}),
          },
          skills,
          traits: {
            ...(this.actor.system?.traits || {}),
            size
          },
          attributes: {
            ...(this.actor.system?.attributes || {}),
            bab: { ...(this.actor.system?.attributes?.bab || {}), total: totalBab, epic: 0 },
            speed: {
              ...(this.actor.system?.attributes?.speed || {}),
              land: {
                ...(this.actor.system?.attributes?.speed?.land || {}),
                base: speed,
                total: speed
              }
            },
            savingThrows: {
              fort: { ...(this.actor.system?.attributes?.savingThrows?.fort || {}), base: classSave.fort, classBase: classSave.fort, baseUsed: classSave.fort },
              ref: { ...(this.actor.system?.attributes?.savingThrows?.ref || {}), base: classSave.ref, classBase: classSave.ref, baseUsed: classSave.ref },
              will: { ...(this.actor.system?.attributes?.savingThrows?.will || {}), base: classSave.will, classBase: classSave.will, baseUsed: classSave.will }
            }
          },
          rules: { ...(this.actor.system?.rules || {}), progression: this._progressionRules() },
          spellcasting: {
            ...(this.actor.system?.spellcasting || {}),
            ...(chosenItems.length && this._hydratedFromActor ? { summary: [] } : {}),
            classes: spellClasses
          }
        },
        items
      }
    };
    this._projectedFeatCheckStateCache = result;
    return result;
  }

  _racialBabFor(racial) {
    const saved = this.actor.system?.details?.racialBab;
    if (this._rebuildOnApply && Number(this.actor.system?.details?.racialHd) > 0) return saved || "med";
    return racial?.bab || "med";
  }

  _evaluateWizardFeatPrerequisites(feat, finalAbilities, knownFeatNames = this._projectedKnownFeatNames()) {
    const projected = this._projectedFeatCheckState();
    return evaluateFeatPrerequisites({
      prereqText: feat?.prerequisites,
      abilities: Object.fromEntries(Object.entries(finalAbilities || {}).map(([k, v]) => [k, { value: v }])),
      bab: projected.bab,
      totalLevel: this._getTotalCharacterLevel(),
      knownFeatNames,
      allFeatNames: this._allFeatNames ??= this.featChoices.map((f) => f.name),
      featName: feat?.name,
      featType: feat?.featType,
      actor: projected.actor,
      skillCatalog: characterSkillCatalog()
    });
  }

  _filteredFeatsList(finalAbilities, knownFeatNames) {
    const featSearch = featSearchKey(this.state.featSearch);
    const epicUnlocked = this._epicContentVisible();
    const baseFeats = epicUnlocked
      ? this.featChoices
      : this.featChoices.filter((feat) => !isEpicFeat(feat));
    const selectedFeatSet = new Set(this.state.selectedFeatUuids || []);
    const pendingChoices = this._pendingFeatChoiceItems();
    return baseFeats.filter((feat) => {
      if (selectedFeatSet.has(feat.uuid) && !isRepeatableFeat(feat)) return false;
      if (isRepeatableChoiceFeat(feat.name) && selectedFeatSet.has(feat.uuid)
        && !featChoiceOptions({ feat, actor: this.actor, pending: pendingChoices }).length) return false;
      const searchOk = !featSearch || featSearchKey(feat.name).includes(featSearch);
      const typeOk = featTypeMatchesFilter(feat.featType, this.state.featTypeFilter);
      return searchOk && typeOk;
    }).map((feat) => {
      const check = this._evaluateWizardFeatPrerequisites(feat, finalAbilities, knownFeatNames);
      return { ...feat, prereqOk: check.ok, prereqReason: check.reasons.join("; ") };
    });
  }

  _checkFlawEligibility(flaw, finalAbilities, baseSpeed, knownFeatNames) {
    const prereqCheck = this._evaluateWizardFeatPrerequisites(flaw, finalAbilities, knownFeatNames);
    return evaluateFlawEligibility(flaw.name, {
      abilities: finalAbilities,
      baseSpeed,
      prereqReasons: prereqCheck.reasons
    });
  }

  _filteredFlawsList(finalAbilities, baseSpeed, knownFeatNames, showUnavailable) {
    const q = (this.state.flawSearch || "").trim().toLowerCase();
    const selectedFlawSet = new Set(this.state.selectedFlawUuids || []);
    let list = this.flawChoices.filter(
      (flaw) => !selectedFlawSet.has(flaw.uuid) && (!q || flaw.name.toLowerCase().includes(q))
    );
    list = list.map((flaw) => {
      const check = this._checkFlawEligibility(flaw, finalAbilities, baseSpeed, knownFeatNames);
      return { ...flaw, eligible: check.ok, ineligibleReason: check.reasons.join("; ") };
    });
    if (!showUnavailable) list = list.filter((flaw) => flaw.eligible);
    return list;
  }

  _finalAbilitiesPlain() {
    const currentRace = this._getActiveRaceDef();
    const increases = this._levelAbilityIncreases();
    const out = {};
    for (const a of ["str", "dex", "con", "int", "wis", "cha"]) {
      out[a] = (this.state.abilities[a] || 10) + (currentRace.abilities[a] || 0) + (increases[a] || 0);
    }
    return out;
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

  /** Ask about unverifiable requirements, then retry. True while the question is open. */
  _awaitConfirmation(choice, check, retry) {
    if (!check.ok || !check.warnings?.length || this._gmOverrideActive()) return false;
    this._confirmedClasses ??= new Set();
    if (this._confirmedClasses.has(choice.uuid)) return false;
    if (this._getChosenClasses().some((c) => c.uuid === choice.uuid)) return false;
    confirmRequirements(choice.name, check.warnings).then((yes) => {
      if (!yes) return;
      this._confirmedClasses.add(choice.uuid);
      retry();
    });
    return true;
  }

  _setPrimaryClass(uuid) {
    if (!uuid) return;
    const choice = this.classChoices.find((c) => c.uuid === uuid);
    const check = choice ? this._isClassAvailable(choice) : { ok: false, reasons: [] };
    if (!choice || (!check.ok && !this._gmOverrideActive())) {
      if (choice) this._warnUnmetRequirement(choice.name, check.reasons);
      return;
    }
    if (this._awaitConfirmation(choice, check, () => this._setPrimaryClass(uuid))) return;
    if (this.state.classes.primary !== uuid) {
      this.state.selectedSpellUuids = [];
      this.state.selectedManeuverUuids = [];
    }
    if (this.state.classes.secondary === uuid) {
      this.state.classes.secondary = "";
    }
    this.state.classes.primary = uuid;
    this.state.classLevels.primary = this._tweakClassLevel();
    this.render();
  }

  _setSecondaryClass(uuid) {
    if (!game.settings.get("cts-dnd-35", "enableGestalt")) return;
    if (!uuid || uuid === this.state.classes.primary) return;
    const choice = this.classChoices.find((c) => c.uuid === uuid);
    const check = choice ? this._isClassAvailable(choice) : { ok: false, reasons: [] };
    if (!choice || (!check.ok && !this._gmOverrideActive())) {
      if (choice) this._warnUnmetRequirement(choice.name, check.reasons);
      return;
    }
    if (this._awaitConfirmation(choice, check, () => this._setSecondaryClass(uuid))) return;
    if (this.state.classes.secondary !== uuid) {
      this.state.selectedSpellUuids = [];
    }
    this.state.classes.secondary = uuid;
    this.state.classLevels.secondary = this._tweakClassLevel();
    this.render();
  }

  _addClass(uuid) {
    if (!uuid) return;
    const choice = this.classChoices.find((c) => c.uuid === uuid);
    const check = choice ? this._isClassAvailable(choice) : { ok: false, reasons: [] };
    if (!choice || (!check.ok && !this._gmOverrideActive())) {
      if (choice) this._warnUnmetRequirement(choice.name, check.reasons);
      return;
    }
    this.state.selectedClasses = Array.isArray(this.state.selectedClasses) ? this.state.selectedClasses : [];
    const existing = this.state.selectedClasses.find((c) => c.uuid === uuid);
    if (existing) {
      if (this._tweakMode) return;
      existing.level = Math.max(1, (Number(existing.level) || 1) + 1);
    } else {
      if (!game.settings.get("cts-dnd-35", "enableGestalt") && this.state.selectedClasses.length >= 1) {
        ui.notifications?.warn("Only one class can be selected unless Gestalt is enabled. Remove the current class to choose another.");
        return;
      }
      if (this._awaitConfirmation(choice, check, () => this._addClass(uuid))) return true;
      this.state.selectedClasses.push({ uuid, level: this._tweakClassLevel() });
    }
    this._syncPrimaryFromSelected();
    this.render();
  }

  _addFlaw(uuid) {
    const maxFlaws = normalizeMaxFlaws(game.settings.get("cts-dnd-35", "maxFlawsPerCharacter"));
    if (maxFlaws <= 0) return;
    if (!uuid || this.state.selectedFlawUuids.includes(uuid)) return;
    if (this.state.selectedFlawUuids.length >= maxFlaws) return;
    const flaw = this.flawChoices.find((f) => f.uuid === uuid);
    if (!flaw) return;
    const finalAbilities = this._finalAbilitiesPlain();
    const baseSpeed = Number(this._getActiveRaceDef().speed) || 30;
    const check = this._checkFlawEligibility(flaw, finalAbilities, baseSpeed, this._projectedKnownFeatNames());
    if (!check.ok && !this._gmOverrideActive()) {
      this._warnUnmetRequirement(flaw.name, check.reasons);
      return;
    }
    this.state.selectedFlawUuids.push(uuid);
    this.render();
  }

  async _addFeat(uuid) {
    if (!uuid) return;
    const feat = this.featChoices.find((f) => f.uuid === uuid);
    if (this.state.selectedFeatUuids.includes(uuid) && !isRepeatableFeat(feat) && !isRepeatableFeat(await this._hydrateChoiceDescription(this.featChoices, uuid))) return;
    if (feat) {
      if (isEpicFeat(feat) && !this._epicContentVisible()) return;
      const finalAbilities = this._finalAbilitiesPlain();
      const check = this._evaluateWizardFeatPrerequisites(feat, finalAbilities);
      if (!check.ok && !this._gmOverrideActive()) {
        this._warnUnmetRequirement(feat.name, check.reasons);
        return;
      }
    }
    const slotLimit = Math.max(1, Number(this.state.featSlots) || 1);
    if (this.state.selectedFeatUuids.length >= slotLimit) {
      ui.notifications.warn(`All ${slotLimit} feat slots are filled. Remove a feat before adding another.`);
      return;
    }
    let choice = "";
    if (feat && featNeedsChoice(feat)) {
      choice = await chooseFeatOption({
        feat,
        actor: this.actor,
        pending: this._pendingFeatChoiceItems(),
      });
      if (!choice) return;
    }
    this.state.selectedFeatUuids.push(uuid);
    this.state.selectedFeatChoices = [...(this.state.selectedFeatChoices || []), choice];
    this.render();
  }

  _addSpell(uuid) {
    if (this.state.infusionOnly) return;
    if (!uuid || this.state.selectedSpellUuids.includes(uuid)) return;
    const spell = this.spellChoices.find((s) => s.uuid === uuid);
    let spellLevel = this._availableSpellLevelsByUuid?.[uuid];
    if (spellLevel === undefined) {
      if (!this._gmOverrideActive() || !spell) {
        if (spell) this._warnUnmetRequirement(spell.name, ["Not eligible for the chosen class"]);
        return;
      }
      spellLevel = Number(spell.spellLevel) || 0;
    }
    const filter = String(this.state.spellClassFilter || "all");
    const filtered = filter !== "all" ? this._chosenClassItems().find((c) => c.name.toLowerCase() === filter.toLowerCase()) : null;
    const filteredLevel = filtered ? this._spellLevelForClass(spell, filtered) : null;
    if (filteredLevel !== null && filteredLevel <= this._maxSpellLevelForClass(filtered, this._castingPlan().byKey[castingKey(filtered.name)]?.effectiveLevel || 0)) {
      spellLevel = filteredLevel;
      (this._availableSpellLevelsByUuid ??= {})[uuid] = filteredLevel;
      (this.state.spellPickTargets ??= {})[uuid] = filtered.name;
    } else if (this.state.spellPickTargets) delete this.state.spellPickTargets[uuid];
    const lvlKey = String(Number(spellLevel ?? spell?.spellLevel ?? 0) || 0);
    if (this.state.spellPickCap > 0 && !this._gmOverrideActive()) {
      const selectedByLevel = this._selectedSpellCountsByLevel();
      const levelCap = Number(this.state.spellPickCapsByLevel?.[lvlKey]) || 0;
      if (levelCap <= 0) return;
      if ((selectedByLevel[lvlKey] || 0) >= levelCap) return;
      if (this.state.selectedSpellUuids.length >= this.state.spellPickCap) return;
    }
    this.state.selectedSpellUuids.push(uuid);
    this.render();
  }

  _buyStartingGear(uuid, qty) {
    if (!uuid) return;
    const catalogItem = this.equipmentChoices.find((entry) => entry.uuid === uuid);
    if (!catalogItem) return;
    const size = isSizedStartingGear(catalogItem) ? this._shopGearSize() : "";
    const item = size ? sizeStartingGear(catalogItem, size) : catalogItem;
    const allowGestalt = this.state.level0Mode !== true && game.settings.get("cts-dnd-35", "enableGestalt");
    const chosenClasses = this._getChosenClasses(allowGestalt);
    const startingGold = this._startingGoldContext({
      isLevel0: this.state.level0Mode === true,
      chosenClasses,
      totalLevel: this._getTotalCharacterLevel(allowGestalt) || 1
    });
    if (startingGold.mode === "roll" && !startingGold.hasRoll) {
      ui.notifications.warn("Roll starting gold before buying equipment.");
      return;
    }
    const catalog = this._equipmentCatalogMap();
    const budgetCp = this._wizardBudgetCp(startingGold);
    const budget = remainingBudgetCp(budgetCp, this.state.startingPurchases, catalog);
    const want = clampPurchaseQty(qty) || 1;
    if (!canAffordGear(item, Math.max(0, budget.remainingCp), want)) {
      ui.notifications.warn(`You cannot afford ${want > 1 ? `${want} × ` : ""}${item.name}.`);
      return;
    }
    this.state.startingPurchases = addPurchase(this.state.startingPurchases, uuid, want, size);
    this.state.activeEquipmentUuid = uuid;
    this.state.activeEquipmentSize = size;
    this.state.equipmentBuyQty = 1;
    this.render();
  }

  activateListeners(html) {
    super.activateListeners(html);
    
    // Navigation via clickable tabs
    html.find(".step-indicator").click((ev) => {
      ev.preventDefault();
      this._goToWizardStep(ev.currentTarget.dataset.step);
    });

    html.find(".wizard-summary-chip").click((ev) => {
      ev.preventDefault();
      this._goToWizardStep(ev.currentTarget.dataset.step);
    });

    html.find(".cts-wizard-portrait-btn").click(async (ev) => {
      ev.preventDefault();
      const path = await promptActorPortrait(this.actor);
      if (!path) return;
      this.state.basics.img = path;
      this.render();
    });

    html.find(".gender-choice").click((ev) => {
      ev.preventDefault();
      const gender = ev.currentTarget.dataset.gender;
      if (!gender) return;
      this.state.basics.gender = gender;
      this.render();
    });

    html.find(".set-level0-mode").click((ev) => {
      ev.preventDefault();
      const enable = ev.currentTarget.dataset.level0 === "true";
      if ((this.state.level0Mode === true) === enable) return;
      this.state.level0Mode = enable;
      this.state.boughtFeats = 0;
      if (enable) {
        this.state.abilityMethod = "level0";
        this.state.abilities = defaultLevel0Abilities();
        this.state.selectedClasses = [];
        this.state.classes = { primary: "", secondary: "" };
        this.state.classLevels = { primary: 1, secondary: 0 };
        this.state.selectedSpellUuids = [];
        this.state.activeSpellUuid = "";
        this.state.skillRanks = {
          primary: this._initSkillRanks(),
          secondary: this._initSkillRanks()
        };
        this.state.skillSpecialties = [];
      } else {
        this.state.abilityMethod = "array";
        this.state.abilities = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
      }
      this.render();
    });

    html.find(".bought-feat-inc").click((ev) => {
      ev.preventDefault();
      if (!this.state.level0Mode) return;
      const cur = Math.max(0, Math.floor(Number(this.state.boughtFeats) || 0));
      const cost = level0NextFeatCost(cur);
      const pb = computeLevel0PointBuy(this.state.abilities, cur);
      if (!pb.valid || pb.remaining < cost) {
        ui.notifications.warn(`Need ${cost} stat points to buy another feat (remaining: ${pb.remaining}). Lower an ability score first.`);
        return;
      }
      this.state.boughtFeats = cur + 1;
      this.render();
    });

    html.find(".bought-feat-dec").click((ev) => {
      ev.preventDefault();
      if (!this.state.level0Mode) return;
      const cur = Math.max(0, Math.floor(Number(this.state.boughtFeats) || 0));
      if (cur <= 0) return;
      this.state.boughtFeats = cur - 1;
      this.render();
    });

    html.find(".set-race-filter").click((ev) => {
      ev.preventDefault();
      const filter = ev.currentTarget.dataset.raceFilter;
      if (!filter || !["all", "standard", "nonstandard"].includes(filter)) return;
      this.state.raceFilter = filter;
      this.render();
    });

    html.find("input[data-prop='raceSearch']").on("input", (ev) => {
      const el = ev.currentTarget;
      this.state.raceSearch = el.value;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      Promise.resolve(this.render()).then(() => {
        const next = this.element?.find?.("input[data-prop='raceSearch']")?.[0];
        if (!next) return;
        next.focus();
        if (typeof next.setSelectionRange === "function" && start != null && end != null) {
          next.setSelectionRange(start, end);
        }
      });
    });

    html.find(".race-choice").click(async (ev) => {
      ev.preventDefault();
      const race = ev.currentTarget.dataset.race;
      if (!race) return;
      if (race === "custom") {
        if (!this._allowCustomRace() && this.state.basics.race !== "custom") return;
        this.state.basics.race = "custom";
        this.state.basics.size = this.state.customRace?.size || "med";
        this.state.bonusLanguages = [];
        this.render();
        return;
      }
      if (!CTSDND35.races[race]) return;
      if (CTSDND35.races[race].category === "nonstandard" && !this._allowNonStandardRaces() && this.state.basics.race !== race) return;
      this.state.basics.race = race;
      const expanded = { ...(this.state.expandedRaceParents || {}) };
      const parentKey = CTSDND35.races[race].isVariant
        ? Object.keys(CTSDND35.races).find((key) => String(CTSDND35.races[key]?.label || "").trim().toLowerCase() === String(CTSDND35.races[race].variantOf || "").trim().toLowerCase())
        : race;
      if (parentKey) expanded[parentKey] = true;
      this.state.expandedRaceParents = expanded;
      await hydrateRegisteredRace(race);
      this.state.basics.size = CTSDND35.races[race].size;
      this.state.bonusLanguages = [];
      this.render();
    });

    html.find(".race-variant-toggle").click((ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const key = ev.currentTarget.dataset.parentRace || "";
      if (!key) return;
      const expanded = { ...(this.state.expandedRaceParents || {}) };
      expanded[key] = !expanded[key];
      this.state.expandedRaceParents = expanded;
      this.render();
    });

    html.find(".alignment-choice").click((ev) => {
      ev.preventDefault();
      const alignment = ev.currentTarget.dataset.alignment;
      if (!alignment || !CTSDND35.alignments[alignment]) return;
      this.state.basics.alignment = alignment;
      this.render();
    });

    html.find(".cts-deity-setting").change((ev) => {
      this.state.deitySettingFilter = ev.currentTarget.value || "all";
      this.render();
    });
    html.find(".cts-deity-alignment").change((ev) => {
      this.state.deityAlignmentFilter = ev.currentTarget.value || "all";
      this.render();
    });
    html.find(".cts-deity-sort").change((ev) => {
      this.state.deitySort = ev.currentTarget.value || "setting";
      this.render();
    });
    html.find(".cts-deity-select").change((ev) => {
      const value = String(ev.currentTarget.value ?? "");
      if (value === DEITY_CUSTOM_VALUE) {
        this.state.deityCustomMode = true;
        if (findDeity(this.state.basics.deity)) this.state.basics.deity = "";
        this.render();
        return;
      }
      this.state.deityCustomMode = false;
      this.state.basics.deity = value;
      this.render();
    });
    html.find(".cts-deity-custom").change((ev) => {
      this.state.deityCustomMode = true;
      this.state.basics.deity = String(ev.currentTarget.value ?? "").trim();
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
        if (game.settings.get("cts-dnd-35", "enableGestalt")) {
          if (!this.state.classes.primary || this.state.classes.secondary || this.state.classes.primary === uuid) {
            this._setPrimaryClass(uuid);
          } else {
            this._setSecondaryClass(uuid);
          }
        } else {
          this._addClass(uuid);
        }
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".set-primary-class").click((ev) => {
      ev.preventDefault();
      this._setPrimaryClass(this.state.activeClassUuid);
    });

    html.find(".add-class").click((ev) => {
      ev.preventDefault();
      this._addClass(this.state.activeClassUuid || (this.state.selectedClasses || [])[0]?.uuid || "");
    });

    html.find("input[name='divineWarlock']").change((ev) => {
      this.state.divineWarlock = String(ev.currentTarget.value || "") === "divine";
    });

    html.find(".class-level-inc").click((ev) => {
      ev.preventDefault();
      if (this._tweakMode) return;
      const uuid = ev.currentTarget.dataset.uuid;
      const entry = (this.state.selectedClasses || []).find((c) => c.uuid === uuid);
      if (!entry) return;
      entry.level = Math.max(1, (Number(entry.level) || 1) + 1);
      this._syncPrimaryFromSelected();
      this.render();
    });

    html.find(".class-level-dec").click((ev) => {
      ev.preventDefault();
      if (this._tweakMode) return;
      const uuid = ev.currentTarget.dataset.uuid;
      const entry = (this.state.selectedClasses || []).find((c) => c.uuid === uuid);
      if (!entry) return;
      if ((Number(entry.level) || 1) <= 1) return;
      entry.level = Math.max(1, (Number(entry.level) || 1) - 1);
      this._syncPrimaryFromSelected();
      this.render();
    });

    html.find(".remove-class").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedClasses = (this.state.selectedClasses || []).filter((c) => c.uuid !== uuid);
      this.state.selectedSpellUuids = [];
      this.state.selectedManeuverUuids = [];
      this._syncPrimaryFromSelected();
      const maxDomains = this._getDomainAllowance().total;
      if ((this.state.selectedDomainUuids || []).length > maxDomains) {
        this.state.selectedDomainUuids = (this.state.selectedDomainUuids || []).slice(0, maxDomains);
      }
      const kept = (this.state.selectedDomainUuids || []).length;
      if ((this.state.sacrificedDomains || []).length > Math.max(0, maxDomains - kept)) {
        this.state.sacrificedDomains = (this.state.sacrificedDomains || []).slice(0, Math.max(0, maxDomains - kept));
      }
      this.render();
    });

    html.find(".set-secondary-class").click((ev) => {
      ev.preventDefault();
      this._setSecondaryClass(this.state.activeClassUuid);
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
      this._sacrificeActiveDomain(uuid);
    });

    html.find(".wizard-restore-domain-btn").click((ev) => {
      ev.preventDefault();
      this._restoreSacrificedDomain(ev.currentTarget.dataset.uuid || "", ev.currentTarget.dataset.name || "");
    });

    html.find(".set-template-kind-filter").click((ev) => {
      ev.preventDefault();
      const kind = ev.currentTarget.dataset.templateKind || "all";
      if ((this.state.templateKindFilter || "all") === kind) return;
      this.state.templateKindFilter = kind;
      this.render();
    });

    html.find(".template-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      if (!uuid) return;
      const wasActive = this.state.activeTemplateUuid === uuid;
      this.state.activeTemplateUuid = uuid;
      if (this._isDoubleClick("template", uuid)) {
        const cur = this.state.selectedTemplateUuids || [];
        if (!cur.includes(uuid)) {
          this.state.selectedTemplateUuids = [...cur, uuid];
          this.render();
        }
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".add-template").click((ev) => {
      ev.preventDefault();
      const uuid = this.state.activeTemplateUuid || html.find(".template-choice.active")[0]?.dataset?.uuid || "";
      if (!uuid) return;
      const cur = this.state.selectedTemplateUuids || [];
      if (cur.includes(uuid)) return;
      this.state.selectedTemplateUuids = [...cur, uuid];
      this.render();
    });

    html.find(".remove-template").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      this.state.selectedTemplateUuids = (this.state.selectedTemplateUuids || []).filter((u) => u !== uuid);
      if (this.state.templateAbilityChoices?.[uuid]) {
        const next = { ...this.state.templateAbilityChoices };
        delete next[uuid];
        this.state.templateAbilityChoices = next;
      }
      this.render();
    });

    html.find(".template-ability-choice").change((ev) => {
      const uuid = ev.currentTarget.dataset.uuid || "";
      const key = ev.currentTarget.dataset.key || "";
      if (!uuid || !key) return;
      const tpl = this.templateChoices.find((row) => row.uuid === uuid);
      const picks = templateAbilityPickCount(tpl || { name: ev.currentTarget.dataset.templateName || "" }, this._templateChoiceHd || Math.max(1, this._getTotalCharacterLevel(game.settings.get("cts-dnd-35", "enableGestalt"))));
      const current = [...(this.state.templateAbilityChoices?.[uuid] || [])];
      let next = current;
      if (picks === 1) next = [key];
      else if (ev.currentTarget.checked) next = current.includes(key) ? current : [...current, key].slice(0, picks);
      else next = current.filter((row) => row !== key);
      this.state.templateAbilityChoices = { ...(this.state.templateAbilityChoices || {}), [uuid]: next };
      this.render();
    });

    html.find(".wizard-remove-domain-btn").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedDomainUuids = (this.state.selectedDomainUuids || []).filter((u) => u !== uuid);
      this.render();
    });

    html.find(".set-starting-gold-mode").click((ev) => {
      ev.preventDefault();
      const mode = ev.currentTarget.dataset.goldMode || "average";
      this.state.startingGold = { ...(this.state.startingGold || {}), mode };
      this.render();
    });

    html.find(".roll-starting-gold-btn").click(async (ev) => {
      ev.preventDefault();
      const formula = ev.currentTarget.dataset.formula || "4d4*10";
      try {
        const roll = new foundry.dice.Roll(formula);
        await roll.evaluate();
        const total = Math.max(0, Number(roll.total) || 0);
        this.state.startingGold = { ...(this.state.startingGold || {}), mode: "roll", rolledGp: total };
        this.render();
      } catch (err) {
        console.warn("CTS 3.5e | Failed rolling starting gold:", err);
      }
    });

    html.find(".equipment-choice, .equipment-cart-choice").click((ev) => {
      if (ev.target.closest("input, button")) return;
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      if (!uuid) return;
      const size = purchaseSize(ev.currentTarget.dataset.size);
      const wasActive = this.state.activeEquipmentUuid === uuid && purchaseSize(this.state.activeEquipmentSize) === size;
      this.state.activeEquipmentUuid = uuid;
      this.state.activeEquipmentSize = size;
      if (!wasActive) this.render();
    });

    html.find(".set-equipment-type-filter").click((ev) => {
      ev.preventDefault();
      const next = ev.currentTarget.dataset.equipmentType || "all";
      if ((this.state.equipmentTypeFilter || "all") === next) return;
      this.state.equipmentTypeFilter = next;
      this.render();
    });

    html.find(".wizard-merchant-buy").click((ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const qty = html.find(`input[data-buy-qty="${uuid}"]`).val();
      this._buyStartingGear(uuid, qty);
    });

    html.find(".wizard-merchant-sell").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const size = purchaseSize(ev.currentTarget.dataset.size);
      const line = (this.state.startingPurchases || []).find((entry) => entry.uuid === uuid && purchaseSize(entry.size) === size);
      if (!line) return;
      const qtyInput = ev.currentTarget.closest("tr")?.querySelector("input[data-sell-qty]");
      const qty = clampPurchaseQty(qtyInput?.value) || 1;
      const nextQty = Math.max(0, (Number(line.qty) || 0) - qty);
      this.state.startingPurchases = nextQty > 0
        ? setPurchaseQty(this.state.startingPurchases, uuid, nextQty, size)
        : removePurchase(this.state.startingPurchases, uuid, size);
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

    html.find(".set-feat-tab").click((ev) => {
      ev.preventDefault();
      const tab = ev.currentTarget.dataset.featTab === "flaws" ? "flaws" : "feats";
      if (this.state.featTab === tab) return;
      this.state.featTab = tab;
      this.render();
    });

    html.find(".flaw-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeFlawUuid === uuid;
      this.state.activeFlawUuid = uuid;
      if (this._isDoubleClick("flaw", uuid)) {
        this._addFlaw(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".add-flaw").click((ev) => {
      ev.preventDefault();
      this._addFlaw(this.state.activeFlawUuid);
    });

    html.find(".add-feat").click(async (ev) => {
      ev.preventDefault();
      await this._addFeat(this.state.activeFeatUuid);
    });

    html.find(".spell-choice").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid || "";
      const wasActive = this.state.activeSpellUuid === uuid;
      this.state.activeSpellUuid = uuid;
      if (this._isDoubleClick("spell", uuid)) {
        this._addSpell(uuid);
        return;
      }
      if (!wasActive) this.render();
    });

    html.find(".spell-level-toggle").click((ev) => {
      ev.preventDefault();
      const levelKey = String(ev.currentTarget.dataset.level ?? "");
      if (!levelKey) return;
      const now = this.state.spellLevelCollapsed?.[levelKey] === true;
      this.state.spellLevelCollapsed[levelKey] = !now;
      this.render();
    });

    html.find(".add-spell").click((ev) => {
      ev.preventDefault();
      this._addSpell(this.state.activeSpellUuid);
    });

    html.find(".maneuver-choice").click(async (ev) => {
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

    const bindLiveSearch = (prop, apply) => {
      html.find(`input[data-prop='${prop}']`).on("input", (ev) => {
        const el = ev.currentTarget;
        apply(el.value);
        const start = el.selectionStart;
        const end = el.selectionEnd;
        Promise.resolve(this.render()).then(() => {
          const next = this.element?.find?.(`input[data-prop='${prop}']`)?.[0];
          if (!next) return;
          next.focus();
          if (typeof next.setSelectionRange === "function" && start != null && end != null) {
            next.setSelectionRange(start, end);
          }
        });
      });
    };
    bindLiveSearch("featSearch", (value) => { this.state.featSearch = value; });
    bindLiveSearch("flawSearch", (value) => { this.state.flawSearch = value; });

    // Input syncing
    html.find("input, select").change(ev => {
      const el = ev.currentTarget;
      const prop = el.dataset.prop;
      if (prop) {
        if (prop.startsWith("basics.")) {
          const key = prop.split(".")[1];
          this.state.basics[key] = el.value;
          
          // Auto apply race size
          if (key === "race" && CTSDND35.races[el.value]) {
            this.state.basics.size = CTSDND35.races[el.value].size;
            this.state.equipmentSize = "";
          }
        }
        else if (prop.startsWith("customRace.abilities.")) {
          const abil = prop.split(".")[2];
          if (abil) {
            this.state.customRace.abilities[abil] = Math.trunc(Number(el.value) || 0);
          }
        }
        else if (prop.startsWith("customRace.")) {
          const key = prop.split(".")[1];
          if (key === "label") {
            this.state.customRace.label = String(el.value ?? "");
          } else if (key === "size" && CTSDND35.sizes[el.value]) {
            this.state.customRace.size = el.value;
            if (this.state.basics.race === "custom") {
              this.state.basics.size = el.value;
              this.state.equipmentSize = "";
            }
          } else if (key === "speed") {
            this.state.customRace.speed = Math.max(5, Math.floor(Number(el.value) || 30));
          } else if (key === "la") {
            this.state.customRace.la = Math.max(0, Math.floor(Number(el.value) || 0));
          }
        } 
        else if (prop.startsWith("abilities.")) {
          const key = prop.split(".")[1];
          let val = parseInt(el.value, 10);
          if (!Number.isFinite(val)) val = this.state.level0Mode ? 10 : 8;
          if (this.state.level0Mode) {
            val = Math.max(LEVEL0_MIN_SCORE, Math.min(LEVEL0_MAX_SCORE, val));
          } else if (this.state.abilityMethod === "pointbuy") {
            val = Math.max(8, Math.min(18, val));
          } else {
            val = Math.max(3, Math.min(24, val));
          }
          this.state.abilities[key] = val;
        } 
        else if (prop === "abilityMethod") {
          this.state.abilityMethod = el.value;
          if (el.value === "array") this.state.abilities = {str:15, dex:14, con:13, int:12, wis:10, cha:8};
          else if (el.value === "pointbuy") this.state.abilities = {str:8, dex:8, con:8, int:8, wis:8, cha:8};
          else if (el.value === "grid6x6" && !this.state.abilityGrid?.applied) {
            queueMicrotask(() => this._openAbilityGrid());
          }
          // leave "roll" alone until they click the button
        } else if (prop === "classes.primary") {
          if (this.state.classes.primary !== el.value) this.state.selectedSpellUuids = [];
          this.state.classes.primary = el.value;
          if (this.state.classes.secondary === el.value) this.state.classes.secondary = "";
          if (!this.state.classLevels.primary) this.state.classLevels.primary = 1;
        } else if (prop === "classes.secondary") {
          const nextSec = el.value === this.state.classes.primary ? "" : el.value;
          if (this.state.classes.secondary !== nextSec) this.state.selectedSpellUuids = [];
          this.state.classes.secondary = nextSec;
        } else if (prop === "classLevels.primary") {
          this.state.classLevels.primary = Math.max(1, parseInt(el.value) || 1);
        } else if (prop === "classLevels.secondary") {
          this.state.classLevels.secondary = Math.max(0, parseInt(el.value) || 0);
        } else if (prop === "raceSearch") {
          this.state.raceSearch = el.value;
        } else if (prop === "classSearch") {
          this.state.classSearch = el.value;
        } else if (prop === "classBookFilter") {
          this.state.classBookFilter = el.value || "all";
        } else if (prop === "domainSearch") {
          this.state.domainSearch = el.value;
        } else if (prop === "templateSearch") {
          this.state.templateSearch = el.value;
        } else if (prop === "templateRename") {
          this.state.templateRename = Boolean(el.checked);
        } else if (prop === "startingGold.customGp") {
          const val = Math.max(0, Number(el.value) || 0);
          this.state.startingGold = { ...(this.state.startingGold || {}), mode: "custom", customGp: val };
        } else if (prop === "equipmentSearch") {
          this.state.equipmentSearch = el.value;
        } else if (prop === "equipmentSort") {
          this.state.equipmentSort = el.value;
        } else if (prop === "equipmentSize") {
          this.state.equipmentSize = purchaseSize(el.value) || this._characterGearSize();
          this.state.activeEquipmentSize = this.state.equipmentSize;
        } else if (prop === "equipmentBuyQty") {
          this.state.equipmentBuyQty = clampPurchaseQty(el.value) || 1;
        } else if (prop === "featSearch") {
          this.state.featSearch = el.value;
        } else if (prop === "featTypeFilter") {
          this.state.featTypeFilter = el.value;
        } else if (prop === "flawSearch") {
          this.state.flawSearch = el.value;
        } else if (prop === "spellSearch") {
          this.state.spellSearch = el.value;
        } else if (prop === "spellSort") {
          this.state.spellSort = el.value;
        } else if (prop === "spellLevelFilter") {
          this.state.spellLevelFilter = el.value;
        } else if (prop === "spellClassFilter") {
          this.state.spellClassFilter = el.value;
        } else if (prop === "maneuverSearch") {
          this.state.maneuverSearch = el.value;
        } else if (prop === "maneuverDisciplineFilter") {
          this.state.maneuverDisciplineFilter = el.value || "all";
        } else if (prop === "maneuverLevelFilter") {
          this.state.maneuverLevelFilter = el.value || "all";
        } else if (prop.startsWith("skills.")) {
          const [, which, key] = prop.split(".");
          this.state.skillRanks[which][key] = normalizeSkillRanks(el.value);
        }
        this.render();
      }
    });

    // Open 6x6 ability grid window
    html.find(".open-ability-grid").click((ev) => {
      ev.preventDefault();
      this._openAbilityGrid();
    });

    // Roll stats button
    html.find(".roll-stats").click(async ev => {
      this.state.rolls = [];
      const abl = ["str", "dex", "con", "int", "wis", "cha"];
      
      for(let i=0; i<6; i++) {
        const roll = new foundry.dice.Roll("4d6kh3");
        await roll.evaluate();
        this.state.rolls.push(roll.total);
        this.state.abilities[abl[i]] = roll.total;
      }
      this.render();
    });

    // Finish
    html.find(".apply-wizard").click(async ev => {
      ev.preventDefault();
      await this._applyToActor();
    });

    html.find(".skill-inc").click((ev) => {
      ev.preventDefault();
      const which = ev.currentTarget.dataset.which;
      const skill = ev.currentTarget.dataset.skill;
      if (!which || !skill) return;
      if (which === "secondary" && !game.settings.get("cts-dnd-35", "enableGestalt")) return;
      const classSkills = this._classSkillsForTrack(which);
      const hr = getHouseRules();
      const isClassSkill = classSkills.has(classSkillKeyFor(skill));
      const current = Number(this.state.skillRanks[which][skill]) || 0;
      const other = which === "primary" ? (Number(this.state.skillRanks.secondary[skill]) || 0) : (Number(this.state.skillRanks.primary[skill]) || 0);
      const speak = isSpeakLanguageKey(skill);
      const cap = speak
        ? speakLanguageRankCap(this._getTotalCharacterLevel(), this._isClassSkillForSelected(skill), {
          crossClassFullCap: hr.crossClassFullCap,
        })
        : getSkillRankCap(this._getTotalCharacterLevel(), this._isClassSkillForSelected(skill), {
          crossClassFullCap: hr.crossClassFullCap,
        });
      const step = speak
        ? speakLanguageRankStep(current + other, cap)
        : getSkillRankStep(isClassSkill, current + other, cap, this._skillCostOptions());
      if (step <= 0) return;
      const nextCost = speak
        ? (speakLanguagePointCost(isClassSkill, current + step, this._skillCostOptions())
          - speakLanguagePointCost(isClassSkill, current, this._skillCostOptions()))
        : (getSkillPointCost(isClassSkill, current + step, this._skillCostOptions())
          - getSkillPointCost(isClassSkill, current, this._skillCostOptions()));
      if (this._remainingSkillPoints(which) < nextCost) return;
      this.state.skillRanks[which][skill] = speak ? Math.floor(current + step) : normalizeSkillRanks(current + step);
      if (speak) this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, this._speakLanguageRanks());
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
      const which = ev.currentTarget.dataset.which;
      const skill = ev.currentTarget.dataset.skill;
      if (!which || !skill) return;
      if (which === "secondary" && !game.settings.get("cts-dnd-35", "enableGestalt")) return;
      const current = Number(this.state.skillRanks[which][skill]) || 0;
      const classSkills = this._classSkillsForTrack(which);
      const drop = isSpeakLanguageKey(skill)
        ? (current > 0 ? 1 : 0)
        : getSkillRankDrop(classSkills.has(classSkillKeyFor(skill)), current, this._skillCostOptions());
      this.state.skillRanks[which][skill] = isSpeakLanguageKey(skill)
        ? Math.max(0, Math.floor(current - drop))
        : normalizeSkillRanks(Math.max(0, current - drop));
      if (isSpeakLanguageKey(skill)) {
        this.state.learnedLanguages = resizeLanguagePicks(this.state.learnedLanguages, this._speakLanguageRanks());
      }
      this.render();
    });

    html.find("[data-language-bonus]").change((ev) => {
      const slot = Number(ev.currentTarget.dataset.languageBonus);
      this.state.bonusLanguages = resizeLanguagePicks(this.state.bonusLanguages, Math.max(this.state.bonusLanguages.length, slot + 1));
      this.state.bonusLanguages[slot] = ev.currentTarget.value;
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

    html.find(".level-increase-adjust").click((ev) => {
      ev.preventDefault();
      const { ability, delta } = ev.currentTarget.dataset;
      const next = { ...this._levelAbilityIncreases() };
      next[ability] = (next[ability] || 0) + (Number(delta) || 0);
      if (sumAbilityIncreases(next) > this._levelAbilityBudget()) return;
      this.state.levelIncreases = clampAbilityIncreases(next, this._levelAbilityBudget());
      this.render();
    });

    html.find("[data-advance-track], [data-advance-mode]").change((ev) => {
      const el = ev.currentTarget;
      const key = el.dataset.advanceClass || el.dataset.advanceMode;
      const entry = { ...(this.state.advance?.[key] || {}) };
      if (el.dataset.advanceMode) entry.mode = el.value;
      else {
        entry.targets = { ...(entry.targets || {}), [el.dataset.advanceTrack]: el.value };
        entry.byLevel = { ...(entry.byLevel || {}), [el.dataset.advanceTrack]: {} };
      }
      this.state.advance = { ...(this.state.advance || {}), [key]: entry };
      this.render();
    });

    html.find(".remove-feat").click((ev) => {
      ev.preventDefault();
      const index = Number(ev.currentTarget.dataset.index);
      if (Number.isInteger(index) && index >= 0) {
        this.state.selectedFeatUuids = this.state.selectedFeatUuids.filter((_, i) => i !== index);
        this.state.selectedFeatChoices = (this.state.selectedFeatChoices || []).filter((_, i) => i !== index);
      } else {
        const uuid = ev.currentTarget.dataset.uuid;
        const removeAt = this.state.selectedFeatUuids.indexOf(uuid);
        this.state.selectedFeatUuids = this.state.selectedFeatUuids.filter((u) => u !== uuid);
        if (removeAt >= 0) this.state.selectedFeatChoices = (this.state.selectedFeatChoices || []).filter((_, i) => i !== removeAt);
      }
      this.render();
    });

    html.find(".remove-flaw").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedFlawUuids = this.state.selectedFlawUuids.filter((u) => u !== uuid);
      this.render();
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
      const resetClass = ev.currentTarget.dataset.resetClassFilter === "true" && (this.state.classTypeFilter || "all") !== "all";
      if ((this.state.showUnavailable === true) === show && !resetSkill && !resetClass) return;
      this.state.showUnavailable = show;
      if (ev.currentTarget.dataset.resetSkillFilter === "true") this.state.skillFilter = "all";
      if (ev.currentTarget.dataset.resetClassFilter === "true") this.state.classTypeFilter = "all";
      this.render();
    });

    html.find(".set-skill-filter").click((ev) => {
      ev.preventDefault();
      const next = ev.currentTarget.dataset.skillFilter || "all";
      if ((this.state.skillFilter || "all") === next) return;
      this.state.skillFilter = next;
      this.render();
    });

    html.find(".remove-spell").click((ev) => {
      ev.preventDefault();
      const uuid = ev.currentTarget.dataset.uuid;
      this.state.selectedSpellUuids = this.state.selectedSpellUuids.filter((u) => u !== uuid);
      this.render();
    });

    html.find(".ability-inc").click((ev) => {
      ev.preventDefault();
      const ability = ev.currentTarget.dataset.ability;
      if (!ability || !(ability in this.state.abilities)) return;
      const max = this.state.level0Mode ? LEVEL0_MAX_SCORE : (this.state.abilityMethod === "pointbuy" ? 18 : 24);
      const fallback = this.state.level0Mode ? 10 : (this.state.abilityMethod === "pointbuy" ? 8 : 10);
      this.state.abilities[ability] = Math.min(max, (Number(this.state.abilities[ability]) || fallback) + 1);
      this.render();
    });

    html.find(".ability-dec").click((ev) => {
      ev.preventDefault();
      const ability = ev.currentTarget.dataset.ability;
      if (!ability || !(ability in this.state.abilities)) return;
      const min = this.state.level0Mode ? LEVEL0_MIN_SCORE : (this.state.abilityMethod === "pointbuy" ? 8 : 3);
      const fallback = this.state.level0Mode ? 10 : (this.state.abilityMethod === "pointbuy" ? 8 : 10);
      this.state.abilities[ability] = Math.max(min, (Number(this.state.abilities[ability]) || fallback) - 1);
      this.render();
    });

    html.find(".cancel-wizard").click((ev) => {
      ev.preventDefault();
      this.close();
    });
  }

  _openAbilityGrid() {
    if (this._abilityGridApp?.rendered) {
      this._abilityGridApp.raceAbilities = this._getActiveRaceDef().abilities || {};
      this._abilityGridApp.render(false, { focus: true });
      return;
    }
    if (gridHasUnrerolledLowFaces(this.state.abilityGrid?.cells)) {
      this.state.abilityGrid = createEmptyGridState();
      ui.notifications?.info("6×6 grid rolls now reroll 1s and 2s. Roll the grid again.");
    }
    this._abilityGridApp = new AbilityGridApp({
      gridState: this.state.abilityGrid,
      raceAbilities: this._getActiveRaceDef().abilities || {},
      actor: this.actor,
      onApply: ({ abilities, gridState }) => {
        this.state.abilities = { ...this.state.abilities, ...abilities };
        this.state.abilityGrid = gridState;
        this._abilityGridApp = null;
        if (this.rendered) this.render(false);
      }
    });
    this._abilityGridApp.render(true, { focus: true });
  }

  close(options = {}) {
    if (this._abilityGridApp?.rendered) {
      this._abilityGridApp.close();
    }
    this._abilityGridApp = null;
    return super.close(options);
  }

  async _applyToActor() {
    if (this._saving) return;
    this._saving = true;
    try {
      return await this._applyToActorInner();
    } finally {
      this._saving = false;
    }
  }

  async render(force = false, options = {}) {
    if (!canOpenCharacterWizard(this.actor) && actorLooksCreated(this.actor)) {
      ui.notifications?.warn("The Character Wizard is only available until this character gains a level.");
      return this;
    }
    return super.render(force, options);
  }

  async _applyToActorInner() {
    if (!canOpenCharacterWizard(this.actor) && actorLooksCreated(this.actor)) {
      ui.notifications?.warn("The Character Wizard is only available until this character gains a level.");
      return;
    }
    const { basics, abilities } = this.state;
    const isLevel0 = this.state.level0Mode === true;
    const boughtFeats = isLevel0 ? Math.max(0, Math.floor(Number(this.state.boughtFeats) || 0)) : 0;
    const allowGestalt = !isLevel0 && game.settings.get("cts-dnd-35", "enableGestalt");
    const isCustomRace = basics.race === "custom";
    if (!isCustomRace) await hydrateRegisteredRace(basics.race);
    const raceDef = this._getActiveRaceDef();
    if (isCustomRace && !String(this.state.customRace?.label || "").trim()) {
      ui.notifications.warn("Enter a name for your custom race before finishing character creation.");
      return;
    }
    const chosenClasses = this._getChosenClasses(allowGestalt);
    if (!isLevel0 && !chosenClasses.length) {
      ui.notifications.warn("Add at least one class before finishing character creation.");
      return;
    }
    if (allowGestalt && this.state.classes.secondary && this.state.classes.secondary === this.state.classes.primary) {
      ui.notifications.warn("Gestalt secondary class must be different from the primary class.");
      return;
    }
    if (isLevel0) {
      const pb = computeLevel0PointBuy(abilities, boughtFeats);
      if (!pb.valid) {
        ui.notifications.warn(`Zero to Hero base ability scores must be between ${LEVEL0_MIN_SCORE} and ${LEVEL0_MAX_SCORE}.`);
        return;
      }
      if (pb.remaining < 0) {
        ui.notifications.warn(`Zero to Hero point-buy budget exceeded (${pb.remaining} remaining). Lower a stat or refund a bought feat.`);
        return;
      }
    } else if (this.state.abilityMethod === "pointbuy") {
      const pbCost = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 6, 15: 8, 16: 10, 17: 13, 18: 16 };
      let pbSpent = 0;
      for (const a of Object.keys(abilities)) {
        const val = Number(abilities[a]);
        if (!Object.hasOwn(pbCost, val)) {
          ui.notifications.warn("Point-buy ability scores must be between 8 and 18.");
          return;
        }
        pbSpent += pbCost[val];
      }
      if (pbSpent > 25) {
        ui.notifications.warn(`Point-buy budget exceeded (${pbSpent}/25).`);
        return;
      }
    }
    if (this._remainingSkillPoints("primary") < 0 || (allowGestalt && this._remainingSkillPoints("secondary") < 0)) {
      ui.notifications.warn("Skill points are overspent. Adjust allocations before finishing.");
      return;
    }
    const languageError = this._languageSelectionError();
    if (languageError && !this._gmOverrideActive()) {
      this.state.step = /Master Linguist/.test(languageError) ? 8 : 7;
      this.render();
      ui.notifications.warn(languageError);
      return;
    }
    const maxFlaws = normalizeMaxFlaws(game.settings.get("cts-dnd-35", "maxFlawsPerCharacter"));
    if (this.state.selectedFlawUuids.length > maxFlaws) {
      ui.notifications.warn(`You may pick at most ${maxFlaws} flaws.`);
      return;
    }
    if (this.state.selectedFeatUuids.length > this.state.featSlots) {
      ui.notifications.warn(`Too many feats selected (${this.state.selectedFeatUuids.length}/${this.state.featSlots}). Remove a feat or take a flaw before finishing.`);
      return;
    }
    if ((this.state.selectedTemplateUuids || []).length) {
      await this._loadTemplateChoices();
      const hd = this._templateChoiceHd || Math.max(1, this._getTotalCharacterLevel(game.settings.get("cts-dnd-35", "enableGestalt")));
      for (const uuid of this.state.selectedTemplateUuids) {
        const tpl = await this._hydrateTemplateChoice(uuid);
        const picks = templateAbilityPickCount(tpl || {}, hd);
        if (!picks) continue;
        const chosen = this.state.templateAbilityChoices?.[uuid] || [];
        if (chosen.length !== picks) {
          this.state.step = 6;
          this.state.activeTemplateUuid = uuid;
          this.render();
          ui.notifications.warn(`${tpl?.name || "This template"} needs ${picks === 1 ? "1 special ability" : `${picks} special abilities`} chosen to start.`);
          return;
        }
      }
    }
    for (const uuid of this.state.selectedSpellUuids) {
      if (this._gmOverrideActive()) continue;
      if (this._availableSpellLevelsByUuid && !Object.hasOwn(this._availableSpellLevelsByUuid, uuid)) {
        ui.notifications.warn("One or more selected spells are not eligible for the chosen class.");
        return;
      }
    }
    if (!this._gmOverrideActive() && (this.state.isSpontaneousOnly || this.state.spellPickCap > 0)) {
      const totalCap = Number(this.state.spellPickCap) || 0;
      if (this.state.selectedSpellUuids.length > totalCap) {
        ui.notifications.warn(`You may pick at most ${totalCap} starting spells.`);
        return;
      }
      const selectedByLevel = this._selectedSpellCountsByLevel();
      for (const [lvl, count] of Object.entries(selectedByLevel)) {
        const levelCap = Number(this.state.spellPickCapsByLevel?.[lvl]) || 0;
        if (count > levelCap) {
          ui.notifications.warn(`Too many level ${lvl} starting spells selected (${count}/${levelCap}).`);
          return;
        }
      }
    }
    if ((this.state.startingPurchases || []).length) {
      await this._loadEquipmentChoices();
    }
    const applyGold = this._startingGoldContext({
      isLevel0,
      chosenClasses,
      totalLevel: this._getTotalCharacterLevel(allowGestalt) || 1
    });
    if (applyGold.mode === "roll" && !applyGold.hasRoll && (this.state.startingPurchases || []).length) {
      ui.notifications.warn("Roll starting gold before finishing, or clear purchased equipment.");
      return;
    }
    const applyBudget = remainingBudgetCp(
      this._wizardBudgetCp(applyGold),
      this.state.startingPurchases,
      this._equipmentCatalogMap()
    );
    if (applyBudget.overspent) {
      ui.notifications.warn("Starting equipment costs more than your remaining gold. Sell something back or raise starting gold.");
      return;
    }

    const savedActor = actorForPersist(this.actor);
    if (!savedActor) {
      ui.notifications.error("This token was deleted, so the character was not saved. Open the actor from the Actors sidebar and finish character generation there.");
      return;
    }
    const levelIncreases = this._levelAbilityIncreases();
    const racial = isLevel0 ? null : this._racialHitDice();
    const racialBab = this._racialBabFor(racial);
    const sheetActor = this.actor;
    this.actor = savedActor;
    const rebuild = this._rebuildOnApply === true;
    const previousWizardFlag = getCharacterWizardFlag(this.actor);

    try {
    beginToughnessHpBatch();
    if (rebuild) {
      await this._revertWizardGear(previousWizardFlag);
      await this._removeDeselectedWizardItems({ isLevel0, chosenClasses });
    }
    // Apply racial modifiers
    const finalAbilities = foundry.utils.deepClone(abilities);
    if (raceDef && raceDef.abilities) {
      for (let [a, mod] of Object.entries(raceDef.abilities)) {
        finalAbilities[a] += mod;
      }
    }
    for (const [a, n] of Object.entries(levelIncreases)) finalAbilities[a] = (Number(finalAbilities[a]) || 0) + n;

    const raceSpeedToSave = Math.max(5, Math.floor(Number(raceDef?.speed) || 30));
    const updates = {
      name: basics.name,
      "system.details.race": raceDef ? raceDef.label : basics.race,
      "system.details.customRaceAbilities": isCustomRace ? foundry.utils.deepClone(raceDef.abilities) : null,
      "system.details.levelAdjustment": Math.max(0, Math.floor(Number(raceDef?.la) || 0))
        + this.actor.items
          .filter((item) => item.type === "template" && (item.system?.applied === true || item.system?.applied === "true"))
          .reduce((sum, item) => sum + templateLevelAdjustmentDelta(item), 0),
      "system.details.racialHd": Math.max(0, Math.floor(Number(raceDef?.rhd) || 0)),
      "system.details.appliedRaceAbilities": {
        str: Math.trunc(Number(raceDef?.abilities?.str) || 0),
        dex: Math.trunc(Number(raceDef?.abilities?.dex) || 0),
        con: Math.trunc(Number(raceDef?.abilities?.con) || 0),
        int: Math.trunc(Number(raceDef?.abilities?.int) || 0),
        wis: Math.trunc(Number(raceDef?.abilities?.wis) || 0),
        cha: Math.trunc(Number(raceDef?.abilities?.cha) || 0),
      },
      ...racialIdentityUpdates(raceDef ? raceDef.label : basics.race, this.actor.system?.details),
      "system.details.gender": basics.gender || "male",
      "system.details.alignment": basics.alignment,
      "system.details.deity": basics.deity,
      ...this._languageApplyPatch(),
      "system.traits.size": isCustomRace ? raceDef.size : basics.size,
      "system.attributes.speed.land.base": raceSpeedToSave,
      "system.spellcasting.classes": rebuild ? {} : foundry.utils.deepClone(this.actor.system?.spellcasting?.classes || {}),
      "flags.cts-dnd-35.level0Origin": isLevel0,
      "flags.cts-dnd-35.level0PendingFreeLevel1": isLevel0,
      "flags.cts-dnd-35.level0BoughtFeats": boughtFeats
    };

    for (let a of ["str", "dex", "con", "int", "wis", "cha"]) {
      updates[`system.abilities.${a}.value`] = finalAbilities[a];
      if (!this._increasesBakedIn) updates[`system.rules.progression.abilityIncreases.${a}`] = levelIncreases[a] || 0;
    }
    if (racial) updates["system.details.racialBab"] = racialBab;

    {
      const purchases = this.state.startingPurchases || [];
      const budgetCp = this._wizardBudgetCp(applyGold);
      const spent = remainingBudgetCp(budgetCp, purchases, this._equipmentCatalogMap());
      const remainingCp = Math.max(0, spent.remainingCp);
      if (applyGold.mode === "none") {
        if (purchases.length) updates["system.currency"] = walletFromCp(remainingCp);
      } else if (applyGold.mode === "roll" && !applyGold.hasRoll) {
        // Leave existing currency until the player rolls starting gold.
      } else if (budgetCp > 0 || purchases.length) {
        updates["system.currency"] = walletFromCp(remainingCp);
      }
    }

    for (const key of Object.keys(characterSkillCatalog())) {
      const secondaryRanks = allowGestalt ? (this.state.skillRanks.secondary[key] || 0) : 0;
      const ranks = normalizeSkillRanks((this.state.skillRanks.primary[key] || 0) + secondaryRanks);
      updates[`system.skills.${key}.ranks`] = ranks;
      if (!rebuild) updates[`system.skills.${key}.misc`] = 0;
      updates[`system.skills.${key}.classSkill`] = this._isClassSkillForSelected(key);
    }
    if (rebuild) {
      const keepSpecialties = new Set((this.state.skillSpecialties || []).map((spec) => spec.key));
      for (const key of Object.keys(this.actor.system?.skills || {})) {
        if (isSpecialtySkillKey(key) && !keepSpecialties.has(key)) updates[`system.skills.-=${key}`] = null;
      }
    }
    for (const spec of this.state.skillSpecialties || []) {
      const secondaryRanks = allowGestalt ? (this.state.skillRanks.secondary[spec.key] || 0) : 0;
      const ranks = normalizeSkillRanks((this.state.skillRanks.primary[spec.key] || 0) + secondaryRanks);
      updates[`system.skills.${spec.key}.ranks`] = ranks;
      if (!rebuild) updates[`system.skills.${spec.key}.misc`] = 0;
      updates[`system.skills.${spec.key}.parent`] = spec.parent;
      updates[`system.skills.${spec.key}.specialty`] = spec.specialty;
      updates[`system.skills.${spec.key}.classSkill`] = this._isClassSkillForSelected(spec.key);
    }

    await this.actor.update(updates);
    await syncActorRacialTraits(this.actor);

    // Ensure selected class choices become actual class items with chosen levels.
    const grantedFeatures = [];
    const chosenClassHpEntries = [];
    const appliedClasses = [];
    if (isLevel0) {
      const otherClassIds = this.actor.items
        .filter((i) => i.type === "class" && i.name.toLowerCase() !== "commoner")
        .map((i) => i.id);
      if (otherClassIds.length) {
        await this.actor.deleteEmbeddedDocuments("Item", otherClassIds);
      }
      const existingCommoner = this.actor.items.find((i) => i.type === "class" && i.name.toLowerCase() === "commoner");
      if (existingCommoner) {
        await existingCommoner.update({ "system.level": 0 });
      } else {
        const commonerChoice = this._findCommonerClassChoice();
        const commonerDoc = commonerChoice?.uuid ? await fromUuid(commonerChoice.uuid) : null;
        if (commonerDoc) {
          const classData = commonerDoc.toObject();
          classData.system = classData.system || {};
          classData.system.level = 0;
          await this.actor.createEmbeddedDocuments("Item", [classData]);
        } else {
          await this.actor.createEmbeddedDocuments("Item", [{
            name: "Commoner",
            type: "class",
            img: "icons/svg/mystery-man.svg",
            system: {
              level: 0,
              hitDie: "d4",
              bab: "low",
              saves: { fort: "low", ref: "low", will: "low" },
              skillRanksPerLevel: 2,
              classSkills: ["Climb", "Craft", "Handle Animal", "Jump", "Listen", "Profession", "Ride", "Spot", "Swim", "Use Rope"]
            }
          }]);
        }
      }
    } else {
      for (const cls of chosenClasses) {
        const classDoc = await fromUuid(cls.uuid);
        if (!classDoc) continue;
        chosenClassHpEntries.push({ hitDie: classDoc.system?.hitDie || "d8", level: cls.level });
        const existing = this.actor.items.find((i) => i.type === "class" && i.name.toLowerCase() === classDoc.name.toLowerCase());
        if (existing) {
          await existing.update({ "system.level": cls.level });
        } else {
          const classData = classDoc.toObject();
          classData.system = classData.system || {};
          hydrateClassSystem(classData.name, classData.system);
          classData.system.level = cls.level;
          await this.actor.createEmbeddedDocuments("Item", [classData]);
        }
        hydrateClassSystem(classDoc.name, classDoc.system);
        appliedClasses.push({ name: classDoc.name, type: "class", flags: classDoc.flags, system: { ...classDoc.system, level: cls.level } });
        const spellcastingGain = getSpellcastingProgression(classDoc.system, classDoc.name, cls.level, this.actor.system?.spellcasting);
        if (spellcastingGain) {
          updates["system.spellcasting.classes"][spellcastingGain.key] = spellcastingGain.data;
        }
        grantedFeatures.push(...getClassFeatureGrants(classDoc.system, 0, cls.level).map((f) => ({ ...f, className: classDoc.name })));
      }
    }
    const postClassUpdates = { "system.spellcasting.classes": updates["system.spellcasting.classes"] };
    const castingPlan = planFor(appliedClasses, {}, this._progressionRules());
    for (const c of castingPlan.casters) {
      const rows = updates["system.spellcasting.classes"];
      if (c.profile.special) {
        if (rows[c.key] && c.effectiveLevel !== c.classLevel) {
          const gain = getSpellcastingProgression(c.doc.system, c.doc.name, c.effectiveLevel, {});
          if (gain) rows[c.key] = { ...gain.data, classLevel: c.classLevel };
        }
        continue;
      }
      rows[c.key] = storedCastingRow(c);
    }
    for (const a of castingPlan.advancers) {
      const saved = this.state.advance?.[a.key];
      if (!saved && !a.tracks.length) continue;
      const base = `system.rules.progression.advance.${a.key}`;
      postClassUpdates[`${base}.mode`] = saved?.mode || "auto";
      for (const t of a.tracks) {
        if (saved?.targets?.[t.id] || t.target) postClassUpdates[`${base}.targets.${t.id}`] = saved?.targets?.[t.id] || t.target;
        const old = this.actor.system?.rules?.progression?.advance?.[a.key]?.byLevel?.[t.id] || {};
        for (const l of Object.keys(old)) {
          if (!saved?.byLevel?.[t.id]?.[l]) postClassUpdates[`${base}.byLevel.${t.id}.-=${l}`] = null;
        }
      }
    }
    const hasFrail = this.state.selectedFlawUuids.some((uuid) => {
      const f = this.flawChoices.find((entry) => entry.uuid === uuid);
      return f && /^frail(?:\s*\(flaw\))?$/i.test(String(f.name || "").trim());
    });
    if (isLevel0) {
      const startingHp = computeLevel0CommonerHp(finalAbilities.con, { hasFrail });
      const hp = rebuild ? preservedHitPoints(this.actor, startingHp) : { max: startingHp, value: startingHp };
      postClassUpdates["system.attributes.hp.max"] = hp.max;
      postClassUpdates["system.attributes.hp.value"] = hp.value;
    } else {
      let startingHp = computeStartingHp(chosenClassHpEntries, finalAbilities.con, { gestalt: allowGestalt });
      if (startingHp > 0) {
        if (hasFrail) {
          const totalLevels = allowGestalt
            ? Math.max(0, ...chosenClassHpEntries.map((c) => Number(c.level) || 0))
            : chosenClassHpEntries.reduce((sum, c) => sum + (Number(c.level) || 0), 0);
          startingHp = Math.max(0, startingHp - totalLevels);
        }
        const racialHp = racialHitDiceHp(racial, Math.floor(((Number(finalAbilities.con) || 10) - 10) / 2), { maximizeFirst: false });
        startingHp += racialHp;
        if (racialHp || this.actor.system?.rules?.progression?.racial?.hpApplied) postClassUpdates["system.rules.progression.racial.hpApplied"] = racialHp;
        const hp = rebuild ? preservedHitPoints(this.actor, startingHp) : { max: startingHp, value: startingHp };
        postClassUpdates["system.attributes.hp.max"] = hp.max;
        postClassUpdates["system.attributes.hp.value"] = hp.value;
      }
    }
    if (!isLevel0 && getHouseRules().divineHealingWarlock && this._chosenIncludesWarlock(chosenClasses)) {
      postClassUpdates["system.spellcasting.warlock.divine"] = this.state.divineWarlock === true;
      postClassUpdates["system.spellcasting.warlock.divineLocked"] = true;
    }
    await this.actor.update(postClassUpdates, { ctsWarlockDivineChoice: true });

    const featItems = [];
    const existingFeatNames = new Set(this.actor.items.filter((i) => i.type === "feat").flatMap((i) => {
      const keys = [i.name.toLowerCase()];
      if (isFlawItem(i)) keys.push(normalizeFlawName(i.name));
      return keys.filter(Boolean);
    }));
    const raceSpeed = Number(raceDef?.speed) || 30;
    for (const uuid of this.state.selectedFlawUuids) {
      const flawDoc = await fromUuid(uuid);
      if (!flawDoc) continue;
      const flawMeta = this.flawChoices.find((f) => f.uuid === uuid);
      if (flawMeta) {
        const check = this._checkFlawEligibility(flawMeta, finalAbilities, raceSpeed, this._projectedKnownFeatNames());
        if (!check.ok) continue;
      }
      const key = flawDoc.name.toLowerCase();
      const flawKey = normalizeFlawName(flawDoc.name);
      if (existingFeatNames.has(key) || (flawKey && existingFeatNames.has(flawKey))) continue;
      existingFeatNames.add(key);
      if (flawKey) existingFeatNames.add(flawKey);
      featItems.push(flawDoc.toObject());
    }
    const ownedCopies = new Map();
    for (const i of this.actor.items.filter((item) => item.type === "feat")) {
      const key = String(i.name || "").toLowerCase();
      ownedCopies.set(key, (ownedCopies.get(key) || 0) + 1);
    }
    for (const [index, uuid] of this.state.selectedFeatUuids.entries()) {
      const featDoc = await fromUuid(uuid);
      if (!featDoc) continue;
      const featMeta = this.featChoices.find((f) => f.uuid === uuid);
      if (featMeta) {
        const check = this._evaluateWizardFeatPrerequisites(featMeta, finalAbilities);
        if (!check.ok && !this._gmOverrideActive()) continue;
      }
      const featData = featDoc.toObject();
      applyFeatChoiceToData(featData, this.state.selectedFeatChoices?.[index] || "");
      const featKey = String(featData.name || "").toLowerCase();
      if (canAddFeatCopy(featData)) {
        const owned = ownedCopies.get(featKey) || 0;
        if (owned > 0) ownedCopies.set(featKey, owned - 1);
        else featItems.push(featData);
        continue;
      }
      if (existingFeatNames.has(featKey)) continue;
      existingFeatNames.add(featKey);
      featItems.push(featData);
    }
    if (featItems.length) {
      await this.actor.createEmbeddedDocuments("Item", featItems);
    }
    if (!isLevel0 && (this.state.selectedDomainUuids || []).length) {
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
    if (!isLevel0) {
      const sacrificedNames = (this.state.sacrificedDomains || []).map((d) => String(d.name || "").trim()).filter(Boolean);
      const sacrificedKeys = new Set(sacrificedNames.map((name) => name.toLowerCase()));
      const dropIds = this.actor.items
        .filter((item) => isDomainItem(item) && sacrificedKeys.has(String(item.name || "").trim().toLowerCase()))
        .map((item) => item.id);
      if (dropIds.length) await this.actor.deleteEmbeddedDocuments("Item", dropIds);
      await this.actor.setFlag("cts-dnd-35", "sacrificedDomains", sacrificedNames);
    }
    if (this.state.selectedSpellUuids.length) {
      const existingSpellNames = new Set(this.actor.items.filter((i) => i.type === "spell").map((i) => i.name.toLowerCase()));
      const spellItems = [];
      const spellCasters = castingPlan.casters
        .filter((c) => c.doc && this._spellcastingModeForClass(c.doc) !== "infusion")
        .map((c) => ({ doc: c.doc, maxLevel: c.psionic ? c.maxSpellLevel : this._maxSpellLevelForClass(c.doc, c.effectiveLevel) }));
      for (const uuid of this.state.selectedSpellUuids) {
        const spellDoc = await fromUuid(uuid);
        if (!spellDoc) continue;
        if (existingSpellNames.has(spellDoc.name.toLowerCase())) continue;
        const choice = this.spellChoices.find((row) => row.uuid === uuid);
        const spellData = choice?.invocation || spellDoc.type === "feature"
          ? invocationSpellItemData(spellDoc, "Warlock")
          : spellDoc.toObject();
        const resolvedLevel = this._availableSpellLevelsByUuid?.[uuid];
        if (resolvedLevel !== undefined) {
          spellData.system = spellData.system || {};
          spellData.system.spellLevel = Number(resolvedLevel) || 0;
        }
        if (!choice?.invocation && spellDoc.type !== "feature") {
          const owner = casterForSpell(spellDoc, spellCasters, this.state.spellPickTargets?.[uuid] || "")
            || (choice ? casterForSpell(choice, spellCasters, this.state.spellPickTargets?.[uuid] || "") : null)
            || (spellCasters.length === 1 ? spellCasters[0] : null);
          if (owner) {
            assignCasterClass(spellData, owner.doc.name);
            if (owner.level !== undefined) spellData.system.spellLevel = owner.level;
          }
        }
        spellItems.push(spellData);
        existingSpellNames.add(spellDoc.name.toLowerCase());
      }
      if (spellItems.length) await this.actor.createEmbeddedDocuments("Item", spellItems);
    }
    if ((this.state.selectedManeuverUuids || []).length) {
      await this._loadManeuverChoices();
      const adeptRows = this._martialAdeptRows(this._getChosenClasses(!isLevel0 && game.settings.get("cts-dnd-35", "enableGestalt")));
      const selected = (this.state.selectedManeuverUuids || [])
        .map((uuid) => this.maneuverChoices.find((row) => row.uuid === uuid))
        .filter(Boolean);
      const remaining = [...selected];
      for (const adept of adeptRows) {
        const forClass = [];
        for (let i = remaining.length - 1; i >= 0; i -= 1) {
          const allowed = maneuverAllowedForAdept(remaining[i], adept.kind, adept.level, {
            allowAnyDiscipline: this._gmOverrideActive(),
          });
          if (!allowed.ok && !this._gmOverrideActive()) continue;
          forClass.push(remaining[i]);
          remaining.splice(i, 1);
        }
        await addMartialManeuversToActor(this.actor, forClass, { kind: adept.kind, level: adept.level });
      }
    }
    await this._grantArtificerInfusions();
    await syncActorClassGrants(this.actor);
    let appliedGear = [];
    if ((this.state.startingPurchases || []).length) {
      appliedGear = await this._applyStartingPurchases();
    }
    appliedGear = appliedGear.concat(await grantClassStartingGear(this.actor));
    if (grantedFeatures.length) {
      const existingFeatureNames = new Set(this.actor.items.filter((i) => i.type === "feature").map((i) => i.name.toLowerCase()));
      const featureItems = [];
      for (const f of grantedFeatures) {
        const key = f.name.toLowerCase();
        if (existingFeatureNames.has(key)) continue;
        existingFeatureNames.add(key);
        featureItems.push({
          name: f.name,
          type: "feature",
          img: "icons/svg/book.svg",
          system: {
            description: `<p>Granted by ${f.className} at class level ${f.level}.</p>`,
            source: f.className,
            featureType: "class",
            classSource: f.className
          }
        });
      }
      if (featureItems.length) await this.actor.createEmbeddedDocuments("Item", featureItems);
    }
    if ((this.state.selectedTemplateUuids || []).length) {
      const existingTemplateNames = new Set(
        this.actor.items.filter((i) => i.type === "template").map((i) => String(i.name || "").trim().toLowerCase())
      );
      const shouldRename = Boolean(this.state.templateRename);
      for (const uuid of this.state.selectedTemplateUuids) {
        const tplDoc = await fromUuid(uuid);
        if (!tplDoc || tplDoc.type !== "template") continue;
        const key = String(tplDoc.name || "").trim().toLowerCase();
        const chosenAbilities = this.state.templateAbilityChoices?.[uuid] || [];
        if (existingTemplateNames.has(key)) {
          const embedded = this.actor.items.find((item) => item.type === "template" && String(item.name || "").trim().toLowerCase() === key);
          if (embedded && chosenAbilities.length) {
            await embedded.update({ "system.chosenSpecialAbilities": chosenAbilities });
            await reconcileTemplateAbilityChoices(this.actor, embedded);
          }
          continue;
        }
        existingTemplateNames.add(key);
        const tplData = tplDoc.toObject();
        tplData.system = normalizeTemplateSystem(tplData.system);
        tplData.system.applied = false;
        tplData.system.snapshot = null;
        tplData.system.chosenSpecialAbilities = chosenAbilities;
        const created = await this.actor.createEmbeddedDocuments("Item", [tplData]);
        const embedded = created?.[0];
        if (embedded) {
          await applyTemplateToActor(this.actor, embedded, { rename: shouldRename, applyStats: true, chosenAbilities, promptChoices: false });
        }
      }
    }
    if (this.actor.type === "character") {
      await raiseCharacterXpToEclFloor(this.actor);
    }

    await rebaseToughnessHp(this.actor);

    await this.actor.setFlag("cts-dnd-35", CHARACTER_WIZARD_FLAG, nextCharacterWizardFlagAfterApply(this.actor, {
      startingGold: {
        mode: this.state.startingGold?.mode || "average",
        rolledGp: this.state.startingGold?.rolledGp ?? null,
        customGp: Number(this.state.startingGold?.customGp) || 0
      },
      purchases: (this.state.startingPurchases || []).map((line) => {
        const next = {
          uuid: line.uuid,
          qty: Math.max(0, Math.floor(Number(line.qty) || 0))
        };
        const size = purchaseSize(line.size);
        if (size) next.size = size;
        return next;
      }).filter((line) => line.uuid && line.qty > 0),
      gear: appliedGear
    }, { isLevel0, startingLevel: isLevel0 ? 0 : this._getTotalCharacterLevel(allowGestalt) }));

    savedActor.sheet?.render(true);
    } finally {
      endToughnessHpBatch();
      this.actor = sheetActor;
    }
    if (savedActor !== sheetActor) {
      ui.notifications.info(`Saved ${basics.name} on the world actor because its token was deleted.`);
    } else {
      ui.notifications.info(rebuild
        ? `Character Wizard saved for ${basics.name}.`
        : `Character Wizard completed for ${basics.name}!`);
    }
    this.close();
  }
}
