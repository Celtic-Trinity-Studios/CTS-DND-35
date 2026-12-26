/**
 * Parse 3.5e SRD monster rows into CTS actor stats and combat items.
 * Used when packing the SRD bestiary so sheets show printed numbers,
 * natural attacks, breath weapons, and spells.
 */

import { stripHtml } from "./monster-equipment.mjs";
import { getSizeMods } from "./size-rules.mjs";

const SIZE_MAP = {
  fine: "fine",
  diminutive: "dim",
  tiny: "tiny",
  small: "sm",
  medium: "med",
  large: "lg",
  huge: "huge",
  gargantuan: "grg",
  colossal: "col",
  "colossal+": "col+",
};

const ALIGNMENT_MAP = [
  [/\blawful good\b/i, "lg"],
  [/\bneutral good\b/i, "ng"],
  [/\bchaotic good\b/i, "cg"],
  [/\blawful neutral\b/i, "ln"],
  [/\bchaotic neutral\b/i, "cn"],
  [/\blawful evil\b/i, "le"],
  [/\bneutral evil\b/i, "ne"],
  [/\bchaotic evil\b/i, "ce"],
  [/\btrue neutral\b|\bneutral\b/i, "tn"],
];

const SKILL_NAME_TO_KEY = {
  appraise: "apr",
  autohypnosis: "ahp",
  balance: "bal",
  bluff: "blf",
  climb: "clm",
  concentration: "con",
  craft: "crf",
  "decipher script": "dcp",
  diplomacy: "dip",
  "disable device": "dsb",
  disguise: "dis",
  "escape artist": "esc",
  forgery: "for",
  "gather information": "gai",
  "handle animal": "han",
  heal: "hea",
  hide: "hid",
  intimidate: "int",
  jump: "jmp",
  "knowledge (arcana)": "kar",
  "knowledge (architecture and engineering)": "ken",
  "knowledge (dungeoneering)": "kdu",
  "knowledge (geography)": "kge",
  "knowledge (history)": "khi",
  "knowledge (local)": "klo",
  "knowledge (nature)": "kna",
  "knowledge (nobility and royalty)": "kno",
  "knowledge (psionics)": "kps",
  "knowledge (religion)": "kre",
  "knowledge (the planes)": "kpl",
  listen: "lis",
  "move silently": "mov",
  "open lock": "opn",
  perform: "prf",
  profession: "pro",
  psicraft: "psc",
  ride: "rid",
  search: "src",
  "sense motive": "sen",
  "sleight of hand": "soh",
  spellcraft: "spc",
  spot: "spt",
  survival: "sur",
  swim: "swm",
  tumble: "tmb",
  "use magic device": "umd",
  "use psionic device": "upd",
  "use rope": "uro",
};

const SKILL_ABILITY = {
  apr: "int", ahp: "wis", bal: "dex", blf: "cha", clm: "str", con: "con", crf: "int",
  dcp: "int", dip: "cha", dsb: "int", dis: "cha", esc: "dex", for: "int", gai: "cha",
  han: "cha", hea: "wis", hid: "dex", int: "cha", jmp: "str", kar: "int", ken: "int",
  kdu: "int", kge: "int", khi: "int", klo: "int", kna: "int", kno: "int", kps: "int",
  kre: "int", kpl: "int", lis: "wis", mov: "dex", opn: "dex", prf: "cha", pro: "wis",
  psc: "int", rid: "dex", src: "int", sen: "wis", soh: "dex", spc: "int", spt: "wis",
  sur: "wis", swm: "str", tmb: "dex", umd: "cha", upd: "cha", uro: "dex",
};

const SORCERER_SPELLS_PER_DAY = {
  1: { 0: 5, 1: 3 },
  2: { 0: 6, 1: 4 },
  3: { 0: 6, 1: 5 },
  4: { 0: 6, 1: 6, 2: 3 },
  5: { 0: 6, 1: 6, 2: 4 },
  6: { 0: 6, 1: 6, 2: 5, 3: 3 },
  7: { 0: 6, 1: 6, 2: 6, 3: 4 },
  8: { 0: 6, 1: 6, 2: 6, 3: 5, 4: 3 },
  9: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 4 },
  10: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 5, 5: 3 },
  11: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 4 },
  12: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 5, 6: 3 },
  13: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 4 },
  14: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 5, 7: 3 },
  15: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 4 },
  16: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 5, 8: 3 },
  17: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 4 },
  18: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 5, 9: 3 },
  19: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 6, 9: 4 },
  20: { 0: 6, 1: 6, 2: 6, 3: 6, 4: 6, 5: 6, 6: 6, 7: 6, 8: 6, 9: 6 },
};

