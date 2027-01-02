/**
 * Extra mechanics for creature templates: Hit Dice gated spell-like abilities
 * and the rules of the Phrenic, Pseudonatural, and Paragon templates.
 */

const n = (v) => Math.trunc(Number(v) || 0);
const mod = (v) => Math.floor(((Number(v) || 10) - 10) / 2);

const sla = (minHd, name, spellLevel, school, save = "none", perDay = 1, extra = {}) => ({
  name, spellLevel, school, save, perDay, minHd, spellResistance: !/^(summon|blur|shield|see invis|haste|force screen|defensive|empty mind|body adj|intellect|tower|fission|psionic teleport|dimension|protection|bless|aid|neutralize|remove disease|holy word|word of chaos|dictum|blasphemy|daylight|darkness|desecrate|unhallow|hallow|detect|unholy aura|holy aura)/i.test(name), ...extra,
});

export const TEMPLATE_SLAS = {
  "half-celestial": [
    sla(1, "Protection from Evil", 1, "Abjuration", "will", 3), sla(1, "Bless", 1, "Enchantment"),
    sla(3, "Aid", 2, "Enchantment"), sla(3, "Detect Evil", 1, "Divination"),
    sla(5, "Cure Serious Wounds", 3, "Conjuration", "will"), sla(5, "Neutralize Poison", 4, "Conjuration", "will"),
    sla(7, "Holy Smite", 4, "Evocation", "will"), sla(7, "Remove Disease", 3, "Conjuration", "fort"),
    sla(9, "Dispel Evil", 5, "Abjuration"), sla(11, "Holy Word", 7, "Evocation"),
    sla(13, "Holy Aura", 8, "Abjuration", "fort", 3), sla(13, "Hallow", 5, "Evocation"),
    sla(15, "Mass Charm Monster", 8, "Enchantment", "will"), sla(17, "Summon Monster IX", 9, "Conjuration", "none", 1, { note: "celestials only" }),
    sla(19, "Resurrection", 7, "Conjuration"),
  ],
  "half-fiend": [
    sla(1, "Darkness", 2, "Evocation", "none", 3), sla(3, "Desecrate", 2, "Evocation"),
    sla(5, "Unholy Blight", 4, "Evocation", "will"), sla(7, "Poison", 4, "Necromancy", "fort", 3),
    sla(9, "Contagion", 4, "Necromancy", "fort"), sla(11, "Blasphemy", 7, "Evocation"),
    sla(13, "Unholy Aura", 8, "Abjuration", "fort", 3), sla(13, "Unhallow", 5, "Evocation"),
    sla(15, "Horrid Wilting", 8, "Necromancy", "fort"), sla(17, "Summon Monster IX", 9, "Conjuration", "none", 1, { note: "fiends only" }),
    sla(19, "Destruction", 7, "Necromancy", "fort"),
  ],
  phrenic: [
    sla(1, "Defensive Precognition", 1, "Clairsentience", "none", 3), sla(1, "Force Screen", 1, "Psychokinesis"),
    sla(3, "Empty Mind", 1, "Telepathy", "none", 3), sla(3, "Mind Thrust", 1, "Telepathy", "will", 3),
    sla(5, "Body Adjustment", 3, "Psychometabolism"), sla(5, "Brain Lock", 2, "Telepathy", "will"),
    sla(7, "Aversion", 2, "Telepathy", "will"), sla(7, "Psionic Blast", 3, "Telepathy", "will"),
    sla(9, "Intellect Fortress", 4, "Psychokinesis", "none", 3), sla(9, "Psychic Crush", 5, "Telepathy", "will"),
    sla(11, "Psionic Dominate", 4, "Telepathy", "will"), sla(13, "Energy Current", 5, "Psychokinesis", "ref"),
    sla(13, "Tower of Iron Will", 5, "Telepathy"), sla(15, "Psionic Teleport", 5, "Psychoportation", "none", 3),
    sla(17, "Fission", 7, "Psychometabolism"), sla(19, "Ultrablast", 7, "Telepathy", "will"),
  ].map((s) => ({ ...s, psi: true })),
  pseudonatural: [
    sla(1, "Blur", 2, "Illusion", "none", 0), sla(1, "Dimension Door", 4, "Conjuration", "none", 0),
    sla(1, "Shield", 1, "Abjuration", "none", 0), sla(1, "Unhallow", 5, "Evocation", "none", 0),
  ].map((s) => ({ ...s, casterLevel: 20, atWill: true })),
  paragon: [
    sla(1, "Greater Dispel Magic", 6, "Abjuration", "none", 3), sla(1, "Haste", 3, "Transmutation", "fort", 3),
    sla(1, "See Invisibility", 2, "Divination", "none", 3),
  ].map((s) => ({ ...s, casterLevel: 15 })),
};

