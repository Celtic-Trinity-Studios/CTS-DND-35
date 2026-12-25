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
