/**
 * Monster advancement by Hit Dice (3.5e Monster Manual rules).
 */

import { creatureTypeKey } from "./monster-defenses.mjs";
import { hitDiceIn, modOf, monsterProfile, sizeKeyIn } from "./monster-profile.mjs";
import { plainText } from "./monster-text.mjs";
import { actorHitDice } from "./rules-shared.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeReachFt } from "./size-rules.mjs";

const n = (v) => Math.trunc(Number(v) || 0);

// die, BAB rate, good saves, skill points, HD per +1 CR
const T = (die, bab, good, skills, perCr) => ({ die, bab, good, skills, perCr });
export const TYPE_PROGRESSION = {
  aberration: T(8, 0.75, ["will"], 2, 4),
  animal: T(8, 0.75, ["fort", "ref"], 2, 4),
  construct: T(10, 0.75, [], 2, 4),
  dragon: T(12, 1, ["fort", "ref", "will"], 6, 4),
  elemental: T(8, 0.75, [], 2, 4),
  fey: T(6, 0.5, ["ref", "will"], 6, 4),
  giant: T(8, 0.75, ["fort"], 2, 4),
  humanoid: T(8, 0.75, [], 2, 4),
  "magical beast": T(10, 1, ["fort", "ref"], 2, 2),
  "monstrous humanoid": T(8, 1, ["ref", "will"], 2, 4),
  ooze: T(10, 0.75, [], 2, 4),
  outsider: T(8, 1, ["fort", "ref", "will"], 8, 2),
  plant: T(8, 0.75, ["fort"], 2, 4),
  undead: T(12, 0.5, ["will"], 4, 4),
  deathless: T(12, 0.5, ["will"], 4, 4),
  vermin: T(8, 0.75, ["fort"], 2, 4),
};

// Changes when growing into the size at this index.
const GROWTH = [
  [0, 0, 0, 0], [2, -2, 0, 0], [2, -2, 0, 0], [4, -2, 0, 0], [4, -2, 2, 0],
  [8, -2, 4, 2], [8, -2, 4, 3], [8, 0, 4, 4], [8, 0, 4, 5], [8, 0, 4, 5],
];
const CONSTRUCT_HP = [0, 0, 0, 10, 20, 30, 40, 60, 80, 120];

export const babFor = (rate, hd) => Math.floor(Math.min(hd, 20) * rate) + Math.floor(Math.max(0, hd - 20) / 2);
export const saveFor = (good, hd) => (good ? 2 + Math.floor(Math.min(hd, 20) / 2) : Math.floor(Math.min(hd, 20) / 3)) + Math.floor(Math.max(0, hd - 20) / 2);

