/**
 * Conditional bonuses ("+2 racial bonus on saving throws against poison") read from
 * feats, features, and racial traits, returned as Changes with a vs:<tag> condition.
 */

import { CTSDND35 } from "./config.mjs";

const TYPES = "racial|morale|luck|sacred|profane|insight|resistance|competence|enhancement|dodge|deflection|circumstance|alchemical|inherent|divine|shield|armor";

export function plainRules(raw) {
  const v = raw && typeof raw === "object" ? raw.value ?? raw.content ?? "" : raw;
  return String(v ?? "")
    .replace(/<\/(?:p|li|div|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&#39;|&rsquo;/gi, "'")
    .replace(/[’`]/g, "'").replace(/[−–]/g, "-")
    .replace(/\bvs\.\s*/gi, "versus ").replace(/\bft\.\s*/gi, "ft ")
    .replace(/([+-])\s+(\d)/g, "$1$2")
    .replace(/[ \t]+/g, " ").trim();
}

function benefit(text) {
  const m = /\bBenefit:\s*([\s\S]*?)(?:\b(?:Normal|Special|Prerequisites?):|$)/i.exec(text);
  return (m ? m[1] : text).trim();
}

const EFFECT_TAGS = [
  [/mind[- ]?affecting|mind-influencing/, "mind-affecting"],
  [/poison|venom|toxin/, "poison"],
  [/disease/, "disease"],
  [/\bfear\b|frighten/, "fear"],
  [/enchantment/, "enchantment"],
  [/illusion|figment|glamer|phantasm/, "illusion"],
  [/\bcharms?\b|charming/, "charm"],
  [/compulsion|domination/, "compulsion"],
  [/\btraps?\b/, "trap"],
  [/\bdeath\b/, "death"],
  [/energy drain|negative (?:energy|level)/, "energy drain,energy-drain"],
  [/paraly/, "paralysis"],
  [/petrif/, "petrification"],
  [/polymorph/, "polymorph"],
  [/\bsleep\b/, "sleep"],
  [/\bstun/, "stun"],
  [/\bgaze\b/, "gaze"],
  [/\bcurses?\b/, "curse"],
  [/breath weapon/, "breath"], [/\bpowers?\b/, "psionic"],
  [/abjuration/, "abjuration"], [/conjuration/, "conjuration"], [/divination/, "divination"], [/evocation/, "evocation"],
  [/necroman/, "necromancy"], [/transmutation/, "transmutation"],
  [/\bfire\b|\bflame/, "fire"], [/\bcold\b/, "cold"], [/\bacid\b/, "acid"], [/electricity|lightning/, "electricity"], [/\bsonic\b/, "sonic"],
  [/\blight\b/, "light"],
];
const CREATURE_TAGS = [
  [/\borcs?\b/, "orc"], [/goblin/, "goblinoid,goblin,hobgoblin,bugbear"], [/kobold/, "kobold"], [/reptilian/, "reptilian,kobold,lizardfolk,troglodyte"],
  [/\bgiants?\b/, "giant"], [/\bundead\b/, "undead"], [/aberration/, "aberration"], [/\bconstructs?\b/, "construct"], [/\bdragons?\b/, "dragon"],
  [/\belementals?\b/, "elemental"], [/\bfey\b/, "fey"], [/magical beasts?/, "magical beast"], [/monstrous humanoids?/, "monstrous humanoid"],
  [/\boozes?\b/, "ooze"], [/\boutsiders?\b/, "outsider"], [/\bplants?\b/, "plant"], [/\bvermin\b/, "vermin"], [/\banimals?\b/, "animal"],
  [/shapechanger/, "shapechanger"], [/\bdwar(?:f|ves)\b/, "dwarf"], [/\bel(?:f|ves)\b/, "elf"], [/\bgnolls?\b/, "gnoll"], [/\bgnomes?\b/, "gnome"],
  [/\bhumans?\b/, "human"], [/\bdemons?\b/, "demon"], [/\bdevils?\b/, "devil"], [/\bdragons?\b/, "dragon"],
  [/\bevil\b/, "evil"], [/\bgood\b/, "good"], [/\bchaotic\b|\bchaos\b/, "chaotic"], [/\blawful\b|\blaw\b/, "lawful"],
];

/** Tags named by the phrase after "against". */
export function conditionTags(phrase, { creature = false } = {}) {
  const t = String(phrase || "").toLowerCase();
  const pick = (list) => [...new Set(list.filter(([rx]) => rx.test(t)).map(([, tag]) => tag))];
  if (creature) {
    const tags = pick(CREATURE_TAGS);
    if (!tags.length && /\bhumanoids?\b/.test(t)) tags.push("humanoid");
    if (!tags.length && /^charge attacks?/.test(t)) tags.push("charge");
    return tags.join(",");
  }
  const effects = pick(EFFECT_TAGS);
  const creatures = pick(CREATURE_TAGS);
  const spell = /\bspells?\b|spell-like|\bmagic(?:al)?\b|\bpsionic powers?\b/.test(t);
  if (effects.length) {
    // "poison, spells, or spell-like effects" lists spells separately.
    if (/(?:,|\bor\b|\band\b)\s*(?:all\s+)?spells?\b(?!\s+(?:with|of|from|cast|that))/.test(t)) effects.push("spell");
    return effects.join(",");
  }
  if (creatures.length) return creatures.join(",");
  return spell ? "spell" : "";
}

let skillIndex = null;
function skillsIn(text) {
  skillIndex ??= Object.entries(CTSDND35.skills || {}).map(([k, d]) => [k, String(d.label || "").toLowerCase()]).filter(([, l]) => l).sort((a, b) => b[1].length - a[1].length);
  let t = text.toLowerCase();
  const out = [];
  for (const [k, l] of skillIndex) {
    const rx = new RegExp(`\\b${l.replace(/[()]/g, "\\$&")}\\b`);
    if (rx.test(t)) { out.push(`skill:${k}`); t = t.replace(rx, " "); }
  }
  return out;
}

function targetsOf(phrase, type) {
  const t = phrase.toLowerCase();
  const keys = [];
  const saves = [["fort", /fortitude|\bfort\b/], ["ref", /reflex/], ["will", /\bwill\b/]].filter(([, rx]) => rx.test(t)).map(([k]) => k);
  if (saves.length && saves.length < 3) keys.push(...saves);
  else if (saves.length || /saving throws?|\bsaves?\b/.test(t)) keys.push("saves");
  if (/armor class|\bac\b/.test(t)) keys.push({ dodge: "dodge", deflection: "deflection", shield: "shield", armor: "armor" }[type] || "ac");
  if (/attack rolls?|\battacks?\b/.test(t)) keys.push(/melee/.test(t) ? "meleeAttack" : /ranged/.test(t) ? "rangedAttack" : "attack");
  if (/damage rolls?|\bdamage\b/.test(t) && !/saving/.test(t)) keys.push(/melee/.test(t) ? "meleeDamage" : "damage");
  if (/all skill checks/.test(t)) keys.push("allSkills");
  else if (!keys.length) keys.push(...skillsIn(t));
  return keys;
}

const SKIP = /\b(?:difficulty class|dcs? (?:of|for)|cast by|you cast|caster level|spell resistance|per day|times per|for \d+ rounds?|for a number of|until the (?:end|start)|designat|that opponent|this opponent|one opponent|an opponent|the opponent|the target|that creature|the same creature|favored enem|allies|your ally|allied|companion|familiar|mount\b|cohort|while raging|when raging|instead of|replaces?|increases? (?:by|to)|additional|stacks? with|confirm|disarm|sunder|trip|bull rush|overrun|grappl|feint|turning|turn or rebuke|attacks? of opportunity|ranged attacks|ranged weapons|thrown|melee attacks made|all creatures|any creature|such (?:attacks|effects|spells)|these (?:attacks|effects|spells)|this (?:effect|ability|attack|spell)|its effects|the effect|chosen|selected|that school|that type|one type|that kind)\b/i;

const CLAUSE = new RegExp(`([+-]\\d+)\\s+(?:(${TYPES})\\s+)?(?:(saving throw|save|attack)\\s+)?(bonus|penalty)\\s+(?:(?:on|to|in)\\s+)?([^.;+]*?)\\s*\\b(?:made\\s+)?(?:against|versus|to resist|to avoid|made to resist|made to avoid|when resisting|to save against)\\s+([^.;]+)`, "gi");

const cache = new Map();

/** @returns {Array<{key, formula, bonusType, condition, note}>} */
export function parseConditionalBonuses(raw) {
  const src = typeof raw === "string" ? raw : plainRules(raw);
  if (!src || !/[+-]\s?\d/.test(src)) return [];
  const hit = cache.get(src);
  if (hit) return hit;
  const text = benefit(plainRules(src));
  const out = [];
  const seen = new Set();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+|;\s+/)) {
    if (!/[+-]\d/.test(sentence) || !/against|versus|resist|avoid/i.test(sentence)) continue;
    const clean = sentence.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ");
    // Split "+1 bonus on X and a +2 bonus on Y" so each bonus keeps its own clause.
    for (const part of clean.split(/(?:,|\band\b)\s+(?:an?\s+)?(?=[+-]\d)/)) {
      CLAUSE.lastIndex = 0;
      const m = CLAUSE.exec(part);
      if (!m) continue;
      const lead = part.slice(0, m.index);
      if (/\b(?:if|when|whenever|while|once|after|as an? (?:standard|move|swift|free|full|immediate)|can|may)\b/i.test(lead) && !/\bwhen (?:making|attempting)\b/i.test(lead)) continue;
      if (/\b(?:opponents?|enemies|foes?|targets?|victims?|creatures? (?:struck|hit|affected)|subjects?|attackers?)\b[^,]*\b(?:takes?|suffers?|receives?|gains?|gets?|incurs?)\b/i.test(lead)) continue;
      const type = (m[2] || "").toLowerCase();
      const what = `${m[3] || ""} ${m[5] || ""}`.trim();
      if (!what || what.length > 90) continue;
      const tail = m[6].split(/,\s*(?:but|though|although|which|and (?:a|an|the|you|he|she|it)\b)|\s+(?:but|though|although|except|because|since|as long as|for as long)\s+/i)[0].slice(0, 140);
      if (SKIP.test(`${lead} ${what} ${tail}`) || SKIP.test(clean.slice(0, 200)) && /per day|rounds|designat|favored enem|difficulty class|cast by/i.test(clean)) continue;
      const keys = targetsOf(what, type);
      if (!keys.length) continue;
      let value = Number(m[1]);
      if (/penalty/i.test(m[4]) && value > 0) value = -value;
      for (const key of keys) {
        const creature = !["saves", "fort", "ref", "will"].includes(key);
        const tags = conditionTags(tail, { creature });
        if (!tags) continue;
        const id = `${key}|${tags}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ key, formula: String(value), bonusType: type === "divine" ? "sacred" : type, condition: `vs:${tags}`, note: `against ${tail.trim().replace(/[,:]$/, "").slice(0, 70)}` });
      }
    }
  }
  if (cache.size > 4000) cache.clear();
  cache.set(src, out);
  return out;
}

