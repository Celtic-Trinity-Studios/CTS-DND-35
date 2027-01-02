/**
 * CTS 3.5e SRD — Main System Entry Point
 * A custom 3.5e SRD system for Foundry VTT
 * by Celtic Trinity Studios
 */

// Import document classes
import { CTSDND35Actor } from "./documents/actor.mjs";
import { CTSDND35Combat, CTSDND35Combatant } from "./documents/combat.mjs";
import { CTSDND35Item } from "./documents/item.mjs";

// Import sheet classes
import { CTSDND35ActorSheet } from "./sheets/actor-sheet.mjs";
import { CTSDND35ItemSheet } from "./sheets/item-sheet.mjs";

// Import helpers
import { CTSDND35 } from "./helpers/config.mjs";
import { gridSizeForSizeKey } from "./helpers/size-rules.mjs";
import { preloadHandlebarsTemplates } from "./helpers/templates.mjs";
import { registerActorFactionGroupHooks } from "./hooks/actor-faction-groups.mjs";
import { registerCtsSidebarTabs } from "./sidebar/cts-sidebar-tabs.mjs";
import { registerActorCharacterMechanicsHooks } from "./hooks/actor-character-mechanics.mjs";
import { registerActorSrdFolderHooks } from "./hooks/actor-srd-folder.mjs";
import { registerActorPartyFolderHooks } from "./hooks/actor-party-folder.mjs";
import { registerMerchantSockets } from "./hooks/merchant-socket.mjs";
import { registerMerchantHooks } from "./hooks/merchant.mjs";
import { registerQuestSockets } from "./hooks/quest-socket.mjs";
import { registerQuestHooks } from "./hooks/quest.mjs";
import { registerTalkHooks } from "./hooks/talk.mjs";
import { registerCombatSockets } from "./hooks/combat-socket.mjs";
import { registerRulesHooks, readyRulesHooks } from "./hooks/rules-hooks.mjs";
import { registerLootSockets } from "./hooks/loot-socket.mjs";
import { registerLootHooks } from "./hooks/loot.mjs";
import { registerCombatTrackerHooks } from "./hooks/combat-tracker.mjs";
import { registerKnowledgeDevotionHooks } from "./helpers/knowledge-devotion.mjs";
import { registerFeatChoiceHooks } from "./helpers/feat-choices.mjs";
import {
  CombatWindow,
  registerCombatWindowHooks,
  resolveDefaultAttacker,
  resolveHotkeyTarget,
} from "./apps/combat-window.mjs";
import { CombatBar, registerCombatBarHooks } from "./apps/combat-bar.mjs";
import { registerPartyWindowHooks } from "./apps/party-hud.mjs";
import { registerTokenDamageEstimateHooks } from "./hooks/token-damage-estimate.mjs";
import { SpellcastingWindow, registerSpellcastingWindowHooks } from "./apps/spellcasting-window.mjs";
import {
  registerTouchInteractionHooks,
  syncTouchBodyClass,
} from "./hooks/touch-interactions.mjs";
import {
  clearSpellAreas,
  getActiveSpellAreas,
  registerSpellAreaHooks,
  registerSpellAreaSockets,
  removeSpellArea,
} from "./hooks/spell-areas.mjs";
import {
  registerSpellAutomationHooks,
  registerSpellAutomationSockets,
} from "./hooks/spell-automation.mjs";
import { refreshAllTargetRings } from "./hooks/token-target-ring.mjs";
import {
  ATTACK_HOTKEY,
  CAST_HOTKEY,
  migrateCanvasMovementHotkeys,
  migrateCharacterSheetOffCastHotkey,
} from "./helpers/canvas-hotkeys.mjs";
import { refreshCursorDistance } from "./hooks/token-cursor-distance.mjs";
import { CombatXpDialog } from "./apps/combat-xp-dialog.mjs";
import { RestDialog, applyActorRest } from "./apps/rest-dialog.mjs";
import { LootApp } from "./apps/loot-app.mjs";
import { MerchantApp } from "./apps/merchant-app.mjs";
import { QuestApp } from "./apps/quest-app.mjs";
import { TalkApp } from "./apps/talk-app.mjs";
import { CTSDND35HelpApp } from "./apps/help-app.mjs";
import { CTSDND35HelpMenuApp } from "./apps/help-menu-app.mjs";
import {
  ChangelogApp,
  ChangelogMenuApp,
  registerChangelogSetting,
  showChangelogIfUpdated,
} from "./apps/changelog-app.mjs";
import {
  WelcomeApp,
  WelcomeMenuApp,
  registerWelcomeSetting,
  showWelcomeScreen,
} from "./apps/welcome-app.mjs";
import { CritFumbleSettingsApp } from "./apps/crit-fumble-settings-app.mjs";
import { PlayerSettingsApp } from "./apps/player-settings-app.mjs";
import { registerPlayerSettingsPush } from "./hooks/player-settings.mjs";
import { HouseRulesApp } from "./apps/house-rules-app.mjs";
import { HouseRulesWikiApp } from "./apps/house-rules-wiki-app.mjs";
import { registerHouseRulesSetting } from "./utils/house-rules.mjs";
import { ItemWizard } from "./apps/item-wizard.mjs";
import { registerItemWizardHooks } from "./hooks/item-wizard-ui.mjs";
import { PdfImportDialog } from "./apps/pdf-import-dialog.mjs";
import { registerPdfImportHooks } from "./hooks/pdf-import-ui.mjs";
import {
  JsonImportDialog,
  clearImportedPacks,
  importParsedDocuments,
  registerJsonImportHooks,
} from "./importer/json-importer.mjs";
import { parseImportFile } from "./importer/database-import.mjs";
import { parseImportJson } from "./importer/json-import-parse.mjs";
import { convertActorType, promptConvertActorType } from "./helpers/actor-type.mjs";
import { registerActorTypeHooks } from "./hooks/actor-type-ui.mjs";
import {
  createCharacterForUser,
  ensurePlayerActorCreatePermission,
  registerUserConfigHooks,
  registerUserConfigSockets,
} from "./hooks/user-config.mjs";
import {
  ensurePortraitUploadFolders,
  registerActorPortraitSockets,
  syncDefaultTokenPortraitsForExistingWorld,
} from "./helpers/actor-portrait.mjs";
import {
  registerTokenPlacementHooks,
  registerTokenPlacementSockets,
  startPlaceActorOnMap,
} from "./hooks/token-placement.mjs";
import { CompendiumSearchApp } from "./apps/compendium-search-app.mjs";
import {
  refreshCompendiumDirectory,
  registerCompendiumSearchHooks,
} from "./hooks/compendium-search-ui.mjs";
import {
  registerCritFumbleChatHooks,
  registerCritFumbleSockets,
} from "./utils/crit-fumble-effects.mjs";
import { registerInGameHelpHooks } from "./hooks/help-ui.mjs";
import { registerMissingFeatureHooks, registerMissingFeatureSettings } from "./hooks/missing-features.mjs";
import {
  registerTokenCombatHooks,
  syncAllCharacterTokenDefaultsForExistingWorld,
  syncAllTokenDisplayNamesForExistingWorld,
  syncAllTokenSizesForExistingWorld,
} from "./hooks/token-combat.mjs";
import { registerCombatTurnMovementHooks } from "./hooks/combat-turn-movement.mjs";
import {
  monsterKnowledgeApi,
  refreshAllMonsterNames,
  registerMonsterKnowledgeHooks,
} from "./hooks/monster-knowledge.mjs";
import {
  registerStatusEffectHooks,
  registerStatusEffectsConfig,
  syncActorStatusEffects,
  syncAllCharactersLevelUpStatus,
} from "./hooks/status-effects.mjs";
import { registerSceneLighting } from "./hooks/scene-lighting.mjs";
import { registerTokenLightHooks, registerTokenLightSockets } from "./hooks/token-light.mjs";
import { registerMountVehicleHooks } from "./hooks/mount-vehicle.mjs";
import {
  registerCalendarRuntime,
  registerCalendarSettings,
  startCalendarForWorld,
} from "./hooks/calendar.mjs";
import { registerCalendarConfig } from "./helpers/world-time.mjs";
import { CalendarApp } from "./apps/calendar-app.mjs";
import {
  getTeleportPads,
  registerTeleportPadHooks,
  registerTeleportPadSockets,
  renderTeleportPads,
  teleportTokenToPad,
} from "./hooks/teleport-pads.mjs";
import { TeleportPadsApp } from "./apps/teleport-pads-app.mjs";
import { getItemAndActorFromHookArgs } from "./utils/item-hook-args.mjs";
import { isFactionBulkPushActive } from "./utils/faction-bulk-push-guard.mjs";
import { adjustedGearPrice, computeGearPricePercentTotal } from "./utils/trade-modifiers.mjs";
import { ACTIVE_EFFECT_ATTRIBUTE_KEYS } from "./helpers/modifier-pipeline.mjs";
import {
  bonusSpellsForScore,
  iterativeAttackBonuses,
  summarizeConditions,
} from "./helpers/combat-rules.mjs";
import {
  breathWeaponDc,
  experienceForCr,
  fallingDamageDice,
  halfDamage,
  massiveDamageDc,
  sellAtHalf,
  xpToReachNextLevel,
} from "./helpers/open-rules.mjs";
import { PROCEDURES, runProcedure } from "./helpers/phb-rest.mjs";

