/**
 * Racial traits: parse them from a race writeup, grant them as features,
 * and keep favored class and creature type in step with the race.
 */

import { CTSDND35 } from "./config.mjs";
import { SRD_FAVORED_CLASS, SRD_RACIAL_IDENTITY, SRD_RACIAL_TRAITS } from "./srd-racial-traits.mjs";

const ABILITY_WORDS = {
  strength: "str",
  dexterity: "dex",
  constitution: "con",
  intelligence: "int",
  wisdom: "wis",
  charisma: "cha",
  str: "str",
  dex: "dex",
  con: "con",
  int: "int",
  wis: "wis",
  cha: "cha",
};

const TYPE_WORDS = [
  ["monstrous humanoid", "Monstrous Humanoid"],
  ["humanoid", "Humanoid"],
  ["outsider", "Outsider"],
  ["aberration", "Aberration"],
  ["giant", "Giant"],
  ["dragon", "Dragon"],
  ["fey", "Fey"],
  ["undead", "Undead"],
  ["construct", "Construct"],
  ["elemental", "Elemental"],
  ["ooze", "Ooze"],
  ["plant", "Plant"],
  ["vermin", "Vermin"],
  ["magical beast", "Magical Beast"],
];

const SKIP_TRAIT = /^(?:medium|small|large|tiny|huge|fine|diminutive|gargantuan|colossal)(?:\s+size)?\b|^(?:a |an )?.{0,40}base (?:land )?speed\b|^automatic languages?\b|^bonus languages?\b|^favored class\b|^level adjustment\b|^racial feats?\b|^\+\d+\s+(?:strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)\b|^(?:strength|dexterity|constitution|intelligence|wisdom|charisma)\s*[+-]/i;

const syncLocks = new Set();