export function templateKey(item) {
  const name = String(item?.name ?? item ?? "").toLowerCase().replace(/\b(creature|template)\b/g, "").replace(/\s+/g, " ").trim();
  return name.replace(/^half[ -]?(celestial|fiend)$/, "half-$1");
}

/** Built-in spell-like list for a template that stores none. */
export function builtinTemplateSlas(item) {
  const key = templateKey(item);
  const src = String(item?.system?.source || "");
  if (src && !/srd/i.test(src) && !["phrenic", "pseudonatural", "paragon"].includes(key)) return [];
  return (TEMPLATE_SLAS[key] || []).map((s) => ({ ...s, clFromHd: !s.casterLevel }));
}

/** Entries available at this many Hit Dice. */
export function slasForHd(entries, hd, abilities = null, key = "") {
  if (abilities && /^half-(celestial|fiend)$/.test(key) && n(abilities.int?.value) < 8 && n(abilities.wis?.value) < 8) return [];
  return entries.filter((e) => n(e.minHd) <= Math.max(1, n(hd)));
}

/** Pseudonatural table: 1-3, 4-7, 8-11, 12-15, 16-20, 21-24, then every 4 HD. */
export function pseudonaturalTier(hd) {
  const h = Math.max(1, n(hd));
  const tier = h <= 20 ? Math.min(4, Math.floor(h / 4)) : 5 + Math.floor((h - 21) / 4);
  return { resist: 15 + 5 * tier, dr: tier < 2 ? 5 : tier < 4 ? 10 : 15, tentacles: tier + 1 };
}

export function maxHpFromFormula(formula, hd, conMod) {
  let max = 0;
  let dice = 0;
  for (const m of String(formula || "").matchAll(/(\d+)\s*d\s*(\d+)/gi)) { dice += n(m[1]); max += n(m[1]) * n(m[2]); }
  if (!dice) { dice = Math.max(1, n(hd)); max = dice * 8; }
  return Math.max(dice, max + dice * conMod);
}

/**
 * Apply template-specific stat changes.
 * ctx: { sys, hd, isNpc, record, warnings, updates, cr, prevType }
 */