function _getD35DiagonalRuleValue() {
  const diagonalRules = foundry?.CONST?.GRID_DIAGONALS ?? CONST?.GRID_DIAGONALS ?? {};
  return (
    diagonalRules.ALTERNATING_1 ??
    diagonalRules.ALTERNATING_2 ??
    diagonalRules.ALTERNATING ??
    diagonalRules.DND35 ??
    diagonalRules["5-10-5"] ??
    "5105"
  );
}

function _buildFiveFootGridPatch(source) {
  const patch = {};
  const grid = foundry.utils.deepClone(source?.grid ?? {});
  let changed = false;

  if (Number(grid.distance) !== 5) {
    grid.distance = 5;
    changed = true;
  }
  if (String(grid.units ?? "").toLowerCase() !== "ft") {
    grid.units = "ft";
    changed = true;
  }
  if (changed) patch.grid = grid;

  // Compatibility for scenes still using legacy keys.
  if (source && Object.prototype.hasOwnProperty.call(source, "gridDistance") && Number(source.gridDistance) !== 5) {
    patch.gridDistance = 5;
  }
  if (source && Object.prototype.hasOwnProperty.call(source, "gridUnits") && String(source.gridUnits ?? "").toLowerCase() !== "ft") {
    patch.gridUnits = "ft";
  }

  return Object.keys(patch).length ? patch : null;
}

