/**
 * Parse monster attack lines ("2 claws +9 melee (1d6+6) and bite +4 melee (1d8+3)")
 * and build weapon items that remember the printed numbers.
 */

import { getSizeIndex, getSizeMods } from "./size-rules.mjs";
import { isBlank, plainText, splitTop } from "./monster-text.mjs";

const ENERGY = ["fire", "cold", "acid", "electricity", "sonic", "force", "negative energy", "positive energy", "divine", "unholy", "holy", "vile"];
const ENERGY_RE = ENERGY.join("|");
const ABILITY_WORDS = { str: "str", strength: "str", dex: "dex", dexterity: "dex", con: "con", constitution: "con", int: "int", intelligence: "int", wis: "wis", wisdom: "wis", cha: "cha", charisma: "cha" };
export const ABILITY_RE = "strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha";
export const abilityKey = (w) => ABILITY_WORDS[String(w || "").toLowerCase()] || "";

const MANUFACTURED = /sword|\baxe|axe\b|axes\b|hammer|\bmace|\bspear|spear\b|dagger|\bbow\b|bow\b|bows\b|javelin|club\b|clubs\b|staff\b|staves|scimitar|falchion|glaive|halberd|trident|rapier|flail|morningstar|\bpick\b|picks\b|scythe|sickle|kukri|sling|\bdarts?\b|shuriken|\bnet\b|lance\b|ranseur|guisarme|kama\b|nunchaku|siangham|\bsai\b|katana|wakizashi|naginata|tetsubo|no-dachi|nodachi|bola|blowgun|harpoon|pistol|musket|rifle|grenade|alchemist|flask|knife|knives|maul\b|sap\b|gauntlet|shield|urgrosh|chakram|bolts?\b|arrows?\b|weapon|by weapon|masterwork|\bmwk?\b|^\+\d|\s\+\d|pike\b|polearm|cutlass|sabre|saber|cudgel|bludgeon\b|dirk|cleaver|hatchet|mattock|shovel|torch|pitchfork|fork\b|lasso|garrote|spiked chain|whip\b|whips\b|quarterstaff|unarmed|fist|punch|flurry|rocks?\b|boulders?\b|stones?\b|thrown|tanglefoot|thunderstone|holy water|acid flask|chain\b|chains\b|rope\b|khopesh|greatsword|tonfa|lajatang|kusari|shikomi|shaken\b|fukimi|lau jat|warblade|double axe|blade\b|blades\b|flindbar|gythka|chatkcha|nagamaki|bracer|\bsaw\b/i;
const NATURAL_OVERRIDE = /coil whip|tail (?:blade|whip|spike|slap|slam|lash|sting|sweep)|sonic lance|head spike|tongue|tentacle|\bwing|natural|spinning blade|tail|bone (?:blade|spike|claw)|claw|bite|horn|slam|\bsting|gore|touch|ray\b|rays\b|spit|swarm|hoof|hooves|talon|pincer|tendril|pseudopod|rake|butt|stamp|stomp|kick|crush|tusk|beak|mandible|antler|quill|spine|thorn|strand|web\b|breath|constrict|engulf|trample|proboscis|snakes?\b|\barms?\b|\blegs?\b|antenna|forelimb|\blimb|\bram\b|shock\b|maw|jaws?\b|fangs?\b|appendage|lash|barb|feeler|vine|root|branch|needle|spine|spike/i;

export function isNaturalAttackName(name) {
  const n = String(name || "").trim();
  if (!n) return true;
  if (/(?:^|\s)\+\d|masterwork|\bmwk?\b|throwing axe|claw bracer/i.test(n)) return false;
  if (NATURAL_OVERRIDE.test(n) && !/spiked chain|sword|bow\b|armor|shield/i.test(n)) return true;
  return !MANUFACTURED.test(n);
}

export function singularAttack(name, quantity = 1) {
  let n = String(name || "").trim();
  n = n.replace(/\bhooves\b/i, "hoof").replace(/\btouches\b/i, "touch").replace(/\bantennae\b/i, "antenna")
    .replace(/\b(crush|lash|slash|smash|branch|staves)es\b/i, "$1").replace(/\bstaves\b/i, "staff").replace(/\bknives\b/i, "knife");
  if (quantity > 1 || /^(bites|claws|slams|tentacles|wings|pincers|gores|stings|rakes|tendrils|pseudopods|horns|tusks|quills|spines|stamps|kicks|butts|eye rays|rays)$/i.test(n)) {
    n = n.replace(/([a-z]{2,}?)(ies|s)\b(?=$| of )/i, (m, stem, end) => (/(?:s|u)$/i.test(stem) && end === "s" ? m : end === "ies" ? `${stem}y` : stem));
  }
  return n;
}

