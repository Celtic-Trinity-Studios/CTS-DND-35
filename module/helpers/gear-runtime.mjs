/**
 * Runtime view of an actor's gear: which items are active, what they grant,
 * and how materials and special abilities change armor and weapons.
 */

import { abilityFromName, adamantineDr, applyMaterialToArmor, baneTags, itemMaterial } from "./enhancements-materials.mjs";
import { RACIAL_CONDITIONAL, conditionalForItem, racialConditionalKey } from "./gear-conditional.mjs";
import { armsFor, gearAbilities, gearEffects, toChange } from "./gear-effects.mjs";
import { BASE_ARMOR, specificArms } from "./gear-arms.mjs";
import { bonusesFromItem, grantedClassBlocks } from "./item-bonuses.mjs";
import { itemChangesAreActive, normalizeItemChanges } from "./item-changes.mjs";
import { armorPieceAcBonus, effectiveItemEnhancement } from "./item-status.mjs";
import { creatureTags } from "./rules-shared.mjs";
import { featureIsOn } from "./feature-toggles.mjs";
import { isDomainItem, resolveDomainData } from "./domains.mjs";
import { racialProfile } from "./racial-traits.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
export const on = (v) => v === true || v === "true";
const off = (v) => v === false || v === "false";
const ARCANE = /^(?:wizard|sorcerer|bard|beguiler|warmage|wu jen|dread necromancer|duskblade|hexblade|spellthief|archmage|eldritch knight|arcane trickster)/i;

export function gearState(system) {
  return system?.rules?.gear || {};
}

/** Stat-block monsters already include their gear in the printed numbers. */
export function gearIsBaked(actor, system) {
  const mode = gearState(system).effects;
  if (mode === "on") return false;
  if (mode === "off") return true;
  return actor?.type === "npc" && /monster/i.test(String(system?.details?.source || ""));
}

export function gearContext(actor, system = actor?.system || {}) {
  const items = [...(actor?.items ?? [])];
  const levels = {};
  let arcane = false;
  for (const i of items) {
    if (i?.type !== "class") continue;
    const k = String(i.name || "").toLowerCase().trim();
    levels[k] = (levels[k] || 0) + n(i.system?.level);
    if (n(i.system?.level) && (ARCANE.test(k) || /arcane/i.test(String(i.system?.spellcastingType || i.system?.casterType || "")))) arcane = true;
  }
  if (!arcane) arcane = Object.values(system.spellcasting?.classes || {}).some((c) => /arcane/i.test(String(c?.type || "")));
  const race = String(system.details?.race || "");
  return {
    tags: creatureTags({ system }),
    race: racialConditionalKey(race) || race.toLowerCase(),
    cls: (k) => Object.entries(levels).reduce((s, [name, l]) => s + (name === k || name.startsWith(`${k} `) ? l : 0), 0),
    mod: (k) => n(system.abilities?.[k]?.mod),
    arcane,
    armored: items.some((i) => i?.type === "armor" && on(i.system?.equipped)),
  };
}

export function autoEffectsOn(item) {
  return !off(item?.system?.autoEffects);
}

export function gearActive(item) {
  if (!["weapon", "armor", "equipment", "consumable"].includes(item?.type)) return false;
  return itemChangesAreActive(item) && autoEffectsOn(item);
}

export function gearMaterial(item) {
  const stored = String(item?.system?.material || "").trim();
  if (stored) return itemMaterial(item);
  return specificArms(item?.name)?.material || itemMaterial(item);
}