/* -------------------------------------------- */
/*  Hooks: Init                                 */
/* -------------------------------------------- */

Hooks.once("init", function () {
  console.log("CTS 3.5e SRD | Initializing CTS 3.5e SRD System");
  registerCalendarConfig();

  // Expose the system API on the game object
  game.ctsdnd35 = {
    CTSDND35Actor,
    CTSDND35Combat,
    CTSDND35Combatant,
    CTSDND35Item,
    computeGearPricePercentTotal,
    adjustedGearPrice,
    openMerchantShop: (merchant, buyer) => MerchantApp.open(merchant, buyer),
    openQuestBoard: (giver, adventurer) => QuestApp.open(giver, adventurer),
    openTalk: (speaker) => TalkApp.open(speaker),
    openLoot: (source, looter) => LootApp.open(source, looter),
    openCombatWindow: (options) => CombatWindow.open(options),
    openSpellcastingWindow: (options) => SpellcastingWindow.open(options),
    getActiveSpellAreas: (scene) => getActiveSpellAreas(scene),
    removeSpellArea: (areaId, scene) => removeSpellArea(areaId, scene),
    clearSpellAreas: (scene) => clearSpellAreas(scene),
    openCombatXpDialog: (combat, options) => CombatXpDialog.open(combat, options),
    openRestDialog: (actor, options) => RestDialog.open(actor, options),
    restActor: (actor, options) => applyActorRest(actor, options),
    openHelp: () => CTSDND35HelpApp.open(),
    openWelcome: (options) => WelcomeApp.open(options),
    openChangelog: (options) => ChangelogApp.open(options),
    openHouseRules: () => HouseRulesApp.open(),
    openHouseRulesWiki: (options) => HouseRulesWikiApp.open(options),
    openItemWizard: (options) => ItemWizard.open(options),
    openPdfImport: (options) => PdfImportDialog.open(options),
    openJsonImport: () => new JsonImportDialog().render(true),
    parseImportJson,
    parseImportFile,
    importParsedDocuments,
    clearImportedPacks,
    convertActorType: (actor, targetType, options) => convertActorType(actor, targetType, options),
    promptConvertActorType: (actor) => promptConvertActorType(actor),
    createCharacter: (user) => createCharacterForUser(user),
    placeCharacterOnMap: (actor, options) => startPlaceActorOnMap(actor, options),
    openCompendiumSearch: (options) => CompendiumSearchApp.open(options),
    invalidateCompendiumSearch: () => CompendiumSearchApp.invalidateCache(),
    openCalendar: () => CalendarApp.open(),
    openTeleportPads: () => TeleportPadsApp.open(),
    getTeleportPads: (scene) => getTeleportPads(scene),
    teleportTokenToPad: (tokens, targetSceneId, targetPadId, options) =>
      teleportTokenToPad(tokens, targetSceneId, targetPadId, options),
    monsterKnowledge: monsterKnowledgeApi,
    /** Documented Active Effect attribute keys for this system */
    activeEffectAttributeKeys: ACTIVE_EFFECT_ATTRIBUTE_KEYS,
    bonusSpellsForScore,
    iterativeAttackBonuses,
    summarizeConditions,
    syncActorStatusEffects,
    breathWeaponDc,
    experienceForCr,
    fallingDamageDice,
    halfDamage,
    massiveDamageDc,
    sellAtHalf,
    xpToReachNextLevel,
    procedures: PROCEDURES,
    runProcedure,
  };

  registerMerchantSockets();
  registerQuestSockets();
  registerCombatSockets();
  registerRulesHooks();
  Hooks.once("ready", () => readyRulesHooks());
  registerLootSockets();
  registerTokenLightSockets();
  registerCritFumbleSockets();
  registerSpellAreaSockets();
  registerSpellAutomationSockets();
  registerUserConfigSockets();
  registerActorPortraitSockets();
  registerTokenPlacementSockets();
  registerTeleportPadSockets();
  registerCritFumbleChatHooks();
  try {
    registerMissingFeatureHooks();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Missing-feature hooks failed to register; continuing.", err);
  }
  try {
    registerInGameHelpHooks();
  } catch (err) {
    console.warn("CTS 3.5e SRD | In-game help hooks failed to register; continuing.", err);
  }

  // Store config on the global CONFIG object
  CONFIG.CTSDND35 = CTSDND35;

  // Register 3.5e SRD status effects for the Token HUD & ActiveEffects
  registerStatusEffectsConfig();

  // Define custom Document classes
  CONFIG.Actor.documentClass = CTSDND35Actor;
  CONFIG.Item.documentClass = CTSDND35Item;
  CONFIG.Combat.documentClass = CTSDND35Combat;
  CONFIG.Combatant.documentClass = CTSDND35Combatant;

  // 3.5e SRD initiative roll (tie-breaking is handled by CTSDND35Combat._sortCombatants)
  CONFIG.Combat.initiative = {
    formula: "1d20 + @attributes.init.total",
    decimals: 0,
  };

  CONFIG.Actor.trackableAttributes = {
    character: {
      bar: ["attributes.hp"],
      value: ["attributes.ac.normal", "attributes.ac.touch", "attributes.ac.flatFooted"],
    },
    npc: {
      bar: ["attributes.hp"],
      value: ["attributes.ac.normal", "attributes.ac.touch", "attributes.ac.flatFooted"],
    },
  };

  CONFIG.Item.typeLabels = foundry.utils.mergeObject(CONFIG.Item.typeLabels ?? {}, {
    faction: game.i18n.localize("CTSDND35.ItemTypeFaction"),
    template: game.i18n.localize("CTSDND35.ItemTypeTemplate"),
    skill: game.i18n.localize("CTSDND35.ItemTypeSkill"),
  });

  registerCtsSidebarTabs();

  // System settings
  registerChangelogSetting();
  registerWelcomeSetting();
  registerCalendarSettings();

  game.settings.register("cts-dnd-35", "allowPlayerCharacterCreation", {
    name: game.i18n.localize("CTSDND35.UserConfig.AllowPlayerCreateName"),
    hint: game.i18n.localize("CTSDND35.UserConfig.AllowPlayerCreateHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: (enabled) => {
      if (enabled) ensurePlayerActorCreatePermission();
    },
  });

  game.settings.register("cts-dnd-35", "allowPlayerTokenPlacement", {
    name: game.i18n.localize("CTSDND35.TokenPlacement.AllowName"),
    hint: game.i18n.localize("CTSDND35.TokenPlacement.AllowHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      for (const actor of game.actors ?? []) {
        if (actor?.type === "character" && actor._sheet?.rendered) actor._sheet.render(false);
      }
      ui.controls?.render?.();
    },
  });

  game.settings.register("cts-dnd-35", "enableGestalt", {
    name: "Enable Gestalt Character Creation",
    hint: "Allow selecting and allocating a secondary class in the Character Wizard.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "allowNonStandardRaces", {
    name: "Allow Non-Standard Races",
    hint: "Include common non-standard 3.5e SRD races (such as Aasimar, Tiefling, Drow, and others) in the Character Wizard.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "allowCustomRace", {
    name: "Allow Custom Races",
    hint: "Allow selecting 'Custom' in the Character Wizard to enter a custom race name, size, speed, and ability modifiers.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "maxFlawsPerCharacter", {
    name: "Max Flaws at Character Creation",
    hint: "Maximum optional flaws a player may select during character creation (each grants +1 bonus feat). Set to 0 to disable flaws.",
    scope: "world",
    config: true,
    type: Number,
    range: { min: 0, max: 6, step: 1 },
    default: 2,
  });

  game.settings.register("cts-dnd-35", "actorSheetVisualTheme", {
    name: game.i18n.localize("CTSDND35.ActorSheetVisualTheme"),
    hint: game.i18n.localize("CTSDND35.ActorSheetVisualThemeHint"),
    scope: "client",
    config: true,
    type: String,
    choices: {
      classic: game.i18n.localize("CTSDND35.SheetThemeClassic"),
      angled: game.i18n.localize("CTSDND35.SheetThemeAngled"),
    },
    default: "angled",
    onChange: () => {
      if (!game.actors) return;
      for (const actor of game.actors) {
        const sheet = actor._sheet;
        if (sheet?.rendered && sheet instanceof CTSDND35ActorSheet) sheet.render(false);
      }
    },
  });

  game.settings.register("cts-dnd-35", "actorSheetLayout", {
    name: "Character sheet layout",
    hint: "Tabs on Top moves the character header into the Stats tab so every tab gets the whole sheet. You can also switch from the character sheet's title bar.",
    scope: "client",
    config: true,
    type: String,
    choices: {
      fullpage: "Tabs on Top",
      classic: "Classic",
    },
    default: "fullpage",
    onChange: () => {
      const sheets = new Set(Object.values(ui.windows ?? {}));
      for (const actor of game.actors ?? []) if (actor._sheet) sheets.add(actor._sheet);
      for (const sheet of sheets) {
        if (sheet instanceof CTSDND35ActorSheet) sheet.applySheetLayout();
      }
    },
  });

  game.settings.register("cts-dnd-35", "enforceFiveFootSquares", {
    name: "Enforce 5-foot square grid",
    hint: "Automatically keeps scene grid distance at 5 and units at ft for 3.5e SRD movement scale.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "tokenSizesMigrated", {
    name: "Token sizes migrated",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "characterTokenDefaultsMigrated", {
    name: "Character token defaults migrated",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "tokenDisplayNamesMigrated", {
    name: "Token display names migrated",
    scope: "world",
    config: false,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "enableMonsterKnowledge", {
    name: game.i18n.localize("CTSDND35.MonsterKnowledge.EnableName"),
    hint: game.i18n.localize("CTSDND35.MonsterKnowledge.EnableHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => refreshAllMonsterNames(),
  });

  game.settings.register("cts-dnd-35", "encumbranceMode", {
    name: game.i18n.localize("CTSDND35.EncumbranceMode"),
    hint: game.i18n.localize("CTSDND35.EncumbranceModeHint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      merge: game.i18n.localize("CTSDND35.EncumbranceMerge"),
      weight: game.i18n.localize("CTSDND35.EncumbranceWeight"),
      manual: game.i18n.localize("CTSDND35.EncumbranceManual"),
    },
    default: "merge",
  });

  game.settings.register("cts-dnd-35", "enforceD35Diagonals", {
    name: "Use 3.5e SRD diagonal movement (5-10-5)",
    hint: "Sets Foundry's diagonal movement rule to alternating 5/10 feet (3.5 standard).",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "showThreatRings", {
    name: "Show threatened reach",
    hint: "Draws a reach overlay around a token when hovered or selected. Medium reach 5 ft. covers the adjacent squares.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "showMoveRange", {
    name: "Show movement range on hover",
    hint: "Highlights squares a token can reach with its land speed in blue, and farther squares it can reach by spending the whole turn on a double move in red.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "restrictMovementToCombatTurn", {
    name: game.i18n.localize("CTSDND35.CombatTurnMovement.EnableName"),
    hint: game.i18n.localize("CTSDND35.CombatTurnMovement.EnableHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "autoApplyHealthConditions", {
    name: "Auto-apply HP & nonlethal status effects",
    hint: "Automatically applies and clears Staggered, Unconscious, Disabled, Dying, and Dead based on current HP and nonlethal damage (3.5e SRD rules).",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "rollNpcHpOnDrop", {
    name: "Roll random NPC HP on token placement",
    hint: "Automatically rolls an unlinked NPC's Hit Dice formula when dropped onto a scene.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "organizeSrdNpcsByScene", {
    name: "Group imported SRD NPCs into scene folders",
    hint: "When an SRD NPC is added to the Actors sidebar without a folder, create a folder named after the current scene (if missing) and place it inside.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "showTargetRing", {
    name: "Show target ring on targeted tokens",
    hint: "Draws a red target ring around tokens you target (press T while hovering over a token).",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => refreshAllTargetRings(),
  });

  game.settings.register("cts-dnd-35", "showBlindSpot", {
    name: "Show token blind spot on hover",
    hint: "Highlights the rear squares of a hovered token. Facing follows token rotation. If the target is denied Dex, every nearby square is marked instead.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "showCursorDistance", {
    name: "Show distance under cursor",
    hint: "Displays the distance from your selected token directly beneath the mouse cursor as you move across the canvas.",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => refreshCursorDistance(),
  });

  game.settings.register("cts-dnd-35", "openCombatWindowOnTarget", {
    name: "Auto-open combat window when targeting a token",
    hint: "Automatically opens the Combat window whenever you target another token with T. Leave off to target first and press A to open the attack window.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
  });

  game.settings.register("cts-dnd-35", "touchMode", {
    name: game.i18n.localize("CTSDND35.Touch.ModeName"),
    hint: game.i18n.localize("CTSDND35.Touch.ModeHint"),
    scope: "client",
    config: true,
    type: String,
    choices: {
      auto: game.i18n.localize("CTSDND35.Touch.ModeAuto"),
      on: game.i18n.localize("CTSDND35.Touch.ModeOn"),
      off: game.i18n.localize("CTSDND35.Touch.ModeOff"),
    },
    default: "auto",
    onChange: () => {
      syncTouchBodyClass();
      CombatBar.refresh();
    },
  });

  game.settings.register("cts-dnd-35", "combatBarVisibility", {
    name: game.i18n.localize("CTSDND35.CombatBar.VisibilityName"),
    hint: game.i18n.localize("CTSDND35.CombatBar.VisibilityHint"),
    scope: "client",
    config: true,
    type: String,
    choices: {
      always: game.i18n.localize("CTSDND35.CombatBar.VisibilityAlways"),
      combat: game.i18n.localize("CTSDND35.CombatBar.VisibilityCombat"),
      touch: game.i18n.localize("CTSDND35.CombatBar.VisibilityTouch"),
      off: game.i18n.localize("CTSDND35.CombatBar.VisibilityOff"),
    },
    default: "always",
    onChange: () => CombatBar.refresh(),
  });

  game.settings.register("cts-dnd-35", "enableCritFumbleRules", {
    name: game.i18n.localize("CTSDND35.CritFumble.EnableName"),
    hint: game.i18n.localize("CTSDND35.CritFumble.EnableHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "critFumbleAutoApplyKill", {
    name: "Auto-kill target on triple natural 20",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "critFumbleAutoEndTurn", {
    name: "Auto-end turn on natural 1 fumble",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "critFumbleAutoApplyEffects", {
    name: "Auto-apply built-in crit/fumble effects",
    scope: "world",
    config: false,
    type: Boolean,
    default: true,
  });

  game.settings.register("cts-dnd-35", "critEffectSource", {
    name: "Critical hit effect source",
    scope: "world",
    config: false,
    type: String,
    default: "builtin",
  });

  game.settings.register("cts-dnd-35", "fumbleEffectSource", {
    name: "Critical fumble effect source",
    scope: "world",
    config: false,
    type: String,
    default: "builtin",
  });

  game.settings.register("cts-dnd-35", "critDiscardPile", {
    name: "Critical deck discard pile",
    scope: "world",
    config: false,
    type: String,
    default: "",
  });

  game.settings.register("cts-dnd-35", "fumbleDiscardPile", {
    name: "Fumble deck discard pile",
    scope: "world",
    config: false,
    type: String,
    default: "",
  });

  registerHouseRulesSetting();
  registerMissingFeatureSettings();

  game.settings.registerMenu("cts-dnd-35", "houseRules", {
    name: "House Rules",
    label: "Configure House Rules",
    hint: "Configure optional 3.5e SRD house rules: confirmed crit/fumble table draws, crit damage, combat, skills, feats, HP, dying, and dice rolls.",
    icon: "fas fa-scale-balanced",
    type: HouseRulesApp,
    restricted: false,
  });

  game.settings.registerMenu("cts-dnd-35", "critFumbleSettings", {
    name: game.i18n.localize("CTSDND35.CritFumble.MenuName"),
    label: game.i18n.localize("CTSDND35.CritFumble.MenuLabel"),
    hint: game.i18n.localize("CTSDND35.CritFumble.MenuHint"),
    icon: "fas fa-dice-d20",
    type: CritFumbleSettingsApp,
    restricted: true,
  });

  registerPlayerSettingsPush(PlayerSettingsApp);
  game.ctsdnd35.openPlayerSettings = () => PlayerSettingsApp.open();

  game.settings.register("cts-dnd-35", "hideCompendiumPacks", {
    name: game.i18n.localize("CTSDND35.CompendiumSearch.HideSettingName"),
    hint: game.i18n.localize("CTSDND35.CompendiumSearch.HideSettingHint"),
    scope: "world",
    config: true,
    type: String,
    choices: {
      all: game.i18n.localize("CTSDND35.CompendiumSearch.HideAll"),
      players: game.i18n.localize("CTSDND35.CompendiumSearch.HidePlayers"),
      none: game.i18n.localize("CTSDND35.CompendiumSearch.HideNone"),
    },
    default: "all",
    onChange: () => {
      CompendiumSearchApp.invalidateCache();
      refreshCompendiumDirectory();
    },
  });

  registerTokenCombatHooks();
  registerCombatTurnMovementHooks();
  registerMonsterKnowledgeHooks();
  registerStatusEffectHooks();
  registerCombatTrackerHooks();
  registerKnowledgeDevotionHooks();
  registerFeatChoiceHooks();
  registerCombatWindowHooks();
  registerSpellcastingWindowHooks();
  registerTouchInteractionHooks();
  registerCombatBarHooks();
  registerPartyWindowHooks();
  registerTokenDamageEstimateHooks();
  registerSpellAreaHooks();
  registerSpellAutomationHooks();

  if (game.keybindings?.register) {
    const priority =
      foundry?.CONST?.KEYBINDING_PRECEDENCE?.PRIORITY ??
      CONST?.KEYBINDING_PRECEDENCE?.PRIORITY ??
      0;
    const isTyping = () => {
      const el = document.activeElement;
      if (!el) return false;
      if (el.isContentEditable) return true;
      return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
    };

    game.keybindings.register("cts-dnd-35", "openCombatWindow", {
      name: "CTSDND35.Keybinding.OpenAttackName",
      hint: "CTSDND35.Keybinding.OpenAttackHint",
      editable: [{ key: ATTACK_HOTKEY }],
      precedence: priority,
      repeat: false,
      onDown: (context) => {
        if (context?.repeat || !canvas?.ready || isTyping()) return false;
        const { actor, token } = resolveDefaultAttacker();
        const target = resolveHotkeyTarget(token?.id ?? null, { allowSelf: false });
        if (!target) return false;
        if (!actor) {
          ui.notifications?.warn(game.i18n.localize("CTSDND35.CombatWindow.NoAttacker"));
          return true;
        }
        CombatWindow.open({ attacker: actor, attackerToken: token, targetToken: target, focus: true });
        return true;
      },
    });

    game.keybindings.register("cts-dnd-35", "openSpellcastingWindow", {
      name: "CTSDND35.Keybinding.OpenSpellName",
      hint: "CTSDND35.Keybinding.OpenSpellHint",
      editable: [{ key: CAST_HOTKEY }],
      precedence: priority,
      repeat: false,
      onDown: (context) => {
        if (context?.repeat || !canvas?.ready || isTyping()) return false;
        const { actor, token } = resolveDefaultAttacker();
        if (!actor) {
          ui.notifications?.warn(game.i18n.localize("CTSDND35.SpellWindow.NoCaster"));
          return true;
        }
        const target = resolveHotkeyTarget(token?.id ?? null, { allowSelf: true });
        SpellcastingWindow.open({ caster: actor, casterToken: token, targetToken: target ?? undefined, focus: true });
        return true;
      },
    });
  }
  game.settings.register("cts-dnd-35", "enableTeleportPads", {
    name: game.i18n.localize("CTSDND35.TeleportPads.EnableName"),
    hint: game.i18n.localize("CTSDND35.TeleportPads.EnableHint"),
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => renderTeleportPads(canvas?.scene),
  });

  registerLootHooks();
  registerMerchantHooks();
  registerQuestHooks();
  registerTalkHooks();
  registerSceneLighting();
  registerTokenLightHooks();
  registerMountVehicleHooks();
  registerCalendarRuntime();
  registerTeleportPadHooks();
  registerItemWizardHooks();
  registerPdfImportHooks();
  registerJsonImportHooks();
  registerActorTypeHooks();
  registerUserConfigHooks();
  registerTokenPlacementHooks();
  registerCompendiumSearchHooks();

  try {
    game.settings.registerMenu("cts-dnd-35", "systemHelp", {
      name: game.i18n.localize("CTSDND35.Help.MenuName"),
      label: game.i18n.localize("CTSDND35.Help.MenuLabel"),
      hint: game.i18n.localize("CTSDND35.Help.MenuHint"),
      icon: "fas fa-book-open",
      type: CTSDND35HelpMenuApp,
      restricted: false,
    });
  } catch (err) {
    console.warn("CTS 3.5e SRD | Help settings menu failed to register; continuing.", err);
  }

  try {
    game.settings.registerMenu("cts-dnd-35", "systemChangelog", {
      name: game.i18n.localize("CTSDND35.Changelog.MenuName"),
      label: game.i18n.localize("CTSDND35.Changelog.MenuLabel"),
      hint: game.i18n.localize("CTSDND35.Changelog.MenuHint"),
      icon: "fas fa-clipboard-list",
      type: ChangelogMenuApp,
      restricted: false,
    });
  } catch (err) {
    console.warn("CTS 3.5e SRD | Update Log settings menu failed to register; continuing.", err);
  }

  try {
    game.settings.registerMenu("cts-dnd-35", "systemWelcome", {
      name: game.i18n.localize("CTSDND35.Welcome.MenuName"),
      label: game.i18n.localize("CTSDND35.Welcome.MenuLabel"),
      hint: game.i18n.localize("CTSDND35.Welcome.MenuHint"),
      icon: "fas fa-door-open",
      type: WelcomeMenuApp,
      restricted: false,
    });
  } catch (err) {
    console.warn("CTS 3.5e SRD | Welcome settings menu failed to register; continuing.", err);
  }

  // Register Actor sheet application classes
  foundry.documents.collections.Actors.unregisterSheet("core", foundry.appv1.sheets.ActorSheet);
  foundry.documents.collections.Actors.registerSheet("cts-dnd-35", CTSDND35ActorSheet, {
    types: ["character", "npc", "trap", "object", "vehicle"],
    makeDefault: true,
    label: "CTSDND35.SheetActorDefault",
  });

  // Register Item sheet application classes
  foundry.documents.collections.Items.unregisterSheet("core", foundry.appv1.sheets.ItemSheet);
  foundry.documents.collections.Items.registerSheet("cts-dnd-35", CTSDND35ItemSheet, {
    types: ["weapon", "armor", "equipment", "consumable", "feat", "feature", "spell", "class", "race", "template", "buff", "attack", "faction", "skill", "aura", "enhancement", "material"],
    makeDefault: true,
    label: "CTSDND35.SheetItemDefault",
  });

  Hooks.on("preCreateActor", (document, data) => {
    if (data.type !== "character" && data.type !== "npc" && data.type !== "trap" && data.type !== "object" && data.type !== "vehicle") return;
    const patch = {};
    if (foundry.utils.getProperty(data, "prototypeToken.bar1.attribute") === undefined) {
      patch["prototypeToken.bar1.attribute"] = "attributes.hp";
    }
    if (foundry.utils.getProperty(data, "prototypeToken.displayBars") === undefined) {
      patch["prototypeToken.displayBars"] = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
    }
    if (foundry.utils.getProperty(data, "prototypeToken.displayName") === undefined) {
      patch["prototypeToken.displayName"] = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
    }
    if (
      data.type === "character" &&
      foundry.utils.getProperty(data, "prototypeToken.sight.enabled") === undefined
    ) {
      patch["prototypeToken.sight.enabled"] = true;
    }
    const hasWidth = foundry.utils.getProperty(data, "prototypeToken.width") !== undefined;
    const hasHeight = foundry.utils.getProperty(data, "prototypeToken.height") !== undefined;
    if (!hasWidth && !hasHeight) {
      const sizeKey = String(foundry.utils.getProperty(data, "system.traits.size") ?? document.system?.traits?.size ?? "med").trim() || "med";
      const grid = gridSizeForSizeKey(sizeKey);
      patch["prototypeToken.width"] = grid.width;
      patch["prototypeToken.height"] = grid.height;
    }
    if (foundry.utils.getProperty(data, "prototypeToken.texture.src") === undefined) {
      const portrait = String(data.img || document.img || "").trim();
      if (portrait) patch["prototypeToken.texture.src"] = portrait;
    }
    if (Object.keys(patch).length) document.updateSource(patch);
  });

  Hooks.on("preCreateItem", (document, data) => {
    if (data.type === "faction") {
      document.updateSource({
        img: data.img || "icons/svg/star.svg",
        system: foundry.utils.mergeObject({ description: "", gearPct: 0 }, data.system ?? {}),
      });
    } else if (data.type === "template") {
      document.updateSource({
        img: data.img || "icons/svg/upgrade.svg",
        system: foundry.utils.mergeObject({ description: "", templateKind: "inherited", applied: false }, data.system ?? {}),
      });
    }
  });

  registerActorFactionGroupHooks();
  registerActorCharacterMechanicsHooks();
  registerActorSrdFolderHooks();
  registerActorPartyFolderHooks();

  Hooks.on("updateItem", (first, second) => {
    if (isFactionBulkPushActive()) return;
    const { item, actor } = getItemAndActorFromHookArgs(first, second);
    const owner = actor ?? item?.actor ?? (item?.parent?.documentName === "Actor" ? item.parent : null);
    if (!item || (item.type !== "faction" && item.type !== "feat" && item.type !== "template")) return;
    if (!owner?._sheet?.rendered || !(owner._sheet instanceof CTSDND35ActorSheet)) return;
    queueMicrotask(() => owner._sheet.render(false));
  });

  // Preload Handlebars templates
  return preloadHandlebarsTemplates();
});

/* -------------------------------------------- */
/*  Hooks: Ready                                */
/* -------------------------------------------- */

Hooks.once("ready", async function () {
  console.log("CTS 3.5e SRD | System Ready");
  try {
    const { registerImportedContent } = await import("./helpers/imported-content.mjs");
    await registerImportedContent();
    for (const actor of game.actors ?? []) actor.prepareData();
    // Linked tokens share the actor that was just prepared.
    for (const token of canvas?.tokens?.placeables ?? []) {
      if (!token.document?.actorLink) token.actor?.prepareData?.();
    }
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to register imported content.", err);
  }
  try {
    await migrateCharacterSheetOffCastHotkey();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to move the character sheet hotkey off C.", err);
  }
  try {
    await migrateCanvasMovementHotkeys();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to move token hotkeys off WASD.", err);
  }

  CONFIG.Item.typeLabels = foundry.utils.mergeObject(CONFIG.Item.typeLabels ?? {}, {
    faction: game.i18n.localize("CTSDND35.ItemTypeFaction"),
    template: game.i18n.localize("CTSDND35.ItemTypeTemplate"),
    skill: game.i18n.localize("CTSDND35.ItemTypeSkill"),
  });

  syncTouchBodyClass();
  CombatBar.refresh();
  try {
    await startCalendarForWorld();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Calendar failed to start.", err);
  }

  try {
    showWelcomeScreen();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to open the welcome screen.", err);
  }

  try {
    await showChangelogIfUpdated();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to open the update log after a version change.", err);
  }

  if (!game.user?.isGM) return;

  await ensurePlayerActorCreatePermission();
  await ensurePortraitUploadFolders();
  try {
    await syncDefaultTokenPortraitsForExistingWorld();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to sync existing character token images.", err);
  }
  await syncAllCharactersLevelUpStatus();
  try {
    const { repairAllCharacterTemplateLevelAdjustments } = await import("./utils/apply-template.mjs");
    await repairAllCharacterTemplateLevelAdjustments();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to repair template level adjustments.", err);
  }
  try {
    const { migrateAllToughnessHp } = await import("./helpers/toughness-hp.mjs");
    await migrateAllToughnessHp();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to apply Toughness hit points.", err);
  }
  try {
    const { repairImportedWeaponEquipment } = await import("./helpers/weapon-equipment-repair.mjs");
    await repairImportedWeaponEquipment();
  } catch (err) {
    console.warn("CTS 3.5e SRD | Unable to repair imported weapons stored as equipment.", err);
  }

  if (!game.settings.get("cts-dnd-35", "tokenSizesMigrated")) {
    try {
      await syncAllTokenSizesForExistingWorld();
      await game.settings.set("cts-dnd-35", "tokenSizesMigrated", true);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to migrate existing token sizes.", err);
    }
  }

  if (!game.settings.get("cts-dnd-35", "characterTokenDefaultsMigrated")) {
    try {
      await syncAllCharacterTokenDefaultsForExistingWorld();
      await game.settings.set("cts-dnd-35", "characterTokenDefaultsMigrated", true);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to migrate existing character token defaults.", err);
    }
  }

  if (!game.settings.get("cts-dnd-35", "tokenDisplayNamesMigrated")) {
    try {
      await syncAllTokenDisplayNamesForExistingWorld();
      await game.settings.set("cts-dnd-35", "tokenDisplayNamesMigrated", true);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to migrate existing token display names.", err);
    }
  }

  if (game.settings.get("cts-dnd-35", "enforceD35Diagonals")) {
    try {
      const desired = _getD35DiagonalRuleValue();
      if (game.settings.get("core", "gridDiagonals") !== desired) {
        await game.settings.set("core", "gridDiagonals", desired);
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Unable to set core diagonal movement rule.", err);
    }
  }

  if (game.settings.get("cts-dnd-35", "enforceFiveFootSquares")) {
    for (const scene of game.scenes ?? []) {
      const patch = _buildFiveFootGridPatch(scene.toObject());
      if (!patch) continue;
      try {
        await scene.update(patch);
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Unable to update grid scale for scene ${scene.name}.`, err);
      }
    }
  }
});

Hooks.on("preCreateScene", function (scene, createData) {
  if (!game.settings.get("cts-dnd-35", "enforceFiveFootSquares")) return;
  const patch = _buildFiveFootGridPatch(createData);
  if (patch) scene.updateSource(patch);
});

Hooks.on("preUpdateScene", function (scene, changedData) {
  if (!game.settings.get("cts-dnd-35", "enforceFiveFootSquares")) return;
  const nextData = foundry.utils.mergeObject(scene.toObject(), changedData, { inplace: false });
  const patch = _buildFiveFootGridPatch(nextData);
  if (patch) foundry.utils.mergeObject(changedData, patch);
});

/* -------------------------------------------- */
/*  Handlebars Helpers                          */
/* -------------------------------------------- */

Handlebars.registerHelper("cts-mod", function (value) {
  const mod = Math.floor((value - 10) / 2);
  return mod >= 0 ? `+${mod}` : `${mod}`;
});

Handlebars.registerHelper("cts-sign", function (value) {
  return value >= 0 ? `+${value}` : `${value}`;
});

Handlebars.registerHelper("cts-eq", function (a, b) {
  return a === b;
});

Handlebars.registerHelper("cts-or", function () {
  const args = Array.from(arguments);
  args.pop(); // Remove Handlebars options hash
  return args.some(Boolean);
});

Handlebars.registerHelper("cts-fixed2", function (value) {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : "0.00";
});

