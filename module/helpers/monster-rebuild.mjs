/**
 * Recover attacks and missing statistics for an NPC from whatever text it carries.
 * Pure: returns a plan that the caller applies.
 */

import { babFor, crValue, saveFor, TYPE_PROGRESSION } from "./monster-advance.mjs";
import { buildAttackItems, collectAttacks, parseAttackEntry, strengthDamage, titleCase } from "./monster-attacks.mjs";
import { creatureTypeKey, ENERGY_TYPES, mergeDefenses, typeDefenses } from "./monster-defenses.mjs";
import { heroLabData, readHeroLab } from "./monster-herolab.mjs";
import { acOffsets, hitDiceIn, intIn, modOf, printedStats, textDefenses } from "./monster-profile.mjs";
import { dragonAge, parseMonsterSlas } from "./monster-sla.mjs";
import { actorMonsterText, blockText, isBlank, readMonsterText, textOf } from "./monster-text.mjs";
import { getSizeIndex, getSizeLabel, getSizeMods } from "./size-rules.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const SAVE_AB = { fort: "con", ref: "dex", will: "wis" };
const M = "system.rules.monsters";
const SIZE_RE = "(?:Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)";
const TYPE_RE = "(?:aberration|animal|construct|dragon|elemental|fey|giant|humanoid|magical beast|monstrous humanoid|ooze|outsider|plant|undead|vermin|deathless)";
const SIZE_TYPE = new RegExp(`\\b(${SIZE_RE}\\+?(?:-size)?\\s+${TYPE_RE}(?:\\s*\\([^)]*\\))?)`, "i");

const LABELS = [
  ["babGrapple", "Base Attack\\s*/\\s*Grapple|Base Atk\\s*/\\s*Grp"],
  ["fullAttack", "Full Attack|Full Atk"],
  ["specialAttacks", "Special Attacks|Special Actions|Atk Options|SA"],
  ["specialQualities", "Special Qualities|SQ"],
  ["spaceReach", "Space\\s*/\\s*Reach|Face\\s*/\\s*Reach"],
  ["hd", "Hit Dice|HD"],
  ["hp", "hp"],
  ["init", "Initiative|Init"],
  ["speed", "Speed|Spd"],
  ["ac", "Armor Class|AC"],
  ["bab", "Base Attack|Base Atk|BAB"],
  ["grapple", "Grapple|Grp"],
  ["attack", "Attacks?|Atk"],
  ["melee", "Melee"],
  ["ranged", "Ranged"],
  ["space", "Space"],
  ["reach", "Reach"],
  ["saves", "Saves|SV"],
  ["abilities", "Abilities"],
  ["skills", "Skills(?: and Feats)?"],
  ["feats", "Feats"],
  ["cr", "Challenge Rating|CR"],
  ["alignment", "Alignment|AL"],
  ["advancement", "Advancement"],
  ["environment", "Environment"],
  ["organization", "Organization"],
  ["treasure", "Treasure"],
  ["levelAdjustment", "Level Adjustment"],
  ["immune", "Immune"],
  ["resist", "Resist"],
  ["dr", "DR"],
  ["sr", "SR|PR"],
  ["senses", "Senses"],
  ["sizeType", "Size/Type"],
];
const LABEL_SRC = LABELS.map(([, l]) => `(${l})`).join("|");
const keyAt = (m) => LABELS[m.slice(1).findIndex((x) => x !== undefined)][0];
const COLON_RE = new RegExp(`(?:^|(?<=[\\s.;)]))(?:${LABEL_SRC})\\s*:\\s*`, "gi");
const BARE_RE = new RegExp(`^(?:${LABEL_SRC})\\s+`, "i");
const NUMERIC = new Set(["hd", "hp", "init", "speed", "ac", "bab", "grapple", "cr", "sr", "dr", "space", "reach", "babGrapple", "spaceReach"]);
const ATTACKS = new Set(["attack", "fullAttack", "melee", "ranged"]);
const STATS = ["hd", "hp", "init", "ac", "bab", "babGrapple", "saves", "abilities"];

