/**
 * Pure 3.5e SRD spell automation resolver & mechanical helpers.
 * Maps spells to structured buffs, size changes, status conditions, damage,
 * healing, and temporary HP using a curated SRD registry plus a conservative
 * fallback parser for SRD descriptions and explicit `system.damage.parts`.
 *
 * Zero Foundry runtime globals so everything can be unit-tested directly with Node.
 */

import { extractSpellHeaderFields, parseSpellDuration } from "./spell-area.mjs";
import { normalizeBonusType } from "./house-rules.mjs";
import { powerAutomationSpec } from "./subsystems-powers.mjs";
import { ownsInfusion } from "./infusion-effects.mjs";
import { isArtificerInfusion } from "./infusion-items.mjs";
import { isPower } from "./subsystems-powers.mjs";
import { spellKey, spellMeta, srdSpell } from "./magic-meta.mjs";
import { decoratePlan, genericTouch, hasExtraBuff, hasExtraEffect, mergeMagicSpec, readSave, spellMetamagic } from "./magic-resolve.mjs";

const NAME_ALIASES = Object.freeze({
  enlarge: "enlarge person",
  reduce: "reduce person",
  "melf's acid arrow": "acid arrow",
  "improved invisibility": "invisibility, greater",
  "protection from chaos": "protection from evil",
  "protection from good": "protection from evil",
  "protection from law": "protection from evil",
  "magic circle against chaos": "magic circle against evil",
  "magic circle against good": "magic circle against evil",
  "magic circle against law": "magic circle against evil",
  "hold animal": "hold person",
  "hold monster": "hold person",
  "hold person, mass": "hold person",
  "hold monster, mass": "hold person",
  "charm monster": "charm person",
  "charm animal": "charm person",
  "daze monster": "daze",
  "deep slumber": "sleep",
  "confusion, lesser": "confusion",
  "enlarge person, mass": "enlarge person",
  "reduce person, mass": "reduce person",
  "bull's strength, mass": "bull's strength",
  "cat's grace, mass": "cat's grace",
  "bear's endurance, mass": "bear's endurance",
  "fox's cunning, mass": "fox's cunning",
  "owl's wisdom, mass": "owl's wisdom",
  "eagle's splendor, mass": "eagle's splendor",
  "invisibility, greater": "invisibility",
  "invisibility sphere": "invisibility",
  "invisibility, mass": "invisibility",
  "waves of fatigue": "touch of fatigue",
  "waves of exhaustion": "ray of exhaustion",
});

const WORD_NUMBERS = Object.freeze({
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  twentyfive: 25,
  thirty: 30,
});

/**
 * Normalize a spell name for registry lookup.
 * Handles curly quotes, whitespace, parenthetical suffixes, and
 * "Mass X" / "Greater X" / "Lesser X" -> "X, mass/greater/lesser".
 * @param {string} name
 * @returns {string}
 */
export function normalizeSpellName(name) {
  let s = String(name ?? "")
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, "\"")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!s) return "";

  // Strip trailing parenthetical tag like "(3.5)" or "(Heightened)"
  const stripped = s.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (stripped) s = stripped;

  const prefixMatch = s.match(/^(mass|greater|lesser|communal)\s+(.+)$/);
  if (prefixMatch) {
    s = `${prefixMatch[2]}, ${prefixMatch[1]}`;
  }
  return NAME_ALIASES[s] ?? s;
}

