/**
 * Formula item Changes — numeric modifiers stored on gear, buffs, feats, and auras.
 *
 * One change: { key, formula, bonusType, condition?, note? }
 * - `key` is one of CHANGE_TARGETS or `skill:<skillKey>` (e.g. `skill:hid`).
 * - `condition` limits when the change applies. Blank always applies.
 *   `vs:<tag>` applies against a matching effect, creature type, or alignment
 *   (vs:poison, vs:fear, vs:enchantment, vs:undead, vs:evil, vs:spell, vs:trap).
 *   `toggle:<name>` applies while system.attributes.combat.toggles[name] is on.
 */

import { evaluateFormulaNumber, formulaContextFromActor } from "./formula-eval.mjs";
import { createTypedBonusPool, combineTypedBonus } from "./house-rules.mjs";
import { CTSDND35 } from "./config.mjs";
import { featureIsOn } from "./feature-toggles.mjs";

export const CHANGE_TARGETS = Object.freeze([
  { key: "str", label: "Strength" },
  { key: "dex", label: "Dexterity" },
  { key: "con", label: "Constitution" },
  { key: "int", label: "Intelligence" },
  { key: "wis", label: "Wisdom" },
  { key: "cha", label: "Charisma" },
  { key: "ac", label: "AC (misc)" },
  { key: "armor", label: "Armor AC" },
  { key: "dodge", label: "Dodge AC" },
  { key: "deflection", label: "Deflection AC" },
  { key: "naturalArmor", label: "Natural armor" },
  { key: "shield", label: "Shield AC" },
  { key: "saves", label: "All saves" },
  { key: "fort", label: "Fortitude" },
  { key: "ref", label: "Reflex" },
  { key: "will", label: "Will" },
  { key: "init", label: "Initiative" },
  { key: "attack", label: "Attack rolls" },
  { key: "meleeAttack", label: "Melee attack" },
  { key: "rangedAttack", label: "Ranged attack" },
  { key: "bab", label: "Base attack bonus" },
  { key: "damage", label: "Damage" },
  { key: "meleeDamage", label: "Melee damage" },
  { key: "rangedDamage", label: "Ranged damage" },
  { key: "grapple", label: "Grapple" },
  { key: "landSpeed", label: "Land speed" },
  { key: "flySpeed", label: "Fly speed" },
  { key: "swimSpeed", label: "Swim speed" },
  { key: "climbSpeed", label: "Climb speed" },
  { key: "burrowSpeed", label: "Burrow speed" },
  { key: "sr", label: "Spell resistance" },
  { key: "hp", label: "Hit points" },
  { key: "dr", label: "Damage reduction (note = bypass)" },
  { key: "resistFire", label: "Fire resistance" },
  { key: "resistCold", label: "Cold resistance" },
  { key: "resistAcid", label: "Acid resistance" },
  { key: "resistElectricity", label: "Electricity resistance" },
  { key: "resistSonic", label: "Sonic resistance" },
  { key: "fortification", label: "Fortification %" },
  { key: "concealment", label: "Concealment %" },
  { key: "fastHealing", label: "Fast healing" },
  { key: "regeneration", label: "Regeneration (note = bypass)" },
  { key: "casterLevel", label: "Caster level" },
  { key: "spellDc", label: "Spell DC" },
  { key: "spellPenetration", label: "Spell penetration" },
  { key: "sneakDice", label: "Sneak attack dice" },
  { key: "darkvision", label: "Darkvision (ft)" },
  { key: "allSkills", label: "All skills" },
  ...Object.entries(CTSDND35.skills || {}).map(([key, def]) => ({ key: `skill:${key}`, label: `Skill: ${def.label}` })),
]);

const TARGET_KEYS = new Set(CHANGE_TARGETS.map((row) => row.key));
const MAX_KEYS = new Set(["sr", "dr", "resistFire", "resistCold", "resistAcid", "resistElectricity", "resistSonic", "fortification", "concealment", "fastHealing", "regeneration", "darkvision"]);
const AC_BUCKET_FOR_TYPE = { armor: "armor", shield: "shield", deflection: "deflection", dodge: "dodge", natural: "naturalArmor", insight: "insight", luck: "luck", sacred: "sacred", profane: "profane", morale: "morale", circumstance: "circumstance" };

