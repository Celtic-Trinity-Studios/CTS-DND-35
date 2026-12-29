/**
 * Tabbed House Rules configuration dialog for CTS 3.5e SRD.
 * GMs can edit, save, and apply presets; players can view active rules read-only.
 */

import {
  HOUSE_RULE_PRESETS,
  RAW_D35_RULES,
  countActiveHouseRules,
  hasExplicitNpcXp,
  monsterXpForCr,
} from "../helpers/house-rules.mjs";
import {
  applyHouseRulesPreset,
  getHouseRules,
  saveHouseRules,
} from "../utils/house-rules.mjs";

const SYSTEM_ID = "cts-dnd-35";

function buildSourceOptions(currentValue) {
  const options = [
    { value: "builtin", label: "Built-in Pathfinder-style table (default)" },
    { value: "none", label: "None (disable extra card/table draw)" },
  ];

  const decks = Array.from(game.cards ?? [])
    .filter((c) => c.type === "deck")
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const deck of decks) {
    options.push({ value: deck.uuid, label: `Deck: ${deck.name}` });
  }

  const tables = Array.from(game.tables ?? []).sort((a, b) => a.name.localeCompare(b.name));
  for (const table of tables) {
    options.push({ value: table.uuid, label: `Table: ${table.name}` });
  }

  const normalized = String(currentValue || "builtin").trim();
  const isKnown = options.some((o) => o.value === normalized);
  options.push({ value: "__custom__", label: "Custom UUID (enter below)" });

  return {
    options,
    selected: isKnown ? normalized : "__custom__",
    customValue: isKnown ? "" : normalized,
  };
}

function buildDiscardOptions() {
  const options = [{ value: "", label: "None (draw randomly without discarding)" }];
  const piles = Array.from(game.cards ?? [])
    .filter((c) => c.type === "pile" || c.type === "hand")
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const pile of piles) {
    options.push({ value: pile.uuid, label: `${pile.name} (${pile.type})` });
  }
  return options;
}

export class HouseRulesApp extends foundry.appv1.api.FormApplication {
  static _instance = null;

