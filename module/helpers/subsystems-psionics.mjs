/**
 * Psionic rules: manifester profile, manifestation cost, metapsionics,
 * psionic focus feats, wild surge, mind blade, and psicrystal.
 */

import { int, clamp, itemsOf, classLevel, hasItem, findItem, abilityMod, subState, change as C, ABILITY_LABELS } from "./subsystems-effects.mjs";
import { actorHitDice } from "./rules-shared.mjs";
import { powerCost, isPower } from "./subsystems-powers.mjs";

const PSI_CLASSES = [[/^psion\b(?! uncarnate)/i, "int"], [/^wilder\b/i, "cha"], [/^psychic warrior/i, "wis"], [/^psionic fist/i, "wis"], [/^war ?mind/i, "wis"], [/^ardent/i, "wis"], [/^divine mind/i, "wis"], [/^lurk/i, "int"], [/^erudite/i, "int"]];
const DISC = ["egoist", "kineticist", "nomad", "seer", "shaper", "telepath"];

export const ppMax = (actor) => Math.max(0, int(actor?.system?.spellcasting?.powerPoints));
export const ppNow = (actor) => Math.max(0, int(actor?.system?.spellcasting?.powerPointsCurrent));
export const psiState = (actor) => subState(actor).psi || {};
export const isFocused = (actor) => Boolean(psiState(actor).focused);
/** Powers are manifested through the power point flow when the actor has a pool. */
export const canManifest = (actor, item) => Boolean(actor) && isPower(item) && ppMax(actor) > 0 && !psiState(actor).manual && !item.system?.derived?.sla;

export const mayInvoke = (actor, item) => item?.type === "spell" && classLevel(actor, /^warlock/i) > 0;

function featCount(actor, rx) {
  return itemsOf(actor).filter((i) => i?.type === "feat" && rx.test(String(i.name).trim())).length;
}
const feat = (actor, name) => hasItem(actor, new RegExp(`^${name}$`, "i"), ["feat"]);

/** Manifester classes on an actor. */
export function manifesters(actor) {
  const system = actor?.system || {};
  const rows = [];
  for (const r of system.spellcasting?.summary || []) {
    const name = String(r.className || r.name || r.key || "");
    const known = PSI_CLASSES.find(([rx]) => rx.test(name));
    if (!r.isPsionic && !known && !/psion|manifest/i.test(String(r.type || ""))) continue;
    const ability = ABILITY_LABELS[r.ability] ? r.ability : known?.[1] || "int";
    rows.push({ name, key: r.key, level: int(r.manifesterLevel ?? r.casterLevel), ability, maxLevel: int(r.maxPowerLevel) });
  }
  for (const item of itemsOf(actor)) {
    if (item?.type !== "class") continue;
    const known = PSI_CLASSES.find(([rx]) => rx.test(item.name));
    if (!known || rows.some((r) => r.name.toLowerCase() === item.name.toLowerCase())) continue;
    rows.push({ name: item.name, key: "", level: int(item.system?.level) + int(system.attributes?.changeTotals?.casterLevel), ability: known[1], maxLevel: 0 });
  }
  return rows.filter((r) => r.level > 0).sort((a, b) => b.level - a.level);
}

/** Who manifests this power and at what level. */
export function manifesterFor(actor, info = null) {
  const system = actor?.system || {};
  const rows = manifesters(actor);
  const levelFor = (r) => {
    if (!info) return 0;
    const n = r.name.toLowerCase();
    if (info.levels[n]) return info.levels[n];
    if (/^psion/.test(n)) return info.levels.psion || Math.max(0, ...DISC.map((d) => info.levels[d] || 0));
    if (/fist|war ?mind/.test(n)) return info.levels["psychic warrior"] || 0;
    return 0;
  };
  const row = rows.find((r) => levelFor(r)) || rows[0];
  const ability = row?.ability || ["int", "wis", "cha"].sort((a, b) => abilityMod(system, b) - abilityMod(system, a))[0];
  const level = row?.level || Math.max(1, actor.type === "npc" ? Math.floor(actorHitDice(actor) / 2) || 1 : 1);
  const mod = abilityMod(system, ability);
  const powerLevel = (row && levelFor(row)) || info?.level || 1;
  return {
    className: row?.name || "", level, ability, mod, powerLevel, maxLevel: row?.maxLevel || 0,
    dc: 10 + powerLevel + mod + int(system.attributes?.changeTotals?.spellDc),
    score: int(system.abilities?.[ability]?.effective ?? system.abilities?.[ability]?.value) || 10,
  };
}