export function isChangeTarget(key) {
  return TARGET_KEYS.has(key) || /^skill:[\w-]+$/.test(String(key || ""));
}

/** Forms save indexed rows as an object ({0: {...}}); accept that and arrays. */
export function changeList(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === "object") {
    return Object.keys(raw).sort((a, b) => Number(a) - Number(b)).map((k) => raw[k]);
  }
  return [];
}

export function normalizeItemChanges(raw) {
  const out = [];
  for (const entry of changeList(raw)) {
    if (!entry || typeof entry !== "object") continue;
    const key = String(entry.key || entry.target || "").trim();
    if (!isChangeTarget(key)) continue;
    const formula = String(entry.formula ?? entry.value ?? "0").trim() || "0";
    const row = {
      key,
      formula,
      bonusType: String(entry.bonusType || entry.type || "").trim(),
    };
    const condition = String(entry.condition || "").trim();
    const note = String(entry.note || "").trim();
    if (condition) row.condition = condition;
    if (note) row.note = note;
    out.push(row);
  }
  return out;
}

export function itemChangesAreActive(item) {
  const type = String(item?.type || "");
  const system = item?.system ?? {};
  if (type === "aura" && (system.affects === "enemies" || system.affectsSelf === false || system.affectsSelf === "false")) return false;
  if (type === "buff" || type === "aura") {
    return system.active === true || system.active === "true";
  }
  if (["weapon", "armor", "equipment", "consumable"].includes(type)) {
    if (system.identified === false || system.identified === "false") return false;
    if (type === "weapon") return system.equipped !== false && system.equipped !== "false";
    return system.equipped === true || system.equipped === "true";
  }
  if (type === "feature") return featureIsOn(item);
  return true;
}

function conditionState(condition, system) {
  if (!condition) return "on";
  const m = /^toggle:(.+)$/i.exec(condition);
  if (m) {
    const v = system?.attributes?.combat?.toggles?.[m[1].trim()];
    return v === true || v === "true" ? "on" : "off";
  }
  return "situational";
}

/**
 * Evaluate every active change on the items plus any extra rows supplied by rules code.
 * @returns {{ active: object[], situational: object[], toggles: object[] }}
 */
export function evaluateChanges(items, actorOrSystem, extra = []) {
  const system = actorOrSystem?.system ?? actorOrSystem ?? {};
  const context = formulaContextFromActor(actorOrSystem);
  const active = [];
  const situational = [];
  const toggles = new Map();
  const take = (change, source) => {
    const value = Math.trunc(evaluateFormulaNumber(change.formula, context, 0));
    if (!value) return;
    const row = { key: change.key, value, bonusType: change.bonusType || "", condition: change.condition || "", note: change.note || "", source: change.source || source || "" };
    const m = /^toggle:(.+)$/i.exec(row.condition);
    if (m && !toggles.has(m[1].trim())) toggles.set(m[1].trim(), { key: m[1].trim(), label: row.source || m[1].trim() });
    const state = conditionState(row.condition, system);
    if (state === "on") active.push(row);
    else if (state === "situational") situational.push(row);
  };
  for (const item of items ?? []) {
    if (!itemChangesAreActive(item)) continue;
    for (const change of normalizeItemChanges(item.system?.changes)) take(change, item.name);
  }
  for (const raw of extra ?? []) {
    for (const change of normalizeItemChanges([raw])) take({ ...change, source: raw.source }, raw.source);
  }
  return { active, situational, toggles: [...toggles.values()] };
}

export function totalChanges(rows, { stackAll = false } = {}) {
  const totals = {};
  for (const row of CHANGE_TARGETS) totals[row.key] = 0;
  const pool = createTypedBonusPool({ stackAll });
  const keys = new Set();
  for (const row of rows) {
    if (MAX_KEYS.has(row.key)) {
      totals[row.key] = Math.max(totals[row.key] || 0, row.value);
      continue;
    }
    const targets = row.key === "saves" ? ["fort", "ref", "will"] : [row.key];
    if (row.key === "saves") {
      pool.add("saves", row.value, row.bonusType);
      keys.add("saves");
    }
    for (const t of targets) {
      pool.add(t, row.value, row.bonusType);
      keys.add(t);
    }
  }
  for (const k of keys) totals[k] = pool.total(k);
  return totals;
}

