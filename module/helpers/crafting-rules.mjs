/**
 * Core 3.5e magic item creation costs.
 */

import { itemCreation } from "./phb-rest.mjs";
import { enhancementPriceGp } from "./enhancements-materials.mjs";

export const CRAFT_FEATS = Object.freeze([
  { key: "scribe", label: "Scribe Scroll", kinds: ["scroll"] },
  { key: "brew", label: "Brew Potion", kinds: ["potion"] },
  { key: "wand", label: "Craft Wand", kinds: ["wand"] },
  { key: "arms", label: "Craft Magic Arms and Armor", kinds: ["weapon", "armor"] },
  { key: "wondrous", label: "Craft Wondrous Item", kinds: ["wondrous"] },
  { key: "ring", label: "Forge Ring", kinds: ["ring"] },
  { key: "rod", label: "Craft Rod", kinds: ["rod"] },
  { key: "staff", label: "Craft Staff", kinds: ["staff"] },
]);

export function scrollPriceGp(spellLevel, casterLevel) {
  const sl = Math.max(0, Math.floor(Number(spellLevel) || 0));
  const cl = Math.max(1, Math.floor(Number(casterLevel) || 1));
  return sl === 0 ? 12.5 * cl : sl * cl * 25;
}

export function potionPriceGp(spellLevel, casterLevel) {
  const sl = Math.max(1, Math.floor(Number(spellLevel) || 1));
  const cl = Math.max(1, Math.floor(Number(casterLevel) || 1));
  return sl * cl * 50;
}

export function wandPriceGp(spellLevel, casterLevel) {
  const sl = Math.max(0, Math.floor(Number(spellLevel) || 0));
  const cl = Math.max(1, Math.floor(Number(casterLevel) || 1));
  return sl === 0 ? 375 * cl : sl * cl * 750;
}

export function craftQuote({ kind = "wondrous", marketPriceGp = 0, spellLevel = 1, casterLevel = 1, enhancement = 0, armor = false } = {}) {
  let price = Math.max(0, Number(marketPriceGp) || 0);
  if (kind === "scroll") price = scrollPriceGp(spellLevel, casterLevel);
  if (kind === "potion") price = potionPriceGp(spellLevel, casterLevel);
  if (kind === "wand") price = wandPriceGp(spellLevel, casterLevel);
  if ((kind === "weapon" || kind === "armor") && enhancement) {
    price = enhancementPriceGp(enhancement, { armor: kind === "armor" || armor });
  }
  const costs = itemCreation(price);
  return {
    kind,
    marketPriceGp: price,
    gold: costs.gold,
    xp: costs.xp,
    days: costs.days,
    summary: `${kind}: market ${price} gp, craft ${costs.gold} gp and ${costs.xp} XP over ${costs.days} day${costs.days === 1 ? "" : "s"}.`,
  };
}

/* ---------------- Crafting for a character ---------------- */

const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/^create /, "craft ").replace(/\s*\(.*$/, "").replace(/\s+/g, " ").trim();
const EPIC_FEAT = { "scribe scroll": "scribe epic scroll", "craft wand": "craft epic wand", "craft magic arms and armor": "craft epic magic arms and armor", "craft wondrous item": "craft epic wondrous item", "forge ring": "forge epic ring", "craft rod": "craft epic rod", "craft staff": "craft epic staff" };
const KNOWN_FEATS = new Set([...CRAFT_FEATS.map((f) => norm(f.label)), ...Object.values(EPIC_FEAT), "craft psionic arms and armor", "craft universal item", "craft psicrown", "craft cognizance crystal", "craft dorje", "imprint stone", "scribe tattoo"]);

export function craftFeatFor(kind) {
  const k = kind === "oil" ? "potion" : kind;
  return CRAFT_FEATS.find((f) => f.kinds.includes(k))?.label || "";
}

/** Item creation feats an actor has, lowercased. */
export function crafterFeats(actor) {
  const out = new Set();
  for (const i of actor?.items ?? []) {
    if (i?.type === "class" && norm(i.name) === "wizard" && Number(i.system?.level) > 0) out.add("scribe scroll");
    if (i?.type !== "feat" && i?.type !== "feature") continue;
    const k = norm(i.name);
    if (KNOWN_FEATS.has(k)) out.add(k);
  }
  return out;
}

/** Feats required: those named in the prerequisites, else the one for the kind. */
export function requiredFeats(kind, prerequisites = "", { epic = false } = {}) {
  const named = String(prerequisites || "").split(/[,;]/).map((p) => p.trim()).filter((p) => KNOWN_FEATS.has(norm(p)));
  if (named.length) return named;
  const f = craftFeatFor(kind);
  if (!f) return [];
  return epic ? [f, EPIC_FEAT[norm(f)].replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(" And ", " and ")] : [f];
}

export function missingFeats(actor, feats) {
  const have = crafterFeats(actor);
  return feats.filter((f) => !have.has(norm(f)));
}

export const MAX_SPELL_LEVEL = { potion: 3, oil: 3, wand: 4, scroll: 9 };

/** Costs for one crafting job. Costly components are paid in full. */
export function craftPlan({ kind, price = 0, spellLevel = 1, casterLevel = 1, componentGp = 0, componentXp = 0, cost = null, prerequisites = "", epic = false }) {
  let market = Math.max(0, Number(price) || 0);
  const times = kind === "wand" ? 50 : 1;
  let extraGp = 0;
  let extraXp = 0;
  if (kind in MAX_SPELL_LEVEL && !market) {
    market = kind === "scroll" ? scrollPriceGp(spellLevel, casterLevel)
      : kind === "wand" ? wandPriceGp(spellLevel, casterLevel)
        : Number(spellLevel) === 0 ? 25 * Math.max(1, Number(casterLevel) || 1) : potionPriceGp(spellLevel, casterLevel);
    extraGp = componentGp * times;
    extraXp = componentXp * times;
  }
  const base = itemCreation(market);
  const gold = cost?.gold ?? Math.round((market / 2 + extraGp) * 100) / 100;
  const xp = cost?.xp ?? base.xp + extraXp;
  return { kind, price: market + extraGp, gold, xp, days: base.days, feats: requiredFeats(kind, prerequisites, { epic }) };
}

/**
 * Work out payment. `xp` is { pool, rows: [{ id, xp, floor }] }; the crafting pool pays first
 * and no row drops below its floor (the XP needed for the current level).
 */
export function craftPayment(plan, { walletCp = 0, pool = 0, rows = [], missing = [], waive = false }) {
  const problems = [];
  if (missing.length) problems.push(`Requires ${missing.join(", ")}.`);
  const needCp = Math.round(plan.gold * 100);
  if (needCp > walletCp) problems.push(`Needs ${plan.gold} gp; only ${walletCp / 100} gp on hand.`);
  let left = plan.xp;
  const fromPool = Math.min(pool, left);
  left -= fromPool;
  const spend = [];
  const avail = rows.map((r) => ({ ...r, free: Math.max(0, r.xp - r.floor) })).sort((a, b) => b.free - a.free);
  const spare = avail.reduce((s, r) => s + r.free, 0);
  if (left > spare) problems.push(`Needs ${plan.xp} XP; only ${pool + spare} XP can be spent without losing a level.`);
  for (const r of avail) {
    const take = Math.min(left, waive && left > spare ? r.xp : r.free);
    if (take > 0) { spend.push({ id: r.id, xp: r.xp - take }); left -= take; }
  }
  return { ok: !problems.length || waive, problems, cp: Math.min(needCp, walletCp), pool: pool - fromPool, fromPool, spend };
}