export const titleCase = (s) => String(s || "").trim().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/ (Of|The|And|With) /g, (m) => m.toLowerCase());

export function naturalDamageType(name) {
  const n = String(name || "").toLowerCase();
  if (/claw|talon|rake|blade|scythe/.test(n)) return "slashing";
  if (/bite|gore|sting|horn|tusk|spike|quill|spine|thorn|beak|fang|barb|needle|proboscis|jaw|maw|mandible/.test(n)) return "piercing";
  if (/touch|ray|spit|breath|web|swarm|bolt|blast/.test(n)) return "";
  return "bludgeoning";
}

const clean = (f) => String(f || "").replace(/\s+/g, "").toLowerCase();

/** Split "2d6+4-1" into dice and flat bonus. */
export function splitFormula(formula) {
  const f = clean(formula).replace(/\+-/g, "-");
  const m = f.match(/^(\d+d\d+)?((?:[+-]?\d+)*)$/);
  if (!m || !f) return null;
  let bonus = 0;
  for (const x of m[2].matchAll(/([+-]?)(\d+)/g)) bonus += (x[1] === "-" ? -1 : 1) * Number(x[2]);
  return { dice: m[1] || "", bonus };
}
export function joinFormula(dice, bonus) {
  if (!dice) return String(bonus);
  return bonus ? `${dice}${bonus > 0 ? "+" : ""}${bonus}` : dice;
}

function energyIn(text) {
  const t = String(text || "").toLowerCase();
  for (const e of ENERGY) if (new RegExp(`\\b${e}\\b`).test(t)) return e;
  if (/\blightning\b/.test(t)) return "electricity";
  if (/\bfrost\b/.test(t)) return "cold";
  return "";
}

const ABILITY_DMG = new RegExp(`^(?:(\\d+d\\d+(?:\\s*[+-]\\s*\\d+)?|\\d+)\\s*(?:points?\\s*(?:of\\s*)?)?)?(?:temporary\\s+|permanent\\s+)?(${ABILITY_RE})\\b\\.?\\s*(drain|damage|dmg|burn)?`, "i");

/** Parse the inside of an attack's damage parentheses. */
export function parseDamageText(text) {
  const out = { dice: "", bonus: 0, hasDamage: false, damageType: "", critRange: 20, critMult: 2, extra: [], riders: [], nonlethal: false, name: "" };
  let s = String(text || "").replace(/×/g, "x").replace(/\*/g, "").replace(/\[[^\]]*\]/g, " ").trim();
  if (!s) return out;
  s = s.replace(/\(?\s*(?:plus\s*|\+\s*)?(\d+d\d+)\s*(?:points?\s*)?(?:of\s*)?(\w+)?\s*(?:damage\s*)?on (?:a )?(?:successful )?crit(?:ical)?(?: hit)?\s*\)?/i, (m, f, t) => {
    out.extra.push({ formula: f, type: energyIn(t), label: "Critical", onCrit: true });
    return " ";
  });
  s = s.replace(/\s*\/\s*(1\d)\s*-\s*20/, (m, a) => { out.critRange = Number(a); return ""; });
  s = s.replace(/\s*\/\s*x?\s*([2-5])\b/i, (m, a) => { out.critMult = Number(a); return ""; });
  if (/nonlethal|subdual/i.test(s)) out.nonlethal = true;
  s = s.replace(/(\d)\s*([+-])\s*(\d)/g, "$1$2$3");
  // "1d6+1, bite" (inline stat blocks)
  const comma = splitTop(s, ",");
  if (comma.length > 1) {
    const rest = comma.slice(1);
    if (!/^\d/.test(rest.at(-1)) && rest.at(-1).split(/\s+/).length <= 3 && !/poison|drain|disease|paraly|grab|see /i.test(rest.at(-1))) out.name = rest.pop();
    s = [comma[0], ...rest.filter((r) => !/^\d+d\d+(?:[+-]\d+)?$/.test(r))].join(" plus ");
  }
  s = s.replace(/\s+or\s+.*$/i, "");
  const parts = s.split(/\s+plus\s+|\s+and\s+|\s*\+\s*(?=[a-z])|\s+\+\s*(?=\d+d)/i).map((p) => p.trim()).filter(Boolean);
  parts.forEach((part, i) => {
    const ab = part.match(ABILITY_DMG);
    if (ab && (ab[1] || ab[3])) {
      out.riders.push({ kind: "ability", ability: abilityKey(ab[2]), formula: clean(ab[1]), drain: /drain/i.test(ab[3] || ""), text: part });
      return;
    }
    const m = part.match(/^(?:[a-z]+\s+)?(\d+d\d+(?:[+-]\d+d\d+)*(?:[+-]\d+)?|\d+)(?![\w/])\s*(.*)$/i);
    if (m && (i === 0 || /^\d/.test(part))) {
      const type = energyIn(m[2]);
      if (i === 0) {
        const f = splitFormula(m[1]);
        out.hasDamage = true;
        if (f) { out.dice = f.dice; out.bonus = f.bonus; } else out.dice = clean(m[1]);
        out.damageType = type;
        return;
      }
      if (/negative level/i.test(m[2])) { out.riders.push({ kind: "energyDrain", text: part }); return; }
      out.extra.push({ formula: clean(m[1]), type, label: type ? titleCase(type) : (m[2] || "Extra") });
      return;
    }
    const t = part.replace(/[()]/g, "").trim();
    if (!t || /^(see (?:text|below)|damage|-)$/i.test(t)) return;
    const kind = /poison/i.test(t) ? "poison" : /energy drain|negative level/i.test(t) ? "energyDrain" : /drain/i.test(t) ? "drain"
      : /disease|rot\b|fever|chills/i.test(t) ? "disease" : /paraly/i.test(t) ? "paralysis" : /grab/i.test(t) ? "grab" : /trip/i.test(t) ? "trip" : "other";
    out.riders.push({ kind, text: t });
  });
  return out;
}

