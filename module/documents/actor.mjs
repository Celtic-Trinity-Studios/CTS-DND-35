/**
 * CTS 3.5e SRD — Actor Document
 * Extends the base Actor class to implement system-specific logic.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { characterSkillCatalog } from "../helpers/imported-skills.mjs";
import { racialCreatureIdentity } from "../helpers/progression-rules.mjs";
import { raceHasNaturallyPsionic, racialProfile } from "../helpers/racial-traits.mjs";
import {
  actorSkillKeys,
  classSkillKeyFor,
  listSkillSpecialties,
  skillDefinitionForKey,
} from "../helpers/skill-specialties.mjs";
import { getAdjustedCarryingLimits, getLoadBandFromWeight } from "../helpers/carrying-capacity.mjs";
import { normalizeMountState, riderUsesMountSpeed } from "../helpers/mount-rules.mjs";
import { cargoCapacityLb, draftSpeedFt, normalizeVehicleState, vehicleCargoLoad, voidShipTacticalSpeed } from "../helpers/vehicle-rules.mjs";
import { inventoryCarriedWeightLb } from "../helpers/containers.mjs";
import { actorHasDomainSpellSlots, getActorDomains, getSacrificedDomains, resolveDomainData } from "../helpers/domains.mjs";
import {
  applySpecialClassDefenses,
  buildSpecialClassState,
  specialClassKind,
} from "../helpers/special-classes.mjs";
import { slowFlawSpeed } from "../helpers/flaws.mjs";
import { summarizeCritFumbleModifiers } from "../helpers/crit-fumble.mjs";
import {
  combineTypedBonus,
  computeMulticlassXpPenalty,
  createTypedBonusPool,
  hasExplicitNpcXp,
  monsterXpForCr,
  xpLevelFromEcl,
  xpToReachNextLevelForCurve,
} from "../helpers/house-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { getActorClassXpSummary, getActorEffectiveCharacterLevel } from "../utils/class-xp.mjs";
import { resetActorEffectBuckets } from "../helpers/modifier-pipeline.mjs";
import { resolveBuffModifierTypes } from "../helpers/spell-automation.mjs";
import {
  agingAdjustments,
  classFeatureList,
  multiclassXpPenalty,
  paceSpeed,
  psionPowerPoints,
  slotLoad,
  experienceForCr,
  sneakDiceForClasses,
  synergyForSkill,
  xpToReachNextLevel,
} from "../helpers/open-rules.mjs";
import { critImmuneType, flurryPenalty, hasPowerfulBuild, monkUnarmedDamage, skillTypedBonus, weaponSizePenalty } from "../helpers/phb-rest.mjs";
import { knowledgeDevotionClassSkillKey } from "../helpers/knowledge-devotion.mjs";
import { getClassFeatureGrants, hydrateClassSystem, normalizeClassSkillKeys, skillRankBonus } from "../helpers/progression-rules.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeMods, getSizeReachFt } from "../helpers/size-rules.mjs";
import { armorCheckPenaltyMagnitude, armorPieceAcBonus, armorSpellFailurePercent } from "../helpers/item-status.mjs";
import {
  bonusSpellsForScore,
  buildSpellDerived,
  buildWeaponDerived,
  formatPreparedLimitMessage,
  getPreparedSpellAllowance,
  normalizeAbilityKey,
  resolveClassCombatProgression,
  slugifyClassKey,
  summarizeConditions,
} from "../helpers/combat-rules.mjs";
import {
  analyzeFeats,
  creatureTypeNotes,
  preparationForClass,
  resolveRoundModifiers,
  resolveTwf,
  turningProfile,
} from "../helpers/table-combat.mjs";
import { wieldsTwoWeaponsOrDouble } from "../helpers/weapon-range.mjs";
import { collectActorItemBonuses } from "../helpers/item-bonuses.mjs";
import { actorHasClassFeature } from "../helpers/martial-maneuvers.mjs";
import { concealmentFromActiveFeatures } from "../helpers/feature-toggles.mjs";
import { templateSkillBonuses } from "../helpers/creature-templates.mjs";
import { runRulesStage } from "../helpers/rules-extensions.mjs";
import { adjustBaseProgression, applyCastingPlan, finishCastingPlan, xpPenaltyClasses } from "../helpers/progression-actor.mjs";
import { actorHitDice } from "../helpers/rules-shared.mjs";
import { effectiveArmor } from "../helpers/gear-runtime.mjs";
import { applyRemainingChanges, applySpellChanges, gatherChanges, poolAbilityChanges, poolScalarChanges } from "../helpers/rules-apply.mjs";

/** 3.5e saving throws always key off these abilities unless a sheet stores an override. */
const SAVE_ABILITY_KEYS = { fort: "con", ref: "dex", will: "wis" };

export class CTSDND35Actor extends Actor {

  /**
   * Reset fields mutated by Active Effects before effects apply each preparation cycle.
   * @override
   */
  prepareBaseData() {
    super.prepareBaseData();
    if (!this.system) return;
    this._ensureSystemData(this.system);
    resetActorEffectBuckets(this.system);
  }

  /** @override */
  async _preUpdate(changed, options, user) {
    const divineChanged = foundry.utils.hasProperty(changed, "system.spellcasting.warlock.divine")
      || foundry.utils.hasProperty(changed, "system.spellcasting.warlock.divineLocked");
    if (divineChanged) {
      const userDoc = user?.isGM != null ? user : game.users?.get(user?.id ?? user);
      const hasWarlock = this.items?.some((item) => item.type === "class" && specialClassKind(item.name) === "warlock");
      const locked = this.system?.spellcasting?.warlock?.divineLocked === true || hasWarlock;
      const creationChoice = options?.ctsWarlockDivineChoice === true
        && this.system?.spellcasting?.warlock?.divineLocked !== true;
      if (locked && !userDoc?.isGM && !creationChoice) {
        foundry.utils.deleteProperty(changed, "system.spellcasting.warlock.divine");
        foundry.utils.deleteProperty(changed, "system.spellcasting.warlock.divineLocked");
        ui.notifications?.warn("Only the GM can change a warlock's divine choice.");
      }
    }
    return super._preUpdate(changed, options, user);
  }