const DRAGON_AGES = [
  "wyrmling",
  "very young",
  "young",
  "juvenile",
  "young adult",
  "adult",
  "mature adult",
  "old",
  "very old",
  "ancient",
  "wyrm",
  "great wyrm",
];

const NATURAL_ATTACK_RE =
  /^(bite|claw|claws|slam|gore|sting|tentacle|tentacles|wing|wings|tail|tail slap|hoof|hooves|talon|talons|pincer|pincers|rake|slap|constrict|touch|incorporeal touch)\b/i;

function abilityMod(score) {
  return Math.floor((Number(score) - 10) / 2);
}

function signed(value, fallback = 0) {
  const match = String(value ?? "").replace(/,/g, "").match(/[+-]?\d+/);
  if (!match) return fallback;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : fallback;
}

function firstInt(value, fallback = 0) {
  const match = String(value ?? "").replace(/,/g, "").match(/-?\d+/);
  if (!match) return fallback;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : fallback;
}

function sizeKeyFromRow(row) {
  const raw = String(row?.size || "Medium").trim().toLowerCase();
  return SIZE_MAP[raw] || "med";
}

function parseAlignment(text) {
  const raw = String(text || "");
  for (const [rx, key] of ALIGNMENT_MAP) {
    if (rx.test(raw)) return key;
  }
  return "";
}

function parseAbilities(text) {
  const abilities = {};
  const keys = ["str", "dex", "con", "int", "wis", "cha"];
  const match = String(text || "").match(
    /\bStr\s*(\d+|—|-).*?\bDex\s*(\d+|—|-).*?\bCon\s*(\d+|—|-).*?\bInt\s*(\d+|—|-).*?\bWis\s*(\d+|—|-).*?\bCha\s*(\d+|—|-)/i,
  );
  keys.forEach((key, index) => {
    const raw = match?.[index + 1];
    const score = raw && !/[—-]/.test(raw) ? Math.max(1, firstInt(raw, 10)) : 10;
    abilities[key] = { value: score, mod: abilityMod(score), bonus: 0, damage: 0, drain: 0, aging: 0 };
  });
  return abilities;
}

function parseAcParts(armorClass) {
  const text = stripHtml(armorClass);
  const normal = firstInt(text, 10);
  const touchMatch = text.match(/touch\s+(\d+)/i);
  const flatMatch = text.match(/flat-footed\s+(\d+)/i);
  const inner = [...text.matchAll(/\(([^)]+)\)/g)].map((m) => m[1]).join(", ");
  const naturalMatch = inner.match(/([+-]?\d+)\s*natural/i);
  const bonuses = { armor: 0, shield: 0, dodge: 0, deflection: 0, insight: 0, luck: 0, sacred: 0, profane: 0, misc: 0, naturalArmor: 0 };
  for (const kind of ["deflection", "insight", "dodge", "luck", "sacred", "profane"]) {
    const hit = inner.match(new RegExp(`([+-]?\\d+)\\s*${kind}`, "i"));
    if (hit) bonuses[kind] = Number(hit[1]);
  }
  return {
    normal,
    touch: touchMatch ? Number(touchMatch[1]) : 10,
    flatFooted: flatMatch ? Number(flatMatch[1]) : normal,
    naturalArmor: naturalMatch ? Number(naturalMatch[1]) : 0,
    bonuses,
    text,
  };
}

function parseSpeed(speedText) {
  const text = stripHtml(speedText);
  const landMatch = text.match(/^(\d+)\s*ft/i) || text.match(/(\d+)\s*ft/);
  const flyMatch = text.match(/fly\s+(\d+)\s*ft\.?(?:\s*\(([^)]+)\))?/i);
  const swimMatch = text.match(/swim\s+(\d+)\s*ft/i);
  const climbMatch = text.match(/climb\s+(\d+)\s*ft/i);
  const burrowMatch = text.match(/burrow\s+(\d+)\s*ft/i);
  const land = landMatch ? Number(landMatch[1]) : 0;
  return {
    land: { base: land, total: land },
    fly: {
      base: flyMatch ? Number(flyMatch[1]) : 0,
      total: flyMatch ? Number(flyMatch[1]) : 0,
      maneuverability: String(flyMatch?.[2] || "average").trim().toLowerCase() || "average",
    },
    swim: { base: swimMatch ? Number(swimMatch[1]) : 0, total: swimMatch ? Number(swimMatch[1]) : 0 },
    climb: { base: climbMatch ? Number(climbMatch[1]) : 0, total: climbMatch ? Number(climbMatch[1]) : 0 },
    burrow: { base: burrowMatch ? Number(burrowMatch[1]) : 0, total: burrowMatch ? Number(burrowMatch[1]) : 0 },
  };
}

