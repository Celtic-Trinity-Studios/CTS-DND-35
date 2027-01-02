/**
 * Foundry runtime bridge for CTS 3.5e SRD House Rules.
 * Stores all house rules in a single world setting and keeps legacy standalone
 * settings (crit/fumble toggles, flaws, diagonals) in sync.
 */

import {
  DEFAULT_HOUSE_RULES,
  HOUSE_RULE_PRESETS,
  normalizeHouseRules,
} from "../helpers/house-rules.mjs";

const SYSTEM_ID = "cts-dnd-35";
const SETTING_KEY = "houseRules";

function safeGet(key, fallback) {
  try {
    if (!game?.settings?.settings?.has?.(`${SYSTEM_ID}.${key}`)) return fallback;
    return game.settings.get(SYSTEM_ID, key);
  } catch {
    return fallback;
  }
}

/**
 * Read the active normalized house rules synchronously.
 * Merges legacy standalone settings when a key has not yet been explicitly stored.
 * @returns {typeof DEFAULT_HOUSE_RULES}
 */
export function getHouseRules() {
  const signature = storedRulesSignature();
  if (signature === null) return readHouseRules();
  if (signature !== cachedSignature) {
    cachedRules = readHouseRules();
    cachedSignature = signature;
  }
  return { ...cachedRules };
}

const RULE_SETTING_IDS = [
  SETTING_KEY, "enableCritFumbleRules", "critFumbleAutoApplyKill", "critFumbleAutoEndTurn",
  "critFumbleAutoApplyEffects", "maxFlawsPerCharacter", "enforceD35Diagonals",
].map((key) => `${SYSTEM_ID}.${key}`);
let cachedSignature = null;
let cachedRules = null;

/**
 * Foundry builds a new Setting document for every unset key it reads, and actor
 * preparation reads house rules many times. Reuse the result until a stored value changes.
 */
function storedRulesSignature() {
  const settings = globalThis.game?.settings;
  const storage = settings?.storage?.get?.("world");
  if (typeof storage?.[Symbol.iterator] !== "function" || !settings.settings?.has?.(RULE_SETTING_IDS[0])) return null;
  let signature = `${settings.settings.size}`;
  for (const doc of storage) {
    if (RULE_SETTING_IDS.includes(doc.key)) signature += `|${doc.key}=${doc._source?.value}`;
  }
  return signature;
}

function readHouseRules() {
  const stored = safeGet(SETTING_KEY, null);
  const base = stored && typeof stored === "object" ? { ...stored } : {};

  // Respect legacy settings if houseRules hasn't been customized yet for those keys
  const legacyCf = safeGet("enableCritFumbleRules", undefined);
  if (legacyCf !== undefined) {
    if (base.nat20AutoCrit === undefined) base.nat20AutoCrit = Boolean(legacyCf);
    if (base.nat1Fumble === undefined) base.nat1Fumble = Boolean(legacyCf);
    if (base.critConfirmDrawsTable === undefined) base.critConfirmDrawsTable = Boolean(legacyCf);
    if (base.fumbleConfirmDrawsTable === undefined) base.fumbleConfirmDrawsTable = Boolean(legacyCf);
  }
  const legacyKill = safeGet("critFumbleAutoApplyKill", undefined);
  if (legacyKill !== undefined && base.triple20AutoKill === undefined) {
    base.triple20AutoKill = Boolean(legacyKill);
  }
  const legacyEndTurn = safeGet("critFumbleAutoEndTurn", undefined);
  if (legacyEndTurn !== undefined && base.fumbleLosesTurn === undefined) {
    base.fumbleLosesTurn = Boolean(legacyEndTurn);
  }
  const legacyAutoApply = safeGet("critFumbleAutoApplyEffects", undefined);
  if (legacyAutoApply !== undefined && base.autoApplyCritFumbleEffects === undefined) {
    base.autoApplyCritFumbleEffects = Boolean(legacyAutoApply);
  }
  const legacyFlaws = safeGet("maxFlawsPerCharacter", undefined);
  if (legacyFlaws !== undefined && base.maxFlaws === undefined) {
    base.maxFlaws = Number(legacyFlaws);
  }
  const legacyDiag = safeGet("enforceD35Diagonals", undefined);
  if (legacyDiag !== undefined && base.diagonalRule === undefined) {
    base.diagonalRule = legacyDiag ? "5-10-5" : "5-5-5";
  }

  return normalizeHouseRules(base);
}

/**
 * Re-prepare and re-render all open actor sheets & combat tracker after a rule change.
 */