function plausible(k, v, bare) {
  if (!v) return false;
  if (!bare && isBlank(v)) return true;
  if (k === "speed") return /\d/.test(v.slice(0, 20));
  if (NUMERIC.has(k)) return /^[+-]?\d/.test(v);
  if (ATTACKS.has(k)) return /[+-]\s*\d|\(\d+d\d+/.test(v) || (!bare && v.length < 40);
  if (k === "abilities") return /^Str/i.test(v);
  if (k === "saves") return /^Fort/i.test(v);
  if (k === "skills") return /[+-]\d/.test(v);
  if (k === "advancement") return /\d+\s*(?:-\s*\d+)?\s*\+?\s*HD|character class|as character/i.test(v) && v.length < 300;
  if (k === "sizeType") return SIZE_TYPE.test(v);
  if (k === "immune" && /^to\b/i.test(v)) return false;
  if (k === "resist" && !/\d/.test(v)) return false;
  return !bare || (v.length < 300 && !/\b(?:the|is|are|can|has)\b.*\.\s/.test(v));
}

/** Read stat block fields from classic, inline, and later-format text. */
export function statblockFields(value) {
  const html = textOf(value);
  const parsed = readMonsterText(html);
  const f = { ...parsed.fields };
  if (parsed.hasTable) return f;
  const text = blockText(html);
  const put = (k, v) => {
    v = String(v || "").trim().replace(/[;,]+$/, "").replace(/(?<!\bft)\.$/, "");
    if (v && f[k] === undefined) f[k] = v;
  };
  const lines = text.split("\n");
  const blockLines = [];
  for (const line of lines) {
    if (/^[A-Z][\w' ,/-]{1,50}?\s*\((?:Ex|Su|Sp|Ps)\)/.test(line)) continue;
    const colon = [...line.matchAll(COLON_RE)];
    if (colon.length && (colon[0].index === 0 || /^(?:CR|Init|hp|AC)\b/.test(line))) {
      blockLines.push(line);
      const lead = line.slice(0, colon[0].index);
      const cr = lead.match(/\bCR\s+(\d+(?:\/\d+)?)/);
      if (cr) put("cr", cr[1]);
      const hd = lead.match(/\d+d\d+(?:[+-]\d+)?(?:\s*\([\d,]+\s*hp\))?/i);
      if (hd) put("hd", hd[0]);
      colon.forEach((m, i) => {
        const k = keyAt(m);
        let v = line.slice(m.index + m[0].length, colon[i + 1]?.index ?? line.length).trim();
        // "Attack: Melee: lance +11" keeps the inner label.
        if (ATTACKS.has(k) && !v && colon[i + 1] && ATTACKS.has(keyAt(colon[i + 1]))) {
          v = line.slice(colon[i + 1].index).replace(/\b(Melee|Ranged)\s*:\s*/gi, "$1 ");
          put(k, v);
          return;
        }
        if (plausible(k, v, false)) put(k, v);
      });
      continue;
    }
    // "Label value; Label value"
    const segs = line.split(/;\s*/);
    const first = segs[0].match(BARE_RE);
    const starts = (first && plausible(keyAt(first), segs[0].slice(first[0].length), true)) || /^(?:Fort(?:itude)?|Str)\s+[+-]?\d/i.test(line) || /^[^;]{1,60};\s*CR\s+\d/.test(line);
    if (!starts) {
      if (line.length < 120 && (SIZE_TYPE.test(line) && (new RegExp(`^(?:[LNC]{1,2}\\s+)?${SIZE_RE}`, "i").test(line) || /\bCR\s+\d/.test(line)))) {
        put("sizeType", line.match(SIZE_TYPE)[1]);
        const cr = line.match(/\bCR\s+(\d+(?:\/\d+)?)/);
        if (cr) put("cr", cr[1]);
      }
      continue;
    }
    blockLines.push(line);
    for (const seg of segs) {
      if (/^Fort(?:itude)?\s+[+-]?\d/i.test(seg)) { put("saves", seg); continue; }
      if (/^Str\s+(?:\d|-)/i.test(seg)) { put("abilities", seg); continue; }
      const m = seg.match(BARE_RE);
      if (!m) continue;
      const k = keyAt(m);
      let v = seg.slice(m[0].length);
      if (!plausible(k, v, true)) continue;
      if (k === "space" && /\bReach\s+\d/i.test(v)) { put("reach", v.split(/\bReach\s+/i)[1]); v = v.split(/[;,]?\s*Reach/i)[0]; }
      if (k === "bab" && /\bGrp\s+[+-]?\d/i.test(v)) { put("grapple", v.split(/\bGrp\s+/i)[1]); v = v.split(/[;,]?\s*Grp/i)[0]; }
      if (k === "hp") {
        const later = v.match(/^([\d,]+)\s*\((\d+)\s*HD\)/i);
        if (later) { put("hp", later[1]); put("hdCount", later[2]); }
        const rest = v.replace(/^[\d,]+\s*(?:\([^)]*\))?[;,]?\s*/, "");
        if (/^(?:fast healing|regeneration|DR)\b/i.test(rest)) put("hpExtra", rest);
      }
      put(k, v);
    }
  }
  const one = blockLines.join(" ");
  const grab = (k, re) => { if (f[k] === undefined) { const m = one.match(re); if (m) put(k, m[1] ?? m[0]); } };
  grab("saves", /\bFort(?:itude)?\s*:?\s*[+-]\d+[^A-Za-z]{0,4}Ref(?:lex)?\s*:?\s*[+-]\d+[^A-Za-z]{0,4}Will\s*:?\s*[+-]\d+/i);
  grab("abilities", /\bStr\s*:?\s*(?:\d+|-+)[\s,;]*Dex\s*:?\s*(?:\d+|-+)[\s,;]*Con\s*:?\s*(?:\d+|-+)[\s,;]*Int\s*:?\s*(?:\d+|-+)[\s,;]*Wis\s*:?\s*(?:\d+|-+)[\s,;]*Cha\s*:?\s*(?:\d+|-+)/i);
  grab("cr", /\bCR\s+(\d+(?:\/\d+)?)/);
  grab("init", /\bInit(?:iative)?:?\s*([+-]\d+)/i);
  grab("bab", /\b(?:Base Atk|BAB):?\s*([+-]\d+)/i);
  grab("grapple", /\bGrp:?\s*([+-]\d+)/i);
  if (f.attack && /\bFull Attack\s*:/i.test(f.attack)) {
    const [a, b] = f.attack.split(/\s*Full Attack\s*:\s*/i);
    f.attack = a;
    f.fullAttack ??= b;
  }
  const extra = [];
  if (f.immune) extra.push(f.immune.split(/\s*,\s*/).map((x) => `immunity to ${x}`).join("; "));
  if (f.resist) extra.push(`resist ${f.resist}`);
  if (f.dr) extra.push(`DR ${f.dr}`);
  if (f.sr && /^\d/.test(f.sr)) extra.push(`SR ${f.sr}`);
  if (f.hpExtra) extra.push(f.hpExtra);
  if (f.senses) extra.push(f.senses);
  if (extra.length) f.specialQualities = [f.specialQualities, ...extra].filter(Boolean).join("; ");
  return f;
}

/** Whether the fields describe a whole stat block rather than stray numbers. */
export const isFullBlock = (f) => STATS.filter((k) => f[k]).length >= 3;

export function speedsIn(text) {
  const t = String(text || "");
  const out = {};
  const land = t.match(/^\s*(?:land\s*)?(\d+)\s*(?:ft|feet)/i);
  if (land) out.land = Number(land[1]);
  for (const k of ["fly", "swim", "climb", "burrow"]) {
    const m = t.match(new RegExp(`\\b${k}\\s*(?:\\([^)]*\\)\\s*)?(\\d+)\\s*(?:ft|feet)`, "i"));
    if (m) out[k] = Number(m[1]);
  }
  return out;
}

const FAMILY = /^(?:demon|devil|angel|animal|dinosaur|vermin|archon|guardinal|eladrin|hag|yugoloth|naga|sphinx|sprite|lycanthrope|ooze|snake|outsider|undead|fey|plant|aberration|magical beast|construct)$/i;
/** Name variants for matching another library's entry ("Demon, Balor" -> "balor"). */
export function matchKeys(name) {
  const norm = (s) => String(s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const sorted = (s) => `~${norm(s).split(" ").filter((w) => w !== "dragon").sort().join(" ")}`;
  const raw = String(name || "").replace(/\*/g, "").trim();
  const keys = [norm(raw), sorted(raw)];
  const parts = raw.split(",").map((s) => s.trim());
  if (parts.length > 1) {
    const rest = parts.slice(1).join(" ");
    if (FAMILY.test(parts[0])) keys.push(sorted(rest));
    if (/^dire animal$/i.test(parts[0])) keys.push(sorted(`dire ${rest}`));
    if (/^vermin$/i.test(parts[0])) keys.push(sorted(`monstrous ${rest}`));
  }
  return [...new Set(keys.filter((k) => k && k !== "~"))];
}

function tidyLine(line) {
  return String(line || "").replace(/\*/g, "").replace(/\b(swarm)\s*\((\d)4(\d)\b/i, "$1 ($2d$3").replace(/\s*:\s*or\b/gi, "; or")
    .replace(/([a-z]) (\d+) (melee|ranged)\b/gi, "$1 +$2 $3");
}
const lineOf = (x) => tidyLine(x.fullAttack || [x.melee, x.ranged && `ranged ${x.ranged}`].filter(Boolean).join("; or "));

/** Average hit points for a Hit Dice expression. */
export function averageHp(formula, con = 0) {
  const t = String(formula || "").split("(")[0].replace(/plus/gi, "+").replace(/\s+/g, "");
  let hp = 0;
  let flat = 0;
  let hd = 0;
  for (const m of t.matchAll(/([+-]?)(\d+)(?:d(\d+))?/gi)) {
    if (m[3]) { hd += Number(m[2]); hp += Number(m[2]) * (Number(m[3]) + 1) / 2; }
    else flat += (m[1] === "-" ? -1 : 1) * Number(m[2]);
  }
  return hd ? Math.max(hd, Math.floor(hp) + (flat || con * hd)) : 0;
}

/** Rough natural armor for a creature of this CR, used only when asked to estimate. */
export function estimateNaturalArmor(cr, size) {
  const c = crValue(cr);
  const i = Math.max(0, getSizeIndex(size));
  return Math.max(0, Math.round(c * 1.1 + Math.max(0, i - 4) * 2));
}

const swarmDice = (hd) => `${Math.min(5, Math.max(1, Math.ceil(hd / 5)))}d6`;

function donorData(donor) {
  if (!donor) return null;
  const src = donor._source?.system || donor.system || {};
  const html = actorMonsterText(src);
  const parsed = readMonsterText(html);
  const st = src.rules?.monsters || {};
  const f = { ...statblockFields(html), ...(st.fields || {}) };
  const p = printedStats(f);
  return { name: donor.name, src, html, f, p, hd: p.hd || hitDiceIn(src.attributes?.hp?.formula).hd, abilities: [...(st.abilities || []), ...parsed.abilities], attacks: collectAttacks(lineOf(f), tidyLine(f.attack)).attacks };
}

/** Whether a same-named entry is plausibly the same creature. */
export function donorFits(actor, donor) {
  const d = donorData(donor);
  if (!d) return false;
  const src = actor._source?.system || actor.system || {};
  const hd = hitDiceIn(src.attributes?.hp?.formula).hd;
  return !hd || !d.hd || Math.abs(hd - d.hd) <= Math.max(1, hd * 0.25);
}

/**
 * Plan recovery for one NPC.
 * opts: { estimate (guess missing damage dice), estimateAc, donor (another actor's { name, system, items }) }
 * Returns { patch, items, slas, found: { attacks, estimated, filled[], donor, missingAc } }.
 */
export function planRebuild(actor, { estimate = true, estimateAc = false, donor = null } = {}) {
  const sys = actor.system || {};
  const src = actor._source?.system || sys;
  const at = src.attributes || {};
  const d = src.details || {};
  const rules = src.rules?.monsters || {};
  const html = actorMonsterText(src);
  const parsed = readMonsterText(html);
  const f = { ...statblockFields(html), ...(rules.fields || {}) };
  const ownHd = hitDiceIn(at.hp?.formula).hd;
  const textHd = hitDiceIn(f.hd).hd;
  // A block with different Hit Dice belongs to another creature mentioned in the text.
  if (!parsed.hasTable && ownHd && textHd && ownHd !== textHd && !rules.advHd) {
    for (const k of Object.keys(f)) if (!ATTACKS.has(k) || !parsed.fields[k]) delete f[k];
  }
  const full = parsed.hasTable || isFullBlock(f);
  const chassis = /chassis entry/i.test(html);
  const hl = readHeroLab(actor);
  const p = printedStats(f);
  const items = [...(actor.items || [])];
  const patch = {};
  const filled = [];
  const set = (k, v, what) => { patch[k] = v; if (what && !filled.includes(what)) filled.push(what); };
  const keep = {};
  const done = (extra = {}) => ({ patch, items: [], slas: [], found: { attacks: 0, estimated: 0, filled, donor: false, missingAc: false, ...extra } });

  if (heroLabData(actor) && hl && hl.hd > 0 && hl.hd < 0.1) return done({ skipped: "placeholder entry" });

  const dn = donorData(donor);
  let usedDonor = false;
  const borrow = (k) => { if (!f[k] && dn?.f[k]) { f[k] = dn.f[k]; keep[k] = dn.f[k]; usedDonor = true; } };

  // Abilities
  const scores = {};
  const flat = ABILITIES.every((k) => n(src.abilities?.[k]?.value ?? 10) === 10);
  for (const k of ABILITIES) {
    scores[k] = n(src.abilities?.[k]?.value ?? 10);
    if (flat && p.scores[k] != null && p.scores[k] !== scores[k]) { scores[k] = p.scores[k]; set(`system.abilities.${k}.value`, scores[k], "abilities"); }
  }
  const mod = (k) => modOf(scores[k]);

  // Type
  let typeText = d.creatureType || src.traits?.type || "";
  let type = creatureTypeKey(typeText);
  if (!type) {
    const t = creatureTypeKey(hl?.type) || p.type || creatureTypeKey(dn?.src.details?.creatureType || dn?.src.traits?.type);
    if (t) { type = t; typeText = titleCase(t); set("system.details.creatureType", typeText, "type"); }
  }
  let subtype = d.creatureSubtype || src.traits?.subtype || "";
  if (!subtype) {
    const s = p.subtype || hl?.subtype || dn?.src.details?.creatureSubtype || "";
    if (s && !isBlank(s)) { subtype = s; set("system.details.creatureSubtype", s, "subtype"); }
  }
  const prog = TYPE_PROGRESSION[type] || TYPE_PROGRESSION.aberration;

  // Hit Dice and hit points
  let formula = String(at.hp?.formula || "");
  let { hd, die } = hitDiceIn(formula || d.hitDice);
  const clean = formula.match(/^\s*(\d+d\d+(?:[+-]\d+(?:d\d+)?)*)\s*\(/);
  if (clean) { formula = clean[1]; set("system.attributes.hp.formula", formula); }
  if (!hd && (p.hd || n(f.hdCount))) {
    hd = p.hd || n(f.hdCount);
    die = p.die || prog.die;
    formula = p.formula && /^\d+d/.test(p.formula) ? p.formula : `${hd}d${die}`;
    set("system.attributes.hp.formula", formula, "hit dice");
  }
  const noCon = ["undead", "construct", "deathless"].includes(type) || p.none.includes("con") || Boolean(hl?.noScores.includes("con"));
  if (hl?.hpStart && n(at.hp?.max) === hl.hpStart && !noCon && mod("con") && hd && !rules.rebuilt) {
    const hp = Math.max(hd, hl.hpStart + mod("con") * hd);
    set("system.attributes.hp.max", hp, "hit points");
    if (n(at.hp?.value) === hl.hpStart) set("system.attributes.hp.value", hp);
  } else if (n(at.hp?.max) <= 1 && (p.hp || hd > 1 || (hd === 1 && !n(at.hp?.max)))) {
    const inFormula = intIn(String(at.hp?.formula || "").match(/\(([\d,]+)\s*hp/i)?.[1]);
    const hp = p.hp || inFormula || averageHp(formula, noCon ? 0 : mod("con"));
    if (hp > n(at.hp?.max)) { set("system.attributes.hp.max", hp, "hit points"); set("system.attributes.hp.value", hp); }
  }

  const levels = items.reduce((t, i) => t + (i.type === "class" ? n(i.system?.level) : 0), 0);
  let bab = n(rules.bab ?? at.bab?.value);
  if (!bab && !levels && !n(d.racialHd)) {
    const b = p.bab ?? (hd && type && (hd > 1 || hl || chassis) ? babFor(prog.bab, hd) : 0);
    if (b > 0) { bab = b; set("system.attributes.bab.value", b, "BAB"); set(`${M}.bab`, b); }
  } else if (bab && rules.bab == null) set(`${M}.bab`, bab);
  const liveBab = (bab || n(sys.attributes?.bab?.total)) + (bab ? n(rules.advBab) : 0);

  // Attacks and size
  const feats = [p.feats, ...(hl?.feats || []), ...items.filter((i) => i.type === "feat").map((i) => i.name)].join(", ");
  const noStr = p.none.includes("str") || Boolean(hl?.noScores.includes("str")) || /incorporeal/i.test(`${typeText} ${subtype}`);
  const finesse = /weapon finesse/i.test(feats);
  let attacks = collectAttacks(lineOf(f), tidyLine(f.attack)).attacks.filter((a) => !/^breath$/i.test(a.name));

  let size = src.traits?.size || "med";
  const dSize = dn?.src.traits?.size;
  if (size === "med" && p.size && p.size !== "med" && (full || !d.creatureType)) { size = p.size; set("system.traits.size", size, "size"); }
  else if (size === "med" && !p.size && dSize && dSize !== "med" && (chassis || hl)) { size = dSize; usedDonor = true; set("system.traits.size", size, "size"); }
  else if (size === "med" && !p.size && !dn && chassis && bab && !finesse && !noStr) {
    // The printed bonus reveals the size modifier.
    const first = attacks.find((a) => a.natural && a.mode === "melee" && a.bonus != null);
    const diff = first ? first.bonus - bab - mod("str") : 0;
    const guess = { 4: "dim", 2: "tiny", 1: "sm", "-1": "lg", "-2": "huge", "-4": "grg", "-8": "col" }[diff];
    if (guess && (diff > 0 ? hd <= 6 && (diff < 4 || hd <= 2) : hd >= 4)) { size = guess; set("system.traits.size", size, "size (inferred)"); }
  }

  const have = items.filter((i) => i.type === "weapon");
  const out = [];
  let estimated = 0;
  if (!have.length) {
    const base = { bab: liveBab, str: mod("str"), dex: mod("dex"), size, finesse, multiattack: /multiattack/i.test(feats), noStr, type, estimate };
    const dAttacks = dn?.attacks || [];
    if (!attacks.length && dAttacks.length) {
      for (const k of ["fullAttack", "attack", "melee", "ranged"]) borrow(k);
      usedDonor = true;
      const same = dn.hd === hd;
      const dStr = modOf(dn.src.abilities?.str?.value ?? 10);
      attacks = dAttacks.map((a) => (same && dStr === base.str ? a : { ...a, bonus: null, bonuses: [], damageBonus: a.damageBonus + (a.natural && a.damageBonus ? base.str - dStr : 0) }));
    } else if (!attacks.length && hl?.weapons.length && estimate) {
      const sizeMod = getSizeMods(size).attack || 0;
      const melee = hl.weapons.filter((w) => !/ranged/.test(w.mode));
      attacks = hl.weapons.map((w) => {
        const ranged = /ranged/.test(w.mode);
        const a = parseAttackEntry(`${w.quantity} ${w.name} +0 ${w.mode === "touch" ? "melee touch" : w.mode === "rangedTouch" ? "ranged touch" : w.mode}`);
        const idx = melee.indexOf(w);
        const ab = ranged || noStr || (finesse && mod("dex") > mod("str")) ? mod("dex") : mod("str");
        const bonus = base.bab + ab + sizeMod - (idx > 0 ? (base.multiattack ? 2 : 5) : 0);
        const auto = w.name === "swarm";
        return {
          ...a, name: titleCase(w.name), quantity: w.quantity, natural: w.name !== "rock", bonus: auto ? null : bonus, bonuses: auto ? [] : [bonus], auto,
          ...(auto ? { dice: swarmDice(hd), hasDamage: true, damageBonus: 0 } : {}),
          routines: [ranged ? 1 : 0], text: auto ? `Swarm (${swarmDice(hd)})` : `${w.quantity > 1 ? `${w.quantity} ` : ""}${w.name} ${bonus >= 0 ? "+" : ""}${bonus} ${w.mode}`,
        };
      });
    } else if (dAttacks.length) {
      const dStr = modOf(dn.src.abilities?.str?.value ?? 10);
      attacks = attacks.map((a) => {
        if (a.hasDamage || a.riders.length) return a;
        const m = dAttacks.find((x) => x.name.toLowerCase() === a.name.toLowerCase() && (x.hasDamage || x.riders.length));
        if (!m) return a;
        usedDonor = true;
        const shift = m.natural && m.damageBonus ? strengthDamage(base.str, "full") - strengthDamage(dStr, "full") : 0;
        return { ...a, dice: m.dice, damageBonus: m.damageBonus + shift, hasDamage: m.hasDamage, damageType: m.damageType || a.damageType, extra: m.extra, riders: m.riders, critRange: m.critRange, critMult: m.critMult, nonlethal: m.nonlethal };
      });
    }
    for (const item of buildAttackItems(attacks, base)) {
      if (item.system.range) item.system.range = { value: item.system.range, units: "ft" };
      item.system.rules.monsters.rebuilt = true;
      if (item.system.rules.monsters.estimated) estimated++;
      out.push(item);
    }
  }

  // Grapple
  if (rules.grapple == null && !n(at.grapple?.value) && p.grapple != null && full) {
    set("system.attributes.grapple.value", p.grapple, "grapple");
    set(`${M}.grapple`, p.grapple - ((p.bab ?? bab) + mod("str") + (getSizeMods(size).grapple || 0)));
  }

  // Armor class
  const ac = at.ac || {};
  const missingAc = (!n(ac.normal) || (n(ac.normal) === 10 && (n(ac.touch) || 10) === 10 && (n(ac.flatFooted) || 10) === 10)) && !n(ac.naturalArmor);
  let want = p.ac && (missingAc || full || chassis) ? p.ac : null;
  let target = null;
  if (!want && missingAc && dn) {
    const da = dn.src.attributes?.ac || {};
    want = dn.p.ac || (n(da.normal) && n(da.normal) !== 10 ? { normal: n(da.normal), touch: n(da.touch) || null, flatFooted: n(da.flatFooted) || null, natural: n(da.naturalArmor), bonuses: {} } : null);
    if (want) usedDonor = true;
  }
  let cr = d.cr;
  if ((cr == null || cr === "" || String(cr) === "0") && p.cr && p.cr !== "0") { cr = p.cr; set("system.details.cr", cr, "CR"); }
  const plain = !rules.ac && !items.some((i) => i.type === "armor" || i.type === "template");
  if (!want && !missingAc && plain && !parsed.hasTable && (size !== (src.traits?.size || "med") || (chassis && !levels))) {
    // Keep the stored totals when the size changes or racial bonuses would be added twice.
    want = { normal: n(ac.normal), touch: n(ac.touch) || null, flatFooted: n(ac.flatFooted) || null, natural: n(ac.naturalArmor), bonuses: {} };
  }
  if (want && plain) {
    const natural = n(ac.naturalArmor) || want.natural || 0;
    const off = acOffsets(want, { dex: mod("dex"), size, natural });
    if (natural !== n(ac.naturalArmor)) set("system.attributes.ac.naturalArmor", natural);
    set(`${M}.ac`, off.bonuses, missingAc && want.normal !== n(ac.normal) ? "AC" : "");
    set(`${M}.flat`, off.flat);
    target = { normal: want.normal, touch: want.touch ?? null, flatFooted: want.flatFooted ?? null };
    if (missingAc) {
      set("system.attributes.ac.normal", want.normal);
      set("system.attributes.ac.touch", want.touch ?? 10 + mod("dex") + (getSizeMods(size).attack || 0));
      set("system.attributes.ac.flatFooted", want.flatFooted ?? want.normal - Math.max(0, mod("dex")));
    }
  } else if (missingAc && estimateAc && plain && crValue(cr) > 0) {
    const natural = estimateNaturalArmor(cr, size);
    if (natural) { set("system.attributes.ac.naturalArmor", natural, "AC (estimated)"); set(`${M}.acEstimated`, true); }
  }

  // Saves
  const st = at.savingThrows || {};
  const keys = ["fort", "ref", "will"];
  const allZero = keys.every((k) => !n(st[k]?.base));
  const hasSaves = keys.every((k) => p.saves[k] != null);
  for (const k of keys) {
    const s = st[k] || {};
    const m = mod(SAVE_AB[k]);
    if (hasSaves && !levels && (full || allZero) && !parsed.hasTable && !rules.advHd) {
      const b = p.saves[k] - m - n(s.bonus);
      if (b !== n(s.base)) set(`system.attributes.savingThrows.${k}.base`, b, "saves");
    } else if (chassis && !rules.rebuilt && !hasSaves && n(s.base) === n(s.total) && m) {
      set(`system.attributes.savingThrows.${k}.base`, n(s.base) - m, "saves");
    } else if (allZero && hd >= 3 && !levels && type && !hasSaves) {
      const good = prog.good.length ? prog.good : type === "elemental" ? [/air|fire/i.test(`${subtype} ${actor.name}`) ? "ref" : "fort"] : type === "humanoid" ? ["fort"] : [];
      const b = saveFor(good.includes(k), hd);
      if (b) set(`system.attributes.savingThrows.${k}.base`, b, "saves");
    }
  }

  // Initiative, speed, reach
  if (!n(at.init?.bonus)) {
    if (p.init != null && (full || chassis)) { if (p.init !== mod("dex")) set("system.attributes.init.bonus", p.init - mod("dex"), "initiative"); }
    else if (n(at.init?.value) && n(at.init.value) !== mod("dex") && !n(at.init?.effectBonus) && !parsed.hasTable) set("system.attributes.init.bonus", n(at.init.value) - mod("dex"), "initiative");
    else if (hl?.feats.includes("Improved Initiative") && n(at.init?.value) === mod("dex")) set("system.attributes.init.bonus", 4, "initiative");
  }
  const sp = { ...(hl?.speed || {}), ...speedsIn(f.speed) };
  for (const [k, v] of Object.entries(sp)) if (v && !n(at.speed?.[k]?.base)) set(`system.attributes.speed.${k}.base`, v, "speed");
  const reach = p.reach || hl?.reach || 0;
  if (reach && src.traits?.reachOverride == null) set("system.traits.reachOverride", reach, "reach");

  // Special abilities and defenses
  let abilities = [...(hl?.abilities || [])];
  if (hl?.qualities) keep.specialQualities = [f.specialQualities, hl.qualities].filter(Boolean).join(", ");
  if (dn && !parsed.abilities.length && !f.specialAttacks) {
    for (const k of ["specialAttacks", "specialQualities"]) borrow(k);
    if (hl?.qualities && dn.f.specialQualities) keep.specialQualities = [isBlank(dn.f.specialQualities) ? "" : dn.f.specialQualities, hl.qualities].filter(Boolean).join(", ");
    const theirs = dn.abilities.filter((a) => a.text).map((a) => ({ name: a.name, kind: a.kind || "", text: String(a.text).slice(0, 1500) }));
    if (theirs.length) {
      usedDonor = true;
      abilities = [...theirs, ...abilities.filter((a) => !theirs.some((t) => t.name.toLowerCase() === a.name.toLowerCase()))];
    }
    if (usedDonor) {
      keep.hd = dn.f.hd || `${dn.hd || hd}d${die || prog.die}`;
      keep.abilities = dn.f.abilities || ABILITIES.map((k) => `${titleCase(k)} ${n(dn.src.abilities?.[k]?.value ?? 10)}`).join(", ");
      keep.sizeType = dn.f.sizeType || `${getSizeLabel(dSize || size)} ${typeText}`;
      if (dn.f.babGrapple) keep.babGrapple = dn.f.babGrapple;
      keep.name = dn.name;
    }
  }
  if (dn && !f.advancement) borrow("advancement");
  const q = keep.specialQualities || f.specialQualities || "";
  const def = mergeDefenses(typeDefenses(typeText, subtype), textDefenses(q, [...abilities, ...parsed.abilities], { strict: Boolean(q) && !isBlank(q) }));
  if (def.sr && !n(at.sr?.value)) set("system.attributes.sr.value", def.sr, "SR");
  if (def.dr.length && !(at.dr || []).some((r) => n(r?.amount))) set("system.attributes.dr", def.dr.map((r) => ({ ...r, source: "Monster" })), "DR");
  if (def.fastHealing && !n(at.fastHealing)) set("system.attributes.fastHealing", def.fastHealing, "fast healing");
  if (def.regeneration && !n(at.regeneration)) {
    set("system.attributes.regeneration", def.regeneration, "regeneration");
    if (def.regenerationBypass) set("system.attributes.regenerationBypass", def.regenerationBypass);
  }
  for (const e of ENERGY_TYPES) {
    const en = at.energy || {};
    if (def.resist[e] && !n(en.resist?.[e])) set(`system.attributes.energy.resist.${e}`, def.resist[e], "energy");
    if (def.immune[e] && !en.immune?.[e]) set(`system.attributes.energy.immune.${e}`, true, "energy");
    if (def.vulnerable[e] && !def.immune[e] && !def.resist[e] && !en.vulnerable?.[e]) set(`system.attributes.energy.vulnerable.${e}`, true, "energy");
  }
  for (const [k, v] of Object.entries(def.senses)) if (v && !src.traits?.senses?.[k]) set(`system.traits.senses.${k}`, v, "senses");

  // Keep what was read so runtime rules see the same data.
  for (const k of ["attack", "fullAttack", "melee", "ranged", "specialAttacks", "specialQualities", "advancement", "feats"]) {
    if (f[k] && !keep[k] && f[k] !== parsed.fields[k]) keep[k] = f[k];
  }
  if (full && !parsed.hasTable) for (const k of ["hd", "abilities", "sizeType", "babGrapple", "bab"]) if (f[k] && !keep[k]) keep[k] = f[k];
  for (const k of ["attack", "fullAttack"]) { const v = keep[k] || f[k]; if (v && tidyLine(v) !== v) keep[k] = tidyLine(v); }
  if (hl?.feats.length) keep.feats = [f.feats, ...hl.feats].filter(Boolean).join(", ");
  if (keep.name) { set(`${M}.name`, keep.name); delete keep.name; }
  if (Object.keys(keep).length) set(`${M}.fields`, { ...(rules.fields || {}), ...keep });
  if (abilities.length) set(`${M}.abilities`, abilities);
  set(`${M}.rebuilt`, true);

  let slas = [];
  if (!items.some((i) => i.type === "spell")) {
    slas = parseMonsterSlas(html, { ageRank: dragonAge(actor.name), listed: `${f.specialAttacks || ""} ${f.specialQualities || ""}`, hd, name: actor.name });
    if (!slas.length && dn && usedDonor) slas = parseMonsterSlas(dn.html, { ageRank: dragonAge(dn.name), listed: `${dn.f.specialAttacks || ""} ${dn.f.specialQualities || ""}`, hd: dn.hd, name: dn.name });
  }
  return { patch, items: out, slas, target, found: { attacks: out.length, estimated, filled, donor: usedDonor, missingAc: missingAc && !want } };
}

/** Correction for bonuses other rules add on top of a calibrated AC (such as racial natural armor). */
export function acCorrection(target, live, rules) {
  if (!target || !live || !rules?.ac) return null;
  const dn = target.normal - n(live.normal);
  const dt = target.touch != null ? target.touch - n(live.touch) : 0;
  const df = target.flatFooted != null ? target.flatFooted - n(live.flatFooted) - dn : 0;
  if (!dn && !dt && !df) return null;
  const ac = { ...rules.ac };
  if (dt) ac.misc = n(ac.misc) + dt;
  if (dn - dt) ac.armor = n(ac.armor) + dn - dt;
  return { [`${M}.ac`]: ac, [`${M}.flat`]: n(rules.flat) + df };
}

/** Apply a flat patch to plain data. */
export function applyPatch(obj, patch) {
  for (const [k, v] of Object.entries(patch)) {
    const ks = k.split(".");
    let c = obj;
    for (const x of ks.slice(0, -1)) c = c[x] ??= {};
    c[ks.at(-1)] = v;
  }
  return obj;
}
