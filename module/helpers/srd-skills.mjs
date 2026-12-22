/**
 * Skill reference entries for `packs/srd-skills`.
 * Character skills stay on the actor; these items are lookup records.
 */

import { CTSDND35 } from "./config.mjs";
import { SRD_SKILL_TEXTS } from "./srd-skill-texts.mjs";

const ABILITY_FROM_SRD = {
  Str: "str",
  Dex: "dex",
  Con: "con",
  Int: "int",
  Wis: "wis",
  Cha: "cha",
  None: "",
};

const KNOWLEDGE_FIELDS = [
  { key: "kar", covers: "ancient mysteries, magic traditions, arcane symbols, cryptic phrases, constructs, dragons, and magical beasts" },
  { key: "ken", covers: "buildings, aqueducts, bridges, and fortifications" },
  { key: "kdu", covers: "aberrations, caverns, oozes, and spelunking" },
  { key: "kge", covers: "lands, terrain, climate, and people" },
  { key: "khi", covers: "royalty, wars, colonies, migrations, and the founding of cities" },
  { key: "klo", covers: "legends, personalities, inhabitants, laws, customs, traditions, and humanoids" },
  { key: "kna", covers: "animals, fey, giants, monstrous humanoids, plants, seasons and cycles, weather, and vermin" },
  { key: "kno", covers: "lineages, heraldry, family trees, mottoes, and personalities" },
  { key: "kps", covers: "ancient mysteries, psionic traditions, psychic symbols, cryptic phrases, astral constructs, and psionic races, including identifying psionic monsters and their powers or vulnerabilities" },
  { key: "kre", covers: "gods and goddesses, mythic history, ecclesiastic tradition, holy symbols, and undead" },
  { key: "kpl", covers: "the Inner Planes, the Outer Planes, the Astral Plane, the Ethereal Plane, outsiders, elementals, and magic related to the planes" },
];

const DB_NAME_TO_KEY = {
  Appraise: "apr",
  Autohypnosis: "ahp",
  Balance: "bal",
  Bluff: "blf",
  Climb: "clm",
  Concentration: "con",
  Craft: "crf",
  "Decipher Script": "dcp",
  Diplomacy: "dip",
  "Disable Device": "dsb",
  Disguise: "dis",
  "Escape Artist": "esc",
  Forgery: "for",
  "Gather Information": "gai",
  "Handle Animal": "han",
  Heal: "hea",
  Hide: "hid",
  Intimidate: "int",
  Jump: "jmp",
  Listen: "lis",
  "Move Silently": "mov",
  "Open Lock": "opn",
  Perform: "prf",
  Profession: "pro",
  Psicraft: "psc",
  Ride: "rid",
  Search: "src",
  "Sense Motive": "sen",
  "Sleight of Hand": "soh",
  "Speak Language": "spl",
  Spellcraft: "spc",
  Spot: "spt",
  Survival: "sur",
  Swim: "swm",
  Tumble: "tmb",
  "Use Magic Device": "umd",
  "Use Psionic Device": "upd",
  "Use Rope": "uro",
};


function abilityLabel(abilityKey) {
  if (!abilityKey) return "None";
  return CTSDND35.abilities?.[abilityKey] || String(abilityKey).toUpperCase();
}

function skillHeader(skill) {
  const bits = [
    `<strong>Key ability:</strong> ${abilityLabel(skill.ability)}`,
    `<strong>Trained only:</strong> ${skill.trainedOnly ? "Yes" : "No"}`,
    `<strong>Armor check penalty:</strong> ${skill.armorCheck ? "Yes" : "No"}`,
  ];
  if (skill.noCheck) bits.push("<strong>Check:</strong> None. You either know a language or you do not.");
  return `<p>${bits.join(". ")}.</p>`;
}

function textFor(dbName) {
  return SRD_SKILL_TEXTS[dbName] || null;
}

function entryFromConfig(key, extras = {}) {
  const def = CTSDND35.skills[key];
  if (!def) throw new Error(`Unknown skill key ${key}`);
  return {
    key,
    name: def.label,
    ability: def.ability || "",
    trainedOnly: def.untrained === false,
    armorCheck: CTSDND35.skillsArmorCheck.has(key),
    noCheck: Boolean(def.noCheck),
    source: extras.source || "SRD 3.5",
    description: extras.description || "",
  };
}

function buildDescription(skill, body) {
  return `${skillHeader(skill)}\n${String(body || "").trim()}`;
}

/**
 * @returns {Array<object>}
 */
export function buildSrdSkillEntries() {
  const entries = [];

  for (const [dbName, key] of Object.entries(DB_NAME_TO_KEY)) {
    const text = textFor(dbName);
    if (!text?.description) throw new Error(`Missing SRD text for ${dbName}`);
    let body = text.description;
    if (key === "con") {
      const psionic = textFor("Concentration (Psionic)");
      if (psionic?.description) {
        body += `\n<h3>Psionic Concentration</h3>\n${psionic.description}`;
      }
    }
    const skill = entryFromConfig(key, {
      source: text.psionic ? "SRD 3.5 (Psionics)" : "SRD 3.5",
    });
    skill.ability = ABILITY_FROM_SRD[text.ability] ?? skill.ability;
    skill.trainedOnly = text.trainedOnly;
    skill.armorCheck = text.armorCheck;
    skill.description = buildDescription(skill, body);
    entries.push(skill);
  }

  const knowledge = textFor("Knowledge");
  if (!knowledge?.description) throw new Error("Missing SRD text for Knowledge");
  for (const field of KNOWLEDGE_FIELDS) {
    const skill = entryFromConfig(field.key, { source: "SRD 3.5" });
    skill.trainedOnly = true;
    skill.armorCheck = false;
    skill.description = buildDescription(
      skill,
      `<p>${skill.name} covers ${field.covers}.</p>\n${knowledge.description}`,
    );
    entries.push(skill);
  }

  const keys = new Set(entries.map((entry) => entry.key));
  const privateTableSkills = new Set(["iaf", "mlo", "tru"]);
  for (const key of Object.keys(CTSDND35.skills)) {
    if (privateTableSkills.has(key)) continue;
    if (!keys.has(key)) throw new Error(`No skill reference for ${key}`);
  }

  entries.sort((a, b) => a.name.localeCompare(b.name));
  return entries;
}

export const SRD_SKILLS = buildSrdSkillEntries();

export function skillReferenceNameForKey(skillKey) {
  const key = String(skillKey || "");
  const parent = key.includes("--") ? key.split("--")[0] : key;
  return CTSDND35.skills[parent]?.label || "";
}