  static open() {
    if (!this._instance) {
      this._instance = new this();
    }
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-house-rules",
      title: "CTS 3.5e SRD — House Rules",
      classes: ["cts-dnd-35", "cts-hr-app"],
      template: "systems/cts-dnd-35/templates/apps/house-rules.hbs",
      width: 680,
      height: 640,
      resizable: true,
      submitOnChange: false,
      closeOnSubmit: false,
      tabs: [{ navSelector: ".cts-hr-tabs", contentSelector: ".cts-hr-body", initial: "crits" }],
      scrollY: [".cts-hr-body"],
    });
  }

  getData() {
    const isGM = Boolean(game.user?.isGM);
    const rules = getHouseRules();
    const activeCount = countActiveHouseRules(rules);

    const critSource = String(game.settings.get(SYSTEM_ID, "critEffectSource") || "builtin");
    const fumbleSource = String(game.settings.get(SYSTEM_ID, "fumbleEffectSource") || "builtin");
    const critDiscardPile = String(game.settings.get(SYSTEM_ID, "critDiscardPile") || "");
    const fumbleDiscardPile = String(game.settings.get(SYSTEM_ID, "fumbleDiscardPile") || "");

    const diff = {};
    for (const key of Object.keys(RAW_D35_RULES)) {
      diff[key] = rules[key] !== RAW_D35_RULES[key];
    }

    return {
      isGM,
      readOnly: !isGM,
      rules,
      diff,
      activeCount,
      presets: Object.values(HOUSE_RULE_PRESETS),
      crit: buildSourceOptions(critSource),
      fumble: buildSourceOptions(fumbleSource),
      discardOptions: buildDiscardOptions(),
      critDiscardPile,
      fumbleDiscardPile,
    };
  }

  activateListeners(html) {
    super.activateListeners(html);

    html.find(".cts-hr-preset-btn").on("click", async (ev) => {
      ev.preventDefault();
      if (!game.user?.isGM) return;
      const presetId = ev.currentTarget.dataset.preset;
      const preset = HOUSE_RULE_PRESETS[presetId];
      if (!preset) return;
      await applyHouseRulesPreset(presetId);
      ui.notifications?.info(`Applied House Rules preset: ${preset.label}.`);
      this.render(false);
    });

    html.find(".cts-hr-autofill-npc-xp").on("click", async (ev) => {
      ev.preventDefault();
      if (!game.user?.isGM) return;
      const curve = String(html.find('select[name="xpCurve"]').val() || getHouseRules().xpCurve || "d35");
      let updated = 0;
      for (const actor of game.actors ?? []) {
        if (actor.type !== "npc") continue;
        const raw = actor.system?.details?.xpValue;
        if (hasExplicitNpcXp(raw)) continue;
        const cr = actor.system?.details?.cr ?? actor.system?.details?.challengeRating;
        if (cr === undefined || cr === null || cr === "") continue;
        const xp = monsterXpForCr(cr, curve);
        if (xp <= 0) continue;
        await actor.update({ "system.details.xpValue": xp });
        updated += 1;
      }
      if (updated > 0) {
        ui.notifications?.info(`Autofilled flat XP on ${updated} world NPC${updated === 1 ? "" : "s"}.`);
      } else {
        ui.notifications?.info("All world NPCs with a CR already have a custom XP value.");
      }
    });

    html.find(".cts-hr-wiki-btn").on("click", (ev) => {
      ev.preventDefault();
      game.ctsdnd35?.openHouseRulesWiki?.();
    });

    html.find(".cts-hr-close-btn").on("click", (ev) => {
      ev.preventDefault();
      this.close();
    });

    // Show/hide custom UUID inputs cleanly
    const syncCustom = (selectName, inputWrapSelector) => {
      const sel = html.find(`select[name="${selectName}"]`);
      const wrap = html.find(inputWrapSelector);
      const toggle = () => wrap.toggle(sel.val() === "__custom__");
      sel.on("change", toggle);
      toggle();
    };
    syncCustom("critSourceSelect", ".cts-hr-crit-custom-wrap");
    syncCustom("fumbleSourceSelect", ".cts-hr-fumble-custom-wrap");
  }

  async _updateObject(_event, formData) {
    if (!game.user?.isGM) return;

    const critSource =
      formData.critSourceSelect === "__custom__"
        ? String(formData.critSourceCustom || "").trim() || "builtin"
        : String(formData.critSourceSelect || "builtin");
    const fumbleSource =
      formData.fumbleSourceSelect === "__custom__"
        ? String(formData.fumbleSourceCustom || "").trim() || "builtin"
        : String(formData.fumbleSourceSelect || "builtin");

    const next = {
      nat20AutoCrit: Boolean(formData.nat20AutoCrit),
      autoConfirmCrits: Boolean(formData.autoConfirmCrits),
      critConfirmDrawsTable: Boolean(formData.critConfirmDrawsTable),
      expandedCritDrawsTable: Boolean(formData.expandedCritDrawsTable),
      triple20AutoKill: Boolean(formData.triple20AutoKill),
      critDamageMode: String(formData.critDamageMode || "standard"),
      stackKeenAndImprovedCrit: Boolean(formData.stackKeenAndImprovedCrit),
      nat1Fumble: Boolean(formData.nat1Fumble),
      fumbleConfirmDrawsTable: Boolean(formData.fumbleConfirmDrawsTable),
      fumbleLosesTurn: Boolean(formData.fumbleLosesTurn),
      autoApplyCritFumbleEffects: Boolean(formData.autoApplyCritFumbleEffects),

      freeWeaponFinesse: Boolean(formData.freeWeaponFinesse),
      flankingBonus: Number(formData.flankingBonus ?? 2),
      diagonalRule: String(formData.diagonalRule || "5-10-5"),
      crittingUndeadConstructs: Boolean(formData.crittingUndeadConstructs),
      massiveDamageRule: String(formData.massiveDamageRule || "50"),
      potionsAsSwiftAction: Boolean(formData.potionsAsSwiftAction),
      autoApplySpellEffects: Boolean(formData.autoApplySpellEffects),
      divineHealingWarlock: Boolean(formData.divineHealingWarlock),

      classLevelXp: Boolean(formData.classLevelXp),
      xpCurve: String(formData.xpCurve || "d35"),
      classXpCountMultiplier: Boolean(formData.classXpCountMultiplier),
      classUnlockXpBase: Number(formData.classUnlockXpBase ?? 0),
      requireTrainerForNewClass: Boolean(formData.requireTrainerForNewClass),
      noMulticlassXpPenalty: Boolean(formData.noMulticlassXpPenalty),
      fractionalBabSaves: Boolean(formData.fractionalBabSaves),
      gestaltCampaign: Boolean(formData.gestaltCampaign),
      featProgression: String(formData.featProgression || "every3"),
      crossClassCost1: Boolean(formData.crossClassCost1),
      crossClassFullCap: Boolean(formData.crossClassFullCap),
      extraSkillPointsPerLevel: Number(formData.extraSkillPointsPerLevel ?? 0),
      maxFlaws: Number(formData.maxFlaws ?? 2),
      ignoreAlignmentRestrictions: Boolean(formData.ignoreAlignmentRestrictions),
      ignoreItemCreationXp: Boolean(formData.ignoreItemCreationXp),
      itemWeightPercent: formData.itemWeightPercent === "" || formData.itemWeightPercent == null
        ? 100
        : Number(formData.itemWeightPercent),

      levelUpHpRule: String(formData.levelUpHpRule || "standard"),
      deathThreshold: String(formData.deathThreshold || "neg10"),
      restHealingRule: String(formData.restHealingRule || "raw"),

      nat20Nat1Skills: String(formData.nat20Nat1Skills || "none"),
      nat20Nat1SavesBadge: Boolean(formData.nat20Nat1SavesBadge),
      initiativeDie: String(formData.initiativeDie || "1d20"),
      stackAllBonuses: Boolean(formData.stackAllBonuses),
    };

    await saveHouseRules(next, {
      critSource,
      fumbleSource,
      critDiscardPile: String(formData.critDiscardPile || "").trim(),
      fumbleDiscardPile: String(formData.fumbleDiscardPile || "").trim(),
    });

    ui.notifications?.info("House rules saved.");
    this.render(false);
  }
}