export function applyTemplateExtras(key, { sys, hd, isNpc, record, warnings, updates, cr, prevType }) {
  const get = (path, fallback) => updates[path] ?? fallback;
  const hp = sys.attributes?.hp || {};
  const con = mod(get("system.abilities.con.value", sys.abilities?.con?.value));
  const setHp = (v) => {
    const next = Math.max(n(hp.max), v);
    record("system.attributes.hp.max", next, `HP: ${n(hp.max)} → ${next}`);
    record("system.attributes.hp.value", n(hp.value) + (next - n(hp.max)));
  };
  const scaleSpeed = (mult) => {
    for (const k of ["land", "fly", "swim", "climb", "burrow"]) {
      const v = n(sys.attributes?.speed?.[k]?.base);
      if (v > 0) record(`system.attributes.speed.${k}.base`, v * mult, `${k[0].toUpperCase() + k.slice(1)} speed: ${v} → ${v * mult} ft`);
    }
  };
  const setSr = (v) => {
    const prev = n(sys.attributes?.sr?.value);
    if (v > prev) record("system.attributes.sr.value", v, `SR: ${prev} → ${v}`);
  };
  if (key === "phrenic") {
    if (/^animal$/i.test(prevType)) {
      record(isNpc ? "system.traits.type" : "system.details.creatureType", "Magical Beast", "Type: Animal → Magical Beast");
      if (isNpc) record("system.details.creatureType", "Magical Beast");
      const path = isNpc ? "system.traits.subtype" : "system.details.creatureSubtype";
      record(path, `Augmented Animal, ${get(path, "Psionic")}`);
    }
    const int = n(sys.abilities?.int?.value);
    if (int >= 3) record("system.abilities.int.value", int + 2, `Int: ${int} → ${int + 2} (+2)`);
    const pp = n(sys.spellcasting?.powerPoints);
    record("system.spellcasting.powerPoints", pp + 1, "Power points: +1");
    record("system.spellcasting.powerPointsCurrent", n(sys.spellcasting?.powerPointsCurrent) + 1);
  } else if (key === "pseudonatural") {
    setHp(maxHpFromFormula(hp.formula, hd, con));
    scaleSpeed(2);
    setSr(hd * 5);
    const t = pseudonaturalTier(hd);
    for (const e of ["acid", "electricity"]) {
      const prev = n(sys.attributes?.energy?.resist?.[e]);
      if (t.resist > prev) record(`system.attributes.energy.resist.${e}`, t.resist, `${e === "acid" ? "Acid" : "Electricity"} resist: ${prev} → ${t.resist}`);
    }
    const dr = (Array.isArray(sys.attributes?.dr) ? sys.attributes.dr : []).filter((r) => !r?.derived).map((r) => ({ ...r }));
    const same = dr.find((r) => String(r.bypass).toLowerCase() === "epic");
    if (same) same.amount = Math.max(n(same.amount), t.dr);
    else dr.push({ amount: t.dr, bypass: "epic" });
    record("system.attributes.dr", dr, `DR: ${t.dr}/epic`);
    warnings.push(`+15 insight on attack rolls and ${t.tentacles} extra tentacle rake attack${t.tentacles > 1 ? "s" : ""} (2d8 + Str) are added automatically.`);
  } else if (key === "paragon") {
    setHp(maxHpFromFormula(hp.formula, hd, con) + 12 * hd);
    scaleSpeed(3);
    setSr(Math.floor(cr ?? hd + 15) + 25);
    warnings.push("+12 insight and +12 luck AC, +25 luck on attacks, +20 luck on melee and thrown damage, +13 on special attack DCs, +15 caster level, +10 on skills, and fast healing 20 are added automatically.");
  }
}

/** Runtime bonuses of applied templates. */
export function templateRuntime(items) {
  const out = { changes: [], fastHealing: 0, dcBonus: 0, clBonus: 0, bypass: [], specials: [], thrownDamage: 0, keys: [] };
  const add = (key, value, bonusType, source) => out.changes.push({ key, formula: String(value), bonusType, source });
  for (const item of items || []) {
    if (item?.type !== "template" || !(item.system?.applied === true || item.system?.applied === "true")) continue;
    const key = templateKey(item);
    out.keys.push(key);
    if (key === "paragon") {
      add("ac", 12, "insight", "Paragon");
      add("ac", 12, "luck", "Paragon");
      add("attack", 25, "luck", "Paragon");
      add("meleeDamage", 20, "luck", "Paragon");
      add("allSkills", 10, "competence", "Paragon");
      out.thrownDamage += 20;
      out.fastHealing = Math.max(out.fastHealing, 20);
      out.dcBonus += 13;
      out.clBonus += 15;
      out.bypass.push("epic");
    } else if (key === "pseudonatural") {
      add("attack", 15, "insight", "Constant Insight");
      out.bypass.push("epic");
      out.specials.push(
        { name: "Improved Grab", kind: "Ex", text: "If the creature hits an opponent smaller than it with a tentacle, it deals normal damage and attempts to start a grapple as a free action." },
        { name: "Rotting Constriction", kind: "Ex", text: "Once the creature has hold of an opponent, each successful grapple check it makes during subsequent rounds permanently drains 2d4 points of Constitution. At the same time, the creature regains 10 lost hit points." },
      );
    }
  }
  return out;
}