/* ---------- metapsionics ---------- */

export const METAPSIONICS = [
  { key: "empower", feat: "Empower Power", cost: 2, fits: (p) => Boolean(p.damage || p.heal || p.ability.length) },
  { key: "maximize", feat: "Maximize Power", cost: 4, fits: (p) => Boolean(p.damage || p.heal || p.ability.length) },
  { key: "extend", feat: "Extend Power", cost: 2, fits: (p) => p.rounds > 0 || p.conditions.some((c) => c.rounds > 0) },
  { key: "quicken", feat: "Quicken Power", cost: 6, note: "Manifested as a swift action." },
  { key: "twin", feat: "Twin Power", cost: 6, note: "The power takes effect twice." },
  { key: "widen", feat: "Widen Power", cost: 4, fits: (p) => Boolean(p.area) },
  { key: "chain", feat: "Chain Power", cost: 6, fits: (p) => !p.area && /acid|cold|electricity|fire|sonic/.test(p.damage?.type || "") },
  { key: "split", feat: "Split Psionic Ray", cost: 2, fits: (p) => p.touch === "ranged" },
  { key: "enlarge", feat: "Enlarge Power", cost: 0, fits: (p) => /close|medium|long/i.test(p.range || ""), note: "Range doubled." },
  { key: "delay", feat: "Delay Power", cost: 2, note: "Takes effect up to 5 rounds later." },
  { key: "burrow", feat: "Burrowing Power", cost: 2, note: "Passes through barriers." },
  { key: "opportunity", feat: "Opportunity Power", cost: 6, note: "Manifested in place of an attack of opportunity." },
  { key: "unconditional", feat: "Unconditional Power", cost: 8, fits: (p) => p.self },
];

export function knownMetapsionics(actor) {
  const cut = 2 * featCount(actor, /^improved metapsionics$/i);
  return METAPSIONICS.filter((m) => feat(actor, m.feat)).map((m) => ({ ...m, cost: m.cost > 2 && cut ? Math.max(1, m.cost - cut) : m.cost }));
}

/* ---------- wilder ---------- */

export function wilderStats(level) {
  const l = int(level);
  return {
    level: l,
    surge: l <= 0 ? 0 : l < 3 ? 1 : Math.min(6, 2 + Math.floor((l - 3) / 4)),
    euphoria: l >= 20 ? 3 : l >= 12 ? 2 : l >= 4 ? 1 : 0,
    volatile: l >= 5 ? Math.min(4, 1 + Math.floor((l - 5) / 4)) : 0,
    elude: l >= 2,
  };
}
export const enervationChance = (surge) => 5 * Math.max(0, int(surge));
export const wilderOf = (actor) => wilderStats(classLevel(actor, /^wilder\b/i));

export const overchannelMax = (ml) => (ml >= 15 ? 3 : ml >= 8 ? 2 : 1);
export const overchannelDamage = (n) => ["", "1d8", "3d8", "5d8"][clamp(int(n), 0, 3)];

/**
 * Price a manifestation. Wild surge points are free; the total may not exceed
 * the effective manifester level.
 */
export function manifestCost({ powerLevel, ml, augment = 0, meta = [], surge = 0, overchannel = 0, available = Infinity, focused = true, needsFocus = false }) {
  const base = powerCost(powerLevel);
  const metaCost = meta.reduce((s, m) => s + int(m.cost), 0);
  const effective = ml + int(surge) + int(overchannel);
  const total = base + int(augment) + metaCost;
  const paid = Math.max(base, total - int(surge));
  let error = "";
  if (surge && overchannel) error = "Wild surge and Overchannel cannot be combined.";
  else if (total > effective) error = `That costs ${total} power points; the limit is ${effective} (manifester level).`;
  else if (paid > available) error = `Not enough power points (${paid} needed, ${available} left).`;
  else if ((meta.length || needsFocus) && !focused) error = "You must expend psionic focus for that.";
  return { base, metaCost, total, paid, effective, error, ok: !error };
}

/* ---------- focus ---------- */

export const focusCheckBonus = (actor) => int(actor?.system?.skills?.con?.total) + (feat(actor, "Narrow Mind") ? 4 : 0);
export const focusAction = (actor) => (feat(actor, "Psionic Meditation") ? "move action" : "full-round action");