const armorCache = new WeakMap();
/** Armor data with material and specific-item adjustments. Never mutates the item. */
export function effectiveArmor(item) {
  const s = item?.system || {};
  if (!autoEffectsOn(item)) return s;
  const mat = gearMaterial(item);
  const arms = specificArms(item?.name);
  const over = arms?.kind === "armor" && !s.category ? arms.over : null;
  if (!mat && !over) return s;
  const hit = armorCache.get(s);
  const sig = `${mat}|${s.armorType}|${s.maxDex}|${s.checkPenalty}|${s.acp}|${s.arcaneSpellFailure}|${s.spellFailure}|${s.enhancement}|${s.acBonus}`;
  if (hit?.sig === sig) return hit.out;
  let out = s;
  if (over) {
    out = { ...s };
    if (over.type) out.armorType = over.type;
    if (over.maxDex != null) out.maxDex = over.maxDex;
    if (over.acp != null) out.checkPenalty = out.acp = over.acp;
    if (over.asf != null) out.arcaneSpellFailure = out.spellFailure = over.asf;
  }
  if (mat) out = applyMaterialToArmor(out, mat, { lightenType: true });
  if (out.armorType !== s.armorType && out.speedPenalty != null && out.speedPenalty !== "") out = { ...out, speedPenalty: "" };
  armorCache.set(s, { sig, out });
  return out;
}

export function weaponEnhancement(item) {
  return n(item?.system?.effectiveEnhancement ?? effectiveItemEnhancement(item?.system || {}));
}

/** Enhancement moved from a defending weapon to AC. */
export function defendingShift(item, abilities) {
  if (!abilities.some((a) => a.key === "defending")) return 0;
  return Math.max(0, Math.min(weaponEnhancement(item), n(item.system?.defendShift)));
}

const toggleKey = (s) => String(s).replace(/[.]/g, " ");
export const toggleOn = (system, key) => on(system?.attributes?.combat?.toggles?.[key]);