export function collectItemChangeBonuses(items, actorOrSystem) {
  return totalChanges(evaluateChanges(items, actorOrSystem).active);
}

const FAVORED_ALIASES = { elf: ["drow"], dwarf: ["duergar"], gnome: ["svirfneblin"], goblinoid: ["goblin", "hobgoblin", "bugbear"], reptilian: ["kobold", "lizardfolk", "troglodyte"] };

/** Exact creature type, with an optional required subtype: "undead", "humanoid (orc)". */
export function favoredEnemyMatches(condition, tags) {
  const m = /^([a-z ]+?)\s*(?:\(([a-z ]+)\))?$/.exec(String(condition).replace(/^vs:/i, "").trim().toLowerCase());
  if (!m || !tags.includes(m[1])) return false;
  if (m[1] === "humanoid" && tags.includes("monstrous humanoid")) return false;
  return !m[2] || [m[2], ...(FAVORED_ALIASES[m[2]] || [])].some((s) => tags.includes(s));
}

/**
 * Sum of situational changes for `key` whose `vs:` tag matches any of `tags`.
 * `saves` rows count toward each individual save.
 */
export function situationalBonus(system, key, tags = []) {
  const rows = system?.attributes?.situational || [];
  const want = (Array.isArray(tags) ? tags : [tags]).map((t) => String(t || "").toLowerCase()).filter(Boolean);
  if (!rows.length || !want.length) return 0;
  const hits = rows.filter((row) => {
    if (row.key !== key && !(row.key === "saves" && ["fort", "ref", "will"].includes(key))) return false;
    const tag = String(row.condition).replace(/^vs:/i, "").trim().toLowerCase();
    if (row.bonusType === "favored enemy") return favoredEnemyMatches(tag, want);
    return tag.split(/[,|]/).map((t) => t.trim()).filter(Boolean).some((t) => want.some((w) => w === t || w.includes(t)));
  });
  return totalChanges(hits.map((r) => ({ ...r, key })))[key] || 0;
}

/** AC bucket a change lands in, or "" when it is not an AC change. */
export function acBucketForChange(row) {
  if (["armor", "dodge", "deflection", "naturalArmor", "shield"].includes(row.key)) return row.key;
  if (row.key !== "ac") return "";
  const t = String(row.bonusType || "").toLowerCase().replace("natural armor", "natural");
  return AC_BUCKET_FOR_TYPE[t] || "misc";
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
  const n = (v) => Math.trunc(Number(v) || 0);

  if (!skipAbilities) {
    for (const key of ["str", "dex", "con", "int", "wis", "cha"]) {
      if (!systemData.abilities[key]) continue;
      systemData.abilities[key].featBonus = n(systemData.abilities[key].featBonus) + n(bonuses[key]);
    }
  }
  const acb = systemData.attributes.ac.bonuses;
  acb.misc = n(acb.misc) + n(bonuses.ac);
  acb.dodge = n(acb.dodge) + n(bonuses.dodge);
  acb.naturalArmor = n(acb.naturalArmor) + n(bonuses.naturalArmor);
  acb.shield = n(acb.shield) + n(bonuses.shield);
  acb.armor = combineTypedBonus(acb.armor, n(bonuses.armor));
  acb.deflection = combineTypedBonus(acb.deflection, n(bonuses.deflection));
  for (const save of ["fort", "ref", "will"]) {
    systemData.attributes.savingThrows[save] ??= { effectBonus: 0 };
    systemData.attributes.savingThrows[save].effectBonus = n(systemData.attributes.savingThrows[save].effectBonus) + n(bonuses[save]);
  }
  systemData.attributes.init.effectBonus = n(systemData.attributes.init.effectBonus) + n(bonuses.init);
  systemData.attributes.bab.effectBonus = n(systemData.attributes.bab.effectBonus) + n(bonuses.bab);
  systemData.attributes.itemDamageBonus = n(systemData.attributes.itemDamageBonus) + n(bonuses.damage);
  systemData.attributes.speed.land.effectBonus = n(systemData.attributes.speed.land.effectBonus) + n(bonuses.landSpeed);
  systemData.attributes.sr.value = Math.max(0, n(systemData.attributes.sr.value) + n(bonuses.sr));
  if (bonuses.hp) {
    systemData.attributes.hp.max = n(systemData.attributes.hp.max) + n(bonuses.hp);
  }
  return systemData;
}