export function refreshWorldAfterHouseRulesChange() {
  try {
    if (game?.actors) {
      for (const actor of game.actors) {
        actor.prepareData();
        if (actor._sheet?.rendered) actor._sheet.render(false);
      }
    }
    if (canvas?.tokens?.placeables) {
      for (const tok of canvas.tokens.placeables) {
        if (tok.actor && !tok.document?.actorLink) {
          tok.actor.prepareData();
          if (tok.actor._sheet?.rendered) tok.actor._sheet.render(false);
        }
      }
    }
    const badge = document.querySelector("#cts-dnd-35-house-rules-sidebar .cts-hr-count");
    if (badge) {
      import("../helpers/house-rules.mjs").then(({ countActiveHouseRules }) => {
        const n = countActiveHouseRules(getHouseRules());
        badge.textContent = n > 0 ? String(n) : "";
        badge.hidden = n <= 0;
      });
    }
    import("../apps/house-rules-wiki-app.mjs")
      .then(({ HouseRulesWikiApp }) => HouseRulesWikiApp?.refreshIfOpen?.())
      .catch(() => {});
    if (ui?.windows) {
      for (const app of Object.values(ui.windows)) {
        const name = app?.constructor?.name;
        if (app?.rendered && (name === "CharacterWizard" || name === "LevelUpWizard")) {
          try { app.render(false); } catch { /* ignore stale windows */ }
        }
      }
    }
    for (const win of Object.values(ui?.windows ?? {})) {
      if (win?.rendered && (win.id === "cts-combat-window" || win.id === "cts-spellcasting-window")) {
        try { win.render(false); } catch { /* ignore stale windows */ }
      }
    }
    for (const win of globalThis.foundry?.applications?.instances?.values?.() ?? []) {
      if (win?.rendered && (win.id === "cts-combat-window" || win.id === "cts-spellcasting-window")) {
        try { win.render(false); } catch { /* ignore stale windows */ }
      }
    }
  } catch (err) {
    console.warn("CTS 3.5e SRD | Error refreshing actors after house rule update.", err);
  }
}

/**
 * Save a partial or full house rules object (GM only) and sync legacy settings.
 * @param {Partial<typeof DEFAULT_HOUSE_RULES>} nextPartial
 * @param {object} [critFumbleSources] Optional crit/fumble table & deck refs.
 */
export async function saveHouseRules(nextPartial, critFumbleSources = null) {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Only the GM can change house rules.");
    return getHouseRules();
  }
  const merged = normalizeHouseRules({ ...getHouseRules(), ...nextPartial });
  await game.settings.set(SYSTEM_ID, SETTING_KEY, merged);

  const safeSet = async (key, value) => {
    try {
      if (game.settings.settings.has(`${SYSTEM_ID}.${key}`)) {
        const cur = game.settings.get(SYSTEM_ID, key);
        if (cur !== value) await game.settings.set(SYSTEM_ID, key, value);
      }
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not sync setting "${key}".`, err);
    }
  };

  // Sync legacy standalone settings so existing UI & code stay consistent
  await safeSet("enableCritFumbleRules", Boolean(merged.nat20AutoCrit || merged.nat1Fumble || merged.critConfirmDrawsTable || merged.fumbleConfirmDrawsTable));
  await safeSet("critFumbleAutoApplyKill", Boolean(merged.triple20AutoKill));
  await safeSet("critFumbleAutoEndTurn", Boolean(merged.fumbleLosesTurn));
  await safeSet("critFumbleAutoApplyEffects", Boolean(merged.autoApplyCritFumbleEffects));
  await safeSet("maxFlawsPerCharacter", merged.maxFlaws);
  await safeSet("enforceD35Diagonals", merged.diagonalRule === "5-10-5");
  await safeSet("enableGestalt", Boolean(merged.gestaltCampaign));
  await safeSet("enableFractionalBabSaves", Boolean(merged.fractionalBabSaves));

  if (critFumbleSources && typeof critFumbleSources === "object") {
    if (critFumbleSources.critSource !== undefined) await safeSet("critEffectSource", String(critFumbleSources.critSource || "builtin"));
    if (critFumbleSources.fumbleSource !== undefined) await safeSet("fumbleEffectSource", String(critFumbleSources.fumbleSource || "builtin"));
    if (critFumbleSources.critDiscardPile !== undefined) await safeSet("critDiscardPile", String(critFumbleSources.critDiscardPile || ""));
    if (critFumbleSources.fumbleDiscardPile !== undefined) await safeSet("fumbleDiscardPile", String(critFumbleSources.fumbleDiscardPile || ""));
  }

  refreshWorldAfterHouseRulesChange();
  import("../hooks/status-effects.mjs")
    .then(({ syncAllCharactersLevelUpStatus }) => syncAllCharactersLevelUpStatus?.())
    .catch(() => {});
  return merged;
}

/**
 * Apply a named preset ("raw" | "cts" | "modern").
 * @param {string} presetId
 */
export async function applyHouseRulesPreset(presetId) {
  const preset = HOUSE_RULE_PRESETS[presetId];
  if (!preset) return getHouseRules();
  return saveHouseRules({ ...preset.values });
}

/**
 * Register the hidden world setting backing House Rules.
 */
export function registerHouseRulesSetting() {
  game.settings.register(SYSTEM_ID, SETTING_KEY, {
    name: "House Rules",
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => refreshWorldAfterHouseRulesChange(),
  });
}

export { DEFAULT_HOUSE_RULES };
