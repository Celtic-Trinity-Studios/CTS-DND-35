/**
 * Pure rules for resolving spell effects: saves, immunities, target facts,
 * metamagic, and the merge of curated spell data into an automation plan.
 */

import { MAGIC_SPELLS } from "./magic-spells.mjs";
import { saveAbilityFromText, spellDescription, spellKey, spellMeta, srdSpell } from "./magic-meta.mjs";
import { actorHitDice, creatureTags, isImmune, savedDamage } from "./rules-shared.mjs";
import { creatureTypeKey } from "./monster-defenses.mjs";
import { getSizeIndex } from "./size-rules.mjs";
import { maximizeDiceFormula } from "./house-rules.mjs";
import { metamagicProfile } from "./table-combat.mjs";
import { detectSpellTouchAttack } from "./spell-range.mjs";

const int = (v) => Math.trunc(Number(v) || 0);
const on = (v) => v === true || v === "true";
const has = (o, k) => Boolean(k) && Object.prototype.hasOwnProperty.call(o, k);

/* ---------------- Metamagic ---------------- */

export const EXTRA_METAMAGIC = { maximize: 3, enlarge: 1, widen: 3 };

export function spellMetamagic(sys = {}) {
  const base = metamagicProfile(sys || {});
  const mm = sys?.metamagic || {};
  const out = { ...base };
  for (const [k, cost] of Object.entries(EXTRA_METAMAGIC)) {
    out[k] = on(mm[k]);
    if (out[k]) out.slotIncrease += cost;
  }
  return out;
}

/** Total for a rolled formula under Empower and Maximize. */
export function metamagicTotal(formula, rolled, { empowered = false, maximized = false } = {}, maxTotal = null) {
  const r = Math.max(0, int(rolled));
  if (maximized) {
    const max = maxTotal == null ? r : Math.max(0, int(maxTotal));
    return empowered ? max + Math.floor(r / 2) : max;
  }
  return empowered ? Math.floor(r * 1.5) : r;
}
export const maximizedFormula = (f) => maximizeDiceFormula(f);

/* ---------------- Saves ---------------- */

