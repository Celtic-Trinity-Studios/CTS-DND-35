/**
 * Pure casting rules: slot enforcement, restoring preparations, spontaneous
 * conversion, wizard specialization, spell costs, and armor spell failure.
 */

import { SPELL_SCHOOLS, normalizeSchool, spellKey, spellMeta } from "./magic-meta.mjs";
import { creatureTags } from "./rules-shared.mjs";
import { activeMagicBuffs } from "./magic-resolve.mjs";
import { armorSpellFailurePercent } from "./item-status.mjs";
import { effectiveArmor } from "./gear-runtime.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const items = (a) => [...(a?.items ?? [])];
export const magicState = (actor) => (actor?.system ?? actor)?.rules?.magic || {};

export function preparedCount(spell) {
  const v = spell?.system?.prepared;
  return on(v) ? 1 : Math.max(0, int(v));
}
const spentCount = (spell) => Math.max(0, int(spell?.system?.rules?.magic?.spent));

export function isSpellLike(spell) {
  const s = spell?.system || {};
  const d = s.derived || {};
  return Boolean(d.sla || s.rules?.monsters?.sla) || d.preparation === "spell-like" || d.classKey === "spell-like"
    || /^(spell|psi)-like$/i.test(String(s.casterClass || "").trim());
}

export function casterRow(actor, spell) {
  const key = spell?.system?.derived?.classKey;
  return (actor?.system?.spellcasting?.summary || []).find((r) => r.key === key) || null;
}
const rowHasSlots = (row) => (row?.perDay || []).some((s) => int(s.total) > 0);
const slotOf = (row, level) => (row?.perDay || []).find((s) => int(s.level) === int(level)) || null;
const slotLevel = (spell) => int(spell?.system?.derived?.slotLevel ?? spell?.system?.spellLevel);
const className = (row) => String(row?.className || row?.key || "").toLowerCase();

/** Why this cast has no slot behind it, or "". */
export function slotProblem(actor, spell) {
  const d = spell?.system?.derived || {};
  if (isSpellLike(spell)) return "";
  const row = casterRow(actor, spell);
  if (!row || !rowHasSlots(row)) return "";
  if (d.preparation === "prepared" && int(d.prepared) <= 0) {
    // Casters who never prepare anything are left alone.
    const uses = items(actor).some((i) => i.type === "spell" && i.system?.derived?.classKey === d.classKey && (preparedCount(i) > 0 || spentCount(i) > 0));
    if (!uses) return "";
    return spentCount(spell) > 0 ? `${spell.name} has already been cast today.` : `${spell.name} is not prepared.`;
  }
  if (d.preparation === "spontaneous") {
    const slot = slotOf(row, slotLevel(spell));
    if (!slot || int(slot.remaining) <= 0) return `No level ${slotLevel(spell)} spell slots remain.`;
  }
  return "";
}

/** Effects on the caster that stop this spell. */
export function castBlock(actor, spell) {
  const s = spell?.system || {};
  const meta = spellMeta(spell);
  const sla = isSpellLike(spell);
  for (const b of activeMagicBuffs(actor)) {
    if (b.fx.noCasting) return `${b.item.name} prevents spellcasting.`;
    if (b.fx.globe >= 99) return `${b.item.name} prevents spellcasting.`;
    if (b.fx.silenced && !sla && s.components?.verbal !== false && !on(s.metamagic?.silent)) return `${b.item.name} prevents spells with verbal components.`;
    if (b.fx.anchored && (meta.subschools.includes("teleportation") || /ethereal|astral|plane shift|shadow walk|blink|maze|gate/.test(meta.key))) return `${b.item.name} prevents extradimensional travel.`;
  }
  return "";
}

export function defensiveCastingBonus(actor) {
  const f = actor?.system?.attributes?.featProfile;
  if (f?.combatCasting) return 4;
  return items(actor).some((i) => i.type === "feat" && /^combat casting$/i.test(String(i.name).trim())) ? 4 : 0;
}

/* ---------------- Rest ---------------- */

export function magicRestHook(actorData, plan, options = {}) {
  if (!plan.isLong || options.resetResources === false) return;
  const st = magicState(actorData);
  let restored = 0;
  // Spells recalled or prepared again by hand must not push a level past its slots.
  const room = new Map();
  const slotKey = (i) => `${i.system?.derived?.classKey}:${slotLevel(i)}`;
  for (const item of items(actorData)) {
    if (item?.type !== "spell") continue;
    const slot = slotOf(casterRow(actorData, item), slotLevel(item));
    if (!slot || int(slot.total) <= 0) continue;
    const k = slotKey(item);
    room.set(k, (room.get(k) ?? int(slot.total)) - preparedCount(item));
  }
  for (const item of items(actorData)) {
    if (item?.type !== "spell") continue;
    const spent = spentCount(item);
    const id = item.id ?? item._id;
    if (!spent || !id) continue;
    const up = { _id: id, "system.rules.magic.spent": 0 };
    if (!st.noReprepare) {
      const k = slotKey(item);
      const back = room.has(k) ? Math.max(0, Math.min(spent, room.get(k))) : spent;
      if (room.has(k)) room.set(k, room.get(k) - back);
      up["system.prepared"] = preparedCount(item) + back;
      restored += back;
    }
    plan.itemUpdates.push(up);
  }
  if (restored) plan.summaryLines.push(`Prepared spells restored: ${restored}`);
  if (st.counter?.spell) plan.actorPatch["system.rules.magic.counter"] = { spell: "", itemId: "", at: 0 };
}

/* ---------------- Spontaneous conversion ---------------- */

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX"];
const WOUNDS = ["Minor", "Light", "Moderate", "Serious", "Critical"];