  _ensureSystemData(systemData) {
    if (!systemData) return;

    systemData.abilities ??= {};
    for (const key of Object.keys(CTSDND35.abilities)) {
      systemData.abilities[key] ??= { value: 10, mod: 0, bonus: 0, damage: 0, drain: 0, aging: 0 };
      systemData.abilities[key].value ??= 10;
      systemData.abilities[key].mod ??= 0;
      systemData.abilities[key].bonus ??= 0;
      systemData.abilities[key].damage ??= 0;
      systemData.abilities[key].drain ??= 0;
      systemData.abilities[key].aging ??= 0;
    }

    systemData.attributes ??= {};
    systemData.attributes.hp ??= { value: 0, max: 0, temp: 0, nonlethal: 0, formula: "", tempSources: [] };
    systemData.attributes.hp.formula ??= "";
    systemData.attributes.hp.tempSources ??= [];
    systemData.attributes.negativeLevels ??= 0;
    systemData.attributes.ac ??= { normal: 10, touch: 10, flatFooted: 10, naturalArmor: 0 };
    systemData.attributes.ac.bonuses ??= {};
    systemData.attributes.init ??= { value: 0, bonus: 0, effectBonus: 0, total: 0 };
    systemData.attributes.bab ??= { value: 0, total: 0, attackPenalty: 0, effectBonus: 0 };
    systemData.attributes.grapple ??= { value: 0, total: 0, effectBonus: 0 };
    systemData.attributes.powerfulBuild ??= false;
    systemData.attributes.sr ??= { value: 0, formula: "" };
    systemData.attributes.speed ??= {};
    systemData.attributes.speed.land ??= { base: 30, total: 30, effectBonus: 0 };
    systemData.attributes.speed.fly ??= { base: 0, total: 0, maneuverability: "average" };
    systemData.attributes.speed.swim ??= { base: 0, total: 0 };
    systemData.attributes.speed.climb ??= { base: 0, total: 0 };
    systemData.attributes.speed.burrow ??= { base: 0, total: 0 };
    systemData.attributes.savingThrows ??= {};
    for (const [key, ability] of Object.entries(SAVE_ABILITY_KEYS)) {
      const save = (systemData.attributes.savingThrows[key] ??= {});
      save.base ??= 0;
      save.bonus ??= 0;
      save.effectBonus ??= 0;
      save.total ??= 0;
      if (!save.ability) save.ability = ability;
    }

    systemData.details ??= {};
    systemData.details.level ??= { value: 0, xp: 0, xpNext: 0 };
    systemData.details.race ??= "";
    systemData.details.alignment ??= "";
    systemData.details.deity ??= "";
    systemData.details.groups ??= "";
    systemData.details.factionAffiliations ??= [];
    systemData.details.raceTradeMods ??= [];
    systemData.details.raceModsSelling ??= [];
    systemData.details.biography ??= "";
    systemData.details.notes ??= "";
    systemData.details.age ??= "";
    systemData.details.gender ??= "";
    systemData.details.height ??= "";
    systemData.details.weight ??= "";
    systemData.details.eyes ??= "";
    systemData.details.hair ??= "";
    systemData.details.languages ??= "";
    systemData.details.languageBuild ??= { bonus: [], learned: [], masterLinguist: [], extra: [], literacyBought: false, masterLinguistTakenLevel: 0 };
    systemData.details.languageBuild.bonus = Array.isArray(systemData.details.languageBuild.bonus)
      ? systemData.details.languageBuild.bonus
      : [];
    systemData.details.languageBuild.learned = Array.isArray(systemData.details.languageBuild.learned)
      ? systemData.details.languageBuild.learned
      : [];
    systemData.details.languageBuild.masterLinguist = Array.isArray(systemData.details.languageBuild.masterLinguist)
      ? systemData.details.languageBuild.masterLinguist
      : [];
    systemData.details.languageBuild.extra = Array.isArray(systemData.details.languageBuild.extra)
      ? systemData.details.languageBuild.extra
      : [];
    systemData.details.languageBuild.literacyBought =
      systemData.details.languageBuild.literacyBought === true ||
      systemData.details.languageBuild.literacyBought === "true";
    systemData.details.languageBuild.masterLinguistTakenLevel = Math.max(
      0,
      Math.floor(Number(systemData.details.languageBuild.masterLinguistTakenLevel) || 0),
    );
    systemData.details.literate ??= true;
    systemData.details.favoredClass ??= "";
    systemData.details.racialFavoredClass ??= "";
    systemData.details.appliedRaceAbilities ??= null;
    systemData.details.laBuyoffXp ??= 0;
    systemData.details.laBuyoffPercent ??= 0;
    systemData.details.levelAdjustment ??= 0;
    if (systemData.details.levelXpPercent === undefined) systemData.details.levelXpPercent = null;
    systemData.details.creatureType ??= "";
    systemData.details.creatureSubtype ??= "";
    systemData.details.humanoidSubtype ??= "";
    systemData.details.status ??= { notes: "", vitality: "normal", conditions: {} };
    systemData.details.status.notes ??= "";
    systemData.details.status.vitality ??= "normal";
    systemData.details.status.conditions ??= {};
    for (const { key } of CTSDND35.statusConditions) {
      systemData.details.status.conditions[key] ??= false;
      systemData.details.status.conditions[key] =
        systemData.details.status.conditions[key] === true ||
        systemData.details.status.conditions[key] === "true";
    }

    // Legacy XP field used by older PC templates — mirror into level.xp once.
    if (this.type === "character" && systemData.details.xpValue != null && Number(systemData.details.level?.xp) === 0) {
      systemData.details.level.xp = Number(systemData.details.xpValue) || 0;
    }
    if (this.type === "character" || this.type === "npc" || this.type === "trap" || this.type === "object" || this.type === "vehicle") {
      systemData.details.spellCraftingXpPool = Math.max(0, Math.floor(Number(systemData.details.spellCraftingXpPool) || 0));
    }
    if (this.type === "trap") {
      systemData.details.trap ??= { kind: "mechanical", searchDc: 20, disableDc: 20, attackBonus: 0, damage: "1d6", reset: "manual" };
    }
    if (this.type === "object") {
      systemData.details.object ??= { hardness: 5, breakDc: 15 };
    }
    systemData.details.mount = normalizeMountState(systemData.details.mount);
    if (this.type === "vehicle") {
      systemData.details.vehicle = normalizeVehicleState(systemData.details.vehicle);
      systemData.details.object ??= { hardness: systemData.details.vehicle.hardness, breakDc: 15 + systemData.details.vehicle.hardness };
    }
    systemData.traits ??= {};
    systemData.traits.quadruped =
      systemData.traits.quadruped === true ||
      systemData.traits.quadruped === "true" ||
      systemData.details.mount.quadruped === true;
    systemData.traits.size ??= "med";
    systemData.traits.reachOverride ??= null;
    systemData.traits.encumbrance ??= "none";
    systemData.traits.difficultTerrain =
      systemData.traits.difficultTerrain === true ||
      systemData.traits.difficultTerrain === "true";
    systemData.traits.senses ??= {
      darkvision: 0,
      lowLightVision: false,
      blindsense: 0,
      blindsight: 0,
      tremorsense: 0,
      scent: false,
      notes: "",
    };
    systemData.traits.polymorph ??= {
      enabled: false,
      str: 10,
      dex: 10,
      con: 10,
      notes: "",
    };

    systemData.details.literate =
      systemData.details.literate === true || systemData.details.literate === "true";
    systemData.traits.senses.lowLightVision =
      systemData.traits.senses.lowLightVision === true ||
      systemData.traits.senses.lowLightVision === "true";
    systemData.traits.senses.scent =
      systemData.traits.senses.scent === true || systemData.traits.senses.scent === "true";
    systemData.traits.polymorph.enabled =
      systemData.traits.polymorph.enabled === true ||
      systemData.traits.polymorph.enabled === "true";
    systemData.traits.applyRacialAdjustments =
      systemData.traits.applyRacialAdjustments === true ||
      systemData.traits.applyRacialAdjustments === "true";
    systemData.traits.applyAgingTable =
      systemData.traits.applyAgingTable === true ||
      systemData.traits.applyAgingTable === "true";
    systemData.details.ageCategory ??= "";

    systemData.currency ??= { cp: 0, sp: 0, gp: 0, pp: 0 };
    systemData.skills ??= {};
    systemData.spellcasting ??= {};
    systemData.spellcasting.classes ??= {};
    systemData.spellcasting.arcaneSpellFailureTotal ??= 0;
    systemData.spellcasting.summary ??= [];
    systemData.spellcasting.warlock ??= {};
    systemData.spellcasting.warlock.divine ??= false;
    systemData.spellcasting.warlock.divineLocked ??= false;
    systemData.attributes.encumbrance ??= {};
    if (!Array.isArray(systemData.attributes.dr)) systemData.attributes.dr = [];
    systemData.attributes.energy ??= {};
    systemData.attributes.energy.resist ??= {};
    systemData.attributes.energy.immune ??= {};
    for (const key of ["fire", "cold", "acid", "electricity", "sonic"]) {
      systemData.attributes.energy.resist[key] ??= 0;
      systemData.attributes.energy.immune[key] =
        systemData.attributes.energy.immune[key] === true ||
        systemData.attributes.energy.immune[key] === "true";
    }
    systemData.attributes.combat ??= {};
    const combat = systemData.attributes.combat;
    combat.posture ??= "normal";
    combat.coverSelf ??= "none";
    combat.coverTarget ??= "none";
    combat.powerAttack ??= 0;
    combat.combatExpertise ??= 0;
    combat.aooSpent ??= 0;
    combat.concentrationDc ??= 15;
    combat.sneakAttack = combat.sneakAttack === true || combat.sneakAttack === "true";
    combat.manyshot = combat.manyshot === true || combat.manyshot === "true";
    combat.distracted = combat.distracted === true || combat.distracted === "true";
    combat.flurry = combat.flurry === true || combat.flurry === "true";
    combat.underwater = combat.underwater === true || combat.underwater === "true";
    combat.flatFooted = combat.flatFooted === true || combat.flatFooted === "true";
    combat.standardLeft = combat.standardLeft !== false && combat.standardLeft !== "false";
    combat.moveLeft = combat.moveLeft !== false && combat.moveLeft !== "false";
    combat.swiftLeft = combat.swiftLeft !== false && combat.swiftLeft !== "false";
    systemData.details.gestalt = systemData.details.gestalt === true || systemData.details.gestalt === "true";
    systemData.details.fractional = systemData.details.fractional === true || systemData.details.fractional === "true";
    systemData.details.combineSlots = systemData.details.combineSlots === true || systemData.details.combineSlots === "true";
    systemData.details.skillTricks ??= "";
    systemData.details.rebuildLog ??= "";
    systemData.details.region ??= "";
    systemData.details.reputation = Math.floor(Number(systemData.details.reputation) || 0);
    combat.shieldSpell = combat.shieldSpell === true || combat.shieldSpell === "true";
    combat.delayed = combat.delayed === true || combat.delayed === "true";
    combat.readied = combat.readied === true || combat.readied === "true";
    combat.teleported = combat.teleported === true || combat.teleported === "true";
    systemData.attributes.fortification = Math.max(0, Math.floor(Number(systemData.attributes.fortification) || 0));
    systemData.attributes.energy.vulnerable ??= {};
    for (const key of ["fire", "cold", "acid", "electricity", "sonic"]) {
      systemData.attributes.energy.vulnerable[key] =
        systemData.attributes.energy.vulnerable[key] === true ||
        systemData.attributes.energy.vulnerable[key] === "true";
    }
    const storedConcealment = this._source?.system?.attributes?.combat?.concealment ?? combat.concealment;
    combat.concealmentBase = Math.max(0, Math.floor(Number(storedConcealment) || 0));
    combat.concealmentFromFeatures = concealmentFromActiveFeatures(this.items);
    combat.concealment = Math.max(combat.concealmentBase, combat.concealmentFromFeatures);
    systemData.attributes.turning ??= {};
    systemData.attributes.turning.expended ??= 0;

    if (this.type === "npc") {
      systemData.merchant ??= {
        enabled: false,
        purchaseOnly: false,
        buyMultiplier: 1,
        sellMultiplier: 0.5,
      };
      systemData.questGiver ??= {
        enabled: false,
        quests: [],
      };
    }
  }

  /**
   * @override
   * Compute derived data after items and effects are applied.
   */
  prepareDerivedData() {
    const actorData = this;
    const systemData = actorData.system;
    this._ensureSystemData(systemData);
    systemData.rules ??= {};
    systemData.attributes.combat.toggles ??= {};
    systemData.attributes.traits = {};
    systemData.attributes.immunities = {};
    systemData.attributes.hitDice = 0;
    systemData.attributes.hitDice = actorHitDice(this);
    runRulesStage("beforePrepare", this, systemData);

    this._applyBuffPrePass(systemData);
    this._applyItemAbilityBonuses(systemData);
    this._prepareAbilities(systemData);
    runRulesStage("afterAbilities", this, systemData);

    if (actorData.type === "character") {
      const identity = racialProfile(systemData.details?.race).identity
        || racialCreatureIdentity(systemData.details?.race);
      if (identity) {
        if (!String(systemData.details.creatureType || "").trim()) {
          systemData.details.creatureType = identity.creatureType;
        }
        if (!String(systemData.details.creatureSubtype || "").trim() && identity.creatureSubtype) {
          systemData.details.creatureSubtype = identity.creatureSubtype;
        }
      }
      this._prepareCharacterData(actorData, systemData);
    }
    if (actorData.type === "npc" || actorData.type === "trap" || actorData.type === "object" || actorData.type === "vehicle") this._prepareNpcData(actorData, systemData);

    const nl = Math.max(0, Math.floor(Number(systemData.attributes?.negativeLevels) || 0));
    systemData.attributes.negativeLevels = nl;

    this._applyBuffItemModifiers(systemData);
    this._applyFeatBonuses(systemData);
    this._prepareEncumbrance(systemData);
    this._applyItemBonuses(systemData);
    applyRemainingChanges(systemData, this._ctsChanges ?? gatherChanges(this, systemData), { stackAll: Boolean(getHouseRules().stackAllBonuses) });
    this._ctsChanges = null;
    this._applyConditionModifiers(systemData, nl);
    this._applyCritFumbleModifiers(systemData);
    runRulesStage("beforeCombatStats", this, systemData);

    this._prepareSpeed(systemData);
    this._applyMountAndVehicleSpeed(systemData);
    this._prepareCombatStats(systemData, nl);
    this._applyRoundModifiers(systemData);
    runRulesStage("afterCombatStats", this, systemData);
    this._prepareSkills(systemData, nl);
    runRulesStage("afterSkills", this, systemData);
    this._prepareSpellcasting(systemData);
    applySpellChanges(systemData);
    this._prepareSpecialClasses(systemData);
    runRulesStage("afterSpellcasting", this, systemData);
    this._prepareAttacksAndSpells(systemData);
    systemData.attributes.typeNotes = creatureTypeNotes(systemData.details?.creatureType || systemData.traits?.type);

    this._prepareProgress(actorData, systemData);
    systemData.details.xpMulticlassHint = this._multiclassXpHint(actorData, systemData);
    systemData.attributes.hp.tempSourcesSum = this._sumTempHpSources(systemData);
    runRulesStage("afterPrepare", this, systemData);
  }

  /**
   * Condition score penalties are applied in _prepareAbilities. This pass adds check, AC, and speed flags.
   */
  _applyConditionModifiers(systemData, nl) {
    const flags = systemData.attributes.conditionFlags || summarizeConditions(systemData.details?.status?.conditions);
    systemData.attributes.conditionFlags = flags;
    systemData.attributes.conditionNotes = flags.notes;
    const check = Math.floor(flags.checkPenalty) || 0;
    for (const key of ["fort", "ref", "will"]) {
      const save = systemData.attributes.savingThrows[key];
      if (save) save.effectBonus -= check;
    }
    systemData.attributes.attackRollPenalty = nl + (Math.floor(flags.attackPenalty) || 0);
    systemData.attributes.damageRollPenalty = Math.floor(flags.damagePenalty) || 0;
    systemData.attributes.abilityCheckPenalty = check;
    systemData.attributes.speed.land.conditionHalves = Math.floor(flags.speedHalves) || 0;
    systemData.attributes.ac.conditionPenalty = Math.floor(flags.acPenalty) || 0;
    systemData.attributes.ac.dexMode = flags.dexMode || "normal";
    systemData.attributes.ac.prone = !!flags.prone;
  }

