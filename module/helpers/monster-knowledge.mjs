/**
 * Pure helpers for per-player monster knowledge (masking unknown monster names
 * as "Unknown" until an individual player learns them).
 *
 * Kept free of Foundry globals so it can be unit-tested directly in Node.
 */

import { parseCrNumber } from "./house-rules.mjs";

export const SYSTEM_ID = "cts-dnd-35";
export const MONSTER_KNOWLEDGE_FLAG = "knownMonsters";
export const MONSTER_KNOWLEDGE_MODE_FLAG = "monsterKnowledgeMode";
export const UNKNOWN_MONSTER_LABEL = "Unknown";

export const MONSTER_KNOWLEDGE_MODES = Object.freeze({
  AUTO: "auto",
  KNOWN: "known",
  REQUIRE_LEARN: "requireLearn",
});

/**
 * Normalized base names of common D&D 3.5e creatures that every adventurer is
 * assumed to recognize on sight (unless overridden with `requireLearn`).
 */
export const DEFAULT_BASIC_MONSTERS = Object.freeze(
  new Set([
    // Classic low-level humanoids & folk
    "goblin",
    "kobold",
    "orc",
    "hobgoblin",
    "human",
    "elf",
    "dwarf",
    "gnome",
    "halfling",
    "half-elf",
    "half-orc",
    "bandit",
    "thug",
    "guard",
    "soldier",
    "warrior",
    "commoner",
    "merchant",
    "villager",
    "noble",
    "priest",
    "pirate",
    "scout",

    // Classic basic undead
    "skeleton",
    "zombie",
    "human skeleton",
    "human zombie",

    // Everyday animals & mundane beasts
    "ape",
    "baboon",
    "badger",
    "bat",
    "bear",
    "black bear",
    "brown bear",
    "bison",
    "boar",
    "camel",
    "cat",
    "cheetah",
    "chicken",
    "constrictor snake",
    "cow",
    "crocodile",
    "crow",
    "deer",
    "dire rat",
    "dog",
    "donkey",
    "eagle",
    "elephant",
    "fox",
    "frog",
    "goat",
    "hawk",
    "heavy horse",
    "heavy warhorse",
    "horse",
    "hyena",
    "leopard",
    "light horse",
    "light warhorse",
    "lion",
    "lizard",
    "monkey",
    "mule",
    "octopus",
    "owl",
    "pig",
    "pony",
    "porpoise",
    "rat",
    "raven",
    "riding dog",
    "shark",
    "sheep",
    "snake",
    "squid",
    "tiger",
    "toad",
    "viper",
    "viper snake",
    "warhorse",
    "warpony",
    "weasel",
    "whale",
    "wolf",
    "wolverine",

    // Common vermin
    "beetle",
    "centipede",
    "fire beetle",
    "giant ant",
    "giant bee",
    "giant centipede",
    "giant fire beetle",
    "giant scorpion",
    "giant spider",
    "giant wasp",
    "monstrous centipede",
    "monstrous scorpion",
    "monstrous spider",
    "scorpion",
    "spider",
    "wasp",

    // Classic basic ooze
    "slime",
  ]),
);

