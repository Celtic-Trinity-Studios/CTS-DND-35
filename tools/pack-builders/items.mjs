/** Turns raw SRD magic item rows into typed weapons, armor, abilities, consumables, and worn gear. */

import { abilityFromName, enhancementPriceGp } from "../../module/helpers/enhancements-materials.mjs";
import { SPECIFIC_ARMS, armsKey } from "../../module/helpers/gear-arms.mjs";
import { GEAR_ICONS, armsSystem, parseCraftCost, parseGp, spellItemData, spellLink } from "../../module/helpers/gear-build.mjs";
import { levelsFromPrice, parseSpellEntry, spellItem } from "../../module/helpers/gear-consumables.mjs";
import { gearEntry, slotForName, titledName } from "../../module/helpers/gear-effects.mjs";
import { saveAbilityFromText, spellKey, srdSpell } from "../../module/helpers/magic-meta.mjs";

const clean = (v) => {
  const s = String(v ?? "").trim();
  return /^(none|n\/a|-)$/i.test(s) ? "" : s;
};

function parseWeight(v) {
  const s = clean(v).replace(/,/g, "");
  const f = /^(\d+)\/(\d+)/.exec(s);
  return f ? Number(f[1]) / Number(f[2]) : parseFloat(s) || 0;
}

function prepare(ctx) {
  if (ctx.cache.gear) return ctx.cache.gear;
  const spells = new Map();
  for (const s of ctx.readJson("raw_spells.json")) {
    const k = spellKey(s.name);
    if (!spells.has(k)) spells.set(k, s);
  }
  const abilities = new Map();
  for (const r of ctx.readJson("raw_items.json")) {
    if (r.special_ability === "Yes") abilities.set(r.name, (abilities.get(r.name) || 0) + 1);
  }
  return (ctx.cache.gear = { spells, abilities, seen: new Set() });
}

const spellName = (cache, name) => cache.spells.get(parseSpellEntry(name).key)?.name || name;

function buildConsumable(doc, row, kind, base, cache) {
  const e = parseSpellEntry(row.name);
  const meta = srdSpell(e.key);
  const raw = cache.spells.get(e.key);
  const tradition = kind === "scroll" ? clean(row.subcategory).toLowerCase() : "";
  const guess = levelsFromPrice(kind, base.price, meta, tradition);
  const level = e.level ?? guess.level;
  let cl = base.casterLevel || e.cl || (level === guess.level ? guess.cl : levelsFromPrice(kind, 0, { levels: { wizard: level } }).cl);
  if (!base.casterLevel && e.key === "magic weapon, greater" && e.suffix === " +2") cl = 8;
  const times = kind === "wand" ? 50 : 1;
  const unit = { scroll: [25, 12.5], wand: [750, 375] }[kind] || [50, 25];
  const plain = (level ? unit[0] * level : unit[1]) * cl;
  const componentGp = meta?.gp && base.price > plain ? Math.min(meta.gp * times, base.price - plain) : 0;
  const built = spellItemData({
    kind, spell: e.choices.length ? e.spell : raw?.name || e.spell, choices: e.choices, suffix: e.suffix,
    level, cl, price: base.price, tradition, school: meta?.school || clean(raw?.school).toLowerCase(),
    description: clean(raw?.full_text) || clean(raw?.description) || base.description, source: base.source,
    hasSave: Boolean(saveAbilityFromText(meta?.save)) && !/harmless/i.test(meta?.save || ""), componentGp, componentXp: (meta?.xp || 0) * times,
  });
  return { ...doc, ...built };
}

