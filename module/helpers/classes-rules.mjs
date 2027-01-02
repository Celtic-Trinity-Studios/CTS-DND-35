/**
 * Core class feature rules: progression tables, feature recognition, and
 * the per-actor profile the preparation code and sheet panels share.
 */

import { canonicalFeatureKey, coreClassKey, CORE_CLASSES } from "./classes-feature-text.mjs";
import { actorHitDice, creatureTags, usesSpent } from "./rules-shared.mjs";
import { changeList, favoredEnemyMatches, normalizeItemChanges } from "./item-changes.mjs";
import { featureIsOn, featureIsToggleable } from "./feature-toggles.mjs";
import { leadershipTable } from "./classes-leadership.mjs";
import { findUncannyDodge } from "./combat-traits.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const pos = (v) => Math.max(0, n(v));
const on = (v) => v === true || v === "true";
const steps = (level, list) => list.filter((s) => level >= s).length;
const plain = (v) => String((v && typeof v === "object" ? v.value : v) ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/* ---------- Tables ---------- */

export function rageProfile(level, { greater = false, mighty = false, tireless = false, indomitable = false } = {}) {
  const l = pos(level);
  const isMighty = mighty || l >= 20;
  const isGreater = greater || isMighty || l >= 11;
  return {
    uses: l ? 1 + Math.floor(l / 4) : 0,
    ability: isMighty ? 8 : isGreater ? 6 : 4,
    will: isMighty ? 4 : isGreater ? 3 : 2,
    ac: -2,
    label: isMighty ? "Mighty Rage" : isGreater ? "Greater Rage" : "Rage",
    tireless: tireless || l >= 17,
    indomitable: indomitable || l >= 14,
  };
}

export function rageDuration(conMod) {
  return Math.max(1, 3 + n(conMod));
}

export function trapSenseFor(level) {
  return Math.floor(pos(level) / 3);
}

export function inspireCourageBonus(level) {
  return steps(pos(level), [1, 8, 14, 20]);
}

export const BARDIC_SONGS = [
  { key: "countersong", name: "Countersong", level: 1, ranks: 3 },
  { key: "fascinate", name: "Fascinate", level: 1, ranks: 3 },
  { key: "courage", name: "Inspire Courage", level: 1, ranks: 3 },
  { key: "competence", name: "Inspire Competence", level: 3, ranks: 6 },
  { key: "suggestion", name: "Suggestion", level: 6, ranks: 9 },
  { key: "greatness", name: "Inspire Greatness", level: 9, ranks: 12 },
  { key: "freedom", name: "Song of Freedom", level: 12, ranks: 15 },
  { key: "heroics", name: "Inspire Heroics", level: 15, ranks: 18 },
  { key: "massSuggestion", name: "Mass Suggestion", level: 18, ranks: 21 },
];

export function songTargets(key, level) {
  const l = pos(level);
  if (key === "fascinate") return 1 + Math.floor(Math.max(0, l - 1) / 3);
  if (key === "greatness") return 1 + Math.floor(Math.max(0, l - 9) / 3);
  if (key === "heroics") return 1 + Math.floor(Math.max(0, l - 15) / 3);
  if (key === "courage" || key === "countersong" || key === "massSuggestion") return 99;
  return 1;
}

export function songChanges(key, level, skill = "") {
  if (key === "courage") {
    const b = Math.max(1, inspireCourageBonus(level));
    return [
      { key: "attack", formula: String(b), bonusType: "morale" },
      { key: "damage", formula: String(b), bonusType: "morale" },
      { key: "saves", formula: String(b), bonusType: "morale", condition: "vs:charm,fear" },
    ];
  }
  if (key === "competence") return [{ key: `skill:${skill || "prf"}`, formula: "4", bonusType: "competence" }];
  if (key === "greatness") return [
    { key: "attack", formula: "2", bonusType: "competence" },
    { key: "fort", formula: "1", bonusType: "competence" },
  ];
  if (key === "heroics") return [
    { key: "saves", formula: "4", bonusType: "morale" },
    { key: "dodge", formula: "4", bonusType: "dodge" },
  ];
  return [];
}

export function bardicKnowledgeBand(total) {
  const t = n(total);
  if (t >= 30) return "extremely obscure";
  if (t >= 25) return "obscure";
  if (t >= 20) return "uncommon";
  if (t >= 10) return "common";
  return "nothing useful";
}

/** SRD turning check table: adjustment to cleric level. */
export function turningAdjustment(check) {
  const c = n(check);
  if (c <= 0) return -4;
  if (c >= 22) return 4;
  return Math.floor((c - 1) / 3) - 3;
}

export function turningMaxHd(level, check) {
  return Math.max(0, n(level) + turningAdjustment(check));
}

/**
 * Resolve turning against targets [{ id, hd, resistance }].
 * Spends the damage budget on the weakest first when no order is given.
 */
export function resolveTurning({ level, check, damage, targets = [], rebuke = false, greater = false }) {
  const maxHd = turningMaxHd(level, check);
  let budget = pos(damage);
  const results = [];
  for (const t of targets) {
    const hd = Math.max(0.5, Number(t.hd) || 1) + pos(t.resistance);
    let outcome = "unaffected";
    let reason = "";
    if (hd > maxHd) reason = `too strong (max ${maxHd} HD)`;
    else if (hd > budget) reason = "not enough turning damage left";
    else {
      budget -= hd;
      const strong = greater || n(level) >= hd * 2;
      outcome = rebuke ? (strong && !greater ? "commanded" : "rebuked") : strong ? "destroyed" : "turned";
    }
    results.push({ ...t, effectiveHd: hd, outcome, reason });
  }
  return { maxHd, results, remaining: budget };
}

export function turnResistanceFrom(text) {
  const s = plain(text);
  const m = /\+(\d+)\s+turn resistance/i.exec(s) || /turn resistance\s*\+?(\d+)/i.exec(s);
  return m ? pos(m[1]) : 0;
}

export function wildShapeProfile(level) {
  const l = pos(level);
  const sizes = l >= 5 ? ["sm", "med"] : [];
  if (l >= 8) sizes.push("lg");
  if (l >= 11) sizes.unshift("tiny");
  if (l >= 15) sizes.push("huge");
  return {
    uses: steps(l, [5, 6, 7, 10, 14, 18]),
    sizes,
    types: l >= 12 ? ["animal", "plant"] : l >= 5 ? ["animal"] : [],
    maxHd: l,
    hours: l,
    elementalUses: steps(l, [16, 18, 20]),
    elementalSizes: l >= 20 ? ["sm", "med", "lg", "huge"] : l >= 16 ? ["sm", "med", "lg"] : [],
  };
}

export function wildShapeAllowed(profile, form, elemental = false) {
  const type = String(form.type || "").toLowerCase();
  if (/swarm/i.test(`${form.subtype || ""} ${form.name || ""}`)) return false;
  if (elemental) {
    return profile.elementalUses > 0 && type === "elemental" && profile.elementalSizes.includes(form.size)
      && /^(air|earth|fire|water) elemental, (small|medium|large|huge)$/i.test(String(form.name || "").trim());
  }
  return profile.types.includes(type) && profile.sizes.includes(form.size) && pos(form.hd) <= profile.maxHd;
}

export function kiStrike(level) {
  const l = pos(level);
  return [[4, "magic"], [10, "lawful"], [16, "adamantine"]].filter(([s]) => l >= s).map(([, k]) => k);
}

/** Feet of fall negated; Infinity at 20th. */
export function slowFallFeet(level) {
  const l = pos(level);
  if (l >= 20) return Infinity;
  return l >= 4 ? Math.floor(l / 2) * 10 : 0;
}

export function slowFallDice(feet, reduction) {
  const left = Math.max(0, pos(feet) - (reduction === Infinity ? Infinity : pos(reduction)));
  return Math.min(20, Math.floor(left / 10));
}

export const smiteUses = (level) => (pos(level) ? 1 + Math.floor(pos(level) / 5) : 0);
export const layOnHandsPool = (level, cha) => (pos(level) >= 2 ? pos(level) * pos(cha) : 0);
export const removeDiseaseUses = (level) => (pos(level) >= 6 ? Math.floor((pos(level) - 3) / 3) : 0);
export const classDc = (level, mod) => 10 + Math.floor(pos(level) / 2) + n(mod);

export const favoredEnemyCount = (level) => (pos(level) ? 1 + Math.floor(pos(level) / 5) : 0);

const FE_TYPES = ["aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "magical beast", "monstrous humanoid", "ooze", "plant", "undead", "vermin"];
const FE_HUMANOID = ["aquatic", "dwarf", "elf", "goblinoid", "gnoll", "gnome", "halfling", "human", "orc", "reptilian"];
const FE_OUTSIDER = ["air", "chaotic", "earth", "evil", "fire", "good", "lawful", "native", "water"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const FAVORED_ENEMIES = [
  ...FE_TYPES.map((t) => ({ key: t, label: cap(t), type: t, subtype: "" })),
  ...FE_HUMANOID.map((s) => ({ key: `humanoid-${s}`, label: `Humanoid (${s})`, type: "humanoid", subtype: s })),
  ...FE_OUTSIDER.map((s) => ({ key: `outsider-${s}`, label: `Outsider (${s})`, type: "outsider", subtype: s })),
].sort((a, b) => a.label.localeCompare(b.label));

export const FAVORED_ENEMY_SKILLS = ["blf", "lis", "sen", "spt", "sur"];

/** Match free text such as "Undead", "humanoids (orcs)", "evil outsider" to a favored enemy. */
export function parseFavoredEnemy(text) {
  const raw = String(text || "").toLowerCase().replace(/dwarves/g, "dwarf").replace(/elves/g, "elf").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const words = raw.split(" ").map((w) => (w === "fey" ? w : w.replace(/s$/, "")));
  const norm = words.join(" ");
  const exact = FAVORED_ENEMIES.find((f) => f.key === String(text).toLowerCase());
  if (exact) return exact;
  for (const f of FAVORED_ENEMIES) {
    if (f.subtype && words.includes(f.type) && words.includes(f.subtype)) return f;
  }
  for (const t of ["monstrous humanoid", "magical beast"]) if (norm.includes(t)) return FAVORED_ENEMIES.find((f) => f.key === t);
  const single = FAVORED_ENEMIES.find((f) => !f.subtype && words.includes(f.type));
  if (single) return single;
  if (words.includes("goblin") || words.includes("hobgoblin")) return FAVORED_ENEMIES.find((f) => f.key === "humanoid-goblinoid");
  if (words.includes("kobold") || words.includes("lizardfolk")) return FAVORED_ENEMIES.find((f) => f.key === "humanoid-reptilian");
  return FAVORED_ENEMIES.find((f) => f.type === "humanoid" && words.includes(f.subtype)) || null;
}

/** Condition understood by situationalBonus for "favored enemy" rows. */
export function favoredEnemyCondition(f) {
  return `vs:${f.label.toLowerCase()}`;
}

export function isFavoredEnemy(f, actor) {
  return favoredEnemyMatches(favoredEnemyCondition(f), creatureTags(actor));
}

export function combatStyleFeats(style, level) {
  const l = pos(level);
  const list = style === "archery" ? ["Rapid Shot", "Manyshot", "Improved Precise Shot"]
    : style === "twf" ? ["Two-Weapon Fighting", "Improved Two-Weapon Fighting", "Greater Two-Weapon Fighting"] : [];
  return list.slice(0, steps(l, [2, 6, 11]));
}

export function parseCombatStyle(text) {
  const s = String(text || "").toLowerCase();
  if (/archer|ranged|rapid shot|bow/.test(s)) return "archery";
  if (/two[- ]?weapon|twf|dual/.test(s)) return "twf";
  return "";
}

export const ATTITUDES = ["hostile", "unfriendly", "indifferent", "friendly", "helpful"];
const ATTITUDE_TABLE = {
  hostile: [20, 25, 35, 50],
  unfriendly: [5, 15, 25, 40],
  indifferent: [-Infinity, 1, 15, 30],
  friendly: [-Infinity, -Infinity, 1, 20],
  helpful: [-Infinity, -Infinity, -Infinity, 0],
};
export function attitudeAfter(start, total) {
  const row = ATTITUDE_TABLE[start] || ATTITUDE_TABLE.unfriendly;
  return ATTITUDES[row.filter((dc) => n(total) >= dc).length];
}

export const rogueSpecialCount = (level) => (pos(level) >= 10 ? 1 + Math.floor((pos(level) - 10) / 3) : 0);
export const ROGUE_SPECIALS = [
  { key: "cripplingStrike", name: "Crippling Strike" },
  { key: "defensiveRoll", name: "Defensive Roll" },
  { key: "improvedEvasion", name: "Improved Evasion" },
  { key: "opportunist", name: "Opportunist" },
  { key: "skillMastery", name: "Skill Mastery" },
  { key: "slipperyMind", name: "Slippery Mind" },
  { key: "bonusFeat", name: "Bonus Feat" },
];

export const LEADERSHIP_MODS = [
  { key: "renown", label: "Great renown", value: 2, scope: "both" },
  { key: "fairness", label: "Fairness and generosity", value: 1, scope: "both" },
  { key: "power", label: "Special power", value: 1, scope: "both" },
  { key: "failure", label: "Failure", value: -1, scope: "both" },
  { key: "aloofness", label: "Aloofness", value: -1, scope: "both" },
  { key: "cruelty", label: "Cruelty", value: -2, scope: "both" },
  { key: "alignment", label: "Cohort of a different alignment", value: -1, scope: "cohort" },
  { key: "stronghold", label: "Stronghold or base of operations", value: 2, scope: "followers" },
  { key: "roaming", label: "Moves around a lot", value: -1, scope: "followers" },
  { key: "lostFollowers", label: "Caused the death of followers", value: -1, scope: "followers" },
];

export { leadershipTable };

export function leadershipSummary({ level = 0, cha = 0, mods = {}, hasCompanion = false, lostCohorts = 0, misc = 0 } = {}) {
  let both = n(misc);
  let cohort = (hasCompanion ? -2 : 0) - 2 * pos(lostCohorts);
  let followers = 0;
  for (const m of LEADERSHIP_MODS) {
    if (!on(mods?.[m.key])) continue;
    if (m.scope === "both") both += m.value;
    else if (m.scope === "cohort") cohort += m.value;
    else followers += m.value;
  }
  const base = n(level) + n(cha);
  const cohortScore = base + both + cohort;
  const followerScore = base + both + followers;
  const capLevel = pos(level) ? Math.max(0, pos(level) - 2) : 99;
  return {
    base, cohortScore, followerScore,
    cohortLevel: Math.min(capLevel, leadershipTable(cohortScore).cohortLevel),
    followers: leadershipTable(followerScore).followers,
  };
}

/* ---------- Weekly uses ---------- */

export function weeklySpent(system, key) {
  return pos(system?.rules?.classes?.weekly?.[key]);
}
export function weeklySpendPatch(system, key, amount = 1) {
  return { [`system.rules.classes.weekly.${key}`]: Math.max(0, weeklySpent(system, key) + n(amount)) };
}
export function weeklyRestPatch(system) {
  const w = system?.rules?.classes?.weekly || {};
  const used = Object.keys(w).filter((k) => k !== "days" && pos(w[k]) > 0);
  if (!used.length) return null;
  const days = pos(w.days) + 1;
  if (days < 7) return { patch: { "system.rules.classes.weekly.days": days }, reset: false };
  const patch = { "system.rules.classes.weekly.days": 0 };
  for (const k of used) patch[`system.rules.classes.weekly.${k}`] = 0;
  return { patch, reset: true };
}

/* ---------- Recognition ---------- */

/** Named features recognized without the matching core class: key -> [class, minimum level]. */
const NAMED = {
  "rage": ["barbarian", 1], "greater rage": ["barbarian", 11], "mighty rage": ["barbarian", 20], "tireless rage": ["barbarian", 17], "indomitable will": ["barbarian", 14],
  "bardic music": ["bard", 1], "bardic knowledge": ["bard", 1], "countersong": ["bard", 1], "fascinate": ["bard", 1], "inspire courage": ["bard", 1],
  "inspire competence": ["bard", 3], "inspire greatness": ["bard", 9], "song of freedom": ["bard", 12], "inspire heroics": ["bard", 15],
  "turn or rebuke undead": ["cleric", 1], "turn undead": ["cleric", 1],
  "animal companion": ["druid", 1], "nature sense": ["druid", 1], "wild empathy": ["druid", 1], "woodland stride": ["druid", 2],
  "resist nature's lure": ["druid", 4], "wild shape": ["druid", 5], "venom immunity": ["druid", 9], "a thousand faces": ["druid", 13], "elemental": ["druid", 16],
  "ki strike": ["monk", 4], "still mind": ["monk", 3], "slow fall": ["monk", 4], "purity of body": ["monk", 5], "wholeness of body": ["monk", 7],
  "diamond body": ["monk", 11], "abundant step": ["monk", 12], "diamond soul": ["monk", 13], "quivering palm": ["monk", 15], "empty body": ["monk", 19],
  "smite evil": ["paladin", 1], "detect evil": ["paladin", 1], "lay on hands": ["paladin", 2], "aura of courage": ["paladin", 3], "divine health": ["paladin", 3],
  "special mount": ["paladin", 5], "remove disease": ["paladin", 6],
  "favored enemy": ["ranger", 1], "combat style": ["ranger", 2], "improved combat style": ["ranger", 6], "combat style mastery": ["ranger", 11], "swift tracker": ["ranger", 8],
  "crippling strike": ["rogue", 10], "defensive roll": ["rogue", 10], "opportunist": ["rogue", 10], "skill mastery": ["rogue", 10], "slippery mind": ["rogue", 10],
  "summon familiar": ["wizard", 1],
};
const ALIAS = { "barbarian rage": "rage", "rage powers": "", "bardic performance": "bardic music", "channel energy": "" };

function namedKey(name) {
  let key = canonicalFeatureKey(name);
  if (key in ALIAS) key = ALIAS[key];
  if (!NAMED[key]) {
    const m = /^(favored enemy|combat style|ki strike|smite evil|lay on hands)\b/.exec(key);
    if (m) key = m[1];
  }
  return key;
}

const usesIn = (name) => pos(/(\d+)\s*(?:\/|x|times?|per)\s*(?:per\s*)?(?:day|week|daily)/i.exec(String(name))?.[1]);
const plusIn = (name) => pos(/\+\s*(\d+)/.exec(String(name))?.[1]);

function classTable(item) {
  const t = item?.system?.featuresByLevel || item?.system?.classFeaturesByLevel || item?.system?.classFeatures;
  if (!t || typeof t !== "object" || Array.isArray(t)) return [];
  const out = [];
  for (const [lvl, row] of Object.entries(t)) {
    for (const name of Array.isArray(row) ? row : [row]) {
      for (const part of String(name?.name ?? name ?? "").split(/,(?![^(]*\))/)) if (part.trim()) out.push({ level: pos(lvl), name: part.trim() });
    }
  }
  return out;
}

export function armorState(items, system) {
  let armor = "none";
  let shield = false;
  const rank = { none: 0, light: 1, medium: 2, heavy: 3 };
  for (const i of items || []) {
    if (i?.type !== "armor" || !on(i.system?.equipped)) continue;
    const t = String(i.system?.armorType || "").toLowerCase();
    if (t === "shield") { shield = true; continue; }
    let tier = rank[t] ? t : /heavy/.test(t) ? "heavy" : /medium/.test(t) ? "medium" : "light";
    if (/mithr[ai]l/i.test(`${i.name} ${i.system?.material || ""}`)) tier = tier === "heavy" ? "medium" : tier === "medium" ? "light" : tier;
    if (rank[tier] > rank[armor]) armor = tier;
  }
  const load = String(system?.attributes?.encumbrance?.speedTier || "light");
  const encumbered = ["medium", "heavy", "overload"].includes(load);
  return { armor, shield, light: rank[armor] <= 1, encumbered, unarmored: armor === "none" && !shield };
}

export function classBuff(actor, key) {
  for (const i of actor?.items || []) {
    if (i?.type === "buff" && i.flags?.["cts-dnd-35"]?.classFeature === key && on(i.system?.active)) return i;
  }
  return null;
}

function hasOwnChanges(item) {
  return changeList(item?.system?.changes).length > 0 && normalizeItemChanges(item.system.changes).length > 0;
}

export function performSkill(system) {
  let best = { key: "prf", ranks: 0, total: n(system?.skills?.prf?.total) };
  for (const [key, s] of Object.entries(system?.skills || {})) {
    if (key !== "prf" && !key.startsWith("prf--")) continue;
    const ranks = Math.floor(Number(s?.ranks) || 0);
    if (ranks > best.ranks || (ranks === best.ranks && n(s?.total) > best.total)) best = { key, ranks, total: n(s?.total) };
  }
  return best;
}

function featCount(items, rx) {
  let c = 0;
  for (const i of items) if (i?.type === "feat" && rx.test(String(i.name || "").trim())) c++;
  return c;
}

/**
 * Everything the class rules need to know about an actor.
 * `has(key)` and `lvl(classKey)` work for core classes and for named features.
 */
export function classProfile(actor, system = actor?.system || {}) {
  const items = [...(actor?.items || [])];
  const state = system.rules?.classes || {};
  const levels = {};
  const ids = {};
  const named = {};
  const classes = [];
  let total = 0;
  let baked = false;

  for (const i of items) {
    if (i?.type !== "class") continue;
    const level = pos(i.system?.level);
    if (!level) continue;
    total += level;
    const key = coreClassKey(i.name);
    const variant = on(i.system?.isVariant) || /variant/i.test(String(i.system?.classType || ""));
    const row = { item: i, id: i.id ?? i._id ?? "", name: String(i.name || ""), level, key: variant ? "" : key, table: null };
    classes.push(row);
    if (row.key) {
      levels[row.key] = (levels[row.key] || 0) + level;
      ids[row.key] ??= row.id;
    }
  }
  if (!classes.length && actor?.type === "npc") {
    const m = /(\d+)(?:st|nd|rd|th)[- ]level\s+([a-z]+)/i.exec(String(actor.name || ""));
    const key = m && coreClassKey(m[2]);
    if (key) {
      levels[key] = pos(m[1]);
      baked = true;
    }
  }
  const fallbackLevel = total || actorHitDice({ type: actor?.type, items, system }) || 1;

  const note = (name, item, owner) => {
    const key = namedKey(name);
    if (!NAMED[key]) return;
    const [cls, min] = NAMED[key];
    const entry = (named[key] ??= { key, cls, level: 0, uses: 0, bonus: 0, items: [], names: [], ownerId: "", custom: false });
    const lvl = Math.max(min, owner?.level || fallbackLevel);
    entry.level = Math.max(entry.level, lvl);
    entry.uses = Math.max(entry.uses, usesIn(name));
    entry.bonus = Math.max(entry.bonus, plusIn(name));
    entry.names.push(String(name));
    if (owner && !entry.ownerId) entry.ownerId = owner.id;
    if (item) {
      entry.items.push(item);
      if (hasOwnChanges(item)) entry.custom = true;
    }
  };

  const byName = new Map(classes.map((c) => [c.name.toLowerCase(), c]));
  const dodge = [];
  let trapSense = 0;
  let evasion = false;
  let improvedEvasion = false;
  let itemDodge = false;
  let itemImprovedDodge = false;
  const itemTrap = {};

  const scanTrait = (name, owner, fromItem) => {
    const s = String(name || "").toLowerCase().trim();
    if (/enabler|aura|grant/.test(s)) return;
    if (/^(?:improved|greater) evasion\b|^evasion,? improved/.test(s)) improvedEvasion = evasion = true;
    else if (/^(?:[a-z ]+ )?evasion\b/.test(s) && !/no evasion/.test(s)) evasion = true;
    else if (/^(?:improved|greater) uncanny dodge\b|^uncanny dodge,? improved/.test(s)) {
      if (owner) { owner.dodge = true; owner.improved = true; } else itemImprovedDodge = itemDodge = true;
    } else if (/^uncanny dodge\b/.test(s)) {
      if (owner) owner.dodge = true; else itemDodge = true;
    } else if (/^trap sense\b/.test(s)) {
      const v = plusIn(s) || 1;
      if (owner && !fromItem) owner.trap = Math.max(owner.trap || 0, v);
      else {
        const k = owner?.name || "_";
        itemTrap[k] = Math.max(itemTrap[k] || 0, v);
      }
    }
  };

  for (const c of classes) {
    if (c.key === "barbarian") Object.assign(c, { dodge: c.level >= 2, improved: c.level >= 5, trap: trapSenseFor(c.level) });
    else if (c.key === "rogue") Object.assign(c, { dodge: c.level >= 4, improved: c.level >= 8, trap: trapSenseFor(c.level) });
    if (c.key === "rogue" && c.level >= 2) evasion = true;
    if (c.key === "ranger" && c.level >= 9) evasion = true;
    if (c.key === "monk" && c.level >= 2) evasion = true;
    if (c.key === "monk" && c.level >= 9) improvedEvasion = true;
    if (c.key) continue;
    c.table = classTable(c.item);
    for (const g of c.table) {
      if (g.level > c.level) continue;
      scanTrait(g.name, c, false);
      note(g.name, null, c);
    }
  }
  if (baked) {
    const b = levels.barbarian || 0;
    const r = levels.rogue || 0;
    if (b >= 2) dodge.push({ level: b, improved: b >= 5 });
    if (r >= 4) dodge.push({ level: r, improved: r >= 8 });
    trapSense += trapSenseFor(b) + trapSenseFor(r);
    if (r >= 2 || (levels.monk || 0) >= 2 || (levels.ranger || 0) >= 9) evasion = true;
    if ((levels.monk || 0) >= 9) improvedEvasion = true;
  }

  for (const i of items) {
    if (i?.type !== "feature" && i?.type !== "feat") continue;
    if (i.flags?.["cts-dnd-35"]?.wildShape) continue;
    const name = String(i.name || "");
    if (i.type === "feat") {
      if (/^mighty rage$/i.test(name.trim())) note(name, i, null);
      continue;
    }
    if (featureIsToggleable(i) && !featureIsOn(i) && !/rage/i.test(name)) continue;
    if (/^special (qualities|abilities|attacks)$/i.test(name.trim())) {
      if (!baked) for (const part of plain(i.system?.description).split(/[,;]/)) {
        if (/^\s*(improved )?(evasion|uncanny dodge)\s*(\(ex\))?\s*$/i.test(part)) scanTrait(part, null, true);
      }
      continue;
    }
    const src = String(i.system?.classSource || i.system?.source || "").trim().toLowerCase();
    const owner = byName.get(src) || null;
    scanTrait(name, owner, true);
    note(name, i, owner);
  }

  for (const c of classes) {
    if (c.dodge) dodge.push({ level: c.level, improved: Boolean(c.improved) });
    trapSense += Math.max(c.trap || 0, itemTrap[c.name] || 0);
  }
  trapSense += Math.max(0, (itemTrap._ || 0) - trapSense);
  const known = findUncannyDodge({ items, system });
  const anyDodge = dodge.length > 0 || itemDodge || known.uncannyDodge;

  const specials = Array.isArray(state.rogueSpecials) ? state.rogueSpecials : [];
  const rogueHas = (key) => {
    const def = ROGUE_SPECIALS.find((s) => s.key === key);
    return specials.includes(key) || Boolean(named[def.name.toLowerCase()]);
  };
  if (rogueHas("improvedEvasion")) improvedEvasion = evasion = true;

  /** Effective level for a class group, counting named features from elsewhere. */
  const group = {};
  for (const key of CORE_CLASSES) group[key] = levels[key] || 0;
  const groupId = { ...ids };
  for (const e of Object.values(named)) {
    if (levels[e.cls]) continue;
    // Shared features belong to whichever core class already grants them.
    if ((e.key === "animal companion" || e.key === "wild empathy" || e.key === "woodland stride") && levels.ranger) continue;
    if ((e.key === "turn undead" || e.key === "turn or rebuke undead") && levels.paladin) continue;
    if (e.key === "summon familiar" && levels.sorcerer) continue;
    if (e.key === "elemental" && !/wild shape|elemental wild/i.test(e.names.join(" "))) continue;
    if (e.key === "detect evil" || (e.key === "remove disease" && !e.ownerId && !e.uses)) continue;
    group[e.cls] = Math.max(group[e.cls], e.level);
    if (!groupId[e.cls] && e.ownerId) groupId[e.cls] = e.ownerId;
  }

  /** Level at which a feature operates, or 0. `at` is the core class level that grants it. */
  const feat = (cls, key, at) => {
    const core = levels[cls] || 0;
    if (core >= at) return core;
    const e = named[key];
    if (!e || core) return 0;
    if (e.cls !== cls) return 0;
    return e.level;
  };
  const custom = (key) => Boolean(named[key]?.custom);

  return {
    items, state, levels, ids: groupId, group, named, classes, total, baked, feat, custom, rogueHas, specials,
    traits: {
      evasion, improvedEvasion,
      uncannyDodge: anyDodge,
      improvedUncannyDodge: dodge.length > 1 || dodge.some((d) => d.improved) || itemImprovedDodge || known.improvedUncannyDodge,
      uncannyDodgeLevel: anyDodge ? Math.max(dodge.reduce((s, d) => s + d.level, 0), known.uncannyDodgeLevel) || fallbackLevel : 0,
      trapSense,
    },
  };
}

const pool = (actor, key, max) => {
  const spent = usesSpent(actor, key);
  return { key, max, spent, left: Math.max(0, max - spent) };
};
const weekly = (system, key, max) => {
  const spent = weeklySpent(system, key);
  return { key, max, spent, left: Math.max(0, max - spent), weekly: true };
};

/** Fully resolved feature set, using prepared ability modifiers. */
export function classFeatures(actor, system = actor?.system || {}, p = classProfile(actor, system)) {
  const { levels, named, state, feat, items } = p;
  const mod = (k) => n(system.abilities?.[k]?.mod);
  const out = { profile: p, armor: armorState(items, system) };
  const any = Object.keys(levels).length || Object.keys(named).length || p.traits.evasion || p.traits.uncannyDodge || p.traits.trapSense;
  out.leadership = featCount(items, /^(epic )?leadership$/i) > 0;
  if (!any && !out.leadership) return out;

  // Barbarian
  const rageLvl = feat("barbarian", "rage", 1) || (levels.barbarian ? 0 : Math.max(named["greater rage"]?.level || 0, 0));
  if (rageLvl) {
    const r = rageProfile(rageLvl, { greater: !!named["greater rage"], mighty: !!named["mighty rage"], tireless: !!named["tireless rage"], indomitable: !!named["indomitable will"] });
    if (!levels.barbarian && named.rage?.uses) r.uses = named.rage.uses;
    r.uses += 2 * featCount(items, /^extra rage$/i);
    const toggle = (named.rage?.items || []).find((i) => featureIsToggleable(i));
    const buff = classBuff(actor, "rage");
    out.rage = { ...r, level: rageLvl, pool: pool(actor, "rage", r.uses), active: Boolean(buff) || Boolean(toggle && featureIsOn(toggle)), buff, toggle: toggle || null, custom: p.custom("rage") };
  }

  // Bard
  const bardLvl = p.group.bard;
  if (bardLvl) {
    const music = feat("bard", "bardic music", 1);
    const songs = BARDIC_SONGS.filter((s) => {
      if (music >= s.level) return true;
      const k = s.name.toLowerCase();
      return !levels.bard && (named[k] || (s.key === "suggestion" && named["inspire competence"]));
    });
    let courage = inspireCourageBonus(bardLvl);
    if (!levels.bard && named["inspire courage"]?.bonus) courage = named["inspire courage"].bonus;
    out.bard = {
      level: bardLvl, songs, courage, perform: performSkill(system),
      pool: pool(actor, "bardicMusic", songs.length ? bardLvl + 4 * featCount(items, /^extra music$/i) : 0),
      knowledge: feat("bard", "bardic knowledge", 1) ? bardLvl + mod("int") : null,
      dc: classDc(bardLvl, mod("cha")),
      active: state.song?.key ? state.song : null,
    };
  }

  // Cleric turning
  const turnNamed = !levels.cleric && !levels.paladin ? (named["turn or rebuke undead"] || named["turn undead"]) : null;
  const improvedTurning = featCount(items, /^improved turning$/i);
  const align = creatureTags({ system });
  out.turning = {
    namedLevel: turnNamed ? turnNamed.level : 0,
    bonusLevel: improvedTurning ? 1 : 0,
    checkBonus: mod("cha") + ((Number(system.skills?.kre?.ranks) || 0) >= 5 ? 2 : 0),
    rebuke: state.turnMode ? state.turnMode === "rebuke" : align.includes("evil") && !levels.paladin,
  };

  // Druid and ranger
  const druid = levels.druid || 0;
  const ranger = levels.ranger || 0;
  const compNamed = !druid && !ranger ? named["animal companion"]?.level || 0 : 0;
  out.companionLevel = druid + (ranger >= 4 ? Math.floor(ranger / 2) : 0) + compNamed;
  const empathy = druid + ranger || named["wild empathy"]?.level || 0;
  out.wildEmpathy = empathy ? empathy + mod("cha") : null;
  out.natureSense = Boolean(feat("druid", "nature sense", 1));
  out.woodlandStride = Boolean(feat("druid", "woodland stride", 2) || ranger >= 7);
  out.resistLure = Boolean(feat("druid", "resist nature's lure", 4));
  out.thousandFaces = feat("druid", "a thousand faces", 13);
  let wsLvl = feat("druid", "wild shape", 5) || (!druid && p.group.druid ? named.elemental?.level || 0 : 0);
  if (wsLvl) {
    const w = wildShapeProfile(wsLvl);
    if (!druid && named["wild shape"]?.uses) w.uses = named["wild shape"].uses;
    if (system.attributes?.traits?.extraWildShape) w.uses += 1;
    out.wildShape = { ...w, level: wsLvl, pool: pool(actor, "wildShape", w.uses), elementalPool: pool(actor, "wildShapeElemental", w.elementalUses), form: state.wildShape?.name ? state.wildShape : null };
  }

  // Monk
  const imm = {};
  if (feat("druid", "venom immunity", 9) || feat("monk", "diamond body", 11)) imm.poison = true;
  if (feat("monk", "purity of body", 5) || feat("paladin", "divine health", 3)) imm.disease = true;
  if (feat("paladin", "aura of courage", 3)) imm.fear = true;
  out.immunities = imm;

  if (p.group.monk) {
    let ki = kiStrike(levels.monk || 0);
    if (!levels.monk && named["ki strike"]) {
      const text = named["ki strike"].names.join(" ").toLowerCase();
      const listed = ["magic", "lawful", "adamantine"].filter((k) => text.includes(k));
      ki = listed.length ? kiStrike({ magic: 4, lawful: 10, adamantine: 16 }[listed.at(-1)]) : kiStrike(named["ki strike"].level);
    }
    const whole = feat("monk", "wholeness of body", 7);
    const palm = feat("monk", "quivering palm", 15);
    const empty = feat("monk", "empty body", 19);
    let fall = slowFallFeet(levels.monk || 0);
    if (!levels.monk && named["slow fall"]) {
      const text = named["slow fall"].names.join(" ");
      const feet = [...text.matchAll(/(\d+)\s*(?:ft|feet)/gi)].map((m) => pos(m[1]));
      fall = /any distance/i.test(text) ? Infinity : feet.length ? Math.max(...feet) : slowFallFeet(named["slow fall"].level);
    }
    const soul = feat("monk", "diamond soul", 13);
    const step = feat("monk", "abundant step", 12);
    out.monk = {
      level: p.group.monk, ki, slowFall: fall, stillMind: Boolean(feat("monk", "still mind", 3)),
      wholeness: whole ? pool(actor, "wholeness", whole * 2) : null,
      sr: soul ? soul + 10 : 0,
      step: step ? { ...pool(actor, "abundantStep", 1), cl: Math.floor(step / 2) } : null,
      palm: palm ? { ...weekly(system, "quiveringPalm", 1), dc: classDc(palm, mod("wis")), level: palm, target: state.palm?.uuid ? state.palm : null } : null,
      empty: empty ? { ...pool(actor, "emptyBody", empty), active: Boolean(classBuff(actor, "emptyBody")) } : null,
      perfectSelf: (levels.monk || 0) >= 20,
    };
  }

  // Paladin
  if (p.group.paladin) {
    const smite = feat("paladin", "smite evil", 1);
    const loh = feat("paladin", "lay on hands", 2);
    const cure = feat("paladin", "remove disease", 6);
    const smiteMax = smite ? ((!levels.paladin && named["smite evil"]?.uses) || smiteUses(smite)) + 2 * featCount(items, /^extra smiting$/i) : 0;
    out.paladin = {
      level: p.group.paladin,
      smite: smite ? { ...pool(actor, "smite", smiteMax), attack: pos(mod("cha")), damage: smite * (1 + featCount(items, /^great smiting$/i)), armed: on(state.smiteArmed) } : null,
      layOnHands: loh ? pool(actor, "layOnHands", layOnHandsPool(loh, mod("cha"))) : null,
      aura: Boolean(feat("paladin", "aura of courage", 3)),
      detectEvil: Boolean(feat("paladin", "detect evil", 1)),
      removeDisease: cure ? { ...weekly(system, "removeDisease", (!levels.paladin && named["remove disease"]?.uses) || removeDiseaseUses(cure)), level: cure } : null,
      mountLevel: feat("paladin", "special mount", 5),
      mountPool: pool(actor, "callMount", 1),
    };
  }

  // Ranger
  if (p.group.ranger) {
    const feLvl = feat("ranger", "favored enemy", 1);
    const styleLvl = feat("ranger", "combat style", 2) || (ranger ? 0 : Math.max(named["improved combat style"]?.level || 0, named["combat style mastery"]?.level || 0));
    let enemies = (Array.isArray(state.favoredEnemies) ? state.favoredEnemies : [])
      .map((e) => ({ def: parseFavoredEnemy(e?.key), bonus: pos(e?.bonus) || 2 })).filter((e) => e.def);
    if (!enemies.length && named["favored enemy"]) {
      for (const i of named["favored enemy"].items) {
        const def = parseFavoredEnemy(i.system?.selection) || parseFavoredEnemy(String(i.name).replace(/^.*favou?red enem(y|ies)/i, ""));
        if (def && !enemies.some((e) => e.def.key === def.key)) enemies.push({ def, bonus: plusIn(i.name) || 2 });
      }
    }
    const extra = featCount(items, /^improved favored enemy$/i);
    enemies = enemies.map((e) => ({ ...e.def, bonus: e.bonus + extra, base: e.bonus }));
    const slots = ranger ? favoredEnemyCount(ranger) : feLvl ? Math.max(1, named["favored enemy"].names.length) : 0;
    let style = state.combatStyle || "";
    if (!style) {
      for (const i of named["combat style"]?.items || []) style ||= parseCombatStyle(i.system?.selection) || parseCombatStyle(i.name);
    }
    out.ranger = {
      level: p.group.ranger, enemies, slots, budget: slots ? 2 + (slots - 1) * 4 : 0,
      spent: enemies.reduce((s, e) => s + e.base, 0),
      styleLevel: styleLvl, style, styleFeats: combatStyleFeats(style, styleLvl), styleActive: out.armor.light,
      focus: state.favoredFocus || "",
      endurance: ranger >= 3, swiftTracker: Boolean(feat("ranger", "swift tracker", 8)),
    };
  }

  // Rogue
  if (p.group.rogue) {
    out.rogue = {
      level: p.group.rogue, slots: rogueSpecialCount(levels.rogue || 0), chosen: p.specials,
      has: Object.fromEntries(ROGUE_SPECIALS.map((s) => [s.key, p.rogueHas(s.key)])),
      defensiveRoll: pool(actor, "defensiveRoll", 1),
      mastery: Array.isArray(state.skillMastery) ? state.skillMastery : [],
      masteryCount: Math.max(0, 3 + mod("int")) * Math.max(1, p.specials.filter((s) => s === "skillMastery").length),
    };
  }

  // Familiar
  const arcane = (levels.wizard || 0) + (levels.sorcerer || 0);
  out.familiarLevel = arcane || named["summon familiar"]?.level || 0;
  out.improvedFamiliar = featCount(items, /^improved familiar$/i) > 0;
  return out;
}