function parseSaves(text) {
  const raw = String(text || "");
  return {
    fort: signed(raw.match(/Fort\s*([+-]\d+)/i)?.[1], 0),
    ref: signed(raw.match(/Ref\s*([+-]\d+)/i)?.[1], 0),
    will: signed(raw.match(/Will\s*([+-]\d+)/i)?.[1], 0),
  };
}

function featNames(row) {
  return String(row?.feats || "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !/^none$/i.test(part));
}

function featSaveBonus(names, save) {
  const list = names.map((name) => name.toLowerCase());
  if (save === "fort") {
    if (list.includes("epic fortitude")) return 4;
    if (list.includes("great fortitude")) return 2;
  }
  if (save === "ref") {
    if (list.includes("epic reflexes")) return 4;
    if (list.includes("lightning reflexes")) return 2;
  }
  if (save === "will") {
    if (list.includes("epic will")) return 4;
    if (list.includes("iron will")) return 2;
  }
  return 0;
}

function featInitBonus(names) {
  const list = names.map((name) => name.toLowerCase());
  if (list.includes("superior initiative")) return 8;
  if (list.includes("improved initiative")) return 4;
  return 0;
}

function featToughnessHp(names) {
  return names.reduce((sum, name) => {
    if (/^epic toughness$/i.test(name)) return sum + 30;
    if (/^toughness$/i.test(name)) return sum + 3;
    return sum;
  }, 0);
}

function featAttackBonus(names) {
  return names.some((name) => /^epic prowess$/i.test(name)) ? 1 : 0;
}

function hasWeaponFocus(names, attackName) {
  const label = String(attackName || "").trim().toLowerCase();
  return names.some((name) => {
    const match = String(name).match(/^weapon focus\s*\(([^)]+)\)/i);
    if (!match) return false;
    const choice = match[1].trim().toLowerCase();
    return label.includes(choice) || choice.includes(label);
  });
}

