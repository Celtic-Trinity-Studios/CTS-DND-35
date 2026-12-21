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

const SUPPLEMENT_SKILLS = [
  {
    key: "iaf",
    source: "Oriental Adventures",
    description: `
<p>Iaijutsu Focus measures a martial artist's control when drawing a weapon and striking in one motion. It is used only with training.</p>
<p><strong>Check:</strong> If you attack a flat-footed opponent immediately after drawing a melee weapon, a successful check adds extra damage. A result of 10–14 adds 1d6, and the extra damage increases by 1d6 for every 5 points above that, to a maximum of 9d6 at 50 or higher. This extra damage does not stack with sneak attack or similar precision damage, and it is not multiplied on a critical hit.</p>
<p>You can use the same check to strike an unattended object, such as a board or a stack of bricks. In that case the extra damage is halved, as with ordinary damage against objects.</p>
<p>If both participants agree to a formal iaijutsu duel, an Iaijutsu Focus check can replace the initiative check for the opening exchange.</p>
<p><strong>Action:</strong> The check is part of the attack or the duel, not a separate action.</p>
<p><strong>Try Again:</strong> Against an unattended object, yes. In combat, no, unless you sheathe the weapon and the target is flat-footed again.</p>
`.trim(),
  },
  {
    key: "mlo",
    source: "Tome of Battle",
    description: `
<p>Martial Lore identifies martial maneuvers and the fighting disciplines a creature knows. It is used only with training.</p>
<p><strong>Check:</strong></p>
<ul>
<li>Identify a maneuver you can see being initiated: DC 10 + the maneuver's level. No action. No retry.</li>
<li>Identify a maneuver recorded on a martial script: DC 10 + the maneuver's level. Full-round action. One try per day.</li>
<li>Determine every discipline a creature knows after watching it initiate at least one maneuver: DC 20 + the creature's initiator level. No action. Retry only if the creature initiates another maneuver.</li>
</ul>
<p><strong>Special:</strong> A swordsage gains a +2 bonus on Martial Lore checks involving a discipline in which that swordsage has discipline focus.</p>
`.trim(),
  },
  {
    key: "tru",
    source: "Tome of Magic",
    description: `
<p>Truespeak is the skill of pronouncing truenames correctly, especially under stress. It is used only with training. The skill is about speaking a truename aloud, not merely knowing that the name exists.</p>
<p><strong>Check:</strong> Speaking a creature's truename is DC 15 + twice the creature's Challenge Rating, or twice its Hit Dice if it has no CR. Speaking a magic item's truename is DC 15 + twice the item's caster level. A personal truename increases the DC by 2. You gain a +4 competence bonus when speaking your own personal truename.</p>
<p>Truenamers use this check to deliver utterances and recitations. Spellcasters use it to cast truename spells. A failed check means the utterance, recitation, or spell does not work. You cannot take 10 or take 20 on Truespeak checks.</p>
<p>As a free action, you can try to identify an utterance being spoken. The DC is the same as the DC to speak that utterance.</p>
<p><strong>Action:</strong> Speaking a truename is a standard action and provokes attacks of opportunity, unless the effect says otherwise.</p>
<p><strong>Try Again:</strong> Yes.</p>
<p><strong>Synergy:</strong> 5 ranks in Truespeak grant a +2 bonus on Knowledge checks made to research truenames.</p>
`.trim(),
  },
];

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

  for (const extra of SUPPLEMENT_SKILLS) {
    const skill = entryFromConfig(extra.key, { source: extra.source });
    skill.description = buildDescription(skill, extra.description);
    entries.push(skill);
  }

  const keys = new Set(entries.map((entry) => entry.key));
  for (const key of Object.keys(CTSDND35.skills)) {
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