const GOB = "goblinoid,goblin,hobgoblin,bugbear";
const R = (key, v, bonusType, tags, note) => ({ key, formula: String(v), bonusType, condition: `vs:${tags}`, note });
const DWARF = [
  R("saves", 2, "racial", "poison", "against poison"),
  R("saves", 2, "racial", "spell", "against spells and spell-like effects"),
  R("attack", 1, "racial", `orc,${GOB}`, "against orcs and goblinoids"),
  R("dodge", 4, "dodge", "giant", "against giants"),
];
const ELF = [R("saves", 2, "racial", "enchantment", "against enchantment spells or effects")];
const GNOME = [
  R("saves", 2, "racial", "illusion", "against illusions"),
  R("attack", 1, "racial", `kobold,${GOB}`, "against kobolds and goblinoids"),
  R("dodge", 4, "dodge", "giant", "against giants"),
];
export const RACIAL_CONDITIONAL = {
  dwarf: DWARF,
  duergar: DWARF,
  elf: ELF,
  "half-elf": ELF,
  drow: [...ELF, R("will", 2, "racial", "spell", "against spells and spell-like abilities")],
  gnome: GNOME,
  svirfneblin: [GNOME[1]],
  halfling: [R("saves", 2, "morale", "fear", "against fear")],
  "half-giant": [R("saves", 2, "racial", "fire", "against fire spells and effects")],
};

