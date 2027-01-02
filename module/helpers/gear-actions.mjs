/** Pure rules for using gear: what an item can do, what it costs, and how riders resolve. */

import { baneTags } from "./enhancements-materials.mjs";
import { effectiveCast, itemSpellDc, levelsFromPrice, parseSpellEntry, spellItem, spendPatch, spokenSpellName } from "./gear-consumables.mjs";
import { gearEffects } from "./gear-effects.mjs";
import { autoEffectsOn, gearContext } from "./gear-runtime.mjs";
import { normalizeCharges } from "./item-charges.mjs";
import { CHANGE_TARGETS } from "./item-changes.mjs";
import { srdSpell } from "./magic-meta.mjs";
import { actorHitDice, creatureTags, isImmune, spendUsePatch, usesSpent } from "./rules-shared.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const GEAR = ["weapon", "armor", "equipment", "consumable"];

export function describeChange(c) {
  const label = (CHANGE_TARGETS.find((t) => t.key === c.key)?.label || c.key).replace(/ \(note = bypass\)/, "");
  const v = String(c.formula);
  const num = /^[+-]?\d+$/.test(v) ? (n(v) >= 0 ? `+${n(v)}` : v) : v;
  const cond = c.condition ? ` ${String(c.condition).replace(/^vs:/i, "vs ").replace(/^toggle:/i, "while ")}` : "";
  const note = c.note && (c.key === "dr" || c.key === "regeneration") ? `/${c.note}` : "";
  return `${num}${note} ${c.bonusType ? `${c.bonusType} ` : ""}${label}${cond}`;
}

const words = (s) => String(s).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** Short lines describing an item's passive effects. */
export function describeEffects(fx) {
  const out = fx.changes.map(describeChange);
  for (const t of fx.traits) out.push(words(t));
  if (fx.immune.length) out.push(`immune to ${fx.immune.join(", ")}`);
  if (fx.energyImmune.length) out.push(`immune to ${fx.energyImmune.join(", ")}`);
  if (fx.needsChoice) out.push("choose an energy type");
  if (fx.needsStone) out.push("choose a stone");
  if (fx.hourlyHeal) out.push(`heals ${fx.hourlyHeal === "level" ? "1 hp per level" : `${fx.hourlyHeal} hp`} per hour`);
  if (fx.wizardry) out.push(`doubles level ${fx.wizardry} arcane spells per day`);
  if (fx.fists) out.push(`+${fx.fists} enhancement on unarmed and natural attacks`);
  if (fx.archery) out.push(`bow proficiency, +${fx.archery[0]} attack${fx.archery[1] ? `, +${fx.archery[1]} damage` : ""} with bows`);
  if (fx.monk) out.push(`+${fx.monk} effective monk levels`);
  if (fx.turnLevels) out.push(`+${fx.turnLevels} turning levels`);
  if (fx.doubleSpeed) out.push("doubles land speed");
  if (fx.asf) out.push(`+${fx.asf}% arcane spell failure`);
  if (fx.vsRanged) out.push(`${fx.vsRanged > 0 ? "+" : ""}${fx.vsRanged} AC vs ranged`);
  if (fx.swimUnarmored) out.push("no armor penalty to Swim");
  if (fx.chargeDamage) out.push(`+${fx.chargeDamage} damage on a charge`);
  if (fx.extraRing) out.push("one extra ring slot");
  return out;
}

/**
 * Everything this item can be used for.
 * @returns {Array<{ id, label, use, spell, casterLevel, dc, left, max, cost, dailyKey, charges, consume }>}
 */
export function gearActions(item, actor = item?.actor ?? null) {
  if (!item || !GEAR.includes(item.type) || !autoEffectsOn(item)) return [];
  const out = [];
  const info = spellItem(item);
  if (info) {
    const single = ["potion", "oil", "scroll"].includes(info.kind) && info.charges.max <= 1;
    info.spells.forEach((row, i) => {
      const { casterLevel, dc } = effectiveCast(info, row, actor);
      out.push({
        id: `s${i}`, kind: info.kind, label: spokenSpellName(row.spell), spell: row.spell, choices: row.choices || [], uuid: row.uuid || "",
        casterLevel, dc, cost: row.cost, charges: info.charges, self: false, drink: info.kind === "potion" || info.kind === "oil",
        left: single ? n(item.system?.quantity ?? 1) : info.charges.max ? info.charges.value : n(item.system?.quantity ?? 1),
        max: single || !info.charges.max ? 0 : info.charges.max,
      });
    });
  }
  const fx = gearEffects(item, actor ? gearContext(actor) : undefined);
  let charges = normalizeCharges(item.system || {});
  if (!charges.max && fx.charges) charges = { value: fx.charges, max: fx.charges };
  fx.uses.forEach((use, i) => {
    const a = { id: `u${i}`, kind: "use", use, label: use.label || spokenSpellName(use.spell), self: Boolean(use.self), cost: 0, left: Infinity, max: 0, charges: { value: 0, max: 0 } };
    if (use.spell) {
      const e = parseSpellEntry(use.spell);
      Object.assign(a, { spell: use.spell, choices: e.choices, casterLevel: use.cl || n(item.system?.casterLevel) || 1, dc: use.dc || itemSpellDc(levelsFromPrice("scroll", 0, srdSpell(e.key)).level) });
    }
    if (use.perDay) {
      a.dailyKey = `gear_${item.id || item._id || "x"}_${use.group || i}`;
      a.max = use.perDay;
      a.left = Math.max(0, use.perDay - usesSpent(actor, a.dailyKey));
      a.cost = 1;
    } else if (use.cost) {
      Object.assign(a, { charges, cost: use.cost, left: charges.value, max: charges.max });
    } else if (use.consume || fx.single || use.inherent) {
      Object.assign(a, { cost: 1, left: n(item.system?.quantity ?? 1) });
    }
    out.push(a);
  });
  return out;
}