export function manifestFocusOptions(actor) {
  const out = [];
  if (feat(actor, "Psionic Endowment")) out.push({ key: "endow", label: `Psionic Endowment (+${feat(actor, "Greater Psionic Endowment") ? 2 : 1} DC)`, dc: feat(actor, "Greater Psionic Endowment") ? 2 : 1 });
  if (feat(actor, "Power Penetration")) { const n = feat(actor, "Greater Power Penetration") ? 8 : 4; out.push({ key: "pen", label: `Power Penetration (+${n} vs resistance)`, pen: n }); }
  if (feat(actor, "Power Specialization")) out.push({ key: "spec", label: "Power Specialization (key ability to ray damage)", spec: true });
  if (feat(actor, "Talented")) out.push({ key: "talented", label: "Talented (no Overchannel damage, level 3 or lower)", talented: true });
  return out;
}

export function powerDamageBonus(actor, plan, { spec = false, mod = 0, near = true } = {}) {
  if (!plan.damage) return 0;
  let n = 0;
  if (plan.touch === "ranged" && feat(actor, "Power Specialization")) n += spec ? Math.max(2, mod) : 2;
  if (near && feat(actor, "Greater Power Specialization")) n += 2;
  return n;
}

/** Feats that expend focus on an attack or check. */
export const FOCUS_FEATS = [
  { key: "weapon", feat: "Psionic Weapon", greater: "Greater Psionic Weapon", scope: "weapon" },
  { key: "fist", feat: "Psionic Fist", greater: "Greater Psionic Fist", scope: "natural" },
  { key: "shot", feat: "Psionic Shot", greater: "Greater Psionic Shot", scope: "ranged" },
  { key: "aligned", feat: "Aligned Attack", dice: "1d6" },
  { key: "deep", feat: "Deep Impact", scope: "weapon", touch: true },
  { key: "fell", feat: "Fell Shot", scope: "ranged", touch: true },
  { key: "unavoidable", feat: "Unavoidable Strike", scope: "natural", touch: true },
  { key: "wounding", feat: "Wounding Attack", wound: true },
  { key: "leap", feat: "Mental Leap", skill: "jmp", bonus: 10 },
  { key: "inquisitor", feat: "Inquisitor", skill: "sen", bonus: 10 },
];
export function focusFeats(actor) {
  return FOCUS_FEATS.filter((f) => feat(actor, f.feat)).map((f) => (f.greater ? { ...f, dice: feat(actor, f.greater) ? "4d6" : "2d6" } : f));
}

function heavyArmor(actor) {
  return itemsOf(actor).some((i) => (i?.type === "armor" || i?.type === "equipment") && i.system?.equipped !== false && /heavy/i.test(String(i.system?.armorType || i.system?.equipmentSubtype || i.system?.armor?.type || "")));
}

/** Passive bonuses from focus and the psicrystal. */
export function psionicChanges(actor) {
  const st = psiState(actor);
  const out = [];
  const add = (k, v, t, source, o = {}) => out.push(C(k, v, t, { ...o, source }));
  if (st.focused) {
    if ((feat(actor, "Speed of Thought") || classLevel(actor, /^soulknife/i) >= 6) && !heavyArmor(actor)) add("landSpeed", 10, "insight", "Speed of Thought");
    if (feat(actor, "Psionic Dodge")) add("dodge", 1, "dodge", "Psionic Dodge");
  }
  if (st.crystal && !st.crystal.away) {
    for (const p of st.crystal.personalities || []) {
      const def = PERSONALITIES[p];
      if (!def) continue;
      add(def[0] === "knowledge" ? `skill:${st.crystal.knowledge || "kps"}` : def[0], def[1], "", `Psicrystal (${p})`);
    }
    if (st.crystal.near !== false && !feat(actor, "Alertness")) {
      add("skill:lis", 2, "", "Psicrystal (Alertness)");
      add("skill:spt", 2, "", "Psicrystal (Alertness)");
    }
  }
  return out;
}

/* ---------- soulknife ---------- */

