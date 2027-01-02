/**
 * Builds item data for spell-bearing consumables, magic arms, and special abilities.
 * Shared by the pack builder and the crafting tool.
 */

import { applyMaterialToArmor } from "./enhancements-materials.mjs";
import { armorSystemFor, weaponSystemFor } from "./gear-arms.mjs";
import { itemSpellDc, spokenSpellName } from "./gear-consumables.mjs";

export const GEAR_ICONS = {
  potion: "icons/svg/potion.svg", oil: "icons/svg/tankard.svg", scroll: "icons/svg/book.svg", wand: "icons/svg/lightning.svg",
  weapon: "icons/svg/sword.svg", armor: "icons/svg/shield.svg", enhancement: "icons/svg/upgrade.svg",
  ring: "icons/svg/aura.svg", rod: "icons/svg/sword.svg", staff: "icons/svg/oak.svg", wondrous: "icons/svg/item-bag.svg", other: "icons/svg/item-bag.svg",
};

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const attr = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** "12 gp 5 sp" -> 12.5 */
export function parseGp(text) {
  const t = String(text ?? "").replace(/,/g, "");
  const m = /(\d+(?:\.\d+)?)\s*(gp|sp|cp)?/i.exec(t);
  if (!m) return 0;
  const unit = (m[2] || "gp").toLowerCase();
  let v = Number(m[1]) * (unit === "sp" ? 0.1 : unit === "cp" ? 0.01 : 1);
  if (unit === "gp") {
    const rest = t.slice(m.index + m[0].length);
    const sp = /^\s*(?:,|and)?\s*(\d+)\s*sp/i.exec(rest);
    if (sp) v += Number(sp[1]) / 10;
  }
  return Math.round(v * 100) / 100;
}

/** "8,628 gp and 5 sp + 690 XP" -> { gold, xp } */
export function parseCraftCost(text) {
  const t = String(text ?? "");
  const m = /^(.*?)\+\s*([\d,]+)\s*XP/i.exec(t);
  if (!m) return null;
  const gold = parseGp(m[1]);
  return gold ? { gold, xp: Number(m[2].replace(/,/g, "")) } : null;
}

export function auraFor(cl, school) {
  const strength = cl <= 5 ? "Faint" : cl <= 11 ? "Moderate" : cl <= 20 ? "Strong" : "Overwhelming";
  return `${strength} ${school || ""}`.trim();
}

/** Link that opens a spell by name; the uuid is unknown when packs are built. */
export function spellLink(name, label = name) {
  return `<a class="cts-gear-spell" data-gear-spell="${attr(name)}"><i class="fas fa-suitcase"></i>${attr(label)}</a>`;
}

export function spellItemName(kind, spell, { tradition = "", suffix = "" } = {}) {
  const pre = kind === "scroll" && tradition ? `${cap(tradition)} ` : "";
  return `${pre}${cap(kind)} of ${spokenSpellName(spell)}${suffix}`;
}

export const SPELL_ITEM_FEATS = { potion: "Brew Potion", oil: "Brew Potion", scroll: "Scribe Scroll", wand: "Craft Wand" };

/** Item data for a potion, oil, scroll, or wand. */
export function spellItemData({ kind, spell, choices = [], suffix = "", level = 1, cl = 1, dc = 0, price = 0, tradition = "", school = "", description = "", source = "", uuid = "", hasSave = true, componentGp = 0, componentXp = 0 }) {
  const saveDc = dc || itemSpellDc(level);
  const links = (choices.length ? choices : [spell]).map((s) => spellLink(s)).join(", ");
  const charges = kind === "wand" ? 50 : 1;
  const head = `<p><b>Spell:</b> ${links}<br><b>Spell level:</b> ${level} &nbsp; <b>Caster level:</b> ${cl}${hasSave ? ` &nbsp; <b>Save DC:</b> ${saveDc}` : ""}${kind === "wand" ? " &nbsp; <b>Charges:</b> 50" : ""}</p>`;
  const system = {
    description: `${head}${description || ""}`, source, quantity: 1, weight: 0, price, identified: true,
    consumableType: kind, category: kind, spellName: spell, spellLevel: level, casterLevel: cl, saveDc,
    charges: { value: charges, max: charges }, aura: auraFor(cl, school), prerequisites: SPELL_ITEM_FEATS[kind] || "",
  };
  if (tradition) system.tradition = tradition;
  if (uuid) system.spellUuid = uuid;
  if (componentGp || componentXp) {
    const base = Math.max(0, price - componentGp);
    system.craftCost = { gold: base / 2 + componentGp, xp: Math.floor(base / 25) + componentXp };
  }
  return { name: spellItemName(kind, spell, { tradition, suffix }), type: "consumable", img: GEAR_ICONS[kind], system };
}

/** Weapon or armor system data with material and masterwork adjustments stored. */
export function armsSystem(entry) {
  if (entry.kind === "weapon") {
    const s = weaponSystemFor(entry);
    s.damageSize = "med";
    s.properties ??= "";
    if (s.material === "mithral" || s.material === "darkwood") s.weight /= 2;
    return s;
  }
  let s = armorSystemFor(entry);
  s.baseArmor = entry.base;
  if (entry.material) s = applyMaterialToArmor(s, entry.material);
  else if (entry.over?.acp == null) s.checkPenalty = s.acp = Math.max(0, s.checkPenalty - 1);
  return s;
}