function parseSkillKey(label) {
  const raw = String(label || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (SKILL_NAME_TO_KEY[raw]) return SKILL_NAME_TO_KEY[raw];
  if (/^knowledge\s*\(any/.test(raw) || raw === "knowledge") return "kar";
  const knowledge = raw.match(/^knowledge\s*\(([^)]+)\)/);
  if (knowledge) {
    const field = knowledge[1].replace(/\s+and\s+/g, " and ").trim();
    const mapped = SKILL_NAME_TO_KEY[`knowledge (${field})`];
    if (mapped) return mapped;
    if (field.startsWith("any")) return "kar";
  }
  return "";
}

function parseSkills(skillText, abilities, sizeKey) {
  const skills = {};
  const sizeHide = getSizeMods(sizeKey).hide || 0;
  for (const part of String(skillText || "").split(",")) {
    const match = part.trim().match(/^(.+?)\s*([+-]\d+)\s*$/);
    if (!match) continue;
    const key = parseSkillKey(match[1]);
    if (!key) continue;
    const printed = Number(match[2]);
    const ability = SKILL_ABILITY[key] || "int";
    const mod = abilities[ability]?.mod || 0;
    const hide = key === "hid" ? sizeHide : 0;
    skills[key] = {
      ranks: 0,
      misc: printed - mod - hide,
      effectBonus: 0,
      classSkill: false,
    };
  }
  return skills;
}

function parseSenses(qualities) {
  const text = String(qualities || "");
  const dark = text.match(/darkvision\s+(\d+)\s*ft/i);
  const blindSight = text.match(/blindsight\s+(\d+)\s*ft/i);
  const blindSense = text.match(/blindsense\s+(\d+)\s*ft/i);
  const tremor = text.match(/tremorsense\s+(\d+)\s*ft/i);
  return {
    darkvision: dark ? Number(dark[1]) : 0,
    lowLightVision: /low-light vision/i.test(text),
    blindsense: blindSense ? Number(blindSense[1]) : 0,
    blindsight: blindSight ? Number(blindSight[1]) : 0,
    tremorsense: tremor ? Number(tremor[1]) : 0,
    scent: /\bscent\b/i.test(text),
    notes: "",
  };
}

function parseDamageReduction(qualities) {
  const rows = [];
  const rx = /damage reduction\s+(\d+)\s*\/\s*([^,;]+)/gi;
  let match;
  while ((match = rx.exec(String(qualities || "")))) {
    rows.push({ amount: Number(match[1]), bypass: match[2].trim(), source: "Monster" });
  }
  return rows;
}

function parseEnergy(qualities) {
  const text = String(qualities || "");
  const energy = {
    resist: { fire: 0, cold: 0, acid: 0, electricity: 0, sonic: 0 },
    immune: { fire: false, cold: false, acid: false, electricity: false, sonic: false },
    vulnerable: { fire: false, cold: false, acid: false, electricity: false, sonic: false },
  };
  for (const key of Object.keys(energy.resist)) {
    const resist = text.match(new RegExp(`resistance to ${key}\\s+(\\d+)`, "i"));
    if (resist) energy.resist[key] = Number(resist[1]);
    if (new RegExp(`immun(?:e|ity) to ${key}`, "i").test(text)) energy.immune[key] = true;
    if (new RegExp(`vulnerability to ${key}`, "i").test(text)) energy.vulnerable[key] = true;
  }
  return energy;
}

function parseSpellResistance(row) {
  const fromQual = String(row?.special_qualities || "").match(/spell resistance\s+(\d+)/i);
  if (fromQual) return Number(fromQual[1]);
  const fromBlock = String(row?.stat_block || "").match(/\bSR\s+(\d+)/i);
  return fromBlock ? Number(fromBlock[1]) : 0;
}

function parseCasterLevel(row) {
  const text = `${row?.special_qualities || ""} ${row?.stat_block || ""} ${stripHtml(row?.full_text || "")}`;
  const match = text.match(/caster level\s+(\d+)/i) || text.match(/spells\s*\(caster level\s+(\d+)/i);
  return match ? Number(match[1]) : 0;
}

function dragonAgeRank(name) {
  const age = String(name || "").split(",").slice(1).join(",").trim().toLowerCase();
  const idx = DRAGON_AGES.indexOf(age);
  return idx;
}

function slaAppliesToAge(note, ageRank) {
  const text = String(note || "").toLowerCase();
  if (!text || ageRank < 0) return true;
  if (/great wyrm/.test(text) && !/or older/.test(text)) return ageRank >= DRAGON_AGES.indexOf("great wyrm");
  const older = text.match(/(wyrmling|very young|young adult|young|juvenile|mature adult|adult|very old|old|ancient|wyrm)\s+or older/);
  if (older) return ageRank >= DRAGON_AGES.indexOf(older[1]);
  const exact = text.match(/\b(wyrmling|very young|young adult|young|juvenile|mature adult|adult|very old|old|ancient|wyrm|great wyrm)\b/);
  if (exact && /only/.test(text)) return ageRank === DRAGON_AGES.indexOf(exact[1]);
  return true;
}

function normalizeSpellName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function buildSpellIndex(rawSpells = []) {
  const index = new Map();
  for (const row of rawSpells) {
    const key = normalizeSpellName(row?.name);
    if (key && !index.has(key)) index.set(key, row);
  }
  return index;
}

function spellLevelFromRow(row) {
  const match = String(row?.level || "").match(/\d+/);
  return match ? Number(match[0]) : 0;
}

function spellItemFromRow(row, extras = {}) {
  const comp = String(row?.components || "").toUpperCase();
  return {
    name: row.name,
    type: "spell",
    img: "icons/svg/book.svg",
    system: {
      description: row.full_text || row.description || extras.description || "",
      source: row.reference || "",
      spellLevel: extras.spellLevel ?? spellLevelFromRow(row),
      school: row.school || "",
      components: {
        verbal: comp.includes("V"),
        somatic: comp.includes("S"),
        material: /(^|,\s*)M(\s|,|$)/.test(comp),
        focus: /\bF\b/.test(comp) && !/\bDF\b/.test(comp),
        divineFocus: /\bDF\b/.test(comp),
      },
      materialComponent: row.material_components || "",
      castingTime: row.casting_time || "",
      spellResistance: String(row.spell_resistance || "").toLowerCase().includes("yes"),
      prepared: extras.prepared === true,
      domain: row.descriptor || "",
      casterClass: extras.casterClass || "",
      uses: extras.uses || { value: 0, max: 0, per: "" },
      save: extras.save || { ability: "", dc: null },
    },
  };
}

function lookupSpell(index, name) {
  return index.get(normalizeSpellName(name)) || null;
}

function splitCommaRespectingParens(text) {
  const out = [];
  let current = "";
  let depth = 0;
  for (const ch of String(text || "")) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      if (current.trim()) out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

function looksLikeSpellName(name) {
  const raw = String(name || "").trim();
  if (!raw || raw.length > 42) return false;
  if (/[+\d]/.test(raw) && !/\b(i{1,3}|iv|vi{0,3}|ix|xi{0,3}|xiv|xv)\b/i.test(raw)) return false;
  if (/\b(ft|hp|dc|melee|ranged|attack|hit dice|armor class)\b/i.test(raw)) return false;
  return /^[a-z][a-z0-9'’\/\- ]*$/i.test(raw);
}

function cleanSpellLabel(raw) {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .replace(/[.;:]+$/g, "")
    .trim();
}

function parseSpellsKnown(fullText) {
  const text = stripHtml(fullText);
  const match = text.match(/(?:typical spells known|sorcerer spells known|spells known)\s*\([^)]*\):\s*(.+?)(?:\.\s+Possessions:|\.\s+Spell-Like|\.\s*$)/i);
  if (!match) return [];
  const found = [];
  const chunks = match[1].split(";");
  for (const chunk of chunks) {
    const levelMatch = chunk.match(/^\s*(0|\d+(?:st|nd|rd|th)?)\s*[-—:]\s*(.+)$/i);
    if (!levelMatch) continue;
    const level = Number(String(levelMatch[1]).replace(/(?:st|nd|rd|th)$/i, "")) || 0;
    for (const rawName of splitCommaRespectingParens(levelMatch[2])) {
      const name = cleanSpellLabel(rawName);
      if (looksLikeSpellName(name)) found.push({ name, level });
    }
  }
  return found;
}

function parseSpellLikeAbilities(fullText, ageRank) {
  const text = stripHtml(fullText);
  const match = text.match(/Spell-Like Abilities:\s*(.+?)(?:\.\s+(?:The DCs|Skills:|Caster level|Sample |Immunit|Sorcerer Spells|Possessions:)|$)/i);
  if (!match) return [];
  const found = [];
  const body = match[1].replace(/\.\s*$/, "");
  const groups = [];
  {
    let current = "";
    let depth = 0;
    for (const ch of body) {
      if (ch === "(") depth += 1;
      if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === ";" && depth === 0) {
        if (current.trim()) groups.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    if (current.trim()) groups.push(current.trim());
  }
  for (const group of groups) {
    const usesMatch = group.match(/^(at will|constant|\d+\s*\/\s*day)\s*[-—:]\s*(.+)$/i);
    const usesText = usesMatch ? usesMatch[1] : "";
    const listText = usesMatch ? usesMatch[2] : group;
    const perDay = /at will|constant/i.test(usesText) ? 0 : firstInt(usesText, 0);
    for (const raw of splitCommaRespectingParens(listText)) {
      const piece = cleanSpellLabel(raw);
      if (!piece) continue;
      const noteMatch = piece.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      const name = cleanSpellLabel(noteMatch ? noteMatch[1] : piece);
      const note = noteMatch ? noteMatch[2] : "";
      if (!looksLikeSpellName(name)) continue;
      if (!slaAppliesToAge(note, ageRank)) continue;
      found.push({
        name,
        uses: perDay > 0 ? { value: perDay, max: perDay, per: "day" } : { value: 0, max: 0, per: /at will/i.test(usesText) ? "will" : "" },
        note,
      });
    }
  }
  return found;
}

function equippedAcBonus(equipmentItems = []) {
  let armor = 0;
  let shield = 0;
  for (const item of equipmentItems) {
    if (item?.type !== "armor" || item.system?.equipped === false) continue;
    const bonus = Math.floor(Number(item.system?.acBonus) || 0) + Math.floor(Number(item.system?.enhancement) || 0);
    if (item.system?.armorType === "shield") shield += bonus;
    else armor += bonus;
  }
  return { armor, shield };
}

function featureItem(name, description) {
  return {
    name,
    type: "feature",
    img: "icons/svg/aura.svg",
    system: {
      description: `<p>${description}</p>`,
      featureType: "monster",
      source: "SRD",
    },
  };
}

function featItem(name) {
  const choice = String(name).match(/\(([^)]+)\)\s*$/)?.[1] || "";
  return {
    name,
    type: "feat",
    img: "icons/svg/upgrade.svg",
    system: {
      description: "",
      featType: "General",
      prerequisites: "",
      selection: choice,
    },
  };
}

function naturalWeaponItem({ name, quantity, damageFormula, damageType, attackMisc, secondary, twoHanded, critRange, description }) {
  return {
    name,
    type: "weapon",
    img: "icons/svg/combat.svg",
    system: {
      description: description || "",
      quantity: Math.max(1, quantity || 1),
      equipped: true,
      proficient: true,
      weaponType: "natural",
      weaponSubtype: "melee",
      natural: true,
      secondary: !!secondary,
      twoHanded: !!twoHanded,
      damageFormula,
      damageType: damageType || "",
      attackMisc: attackMisc || 0,
      enhancement: 0,
      critRange: critRange || 20,
      critMultiplier: 2,
      damage: { parts: damageFormula ? [[damageFormula, damageType || ""]] : [] },
    },
  };
}

function attackItem({ name, damageFormula, damageType, saveAbility, saveDc, description, spellLike = true }) {
  return {
    name,
    type: "attack",
    img: "icons/svg/combat.svg",
    system: {
      description: description || "",
      weaponSubtype: "melee",
      damageFormula: damageFormula || "",
      damageType: damageType || "",
      attackMisc: 0,
      enhancement: 0,
      spellLike,
      save: { ability: saveAbility || "", dc: saveDc ?? null, half: true },
    },
  };
}

function titleCaseAttack(name) {
  return String(name || "")
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .replace(/\bSlap\b/, "Slap");
}

function parseNaturalAttacks(row, abilities, bab, sizeKey, feats) {
  const source = stripHtml(row?.full_attack || row?.attack || "");
  if (!source) return [];
  const sizeAttack = getSizeMods(sizeKey).attack || 0;
  const strMod = abilities.str?.mod || 0;
  const dexMod = abilities.dex?.mod || 0;
  const epic = featAttackBonus(feats);
  const found = [];
  const chunks = source.split(/,| and /i).map((part) => part.trim()).filter(Boolean);
  for (const chunk of chunks) {
    const match =
      chunk.match(/^(?:(\d+)\s+)?(.+?)\s+([+-]\d+)(?:\s*\/\s*[+-]\d+)*\s*(?:\(([^)]*)\))?\s*(melee|ranged)?/i) ||
      chunk.match(/^(?:(\d+)\s+)?(.+?)\s+([+-]\d+)/i);
    if (!match) continue;
    const quantity = match[1] ? Number(match[1]) : 1;
    const rawName = match[2].replace(/^(melee|ranged)\s+/i, "").trim();
    if (!NATURAL_ATTACK_RE.test(rawName)) continue;
    const printed = signed(match[3], 0);
    const dmgText = match[4] || "";
    const dice = (dmgText.match(/\b(\d+d\d+)\b/i) || [])[1] || "";
    const critRange = /19\s*-\s*20/.test(dmgText) ? 19 : /18\s*-\s*20/.test(dmgText) ? 18 : 20;
    const ranged = /ranged/i.test(chunk);
    const ability = ranged ? dexMod : strMod;
    const focus = hasWeaponFocus(feats, rawName) ? 1 : 0;
    const full = bab + ability + sizeAttack + epic + focus;
    const secondary = printed <= full - 4;
    const twoHanded = /tail slap/i.test(rawName);
    found.push(
      naturalWeaponItem({
        name: titleCaseAttack(rawName.replace(/s$/i, (m) => (quantity > 1 ? "" : m))),
        quantity,
        damageFormula: dice,
        damageType: /bite|claw|talon|gore|sting/i.test(rawName) ? "piercing" : /slam|tail/i.test(rawName) ? "bludgeoning" : "",
        attackMisc: printed - full + (secondary ? 5 : 0),
        secondary,
        twoHanded,
        critRange,
        description: chunk,
      }),
    );
  }
  return found;
}

function parseBreathAndSpecialAttacks(row) {
  const items = [];
  const text = stripHtml(row?.special_attacks || "");
  if (!text) return items;
  const breathRx = /breath weapon\s*\(([^)]+)\)/gi;
  let match;
  let breathIndex = 0;
  while ((match = breathRx.exec(text))) {
    breathIndex += 1;
    const detail = match[1];
    const dice = (detail.match(/\b(\d+d\d+)\b/i) || [])[1] || "";
    const energy = (detail.match(/\b(fire|cold|acid|electricity|sonic|force)\b/i) || [])[1] || "";
    const dc = firstInt(detail.match(/DC\s*(\d+)/i)?.[1], 0) || null;
    items.push(
      attackItem({
        name: breathIndex > 1 || energy ? `Breath Weapon${energy ? ` (${energy[0].toUpperCase()}${energy.slice(1)})` : ""}` : "Breath Weapon",
        damageFormula: dice,
        damageType: energy.toLowerCase(),
        saveAbility: "ref",
        saveDc: dc,
        description: `Breath weapon (${detail}). Reflex half.`,
      }),
    );
  }
  const crush = text.match(/crush\s+(\d+d\d+(?:[+-]\d+)?)\s*\(DC\s*(\d+)\)/i);
  if (crush) {
    items.push(
      attackItem({
        name: "Crush",
        damageFormula: crush[1],
        damageType: "bludgeoning",
        saveAbility: "ref",
        saveDc: Number(crush[2]),
        description: `Crush ${crush[1]} (DC ${crush[2]}).`,
      }),
    );
  }
  const frightful = text.match(/frightful presence\s*\(DC\s*(\d+)\)/i);
  if (frightful) {
    items.push(
      featureItem(
        "Frightful Presence",
        `Frightful presence (DC ${frightful[1]}).`,
      ),
    );
  }
  return items;
}

function sorcererSlots(casterLevel) {
  const level = Math.max(1, Math.min(20, Math.floor(Number(casterLevel) || 1)));
  return { ...(SORCERER_SPELLS_PER_DAY[level] || SORCERER_SPELLS_PER_DAY[1]) };
}

/**
 * Build packed actor system data from an SRD monster row.
 * @param {object} row
 * @param {{ hpFormula?: string, avgHp?: number, equipmentItems?: object[] }} [options]
 */
export function buildMonsterActorSystem(row, options = {}) {
  const sizeKey = sizeKeyFromRow(row);
  const abilities = parseAbilities(row?.abilities);
  const feats = featNames(row);
  const ac = parseAcParts(row?.armor_class);
  const equipped = equippedAcBonus(options.equipmentItems);
  const sizeAttack = getSizeMods(sizeKey).attack || 0;
  const dexMod = abilities.dex.mod;
  const derivedAc =
    10 +
    equipped.armor +
    equipped.shield +
    dexMod +
    sizeAttack +
    ac.naturalArmor +
    ac.bonuses.deflection +
    ac.bonuses.insight +
    ac.bonuses.dodge +
    ac.bonuses.luck +
    ac.bonuses.sacred +
    ac.bonuses.profane;
  ac.bonuses.misc = ac.normal - derivedAc;
  ac.bonuses.armor = 0;
  ac.bonuses.shield = 0;

  const printedBab = signed(row?.base_attack, 0);
  const printedGrapple = signed(row?.grapple, 0);
  const sizeGrapple = getSizeMods(sizeKey).grapple || 0;
  const saves = parseSaves(row?.saves);
  const printedInit = signed(row?.initiative, dexMod);
  const sr = parseSpellResistance(row);
  const casterLevel = parseCasterLevel(row);
  const hpFormula = options.hpFormula || "";
  const avgHp = Math.max(0, Math.floor(Number(options.avgHp) || 0));
  const toughness = featToughnessHp(feats);
  const hpMax = Math.max(0, avgHp - toughness);
  const reachMatch = String(row?.reach || "").match(/(\d+)\s*ft/i);
  const qualities = `${row?.special_qualities || ""}, ${row?.special_attacks || ""}`;

  const system = {
    abilities,
    attributes: {
      hp: { value: hpMax, max: hpMax, temp: 0, nonlethal: 0, formula: hpFormula },
      ac: {
        normal: ac.normal,
        touch: ac.touch,
        flatFooted: ac.flatFooted,
        naturalArmor: ac.naturalArmor,
        bonuses: ac.bonuses,
      },
      init: { value: printedInit, bonus: printedInit - dexMod - featInitBonus(feats), total: printedInit },
      bab: { value: printedBab, total: printedBab, effectBonus: printedBab },
      grapple: {
        value: printedGrapple,
        total: printedGrapple,
        effectBonus: printedGrapple - (printedBab + abilities.str.mod + sizeGrapple),
      },
      sr: { value: sr, formula: "" },
      speed: parseSpeed(row?.speed),
      savingThrows: {
        fort: { base: saves.fort - abilities.con.mod - featSaveBonus(feats, "fort"), ability: "con", bonus: 0, total: saves.fort },
        ref: { base: saves.ref - abilities.dex.mod - featSaveBonus(feats, "ref"), ability: "dex", bonus: 0, total: saves.ref },
        will: { base: saves.will - abilities.wis.mod - featSaveBonus(feats, "will"), ability: "wis", bonus: 0, total: saves.will },
      },
      senses: parseSenses(qualities),
      dr: parseDamageReduction(qualities),
      energy: parseEnergy(qualities),
    },
    details: {
      alignment: parseAlignment(row?.alignment),
      race: "",
      deity: "",
      biography: row?.full_text || row?.stat_block || "",
      notes: "",
      creatureType: row?.type || "",
      creatureSubtype: row?.descriptor || "",
      source: row?.reference || "",
      environment: row?.environment || "",
      organization: row?.organization || "",
      treasure: row?.treasure || "",
    },
    traits: {
      size: sizeKey,
      type: row?.type || "",
      subtype: row?.descriptor || "",
      languages: [],
      senses: parseSenses(qualities),
      reachOverride: reachMatch ? Number(reachMatch[1]) : null,
    },
    skills: parseSkills(row?.skills, abilities, sizeKey),
    currency: { cp: 0, sp: 0, gp: 0, pp: 0 },
    spellcasting: { classes: {} },
  };

  if (casterLevel > 0) {
    const dragon = /\bdragon\b/i.test(row?.type || "") || /\bDragon,/.test(row?.name || "");
    system.spellcasting.classes.innate = {
      className: dragon ? "Dragon" : "Innate",
      type: "spontaneous",
      preparation: "spontaneous",
      ability: "cha",
      classLevel: casterLevel,
      casterLevel,
      spellsPerDay: sorcererSlots(casterLevel),
      spellsKnown: {},
      expended: {},
    };
  }

  return system;
}

/**
 * Combat items that are not manufactured gear: natural attacks, breath weapons,
 * feats, spell-like abilities, and listed spells known.
 * @param {object} row
 * @param {{ spellIndex?: Map<string, object>, equipmentItems?: object[] }} [options]
 */
export function buildMonsterCombatItems(row, options = {}) {
  const items = [];
  const abilities = parseAbilities(row?.abilities);
  const sizeKey = sizeKeyFromRow(row);
  const feats = featNames(row);
  const bab = signed(row?.base_attack, 0);
  const equipmentNames = new Set(
    (options.equipmentItems || [])
      .filter((item) => item?.type === "weapon")
      .map((item) => String(item.name || "").trim().toLowerCase()),
  );

  for (const feat of feats) items.push(featItem(feat));
  for (const attack of parseNaturalAttacks(row, abilities, bab, sizeKey, feats)) {
    if (equipmentNames.has(String(attack.name || "").trim().toLowerCase())) continue;
    items.push(attack);
  }
  items.push(...parseBreathAndSpecialAttacks(row));

  const qualities = stripHtml(row?.special_qualities || "");
  if (qualities) items.push(featureItem("Special Qualities", qualities));
  const specialAbilities = stripHtml(row?.special_abilities || "");
  if (specialAbilities && specialAbilities !== qualities) {
    items.push(featureItem("Special Abilities", specialAbilities));
  }

  const spellIndex = options.spellIndex || new Map();
  const ageRank = dragonAgeRank(row?.name);
  const seenSpells = new Set();
  for (const known of parseSpellsKnown(row?.full_text || "")) {
    const spellRow = lookupSpell(spellIndex, known.name);
    const key = normalizeSpellName(known.name);
    if (seenSpells.has(key)) continue;
    seenSpells.add(key);
    if (spellRow) items.push(spellItemFromRow(spellRow, { spellLevel: known.level, casterClass: "innate" }));
    else {
      items.push({
        name: known.name.replace(/\b\w/g, (ch) => ch.toUpperCase()),
        type: "spell",
        img: "icons/svg/book.svg",
        system: { description: "", spellLevel: known.level, school: "", prepared: false, casterClass: "innate" },
      });
    }
  }
  for (const sla of parseSpellLikeAbilities(row?.full_text || "", ageRank)) {
    const spellRow = lookupSpell(spellIndex, sla.name);
    const key = `sla:${normalizeSpellName(sla.name)}`;
    if (seenSpells.has(key)) continue;
    seenSpells.add(key);
    const extras = {
      casterClass: "innate",
      uses: sla.uses,
      description: sla.note ? `<p>Spell-like ability (${sla.note}).</p>` : "<p>Spell-like ability.</p>",
    };
    if (spellRow) items.push(spellItemFromRow(spellRow, extras));
    else {
      items.push({
        name: sla.name.replace(/\b\w/g, (ch) => ch.toUpperCase()),
        type: "spell",
        img: "icons/svg/book.svg",
        system: {
          description: extras.description,
          spellLevel: 0,
          school: "",
          prepared: false,
          casterClass: "innate",
          uses: sla.uses,
        },
      });
    }
  }

  const casterLevel = parseCasterLevel(row);
  if (casterLevel > 0 && !parseSpellsKnown(row?.full_text || "").length) {
    items.push(
      featureItem(
        "Spells",
        `Casts spells as a sorcerer of caster level ${casterLevel}. Choose spells from the sorcerer/wizard list.`,
      ),
    );
  }

  return items;
}