/** Everything the actor's active gear grants. */
export function collectGear(actor, system) {
  const ctx = gearContext(actor, system);
  const g = { ctx, changes: [], traits: new Set(), immune: new Set(), energyImmune: new Set(), vs: [], hourlyHeal: 0, wizardry: new Set(), fists: 0, archery: null, monk: 0, turnLevels: 0, doubleSpeed: false, asf: 0, vsRanged: 0, swimUnarmored: false, chargeDamage: "", toggles: [], sources: [] };
  const baked = gearIsBaked(actor, system);
  g.baked = baked;
  for (const item of actor?.items ?? []) {
    if (!gearActive(item)) continue;
    const fx = gearEffects(item, ctx);
    const src = item.name;
    for (const t of fx.traits) g.traits.add(t);
    for (const t of fx.immune) g.immune.add(t);
    if (fx.hourlyHeal) g.hourlyHeal = Math.max(g.hourlyHeal, fx.hourlyHeal === "level" ? Math.max(1, n(system.attributes?.hitDice)) : n(fx.hourlyHeal));
    if (fx.wizardry) g.wizardry.add(fx.wizardry);
    if (baked) continue;
    const manual = new Set(normalizeItemChanges(item.system?.changes).map((c) => c.key));
    const push = (row) => {
      if (manual.has(row.key)) return;
      const m = /^toggle:(.+)$/.exec(row.condition || "");
      g.changes.push(m ? { ...row, condition: `toggle:${toggleKey(m[1])}` } : row);
    };
    fx.changes.forEach(push);
    if (fx.known) g.sources.push(src);
    for (const e of fx.energyImmune) g.energyImmune.add(e);
    g.fists = Math.max(g.fists, n(fx.fists));
    if (fx.archery && (!g.archery || fx.archery[0] > g.archery[0])) g.archery = fx.archery;
    g.monk = Math.max(g.monk, n(fx.monk));
    g.turnLevels = Math.max(g.turnLevels, n(fx.turnLevels));
    g.doubleSpeed ||= Boolean(fx.doubleSpeed);
    g.asf += n(fx.asf);
    if (fx.vsRanged) g.changes.push(toChange(["ac", fx.vsRanged, fx.vsRanged > 0 ? "deflection" : "", { condition: "vs:ranged", note: "against ranged attacks" }], src));
    if (!fx.known && !manual.size && item.type === "equipment") genericChanges(item).forEach(push);
    g.swimUnarmored ||= Boolean(fx.swimUnarmored);
    if (fx.chargeDamage) g.chargeDamage = fx.chargeDamage;

    if (item.type === "armor" && gearMaterial(item) === "adamantine") {
      const v = adamantineDr(item.system?.armorType);
      if (v) push(toChange(["dr", v, "", { note: "—" }], src));
    }
    if (item.type === "equipment" && fx.legacyArms?.kind === "armor") {
      // Older copies of specific armor are plain equipment.
      const a = fx.legacyArms;
      const shield = /shield|buckler/.test(a.base);
      push(toChange([shield ? "shield" : "armor", armorPieceAcBonus({ acBonus: BASE_ARMOR[a.base]?.ac || 0, enhancement: a.enh }), shield ? "shield" : "armor"], src));
    }
    if (item.type === "weapon") {
      const arms = armsFor(item, ctx);
      const abs = gearAbilities(item, ctx);
      const shift = defendingShift(item, abs);
      if (shift) push(toChange(["ac", shift, "enhancement", { note: "Defending" }], src));
      const ranged = /ranged|rwak|thrown/i.test(String(item.system?.weaponSubtype || item.system?.actionType || "")) || on(item.system?.thrown);
      const vsRow = (tags, v, label) => {
        const condition = `vs:${baneTags(tags)}`;
        const key = ranged ? "rangedAttack" : "meleeAttack";
        if (!g.changes.some((c) => c.key === key && c.condition === condition)) g.changes.push({ key, formula: String(v), bonusType: "enhancement", condition, source: `${src} (${label})` });
      };
      for (const a of abs) {
        if ((a.key === "bane" || a.key === "dread") && a.choice) vsRow(a.choice, a.key === "dread" ? 4 : 2, a.def.label);
      }
      for (const [tags, v] of arms?.vs || []) vsRow(tags, v, src);
      if (arms?.toggle) g.toggles.push({ key: toggleKey(arms.toggle.key), label: `${src}: ${arms.toggle.key}` });
    }
  }
  return g;
}
const genericCache = new Map();
const BONUS_WORD = /[+-]\d+\s+(enhancement|competence|resistance|deflection|luck|insight|morale|sacred|profane|circumstance|dodge|armor|shield|natural armor)\s+bonus/i;
/** Typed Changes read from the text of a worn magic item the catalog does not know. */
export function genericChanges(item) {
  const s = item?.system || {};
  const type = String(s.equipmentType || "").toLowerCase();
  if (item?.type !== "equipment" || !["wondrous", "ring"].includes(type)) return [];
  const text = typeof s.description === "string" ? s.description : s.description?.value || "";
  if (!text || /MagicItems(?:I|II|VI)$|EpicMagicItems|Psionic/i.test(String(s.source || ""))) return [];
  const id = `${item.name}|${text.length}`;
  let rows = genericCache.get(id);
  if (rows) return rows;
  rows = [];
  const plain = text.replace(/<[^>]+>/g, " ");
  const m = BONUS_WORD.exec(plain);
  if (m && !abilityFromName(item.name, "armor")) {
    const word = m[1].toLowerCase();
    const b = bonusesFromItem(item);
    const add = (key, v, t = word, o) => { if (n(v)) rows.push(toChange([key, n(v), t, o], item.name)); };
    for (const [k, v] of Object.entries(b.abilities || {})) add(k, v, "enhancement");
    for (const [k, v] of Object.entries(b.skills || {})) add(`skill:${k}`, v, word === "competence" || word === "enhancement" ? word : "competence");
    if (b.fort && b.fort === b.ref && b.ref === b.will) add("saves", b.fort, ["resistance", "luck", "insight", "morale", "sacred", "profane"].includes(word) ? word : "resistance");
    else for (const k of ["fort", "ref", "will"]) add(k, b[k]);
    add("ac", b.ac, word === "enhancement" || word === "competence" ? "" : word);
    add("dodge", b.dodge, "dodge");
    add("naturalArmor", b.naturalArmor, "enhancement");
    add("shield", b.shield, "shield");
    for (const k of ["init", "attack", "damage", "landSpeed", "sr"]) add(k, b[k]);
    add("dr", b.dr, "", { note: b.drBypass || "—" });
  }
  if (genericCache.size > 1000) genericCache.clear();
  genericCache.set(id, rows);
  return rows;
}