export const soulknifeLevel = (actor) => classLevel(actor, /^soulknife/i);
export const BLADE_SHAPES = {
  short: { label: "Short sword", damage: "1d6", type: "piercing", light: true },
  long: { label: "Longsword", damage: "1d8", type: "slashing" },
  bastard: { label: "Bastard sword", damage: "1d10", type: "slashing", twoHanded: true },
  twin: { label: "Two short swords", damage: "1d6", type: "piercing", light: true, twin: true },
};
export const BLADE_ABILITIES = {
  defending: 1, keen: 1, lucky: 1, "mighty cleaving": 1, psychokinetic: 1, sundering: 1, vicious: 1,
  collision: 2, mindcrusher: 2, "psychokinetic burst": 2, suppression: 2, wounding: 2,
  bodyfeeder: 3, mindfeeder: 3, soulbreaker: 3,
};

export function mindBlade(level, cfg = {}) {
  const l = int(level);
  const shapeKey = l >= 5 && BLADE_SHAPES[cfg.shape] ? cfg.shape : "short";
  const shape = BLADE_SHAPES[shapeKey];
  const budget = l >= 6 ? Math.min(4, 1 + Math.floor((l - 6) / 4)) : 0;
  let used = 0;
  const abilities = [];
  for (const a of cfg.abilities || []) {
    const cost = BLADE_ABILITIES[a];
    if (cost && used + cost <= budget && !abilities.includes(a)) { abilities.push(a); used += cost; }
  }
  const enhancement = Math.max(0, Math.min(5, Math.floor(l / 4)) - (shape.twin ? 1 : 0));
  return {
    level: l, shapeKey, shape, enhancement, budget, used, abilities,
    strike: l >= 3 ? Math.min(5, 1 + Math.floor((l - 3) / 4)) : 0,
    canThrow: l >= 2, canShape: l >= 5, bladewind: l >= 9, knifeToSoul: l >= 13, multiThrow: l >= 17,
    draw: l >= 5 ? "free action" : "move action",
  };
}

/** Item data for the generated mind blade(s). */
export function mindBladeItems(level, cfg = {}, size = "med") {
  const b = mindBlade(level, cfg);
  const make = (name, more = {}) => ({
    name, type: "weapon", img: "icons/svg/sword.svg",
    system: {
      description: `<p>A blade of psychic energy. Counts as magic for overcoming damage reduction.${b.abilities.length ? ` Abilities: ${b.abilities.join(", ")}.` : ""}</p>`,
      quantity: 1, weight: 0, price: 0, equipped: true, proficient: true, magic: true,
      weaponType: "martial", light: Boolean(b.shape.light), weaponSubtype: "melee", actionType: "mwak", twoHanded: Boolean(b.shape.twoHanded),
      damageFormula: b.shape.damage, damageType: b.shape.type, damage: { parts: [[b.shape.damage, b.shape.type]] },
      weaponSize: size, enhancement: b.enhancement, critRange: 19, critMultiplier: 2, critical: { range: 19, multiplier: 2 },
      keen: b.abilities.includes("keen"), ...more,
    },
    flags: { "cts-dnd-35": { mindBlade: true } },
  });
  const out = [make("Mind Blade")];
  if (b.shape.twin) out.push(make("Mind Blade (off hand)", { offHand: true }));
  if (b.canThrow) out.push(make("Mind Blade (thrown)", { thrown: true, weaponSubtype: "thrown", actionType: "rwak", range: { value: 30, units: "ft" } }));
  return out;
}
export const isMindBlade = (item) => Boolean(item?.flags?.["cts-dnd-35"]?.mindBlade) || ((item?.type === "weapon") && /^mind blade\b/i.test(item.name || ""));