function invocationSpellAlias(spell, description = "") {
  const school = String(spell?.system?.school || "").trim().toLowerCase();
  const name = String(spell?.name || "");
  const looksInvocation = school === "invocation" || /\((least|lesser|greater|dark);/i.test(name);
  if (!looksInvocation) return "";
  const plain = String(description || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const match = plain.match(/\b(?:functions?|works?)\s+(?:as|like)\s+(?:the\s+)?([a-z][a-z'’\-\s,]{2,40}?)\s+spell\b/i);
  return match ? match[1].replace(/[’]/g, "'").trim() : "";
}

function decodeHtml(html) {
  return String(html ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&minus;/gi, "-")
    .replace(/&ndash;/gi, "-")
    .replace(/&mdash;/gi, "-")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;/gi, "'");
}

function stripStatBlockHeader(html) {
  const withoutTables = String(html ?? "").replace(/<table[\s\S]*?<\/table>/gi, " ");
  return decodeHtml(withoutTables.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function parseIntWord(tok) {
  if (tok == null) return null;
  const raw = String(tok).trim().toLowerCase().replace(/[-\s]/g, "");
  if (Object.prototype.hasOwnProperty.call(WORD_NUMBERS, raw)) return WORD_NUMBERS[raw];
  const n = parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

/**
 * Curated 3.5e SRD spell definitions.
 * Each factory receives clamped caster level `cl >= 1` and returns a partial effect spec:
 * - `harmless?: boolean`
 * - `hostile?: boolean`
 * - `modifiers?: Record<string, number | Record<string, number>>`
 * - `dynamicModifiers?: Record<string, { formula: string, sign: 1 | -1 }>`
 * - `conditions?: string[]`
 * - `damage?: { formula: string, damageType?: string, nonlethal?: boolean, halfOnSave?: boolean }`
 * - `heal?: { formula: string }`
 * - `tempHp?: { formula: string }`
 * - `defaultDurationRounds?: number | null`
 * - `notes?: string[]`
 * - `buffOnly?: boolean` (create buff item even if no numeric modifiers, e.g. for tracking)
 */
const SPELL_REGISTRY = {
  // --- Size & Transmutation Buffs ---
  "enlarge person": () => ({
    harmless: true,
    modifiers: { sizeSteps: 1, str: 2, dex: -2 },
    modifierTypes: { str: "size", dex: "size" },
    notes: [
      "Size increases 1 category (+2 size Str, −2 size Dex).",
      "Attack/AC (−1), grapple (+4), Hide (−4), reach, and weapon damage scale automatically.",
      "Affects humanoid creatures only (unwilling targets get a Fortitude save).",
    ],
  }),
  "reduce person": () => ({
    harmless: true,
    modifiers: { sizeSteps: -1, dex: 2, str: -2 },
    modifierTypes: { dex: "size", str: "size" },
    notes: [
      "Size decreases 1 category (+2 size Dex, −2 size Str).",
      "Attack/AC (+1), grapple (−4), Hide (+4), reach, and weapon damage scale automatically.",
      "Affects humanoid creatures only (unwilling targets get a Fortitude save).",
    ],
  }),
  "righteous might": (cl) => ({
    harmless: true,
    modifiers: { sizeSteps: 1, str: 4, con: 2, naturalArmor: 2 },
    modifierTypes: { str: "size", con: "size", naturalArmor: "enhancement" },
    notes: [
      "Size increases 1 category (+4 size Str, +2 size Con, +2 enhancement natural armor).",
      `Also grants DR ${cl >= 15 ? 9 : cl >= 12 ? 6 : 3}/evil or good (not auto-tracked).`,
    ],
  }),
  expansion: () => ({
    harmless: true,
    modifiers: { sizeSteps: 1, str: 2, dex: -2 },
    modifierTypes: { str: "size", dex: "size" },
    notes: ["Size increases 1 category (+2 size Str, −2 size Dex)."],
  }),
  compression: () => ({
    harmless: true,
    modifiers: { sizeSteps: -1, dex: 2, str: -2 },
    modifierTypes: { dex: "size", str: "size" },
    notes: ["Size decreases 1 category (+2 size Dex, −2 size Str)."],
  }),

  // --- Ability Score Buffs ---
  "bull's strength": () => ({
    harmless: true,
    modifiers: { str: 4 },
    modifierTypes: { str: "enhancement" },
    notes: ["+4 enhancement bonus to Strength."],
  }),
  "strength of stone": () => ({
    harmless: true,
    modifiers: { str: 8 },
    modifierTypes: { str: "enhancement" },
    notes: [
      "+8 enhancement bonus to Strength.",
      "Ends immediately if you lose contact with the ground.",
    ],
  }),
  "cat's grace": () => ({
    harmless: true,
    modifiers: { dex: 4 },
    modifierTypes: { dex: "enhancement" },
    notes: ["+4 enhancement bonus to Dexterity."],
  }),
  "bear's endurance": () => ({
    harmless: true,
    modifiers: { con: 4 },
    modifierTypes: { con: "enhancement" },
    notes: ["+4 enhancement bonus to Constitution (+2 HP per HD while active)."],
  }),
  "fox's cunning": () => ({
    harmless: true,
    modifiers: { int: 4 },
    modifierTypes: { int: "enhancement" },
    notes: ["+4 enhancement bonus to Intelligence (does not grant bonus skill points or spells)."],
  }),
  "owl's wisdom": () => ({
    harmless: true,
    modifiers: { wis: 4 },
    modifierTypes: { wis: "enhancement" },
    notes: ["+4 enhancement bonus to Wisdom (does not grant bonus spells)."],
  }),
  "eagle's splendor": () => ({
    harmless: true,
    modifiers: { cha: 4 },
    modifierTypes: { cha: "enhancement" },
    notes: ["+4 enhancement bonus to Charisma."],
  }),
  rage: () => ({
    harmless: true,
    modifiers: { str: 2, con: 2, will: 1, ac: -2 },
    modifierTypes: { str: "morale", con: "morale", will: "morale" },
    notes: ["+2 morale Str, +2 morale Con, +1 morale Will, −2 AC."],
  }),

  // --- AC & Protection Buffs ---
  "mage armor": () => ({
    harmless: true,
    modifiers: { armor: 4 },
    modifierTypes: { armor: "armor" },
    notes: ["+4 armor bonus to AC (does not stack with worn armor unless All Bonuses Stack is enabled)."],
  }),
  "mage armor, greater": () => ({
    harmless: true,
    modifiers: { armor: 6 },
    modifierTypes: { armor: "armor" },
    notes: ["+6 armor bonus to AC."],
  }),
  shield: () => ({
    harmless: true,
    modifiers: { shield: 4 },
    modifierTypes: { shield: "shield" },
    notes: ["+4 shield bonus to AC; negates Magic Missile directed at you."],
  }),
  "shield of faith": (cl) => {
    const b = clamp(2 + Math.floor(cl / 6), 2, 5);
    return {
      harmless: true,
      modifiers: { deflection: b },
      modifierTypes: { deflection: "deflection" },
      notes: [`+${b} deflection bonus to AC.`],
    };
  },
  barkskin: (cl) => {
    const b = clamp(2 + Math.floor(Math.max(0, cl - 3) / 3), 2, 5);
    return {
      harmless: true,
      modifiers: { naturalArmor: b },
      modifierTypes: { naturalArmor: "enhancement" },
      notes: [`+${b} enhancement bonus to natural armor.`],
    };
  },
  "protection from evil": () => ({
    harmless: true,
    modifiers: { deflection: 2, fort: 2, ref: 2, will: 2 },
    modifierTypes: { deflection: "deflection", fort: "resistance", ref: "resistance", will: "resistance" },
    notes: ["+2 deflection AC & +2 resistance saves (RAW: against attacks/effects from chosen alignment)."],
  }),
  "magic circle against evil": () => ({
    harmless: true,
    modifiers: { deflection: 2, fort: 2, ref: 2, will: 2 },
    modifierTypes: { deflection: "deflection", fort: "resistance", ref: "resistance", will: "resistance" },
    notes: ["+2 deflection AC & +2 resistance saves (10-ft radius; RAW: vs chosen alignment)."],
  }),
  "shield other": () => ({
    harmless: true,
    modifiers: { deflection: 1, fort: 1, ref: 1, will: 1 },
    modifierTypes: { deflection: "deflection", fort: "resistance", ref: "resistance", will: "resistance" },
    notes: ["+1 deflection AC & +1 resistance saves; half damage redirected to caster."],
  }),
  blur: () => ({
    harmless: true,
    buffOnly: true,
    notes: ["20% concealment miss chance against attacks."],
  }),
  displacement: () => ({
    harmless: true,
    buffOnly: true,
    notes: ["50% concealment miss chance against attacks."],
  }),
  "mirror image": (cl) => ({
    harmless: true,
    buffOnly: true,
    notes: [`Creates 1d4 + ${Math.min(8, Math.floor(cl / 3))} illusory figments.`],
  }),
  stoneskin: (cl) => ({
    harmless: true,
    buffOnly: true,
    notes: [`DR 10/adamantine until ${Math.min(150, cl * 10)} points of damage absorbed.`],
  }),

  // --- Combat & Morale Buffs ---
  haste: () => ({
    harmless: true,
    modifiers: { attack: 1, dodge: 1, ref: 1, landSpeed: 30 },
    modifierTypes: { dodge: "dodge", ref: "dodge", landSpeed: "enhancement" },
    notes: [
      "+1 attack, +1 dodge AC, +1 Reflex, +30 ft land speed (max double base speed).",
      "Grants 1 extra attack at highest BAB during a full attack.",
    ],
  }),
  bless: () => ({
    harmless: true,
    modifiers: { attack: 1 },
    modifierTypes: { attack: "morale" },
    notes: ["+1 morale bonus on attack rolls (and on saves against fear)."],
  }),
  aid: (cl) => ({
    harmless: true,
    modifiers: { attack: 1 },
    modifierTypes: { attack: "morale" },
    tempHp: { formula: `1d8 + ${Math.min(10, cl)}` },
    notes: ["+1 morale bonus on attack rolls (and saves vs fear) plus temporary HP."],
  }),
  prayer: () => ({
    harmless: true,
    modifiers: { attack: 1, damage: 1, fort: 1, ref: 1, will: 1, allSkills: 1 },
    modifierTypes: { attack: "luck", damage: "luck", fort: "luck", ref: "luck", will: "luck", allSkills: "luck" },
    notes: ["+1 luck bonus on attacks, weapon damage, saves, and skills (foes take −1)."],
  }),
  heroism: () => ({
    harmless: true,
    modifiers: { attack: 2, fort: 2, ref: 2, will: 2, allSkills: 2 },
    modifierTypes: { attack: "morale", fort: "morale", ref: "morale", will: "morale", allSkills: "morale" },
    notes: ["+2 morale bonus on attack rolls, saves, and skill checks."],
  }),
  "heroism, greater": (cl) => ({
    harmless: true,
    modifiers: { attack: 4, fort: 4, ref: 4, will: 4, allSkills: 4 },
    modifierTypes: { attack: "morale", fort: "morale", ref: "morale", will: "morale", allSkills: "morale" },
    tempHp: { formula: String(Math.min(20, cl)) },
    notes: ["+4 morale bonus on attacks, saves, and skills; immunity to fear; temporary HP."],
  }),
  "good hope": () => ({
    harmless: true,
    modifiers: { attack: 2, damage: 2, fort: 2, ref: 2, will: 2, allSkills: 2 },
    modifierTypes: { attack: "morale", damage: "morale", fort: "morale", ref: "morale", will: "morale", allSkills: "morale" },
    notes: ["+2 morale bonus on attacks, weapon damage, saves, and skill checks."],
  }),
  "divine favor": (cl) => {
    const b = clamp(Math.floor(cl / 3), 1, 3);
    return {
      harmless: true,
      modifiers: { attack: b, damage: b },
      modifierTypes: { attack: "luck", damage: "luck" },
      notes: [`+${b} luck bonus on attack and weapon damage rolls.`],
    };
  },
  "divine power": (cl) => ({
    harmless: true,
    modifiers: { str: 6 },
    modifierTypes: { str: "enhancement" },
    tempHp: { formula: String(cl) },
    notes: ["+6 enhancement Str & +1 temp HP/CL; BAB becomes equal to character level (adjust manually if lower)."],
  }),
  "true strike": () => ({
    harmless: true,
    modifiers: { attack: 20 },
    modifierTypes: { attack: "insight" },
    notes: ["+20 insight bonus on your next single attack roll; ignores concealment."],
  }),
  "expeditious retreat": () => ({
    harmless: true,
    modifiers: { landSpeed: 30 },
    modifierTypes: { landSpeed: "enhancement" },
    notes: ["+30 ft enhancement bonus to base land speed."],
  }),
  longstrider: () => ({
    harmless: true,
    modifiers: { landSpeed: 10 },
    modifierTypes: { landSpeed: "enhancement" },
    notes: ["+10 ft enhancement bonus to base land speed."],
  }),
  jump: (cl) => {
    const b = cl >= 9 ? 30 : cl >= 5 ? 20 : 10;
    return {
      harmless: true,
      modifiers: { skills: { jmp: b } },
      modifierTypes: { skills: { jmp: "enhancement" } },
      notes: [`+${b} enhancement bonus on Jump checks.`],
    };
  },
  guidance: () => ({
    harmless: true,
    modifiers: { attack: 1 },
    modifierTypes: { attack: "competence" },
    notes: ["+1 competence bonus on one attack roll, saving throw, or skill check."],
  }),
  resistance: () => ({
    harmless: true,
    modifiers: { fort: 1, ref: 1, will: 1 },
    modifierTypes: { fort: "resistance", ref: "resistance", will: "resistance" },
    notes: ["+1 resistance bonus on saving throws."],
  }),
  foresight: () => ({
    harmless: true,
    modifiers: { insight: 2, ref: 2 },
    modifierTypes: { insight: "insight", ref: "insight" },
    notes: ["+2 insight bonus to AC and Reflex saves; never surprised or flat-footed."],
  }),
  nerveskitter: () => ({
    harmless: true,
    modifiers: { init: 5 },
    notes: ["+5 bonus on initiative check."],
  }),
  invisibility: () => ({
    harmless: true,
    conditions: ["invisible"],
    notes: ["Target becomes invisible."],
  }),

  // --- Temporary HP Only ---
  virtue: () => ({
    harmless: true,
    tempHp: { formula: "1" },
  }),
  "false life": (cl) => ({
    harmless: true,
    tempHp: { formula: `1d10 + ${Math.min(10, cl)}` },
  }),

  // --- Debuffs & Status Conditions ---
  slow: () => ({
    hostile: true,
    modifiers: { attack: -1, ac: -1, ref: -1 },
    conditions: ["slowed"],
    notes: ["−1 attack, −1 AC, −1 Reflex; staggered (single move or standard action) and half speed."],
  }),
  bane: () => ({
    hostile: true,
    modifiers: { attack: -1 },
    notes: ["−1 penalty on attack rolls (and saves vs fear)."],
  }),
  "crushing despair": () => ({
    hostile: true,
    modifiers: { attack: -2, damage: -2, fort: -2, ref: -2, will: -2, allSkills: -2 },
    notes: ["−2 penalty on attacks, weapon damage, saves, and skill checks."],
  }),
  "ray of enfeeblement": (cl) => ({
    hostile: true,
    dynamicModifiers: { str: { formula: `1d6 + ${Math.min(5, Math.floor(cl / 2))}`, sign: -1 } },
    notes: ["Strength penalty (cannot reduce Str below 1)."],
  }),
  "bestow curse": () => ({
    hostile: true,
    modifiers: { attack: -4, fort: -4, ref: -4, will: -4, allSkills: -4 },
    notes: ["Applied −4 penalty variant (alternate options: −6 to one ability or 50% no action)."],
  }),
  "blindness/deafness": () => ({
    hostile: true,
    conditions: ["blinded"],
    notes: ["Applied Blinded (swap to Deafened on the target if deafness was chosen)."],
  }),
  glitterdust: () => ({
    hostile: true,
    conditions: ["blinded"],
    notes: ["Blinded; also outlines invisible creatures and applies −40 Hide."],
  }),
  "power word blind": () => ({
    hostile: true,
    conditions: ["blinded"],
  }),
  "power word stun": () => ({
    hostile: true,
    conditions: ["stunned"],
  }),
  daze: () => ({
    hostile: true,
    conditions: ["dazed"],
  }),
  flare: () => ({
    hostile: true,
    conditions: ["dazzled"],
  }),
  "hold person": () => ({
    hostile: true,
    conditions: ["paralyzed"],
    notes: ["Target is paralyzed (new Will save each round as a full-round action)."],
  }),
  sleep: () => ({
    hostile: true,
    conditions: ["unconscious"],
    notes: ["Affects up to 4 HD of creatures (lowest HD first)."],
  }),
  entangle: () => ({
    hostile: true,
    conditions: ["entangled"],
  }),
  doom: () => ({
    hostile: true,
    conditions: ["shaken"],
  }),
  scare: () => ({
    hostile: true,
    conditions: ["shaken"],
    notes: ["Frightened on failed save, shaken for 1 round on successful save (up to 5 HD)."],
  }),
  "cause fear": () => ({
    hostile: true,
    conditions: ["frightened"],
    notes: ["Frightened 1d4 rounds on failed save (shaken 1 round on save)."],
  }),
  fear: () => ({
    hostile: true,
    conditions: ["panicked"],
    notes: ["Panicked on failed save (shaken 1 round on save)."],
  }),
  confusion: () => ({
    hostile: true,
    conditions: ["confused"],
  }),
  "charm person": () => ({
    hostile: true,
    conditions: ["charmed"],
  }),
  "touch of fatigue": () => ({
    hostile: true,
    conditions: ["fatigued"],
  }),
  "ray of exhaustion": () => ({
    hostile: true,
    conditions: ["exhausted"],
  }),
  "stinking cloud": () => ({
    hostile: true,
    conditions: ["nauseated"],
  }),
  "ghoul touch": () => ({
    hostile: true,
    conditions: ["paralyzed"],
  }),
  "flesh to stone": () => ({
    hostile: true,
    conditions: ["petrified"],
  }),

  // --- Healing ---
  "cure minor wounds": () => ({ harmless: true, heal: { formula: "1" } }),
  "cure light wounds": (cl) => ({ harmless: true, heal: { formula: `1d8 + ${Math.min(5, cl)}` } }),
  "cure moderate wounds": (cl) => ({ harmless: true, heal: { formula: `2d8 + ${Math.min(10, cl)}` } }),
  "cure serious wounds": (cl) => ({ harmless: true, heal: { formula: `3d8 + ${Math.min(15, cl)}` } }),
  "cure critical wounds": (cl) => ({ harmless: true, heal: { formula: `4d8 + ${Math.min(20, cl)}` } }),
  "cure light wounds, mass": (cl) => ({ harmless: true, heal: { formula: `1d8 + ${Math.min(25, cl)}` } }),
  "cure moderate wounds, mass": (cl) => ({ harmless: true, heal: { formula: `2d8 + ${Math.min(30, cl)}` } }),
  "cure serious wounds, mass": (cl) => ({ harmless: true, heal: { formula: `3d8 + ${Math.min(35, cl)}` } }),
  "cure critical wounds, mass": (cl) => ({ harmless: true, heal: { formula: `4d8 + ${Math.min(40, cl)}` } }),
  heal: (cl) => ({ harmless: true, heal: { formula: String(Math.min(150, cl * 10)) } }),
  "heal, mass": (cl) => ({ harmless: true, heal: { formula: String(Math.min(250, cl * 10)) } }),

  // --- Damage ---
  "magic missile": (cl) => {
    const missiles = clamp(1 + Math.floor((cl - 1) / 2), 1, 5);
    return {
      hostile: true,
      damage: { formula: `${missiles}d4 + ${missiles}`, damageType: "force" },
      notes: [`${missiles} missile${missiles === 1 ? "" : "s"} (1d4+1 force each, auto-hit, no save).`],
    };
  },
  "burning hands": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(5, cl)}d4`, damageType: "fire", halfOnSave: true },
  }),
  "shocking grasp": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(5, cl)}d6`, damageType: "electricity" },
  }),
  "acid splash": () => ({
    hostile: true,
    damage: { formula: "1d3", damageType: "acid" },
  }),
  "ray of frost": () => ({
    hostile: true,
    damage: { formula: "1d3", damageType: "cold" },
  }),
  "disrupt undead": () => ({
    hostile: true,
    damage: { formula: "1d6", damageType: "positive" },
  }),
  "inflict minor wounds": () => ({
    hostile: true,
    damage: { formula: "1", damageType: "negative" },
  }),
  "inflict light wounds": (cl) => ({
    hostile: true,
    damage: { formula: `1d8 + ${Math.min(5, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict moderate wounds": (cl) => ({
    hostile: true,
    damage: { formula: `2d8 + ${Math.min(10, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict serious wounds": (cl) => ({
    hostile: true,
    damage: { formula: `3d8 + ${Math.min(15, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict critical wounds": (cl) => ({
    hostile: true,
    damage: { formula: `4d8 + ${Math.min(20, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict light wounds, mass": (cl) => ({
    hostile: true,
    damage: { formula: `1d8 + ${Math.min(25, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict moderate wounds, mass": (cl) => ({
    hostile: true,
    damage: { formula: `2d8 + ${Math.min(30, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict serious wounds, mass": (cl) => ({
    hostile: true,
    damage: { formula: `3d8 + ${Math.min(35, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  "inflict critical wounds, mass": (cl) => ({
    hostile: true,
    damage: { formula: `4d8 + ${Math.min(40, cl)}`, damageType: "negative", halfOnSave: true },
  }),
  harm: (cl) => ({
    hostile: true,
    damage: { formula: String(Math.min(150, cl * 10)), damageType: "negative", halfOnSave: true },
    notes: ["Cannot reduce target below 1 HP (adjust manually if it would)."],
  }),
  fireball: (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(10, cl)}d6`, damageType: "fire", halfOnSave: true },
  }),
  "delayed blast fireball": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(20, cl)}d6`, damageType: "fire", halfOnSave: true },
  }),
  "lightning bolt": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(10, cl)}d6`, damageType: "electricity", halfOnSave: true },
  }),
  "scorching ray": (cl) => {
    const rays = cl >= 11 ? 3 : cl >= 7 ? 2 : 1;
    return {
      hostile: true,
      damage: { formula: `${rays * 4}d6`, damageType: "fire" },
      notes: [`${rays} ray${rays === 1 ? "" : "s"} of 4d6 fire (combined total; requires ranged touch).`],
    };
  },
  "acid arrow": (cl) => {
    const rds = 1 + Math.floor(cl / 3);
    return {
      hostile: true,
      damage: { formula: "2d4", damageType: "acid" },
      notes: [`Deals 2d4 acid immediately; repeats for ${rds} total round${rds === 1 ? "" : "s"}.`],
    };
  },
  "sound burst": () => ({
    hostile: true,
    damage: { formula: "1d8", damageType: "sonic" },
    conditions: ["stunned"],
    notes: ["1d8 sonic damage; Fortitude negates 1-round stun."],
  }),
  "flaming sphere": () => ({
    hostile: true,
    damage: { formula: "2d6", damageType: "fire" },
  }),
  "searing light": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.max(1, Math.min(5, Math.floor(cl / 2)))}d8`, damageType: "radiant" },
    notes: ["1d8 per 2 CL (1d6/CL vs undead, 1d8/CL vs sunlight-vulnerable undead)."],
  }),
  "ice storm": () => ({
    hostile: true,
    damage: { formula: "3d6 + 2d6", damageType: "cold" },
    notes: ["3d6 bludgeoning + 2d6 cold damage (no save)."],
  }),
  "cone of cold": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(15, cl)}d6`, damageType: "cold", halfOnSave: true },
  }),
  "flame strike": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(15, cl)}d6`, damageType: "fire", halfOnSave: true },
    notes: ["Half fire damage, half divine power (not subject to fire resistance)."],
  }),
  "chain lightning": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(20, cl)}d6`, damageType: "electricity", halfOnSave: true },
  }),
  "fire storm": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(20, cl)}d6`, damageType: "fire", halfOnSave: true },
  }),
  "polar ray": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(25, cl)}d6`, damageType: "cold" },
  }),
  disintegrate: (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(40, cl * 2)}d6`, damageType: "force" },
    notes: ["On a successful Fortitude save, deals 5d6 damage instead."],
  }),
  "horrid wilting": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(20, cl)}d6`, damageType: "negative", halfOnSave: true },
  }),
  "blade barrier": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.min(15, cl)}d6`, damageType: "slashing", halfOnSave: true },
  }),
  "call lightning": () => ({
    hostile: true,
    damage: { formula: "3d6", damageType: "electricity", halfOnSave: true },
    notes: ["3d10 electricity if cast outdoors in a stormy area."],
  }),
  "call lightning storm": () => ({
    hostile: true,
    damage: { formula: "5d6", damageType: "electricity", halfOnSave: true },
  }),
  "chill touch": () => ({
    hostile: true,
    damage: { formula: "1d6", damageType: "negative" },
    notes: ["Plus 1 point of Strength damage on failed Fortitude save."],
  }),
  "produce flame": (cl) => ({
    hostile: true,
    damage: { formula: `1d6 + ${Math.min(5, cl)}`, damageType: "fire" },
  }),
  "vampiric touch": (cl) => ({
    hostile: true,
    damage: { formula: `${Math.max(1, Math.min(10, Math.floor(cl / 2)))}d6`, damageType: "negative" },
    notes: ["Caster gains temporary HP equal to damage dealt."],
  }),
  "meteor swarm": () => ({
    hostile: true,
    damage: { formula: "24d6", damageType: "fire", halfOnSave: true },
    notes: ["4 spheres × 6d6 fire (plus 2d6 bludgeoning on direct ranged touch hits)."],
  }),
  sunburst: () => ({
    hostile: true,
    damage: { formula: "6d6", damageType: "radiant", halfOnSave: true },
    conditions: ["blinded"],
  }),
};

/**
 * Parse a spell's saving throw header/derived info.
 * @param {string} saveHeader
 * @param {object} [derived]
 */
export function parseSpellSaveInfo(saveHeader = "", derived = {}) {
  const raw = String(saveHeader ?? "").trim();
  const lower = raw.toLowerCase();
  const none = /^none\b/.test(lower) || String(derived?.saveAbility || "").toLowerCase() === "none";
  let ability = String(derived?.saveAbility || "").trim().toLowerCase();
  if (!ability || ability === "none") {
    if (/\bfortitude\b|\bfort\b/.test(lower)) ability = "fort";
    else if (/\breflex\b|\bref\b/.test(lower)) ability = "ref";
    else if (/\bwill\b/.test(lower)) ability = "will";
    else ability = "";
  }
  if (none) ability = "";
  const harmless = /\(harmless\)/.test(lower);
  const half = Boolean(derived?.halfOnSave) || /\bhalf\b/.test(lower);
  const negates = !half && /\bnegates\b/.test(lower);
  const partial = !half && !negates && /\bpartial\b/.test(lower);
  return { ability, harmless, half, negates, partial, raw };
}

function parseDamageTypeNear(snippet) {
  const s = String(snippet ?? "").toLowerCase();
  for (const t of ["fire", "cold", "acid", "electricity", "sonic", "force", "nonlethal", "positive", "negative", "bludgeoning", "piercing", "slashing", "divine"]) {
    if (new RegExp(`\\b${t}\\b`).test(s)) return t;
  }
  return "";
}

function parseGenericDamageOrHeal(bodyText, cl) {
  const text = String(bodyText ?? "");
  if (!text) return null;

  // 1. Healing: "cures 1d8 points of damage +1 point per caster level (maximum +5)"
  const healRe = /\b(?:cures?|heals?)\s+(\d+d\d+|\d+)(?:\s*\+\s*(\d+))?\s*(?:points?\s+of\s+(?:damage|hit points?)|hit points?)(?:\s*(?:\+|plus)\s*(\d+)\s*(?:points?)?\s*(?:\/|per)\s*(?:caster\s+)?level(?:\s*\((?:max(?:imum)?\.?\s*\+?\s*(\d+))\))?)?/i;
  const hm = text.match(healRe);
  if (hm) {
    let formula = hm[1];
    if (hm[2]) formula += ` + ${hm[2]}`;
    if (hm[3]) {
      const per = parseInt(hm[3], 10) || 1;
      const cap = hm[4] ? parseInt(hm[4], 10) : Infinity;
      const bonus = Math.min(cap, per * cl);
      if (bonus > 0) formula += ` + ${bonus}`;
    }
    return { harmless: true, heal: { formula } };
  }

  // 2. Temporary HP: "gains 1d10 temporary hit points +1 point per caster level (maximum +10)"
  const tempRe = /\bgains?\s+(\d+d\d+|\d+)(?:\s*\+\s*(\d+))?\s*temporary\s+hit\s+points?(?:\s*(?:\+|plus)\s*(\d+)\s*(?:points?)?\s*(?:\/|per)\s*(?:caster\s+)?level(?:\s*\((?:max(?:imum)?\.?\s*\+?\s*(\d+))\))?)?/i;
  const tm = text.match(tempRe);
  if (tm) {
    let formula = tm[1];
    if (tm[2]) formula += ` + ${tm[2]}`;
    if (tm[3]) {
      const per = parseInt(tm[3], 10) || 1;
      const cap = tm[4] ? parseInt(tm[4], 10) : Infinity;
      const bonus = Math.min(cap, per * cl);
      if (bonus > 0) formula += ` + ${bonus}`;
    }
    return { harmless: true, tempHp: { formula } };
  }

  // 3. Scaling damage: "deals 1d6 points of fire damage per caster level (maximum 10d6)"
  const scaleDmgRe = /\b(?:deals?|inflicts?|takes?|suffers?)\s+(\d+)d(\d+)\s+points?\s+of\s+(?:([a-z]+)\s+)?damage\s+per\s+(?:(\d+|two|three|four|five)\s+)?(?:caster\s+)?levels?(?:\s*\((?:max(?:imum)?\.?\s*(\d+)d\d+)\))?/i;
  const sm = text.match(scaleDmgRe);
  if (sm) {
    const baseDice = parseInt(sm[1], 10) || 1;
    const sides = parseInt(sm[2], 10) || 6;
    const dtype = parseDamageTypeNear(sm[3] || "");
    const step = parseIntWord(sm[4]) || 1;
    const capDice = sm[5] ? parseInt(sm[5], 10) : Infinity;
    const totalDice = Math.max(baseDice, Math.min(capDice, baseDice * Math.floor(cl / step)));
    return {
      hostile: true,
      damage: {
        formula: `${totalDice}d${sides}`,
        damageType: dtype === "nonlethal" ? "" : dtype,
        nonlethal: dtype === "nonlethal",
      },
    };
  }

  // 4. Flat damage: "deals 2d6 points of acid damage" or "deals 1d4+1 points of force damage"
  const flatDmgRe = /\b(?:deals?|inflicts?|takes?|suffers?)\s+(\d+d\d+(?:\s*[+-]\s*\d+)?)\s+points?\s+of\s+(?:([a-z]+)\s+)?damage\b/i;
  const fm = text.match(flatDmgRe);
  if (fm) {
    const dtype = parseDamageTypeNear(fm[2] || "");
    return {
      hostile: true,
      damage: {
        formula: fm[1].replace(/\s+/g, " ").trim(),
        damageType: dtype === "nonlethal" ? "" : dtype,
        nonlethal: dtype === "nonlethal",
      },
    };
  }

  return null;
}

const ABILITY_NAME_TO_KEY = Object.freeze({
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
});

const AC_BONUS_TYPE_TO_KEY = Object.freeze({
  armor: "armor",
  shield: "shield",
  natural: "naturalArmor",
  "natural armor": "naturalArmor",
  deflection: "deflection",
  dodge: "dodge",
  insight: "insight",
  luck: "luck",
  sacred: "sacred",
  profane: "profane",
  circumstance: "circumstance",
  morale: "morale",
});

const BONUS_TYPE_WORDS =
  "enhancement|morale|sacred|profane|luck|insight|circumstance|alchemical|competence|resistance|deflection|dodge|armor|shield|natural\\s+armor|natural|size|inherent|racial";

const BONUS_TARGET_WORDS =
  "strength|dexterity|constitution|intelligence|wisdom|charisma|armor\\s+class|ac|natural\\s+armor|all\\s+saving\\s+throws|saving\\s+throws|fortitude\\s+saves?|reflex\\s+saves?|will\\s+saves?|melee\\s+attack\\s+rolls?|ranged\\s+attack\\s+rolls?|attack\\s+rolls?|damage\\s+rolls?|initiative(?:\\s+checks?)?|grapple\\s+checks?";

function mapBonusTarget(target, bonusType = "") {
  if (Object.prototype.hasOwnProperty.call(ABILITY_NAME_TO_KEY, target)) {
    return { keys: [ABILITY_NAME_TO_KEY[target]], prep: "to", label: `${target[0].toUpperCase()}${target.slice(1)}` };
  }
  if (target === "natural armor") {
    return { keys: ["naturalArmor"], prep: "to", label: "natural armor" };
  }
  if (target === "ac" || target === "armor class") {
    return { keys: [AC_BONUS_TYPE_TO_KEY[bonusType] || "ac"], prep: "to", label: "AC" };
  }
  if (target === "saving throws" || target === "all saving throws") {
    return { keys: ["fort", "ref", "will"], prep: "on", label: "saving throws" };
  }
  if (target.startsWith("fortitude")) return { keys: ["fort"], prep: "on", label: "Fortitude saves" };
  if (target.startsWith("reflex")) return { keys: ["ref"], prep: "on", label: "Reflex saves" };
  if (target.startsWith("will")) return { keys: ["will"], prep: "on", label: "Will saves" };
  if (target.startsWith("melee attack")) return { keys: ["meleeAttack"], prep: "on", label: "melee attack rolls" };
  if (target.startsWith("ranged attack")) return { keys: ["rangedAttack"], prep: "on", label: "ranged attack rolls" };
  if (target.startsWith("attack")) return { keys: ["attack"], prep: "on", label: "attack rolls" };
  if (target.startsWith("damage")) return { keys: ["damage"], prep: "on", label: "damage rolls" };
  if (target.startsWith("initiative")) return { keys: ["init"], prep: "on", label: "initiative" };
  if (target.startsWith("grapple")) return { keys: ["grapple"], prep: "on", label: "grapple checks" };
  return null;
}

/**
 * Conservative fallback parser for unconditional numeric buff bonuses in non-SRD
 * spell descriptions (e.g. "You gain a +8 enhancement bonus to Strength.").
 * Skips conditional bonuses ("against fear", "to resist") and scaling text ("per level").
 * @param {string} bodyText
 */
function parseGenericBuffModifiers(bodyText) {
  const text = String(bodyText ?? "");
  if (!text) return null;

  const re = new RegExp(
    `\\b(?:gains?|grants?|receives?)\\s+(?:(?:a|an)\\s+)?\\+(\\d+)\\s+(?:(${BONUS_TYPE_WORDS})\\s+)?bonus\\s+(?:to|on)\\s+(?:(?:your|his|her|its|their|the\\s+(?:subject's|target's|recipient's|creature's))\\s+)?(${BONUS_TARGET_WORDS})\\b(?!\\s+(?:against|vs\\.?|versus|to\\s+resist|on\\s+checks|for\\s+every|per\\b))`,
    "gi",
  );

  const modifiers = {};
  const modifierTypes = {};
  const notes = [];
  let match;
  while ((match = re.exec(text)) !== null) {
    const val = parseInt(match[1], 10);
    if (!Number.isFinite(val) || val <= 0 || val > 30) continue;
    const rawBonusType = String(match[2] || "").replace(/\s+/g, " ").trim().toLowerCase();
    const normBonusType = normalizeBonusType(rawBonusType);
    const target = String(match[3] || "").replace(/\s+/g, " ").trim().toLowerCase();
    const mapped = mapBonusTarget(target, rawBonusType);
    if (!mapped) continue;

    for (const key of mapped.keys) {
      const prev = Number(modifiers[key]) || 0;
      if (val >= prev) {
        modifiers[key] = val;
        if (normBonusType) modifierTypes[key] = normBonusType;
      }
    }
    const typeLabel = rawBonusType ? `${rawBonusType} ` : "";
    notes.push(`+${val} ${typeLabel}bonus ${mapped.prep} ${mapped.label}.`);
  }

  if (!Object.keys(modifiers).length) return null;
  return {
    harmless: true,
    modifiers,
    ...(Object.keys(modifierTypes).length ? { modifierTypes } : {}),
    notes,
  };
}

/**
 * Extract bonus types from a legacy buff's HTML/plain description (e.g. "+6 enhancement bonus to Strength.").
 * Only informs types for modifier keys already present on the buff; never creates new modifiers.
 * @param {string} html
 * @returns {Record<string, string>}
 */
function inferModifierTypesFromDescription(html) {
  const plain = decodeHtml(String(html ?? "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return {};

  const re = new RegExp(
    `\\+\\d+\\s+(${BONUS_TYPE_WORDS})\\s+bonus\\s+(?:to|on)\\s+(?:(?:your|his|her|its|their|the\\s+(?:subject's|target's|recipient's|creature's))\\s+)?(${BONUS_TARGET_WORDS})\\b`,
    "gi",
  );
  const out = {};
  let match;
  while ((match = re.exec(plain)) !== null) {
    const rawBonusType = String(match[1] || "").replace(/\s+/g, " ").trim().toLowerCase();
    const normBonusType = normalizeBonusType(rawBonusType);
    if (!normBonusType) continue;
    const target = String(match[2] || "").replace(/\s+/g, " ").trim().toLowerCase();
    const mapped = mapBonusTarget(target, rawBonusType);
    if (!mapped) continue;
    for (const key of mapped.keys) {
      if (!out[key]) out[key] = normBonusType;
    }
  }
  return out;
}

/**
 * Resolve bonus types for a buff item, preferring explicit `system.modifierTypes`
 * and `system.bonusType`, then falling back to `SPELL_REGISTRY` lookup and
 * parsed bonus-type phrases in `system.description` so legacy buffs on existing
 * actors respect RAW 3.5e stacking without needing to be re-applied.
 *
 * @param {object} item - Buff Item document or plain object `{ name, system, flags }`
 * @returns {{ modifierTypes: Record<string, any>, defaultType: string }}
 */
export function resolveBuffModifierTypes(item) {
  const sys = item?.system || {};
  const explicit = sys.modifierTypes && typeof sys.modifierTypes === "object" ? sys.modifierTypes : null;
  const defaultType = normalizeBonusType(sys.bonusType);

  let inferred = {};
  const flagSpellName = item?.flags?.["cts-dnd-35"]?.spellAutomation?.spellName;
  const normName = normalizeSpellName(flagSpellName || item?.name || "");
  if (normName && Object.prototype.hasOwnProperty.call(SPELL_REGISTRY, normName)) {
    const spec = SPELL_REGISTRY[normName](1);
    if (spec?.modifierTypes && typeof spec.modifierTypes === "object") {
      inferred = structuredClone(spec.modifierTypes);
    }
  } else if (sys.description) {
    const rawDesc = typeof sys.description === "object" ? String(sys.description.value ?? "") : String(sys.description ?? "");
    if (rawDesc) {
      inferred = inferModifierTypesFromDescription(rawDesc);
    }
  }

  const merged = { ...inferred };
  if (inferred.skills && typeof inferred.skills === "object") {
    merged.skills = { ...inferred.skills };
  }
  if (explicit) {
    for (const [k, v] of Object.entries(explicit)) {
      if (k === "skills" && v && typeof v === "object") {
        merged.skills = { ...(merged.skills || {}), ...v };
      } else {
        merged[k] = v;
      }
    }
  }
  return { modifierTypes: merged, defaultType };
}

/**
 * Resolve a spell's automated effect plan.
 * Returns `null` if the spell has no recognized automated effect.
 *
 * @param {object} spell - Spell Item document or plain object `{ name, img, system }`
 * @param {number} [casterLevel=1]
 * @param {{ extended?: boolean }} [opts]
 */
export function resolveSpellAutomation(spell, casterLevel = 1, { extended = false } = {}) {
  if (!spell) return null;
  const sys = spell.system || {};
  const derived = sys.derived || {};
  const cl = Math.max(1, Math.floor(Number(casterLevel) || Number(derived.casterLevel) || 1));
  const descRaw = typeof sys.description === "object" ? String(sys.description?.value ?? "") : String(sys.description ?? "");
  const headers = extractSpellHeaderFields(descRaw);
  const mm = sys.metamagic || {};
  const isExtended = extended || mm.extend === true || mm.extend === "true";
  const isEmpowered = Boolean(derived.empower) || mm.empower === true || mm.empower === "true";

  const custom = Boolean(sys.automation && typeof sys.automation === "object" && Object.keys(sys.automation).length > 0);
  const foreign = (isPower({ type: "spell", system: sys }) && !/psionicspells/i.test(String(sys.source || ""))) || isArtificerInfusion(spell);
  let meta = spellMeta({ name: spell.name, system: sys });
  if (foreign) meta = { ...meta, known: false, isPower: meta.isPower || !isArtificerInfusion(spell) };
  const durationRaw = String(sys.duration?.value ?? sys.duration ?? headers.duration ?? "").trim() || (custom || foreign ? "" : meta.duration);
  const duration = parseSpellDuration(durationRaw, cl, { extended: isExtended });
  let saveHeader = String(sys.saveText || headers["saving throw"] || "").trim();
  let save;
  if (custom) save = parseSpellSaveInfo(String(headers["saving throw"] ?? (sys.subsystemsResolved ? sys.saveText : "") ?? "").trim(), derived);
  else {
    let saveDerived = derived;
    if (!saveHeader && !foreign) {
      saveHeader = meta.save;
      // Callers that only read the header report "none" for variants.
      if (saveHeader && sys.subsystemsResolved) saveDerived = {};
    }
    save = readSave(saveHeader, saveDerived);
  }

  // 1. Custom spell-item override (`system.automation`)
  let spec = custom ? sys.automation : null;
  let magicKey = foreign ? "" : spellKey(spell.name);

  // 2. Curated SRD registry
  const normName = normalizeSpellName(spell.name);
  if (!spec && normName && Object.prototype.hasOwnProperty.call(SPELL_REGISTRY, normName)) {
    spec = SPELL_REGISTRY[normName](cl);
  }
  if (!custom && !foreign) spec = mergeMagicSpec(spec, magicKey, cl, meta);
  spec ??= powerAutomationSpec(spell, cl);

  // 2b. Invocations that duplicate a spell ("functions as the darkness spell")
  if (!spec) {
    const alias = invocationSpellAlias(spell, descRaw);
    const aliasKey = alias ? normalizeSpellName(alias) : "";
    if (aliasKey && Object.prototype.hasOwnProperty.call(SPELL_REGISTRY, aliasKey)) {
      spec = SPELL_REGISTRY[aliasKey](cl);
    }
    if (aliasKey && srdSpell(alias)) {
      const aliasMeta = spellMeta({ name: alias, system: {} });
      spec = mergeMagicSpec(spec, aliasMeta.key, cl, aliasMeta);
      if (spec) {
        magicKey = aliasMeta.key;
        meta = { ...aliasMeta, sr: meta.sr };
        if (!saveHeader) save = readSave(aliasMeta.save, derived);
      }
    }
  }

  // 3. Explicit `system.damage.parts`
  if (!spec && Array.isArray(sys.damage?.parts) && sys.damage.parts.length > 0) {
    const valid = sys.damage.parts
      .filter((p) => Array.isArray(p) && String(p[0] ?? "").trim())
      .map((p) => [String(p[0]).trim(), String(p[1] ?? "").trim()]);
    if (valid.length) {
      const firstType = valid[0][1].toLowerCase();
      spec = {
        hostile: firstType !== "healing",
        harmless: firstType === "healing",
        ...(firstType === "healing"
          ? { heal: { formula: valid.map((p) => p[0]).join(" + ") } }
          : {
              damage: {
                formula: valid.map((p) => p[0]).join(" + "),
                damageType: firstType === "nonlethal" ? "" : firstType,
                nonlethal: firstType === "nonlethal",
              },
            }),
      };
    }
  }

  // 4. Generic description fallback parser
  if (!spec && descRaw && ownsInfusion(spell, cl)) return null;
  // SRD spells outside the curated tables are utility spells; incidental dice in their text are not effects.
  if (!spec && descRaw && !meta.known) {
    const plain = stripStatBlockHeader(descRaw);
    spec = parseGenericDamageOrHeal(plain, cl) || parseGenericBuffModifiers(plain);
  }

  if (!spec) return null;
  if (!custom && !foreign) {
    const touch = genericTouch(spec, meta, descRaw);
    if (touch) spec = { ...spec, touch };
  }

  const baseSave = save;
  const maximized = spellMetamagic(sys).maximize;
  const build = (spec) => {
  if (sys.subsystemsRounds > 0 && spec.rounds !== 0) spec = { ...spec, rounds: sys.subsystemsRounds, condRounds: undefined };
  const save = spec.save ? readSave(spec.save) : baseSave;
  const hasModifiers = Boolean(spec.modifiers && Object.keys(spec.modifiers).length > 0);
  const hasDynamicModifiers = Boolean(spec.dynamicModifiers && Object.keys(spec.dynamicModifiers).length > 0);
  const conditions = Array.isArray(spec.conditions) ? [...spec.conditions].filter(Boolean) : [];
  const hasBuff = hasModifiers || hasDynamicModifiers || Boolean(spec.buffOnly) || hasExtraBuff(spec);
  const damage = spec.damage
    ? {
        formula: String(spec.damage.formula || "").trim(),
        damageType: String(spec.damage.damageType || "").trim().toLowerCase(),
        nonlethal: Boolean(spec.damage.nonlethal),
        halfOnSave: spec.damage.halfOnSave ?? save.half,
        empowered: isEmpowered,
      }
    : null;
  const heal = spec.heal
    ? {
        formula: String(spec.heal.formula || "").trim(),
        empowered: isEmpowered,
      }
    : null;
  const tempHp = spec.tempHp
    ? {
        formula: String(spec.tempHp.formula || "").trim(),
        label: String(spell.name || "Spell"),
      }
    : null;

  if (!hasBuff && !conditions.length && !damage?.formula && !heal?.formula && !tempHp?.formula && !hasExtraEffect(spec)) {
    return null;
  }

  const isHostile = Boolean(spec.hostile) && !spec.harmless;
  const isHarmless = Boolean(spec.harmless) || (save.harmless && !isHostile);
  const baseRounds = duration.rounds != null && duration.rounds > 0 ? duration.rounds : null;
  let durationRounds = baseRounds;
  let durationLabel = duration.label || durationRaw || "";
  if (typeof spec.rounds === "number") {
    durationRounds = spec.rounds > 0 ? spec.rounds * (isExtended ? 2 : 1) : null;
    if (durationRounds) durationLabel = `${durationRounds} round${durationRounds === 1 ? "" : "s"}`;
  }

  let kind = "mixed";
  if (damage && !heal && !hasBuff && !conditions.length) kind = "damage";
  else if (heal && !damage && !hasBuff && !conditions.length) kind = "heal";
  else if (conditions.length && !hasBuff && !damage && !heal) kind = "condition";
  else if ((hasBuff || tempHp) && !damage && !heal) kind = isHostile ? "debuff" : "buff";
  else if (spec.special?.kind && !damage && !heal && !hasBuff && !conditions.length) kind = spec.special.kind;

  return decoratePlan({
    spellName: String(spell.name || "Spell"),
    spellKey: normName,
    casterLevel: cl,
    kind,
    isHarmless,
    isHostile,
    save: {
      ...save,
      half: damage ? Boolean(damage.halfOnSave) : save.half,
    },
    buff: hasBuff
      ? {
          name: String(spell.name || "Spell"),
          img: String(spell.img || "icons/svg/aura.svg"),
          modifiers: spec.modifiers ? structuredClone(spec.modifiers) : {},
          modifierTypes: spec.modifierTypes ? structuredClone(spec.modifierTypes) : {},
          dynamicModifiers: spec.dynamicModifiers ? structuredClone(spec.dynamicModifiers) : null,
          durationRounds,
          durationLabel,
          isDebuff: isHostile,
          sizeSteps: Math.trunc(Number(spec.modifiers?.sizeSteps) || 0),
        }
      : null,
    conditions,
    damage: damage?.formula ? damage : null,
    heal: heal?.formula ? heal : null,
    tempHp: tempHp?.formula ? tempHp : null,
    durationRounds,
    durationLabel,
    notes: Array.isArray(spec.notes) ? [...spec.notes] : [],
    hitsAllies: spec.hitsAllies === true,
  }, spec, { key: magicKey, meta, custom, extended: isExtended, baseRounds, duration, durationRaw, maximized, empowered: isEmpowered, rebuild: build });
  };
  return build(spec);
}

/**
 * Build an `executeApplySpellEffect`-compatible buff payload for a spell dropped
 * manually onto an actor's Buffs & effects section. Always produces a buff even
 * when the spell has no recognized automatic modifiers (so non-SRD or prose-only
 * buffs can still be dragged on and edited).
 *
 * @param {object} spell
 * @param {number} [casterLevel=1]
 * @param {{ casterName?: string, createdRound?: number | null, extended?: boolean }} [opts]
 * @returns {object | null}
 */
export function buildSpellBuffPayload(
  spell,
  casterLevel = 1,
  { casterName = "", createdRound = null, extended = false } = {},
) {
  if (!spell) return null;
  const sys = spell.system || {};
  const derived = sys.derived || {};
  const cl = Math.max(1, Math.floor(Number(casterLevel) || Number(derived.casterLevel) || 1));
  const spellName = String(spell.name || "Spell").trim() || "Spell";
  const img = String(spell.img || "icons/svg/aura.svg");
  const descRaw = typeof sys.description === "object" ? String(sys.description?.value ?? "") : String(sys.description ?? "");
  const headers = extractSpellHeaderFields(descRaw);
  const mm = sys.metamagic || {};
  const isExtended = extended || mm.extend === true || mm.extend === "true";
  const durationRaw = String(sys.duration?.value ?? sys.duration ?? headers.duration ?? "").trim();
  const duration = parseSpellDuration(durationRaw, cl, { extended: isExtended });
  const durationRounds = duration.rounds != null && duration.rounds > 0 ? duration.rounds : null;
  const durationLabel = duration.label || durationRaw || "";

  const plan = resolveSpellAutomation(spell, cl, { extended: isExtended });
  const hasAutoBuff = Boolean(plan?.buff);
  const buff = hasAutoBuff
    ? {
        ...structuredClone(plan.buff),
        name: plan.buff.name || spellName,
        img: plan.buff.img || img,
        durationRounds: plan.buff.durationRounds ?? durationRounds,
        durationLabel: plan.buff.durationLabel || durationLabel,
      }
    : {
        name: spellName,
        img,
        modifiers: {},
        modifierTypes: {},
        durationRounds,
        durationLabel,
        isDebuff: false,
        sizeSteps: 0,
      };

  const hasAutoModifiers = Boolean(
    (buff.modifiers && Object.keys(buff.modifiers).length > 0) ||
      (buff.dynamicModifiers && Object.keys(buff.dynamicModifiers).length > 0),
  );
  const notes = hasAutoBuff
    ? [...(plan.notes || [])]
    : ["Added from spell. Edit this buff to set custom numeric modifiers."];

  return {
    spellName,
    casterName: String(casterName || ""),
    casterActorUuid: null,
    casterActorId: null,
    casterTokenId: null,
    createdRound,
    buff,
    conditions: Array.isArray(plan?.conditions) ? [...plan.conditions] : [],
    damage: null,
    heal: null,
    tempHp: null,
    notes,
    rawDescription: !hasAutoModifiers && descRaw ? descRaw : "",
    hasAutoModifiers,
  };
}

/**
 * Compute HP patch for magical healing (3.5e SRD p. 146:
 * healing restores HP up to max AND removes an equal amount of nonlethal damage).
 * @param {{ hp: object, amount: number }} params
 */
export function computeHealingApplication({ hp = {}, amount = 0 }) {
  const heal = Math.max(0, Math.floor(Number(amount) || 0));
  const curHp = Math.floor(Number(hp.value) || 0);
  const maxHp = Math.floor(Number(hp.max) || 0);
  const curNonlethal = Math.max(0, Math.floor(Number(hp.nonlethal) || 0));

  if (heal === 0) {
    return { previousHp: curHp, nextHp: curHp, healed: 0, nonlethalRemoved: 0, patch: {} };
  }

  const nextHp = maxHp > 0 ? Math.min(maxHp, curHp + heal) : curHp + heal;
  const healed = Math.max(0, nextHp - curHp);
  const nextNonlethal = Math.max(0, curNonlethal - heal);
  const nonlethalRemoved = curNonlethal - nextNonlethal;

  const patch = {};
  if (nextHp !== curHp) patch["system.attributes.hp.value"] = nextHp;
  if (nextNonlethal !== curNonlethal) patch["system.attributes.hp.nonlethal"] = nextNonlethal;

  return { previousHp: curHp, nextHp, healed, nonlethalRemoved, patch };
}

export { gridSizeForSizeKey } from "./size-rules.mjs";

const MOD_LABELS = Object.freeze({
  sizeSteps: "size",
  str: "Str",
  dex: "Dex",
  con: "Con",
  int: "Int",
  wis: "Wis",
  cha: "Cha",
  armor: "armor AC",
  shield: "shield AC",
  naturalArmor: "nat AC",
  deflection: "deflection AC",
  dodge: "dodge AC",
  insight: "insight AC",
  luck: "luck AC",
  sacred: "sacred AC",
  profane: "profane AC",
  circumstance: "circ AC",
  morale: "morale AC",
  ac: "AC",
  attack: "attack",
  meleeAttack: "melee atk",
  rangedAttack: "ranged atk",
  damage: "damage",
  fort: "Fort",
  ref: "Ref",
  will: "Will",
  init: "Init",
  bab: "BAB",
  grapple: "grapple",
  landSpeed: "ft speed",
  allSkills: "skills",
});

const LABELED_AC_MOD_KEYS = new Set([
  "armor",
  "shield",
  "naturalArmor",
  "deflection",
  "dodge",
  "insight",
  "luck",
  "sacred",
  "profane",
  "circumstance",
  "morale",
]);

/**
 * Format a buff's `modifiers` object into a compact list of human-readable chips.
 * @param {object} modifiers
 * @param {object} [modifierTypes]
 * @returns {string[]}
 */
export function formatModifierSummary(modifiers = {}, modifierTypes = {}) {
  const out = [];
  if (!modifiers || typeof modifiers !== "object") return out;
  const types = modifierTypes && typeof modifierTypes === "object" ? modifierTypes : {};
  for (const [key, label] of Object.entries(MOD_LABELS)) {
    const val = Math.trunc(Number(modifiers[key]) || 0);
    if (!val) continue;
    const sign = val > 0 ? `+${val}` : `−${Math.abs(val)}`;
    const bType = val > 0 && !LABELED_AC_MOD_KEYS.has(key) ? normalizeBonusType(types[key]) : "";
    const typePrefix = bType ? `${bType} ` : "";
    if (key === "sizeSteps") {
      out.push(`${sign} ${label} step${Math.abs(val) === 1 ? "" : "s"}`);
    } else if (key === "landSpeed") {
      out.push(`${sign} ${label}${bType ? ` (${bType})` : ""}`);
    } else {
      out.push(`${sign} ${typePrefix}${label}`);
    }
  }
  if (modifiers.skills && typeof modifiers.skills === "object") {
    const skTypes = types.skills && typeof types.skills === "object" ? types.skills : {};
    for (const [sk, raw] of Object.entries(modifiers.skills)) {
      const val = Math.trunc(Number(raw) || 0);
      if (!val) continue;
      const sign = val > 0 ? `+${val}` : `−${Math.abs(val)}`;
      const bType = val > 0 ? normalizeBonusType(skTypes[sk]) : "";
      const typePrefix = bType ? `${bType} ` : "";
      out.push(`${sign} ${typePrefix}${sk.toUpperCase()}`);
    }
  }
  return out;
}

/**
 * True when a creature belongs to the party side: Party folder, player-owned
 * character, or a friendly token. Hostile disposition alone is not enough,
 * because many tables leave every token hostile.
 * @param {{ type?: string, hasPlayerOwner?: boolean, folderName?: string, disposition?: number }} [creature]
 * @returns {boolean}
 */
export function creatureIsPartySide(creature = {}) {
  const folder = String(creature.folderName ?? "").trim().toLowerCase();
  if (folder === "party") return true;
  if (String(creature.type ?? "") === "character" && creature.hasPlayerOwner) return true;
  return Number(creature.disposition) === 1;
}

/**
 * Detrimental debuffs and conditions with no damage. Damaging area spells such
 * as Fireball stay able to affect the party.
 * @param {object | null | undefined} plan
 * @returns {boolean}
 */
export function spellSkipsPartyDebuff(plan) {
  if (plan?.hitsAllies) return false;
  if (!plan || plan.isHarmless || !plan.isHostile) return false;
  if (plan.damage?.formula) return false;
  if (plan.heal?.formula) return false;
  const m = plan.magic || {};
  return Boolean(plan.buff || (Array.isArray(plan.conditions) && plan.conditions.length)
    || m.kill || m.ability?.length || m.negLevels || m.byTarget || m.special || m.affliction);
}