const classCache = new Map();
function classRows(item) {
  const desc = typeof item.system?.description === "string" ? item.system.description : "";
  if (!desc) return [];
  const id = `${item.name}|${item.system?.level}|${desc.length}`;
  let rows = classCache.get(id);
  if (!rows) {
    rows = grantedClassBlocks(item).flatMap((b) => conditionalForItem({ name: b.title }, b.text).map((r) => ({ ...r, source: b.title })));
    if (classCache.size > 500) classCache.clear();
    classCache.set(id, rows);
  }
  return rows;
}

const tagSet = (r) => String(r.condition).replace(/^vs:/, "").split(",");
const sameFamily = (a, b) => a === b || (a === "saves" && ["fort", "ref", "will"].includes(b)) || (b === "saves" && ["fort", "ref", "will"].includes(a));

/** Conditional bonuses from race, feats, features, domains, and classes. */
export function collectConditional(actor, system) {
  const out = [];
  const items = [...(actor?.items ?? [])];
  const raceItem = items.find((i) => i?.type === "race");
  const race = String(system.details?.race || raceItem?.name || "");
  const key = racialConditionalKey(race);
  const add = (row, source, racial = false) => {
    const r = { ...row, source: row.source || source };
    const tags = tagSet(r);
    // A later class feature that raises the same bonus replaces the earlier one.
    const prior = r.fromClass && out.find((o) => o.fromClass === r.fromClass && o.key === r.key && o.condition === r.condition && o.bonusType === r.bonusType);
    if (prior) { if (n(r.formula) > n(prior.formula)) Object.assign(prior, r); return; }
    const dup = out.find((o) => sameFamily(o.key, r.key) && tagSet(o).some((t) => tags.includes(t))
      && (o.source === r.source || (racial && o.racial) || (o.racial && r.bonusType === "racial") || (o.formula === r.formula && o.bonusType === r.bonusType && (o.fromClass || r.fromClass))));
    if (!dup) out.push({ ...r, racial });
  };
  if (gearState(system).noConditional) return out;
  if (key) for (const r of RACIAL_CONDITIONAL[key]) add(r, race, true);
  else if (race && !raceItem) for (const t of racialProfile(race).traits || []) for (const r of conditionalForItem(t, t.description || "")) add(r, t.name, true);
  const later = [];
  for (const i of items) {
    if (!i || !autoEffectsOn(i)) continue;
    if (i.type === "class") { later.push(i); continue; }
    if (!["feat", "feature", "race"].includes(i.type)) continue;
    if (i.type === "feature" && !featureIsOn(i)) continue;
    if (normalizeItemChanges(i.system?.changes).some((c) => /^vs:/i.test(c.condition || ""))) continue;
    const racial = i.type === "race" || i.flags?.["cts-dnd-35"]?.racialTrait === true || /racial/i.test(String(i.system?.featureType || ""));
    if (racial && key) continue;
    let text = i.system?.description ?? "";
    if (isDomainItem(i)) text = resolveDomainData(i)?.grantedPower || "";
    for (const r of conditionalForItem(i, text)) add(r, i.name, racial);
  }
  for (const c of later) {
    for (const r of classRows(c)) add({ ...r, fromClass: c.name || true }, r.source);
    const poison = /^assassin$/i.test(String(c.name || "").trim()) ? Math.min(5, Math.floor(n(c.system?.level) / 2)) : 0;
    if (poison && !items.some((i) => i?.type === "feature" && /save bonus against poison/i.test(i.name || "") && normalizeItemChanges(i.system?.changes).length)) {
      add({ key: "saves", formula: String(poison), bonusType: "", condition: "vs:poison", note: "against poison", fromClass: c.name }, "Save Bonus against Poison");
    }
  }
  return out.map(({ racial, fromClass, ...r }) => r);
}