/** Weapon effects from the mind blade's abilities and charged strike. */
export function mindBladeEffects(actor, item) {
  const l = soulknifeLevel(actor);
  const cfg = psiState(actor).blade || {};
  const b = mindBlade(l, cfg);
  const has = (a) => b.abilities.includes(a);
  const thrown = Boolean(item?.system?.thrown);
  const x = { extraDamage: [], onHit: [] };
  if (has("psychokinetic") || has("psychokinetic burst")) x.extraDamage.push({ formula: "1d4", type: "force", label: "Psychokinetic" });
  if (has("psychokinetic burst")) x.extraDamage.push({ formula: "1d6", type: "force", label: "Psychokinetic burst", onCrit: true });
  if (has("collision")) x.extraDamage.push({ formula: "5", type: "", label: "Collision" });
  if (has("vicious")) {
    x.extraDamage.push({ formula: "2d6", type: "", label: "Vicious" });
    x.onHit.push({ kind: "sub", label: "Vicious backlash", selfDamage: "1d6" });
  }
  if (has("wounding")) x.onHit.push({ kind: "sub", label: "Wounding", plan: { hostile: true, ability: [{ ability: "con", formula: "1" }] } });
  if (has("mindcrusher")) x.onHit.push({ kind: "sub", label: "Mindcrusher", plan: { hostile: true, special: "leech", amount: "2", gain: 0 } });
  if (has("bodyfeeder")) x.onHit.push({ kind: "sub", label: "Bodyfeeder", onCrit: true, bodyfeeder: true });
  if (has("mindfeeder")) x.onHit.push({ kind: "sub", label: "Mindfeeder", onCrit: true, mindfeeder: true });
  if (has("soulbreaker")) x.onHit.push({ kind: "sub", label: "Soulbreaker", onCrit: true, plan: { hostile: true, negativeLevels: "1" } });
  if (cfg.charged && b.strike) {
    const conv = b.knifeToSoul ? clamp(int(cfg.convert), 0, b.strike) : 0;
    const dice = b.strike - conv;
    const plan = { hostile: true, tags: ["mind-affecting"], living: true };
    if (dice) plan.damage = { formula: `${dice}d8`, type: "" };
    if (conv) plan.ability = [{ ability: ["int", "wis", "cha"].includes(cfg.ability) ? cfg.ability : "wis", formula: String(conv) }];
    x.onHit.push({ kind: "sub", label: `Psychic strike ${dice ? `${dice}d8` : ""}${conv ? ` ${conv} ${cfg.ability || "wis"}` : ""}`.trim(), strike: true, plan });
  }
  return { ...x, single: thrown && !b.multiThrow, focus: l >= 9 ? 2 : l >= 1 ? 1 : 0, enhancement: b.enhancement, keen: has("keen") };
}

/* ---------- psicrystal ---------- */

export const PERSONALITIES = {
  Artiste: ["skill:crf", 3], Bully: ["skill:int", 3], Coward: ["skill:hid", 3], Friendly: ["skill:dip", 3], Hero: ["fort", 2],
  Liar: ["skill:blf", 3], Meticulous: ["skill:src", 3], Nimble: ["init", 2], Observant: ["skill:spt", 3], Poised: ["skill:bal", 3],
  Resolved: ["will", 2], Sage: ["knowledge", 3], "Single-minded": ["skill:con", 3], Sneaky: ["skill:mov", 3], Sympathetic: ["skill:sen", 3],
};
const CRYSTAL_ABILITIES = [[1, "Alertness, improved evasion, self-propulsion, share powers, sighted 40 ft, telepathic link"], [3, "Deliver touch powers"], [5, "Telepathic speech"], [9, "Flight"], [11, "Power resistance"], [13, "Sight link 1/day"], [15, "Channel power"]];

export const crystalSlots = (actor) => (feat(actor, "Psicrystal Affinity") ? 1 + featCount(actor, /^improved psicrystal$/i) : 0);

export function psicrystalStats(owner) {
  const sys = owner.system;
  const level = Math.max(1, manifesters(owner).reduce((s, m) => s + m.level, 0) || 1) + featCount(owner, /^improved psicrystal$/i);
  const adj = Math.floor((Math.min(20, level) - 1) / 2);
  const saves = {};
  for (const k of ["fort", "ref", "will"]) {
    const s = sys.attributes?.savingThrows?.[k] || {};
    saves[k] = int(s.baseUsed ?? s.base) + abilityMod(sys, s.ability || { fort: "con", ref: "dex", will: "wis" }[k]);
  }
  const ranks = {};
  for (const [k, s] of Object.entries(sys.skills || {})) if (Number(s?.ranks) > 0) ranks[k] = Number(s.ranks);
  for (const k of ["spt", "lis", "mov", "src"]) ranks[k] = Math.max(4, ranks[k] || 0);
  return {
    level, naturalArmor: adj, int: 6 + adj, hp: Math.max(1, Math.floor(int(sys.attributes?.hp?.max) / 2)),
    sr: level >= 11 ? level + 5 : 0, fly: level >= 9 ? 50 : 0, saves, ranks,
    abilities: CRYSTAL_ABILITIES.filter(([l]) => level >= l).map(([, t]) => t),
  };
}

export function isPsionicActor(actor) {
  return ppMax(actor) > 0 || soulknifeLevel(actor) > 0 || Boolean(findItem(actor, /^(wild talent|psicrystal affinity|hidden talent)$/i, ["feat"]));
}