export const canUse = (a) => a.cost <= 0 || a.left >= a.cost;

export function actionLabel(a) {
  const bits = [];
  if (a.dailyKey) bits.push(`${a.left}/${a.max} today`);
  else if (a.max) bits.push(`${a.cost} charge${a.cost === 1 ? "" : "s"}`);
  return bits.length ? `${a.label} (${bits.join(", ")})` : a.label;
}

/** Patches that pay for one use, or null when it cannot be paid. */
export function payFor(item, actor, a) {
  if (!canUse(a)) return null;
  if (a.dailyKey) return { actor: spendUsePatch(actor, a.dailyKey), item: {} };
  const patch = spendPatch(item, a.cost, a.charges);
  return patch ? { actor: {}, item: patch } : null;
}

/* ---------------- Riders ---------------- */

const COND_IMMUNE = { stunned: "stun", paralyzed: "paralysis", charmed: "charm", frightened: "fear", shaken: "fear", panicked: "fear", unconscious: "sleep", fascinated: "mind-affecting" };
const BLOCKING = ["mind-affecting", "poison", "disease", "death", "fear", "sleep", "charm", "compulsion", "paralysis", "stun"];
const hasTag = (tags, vs) => baneTags(vs).split(",").some((t) => tags.includes(t.trim()));

/**
 * Whether a rider applies to this target.
 * @returns {"" | "skip" | string} "" to apply, "skip" silently, or a reason it has no effect.
 */
export function riderBlock(r, target, { crit = false, critImmune = false } = {}) {
  const tags = creatureTags(target);
  if (r.onCrit && !crit) return "skip";
  if (r.vs && !hasTag(tags, r.vs)) return "skip";
  const unliving = tags.includes("undead") || tags.includes("construct");
  if (r.living && unliving) return "skip";
  if (r.critOnly && critImmune) return "skip";
  if (r.maxHd && actorHitDice(target) > r.maxHd) return "too many Hit Dice";
  for (const t of r.tags || []) if (BLOCKING.includes(t) && isImmune(target, t)) return `immune to ${t}`;
  const ci = COND_IMMUNE[r.condition];
  if (ci && isImmune(target, ci)) return `immune to ${ci}`;
  if ((r.tags || []).includes("death") && unliving) return "immune to death effects";
  if (r.kind === "drain" && (isImmune(target, "energy-drain") || unliving)) return "skip";
  if (r.kind === "ability" && (isImmune(target, "ability-damage") || (r.ability === "con" && unliving))) return "immune to ability damage";
  if (r.kind === "vorpal" && (critImmune || ["ooze", "construct", "elemental", "aberration", "swarm", "incorporeal"].some((t) => tags.includes(t)))) return "skip";
  return "";
}

export function drainLevels(r, rolled, crit) {
  return r.critLevels && crit ? rolled * ((r.steps || 1) + 1) : rolled;
}

/** Spells a pearl of power can restore. */
export function recallOptions(actor, level, upTo = false) {
  const fits = (l) => l >= 1 && (upTo ? l <= level : l === level);
  const out = [];
  for (const i of actor?.items ?? []) {
    if (i.type !== "spell") continue;
    const d = i.system?.derived || {};
    const l = n(d.slotLevel ?? i.system?.spellLevel);
    if (d.preparation === "prepared" && fits(l)) out.push({ id: `i:${i.id || i._id}`, label: `${i.name} (level ${l})`, item: i, patch: { "system.prepared": n(i.system?.prepared) + 1 } });
  }
  for (const [key, c] of Object.entries(actor?.system?.spellcasting?.classes || {})) {
    for (const [l, spent] of Object.entries(c?.expended || {})) {
      if (fits(n(l)) && n(spent) > 0) out.push({ id: `c:${key}:${l}`, label: `${c.className || key} level ${l} slot`, patch: { [`system.spellcasting.classes.${key}.expended.${l}`]: n(spent) - 1 } });
    }
  }
  return out;
}