function buildAbility(doc, row, base, cache) {
  const slot = row.category === "Weapon" ? "weapon" : "armor";
  const ab = abilityFromName(row.name, slot);
  const bonus = Number(/\+(\d+)\s*bonus/i.exec(row.price || "")?.[1]) || ab?.def.bonus || 0;
  const flat = bonus ? 0 : base.price;
  const label = slot === "weapon" ? "Weapon" : row.category === "Shield" ? "Shield" : "Armor";
  const system = {
    ...base, category: "enhancement", slot, bonus,
    price: bonus ? enhancementPriceGp(bonus, { armor: slot === "armor" }) : flat,
    extraDamage: ab?.def.extraDamage || "",
  };
  if (ab) system.abilityKey = ab.key;
  if (row.category === "Shield") system.shieldOnly = true;
  return { ...doc, name: cache.abilities.get(row.name) > 1 ? `${row.name} (${label})` : row.name, type: "enhancement", img: GEAR_ICONS.enhancement, system };
}

/** Adjust a packed items document. Return a replacement, or null to drop it. */
export function transform(doc, row, ctx) {
  const cache = prepare(ctx);
  const out = build(doc, row, cache);
  const id = `${out.name}|${out.system.price}`;
  if (cache.seen.has(id)) return null;
  cache.seen.add(id);
  return out;
}

function build(doc, row, cache) {
  const cat = String(row.category || "");
  const sub = clean(row.subcategory);
  const cl = parseInt(clean(row.caster_level) || clean(row.manifester_level), 10) || 0;
  const base = {
    description: clean(row.full_text), source: row.reference || "", quantity: 1,
    weight: parseWeight(row.weight), price: parseGp(clean(row.price)), identified: true,
  };
  if (cl) base.casterLevel = cl;
  if (clean(row.aura)) base.aura = clean(row.aura);
  if (clean(row.prereq)) base.prerequisites = clean(row.prereq).replace(/^Create Wondrous/, "Craft Wondrous");
  const cost = parseCraftCost(clean(row.cost));
  if (cost) base.craftCost = cost;
  if (/epic/i.test(sub)) base.epic = true;
  if (/psionic/i.test(sub)) base.psionic = true;
  if (cat === "Cursed") base.cursed = true;
  if (cat === "Artifact") base.artifact = /major/i.test(sub) ? "major" : "minor";

  const kind = cat.split(",")[0].trim().toLowerCase();
  if (["potion", "oil", "scroll", "wand"].includes(kind)) return buildConsumable(doc, row, kind, base, cache);
  if (row.special_ability === "Yes") return buildAbility(doc, row, base, cache);

  const arms = SPECIFIC_ARMS[armsKey(row.name)];
  if (arms) {
    const s = armsSystem(arms);
    if (base.weight) s.weight = base.weight;
    return { ...doc, type: arms.kind, img: GEAR_ICONS[arms.kind], system: { ...base, ...s, category: arms.kind } };
  }

  let name = row.name;
  let type = ["ring", "rod", "staff"].includes(kind) ? kind : "wondrous";
  if (type !== "wondrous") {
    name = titledName(type, name);
    if (base.epic && type === "staff" && name === "Staff of Necromancy") name = "Staff of Necromancy (Epic)";
  } else if (/\bring\b/i.test(name)) type = "ring";
  else if (/^staff of /i.test(name)) type = "staff";

  const entry = gearEntry({ name, system: { category: type } });
  if (entry?.single && !/^necklace of fireballs$/i.test(name)) {
    const consumableType = kind === "weapon" ? "ammunition" : /^potion/i.test(name) ? "potion" : "wondrous";
    return { ...doc, type: "consumable", img: doc.img, system: { ...base, consumableType, category: "wondrous", magic: true } };
  }

  const system = { ...doc.system, ...base, equipmentType: type, category: type, equipped: false, slot: slotForName(name, type) };
  if (entry?.charges) system.charges = { value: entry.charges, max: entry.charges };
  if (type === "staff") {
    const info = spellItem({ name, type: "equipment", system });
    if (info) {
      system.charges = { value: 50, max: 50 };
      system.spells = info.spells.map((r) => ({ spell: spellName(cache, r.spell), cost: r.cost, level: r.level, ...(r.fixedDc ? { dc: r.dc } : {}) }));
      system.description += `<p><b>Spells:</b> ${system.spells.map((r) => spellLink(r.spell)).join(", ")}</p>`;
    }
  }
  return { ...doc, name, type: "equipment", system };
}