  _applyCritFumbleModifiers(systemData) {
    const raw = this.flags?.["cts-dnd-35"]?.critFumbleEffects;
    const list = Array.isArray(raw) ? raw : [];
    const summary = summarizeCritFumbleModifiers(list);
    systemData.attributes.critFumbleEffects = list.map((entry) => ({
      id: entry.id,
      title: entry.title || "Effect",
      kind: entry.kind === "fumble" ? "fumble" : "crit",
      roundsLeft: entry.roundsLeft ?? null,
      note: entry.note || "",
    }));
    if (!list.length) return;
    if (summary.acBonus) {
      systemData.attributes.ac.bonuses.misc += summary.acBonus;
    }
    if (summary.attackBonus) {
      systemData.attributes.attackRollPenalty -= summary.attackBonus;
    }
    if (summary.damageBonus) {
      systemData.attributes.damageRollPenalty -= summary.damageBonus;
    }
    if (summary.speedHalves) {
      systemData.attributes.speed.land.conditionHalves =
        (Math.floor(systemData.attributes.speed.land.conditionHalves) || 0) + summary.speedHalves;
    }
    if (summary.flatFooted && (systemData.attributes.ac.dexMode || "normal") === "normal" && !systemData.attributes.traits?.uncannyDodge && !actorHasClassFeature(this, /(?:^|\b)uncanny dodge\b/i)) {
      systemData.attributes.ac.dexMode = "loseBonus";
    }
  }

  _applyFeatBonuses(systemData) {
    const feats = analyzeFeats(this.items);
    systemData.attributes.featProfile = feats;
    const notes = [];
    if (feats.combatCasting) {
      notes.push("Combat Casting +4 Concentration when casting defensively or grappling");
    }
    if (feats.dodge) {
      notes.push("Dodge +1 AC against the designated opponent");
    }
    systemData.attributes.hp.toughnessBonus = Math.max(0, Math.floor(Number(feats.toughnessHp) || 0));
    if (systemData.attributes.hp.toughnessBonus) {
      notes.push(`Toughness +${systemData.attributes.hp.toughnessBonus} HP`);
    }

    // Imported character flaws
    if (feats.flawMeagerFortitude) {
      systemData.attributes.savingThrows.fort.effectBonus -= 3;
      notes.push("Meager Fortitude −3 Fortitude");
    }
    if (feats.flawPoorReflexes) {
      systemData.attributes.savingThrows.ref.effectBonus -= 3;
      notes.push("Poor Reflexes −3 Reflex");
    }
    if (feats.flawWeakWill) {
      systemData.attributes.savingThrows.will.effectBonus -= 3;
      notes.push("Weak Will −3 Will");
    }
    if (feats.flawUnreactive) {
      systemData.attributes.init.effectBonus -= 6;
      notes.push("Unreactive −6 Initiative");
    }
    if (feats.flawVulnerable) {
      systemData.attributes.ac.bonuses.misc -= 1;
      notes.push("Vulnerable −1 AC");
    }
    if (feats.flawInattentive) {
      if (systemData.skills?.lis) systemData.skills.lis.effectBonus -= 4;
      if (systemData.skills?.spt) systemData.skills.spt.effectBonus -= 4;
      notes.push("Inattentive −4 Listen & Spot");
    }
    if (feats.flawFeeble) {
      for (const key of actorSkillKeys(systemData.skills)) {
        const def = skillDefinitionForKey(key, systemData.skills);
        if ((def?.ability === "str" || def?.ability === "dex" || def?.ability === "con") && systemData.skills?.[key]) {
          systemData.skills[key].effectBonus -= 2;
        }
      }
      notes.push("Feeble −2 Str/Dex/Con skill & ability checks");
    }
    if (feats.flawNoncombatant) notes.push("Noncombatant −2 melee attacks");
    if (feats.flawShaky) notes.push("Shaky −2 ranged attacks");
    if (feats.flawFrail) notes.push("Frail −1 HP/level (min 0 gained)");
    if (feats.flawMurkyEyed) notes.push("Murky-Eyed: roll concealment miss chance twice");
    if (feats.flawPathetic) notes.push("Pathetic −2 to one chosen ability score");
    if (feats.flawSlow) notes.push("Slow: base land speed halved");

    systemData.attributes.featNotes = notes;

    const dex = systemData.abilities?.dex?.mod || 0;
    const pool = feats.combatReflexes ? 1 + Math.max(0, dex) : 1;
    const spent = Math.max(0, Math.floor(Number(systemData.attributes.combat?.aooSpent) || 0));
    systemData.attributes.aoo = { pool, spent, remaining: Math.max(0, pool - spent) };
  }

  _applyItemAbilityBonuses(systemData) {
    for (const ability of Object.values(systemData.abilities ?? {})) {
      if (ability && typeof ability === "object") ability.featBonus = 0;
    }
    const bonuses = collectActorItemBonuses(this.items, systemData);
    for (const [key, ability] of Object.entries(systemData.abilities ?? {})) {
      if (!ability || typeof ability !== "object") continue;
      ability.featBonus = Math.trunc(Number(bonuses.abilities?.[key]) || 0);
    }
  }

  _applyItemBonuses(systemData) {
    const bonuses = collectActorItemBonuses(this.items, systemData);
    systemData.attributes.itemBonuses = bonuses;
    systemData.attributes.itemAttackBonus = Math.trunc(Number(bonuses.attack) || 0);
    systemData.attributes.itemDamageBonus = Math.trunc(Number(bonuses.damage) || 0);
    systemData.attributes.itemMeleeAttackBonus = Math.trunc(Number(bonuses.meleeAttack) || 0);
    systemData.attributes.itemMeleeDamageBonus = Math.trunc(Number(bonuses.meleeDamage) || 0);
    systemData.attributes.init.effectBonus += Math.trunc(Number(bonuses.init) || 0);
    systemData.attributes.savingThrows.fort.effectBonus += Math.trunc(Number(bonuses.fort) || 0);
    systemData.attributes.savingThrows.ref.effectBonus += Math.trunc(Number(bonuses.ref) || 0);
    systemData.attributes.savingThrows.will.effectBonus += Math.trunc(Number(bonuses.will) || 0);
    systemData.attributes.ac.bonuses.dodge += Math.trunc(Number(bonuses.dodge) || 0);
    systemData.attributes.ac.bonuses.naturalArmor += Math.trunc(Number(bonuses.naturalArmor) || 0);
    if (bonuses.dr) {
      systemData.attributes.dr ??= [];
      const bypass = String(bonuses.drBypass || "");
      const amount = Math.trunc(Number(bonuses.dr) || 0);
      const already = systemData.attributes.dr.some((row) => String(row?.source || "") === "Class feature" && String(row?.bypass || "") === bypass && Number(row?.amount) >= amount);
      if (!already) systemData.attributes.dr.push({ amount, bypass, source: "Class feature" });
    }
    systemData.attributes.ac.bonuses.shield += Math.trunc(Number(bonuses.shield) || 0);
    systemData.attributes.ac.bonuses.misc += Math.trunc(Number(bonuses.ac) || 0);
    systemData.attributes.grapple.effectBonus += Math.trunc(Number(bonuses.grapple) || 0);
    systemData.attributes.speed.land.effectBonus += Math.trunc(Number(bonuses.landSpeed) || 0);
    if (bonuses.steadySpeed) systemData.attributes.speed.land.steadySpeed = true;
    if (bonuses.chaToSaves) {
      const cha = Math.max(0, Math.floor(Number(systemData.abilities?.cha?.mod) || 0));
      if (cha) {
        systemData.attributes.savingThrows.fort.effectBonus += cha;
        systemData.attributes.savingThrows.ref.effectBonus += cha;
        systemData.attributes.savingThrows.will.effectBonus += cha;
      }
    }

    const senses = systemData.traits?.senses;
    if (senses) {
      let dark = Math.max(Math.floor(Number(senses.darkvision) || 0), Math.floor(Number(bonuses.darkvision) || 0));
      const darkAdd = Math.floor(Number(bonuses.darkvisionAdd) || 0);
      if (darkAdd && dark > 0) dark += darkAdd;
      const darkDouble = Math.max(0, Math.floor(Number(bonuses.darkvisionDouble) || 0));
      if (darkDouble && dark > 0) dark *= 2 ** darkDouble;
      if (dark > Math.floor(Number(senses.darkvision) || 0)) senses.darkvision = dark;
      if (bonuses.lowLight) senses.lowLightVision = true;
      const blind = Math.max(0, Math.floor(Number(bonuses.blindsense) || 0));
      if (blind > Math.floor(Number(senses.blindsense) || 0)) senses.blindsense = blind;
    }
    if (bonuses.sr && Math.floor(Number(systemData.attributes.sr.value) || 0) > 0) {
      systemData.attributes.sr.value = Math.floor(Number(systemData.attributes.sr.value) || 0) + Math.trunc(Number(bonuses.sr) || 0);
    }

    systemData.skills ??= {};
    for (const key of Object.keys(characterSkillCatalog(systemData.skills))) {
      systemData.skills[key] ??= { ranks: 0, misc: 0, effectBonus: 0, classSkill: false };
      systemData.skills[key].effectBonus ??= 0;
    }

    const applySkill = (key, amount) => {
      if (!amount) return;
      if (systemData.skills?.[key]) {
        systemData.skills[key].effectBonus = Math.floor(Number(systemData.skills[key].effectBonus) || 0) + amount;
        return;
      }
      const parent = String(key).split("--")[0];
      if (parent !== key) {
        systemData.skills[key] = { ranks: 0, misc: 0, effectBonus: amount, classSkill: false, parent };
        return;
      }
    };
    for (const [key, amount] of Object.entries(bonuses.skills || {})) {
      applySkill(key, Math.trunc(Number(amount) || 0));
      if (!String(key).includes("--")) {
        for (const spec of listSkillSpecialties(systemData.skills, key)) applySkill(spec.key, Math.trunc(Number(amount) || 0));
      }
    }
    for (const item of this.items) {
      if (item?.type !== "template") continue;
      const applied = item.system?.applied === true || item.system?.applied === "true";
      if (!applied) continue;
      for (const [key, amount] of Object.entries(templateSkillBonuses(item))) {
        const bonus = Math.trunc(Number(amount) || 0);
        applySkill(key, bonus);
        if (!String(key).includes("--")) {
          for (const spec of listSkillSpecialties(systemData.skills, key)) applySkill(spec.key, bonus);
        }
      }
    }
    const applyAbilitySkills = (ability, amount) => {
      if (!amount) return;
      for (const key of actorSkillKeys(systemData.skills)) {
        const def = skillDefinitionForKey(key, systemData.skills);
        if (def?.ability === ability) applySkill(key, amount);
      }
    };
    applyAbilitySkills("str", Math.trunc(Number(bonuses.strSkills) || 0));
    applyAbilitySkills("dex", Math.trunc(Number(bonuses.dexSkills) || 0));

    const notes = systemData.attributes.featNotes || [];
    if (bonuses.init) notes.push(`Initiative ${bonuses.init > 0 ? "+" : ""}${bonuses.init}`);
    if (bonuses.landSpeed) notes.push(`Speed ${bonuses.landSpeed > 0 ? "+" : ""}${bonuses.landSpeed} ft`);
    systemData.attributes.featNotes = notes;
  }