export function conversionKind(actor, row) {
  const name = className(row);
  if (/^druid\b/.test(name)) return "summon";
  if (!/^cleric\b/.test(name)) return "";
  const pick = magicState(actor).conversion;
  if (pick === "cure" || pick === "inflict") return pick;
  const tags = creatureTags(actor);
  return tags.includes("evil") ? "inflict" : "cure";
}

export function conversionSpell(kind, level) {
  const l = int(level);
  if (l < 0 || l > 9 || !kind) return "";
  if (kind === "summon") return l >= 1 ? `Summon Nature's Ally ${ROMAN[l - 1]}` : "";
  const verb = kind === "inflict" ? "Inflict" : "Cure";
  return l <= 4 ? `${verb} ${WOUNDS[l]} Wounds` : `${verb} ${WOUNDS[l - 4]} Wounds, Mass`;
}

/** Prepared spells that can be given up, with what each becomes. */
export function conversionOptions(actor) {
  const out = [];
  for (const row of actor?.system?.spellcasting?.summary || []) {
    if (row.preparation !== "prepared") continue;
    const kind = conversionKind(actor, row);
    if (!kind) continue;
    for (const sp of items(actor)) {
      if (sp.type !== "spell" || sp.system?.derived?.classKey !== row.key || preparedCount(sp) <= 0) continue;
      const level = slotLevel(sp);
      const into = conversionSpell(kind, level);
      if (!into || spellKey(into) === spellKey(sp.name)) continue;
      out.push({ id: sp.id ?? sp._id, from: sp.name, into, level, classKey: row.key, className: row.className });
    }
  }
  return out.sort((a, b) => a.level - b.level || a.from.localeCompare(b.from));
}

/* ---------------- Wizard specialization ---------------- */

export function wizardRow(actor) {
  return (actor?.system?.spellcasting?.summary || []).find((r) => /^wizard\b/.test(className(r))) || null;
}

export function specialization(system) {
  const sp = system?.rules?.magic?.specialization;
  const school = normalizeSchool(sp?.school);
  if (!SPELL_SCHOOLS.includes(school)) return null;
  return { school, prohibited: (Array.isArray(sp.prohibited) ? sp.prohibited : []).map(normalizeSchool).filter(Boolean) };
}

export function validateSpecialization(school, prohibited = []) {
  if (!school) return "";
  if (!SPELL_SCHOOLS.includes(school)) return "Choose a school of magic.";
  const list = [...new Set(prohibited.filter(Boolean))];
  const need = school === "divination" ? 1 : 2;
  if (list.includes(school)) return "The chosen school cannot also be prohibited.";
  if (list.includes("divination")) return "Divination cannot be prohibited.";
  if (list.length < need) return `Choose ${need} prohibited school${need > 1 ? "s" : ""}.`;
  return "";
}

export function addSpecialistSlots(row) {
  for (const s of row?.perDay || []) {
    if (int(s.base) <= 0 || s.specialist) continue;
    s.specialist = 1;
    s.total = int(s.total) + 1;
    s.remaining = Math.max(0, s.total - int(s.expended));
  }
}

/** True when preparing one more copy would put an off-school spell in the specialist slot. */
export function specialistSlotMisused(actor, spell, next) {
  const sp = specialization(actor?.system);
  const row = wizardRow(actor);
  if (!sp || !row || spell?.system?.derived?.classKey !== row.key) return false;
  const level = slotLevel(spell);
  const slot = slotOf(row, level);
  if (!slot?.specialist) return false;
  let off = normalizeSchool(spell.system?.school) === sp.school ? 0 : int(next);
  for (const o of items(actor)) {
    if (o === spell || o.type !== "spell" || o.system?.derived?.classKey !== row.key || slotLevel(o) !== level) continue;
    if (normalizeSchool(o.system?.school) !== sp.school) off += preparedCount(o);
  }
  return off > int(slot.total) - 1;
}

/* ---------------- Costs ---------------- */

export function spellCost(spell) {
  if (isSpellLike(spell)) return null;
  const d = spell?.system?.derived || {};
  if (d.preparation === "invocation") return null;
  const m = spellMeta(spell);
  const gp = m.gpArcaneOnly && d.classKey && !d.arcane ? 0 : m.gp;
  if (gp <= 1 && !m.xp && !(m.gpVariable && gp) && !m.xpVariable) return null;
  return { gp: gp > 1 || m.gpVariable ? gp : 0, xp: m.xp, variable: Boolean((gp && m.gpVariable) || m.xpVariable) };
}

/* ---------------- Armor ---------------- */

export function lightArmorAsf(actor) {
  let n = 0;
  for (const i of items(actor)) {
    if (i?.type !== "armor" || !on(i.system?.equipped)) continue;
    const w = effectiveArmor(i) || i.system;
    if (String(w.armorType || i.system.armorType || "").toLowerCase() === "light") n += armorSpellFailurePercent(w);
  }
  return n;
}
export const ignoresLightArmor = (row) => /^(bard|warlock)\b/.test(className(row));

/* ---------------- Counterspell ---------------- */

/** How a readied spell can counter another: "same", "dispel", or "". */
export function counterKind(ready, incoming) {
  const a = spellKey(ready);
  if (!a) return "";
  if (a === spellKey(incoming)) return "same";
  if (["dispel magic", "dispel magic, greater", "superb dispelling", "epic counterspell"].includes(a)) return "dispel";
  return "";
}
export function counterDispelBonus(name, cl) {
  const k = spellKey(name);
  if (k === "epic counterspell") return 100;
  return Math.min(k === "dispel magic" ? 10 : k === "superb dispelling" ? 40 : 20, int(cl));
}
