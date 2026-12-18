/**
 * Settings menu for configuring Critical Hit & Fumble house rules,
 * including picking a built-in table, a world RollTable, a Cards deck, or a custom UUID.
 */

import { saveHouseRules } from "../utils/house-rules.mjs";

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

export class CritFumbleSettingsApp extends foundry.appv1.api.FormApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-crit-fumble-settings",
      title: game.i18n.localize("CTSDND35.CritFumble.MenuTitle"),
      classes: ["cts-dnd-35", "cts-cf-settings"],
      template: "systems/cts-dnd-35/templates/apps/crit-fumble-settings.hbs",
      width: 520,
      height: "auto",
      submitOnChange: false,
      closeOnSubmit: true,
      resizable: false,
      scrollY: [".window-content"],
    });
  }

  getData() {
    const enabled = Boolean(game.settings.get(SYSTEM_ID, "enableCritFumbleRules"));
    const autoApplyKill = Boolean(game.settings.get(SYSTEM_ID, "critFumbleAutoApplyKill"));
    const autoEndTurn = Boolean(game.settings.get(SYSTEM_ID, "critFumbleAutoEndTurn"));
    const autoApplyEffects = Boolean(game.settings.get(SYSTEM_ID, "critFumbleAutoApplyEffects"));
    const critSource = String(game.settings.get(SYSTEM_ID, "critEffectSource") || "builtin");
    const fumbleSource = String(game.settings.get(SYSTEM_ID, "fumbleEffectSource") || "builtin");
    const critDiscardPile = String(game.settings.get(SYSTEM_ID, "critDiscardPile") || "");
    const fumbleDiscardPile = String(game.settings.get(SYSTEM_ID, "fumbleDiscardPile") || "");

    return {
      enabled,
      autoApplyKill,
      autoEndTurn,
      autoApplyEffects,
      crit: buildSourceOptions(critSource),
      fumble: buildSourceOptions(fumbleSource),
      discardOptions: buildDiscardOptions(),
      critDiscardPile,
      fumbleDiscardPile,
    };
  }

  async _updateObject(_event, formData) {
    const critFinal =
      formData.critSourceSelect === "__custom__"
        ? String(formData.critSourceCustom || "").trim() || "builtin"
        : String(formData.critSourceSelect || "builtin");
    const fumbleFinal =
      formData.fumbleSourceSelect === "__custom__"
        ? String(formData.fumbleSourceCustom || "").trim() || "builtin"
        : String(formData.fumbleSourceSelect || "builtin");

    const on = Boolean(formData.enabled);
    await saveHouseRules(
      {
        nat20AutoCrit: on,
        nat1Fumble: on,
        critConfirmDrawsTable: on,
        fumbleConfirmDrawsTable: on,
        triple20AutoKill: Boolean(formData.autoApplyKill),
        fumbleLosesTurn: Boolean(formData.autoEndTurn),
        autoApplyCritFumbleEffects: Boolean(formData.autoApplyEffects),
      },
      {
        critSource: critFinal,
        fumbleSource: fumbleFinal,
        critDiscardPile: String(formData.critDiscardPile || "").trim(),
        fumbleDiscardPile: String(formData.fumbleDiscardPile || "").trim(),
      }
    );
    ui.notifications?.info("Critical Hit & Fumble settings saved.");
  }
}