  _applyRoundModifiers(systemData) {
    const feats = systemData.attributes.featProfile || {};
    const round = resolveRoundModifiers(systemData.attributes.combat, feats, systemData.attributes.bab?.total || 0);
    systemData.attributes.round = round;
    systemData.attributes.attackRollPenalty -= round.attack;
    const dexMode = systemData.attributes.ac.dexMode || "normal";
    const roundDodge = dexMode === "normal" ? round.dodge : 0;
    const meleeBefore = systemData.attributes.ac.vsMelee;
    const rangedBefore = systemData.attributes.ac.vsRanged;
    systemData.attributes.ac.normal += roundDodge + round.ac;
    systemData.attributes.ac.touch += roundDodge + round.ac;
    systemData.attributes.ac.flatFooted += round.ac;
    const shift = roundDodge + round.ac;
    systemData.attributes.ac.vsMelee = (meleeBefore ?? systemData.attributes.ac.normal - shift) + shift;
    systemData.attributes.ac.vsRanged = (rangedBefore ?? systemData.attributes.ac.normal - shift) + shift;
    if (round.cannotAttack && systemData.attributes.conditionFlags) {
      systemData.attributes.conditionFlags.cannotAttack = true;
    }
  }

  /**
   * Pre-pass over active Buff items for ability score bonuses and size steps,
   * so derived modifiers, AC, reach, grapple, Hide, encumbrance, and weapon dice
   * all reflect active buffs (e.g. Enlarge Person, Bull's Strength) without
   * mutating persisted base ability scores or `system.traits.size`.
   */
  _applyBuffPrePass(systemData) {
    const nz = (x) => Math.trunc(Number(x) || 0);
    const stackAll = Boolean(getHouseRules().stackAllBonuses);
    const seenBuffs = new Set();
    const abilityKeys = ["str", "dex", "con", "int", "wis", "cha"];
    const pool = createTypedBonusPool({ stackAll });
    let sizeSteps = 0;

    for (const item of this.items) {
      if (item.type !== "buff") continue;
      const active = item.system.active === true || item.system.active === "true";
      if (!active) continue;
      const buffName = String(item.name || "").trim().toLowerCase();
      if (!stackAll && buffName && seenBuffs.has(buffName)) continue;
      if (buffName) seenBuffs.add(buffName);
      const m = item.system.modifiers || {};
      const { modifierTypes, defaultType } = resolveBuffModifierTypes(item);
      for (const k of abilityKeys) {
        const val = nz(m[k]);
        if (!val) continue;
        const bType = Object.prototype.hasOwnProperty.call(modifierTypes, k) ? modifierTypes[k] : defaultType;
        pool.add(k, val, bType);
      }
      sizeSteps += nz(m.sizeSteps);
    }
    poolAbilityChanges(pool, gatherChanges(this, systemData).active);

    for (const [k, ability] of Object.entries(systemData.abilities ?? {})) {
      if (ability && typeof ability === "object") {
        ability.buffBonus = pool.total(k);
      }
    }

    const baseSize = String(this._source?.system?.traits?.size ?? systemData.traits?.size ?? "med").trim() || "med";
    const baseIdx = getSizeIndex(baseSize);
    const effectiveSize = sizeSteps !== 0 && baseIdx >= 0 ? getSizeKey(baseIdx + sizeSteps) : baseSize;
    systemData.traits.size = baseSize;
    systemData.traits.baseSize = baseSize;
    systemData.traits.sizeSteps = sizeSteps;
    systemData.traits.effectiveSize = effectiveSize;
    systemData.traits.effectiveSizeLabel = getSizeLabel(effectiveSize);
  }

  /**
   * Sum numeric modifiers from Buff items marked active (parallel to Active Effects).
   */
  _applyBuffItemModifiers(systemData) {
    const acb = systemData.attributes.ac.bonuses;
    const nz = (x) => Math.floor(Number(x) || 0);
    const stackAll = Boolean(getHouseRules().stackAllBonuses);
    const seenBuffs = new Set();
    const pool = createTypedBonusPool({ stackAll });
    const skillKeys = actorSkillKeys(systemData.skills);
    const scalarKeys = [
      "attack",
      "meleeAttack",
      "rangedAttack",
      "damage",
      "fort",
      "ref",
      "will",
      "init",
      "bab",
      "grapple",
      "landSpeed",
    ];
    for (const item of this.items) {
      if (item.type !== "buff") continue;
      const active = item.system.active === true || item.system.active === "true";
      if (!active) continue;
      const buffName = String(item.name || "").trim().toLowerCase();
      if (!stackAll && buffName && seenBuffs.has(buffName)) continue;
      if (buffName) seenBuffs.add(buffName);
      const m = item.system.modifiers || {};
      const { modifierTypes, defaultType } = resolveBuffModifierTypes(item);
      const typeFor = (key) => (Object.prototype.hasOwnProperty.call(modifierTypes, key) ? modifierTypes[key] : defaultType);
      const stackTyped = (key, val) => {
        acb[key] = combineTypedBonus(acb[key], val, { stackAll });
      };
      acb.dodge += nz(m.dodge);
      stackTyped("armor", nz(m.armor));
      stackTyped("shield", nz(m.shield));
      stackTyped("naturalArmor", nz(m.naturalArmor));
      stackTyped("deflection", nz(m.deflection));
      stackTyped("insight", nz(m.insight));
      stackTyped("luck", nz(m.luck));
      stackTyped("sacred", nz(m.sacred));
      stackTyped("profane", nz(m.profane));
      acb.circumstance += nz(m.circumstance);
      stackTyped("morale", nz(m.morale));
      acb.misc += nz(m.ac) + nz(m.acMisc);
      for (const k of scalarKeys) {
        const val = nz(m[k]);
        if (val) pool.add(k, val, typeFor(k));
      }
      const allSk = nz(m.allSkills);
      if (allSk) {
        const allSkType = typeFor("allSkills");
        for (const key of skillKeys) {
          pool.add(`skill:${key}`, allSk, allSkType);
        }
      }
      const sk = m.skills || {};
      const skTypes = modifierTypes.skills && typeof modifierTypes.skills === "object" ? modifierTypes.skills : {};
      if (sk && typeof sk === "object") {
        for (const [k, v] of Object.entries(sk)) {
          const val = nz(v);
          if (!val) continue;
          const skType = Object.prototype.hasOwnProperty.call(skTypes, k) ? skTypes[k] : defaultType;
          if (systemData.skills[k]) pool.add(`skill:${k}`, val, skType);
          // A bonus keyed to Craft / Perform / Profession also applies to that skill's specialties.
          for (const spec of listSkillSpecialties(systemData.skills, k)) {
            pool.add(`skill:${spec.key}`, val, skType);
          }
        }
      }
    }
    this._ctsChanges = gatherChanges(this, systemData);
    poolScalarChanges(pool, this._ctsChanges.active, systemData, skillKeys, listSkillSpecialties);
    systemData.attributes.buffMeleeDamageBonus = pool.total("meleeDamage");
    systemData.attributes.buffRangedDamageBonus = pool.total("rangedDamage");
    systemData.attributes.buffAttackBonus = pool.total("attack");
    systemData.attributes.buffMeleeAttackBonus = pool.total("meleeAttack");
    systemData.attributes.buffRangedAttackBonus = pool.total("rangedAttack");
    systemData.attributes.buffDamageBonus = pool.total("damage");
    systemData.attributes.savingThrows.fort.effectBonus += pool.total("fort");
    systemData.attributes.savingThrows.ref.effectBonus += pool.total("ref");
    systemData.attributes.savingThrows.will.effectBonus += pool.total("will");
    systemData.attributes.init.effectBonus += pool.total("init");
    systemData.attributes.bab.effectBonus += pool.total("bab");
    systemData.attributes.grapple.effectBonus += pool.total("grapple");
    systemData.attributes.speed.land.effectBonus += pool.total("landSpeed");
    for (const key of skillKeys) {
      const bonus = pool.total(`skill:${key}`);
      if (bonus) systemData.skills[key].effectBonus += bonus;
    }
  }

  _inventoryWeightLb() {
    return inventoryCarriedWeightLb(this.items, getHouseRules().itemWeightPercent);
  }

