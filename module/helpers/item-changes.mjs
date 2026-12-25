/**
 * Formula item Changes — numeric modifiers stored on gear, buffs, feats, and auras.
 */

import { evaluateFormulaNumber, formulaContextFromActor } from "./formula-eval.mjs";

export const CHANGE_TARGETS = Object.freeze([
  { key: "str", label: "Strength" },
  { key: "dex", label: "Dexterity" },
  { key: "con", label: "Constitution" },
  { key: "int", label: "Intelligence" },
  { key: "wis", label: "Wisdom" },
  { key: "cha", label: "Charisma" },
  { key: "ac", label: "AC (misc)" },
  { key: "dodge", label: "Dodge AC" },
  { key: "naturalArmor", label: "Natural armor" },
  { key: "shield", label: "Shield AC" },
  { key: "fort", label: "Fortitude" },
  { key: "ref", label: "Reflex" },
  { key: "will", label: "Will" },
  { key: "init", label: "Initiative" },
  { key: "bab", label: "Attack / BAB" },
  { key: "damage", label: "Damage" },
  { key: "landSpeed", label: "Land speed" },
  { key: "sr", label: "Spell resistance" },
  { key: "hp", label: "Hit points" },
]);

const TARGET_KEYS = new Set(CHANGE_TARGETS.map((row) => row.key));

export function normalizeItemChanges(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const key = String(entry.key || entry.target || "").trim();
    if (!TARGET_KEYS.has(key)) continue;
    const formula = String(entry.formula ?? entry.value ?? "0").trim() || "0";
    out.push({
      key,
      formula,
      bonusType: String(entry.bonusType || entry.type || "").trim(),
    });
  }
  return out;
}

export function itemChangesAreActive(item) {
  const type = String(item?.type || "");
  const system = item?.system ?? {};
  if (type === "buff" || type === "aura") {
    return system.active === true || system.active === "true";
  }
  if (["weapon", "armor", "equipment", "consumable"].includes(type)) {
    if (system.identified === false || system.identified === "false") return false;
    if (type === "weapon") return system.equipped !== false && system.equipped !== "false";
    return system.equipped === true || system.equipped === "true";
  }
  return true;
}

export function collectItemChangeBonuses(items, actorOrSystem) {
  const context = formulaContextFromActor(actorOrSystem);
  const totals = {};
  for (const row of CHANGE_TARGETS) totals[row.key] = 0;
  for (const item of items ?? []) {
    if (!itemChangesAreActive(item)) continue;
    for (const change of normalizeItemChanges(item.system?.changes)) {
      totals[change.key] += Math.trunc(evaluateFormulaNumber(change.formula, context, 0));
    }
  }
  return totals;
}

export function applyItemChangeBonuses(systemData, bonuses, { skipAbilities = false } = {}) {
  if (!systemData || !bonuses) return systemData;
  systemData.attributes ??= {};
  systemData.attributes.ac ??= { bonuses: {} };
  systemData.attributes.ac.bonuses ??= {};
  systemData.attributes.savingThrows ??= {};
  systemData.attributes.init ??= {};
  systemData.attributes.bab ??= {};
  systemData.attributes.speed ??= { land: {} };
  systemData.attributes.speed.land ??= {};
  systemData.attributes.sr ??= { value: 0 };
  systemData.attributes.hp ??= {};
  systemData.abilities ??= {};

  if (!skipAbilities) {
    for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
      if (!systemData.abilities[key]) continue;
      systemData.abilities[key].featBonus = Math.trunc(Number(systemData.abilities[key].featBonus) || 0) + Math.trunc(Number(bonuses[key]) || 0);
    }
  }
  systemData.attributes.ac.bonuses.misc = Math.trunc(Number(systemData.attributes.ac.bonuses.misc) || 0) + Math.trunc(Number(bonuses.ac) || 0);
  systemData.attributes.ac.bonuses.dodge = Math.trunc(Number(systemData.attributes.ac.bonuses.dodge) || 0) + Math.trunc(Number(bonuses.dodge) || 0);
  systemData.attributes.ac.bonuses.naturalArmor = Math.trunc(Number(systemData.attributes.ac.bonuses.naturalArmor) || 0) + Math.trunc(Number(bonuses.naturalArmor) || 0);
  systemData.attributes.ac.bonuses.shield = Math.trunc(Number(systemData.attributes.ac.bonuses.shield) || 0) + Math.trunc(Number(bonuses.shield) || 0);
  for (const save of ["fort", "ref", "will"]) {
    systemData.attributes.savingThrows[save] ??= { effectBonus: 0 };
    systemData.attributes.savingThrows[save].effectBonus = Math.trunc(Number(systemData.attributes.savingThrows[save].effectBonus) || 0) + Math.trunc(Number(bonuses[save]) || 0);
  }
  systemData.attributes.init.effectBonus = Math.trunc(Number(systemData.attributes.init.effectBonus) || 0) + Math.trunc(Number(bonuses.init) || 0);
  systemData.attributes.bab.effectBonus = Math.trunc(Number(systemData.attributes.bab.effectBonus) || 0) + Math.trunc(Number(bonuses.bab) || 0);
  systemData.attributes.itemDamageBonus = Math.trunc(Number(systemData.attributes.itemDamageBonus) || 0) + Math.trunc(Number(bonuses.damage) || 0);
  systemData.attributes.speed.land.effectBonus = Math.trunc(Number(systemData.attributes.speed.land.effectBonus) || 0) + Math.trunc(Number(bonuses.landSpeed) || 0);
  systemData.attributes.sr.value = Math.max(0, Math.trunc(Number(systemData.attributes.sr.value) || 0) + Math.trunc(Number(bonuses.sr) || 0));
  if (bonuses.hp) {
    systemData.attributes.hp.max = Math.trunc(Number(systemData.attributes.hp.max) || 0) + Math.trunc(Number(bonuses.hp) || 0);
  }
  return systemData;
}