const TRAILING_NUMBER_RE = /(?:\s*(?:#\d+|\(\d+\))|\s+\d+)+$/;
const SIZE_OR_CASTE_SUFFIX_RE =
  /,\s*(?:fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal\+?|worker|soldier|queen)\b.*$/i;
const BASIC_UNDEAD_SUFFIX_RE = /\b(?:skeleton|zombie)$/;
const TOKEN_DISPOSITION_FRIENDLY = 1;
const OWNERSHIP_OWNER = 3;

/**
 * Normalize a creature name into a stable lookup key.
 * Strips trailing numbering suffixes such as ` #2`, ` (3)`, or ` 2` so learning
 * one instance of a monster applies to all identically named instances.
 * @param {unknown} rawName
 * @returns {string}
 */
export function normalizeMonsterKey(rawName) {
  let text = String(rawName ?? "")
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ");
  if (!text) return "";
  text = text.replace(TRAILING_NUMBER_RE, "").trim();
  return text;
}

/**
 * Strip SRD size/caste suffixes (e.g. `"monstrous spider, small"` -> `"monstrous spider"`).
 * @param {string} normalizedKey
 * @returns {string}
 */
export function stripMonsterSizeSuffix(normalizedKey) {
  return String(normalizedKey ?? "").replace(SIZE_OR_CASTE_SUFFIX_RE, "").trim();
}

/**
 * Parse a comma- or newline-separated list of extra basic monster names into a Set of keys.
 * @param {unknown} raw
 * @returns {Set<string>}
 */
export function parseExtraBasicMonstersSetting(raw) {
  const out = new Set();
  if (!raw) return out;
  if (raw instanceof Set || Array.isArray(raw)) {
    for (const entry of raw) {
      const key = normalizeMonsterKey(entry);
      if (key) out.add(key);
    }
    return out;
  }
  for (const part of String(raw).split(/[\n,;]+/)) {
    const key = normalizeMonsterKey(part);
    if (key) out.add(key);
  }
  return out;
}

/**
 * Resolve the canonical monster key for an Actor, TokenDocument, Token, or raw name string.
 * Prefers the base world actor's name so numbered/unlinked tokens share one species key.
 * @param {object | string | null | undefined} target
 * @param {{ baseActor?: object | null, token?: object | null }} [options]
 * @returns {string}
 */
export function getMonsterKey(target, { baseActor = null, token = null } = {}) {
  if (typeof target === "string") return normalizeMonsterKey(target);
  const tokDoc = token?.document ?? token ?? target?.token ?? null;
  const actor = target?.actor ?? (target?.documentName === "Actor" || target?.type ? target : null);
  const resolvedBase = baseActor ?? tokDoc?.baseActor ?? null;
  const candidate =
    resolvedBase?.name ??
    actor?.prototypeToken?.name ??
    actor?.name ??
    tokDoc?.name ??
    target?.name ??
    "";
  return normalizeMonsterKey(candidate);
}

function _readFlag(doc, flagKey) {
  if (!doc) return undefined;
  if (typeof doc.getFlag === "function") {
    try {
      const val = doc.getFlag(SYSTEM_ID, flagKey);
      if (val !== undefined) return val;
    } catch {
      /* ignore */
    }
  }
  return doc.flags?.[SYSTEM_ID]?.[flagKey];
}

/**
 * Return the effective knowledge override mode (`"auto"`, `"known"`, or `"requireLearn"`)
 * for an actor/token pair. A token-level override takes precedence over the actor's.
 * @param {object | null | undefined} actor
 * @param {object | null | undefined} [token]
 * @returns {"auto" | "known" | "requireLearn"}
 */
export function getMonsterKnowledgeMode(actor, token = null) {
  const tokDoc = token?.document ?? token ?? actor?.token ?? null;
  const raw = _readFlag(tokDoc, MONSTER_KNOWLEDGE_MODE_FLAG) ?? _readFlag(actor, MONSTER_KNOWLEDGE_MODE_FLAG);
  if (raw === MONSTER_KNOWLEDGE_MODES.KNOWN || raw === MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN) {
    return raw;
  }
  return MONSTER_KNOWLEDGE_MODES.AUTO;
}

/**
 * Return true if `actor` is a "basic" monster that players know by default.
 * @param {object | null | undefined} actor
 * @param {object} [options]
 * @returns {boolean}
 */
export function isBasicMonster(
  actor,
  {
    token = null,
    baseActor = null,
    extraBasicNames = null,
    maxBasicAnimalCr = 1,
    maxBasicVerminCr = 1,
    maxBasicHumanoidCr = 0.5,
  } = {},
) {
  const key = getMonsterKey(actor, { baseActor, token });
  if (!key) return false;
  const stripped = stripMonsterSizeSuffix(key);

  if (DEFAULT_BASIC_MONSTERS.has(key) || (stripped && DEFAULT_BASIC_MONSTERS.has(stripped))) {
    return true;
  }

  if (extraBasicNames) {
    const extras = extraBasicNames instanceof Set ? extraBasicNames : parseExtraBasicMonstersSetting(extraBasicNames);
    if (extras.has(key) || (stripped && extras.has(stripped))) return true;
  }

  const cr = parseCrNumber(actor?.system?.details?.cr ?? actor?.system?.details?.challengeRating);
  const creatureType = String(actor?.system?.traits?.type ?? "").trim().toLowerCase();

  // Low-CR generic skeletons and zombies (e.g. "Human Warrior Skeleton", CR 1/3).
  if (BASIC_UNDEAD_SUFFIX_RE.test(stripped || key) && (cr === null || cr <= 1)) {
    return true;
  }

  if (cr !== null) {
    if (creatureType === "animal" && cr <= maxBasicAnimalCr) return true;
    if (creatureType === "vermin" && cr <= maxBasicVerminCr) return true;
    if (creatureType === "humanoid" && cr <= maxBasicHumanoidCr) return true;
  }

  return false;
}

/**
 * Return true if `actor` participates in monster knowledge hiding.
 * Player characters, player-owned NPCs, and friendly NPCs (unless overridden with
 * `requireLearn`) are excluded and always display their real names.
 * @param {object | null | undefined} actor
 * @param {{ token?: object | null, disposition?: number }} [options]
 * @returns {boolean}
 */
export function isSubjectToMonsterKnowledge(actor, { token = null, disposition = undefined } = {}) {
  if (!actor) return false;
  if (actor.type === "character") return false;
  if (actor.type !== "npc") return false;
  if (actor.hasPlayerOwner) return false;

  const mode = getMonsterKnowledgeMode(actor, token);
  if (mode === MONSTER_KNOWLEDGE_MODES.KNOWN) return false;
  if (mode === MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN) return true;

  const tokDoc = token?.document ?? token ?? actor.token ?? null;
  const disp = disposition ?? tokDoc?.disposition ?? actor.prototypeToken?.disposition ?? 0;
  if (Number(disp) === TOKEN_DISPOSITION_FRIENDLY) return false;

  return true;
}

/**
 * Return true if `user` owns `actor` (or is a GM).
 * @param {object | null | undefined} actor
 * @param {object | null | undefined} user
 * @returns {boolean}
 */
export function userOwnsActor(actor, user) {
  if (!actor || !user) return false;
  if (user.isGM) return true;
  if (typeof actor.testUserPermission === "function") {
    try {
      if (actor.testUserPermission(user, OWNERSHIP_OWNER)) return true;
    } catch {
      /* ignore */
    }
  }
  const ownership = actor.ownership;
  if (ownership && typeof ownership === "object") {
    if (Number(ownership[user.id]) >= OWNERSHIP_OWNER) return true;
    if (Number(ownership.default) >= OWNERSHIP_OWNER) return true;
  }
  return false;
}

/**
 * Read the normalized Set of monster keys learned by `user`.
 * @param {object | null | undefined} user
 * @returns {Set<string>}
 */
export function getUserKnownMonsters(user) {
  const raw = _readFlag(user, MONSTER_KNOWLEDGE_FLAG);
  const out = new Set();
  if (!Array.isArray(raw)) return out;
  for (const entry of raw) {
    const key = normalizeMonsterKey(entry);
    if (key) out.add(key);
  }
  return out;
}

/**
 * Return true if `user` knows the name of `actor` (GMs, owners, non-monsters,
 * basic monsters under `auto` mode, and explicitly learned monsters).
 * @param {object | null | undefined} actor
 * @param {object | null | undefined} user
 * @param {object} [options]
 * @returns {boolean}
 */
export function isMonsterKnown(
  actor,
  user,
  {
    token = null,
    baseActor = null,
    enabled = true,
    extraBasicNames = null,
    maxBasicAnimalCr = 1,
    maxBasicVerminCr = 1,
    maxBasicHumanoidCr = 0.5,
  } = {},
) {
  if (!enabled) return true;
  if (!user || user.isGM) return true;
  if (!actor) return true;
  if (userOwnsActor(actor, user)) return true;
  if (!isSubjectToMonsterKnowledge(actor, { token })) return true;

  const mode = getMonsterKnowledgeMode(actor, token);
  if (
    mode !== MONSTER_KNOWLEDGE_MODES.REQUIRE_LEARN &&
    isBasicMonster(actor, {
      token,
      baseActor,
      extraBasicNames,
      maxBasicAnimalCr,
      maxBasicVerminCr,
      maxBasicHumanoidCr,
    })
  ) {
    return true;
  }

  const key = getMonsterKey(actor, { baseActor, token });
  if (!key) return true;
  return getUserKnownMonsters(user).has(key);
}

/**
 * Return the name `user` should see for `actor` / `token` (either the real name
 * or `unknownLabel` when the monster is unknown to that user).
 * @param {object | null | undefined} actor
 * @param {object | null | undefined} user
 * @param {object} [options]
 * @returns {string}
 */
export function getDisplayNameForUser(
  actor,
  user,
  {
    token = null,
    baseActor = null,
    enabled = true,
    unknownLabel = UNKNOWN_MONSTER_LABEL,
    extraBasicNames = null,
  } = {},
) {
  const tokDoc = token?.document ?? token ?? null;
  const realName = String(tokDoc?.name || actor?.name || "");
  if (!realName) return realName;
  return isMonsterKnown(actor, user, { token: tokDoc, baseActor, enabled, extraBasicNames })
    ? realName
    : unknownLabel;
}

/**
 * Compute the next sorted, deduplicated `knownMonsters` array after adding or removing `monsterKey`.
 * @param {Iterable<string> | null | undefined} currentList
 * @param {unknown} monsterKey
 * @param {boolean} shouldKnow
 * @returns {{ changed: boolean, key: string, list: string[] }}
 */
export function computeUpdatedKnownMonsters(currentList, monsterKey, shouldKnow) {
  const key = normalizeMonsterKey(monsterKey);
  const next = new Set();
  if (currentList && typeof currentList[Symbol.iterator] === "function") {
    for (const entry of currentList) {
      const k = normalizeMonsterKey(entry);
      if (k) next.add(k);
    }
  }
  if (!key) {
    return { changed: false, key: "", list: [...next].sort() };
  }
  const had = next.has(key);
  if (shouldKnow) next.add(key);
  else next.delete(key);
  const changed = had !== next.has(key);
  return { changed, key, list: [...next].sort() };
}