function plainText(value) {
  return String(value || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|h\d|div)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#\d+;/g, " ")
    .replace(/[’`]/g, "'")
    .replace(/[−–—]/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/\n+/g, "\n")
    .trim();
}

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function raceTraitKey(label) {
  return String(label || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function abilityKey(word) {
  return ABILITY_WORDS[String(word || "").toLowerCase()] || "";
}

/**
 * Read racial ability adjustments from full or abbreviated rules text.
 * @param {string} raw
 * @returns {Record<string, number>}
 */
export function racialAbilityAdjustments(raw) {
  const text = plainText(raw);
  const abilities = {};
  const patterns = [
    /([+-]\d+)\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|Str|Dex|Con|Int|Wis|Cha)\b/gi,
    /\b(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|Str|Dex|Con|Int|Wis|Cha)\s*([+-]\d+)\b/gi,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const wordFirst = /^[A-Za-z]/.test(match[1]);
      const key = abilityKey(wordFirst ? match[1] : match[2]);
      const amount = Math.trunc(Number(wordFirst ? match[2] : match[1]) || 0);
      if (key && amount) abilities[key] = amount;
    }
  }
  return abilities;
}

export function parseFavoredClass(raw) {
  const text = plainText(raw);
  const match = text.match(/favored class:\s*([A-Za-z][A-Za-z' -]{0,40})/i);
  if (!match) return "";
  return match[1].replace(/\s+(?:a|an|the)\b.*$/i, "").replace(/[.:].*$/, "").trim();
}

function traitNameAndBody(entry) {
  const text = String(entry || "").trim();
  const colon = text.indexOf(":");
  if (colon > 0 && colon <= 60) {
    return {
      name: text.slice(0, colon).trim(),
      description: text.slice(colon + 1).trim() || text,
    };
  }
  const sentence = text.split(/(?<=\.)\s+/)[0] || text;
  const name = sentence.length <= 72 ? sentence.replace(/\.$/, "") : `${sentence.slice(0, 69).trim()}…`;
  return { name, description: text };
}

function shouldSkipTrait(name, description) {
  const label = String(name || "").trim();
  const body = String(description || "").trim();
  if (!label) return true;
  if (SKIP_TRAIT.test(label) || SKIP_TRAIT.test(body)) return true;
  if (/^[+-]\d+\s+(?:strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)\b/i.test(label)
    && !/\b(?:bonus|penalty|vision|build)\b/i.test(label)) {
    return true;
  }
  return false;
}

/**
 * Pull named racial traits out of a race description.
 * @param {string} raw
 * @returns {{ name: string, description: string }[]}
 */
export function parseRacialTraits(raw) {
  const html = String(raw || "");
  const chunks = [];
  const items = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
  if (items.length) {
    for (const item of items) chunks.push(plainText(item[1]));
  } else {
    const text = plainText(html);
    const section = text.split(/racial traits/i)[1] || "";
    for (const line of section.split(/\n+/)) {
      const cleaned = line.replace(/^[-*•]\s*/, "").trim();
      if (cleaned) chunks.push(cleaned);
    }
  }

  const traits = [];
  const seen = new Set();
  for (const chunk of chunks) {
    const parsed = traitNameAndBody(chunk);
    if (shouldSkipTrait(parsed.name, parsed.description)) continue;
    const key = parsed.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    traits.push(parsed);
  }
  return traits;
}

export function parseCreatureIdentity(raw) {
  const text = plainText(raw).toLowerCase();
  for (const [needle, label] of TYPE_WORDS) {
    const match = text.match(new RegExp(`\\b${needle}\\b(?:\\s*\\(([^)]+)\\))?`));
    if (!match) continue;
    // Require the type to appear as a trait heading or an early identity line.
    const heading = new RegExp(`(?:^|\\n)\\s*${needle}\\b`, "i");
    if (!heading.test(plainText(raw)) && !new RegExp(`\\b${needle}\\s*:`, "i").test(text)) continue;
    return {
      creatureType: label,
      creatureSubtype: String(match[1] || "").trim(),
    };
  }
  return null;
}

function lookupSrd(table, label) {
  const key = raceTraitKey(label);
  if (table[key]) return table[key];
  const compact = key.replace(/-/g, "");
  for (const [name, value] of Object.entries(table)) {
    if (name.replace(/-/g, "") === compact) return value;
  }
  return null;
}

export function findRegisteredRace(label) {
  const needle = String(label || "").trim().toLowerCase();
  if (!needle) return null;
  return Object.values(CTSDND35.races || {}).find((race) => String(race?.label || "").trim().toLowerCase() === needle) || null;
}

/**
 * Traits, favored class, and creature identity for a race label.
 * @param {string} label
 * @param {object | null} [raceDef]
 */
export function racialProfile(label, raceDef = null) {
  const def = raceDef || findRegisteredRace(label);
  const raceLabel = String(def?.label || label || "").trim();
  const srdTraits = lookupSrd(SRD_RACIAL_TRAITS, raceLabel);
  const parsedTraits = parseRacialTraits(def?.description || "");
  const traits = srdTraits?.length ? srdTraits : parsedTraits;
  const favoredClass = String(def?.favoredClass || "").trim()
    || lookupSrd(SRD_FAVORED_CLASS, raceLabel)
    || parseFavoredClass(def?.description || "");
  const identity = lookupSrd(SRD_RACIAL_IDENTITY, raceLabel) || parseCreatureIdentity(def?.description || "");
  return { label: raceLabel, traits, favoredClass, identity };
}

export function isGrantedRacialTrait(item) {
  return item?.type === "feature" && item?.flags?.["cts-dnd-35"]?.racialTrait === true;
}

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

function abilityRecord(source) {
  const record = {};
  for (const key of ABILITY_KEYS) record[key] = Math.trunc(Number(source?.[key]) || 0);
  return record;
}

function recordHasMods(record) {
  return ABILITY_KEYS.some((key) => record[key] !== 0);
}

/**
 * Ability adjustments still owed to a character.
 * A missing record is applied only when the race recovered its mods from rules text.
 * A recorded blank application is caught up once a race document supplies the mods.
 * @param {object | null | undefined} applied
 * @param {object | null | undefined} raceDef
 * @returns {Record<string, number> | null}
 */
export function raceAbilityDelta(applied, raceDef) {
  const wanted = abilityRecord(raceDef?.abilities);
  if (!recordHasMods(wanted)) return null;
  if (!applied || typeof applied !== "object") return raceDef?.abilitiesFromText ? wanted : null;
  if (recordHasMods(abilityRecord(applied))) return null;
  return wanted;
}

export function racialTraitItemData(raceLabel, trait) {
  const description = String(trait?.description || "").trim();
  const html = /<[a-z][\s\S]*>/i.test(description) ? description : `<p>${escapeHtml(description)}</p>`;
  return {
    name: String(trait?.name || "Racial Trait").trim(),
    type: "feature",
    img: "icons/svg/daze.svg",
    system: {
      description: html,
      featureType: "racial",
      classSource: raceLabel,
      source: raceLabel,
    },
    flags: {
      "cts-dnd-35": {
        racialTrait: true,
        racialTraitRace: raceLabel,
      },
    },
  };
}

function itemList(actor) {
  const items = actor?.items;
  if (!items) return [];
  return typeof items.filter === "function" ? items.filter(() => true) : Array.from(items);
}

/**
 * Keep granted racial trait items, favored class, and creature type aligned
 * with the character's current race.
 * @param {object} actor
 * @returns {Promise<boolean>}
 */
export async function syncActorRacialTraits(actor) {
  if (!actor || actor.type !== "character" || actor.isOwner === false) return false;
  const uuid = actor.uuid || actor.id || "";
  if (uuid && syncLocks.has(uuid)) return false;
  if (uuid) syncLocks.add(uuid);
  try {
    const raceLabel = String(actor.system?.details?.race || "").trim();
    const profile = racialProfile(raceLabel);
    const items = itemList(actor);
    const granted = items.filter((item) => isGrantedRacialTrait(item));
    const wanted = new Map(profile.traits.map((trait) => [trait.name.toLowerCase(), trait]));
    const deletes = [];
    const kept = new Set();

    for (const item of granted) {
      const source = String(item.flags?.["cts-dnd-35"]?.racialTraitRace || item.system?.classSource || "").trim();
      const key = String(item.name || "").trim().toLowerCase();
      if (!raceLabel || source.toLowerCase() !== raceLabel.toLowerCase() || !wanted.has(key)) {
        deletes.push(item.id);
        continue;
      }
      kept.add(key);
    }

    const creates = [];
    for (const [key, trait] of wanted) {
      if (kept.has(key)) continue;
      creates.push(racialTraitItemData(raceLabel, trait));
    }

    if (deletes.length) await actor.deleteEmbeddedDocuments("Item", deletes);
    if (creates.length) await actor.createEmbeddedDocuments("Item", creates);

    const details = actor.system?.details || {};
    const updates = {};
    if (profile.favoredClass) {
      const currentFavored = String(details.favoredClass || "").trim();
      const currentRacial = String(details.racialFavoredClass || "").trim();
      if (currentRacial !== profile.favoredClass) updates["system.details.racialFavoredClass"] = profile.favoredClass;
      if (!currentFavored || currentFavored === currentRacial) updates["system.details.favoredClass"] = profile.favoredClass;
    }
    if (profile.identity?.creatureType) {
      const currentType = String(details.creatureType || "").trim();
      const currentSubtype = String(details.creatureSubtype || "").trim();
      const previous = actor.getFlag?.("cts-dnd-35", "racialIdentity");
      const matchesPrevious = previous
        && String(previous.creatureType || "") === currentType
        && String(previous.creatureSubtype || "") === currentSubtype;
      if (!currentType || matchesPrevious) {
        updates["system.details.creatureType"] = profile.identity.creatureType;
        updates["system.details.creatureSubtype"] = profile.identity.creatureSubtype || "";
      }
    }
    const raceDef = findRegisteredRace(raceLabel);
    const abilityDelta = raceAbilityDelta(details.appliedRaceAbilities, raceDef);
    if (abilityDelta) {
      for (const key of ABILITY_KEYS) {
        const mod = abilityDelta[key];
        if (!mod) continue;
        const current = Math.trunc(Number(actor.system?.abilities?.[key]?.value) || 10);
        updates[`system.abilities.${key}.value`] = current + mod;
      }
      updates["system.details.appliedRaceAbilities"] = abilityRecord(raceDef?.abilities);
    }
    if (Object.keys(updates).length) await actor.update(updates);
    if (profile.identity?.creatureType && actor.setFlag) {
      const stored = actor.getFlag?.("cts-dnd-35", "racialIdentity");
      if (!stored || stored.creatureType !== profile.identity.creatureType || stored.creatureSubtype !== (profile.identity.creatureSubtype || "")) {
        await actor.setFlag("cts-dnd-35", "racialIdentity", {
          creatureType: profile.identity.creatureType,
          creatureSubtype: profile.identity.creatureSubtype || "",
        });
      }
    }
    return Boolean(deletes.length || creates.length || Object.keys(updates).length);
  } finally {
    if (uuid) syncLocks.delete(uuid);
  }
}

export function raceHasNaturallyPsionic({ race = "", items = [] } = {}) {
  const profile = racialProfile(race);
  if (profile.traits.some((trait) => /naturally psionic/i.test(trait.name))) return true;
  for (const item of items || []) {
    if (/naturally psionic/i.test(`${item?.name || ""} ${item?.system?.description || ""}`)) return true;
  }
  return false;
}