export function racialConditionalKey(label) {
  const t = String(label || "").toLowerCase().trim().replace(/^half[ -]elf$/, "half-elf");
  if (!t) return "";
  if (RACIAL_CONDITIONAL[t]) return t;
  if (/\bdrow\b|dark elf/.test(t)) return "drow";
  if (/duergar|gr[ae]y dwarf/.test(t)) return "duergar";
  if (/svirfneblin|deep gnome/.test(t)) return "svirfneblin";
  if (/half[- ]elf/.test(t)) return "half-elf";
  if (/half[- ]giant/.test(t)) return "half-giant";
  if (/half[- ]/.test(t)) return "";
  return /\b(dwarf|elf|gnome|halfling)\b/.exec(t)?.[1] || "";
}

/** Conditional bonuses handled elsewhere or never meant for the owner. */
export const OWNED_ELSEWHERE = /trap sense|still mind|resist nature'?s lure|aura of courage|favored enem|\brage\b|indomitable will|inspire|smite|^devotion|^dodge$|^mobility$|combat casting|endurance|stability|countersong|bardic music|aura of (?:good|evil|law|chaos)|divine grace|weapon focus|spell focus/i;

export function conditionalForItem(item, text) {
  const name = String(item?.name || "");
  if (OWNED_ELSEWHERE.test(name)) return [];
  return parseConditionalBonuses(text ?? item?.system?.description ?? "");
}