/** "7-12 HD (Large); 13-18 HD (Huge)" -> [{ min, max, size }] */
export function parseAdvancement(text) {
  const t = plainText(text);
  const ranges = [];
  for (const m of t.matchAll(/(\d+)\s*(?:(?:-|to)\s*(\d+)|(\+)\s*(?:or more)?)?\s*(?:HD|Hit Dice)?\s*\(?\s*((?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\+?)/gi)) {
    const min = Number(m[1]);
    ranges.push({ min, max: m[2] ? Number(m[2]) : m[3] ? Infinity : min, size: sizeKeyIn(m[4]) });
  }
  return { ranges, byClass: /character class|as character/i.test(t), max: ranges.length ? Math.max(...ranges.map((r) => r.max)) : 0 };
}

export function sizeAtHd(adv, hd, fallback) {
  let size = fallback;
  for (const r of adv.ranges) if (hd >= r.min && getSizeIndex(r.size) > getSizeIndex(size)) size = r.size;
  return size;
}

export function crValue(cr) {
  const m = String(cr ?? "").match(/(\d+)(?:\/(\d+))?/);
  return m ? Number(m[1]) / Number(m[2] || 1) : 0;
}
export function crText(v) {
  if (v >= 1) return String(Math.floor(v));
  for (const [f, s] of [[0.5, "1/2"], [0.33, "1/3"], [0.25, "1/4"], [0.16, "1/6"], [0.12, "1/8"]]) if (v >= f - 0.01) return s;
  return "1/10";
}
export function advancedCr(cr, added, sizeSteps, type) {
  const per = (TYPE_PROGRESSION[type] || TYPE_PROGRESSION.aberration).perCr;
  const gain = Math.floor(added / per) + sizeSteps;
  const base = crValue(cr);
  if (!gain) return crText(base);
  if (base >= 1) return crText(base + gain);
  let v = base || 0.5;
  for (let i = 0; i < gain; i++) v = v >= 1 ? v + 1 : Math.min(1, v * 2);
  return crText(v);
}

function goodSaves(type, subtype, hd, bases) {
  const prog = TYPE_PROGRESSION[type] || TYPE_PROGRESSION.aberration;
  if (prog.good.length || type === "construct" || type === "ooze") return prog.good;
  if (type === "elemental") {
    if (/air|fire/i.test(subtype)) return ["ref"];
    if (/earth|water/i.test(subtype)) return ["fort"];
  }
  const gap = (k) => Math.abs(n(bases[k]) - saveFor(true, hd));
  return [["fort", "ref", "will"].sort((a, b) => gap(a) - gap(b))[0]];
}

/** Current advancement inputs for an actor. */
export function advancementState(actor) {
  const sys = actor.system || {};
  const src = actor._source?.system || sys;
  const profile = monsterProfile(actor, sys);
  const rules = src.rules?.monsters || {};
  const formula = String(src.attributes?.hp?.formula || src.details?.hitDice || "");
  const parsed = hitDiceIn(formula);
  const hd = n(rules.advHd) || parsed.hd || profile.printed.hd || actorHitDice(actor) || 1;
  const type = creatureTypeKey(src.details?.creatureType || src.traits?.type) || profile.type || "";
  const prog = TYPE_PROGRESSION[type] || TYPE_PROGRESSION.aberration;
  const bases = {};
  for (const k of ["fort", "ref", "will"]) bases[k] = n(src.attributes?.savingThrows?.[k]?.base);
  const scores = {};
  for (const k of ["str", "dex", "con", "int", "wis", "cha"]) scores[k] = n(src.abilities?.[k]?.value ?? 10);
  return {
    src, rules, profile, hd, type, prog, formula, bases, scores,
    die: parsed.die || profile.printed.die || prog.die,
    size: src.traits?.size || "med",
    adv: parseAdvancement(profile.advancement),
    good: goodSaves(type, src.details?.creatureSubtype || src.traits?.subtype || "", hd, bases),
    cr: String(src.details?.cr ?? profile.printed.cr ?? "0"),
    noCon: type === "undead" || type === "construct" || type === "deathless" || profile.printed.none.includes("con"),
    mindless: profile.printed.none.includes("int"),
  };
}

/**
 * Plan adding Hit Dice.
 * opts: { add, size, ability, hpRoll } where hpRoll is the summed dice for the new HD (average when omitted).
 */
export function planAdvancement(actor, { add = 1, size = "", ability = "", hpRoll = null } = {}) {
  const s = advancementState(actor);
  add = Math.max(1, n(add));
  const hd = s.hd + add;
  const newSize = size || sizeAtHd(s.adv, hd, s.size);
  const from = getSizeIndex(s.size);
  const to = getSizeIndex(newSize);
  const steps = Math.max(0, to - from);
  const scores = { ...s.scores };
  let natural = 0;
  for (let i = from + 1; i <= to; i++) {
    const g = GROWTH[Math.min(i, GROWTH.length - 1)];
    scores.str += g[0];
    scores.dex = Math.max(1, scores.dex + g[1]);
    if (!s.noCon) scores.con += g[2];
    natural += g[3];
  }
  const bumps = Math.floor(hd / 4) - Math.floor(s.hd / 4);
  if (bumps && scores[ability] != null && !(ability === "con" && s.noCon)) scores[ability] += bumps;

  const oldCon = s.noCon ? 0 : modOf(s.scores.con);
  const con = s.noCon ? 0 : modOf(scores.con);
  const dice = hpRoll ?? Math.floor(add * (s.die + 1) / 2);
  let hp = Math.max(add, dice + con * add) + (con - oldCon) * s.hd;
  if (s.type === "construct" && steps) hp += CONSTRUCT_HP[Math.min(to, 9)] - CONSTRUCT_HP[Math.min(from, 9)];

  const bab = babFor(s.prog.bab, hd) - babFor(s.prog.bab, s.hd);
  const saves = {};
  for (const k of ["fort", "ref", "will"]) saves[k] = saveFor(s.good.includes(k), hd) - saveFor(s.good.includes(k), s.hd);

  // CR accrues over all advancement since the printed stat block.
  const origin = s.rules.origin?.hd ? s.rules.origin : { hd: s.hd, cr: s.cr, size: s.size };
  const cr = advancedCr(origin.cr, hd - origin.hd, Math.max(0, to - getSizeIndex(origin.size)), s.type);
  const feats = s.mindless ? 0 : Math.floor(hd / 3) - Math.floor(s.hd / 3);
  const skills = s.mindless ? 0 : Math.max(1, s.prog.skills + modOf(scores.int)) * add;

  const at = s.src.attributes || {};
  const patch = {
    "system.attributes.hp.max": n(at.hp?.max) + hp,
    "system.attributes.hp.value": n(at.hp?.value) + hp,
    "system.rules.monsters.advHd": hd,
    "system.rules.monsters.advBab": n(s.rules.advBab) + bab,
    "system.rules.monsters.origin": origin,
    "system.details.cr": cr,
  };
  const flat = con * hd - oldCon * s.hd;
  const m = s.formula.match(/^(\d+)d(\d+)([+-]\d+)?$/);
  if (m) {
    const total = n(m[3]) + flat;
    patch["system.attributes.hp.formula"] = `${n(m[1]) + add}d${m[2]}${total ? (total > 0 ? "+" : "") + total : ""}`;
  } else if (!s.formula) patch["system.attributes.hp.formula"] = `${hd}d${s.die}`;
  else patch["system.attributes.hp.formula"] = `${s.formula}+${add}d${s.die}${flat ? (flat > 0 ? "+" : "") + flat : ""}`;
  for (const k of ["fort", "ref", "will"]) if (saves[k]) patch[`system.attributes.savingThrows.${k}.base`] = s.bases[k] + saves[k];
  for (const k of Object.keys(scores)) if (scores[k] !== s.scores[k]) patch[`system.abilities.${k}.value`] = scores[k];
  if (steps) {
    patch["system.traits.size"] = getSizeKey(to);
    if (natural) patch["system.attributes.ac.naturalArmor"] = n(at.ac?.naturalArmor) + natural;
    const reach = n(s.src.traits?.reachOverride);
    if (reach) patch["system.traits.reachOverride"] = reach + Math.max(0, getSizeReachFt(newSize) - getSizeReachFt(s.size));
  }
  if (n(at.sr?.value) && /spell resistance (?:equal to|of)?\s*\d+\s*\+\s*(?:the )?(?:creature's )?(?:HD|Hit Dice)/i.test(s.profile.abilities.map((a) => a.text).join(" "))) {
    patch["system.attributes.sr.value"] = n(at.sr.value) + add;
  }

  const reminders = [];
  if (skills) reminders.push(`Spend ${skills} skill point${skills > 1 ? "s" : ""} (maximum ${hd + 3} ranks per skill).`);
  if (feats) reminders.push(`Choose ${feats} new feat${feats > 1 ? "s" : ""}.`);
  if (bumps && !ability) reminders.push(`Raise an ability score by ${bumps}.`);
  if (s.adv.max && hd > s.adv.max) reminders.push(`This is beyond the listed limit of ${s.adv.max} HD.`);
  if (s.adv.byClass) reminders.push("This creature normally advances by character class.");
  return { from: s.hd, hd, add, die: s.die, hp, bab, saves, size: steps ? getSizeKey(to) : s.size, sizeLabel: getSizeLabel(steps ? getSizeKey(to) : s.size), steps, natural, scores, before: s.scores, cr, oldCr: s.cr, feats, skills, bumps, reminders, patch };
}

/** Earlier values of the fields a patch changes, as [{ k, v }]. */
export function undoFor(actor, patch) {
  const root = actor._source || actor;
  return Object.entries(patch).map(([k, next]) => {
    const v = k.split(".").reduce((o, p) => o?.[p], root);
    if (v !== undefined) return { k, v: structuredClone(v) };
    return { k, v: k.endsWith("reachOverride") ? null : typeof next === "number" ? 0 : typeof next === "object" ? {} : "" };
  });
}
export const undoPatch = (rows) => Object.fromEntries((rows || []).map((r) => [r.k, r.v]));