/** Top-level parenthesized groups in a string. */
function groups(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") { if (depth++ === 0) start = i; }
    else if (text[i] === ")" && depth > 0 && --depth === 0) out.push({ start, end: i + 1, inner: text.slice(start + 1, i) });
  }
  if (depth > 0 && start >= 0) out.push({ start, end: text.length, inner: text.slice(start + 1) });
  return out;
}
function mask(text) {
  let s = text;
  for (const g of groups(text)) s = s.slice(0, g.start) + "\u0001".repeat(g.end - g.start) + s.slice(g.end);
  return s;
}
function splitMasked(text, re) {
  const m = mask(text);
  const out = [];
  let last = 0;
  for (const hit of m.matchAll(re)) {
    out.push(text.slice(last, hit.index));
    last = hit.index + hit[0].length;
  }
  out.push(text.slice(last));
  return out.map((p) => p.trim()).filter(Boolean);
}

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10 };

/** Parse one attack entry. */
export function parseAttackEntry(entry, defaultMode = "") {
  const raw = plainText(entry).replace(/[.;,]+$/, "").trim();
  if (isBlank(raw)) return null;
  let s = raw.replace(/([+-])\s+(\d)/g, "$1$2").replace(/\[[^\]]*\]/g, " ").replace(/^(?:attacks?|up to|melee|ranged)\s*:?\s+(?=\S)/i, "");
  const masked = mask(s);
  const all = groups(s);
  const bonusRe = /([+-]\d+(?:\s*\/\s*[+-]?\d+)*)/g;
  const hits = [...masked.matchAll(bonusRe)];
  // A leading "+1 longsword" is an enhancement, not the attack bonus.
  let hit = hits.find((h, i) => {
    const before = masked.slice(0, h.index).trim();
    const leading = /^(?:\d+\s*)?(?:(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\s*)?$/i.test(before);
    if (!leading) return true;
    if (hits.length > 1 && i === 0) return false;
    return true;
  });
  let name = "";
  let after = "";
  let bonuses = [];
  if (hit) {
    bonuses = hit[1].split("/").map((b) => Number(b.replace(/\s/g, "")));
    name = s.slice(0, hit.index).trim();
    after = s.slice(hit.index + hit[0].length);
  } else {
    if (!all.length || !/\d+d\d+/.test(all[0].inner)) return null;
    name = s.slice(0, all[0].start).trim();
    after = s.slice(all[0].start);
    if (!name || name.length > 40) return null;
  }
  const dmgGroups = groups(after);
  let outside = mask(after).replace(/\u0001+/g, " ");
  let range = 0;
  let dmgText = "";
  for (const g of dmgGroups) {
    const r = g.inner.match(/(\d+)\s*(?:ft|feet|foot)\.?\s*(?:range|increment)?/i);
    if (r && /range|increment|ft\.?$/i.test(g.inner.trim()) && !/\d+d\d+/.test(g.inner)) { range = Number(r[1]); continue; }
    if (!dmgText) dmgText = g.inner;
  }
  const tailCrit = outside.match(/^\s*\/\s*[x×]?\s*([2-5])/i);
  if (tailCrit) dmgText += `/x${tailCrit[1]}`;
  const dmg = parseDamageText(dmgText);
  const modeText = outside.toLowerCase();
  let mode = /ranged\s*touch/.test(modeText) ? "rangedTouch" : /ranged/.test(modeText) ? "ranged" : /touch/.test(modeText) ? "touch" : /melee/.test(modeText) ? "melee" : defaultMode;

  name = name.replace(/\([^)]*\)/g, " ").replace(/^[^:]{1,30}:\s*/, "").replace(/\s+with\s*$/i, "").replace(/\/+$/, "").replace(/\s+/g, " ").replace(/[,:]+$/, "").trim();
  if (!name) {
    name = outside.replace(/\b(melee|ranged|touch|attack)\b/gi, " ").replace(/[^a-z' -]/gi, " ").replace(/\s+/g, " ").trim() || dmg.name;
    if (!name) name = mode === "rangedTouch" ? "ranged touch" : mode === "touch" ? "touch" : mode === "ranged" ? "ranged attack" : "melee attack";
  }
  let quantity = 1;
  const dq = name.match(/^(\d+)d(\d+)\s+(.+)$/i);
  if (dq) { quantity = Math.floor(Number(dq[1]) * (Number(dq[2]) + 1) / 2); name = dq[3]; }
  const q = dq ? null : name.match(/^(\d+|one|two|three|four|five|six|eight|ten)\s+(.+)$/i);
  if (q) { quantity = Math.min(100, Number(q[1]) || WORDS[q[1].toLowerCase()] || 1); name = q[2]; }
  if (name.length > 70 || !/[a-z]/i.test(name) || /^(?:against|vs\.?|versus)\s/i.test(name) || /\bincurs\b/i.test(name)) return null;
  const natural = isNaturalAttackName(name) && (bonuses.length <= 1 || /^(?:bite|claw|slam|gore|sting|tentacle|incorporeal touch)s?$/i.test(name));
  if (!mode) mode = /\b(ray|rays|spit|web|breath|bow|longbow|shortbow|crossbow|javelin|sling|rock|rocks|dart|darts|blast|bolt)\b/i.test(name) ? "ranged" : "melee";
  if (natural && mode === "melee" && /\btouch(?:es)?\b/i.test(name)) mode = "touch";
  if (natural && mode === "ranged" && /\brays?\b/i.test(name)) mode = "rangedTouch";
  let damageType = dmg.damageType;
  if (!damageType && /touch/i.test(mode)) damageType = energyIn(name);
  const enh = natural ? 0 : Number(name.match(/(?:^|\s)\+(\d+)/)?.[1] || 0);
  const single = singularAttack(natural ? name : name.replace(/^(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)\s+/i, ""), quantity);
  return {
    name: titleCase(single), quantity, bonuses, bonus: bonuses[0] ?? null, mode, natural, auto: !hit,
    dice: dmg.dice, damageBonus: dmg.bonus, hasDamage: dmg.hasDamage, damageType: damageType || (natural ? naturalDamageType(single) : ""),
    critRange: dmg.critRange, critMult: dmg.critMult, extra: dmg.extra, riders: dmg.riders, nonlethal: dmg.nonlethal,
    range, enhancement: enh, text: raw,
  };
}

/** Parse a full attack line into alternative routines: [[attack, ...], [...]]. */
export function parseAttackLine(line, defaultMode = "") {
  const text = plainText(line).replace(/\(or ([^()]*[+-]\d+[^()]*)\)/gi, "").replace(/:\s*or\b/gi, "; or");
  if (isBlank(text)) return [];
  const routines = [];
  for (const alt of splitMasked(text, /\s*;\s*(?:or\s+)?|\s*,?\s+or\s+/gi)) {
    const pieces = splitMasked(alt, /\s*,\s*(?:and\s+)?|\s+and\s+/gi);
    const merged = [];
    for (const p of pieces) {
      if (merged.length && !/[+-]\s*\d/.test(mask(p)) && /^\(/.test(p)) merged[merged.length - 1] += ` ${p}`;
      else merged.push(p);
    }
    const list = merged.map((p) => parseAttackEntry(p, defaultMode)).filter(Boolean);
    // "1 bite +42, 2 claws +37 melee" style: a trailing mode covers the group.
    if (list.length) routines.push(list);
  }
  return routines;
}

/** Choose which routine's attacks to build and drop duplicates across routines. */
export function collectAttacks(fullLine, singleLine = "", { naturalOnly = false } = {}) {
  let routines = parseAttackLine(fullLine);
  if (!routines.length) routines = parseAttackLine(singleLine);
  else {
    const known = new Set(routines.flat().map((a) => a.name.toLowerCase()));
    for (const r of parseAttackLine(singleLine)) {
      const extra = r.filter((a) => !known.has(a.name.toLowerCase()) && !/^(melee|ranged) attack$/i.test(a.name));
      if (extra.length && extra.length === r.length) routines.push(extra);
    }
  }
  const out = [];
  const seen = new Map();
  routines.forEach((routine, ri) => {
    const counts = {};
    for (const a of routine) {
      if (naturalOnly && !a.natural) continue;
      const key = `${a.name.toLowerCase()}|${/ranged/i.test(a.mode) ? "r" : "m"}`;
      counts[key] = (counts[key] || 0) + 1;
      const id = `${key}|${counts[key]}`;
      const prev = seen.get(id);
      if (prev) { prev.routines.push(ri); continue; }
      const row = { ...a, routines: [ri], name: counts[key] > 1 ? `${a.name} ${counts[key]}` : a.name };
      seen.set(id, row);
      out.push(row);
    }
  });
  return { attacks: out, routines };
}

/* ---------- Estimated damage when a source gives none ---------- */
const EST = {
  small: ["1", "1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8"],
  medium: ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6"],
  large: ["1", "1d2", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6", "4d8"],
};
const DRAGON = {
  bite: ["1", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6", "4d8"],
  claw: ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6"],
  wing: ["1", "1d2", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8"],
  tail: ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6"],
  crush: ["1", "1d3", "1d4", "1d6", "1d8", "2d6", "2d8", "4d6", "4d8"],
};
export function estimateNaturalDice(name, sizeKey = "med", type = "") {
  const i = Math.max(0, Math.min(8, getSizeIndex(sizeKey)));
  const n = String(name).toLowerCase();
  if (/dragon/i.test(type)) {
    if (/bite/.test(n)) return DRAGON.bite[i];
    if (/claw/.test(n)) return DRAGON.claw[i];
    if (/wing/.test(n)) return DRAGON.wing[i];
    if (/crush/.test(n)) return DRAGON.crush[i];
    if (/sweep/.test(n)) return DRAGON.claw[i];
    if (/tail/.test(n)) return DRAGON.tail[i];
  }
  if (/sting|wing|hoof|spike|quill|tongue|thorn|spine/.test(n)) return EST.small[i];
  if (/gore|crush|stamp|stomp|ram|tusk/.test(n)) return EST.large[i];
  return EST.medium[i];
}
const WEAPON_EST = [[/greatsword|greataxe|greatclub|maul/, "1d12"], [/falchion/, "2d4"], [/flail|halberd|glaive|ranseur|guisarme|lance|waraxe|pick/, "1d10"],
  [/sword|axe|hammer|mace|spear|trident|scythe|longbow|crossbow|morningstar|katana|naginata/, "1d8"], [/short ?sword|scimitar|rapier|club|staff|javelin|shortbow|handaxe|shortspear|sickle/, "1d6"],
  [/dagger|kukri|dart|sling|knife|shuriken/, "1d4"], [/whip|unarmed|gauntlet/, "1d3"], [/rock|boulder/, "2d6"]];
export function estimateWeaponDice(name) {
  const n = String(name).toLowerCase();
  if (/short ?sword|shortspear|light (mace|pick|hammer|crossbow)|handaxe|throwing axe|light flail/.test(n)) return /crossbow/.test(n) ? "1d8" : "1d6";
  return WEAPON_EST.find(([re]) => re.test(n))?.[1] || "1d6";
}

export function strengthDamage(str, mode) {
  if (mode === "none") return 0;
  if (str <= 0) return str;
  if (mode === "half") return Math.floor(str / 2);
  if (mode === "1.5") return Math.floor(str * 1.5);
  return str;
}

/**
 * Build a weapon item from a parsed attack.
 * base: { bab, str, dex, size, finesse, noStr, type }
 */
export function buildAttackItem(a, base = {}) {
  const str = base.str || 0;
  const dex = base.dex || 0;
  const size = base.size || "med";
  const sizeMod = getSizeMods(size).attack || 0;
  const ranged = /ranged/i.test(a.mode);
  const touch = /touch/i.test(a.mode);
  const useDex = ranged || (base.noStr && a.natural) || (base.finesse && a.natural && dex > str) || /incorporeal/i.test(a.name);
  const ability = useDex ? "dex" : "str";
  const expected = (base.bab || 0) + (useDex ? dex : str) + sizeMod + (a.enhancement || 0);
  const diff = a.bonus == null ? 0 : a.bonus - expected;
  const secondary = a.natural && !ranged && a.bonus != null && (diff <= -4 || (diff <= -2 && base.multiattack && base.index > 0));

  let dice = a.dice;
  let bonus = a.damageBonus;
  let estimated = false;
  let hasDamage = a.hasDamage;
  if (!hasDamage && base.estimate && !a.riders.length && !/web|net|touch|ray|breath|rope/i.test(a.name)) {
    const est = splitFormula(a.natural ? estimateNaturalDice(a.name, size, base.type) : estimateWeaponDice(a.name));
    dice = est.dice;
    estimated = true;
    hasDamage = true;
    bonus = est.bonus;
  }
  const energy = ENERGY.includes(a.damageType);
  const candidates = secondary ? ["half", "full", "1.5"] : /tail slap|crush|sweep/i.test(a.name) || base.solo ? ["1.5", "full", "half"] : ["full", "1.5", "half"];
  let strMode = candidates[0];
  if (ranged && !(a.natural ? /spike|quill|rock|thorn|spine/i.test(a.name) : /javelin|dart|rock|boulder|stone|sling|thrown|throwing|composite|spear|trident|shuriken|hammer|dagger|club/i.test(a.name))) strMode = "none";
  if (ranged && a.natural && strMode !== "none") strMode = "full";
  if (energy || (touch && !dice) || base.noStr || a.auto) strMode = "none";
  if (!estimated && hasDamage && strMode !== "none" && !ranged) {
    const total = bonus - (a.enhancement || 0);
    const match = candidates.find((c) => strengthDamage(str, c) === total);
    if (match) strMode = match;
    else if (total === 0 && (touch || /touch/i.test(a.name))) strMode = "none";
  }
  const noDamage = !hasDamage || (!dice && bonus === 0);
  if (noDamage) strMode = "none";
  const printedDamage = estimated ? strengthDamage(str, strMode) + bonus + (a.enhancement || 0) : bonus;
  const formula = noDamage ? "" : joinFormula(dice, printedDamage);
  const thrown = ranged && strMode !== "none";

  const meta = {
    attack: a.bonus, damage: noDamage ? "0" : formula, strMode, ability, count: a.quantity,
    routines: a.routines || [0], extra: a.extra, riders: a.riders,
    base: { bab: base.bab || 0, str, dex, size },
  };
  if (estimated) meta.estimated = true;
  if (a.auto) meta.auto = true;
  if (a.bonuses.length > 1) meta.iter = a.bonuses.map((b) => b - a.bonuses[0]);

  const system = {
    description: a.text + (estimated ? " (damage estimated from size)" : ""),
    quantity: a.quantity,
    equipped: true,
    proficient: true,
    weaponType: a.natural ? "natural" : "martial",
    weaponSubtype: a.mode,
    natural: a.natural,
    secondary,
    twoHanded: strMode === "1.5",
    damageFormula: noDamage ? "" : dice || "0",
    damageType: a.damageType || "",
    attackMisc: diff + (secondary ? 5 : 0),
    enhancement: a.enhancement || 0,
    critRange: a.critRange,
    critMultiplier: a.critMult,
    damage: { parts: !noDamage && dice ? [[dice, a.damageType || ""]] : [] },
    rules: { monsters: meta },
  };
  if (thrown) system.thrown = true;
  if (useDex && !ranged) system.finesse = true;
  if (a.nonlethal) system.nonlethal = true;
  if (a.range) system.range = a.range;
  if (!a.natural) system.damageSize = size;
  return { name: a.name, type: "weapon", img: "icons/svg/combat.svg", system };
}

/** Build items for a whole list, marking solo natural attacks. */
export function buildAttackItems(attacks, base = {}) {
  return attacks.map((a, index) => {
    const peers = attacks.filter((o) => o.routines?.[0] === a.routines?.[0]);
    const solo = peers.length === 1 && a.quantity === 1;
    return buildAttackItem(a, { ...base, index: peers.indexOf(a) >= 0 ? peers.indexOf(a) : index, solo });
  });
}