  static _normalizeCheckPenaltyMag(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n) || n === 0) return 0;
    return Math.abs(n);
  }

  /**
   * Equipped armor/shields: lowest max Dex (Infinity if uncapped), summed ACP magnitude, summed ASF %.
   */
  _equippedArmorDerived() {
    let lowestMaxDex = Number.POSITIVE_INFINITY;
    let acpSum = 0;
    let asfSum = 0;
    for (const armor of this.items.filter((i) => i.type === "armor")) {
      if (!armor.system.equipped) continue;
      const worn = effectiveArmor(armor);
      if (armor.system.armorType === "shield") {
        acpSum += armorCheckPenaltyMagnitude(worn);
        asfSum += armorSpellFailurePercent(worn);
        continue;
      }
      const md = worn.maxDex;
      if (md != null && md !== "") {
        const cap = Math.max(0, Number(md));
        if (cap < lowestMaxDex) lowestMaxDex = cap;
      }
      acpSum += armorCheckPenaltyMagnitude(worn);
      asfSum += armorSpellFailurePercent(worn);
    }
    return { lowestMaxDex, acpSum, asfSum };
  }

  static _loadTierRank(t) {
    const o = { light: 0, medium: 1, heavy: 2, overload: 3, none: 0 };
    return o[t] ?? 0;
  }

  static _worseLoadTier(a, b) {
    return CTSDND35Actor._loadTierRank(a) >= CTSDND35Actor._loadTierRank(b) ? a : b;
  }

  _traitEncumbranceTier(systemData) {
    const e = String(systemData.traits?.encumbrance || "none");
    if (e === "overload") return "overload";
    if (e === "heavy") return "heavy";
    if (e === "medium") return "medium";
    return "light";
  }

  _armorBodyWorstTier() {
    let worst = "light";
    for (const armor of this.items.filter((i) => i.type === "armor")) {
      if (!armor.system.equipped || armor.system.armorType === "shield") continue;
      const t = effectiveArmor(armor).armorType;
      worst = CTSDND35Actor._worseLoadTier(worst, t === "heavy" ? "heavy" : t === "medium" ? "medium" : "light");
    }
    return worst;
  }

  /**
   * Resolve speed / max-Dex / check columns from encumbrance automation setting.
   */
  _resolveEncumbranceTiers(systemData, weightBand, mode) {
    const traitT = this._traitEncumbranceTier(systemData);
    const armorT = this._armorBodyWorstTier();

    if (mode === "manual") {
      return {
        speedTier: CTSDND35Actor._worseLoadTier(traitT, "light"),
        weightRuleTier: "light",
        displayWeightBand: weightBand,
      };
    }
    if (mode === "weight") {
      const speedTier = CTSDND35Actor._worseLoadTier(weightBand, armorT);
      return { speedTier, weightRuleTier: weightBand, displayWeightBand: weightBand };
    }
    const speedTier = CTSDND35Actor._worseLoadTier(CTSDND35Actor._worseLoadTier(weightBand, armorT), traitT);
    return { speedTier, weightRuleTier: weightBand, displayWeightBand: weightBand };
  }

  _prepareEncumbrance(systemData) {
    const strScore = systemData.abilities?.str?.effective ?? systemData.abilities?.str?.value ?? 10;
    const sizeKey = systemData.traits?.effectiveSize || systemData.traits?.size || "med";
    const limits = getAdjustedCarryingLimits(strScore, sizeKey, {
      quadruped: systemData.traits?.quadruped === true,
    });
    const weightLb = this._inventoryWeightLb();
    const weightBand = getLoadBandFromWeight(weightLb, limits);
    const { lowestMaxDex, acpSum, asfSum } = this._equippedArmorDerived();

    const mode =
      typeof game !== "undefined" && game.settings?.get
        ? game.settings.get("cts-dnd-35", "encumbranceMode")
        : "merge";
    const loadBandForRules = mode === "manual" ? "light" : weightBand;
    const loadFx = CTSDND35.loadEncumbranceEffects[loadBandForRules] || CTSDND35.loadEncumbranceEffects.light;
    const loadMaxDexCap = loadFx.maxDexBonus === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : loadFx.maxDexBonus;
    const armorDexCap = Number.isFinite(lowestMaxDex) ? lowestMaxDex : Number.POSITIVE_INFINITY;
    const effectiveMaxDexToAc = Math.min(armorDexCap, loadMaxDexCap);

    const loadCheckMag = loadFx.checkPenalty || 0;
    const effectiveCheckPenaltyMag = Math.max(acpSum, loadCheckMag);

    const tierInfo = this._resolveEncumbranceTiers(systemData, weightBand, mode);
    const heavyMax = Math.max(0, Number(limits.heavyMax) || 0);
    const loadPercent = heavyMax > 0 ? Math.round((weightLb / heavyMax) * 100) : 0;
    const loadBarPercent = Math.max(0, Math.min(100, loadPercent));

    systemData.attributes.encumbrance = {
      weightLb,
      weightBand,
      lightMax: limits.lightMax,
      mediumMax: limits.mediumMax,
      heavyMax: limits.heavyMax,
      loadPercent,
      loadBarPercent,
      speedTier: tierInfo.speedTier,
      weightRuleTier: tierInfo.weightRuleTier,
      armorMaxDexCap: Number.isFinite(armorDexCap) ? armorDexCap : null,
      loadMaxDexCap: Number.isFinite(loadMaxDexCap) ? loadMaxDexCap : null,
      effectiveMaxDexToAc: Number.isFinite(effectiveMaxDexToAc) ? effectiveMaxDexToAc : null,
      armorCheckPenalty: acpSum,
      loadCheckPenalty: loadCheckMag,
      effectiveCheckPenaltyMag,
      arcaneSpellFailure: Math.min(100, asfSum),
    };

    systemData.spellcasting.arcaneSpellFailureTotal = systemData.attributes.encumbrance.arcaneSpellFailure;

    systemData.attributes.ac.effectiveMaxDex = Number.isFinite(effectiveMaxDexToAc) ? effectiveMaxDexToAc : null;
    systemData.attributes.skillsCheckPenaltyMag = effectiveCheckPenaltyMag;
  }

  _sumTempHpSources(systemData) {
    const arr = systemData.attributes?.hp?.tempSources;
    if (!Array.isArray(arr)) return 0;
    return arr.reduce((s, row) => s + (Math.floor(Number(row?.amount)) || 0), 0);
  }

  /**
   * 3.5e SRD multiclass XP penalty is table-heavy; surface a short reminder when multiclassed.
   */
  _multiclassXpHint(actorData, systemData) {
    if (getHouseRules().classLevelXp) return "";
    const classes = actorData.items.filter((i) => i.type === "class" && (i.system.level || 0) > 0);
    if (classes.length <= 1) return "";
    const names = classes.map((c) => c.name).join(", ");
    const fav = String(systemData.details?.favoredClass || systemData.details?.racialFavoredClass || "").trim();
    const penalty = systemData.details.xpPenalty || { percent: 0, counted: [] };
    const hit = penalty.percent ? `XP penalty ${penalty.percent}% (${penalty.counted.join(", ")}). ` : "No multiclass XP penalty at these levels. ";
    return `${hit}Favored: ${fav || "not set"}. Classes: ${names}.`;
  }

  _prepareProgress(actorData, systemData) {
    const hr = getHouseRules();
    const level = Math.max(0, Math.floor(Number(systemData.details?.level?.value) || 0));
    const isFreeLevel1 = level === 0 && Boolean(actorData.getFlag?.("cts-dnd-35", "level0PendingFreeLevel1"));
    const ecl = getActorEffectiveCharacterLevel(actorData);
    systemData.details.ecl = ecl;
    systemData.details.level.xpNext = isFreeLevel1 ? 0 : xpToReachNextLevelForCurve(xpLevelFromEcl(ecl || level), hr.xpCurve, 1);
    const classItems = actorData.items.filter((item) => item.type === "class");
    const classes = xpPenaltyClasses(classItems);
    const favored = systemData.details?.favoredClass || systemData.details?.racialFavoredClass || "";
    const useClassLevelXp = Boolean(hr.classLevelXp);
    systemData.details.xpPenalty = computeMulticlassXpPenalty(classes, favored, {
      disabled: Boolean(hr.noMulticlassXpPenalty || useClassLevelXp),
    });
    const summary = getActorClassXpSummary(actorData);
    systemData.details.classXp = { enabled: true, ...summary };
    if (useClassLevelXp) {
      systemData.details.classLevelSummary = summary.rows.length
        ? summary.rows.map((r) => (r.isApprentice ? `${r.name} (Training)` : `${r.name} ${r.level}`)).join(" / ")
        : "No classes";
    } else {
      systemData.details.classLevelSummary = "";
    }
    systemData.attributes.classFeatures = classFeatureList(
      actorData.items.filter((item) => item.type === "class"),
      getClassFeatureGrants
    );
    systemData.attributes.slots = slotLoad(actorData.items);
    // Power points are computed with spellcasting (see progression-actor.mjs).
  }

  /**
   * Effective score for one ability (polymorph replaces physical Str/Dex/Con when enabled).
   */
  _effectiveAbilityScore(key, ability, systemData) {
    const poly = systemData.traits?.polymorph;
    const usePoly = poly?.enabled && (key === "str" || key === "dex" || key === "con");
    const useAging = systemData.traits?.applyAgingTable === true;
    const tableAging = useAging ? agingAdjustments(systemData.details?.ageCategory)[key] || 0 : 0;
    const agingPenalty = useAging ? -tableAging : Math.floor(Number(ability.aging) || 0);
    const racial = systemData.traits?.applyRacialAdjustments ? (this._racialAdjustment(systemData, key)) : 0;
    const penal =
      Math.floor(Number(ability.damage) || 0) +
      Math.floor(Number(ability.drain) || 0) +
      Math.floor(Number(ability.burn) || 0) +
      agingPenalty;
    if (usePoly) {
      const rawPoly = poly[key];
      const baseScore = rawPoly == null || rawPoly === "" ? 10 : Math.max(0, Math.floor(Number(rawPoly) || 0));
      const buff = Math.trunc(Number(ability.buffBonus) || 0);
      const result = Math.floor(baseScore + buff - penal);
      return buff < 0 && baseScore - penal >= 1 ? Math.max(1, result) : Math.max(0, result);
    }
    const rawVal = ability.value;
    const parsedVal = rawVal == null || rawVal === "" ? 10 : Number(rawVal);
    const baseVal = Number.isFinite(parsedVal) ? parsedVal : 10;
    const buff = Math.trunc(Number(ability.buffBonus) || 0);
    const beforeBuff = baseVal + (Number(ability.bonus) || 0) + (Number(ability.featBonus) || 0) + racial - penal;
    const result = Math.floor(beforeBuff + buff);
    return buff < 0 && beforeBuff >= 1 ? Math.max(1, result) : Math.max(0, result);
  }

  _racialAdjustment(systemData, key) {
    const label = String(systemData.details?.race || "").trim().toLowerCase();
    if (!label) return 0;
    const match = Object.values(CTSDND35.races).find((race) => race.label.toLowerCase() === label);
    if (match) return Math.floor(Number(match?.abilities?.[key]) || 0);
    return Math.floor(Number(systemData.details?.customRaceAbilities?.[key]) || 0);
  }

  /**
   * Calculate ability modifiers from effective scores.
   * @param {object} systemData
   */
  _prepareAbilities(systemData) {
    for (const [key, ability] of Object.entries(systemData.abilities ?? {})) {
      const eff = this._effectiveAbilityScore(key, ability, systemData);
      ability.effective = eff;
      ability.mod = Math.floor((eff - 10) / 2);
    }

    const flags = summarizeConditions(systemData.details?.status?.conditions);
    systemData.attributes.conditionFlags = flags;
    const str = systemData.abilities.str;
    const dex = systemData.abilities.dex;
    if (str && flags.strPen) {
      str.effective = Math.max(1, str.effective - flags.strPen);
      str.mod = Math.floor((str.effective - 10) / 2);
    }
    if (dex && flags.dexPen) {
      dex.effective = Math.max(1, dex.effective - flags.dexPen);
      dex.mod = Math.floor((dex.effective - 10) / 2);
    }
  }

  /**
   * Prepare Character-specific derived data.
   */
  _prepareCharacterData(actorData, systemData) {
    const classItems = actorData.items.filter((i) => i.type === "class");
    let totalLevel = 0;
    for (const cls of classItems) {
      totalLevel += cls.system.level || 0;
    }
    systemData.details.level.value = totalLevel;
  }

  /**
   * Prepare NPC-specific derived data.
   */
  _prepareNpcData(actorData, systemData) {
    const classItems = actorData.items.filter((i) => i.type === "class");
    let totalLevel = 0;
    for (const cls of classItems) {
      totalLevel += Math.max(0, Math.floor(Number(cls.system?.level) || 0));
    }
    systemData.details.level.value = totalLevel;

    const cr = systemData.details?.cr ?? systemData.details?.challengeRating;
    const hr = getHouseRules();
    const derived = cr != null && cr !== "" ? monsterXpForCr(cr, hr.xpCurve) : 0;
    const rawExplicit = systemData.details?.xpValue;
    const hasExplicit = hasExplicitNpcXp(rawExplicit);
    systemData.details.xpDerived = derived;
    systemData.details.xpHasOverride = hasExplicit;
    systemData.details.xpAward = hasExplicit ? Math.floor(Number(rawExplicit)) : derived;
  }

  _armorSpeedPenaltyFt() {
    let pen = 0;
    const armorItems = this.items.filter((i) => i.type === "armor");
    for (const armor of armorItems) {
      if (!armor.system.equipped) continue;
      if (armor.system.armorType === "shield") continue;
      const worn = effectiveArmor(armor);
      let sp = worn.speedPenalty;
      if (sp == null || sp === "") {
        const t = worn.armorType;
        if (t === "heavy") sp = 10;
        else if (t === "medium") sp = 5;
        else sp = 0;
      }
      pen += Math.max(0, Number(sp) || 0);
    }
    return pen;
  }

  _prepareSpeed(systemData) {
    const rawLandBase = Math.max(0, Number(systemData.attributes.speed.land.base) || 0);
    const armorPen = this._armorSpeedPenaltyFt();
    if (rawLandBase <= 0) {
      const effectOnly = Math.max(0, Math.floor(Number(systemData.attributes.speed.land.effectBonus) || 0));
      systemData.attributes.speed.land.total = effectOnly;
      systemData.attributes.speed.land.armorPenaltyFt = 0;
    } else {
      const slowed = systemData.attributes.featProfile?.flawSlow || systemData.attributes.itemBonuses?.speedHalf;
      const landBase = slowed ? slowFlawSpeed(rawLandBase) : rawLandBase;
      const steady = systemData.attributes.speed.land.steadySpeed === true;
      const speedArmor = steady ? landBase : Math.max(5, landBase - armorPen);

      const enc = systemData.attributes.encumbrance || {};
      const tier = enc.speedTier || "light";
      let speedLoad = landBase;
      if (tier === "overload") speedLoad = 5;
      else if (!steady && (tier === "medium" || tier === "heavy")) speedLoad = CTSDND35.speedFromLoadEncumbrance(landBase);

      let land = Math.max(5, Math.min(speedArmor, speedLoad));

      if (systemData.traits?.difficultTerrain) land = Math.max(5, Math.floor(land / 2));

      land += Math.floor(Number(systemData.attributes.speed.land.effectBonus) || 0);
      const halves = Math.max(0, Math.floor(Number(systemData.attributes.speed.land.conditionHalves) || 0));
      for (let i = 0; i < halves; i++) land = Math.floor(land / 2);
      land = Math.max(5, land);

      systemData.attributes.speed.land.total = land;
      systemData.attributes.speed.land.armorPenaltyFt = armorPen;
    }
    const enc = systemData.attributes.encumbrance || {};
    const tier = enc.speedTier || "light";

    const loadedSpeed = (base) => {
      if (tier === "overload") return 5;
      if (tier === "medium" || tier === "heavy") return CTSDND35.speedFromLoadEncumbrance(base);
      return base;
    };
    const mode = (key) => {
      let base = Math.max(0, Number(systemData.attributes.speed[key].base) || 0);
      let effect = Math.floor(Number(systemData.attributes.speed[key].effectBonus) || 0);
      if (!base && effect > 0) {
        base = effect;
        effect = 0;
      }
      systemData.attributes.speed[key].total = paceSpeed(base, {
        armorPenalty: armorPen,
        encumberedSpeed: base > 0 ? loadedSpeed(base) : 0,
        effect,
      });
    };
    mode("fly");
    mode("swim");
    mode("climb");
    mode("burrow");

    const sizeKey = systemData.traits?.effectiveSize || systemData.traits?.size || "med";
    const defaultReach = getSizeReachFt(sizeKey);
    const ro = systemData.traits.reachOverride;
    systemData.traits.reachFt =
      ro != null && ro !== "" ? Math.max(0, Number(ro) || 0) : defaultReach;
  }

  _applyMountAndVehicleSpeed(systemData) {
    if (this.type === "vehicle") {
      const vehicle = normalizeVehicleState(systemData.details?.vehicle);
      const cargoWeight = vehicleCargoLoad(this.items, getHouseRules().itemWeightPercent);
      systemData.details.vehicle.cargoWeight = cargoWeight;
      systemData.details.vehicle.cargoCap = cargoCapacityLb(vehicle);
      if (vehicle.kind === "void") {
        const fly = voidShipTacticalSpeed(vehicle);
        systemData.attributes.speed.fly.base = fly;
        systemData.attributes.speed.fly.total = fly;
        systemData.attributes.speed.land.total = 0;
        systemData.details.vehicle.tacticalFt = fly;
        systemData.details.vehicle.airEnvelope = Boolean(vehicle.helmOperatorId);
      } else if (vehicle.kind === "land" && vehicle.draftNeeded) {
        const ids = String(vehicle.draftIds || "").split(/[,\s]+/).filter(Boolean);
        const speeds = ids.map((id) => {
          const draft = typeof game !== "undefined" ? game.actors?.get(id) : null;
          return Number(draft?.system?.attributes?.speed?.land?.total) || 0;
        });
        const drawn = draftSpeedFt(speeds, vehicle.draftNeeded);
        if (drawn > 0) {
          systemData.attributes.speed.land.total = drawn;
          systemData.details.vehicle.tacticalFt = drawn;
        }
      } else if (vehicle.tacticalFt) {
        if (vehicle.kind === "water") systemData.attributes.speed.swim.total = vehicle.tacticalFt;
        else if (vehicle.kind === "air") systemData.attributes.speed.fly.total = vehicle.tacticalFt;
        else systemData.attributes.speed.land.total = vehicle.tacticalFt;
      }
      return;
    }

    if (!riderUsesMountSpeed(systemData) || typeof game === "undefined") return;
    const mountId = systemData.details.mount.actorId;
    const mount = game.actors?.get(mountId);
    const mountSpeed = Number(mount?.system?.attributes?.speed?.land?.total) || Number(mount?.system?.attributes?.speed?.land?.base) || 0;
    if (mountSpeed > 0) {
      systemData.attributes.speed.land.total = mountSpeed;
      systemData.attributes.speed.land.fromMount = true;
    }
    const fly = Number(mount?.system?.attributes?.speed?.fly?.total) || 0;
    if (fly > 0) systemData.attributes.speed.fly.total = fly;
  }

  /**
   * Calculate saving throws, initiative, AC, BAB, grapple from items and abilities.
   * @param {number} nl negative levels
   */
  _prepareCombatStats(systemData, nl) {
    let totalBAB = 0;
    let bestBab = 0;
    const classSave = { fort: 0, ref: 0, will: 0 };
    const bestSave = { fort: 0, ref: 0, will: 0 };
    const hasGoodSave = { fort: false, ref: false, will: false };
    const hr = getHouseRules();
    const useFractional = Boolean(systemData.details?.fractional) || Boolean(hr.fractionalBabSaves);
    let anyClassSave = false;
    const classItems = this.items.filter((i) => i.type === "class");
    for (const cls of classItems) {
      const level = Math.floor(Number(cls.system.level) || 0);
      const progression = resolveClassCombatProgression(cls.name, cls.system);
      const babTable = CTSDND35.babProgression[progression.bab] || CTSDND35.babProgression.med;
      if (level > 0) {
        let babValue = babTable[Math.min(level, 20) - 1] || 0;
        if (useFractional) {
          babValue = progression.bab === "high" ? level : progression.bab === "low" ? level / 2 : (level * 3) / 4;
        }
        totalBAB += babValue;
        bestBab = Math.max(bestBab, useFractional ? Math.floor(babValue) : babValue);
      }
      if (level <= 0) continue;
      for (const key of ["fort", "ref", "will"]) {
        const prog = progression.saves[key] === "high" ? "high" : "low";
        const table = CTSDND35.saveProgression[prog];
        if (prog === "high") hasGoodSave[key] = true;
        let saveValue = table[Math.min(level, 20) - 1] || 0;
        if (useFractional) saveValue = prog === "high" ? level / 2 : level / 3;
        classSave[key] += saveValue;
        bestSave[key] = Math.max(bestSave[key], useFractional ? (prog === "high" ? 2 + Math.floor(level / 2) : Math.floor(level / 3)) : saveValue);
        anyClassSave = true;
      }
    }
    if (useFractional) {
      totalBAB = Math.floor(totalBAB);
      for (const key of ["fort", "ref", "will"]) {
        classSave[key] = Math.floor(classSave[key]) + (hasGoodSave[key] ? 2 : 0);
      }
    }
    if (systemData.details?.gestalt || hr.gestaltCampaign) {
      totalBAB = bestBab;
      for (const key of ["fort", "ref", "will"]) classSave[key] = bestSave[key];
    }
    const racialHd = Math.max(0, Math.floor(Number(systemData.details?.racialHd) || 0));
    if (racialHd) {
      const racialProg = systemData.details?.racialBab === "high" || systemData.details?.racialBab === "low" ? systemData.details.racialBab : "med";
      const racialTable = CTSDND35.babProgression[racialProg] || CTSDND35.babProgression.med;
      totalBAB += racialTable[Math.min(racialHd, 20) - 1] || 0;
    }

    totalBAB = adjustBaseProgression(this, systemData, totalBAB, classSave, anyClassSave, hr);
    const saves = systemData.attributes?.savingThrows ?? {};
    const isNpc = this.type === "npc" || this.type === "trap" || this.type === "object" || this.type === "vehicle";
    for (const [key, save] of Object.entries(saves)) {
      const abilityKey = save.ability || SAVE_ABILITY_KEYS[key] || "";
      const abilityMod = Math.floor(Number(systemData.abilities[abilityKey]?.mod) || 0);
      save.classBase = classSave[key] || 0;
      save.baseFromClasses = anyClassSave;
      const racialBase = isNpc ? Math.floor(Number(save.base) || 0) : 0;
      const baseUsed = anyClassSave ? save.classBase + racialBase : Math.floor(Number(save.base) || 0);
      save.baseUsed = baseUsed;
      const typedSave =
        Math.floor(Number(save.circumstance) || 0) +
        Math.floor(Number(save.resistance) || 0) +
        Math.floor(Number(save.morale) || 0) +
        Math.floor(Number(save.competence) || 0) +
        Math.floor(Number(save.insight) || 0) +
        Math.floor(Number(save.luck) || 0) +
        Math.floor(Number(save.sacred) || 0) +
        Math.floor(Number(save.profane) || 0);
      save.total =
        baseUsed +
        abilityMod +
        (save.bonus || 0) +
        typedSave +
        Math.floor(Number(save.effectBonus) || 0) -
        nl;
    }

    totalBAB += Math.floor(Number(systemData.attributes.bab.effectBonus) || 0);
    systemData.attributes.bab.total = totalBAB;
    systemData.attributes.bab.attackPenalty = nl;

    const sizeKey = systemData.traits?.effectiveSize || systemData.traits?.size || "med";
    const sizeMods = getSizeMods(sizeKey);

    const dexMod = systemData.abilities.dex?.mod || 0;
    const bon = systemData.attributes.ac.bonuses || {};
    const naturalArmor = (systemData.attributes.ac.naturalArmor || 0) + Math.floor(Number(bon.naturalArmor) || 0);

    let armorBonus = 0;
    let shieldBonus = 0;
    const stackAll = Boolean(hr.stackAllBonuses);
    const armorItems = this.items.filter((i) => i.type === "armor");
    for (const armor of armorItems) {
      if (!armor.system.equipped) continue;
      const bonus = armorPieceAcBonus(armor.system);
      if (armor.system.armorType === "shield") {
        shieldBonus = combineTypedBonus(shieldBonus, bonus, { stackAll });
      } else {
        armorBonus = combineTypedBonus(armorBonus, bonus, { stackAll });
      }
    }
    if (bon.armor) armorBonus = combineTypedBonus(armorBonus, Math.floor(Number(bon.armor) || 0), { stackAll });
    if (bon.shield) shieldBonus = combineTypedBonus(shieldBonus, Math.floor(Number(bon.shield) || 0), { stackAll });
    if (systemData.attributes.combat?.shieldSpell) {
      shieldBonus = combineTypedBonus(shieldBonus, 4, { stackAll });
    }
    const featsForAc = systemData.attributes.featProfile || {};
    if (featsForAc.twoWeaponDefense && wieldsTwoWeaponsOrDouble(this.items)) {
      const posture = String(systemData.attributes.combat?.posture || "normal");
      const twd = posture === "fightingDefensively" || posture === "totalDefense" ? 2 : 1;
      shieldBonus = combineTypedBonus(shieldBonus, twd, { stackAll });
      const notes = systemData.attributes.featNotes || [];
      notes.push(`Two-Weapon Defense +${twd} shield AC`);
      systemData.attributes.featNotes = notes;
    }

    if (systemData.attributes.combat?.flatFooted && (systemData.attributes.ac.dexMode || "normal") === "normal" && !systemData.attributes.traits?.uncannyDodge && !actorHasClassFeature(this, /(?:^|\b)uncanny dodge\b/i)) {
      systemData.attributes.ac.dexMode = "loseBonus";
    }
    const dexMode = systemData.attributes.ac.dexMode || "normal";
    let dexForAc = dexMod;
    if (dexMode === "helpless") dexForAc = -5;
    else if (dexMode === "loseBonus") dexForAc = Math.min(0, dexMod);
    const effCap = systemData.attributes.ac.effectiveMaxDex;
    const effectiveDex =
      effCap != null && Number.isFinite(effCap) ? Math.min(dexForAc, effCap) : dexForAc;
    const acCondition = Math.floor(Number(systemData.attributes.ac.conditionPenalty) || 0);

    const dodgeBonus = Math.floor(Number(bon.dodge) || 0);
    const bonusAcSum =
      dodgeBonus +
      Math.floor(Number(bon.deflection) || 0) +
      Math.floor(Number(bon.insight) || 0) +
      Math.floor(Number(bon.luck) || 0) +
      Math.floor(Number(bon.sacred) || 0) +
      Math.floor(Number(bon.profane) || 0) +
      Math.floor(Number(bon.circumstance) || 0) +
      Math.floor(Number(bon.morale) || 0) +
      Math.floor(Number(bon.misc) || 0);
    const flatFootedBonusAc = bonusAcSum - dodgeBonus;
    const activeBonusAc = dexMode === "normal" ? bonusAcSum : flatFootedBonusAc;
    const flatFootedDex = Math.min(0, effectiveDex);

    systemData.attributes.ac.normal =
      10 +
      armorBonus +
      shieldBonus +
      effectiveDex +
      sizeMods.attack +
      naturalArmor +
      activeBonusAc -
      acCondition;
    systemData.attributes.ac.touch = 10 + effectiveDex + sizeMods.attack + activeBonusAc - acCondition;
    systemData.attributes.ac.flatFooted =
      10 + armorBonus + shieldBonus + flatFootedDex + sizeMods.attack + naturalArmor + flatFootedBonusAc - acCondition;
    if (systemData.attributes.ac.prone) {
      systemData.attributes.ac.vsMelee = systemData.attributes.ac.normal - 4;
      systemData.attributes.ac.vsRanged = systemData.attributes.ac.normal + 4;
    } else {
      systemData.attributes.ac.vsMelee = systemData.attributes.ac.normal;
      systemData.attributes.ac.vsRanged = systemData.attributes.ac.normal;
    }

    const conditionAttack = Math.floor(Number(systemData.attributes.conditionFlags?.attackPenalty) || 0);
    const abilityCheckPenalty = Math.floor(Number(systemData.attributes.abilityCheckPenalty) || 0);
    systemData.attributes.init.total =
      (systemData.abilities.dex?.mod || 0) +
      (systemData.attributes.init.bonus || 0) +
      Math.floor(Number(systemData.attributes.init.effectBonus) || 0) -
      nl -
      abilityCheckPenalty;

    const powerfulBuild = hasPowerfulBuild({
      race: systemData.details?.race || "",
      items: this.items,
    });
    systemData.attributes.powerfulBuild = powerfulBuild;
    const grappleSizeKey = powerfulBuild
      ? getSizeKey(getSizeIndex(sizeKey) + 1)
      : sizeKey;
    const grappleSizeMods = getSizeMods(grappleSizeKey);
    systemData.attributes.grapple.total =
      totalBAB +
      (systemData.abilities.str?.mod || 0) +
      (grappleSizeMods.grapple || 0) +
      Math.floor(Number(systemData.attributes.grapple.effectBonus) || 0) -
      nl -
      conditionAttack;
  }

  /**
   * Prepare skills: ensure all skills from config exist and compute totals.
   * @param {number} nl
   */
  _prepareSkills(systemData, nl) {
    if (!systemData.skills) systemData.skills = {};

    const penMag = Math.floor(Number(systemData.attributes.skillsCheckPenaltyMag) || 0);
    const conditionPen = Math.floor(Number(systemData.attributes.conditionFlags?.checkPenalty) || 0);
    const stackAll = Boolean(getHouseRules().stackAllBonuses);
    const classSkillSet = new Set();
    for (const item of this.items) {
      if (item.type !== "class") continue;
      for (const k of normalizeClassSkillKeys(item.system?.classSkills, characterSkillCatalog(systemData.skills))) {
        classSkillSet.add(k);
      }
    }
    for (const dom of getActorDomains(this.items)) {
      const { bonusClassSkills } = resolveDomainData(dom, characterSkillCatalog(systemData.skills));
      for (const k of bonusClassSkills) classSkillSet.add(k);
    }
    const devotionSkill = knowledgeDevotionClassSkillKey(this);
    if (devotionSkill) classSkillSet.add(devotionSkill);

    const skillEntries = [];
    for (const [key, skillDef] of Object.entries(characterSkillCatalog(systemData.skills))) {
      skillEntries.push({ key, skillDef, classKey: key });
      for (const spec of listSkillSpecialties(systemData.skills, key)) {
        if (!systemData.skills[spec.key]) continue;
        systemData.skills[spec.key].parent = spec.parent;
        systemData.skills[spec.key].specialty = spec.specialty;
        skillEntries.push({
          key: spec.key,
          classKey: spec.parent,
          skillDef: {
            label: spec.label,
            ability: skillDef.ability,
            untrained: skillDef.untrained,
          },
        });
      }
    }

    for (const { key, skillDef, classKey } of skillEntries) {
      if (!systemData.skills[key]) {
        systemData.skills[key] = { ranks: 0, misc: 0, effectBonus: 0, classSkill: false };
      }
      const skill = systemData.skills[key];
      if (classSkillSet.has(classKey) || classSkillSet.has(classSkillKeyFor(key))) skill.classSkill = true;
      const abilityMod = systemData.abilities[skillDef.ability]?.mod || 0;
      let armorEncPen = 0;
      if (CTSDND35.skillsArmorCheck.has(key) || CTSDND35.skillsArmorCheck.has(classKey)) {
        armorEncPen = penMag * (key === "swm" || classKey === "swm" ? 2 : 1);
      }
      skill.armorCheckPenalty = armorEncPen;
      const synergy = synergyForSkill(key, systemData.skills);
      skill.synergy = synergy.bonus;
      const typed = skillTypedBonus(skill, { stackAll });
      skill.typedBonus = typed.total;
      const sizeHide = key === "hid" ? getSizeMods(systemData.traits?.effectiveSize || systemData.traits?.size || "med").hide || 0 : 0;
      skill.sizeBonus = sizeHide;
      skill.untrainedBlocked = skillDef.untrained === false && skillRankBonus(skill.ranks) < 1;
      skill.noCheck = skillDef.noCheck === true || key === "spl";
      if (skill.noCheck) {
        skill.total = 0;
        skill.take10 = null;
        skill.take20 = null;
        continue;
      }
      skill.total =
        skillRankBonus(skill.ranks) +
        abilityMod +
        (skill.misc || 0) +
        synergy.bonus +
        typed.total +
        sizeHide +
        Math.floor(Number(skill.effectBonus) || 0) +
        (skillRankBonus(skill.ranks) < 1 ? Math.trunc(Number(systemData.attributes.itemBonuses?.untrainedSkills) || 0) : 0) -
        armorEncPen -
        conditionPen -
        nl;
      const tricks = String(systemData.details?.skillTricks || "").toLowerCase();
      if (tricks && (tricks.split(/[,;]/).some((part) => part.trim() === key || part.trim() === skillDef.label.toLowerCase()))) {
        skill.total += 2;
        skill.trick = 2;
      }
      const distracted = !!systemData.attributes.combat?.distracted;
      skill.take10 = distracted ? null : 10 + skill.total;
      skill.take20 = 20 + skill.total;
    }
  }

  _prepareSpellcasting(systemData) {
    const stored = systemData.spellcasting.classes || {};
    const merged = {};
    for (const [key, row] of Object.entries(stored)) {
      if (key === "combined") continue;
      merged[key] = { ...row };
    }
    for (const item of this.items) {
      if (item.type !== "class") continue;
      hydrateClassSystem(item.name, item.system);
      const type = String(item.system.spellcasting?.type || "none").toLowerCase();
      if (!type || type === "none" || type === "incarnum") continue;
      const progression = resolveClassCombatProgression(item.name, item.system);
      const key = slugifyClassKey(item.name) || "class";
      const level = Math.max(0, Math.floor(Number(item.system.level) || 0));
      const existing = merged[key] || {};
      const storedPerDay = existing.spellsPerDay || {};
      const hasStored = Object.values(storedPerDay).some((n) => Number(n) > 0);
      let spellsPerDay = storedPerDay;
      if (!hasStored) {
        let table = item.system.spellcasting?.progression || item.system.spellcasting?.spellsPerDayByLevel || {};
        if (typeof table === "string") {
          try {
            table = JSON.parse(table);
          } catch {
            table = {};
          }
        }
        const levelRow = table?.[level] || table?.[String(level)] || {};
        spellsPerDay = levelRow.spellsPerDay || levelRow.perDay || {};
      }
      merged[key] = {
        ...existing,
        className: existing.className || item.name,
        type: existing.type || type,
        preparation: existing.preparation || item.system.spellcasting?.preparation || "",
        ability: existing.ability || item.system.spellcasting?.ability || progression.ability || "",
        classLevel: level || existing.classLevel || 0,
        casterLevel: existing.casterLevel || level || 0,
        spellsPerDay,
        spellsKnown: existing.spellsKnown || {},
        expended: existing.expended || {},
        domainExpended: existing.domainExpended || {},
        hasDomainSlots: actorHasDomainSpellSlots(item, {
          ownedDomainCount: getActorDomains(this.items).length,
          sacrificedCount: getSacrificedDomains(this).length
        }),
      };
    }

    applyCastingPlan(this, systemData, merged);
    const summary = [];
    for (const [key, row] of Object.entries(merged)) {
      const ability = normalizeAbilityKey(row.ability) || normalizeAbilityKey(resolveClassCombatProgression(row.className, {}).ability);
      const score = systemData.abilities[ability]?.effective ?? 10;
      const abilityMod = systemData.abilities[ability]?.mod || 0;
      const perDay = [];
      const baseMap = row.spellsPerDay || {};
      const listedSlot = (level) => {
        if (!Object.prototype.hasOwnProperty.call(baseMap, level) && !Object.prototype.hasOwnProperty.call(baseMap, String(level))) return null;
        return Math.max(0, Math.floor(Number(baseMap[level] ?? baseMap[String(level)]) || 0));
      };
      const hasTable = Object.keys(baseMap).length > 0;
      for (let level = 0; level <= 9; level++) {
        const listedBase = listedSlot(level);
        const base = listedBase ?? 0;
        const bonus = hasTable && listedBase !== null && level > 0 && ability ? bonusSpellsForScore(score, level) : 0;
        if (hasTable && level > 0 && listedBase === null) continue;
        if (!hasTable && level > 0) continue;
        const total = base + (level === 0 ? 0 : bonus);
        const expended = Math.max(0, Math.floor(Number(row.expended?.[level] ?? row.expended?.[String(level)]) || 0));
        perDay.push({
          level,
          base,
          bonus,
          total,
          expended,
          remaining: Math.max(0, total - expended),
          domainSlot: Boolean(row.hasDomainSlots && level >= 1 && base > 0),
          dc: 10 + level + abilityMod,
        });
      }
      if (!hasTable) {
        for (let level = 1; level <= 9; level++) {
          perDay.push({
            level,
            base: 0,
            bonus: 0,
            total: 0,
            expended: 0,
            remaining: 0,
            dc: 10 + level + abilityMod,
          });
        }
      }
      const domainPerDay = [];
      if (row.hasDomainSlots) {
        for (const slot of perDay) {
          if (!slot.domainSlot) continue;
          const expended = Math.max(0, Math.floor(Number(row.domainExpended?.[slot.level] ?? row.domainExpended?.[String(slot.level)]) || 0));
          const total = 1;
          domainPerDay.push({
            level: slot.level,
            total,
            expended,
            remaining: Math.max(0, total - expended),
            dc: slot.dc,
          });
        }
      }
      summary.push({
        key,
        className: row.className || key,
        type: row.type || "",
        ability,
        abilityMod,
        casterLevel: Math.floor(Number(row.casterLevel ?? row.classLevel) || 0),
        preparation: preparationForClass(row.className || key, row.type, row.preparation),
        atWill: preparationForClass(row.className || key, row.type, row.preparation) === "invocation",
        hasDomainSlots: Boolean(row.hasDomainSlots),
        domainExpended: row.domainExpended || {},
        domainPerDay,
        perDay,
      });
    }
    finishCastingPlan(this, systemData, summary);
    if (systemData.details?.combineSlots && summary.length > 1) {
      const byLevel = new Map();
      for (const row of summary) {
        for (const slot of row.perDay || []) {
          const bag = byLevel.get(slot.level) || { level: slot.level, base: 0, bonus: 0, total: 0, expended: 0, remaining: 0, dc: slot.dc };
          bag.total += slot.total || 0;
          bag.remaining += slot.remaining || 0;
          bag.expended += slot.expended || 0;
          byLevel.set(slot.level, bag);
        }
      }
      summary.push({
        key: "combined",
        className: "Combined slots",
        type: "combined",
        ability: "",
        abilityMod: 0,
        casterLevel: Math.max(...summary.map((row) => row.casterLevel || 0)),
        preparation: "prepared",
        perDay: [...byLevel.values()],
      });
    }
    const spellLikeSpells = [...this.items].filter((item) => {
      if (item?.type !== "spell") return false;
      const casterClass = String(item.system?.casterClass || "").trim().toLowerCase();
      return casterClass === "spell-like" || item.flags?.["cts-dnd-35"]?.spellLike === true;
    });
    if (spellLikeSpells.length) {
      const abilityMod = systemData.abilities?.cha?.mod || 0;
      summary.push({
        key: "spell-like",
        className: "Spell-like",
        type: "spell-like",
        ability: "cha",
        abilityMod,
        casterLevel: 1,
        preparation: "prepared",
        atWill: false,
        hasDomainSlots: false,
        domainExpended: {},
        domainPerDay: [],
        perDay: [],
      });
    }
    systemData.spellcasting.summary = summary;

    let clericLevel = 0;
    let paladinLevel = 0;
    for (const item of this.items) {
      if (item.type !== "class") continue;
      const name = String(item.name || "").toLowerCase();
      const level = Math.max(0, Math.floor(Number(item.system.level) || 0));
      if (name === "cleric" || name.startsWith("cleric ")) clericLevel += level;
      if (name === "paladin" || name.startsWith("paladin ")) paladinLevel += level;
    }
    const turning = turningProfile({
      clericLevel,
      paladinLevel,
      chaMod: systemData.abilities?.cha?.mod || 0,
      extraTurning: systemData.attributes.featProfile?.extraTurning || 0,
      expended: systemData.attributes.turning?.expended || 0,
    });
    systemData.attributes.turning = { ...systemData.attributes.turning, ...turning };
  }

  _prepareSpecialClasses(systemData) {
    systemData.incarnum ??= {};
    if (!Array.isArray(systemData.incarnum.shaped)) systemData.incarnum.shaped = [];
    const special = buildSpecialClassState(this, systemData);
    if (special.warlock) {
      const allowed = Boolean(getHouseRules().divineHealingWarlock);
      special.warlock.divineAllowed = allowed;
      special.warlock.divine = allowed && special.warlock.divine === true;
      special.warlock.divineLocked = special.warlock.divineLocked === true
        || systemData.spellcasting?.warlock?.divineLocked === true;
      for (const row of systemData.spellcasting?.summary || []) {
        if (row?.preparation === "invocation" || String(row?.className || "").toLowerCase() === "warlock") {
          row.divine = special.warlock.divine;
        }
      }
    }
    systemData.specialClasses = special;
    if (special.artificer) {
      systemData.spellcasting.craftReserve = {
        level: special.artificer.level,
        current: special.artificer.craftReserve,
        max: special.artificer.craftReserveMax,
      };
    }
    applySpecialClassDefenses(systemData, special);
  }

  _prepareAttacksAndSpells(systemData) {
    const baseSizeKey = systemData.traits?.baseSize || systemData.traits?.size || "med";
    const sizeKey = systemData.traits?.effectiveSize || baseSizeKey;
    const sizeSteps = Math.trunc(Number(systemData.traits?.sizeSteps) || 0);
    const sizeMods = getSizeMods(sizeKey);
    const mods = {};
    for (const [key, ability] of Object.entries(systemData.abilities || {})) mods[key] = ability.mod || 0;
    const feats = systemData.attributes.featProfile || {};
    const round = systemData.attributes.round || {};
    const buffAttack = Math.trunc(Number(systemData.attributes.buffAttackBonus) || 0);
    const buffMeleeAttack = Math.trunc(Number(systemData.attributes.buffMeleeAttackBonus) || 0);
    const buffRangedAttack = Math.trunc(Number(systemData.attributes.buffRangedAttackBonus) || 0);
    const buffDamage = Math.trunc(Number(systemData.attributes.buffDamageBonus) || 0);
    const ctx = {
      bab: systemData.attributes.bab.total || 0,
      strMod: mods.str || 0,
      dexMod: mods.dex || 0,
      mods,
      sizeAttack: sizeMods.attack || 0,
      attackPenalty: (systemData.attributes.attackRollPenalty || 0) - buffAttack - Math.trunc(Number(systemData.attributes.itemAttackBonus) || 0),
      meleeAttackPenalty: (feats.flawNoncombatant ? 2 : 0) - buffMeleeAttack - Math.trunc(Number(systemData.attributes.itemMeleeAttackBonus) || 0),
      rangedAttackPenalty: (feats.flawShaky ? 2 : 0) - buffRangedAttack,
      damagePenalty: (systemData.attributes.damageRollPenalty || 0) - buffDamage - Math.trunc(Number(systemData.attributes.itemDamageBonus) || 0),
      meleeDamageBonus: Math.trunc(Number(systemData.attributes.itemMeleeDamageBonus) || 0) + Math.trunc(Number(systemData.attributes.buffMeleeDamageBonus) || 0),
      rangedDamageBonus: Math.trunc(Number(systemData.attributes.buffRangedDamageBonus) || 0),
      cannotAttack: !!systemData.attributes.conditionFlags?.cannotAttack,
      weaponFinesse: !!feats.weaponFinesse || Boolean(getHouseRules().freeWeaponFinesse),
      flanking: !!round.flanking,
      higherGround: !!round.higherGround,
      pointBlank: !!round.pointBlank,
      rapidShot: !!round.rapidShot,
      powerAttack: round.powerAttack || 0,
      weaponFocus: feats.weaponFocus || [],
      greaterWeaponFocus: feats.greaterWeaponFocus || [],
      epicWeaponFocus: feats.epicWeaponFocus || [],
      weaponSpec: feats.weaponSpec || [],
      greaterWeaponSpec: feats.greaterWeaponSpec || [],
      epicWeaponSpec: feats.epicWeaponSpec || [],
      improvedCritical: feats.improvedCritical || [],
      manyshot: !!feats.manyshot && !!systemData.attributes.combat?.manyshot,
      sneakDice: sneakDiceForClasses(this.items) + Math.trunc(Number(systemData.attributes.changeTotals?.sneakDice) || 0),
      sneakAttack: !!systemData.attributes.combat?.sneakAttack,
      monkLevel: this.items.reduce((sum, item) => sum + (item.type === "class" && /^monk\b/i.test(item.name || "") ? Math.floor(Number(item.system?.level) || 0) : 0), 0),
      flurry: !!systemData.attributes.combat?.flurry,
      underwater: !!systemData.attributes.combat?.underwater,
      mounted: !!systemData.details?.mount?.mounted,
      mountGait: systemData.details?.mount?.gait || "still",
      mountCharging: !!systemData.details?.mount?.charging,
      mountedArchery: !!feats.mountedArchery,
      spiritedCharge: !!feats.spiritedCharge,
      sizeKey: baseSizeKey,
      sizeSteps,
      powerfulBuild: hasPowerfulBuild({
        race: systemData.details?.race || "",
        items: this.items,
      }),
      critImmune:
        (critImmuneType(systemData.details?.creatureType || systemData.traits?.type) &&
          !(
            getHouseRules().crittingUndeadConstructs &&
            /\b(undead|construct)\b/i.test(String(systemData.details?.creatureType || systemData.traits?.type || ""))
          )) ||
        !!systemData.attributes.critImmune,
      stackKeenAndImprovedCrit: Boolean(getHouseRules().stackKeenAndImprovedCrit),
      stackAllBonuses: Boolean(getHouseRules().stackAllBonuses),
      ambidexterity: !!feats.ambidexterity,
      twf: resolveTwf(this.items, feats),
    };
    runRulesStage("attackContext", this, systemData, ctx);
    systemData.attributes.sneakDice = Math.max(0, Math.trunc(Number(ctx.sneakDice) || 0));
    Object.defineProperty(this, "ctsAttackContext", { value: ctx, configurable: true, enumerable: false, writable: true });
    const summary = (systemData.spellcasting.summary || []).filter((row) => row.key !== "combined");
    const actorSpells = [];
    for (const item of this.items) {
      if (item.type === "weapon" || item.type === "attack") {
        const itemCtx = { ...ctx, itemName: item.name, itemType: item.type, item };
        runRulesStage("itemAttackContext", this, systemData, itemCtx);
        item.system.derived = buildWeaponDerived(item.system, itemCtx);
        runRulesStage("afterWeapon", this, systemData, item);
      } else if (item.type === "spell") {
        item.system.derived = buildSpellDerived(item.system, summary, systemData);
        runRulesStage("afterSpell", this, systemData, item);
        actorSpells.push(item);
      }
    }
    for (const spell of actorSpells) {
      if (!spell.system?.derived) continue;
      const allowance = getPreparedSpellAllowance({ spell, allSpells: actorSpells, summary });
      spell.system.derived.canPrepareMore = allowance.canPrepareMore;
      spell.system.derived.slotMaxPrepared = allowance.maxSlots;
      spell.system.derived.preparePlusTitle = formatPreparedLimitMessage(allowance);
    }
  }

  /**
   * Override getRollData() to inject system data into roll formulas.
   */
  getRollData() {
    const data = { ...super.getRollData() };

    if (data.abilities) {
      for (const [k, v] of Object.entries(data.abilities)) {
        data[`abl_${k}`] = v.effective ?? v.value;
        data[`mod_${k}`] = v.mod;
      }
    }
    data.bab = data.attributes?.bab?.total || 0;
    data.ac = data.attributes?.ac?.normal || 0;
    data.init = data.attributes?.init?.total || 0;
    data.level = data.details?.level?.value || 0;

    return data;
  }
}