export function readSave(text = "", derived = {}) {
  const raw = String(text ?? "").trim();
  const lower = raw.toLowerCase();
  const explicit = String(derived?.saveAbility || "").trim().toLowerCase();
  let ability = ["fort", "ref", "will"].includes(explicit) ? explicit : saveAbilityFromText(raw);
  if (explicit === "none") ability = "";
  const harmless = /\(harmless/.test(lower);
  const half = Boolean(derived?.halfOnSave) || /\bhalf\b/.test(lower);
  const negates = !half && /\bnegates\b/.test(lower);
  const partial = !half && !negates && /\bpartial\b/.test(lower);
  return { ability, harmless, half, negates, partial, raw };
}

/* ---------------- Spec merging ---------------- */

export function magicSpec(key, cl) {
  return has(MAGIC_SPELLS, key) ? MAGIC_SPELLS[key](cl) : null;
}

const EXTRA_FIELDS = ["preSave", "fixedDc", "touch", "rangedWeapon", "attackBase", "attackBonus", "rounds", "condRounds", "onSave", "always",
  "keepDamage", "ability", "negLevels", "kill", "cure", "dot", "repeat", "manual", "byTarget", "choices", "special", "zone", "hdPool",
  "hpPool", "maxHd", "maxHp", "maxTargets", "only", "living", "tags", "ignoreImmune", "self", "breaksOnAttack", "wakeOnDamage", "resave",
  "grapple", "grappleAbility", "rays", "rayFormula", "foeSpec", "casterGain", "casterDamage", "drainToTemp", "minHp", "energy",
  "affliction", "damageScale", "saveMod", "note", "marker", "changes", "fx"];
const EFFECT_FIELDS = ["ability", "negLevels", "kill", "cure", "dot", "byTarget", "special", "grapple", "affliction", "always", "marker"];

export const hasExtraEffect = (spec) => EFFECT_FIELDS.some((k) => spec?.[k] != null && spec[k] !== false);
export const hasExtraBuff = (spec) => Boolean(spec?.changes?.length || (spec?.fx && Object.keys(spec.fx).length));

/** Combine a registry spec with curated additions and fill in defaults. */
export function mergeMagicSpec(base, key, cl, meta) {
  const extra = magicSpec(key, cl);
  if (!base && !extra) return null;
  const spec = { ...(base || {}), ...(extra || {}) };
  if (/^cure (minor|light|moderate|serious|critical) wounds/.test(key)) spec.energy ??= "positive";
  if (/^inflict (minor|light|moderate|serious|critical) wounds/.test(key)) spec.energy ??= "negative";
  if (spec.touch === undefined && meta?.known && /^touch/i.test(meta.range) && (spec.hostile || spec.energy) && !spec.zone && !spec.hitsAllies) spec.touch = "melee";
  return spec;
}

/** Touch mode for spells outside the curated tables. */
export function genericTouch(spec, meta, desc) {
  if (spec.touch !== undefined || !spec.hostile || meta?.known) return spec.touch;
  return detectSpellTouchAttack(desc) || (/^touch/i.test(meta?.range || "") ? "melee" : undefined);
}

const UNIT = { r: 1, m: 10, h: 600, d: 14400 };
/** Dice duration such as "1d4+1 rounds" -> "1d4 + 1". */
export function diceDuration(text) {
  const m = /^\s*(\d+d\d+)(?:\s*\+\s*(\d+))?\s*(round|min|hour|day)/i.exec(String(text || ""));
  if (!m) return null;
  const f = m[2] ? `${m[1]} + ${m[2]}` : m[1];
  const u = UNIT[m[3][0].toLowerCase()];
  return u === 1 ? f : `(${f}) * ${u}`;
}

/** Attach resolver data to a built plan. */
export function decoratePlan(plan, spec, ctx) {
  const magic = { key: ctx.key, meta: ctx.meta, custom: Boolean(ctx.custom), extended: Boolean(ctx.extended), baseRounds: ctx.baseRounds ?? null };
  for (const k of EXTRA_FIELDS) if (spec[k] !== undefined && spec[k] !== null) magic[k] = spec[k];
  if (spec.save) magic.save = spec.save;
  if (!magic.rounds && spec.rounds == null && !ctx.custom && ctx.duration?.concentration && !plan.durationRounds) magic.rounds = plan.casterLevel + 1;
  if (!magic.rounds && spec.rounds == null && !ctx.custom) {
    const d = diceDuration(ctx.durationRaw);
    if (d) magic.rounds = d;
  }
  if (ctx.maximized) magic.maximized = true;
  if (ctx.empowered) magic.empowered = true;
  magic.spec = spec;
  magic.rebuild = ctx.rebuild;
  plan.magic = magic;
  if (plan.damage) {
    if (spec.damage?.parts) plan.damage.parts = spec.damage.parts;
    if (spec.damage?.split) plan.damage.split = spec.damage.split;
    if (ctx.maximized) plan.damage.maximized = true;
  }
  if (plan.heal && ctx.maximized) plan.heal.maximized = true;
  if (plan.buff) {
    if (spec.changes?.length) plan.buff.changes = spec.changes.map((c) => ({ ...c }));
    if (spec.fx && Object.keys(spec.fx).length) plan.buff.fx = structuredClone(spec.fx);
  }
  return plan;
}

/** Rebuild a plan with some spec fields replaced. */
export function patchPlan(plan, patch) {
  if (!patch || !Object.keys(patch).length || !plan.magic?.rebuild) return plan;
  const next = { ...plan.magic.spec, ...patch };
  if (patch.damage && patch.save === undefined && plan.magic.spec.damage?.halfOnSave && patch.damage.halfOnSave === undefined) {
    next.damage = { ...patch.damage, halfOnSave: true };
  }
  if (patch.save !== undefined && patch.damage === undefined && next.damage) next.damage = { ...next.damage, halfOnSave: /half/.test(patch.save) };
  if (patch.hostile === false) next.hostile = false;
  return plan.magic.rebuild(next) || plan;
}

/** Plan for the effects that land on a successful save. */
export function subPlan(plan, sub) {
  if (!sub || !plan.magic?.rebuild) return null;
  const s = plan.magic.spec;
  const base = { hostile: s.hostile, harmless: s.harmless, rounds: s.rounds, tags: s.tags, ignoreImmune: s.ignoreImmune, breaksOnAttack: s.breaksOnAttack, wakeOnDamage: s.wakeOnDamage, ...sub };
  return plan.magic.rebuild(base);
}

export function planHasEffect(plan) {
  if (!plan) return false;
  const m = plan.magic || {};
  return Boolean(plan.buff || plan.conditions?.length || plan.damage || plan.heal || plan.tempHp
    || m.ability?.length || m.negLevels || m.kill || m.cure || m.dot || m.affliction || m.special || m.marker || m.grapple != null);
}

/* ---------------- Targets ---------------- */

const ALIGN = ["good", "evil", "lawful", "chaotic"];

export function creatureType(actor) {
  const s = actor?.system || {};
  const t = creatureTypeKey(s.details?.creatureType || s.traits?.type || "");
  if (t) return t;
  return actor?.type === "character" ? "humanoid" : "";
}

export function targetFacts(actor, { index = 0, caster = null, roll8 = 1 } = {}) {
  const s = actor?.system || {};
  const a = s.attributes || {};
  const tags = new Set(creatureTags(actor));
  const type = creatureType(actor);
  const score = (k) => int(s.abilities?.[k]?.effective ?? s.abilities?.[k]?.value ?? 10);
  const size = getSizeIndex(s.traits?.effectiveSize || s.traits?.size || "med");
  const dex = int(s.abilities?.dex?.mod);
  return {
    hd: actorHitDice(actor) || 1,
    hp: int(a.hp?.value),
    type,
    has: (t) => tags.has(t) || type === t,
    aligned: Boolean(String(s.details?.alignment || "").trim()),
    living: !["undead", "construct", "deathless"].includes(type),
    int: score("int"),
    cha: score("cha"),
    size: size < 0 ? 4 : size,
    acNoDex: int(a.ac?.normal ?? 10) - Math.max(0, dex),
    index,
    arcane: (s.spellcasting?.summary || []).some((r) => /arcane/i.test(String(r?.type || "")) && int(r.casterLevel) > 0),
    casterType: caster ? creatureType(caster) : "",
    roll8,
  };
}

/* ---------------- Tags and immunity ---------------- */

const COND_IMMUNE = {
  paralyzed: "paralysis", stunned: "stun", petrified: "petrification", fatigued: "fatigue", exhausted: "exhaustion",
  shaken: "fear", frightened: "fear", panicked: "fear", cowering: "fear", charmed: "charm",
  slowed: "slow", entangled: "entangle", grappled: "grapple", pinned: "grapple", blinded: "blindness", deafened: "deafness",
};
const BLOCKING = ["mind-affecting", "poison", "disease", "death", "fear", "sleep", "charm", "compulsion", "polymorph", "energy-drain", "negative-energy", "paralysis"];

export function spellTags(plan, caster = null) {
  const m = plan.magic || {};
  const meta = m.meta || {};
  const tags = new Set(m.tags || []);
  if (!m.custom) {
    tags.add(meta.isPower ? "psionic" : "spell");
    tags.add("magic");
    if (meta.school) tags.add(meta.school);
    for (const t of [...(meta.subschools || []), ...(meta.descriptors || [])]) tags.add(t);
    if (m.key) tags.add(m.key);
  }
  const type = plan.damage?.damageType;
  if (type) tags.add(type);
  if (m.energy === "negative") tags.add("negative-energy");
  if (m.negLevels) tags.add("energy-drain");
  if (m.custom && /breath/i.test(plan.spellName || "")) tags.add("breath");
  for (const c of plan.conditions || []) if (COND_IMMUNE[c] === "fear") tags.add("fear");
  if (caster) for (const t of creatureTags(caster)) if (ALIGN.includes(t)) tags.add(t);
  return [...tags];
}

function immuneTags(plan) {
  const m = plan.magic || {};
  const meta = m.meta || {};
  const tags = new Set(m.tags || []);
  if (!m.custom) for (const t of [...(meta.subschools || []), ...(meta.descriptors || [])]) tags.add(t);
  if (m.energy === "negative") tags.add("negative-energy");
  if (m.negLevels) tags.add("energy-drain");
  for (const t of m.ignoreImmune || []) tags.delete(t);
  return [...tags].filter((t) => BLOCKING.includes(t));
}

export function conditionImmunity(actor, cond, plan) {
  const tag = COND_IMMUNE[cond];
  if (!tag || (plan.magic?.ignoreImmune || []).includes(tag)) return "";
  if (isImmune(actor, tag)) return tag;
  // Only magical freedom blocks these; creature traits are handled by the spell's own tags.
  return "";
}

/** Why a target ignores the whole spell, or "". */
export function skipReason(actor, plan, facts) {
  const m = plan.magic || {};
  if (m.only?.length && facts.type && !m.only.includes(facts.type)) return `affects only ${m.only.join(" or ")}`;
  if (m.only?.length && !facts.type && !m.only.includes("humanoid")) return `affects only ${m.only.join(" or ")}`;
  if (m.living && !facts.living) return "affects only living creatures";
  if (m.maxHd != null && facts.hd > m.maxHd) return `more than ${m.maxHd} HD`;
  if (m.maxHp != null && facts.hp > m.maxHp) return `more than ${m.maxHp} hp`;
  if (!plan.isHostile) return "";
  for (const t of immuneTags(plan)) if (isImmune(actor, t)) return `immune to ${t}`;
  if (!m.custom && m.meta?.school === "necromancy" && isImmune(actor, "necromancy") && !(m.ignoreImmune || []).includes("necromancy")) return "immune to necromancy";
  return "";
}

/** Flip cure and inflict effects for undead. Returns a patch, or null. */
export function energyPatch(plan, facts) {
  const m = plan.magic || {};
  if (!m.energy) return null;
  if (facts.type === "construct") return { skip: "constructs are unaffected" };
  if (facts.type !== "undead") return null;
  if (m.energy === "positive" && plan.heal) {
    return { hostile: true, harmless: false, heal: null, cure: null, save: "will half", damage: { formula: plan.heal.formula, damageType: "positive", halfOnSave: true }, note: "positive energy harms undead" };
  }
  if (m.energy === "negative" && plan.damage) {
    return { hostile: false, harmless: true, damage: null, minHp: null, heal: { formula: plan.damage.formula }, notes: [], note: "negative energy heals undead" };
  }
  return null;
}

/** Choose which targets a pool or cap covers. Entries carry `facts`. */
export function limitTargets(entries, { hdPool = null, hpPool = null, maxTargets = null } = {}) {
  let kept = [...entries];
  const dropped = [];
  if (hdPool != null || hpPool != null) {
    const cost = (e) => (hdPool != null ? e.facts.hd : Math.max(0, e.facts.hp));
    let left = hdPool ?? hpPool;
    kept = [];
    for (const e of [...entries].sort((a, b) => cost(a) - cost(b))) {
      if (cost(e) <= left) { left -= cost(e); kept.push(e); } else dropped.push(e);
    }
  }
  if (maxTargets != null && kept.length > maxTargets) dropped.push(...kept.splice(Math.max(0, maxTargets)));
  return { kept, dropped };
}

/**
 * Outcome of a save for one plan.
 * @returns {{ damage: number, effects: boolean, onSave: boolean, evaded: boolean }}
 */
export function saveOutcome(plan, system, amount, saved) {
  const m = plan.magic || {};
  const save = plan.save || {};
  const half = Boolean(plan.damage?.halfOnSave ?? save.half);
  let damage = Math.max(0, int(amount));
  let evaded = false;
  if (plan.damage) {
    if (half) {
      const plain = saved ? Math.floor(damage / 2) : damage;
      damage = savedDamage(system, damage, { save: save.ability, saved, half: true });
      evaded = damage < plain;
    } else if (saved && !m.keepDamage) {
      // Custom specs with an unlabelled save keep their old behavior.
      const legacy = m.custom && !save.negates && !save.partial;
      if (!legacy) damage = 0;
    }
  }
  if (!saved) return { damage, effects: true, onSave: false, evaded };
  const legacy = m.custom && !half && !save.negates && !save.partial;
  return { damage, effects: legacy, onSave: Boolean(m.onSave), evaded };
}

/** Split a rolled total across damage types. */
export function splitDamage(total, types) {
  const n = types.length;
  const each = Math.floor(total / n);
  return types.map((damageType, i) => ({ damageType, amount: each + (i < total - each * n ? 1 : 0) }));
}

/* ---------------- Active spell effects ---------------- */

export function buffMagic(item) {
  return item?.flags?.["cts-dnd-35"]?.magic || null;
}

export function activeMagicBuffs(actor) {
  const out = [];
  for (const item of actor?.items ?? []) {
    if (item?.type !== "buff") continue;
    const mg = buffMagic(item);
    if (mg && on(item.system?.active)) out.push({ item, ...mg, fx: mg.fx || {} });
  }
  return out;
}

export function magicFx(actor, key) {
  return activeMagicBuffs(actor).find((b) => b.fx[key] != null && b.fx[key] !== false) || null;
}

/** Spell resistance a target has against this spell. */
export function spellResistanceAgainst(target, plan, caster) {
  let sr = Math.max(0, int(target?.system?.attributes?.sr?.value));
  const tags = spellTags(plan, caster);
  for (const b of activeMagicBuffs(target)) if (b.fx.srVs && tags.includes(b.fx.srVs.tag)) sr = Math.max(sr, int(b.fx.srVs.value));
  return sr;
}

/** Protection that stops a spell outright. */
export function spellBlock(target, plan, { level = 0, self = false } = {}) {
  const m = plan.magic || {};
  if (m.custom) return "";
  for (const b of activeMagicBuffs(target)) {
    if (b.fx.blockSpells?.includes(m.key)) return `blocked by ${b.item.name}`;
    if (b.fx.globe != null && !self && level <= b.fx.globe && (plan.isHostile || b.fx.globe >= 99)) return `blocked by ${b.item.name}`;
  }
  if (plan.isHostile && target?.system?.attributes?.traits?.ethereal && !spellTags(plan).includes("force")) return "ethereal";
  return "";
}

/* ---------------- Attacks ---------------- */

export function touchAttackBonus(caster, mode, { base = null, bonus = 0 } = {}) {
  const s = caster?.system || {};
  const ctx = caster?.ctsAttackContext || {};
  const ranged = mode === "ranged";
  const ab = int(ranged ? ctx.dexMod ?? s.abilities?.dex?.mod : ctx.strMod ?? s.abilities?.str?.mod);
  const mods = -int(ctx.attackPenalty) - int(ranged ? ctx.rangedAttackPenalty : ctx.meleeAttackPenalty);
  let total = base != null ? int(base) : int(ctx.bab ?? s.attributes?.bab?.total) + ab + int(ctx.sizeAttack) + mods;
  total += int(bonus);
  if (base == null) {
    const focus = ctx.weaponFocus || s.attributes?.featProfile?.weaponFocus || [];
    if (ranged && focus.some?.((f) => /\bray\b/i.test(String(f)))) total += 1;
    if (!ranged) total += int(magicFx(caster, "touchBonus")?.fx.touchBonus);
  }
  return total;
}

/* ---------------- Dispel ---------------- */

const UNDISPELLABLE = new Set(["bestow curse", "instant summons", "wall of force", "forcecage", "antimagic field", "prismatic wall", "prismatic sphere"]);

export function dispelInfo(key, cl, { curses = false } = {}) {
  const k = spellKey(key);
  const row = srdSpell(k);
  const lv = row ? Object.values(row.levels) : [];
  const level = lv.length ? Math.min(...lv) : 1;
  return {
    key: k, level, school: row?.school || "",
    cl: int(cl) || Math.max(1, level * 2 - 1),
    dispellable: !UNDISPELLABLE.has(k) || (curses && k === "bestow curse"),
  };
}

/** Effects in the order a dispel check tries them: highest caster level first. */
export function dispelOrder(effects) {
  return [...effects].filter((e) => e.dispellable !== false).sort((a, b) => b.cl - a.cl);
}

/* ---------------- Misc ---------------- */

export function spellLevelOf(spell) {
  const s = spell?.system || {};
  return Math.max(0, int(s.spellLevel)) + spellMetamagic(s).heighten;
}

export function imageConcealment(n) {
  return n > 0 ? Math.round((100 * n) / (n + 1)) : 0;
}

export { spellDescription, spellMeta };
