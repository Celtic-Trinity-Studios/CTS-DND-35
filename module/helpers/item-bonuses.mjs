/**
 * Always-on numeric bonuses from feats, class features, races, and classes.
 * Names stay on the imported item. This file only reads mechanics: rules text,
 * stored modifiers, and Hero Lab evals.
 */

import { CTSDND35 } from "./config.mjs";
import { featureIsOn } from "./feature-toggles.mjs";
import { subsystemOwnedFeatures } from "./subsystems-gate.mjs";
import {
  martialStanceIsActive,
  parseMartialManeuver,
  parseMartialMechanics,
} from "./martial-maneuvers.mjs";
import { characterSkillCatalog } from "./imported-skills.mjs";
import { SPECIALTY_KEY_SEP } from "./skill-specialties.mjs";
import { NO_EFFECT, gearEffects, hasGearEffect } from "./gear-effects.mjs";
import { parseConditionalBonuses } from "./gear-conditional.mjs";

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

const HL_SKILLS = {
  kappraise: "apr",
  kbalance: "bal",
  kbluff: "blf",
  kclimb: "clm",
  kconcent: "con",
  kcraft: "crf",
  kdecipher: "dcp",
  kdecscript: "dcp",
  kdiplomacy: "dip",
  kdisable: "dsb",
  kdisguise: "dis",
  kescartist: "esc",
  kforgery: "for",
  kgatherinf: "gai",
  khandleanim: "han",
  kheal: "hea",
  khide: "hid",
  kintimidate: "int",
  kjump: "jmp",
  kknowarc: "kar",
  kknowarcan: "kar",
  kknowarcen: "ken",
  kknowdun: "kdu",
  kknoweng: "ken",
  kknowgeo: "kge",
  kkknowhist: "khi",
  kknowhist: "khi",
  kknowloc: "klo",
  kkknownat: "kna",
  kknownat: "kna",
  kknownob: "kno",
  kknowpln: "kpl",
  kknowrel: "kre",
  kknowpsi: "kps",
  klisten: "lis",
  kmovesil: "mov",
  kopenlock: "opn",
  kperform: "prf",
  kprofession: "pro",
  kride: "rid",
  ksearch: "src",
  ksensemot: "sen",
  ksleight: "soh",
  kspellcraft: "spc",
  kspellcr: "spc",
  kspot: "spt",
  ksurvival: "sur",
  kswim: "swm",
  ktumble: "tmb",
  kusemagic: "umd",
  kuseropes: "uro",
  kuserope: "uro",
  kautohyp: "ahp",
  kpsicraft: "psc",
  kusepsion: "upd",
  kappraise: "apr",
  kbalance: "bal",
  kbluff: "blf",
  kclimb: "clm",
  kconcent: "con",
  kdiplomacy: "dip",
  kdisable: "dsb",
  kgatherinf: "gai",
  khandleanm: "han",
  kheal: "hea",
  khide: "hid",
  kintim: "int",
  kjump: "jmp",
  kcrafalch: "crf--alchemy",
  kcrafblack: "crf--blacksmithing",
  kcraftrap: "crf--trapmaking",
  kcrafarm: "crf--armorsmithing",
  kcrafweap: "crf--weaponsmithing",
  kcraftinke: "crf--tinkering",
  kprofminer: "pro--miner",
  kprofsail: "pro--sailor",
};

const SITUATIONAL_RX =
  /\b(when|while|against|versus|vs\.?|during|unless|if|as long as|to resist|to notice|to avoid|confirm(?:ing)? a|cover|flanking|charge|mounted|underwater|poison|enchantment|fear effects?|illusion|disbelief|disbelieve|stone or metal|unusual stonework|within \d+|per day|spell slot|caster level checks?|rage|raging|defensive stance|fight(?:ing)? defensively|total defense|favored enem(?:y|ies)|favored terrain|traps?|psionically focused|you make to|mount's|animal companion|familiar|inspire|smite|wild shape|selected weapon|chosen weapon|weapon you selected|weapon (?:he|she|the character) has selected|nonlethal|hot environment|the same skill|other checks|bright light|when resisting|saving throw bonus)\b/i;

const SAVE_WORDS = {
  fortitude: "fort",
  fort: "fort",
  reflex: "ref",
  reflexes: "ref",
  will: "will",
};

function emptyBonuses() {
  return {
    hp: 0,
    hpPerHd: 0,
    init: 0,
    fort: 0,
    ref: 0,
    will: 0,
    dodge: 0,
    naturalArmor: 0,
    naturalArmorSet: 0,
    shield: 0,
    ac: 0,
    dr: 0,
    drBypass: "",
    attack: 0,
    damage: 0,
    landSpeed: 0,
    grapple: 0,
    sr: 0,
    blindsense: 0,
    darkvision: 0,
    darkvisionAdd: 0,
    darkvisionDouble: 0,
    lowLight: false,
    chaToSaves: false,
    steadySpeed: false,
    abilities: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    skills: {},
    strSkills: 0,
    dexSkills: 0,
    chosenSkill: 0,
    untrainedSkills: 0,
    meleeAttack: 0,
    meleeDamage: 0,
    speedHalf: false,
    notes: [],
  };
}

function plainText(value) {
  return String(value ?? "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[’`]/g, "'")
    .replace(/[−–—]/g, "-")
    .replace(/\brefl\s+ex\b/gi, "reflex")
    .replace(/\s+/g, " ")
    .trim();
}

function benefitText(raw) {
  const text = plainText(raw);
  const benefit = text.match(/\bBenefit:\s*([\s\S]*?)(?:\b(?:Normal|Special|Prerequisites?):|$)/i);
  return (benefit ? benefit[1] : text).trim();
}

function addSkill(bonuses, key, value) {
  const amount = Math.trunc(Number(value) || 0);
  if (!key || !amount) return;
  bonuses.skills[key] = (bonuses.skills[key] || 0) + amount;
}

function skillKeyFromLabel(label) {
  const raw = String(label || "")
    .toLowerCase()
    .replace(/checks?/g, "")
    .replace(/\bskills?\b/g, "")
    .replace(/[()[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!raw) return "";
  for (const [key, def] of Object.entries(characterSkillCatalog())) {
    if (String(def.label || "").toLowerCase() === raw) return key;
  }
  const specialty = raw.match(/^(craft|perform|profession|knowledge)\s+(.+)$/);
  if (specialty && (/\b(?:that|which|when|related|other|using)\b/.test(specialty[2]) || specialty[2].split(" ").length > 3)) {
    return "";
  }
  if (specialty) {
    const parent = { craft: "crf", perform: "prf", profession: "pro", knowledge: "klo" }[specialty[1]];
    if (specialty[1] === "knowledge") {
      for (const [key, def] of Object.entries(characterSkillCatalog())) {
        if (String(def.label || "").toLowerCase() === `knowledge (${specialty[2]})`) return key;
      }
      if (!/^(arcana|dungeoneering|engineering|psionics|geography|history|local|nature|nobility|the planes|religion)\b/.test(specialty[2])) {
        return "";
      }
    }
    const slug = specialty[2].replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return slug ? `${parent}${SPECIALTY_KEY_SEP}${slug}` : parent;
  }
  if (raw === "move silently") return "mov";
  if (raw === "use magic device") return "umd";
  if (raw === "sleight of hand") return "soh";
  if (raw === "escape artist") return "esc";
  if (raw === "gather information") return "gai";
  if (raw === "sense motive") return "sen";
  if (raw === "decipher script") return "dcp";
  if (raw === "open lock") return "opn";
  if (raw === "handle animal") return "han";
  if (raw === "use rope") return "uro";
  if (raw === "concentration") return "con";
  return "";
}

function splitSkillList(text) {
  return String(text || "")
    .replace(/\band\b/gi, ",")
    .split(/,/)
    .map((part) => part.replace(/^\s*all\s+/i, "").replace(/\s+checks?$/i, "").trim())
    .filter(Boolean);
}

function situational(sentence) {
  if (/\b(?:small|medium|large) size\b/i.test(sentence) && /\barmor class\b/i.test(sentence)) return true;
  const text = String(sentence || "").replace(/\([^)]*\)/g, " ").replace(/\beven if\b/gi, " ");
  return SITUATIONAL_RX.test(text);
}

/** Keep an always-on bonus that is followed by flavor text containing "when". */
function alwaysOnLead(sentence) {
  const text = String(sentence || "");
  const colon = text.indexOf(":");
  if (colon <= 0) return "";
  const lead = text.slice(0, colon).trim();
  if (!lead || situational(lead) || !/[+-]\d+/.test(lead)) return "";
  return lead;
}

function signed(match, index = 1) {
  return Math.trunc(Number(match?.[index]) || 0);
}

function weaponSpecific(sentence) {
  return /\b(?:selected|chosen) weapon\b|\bweapon (?:you|he|she|the character) (?:selected|has selected)\b|\busing the selected\b/i.test(sentence);
}

function skillLabelsFromClause(clause) {
  const body = String(clause || "")
    .split(":")[0]
    .replace(/[.]+$/g, "")
    .replace(/\s+checks?\b/gi, "")
    .trim();
  return splitSkillList(body);
}

function sentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+|\n+|;\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Parse always-on bonuses from English rules text.
 * @param {string} raw
 * @param {{ selection?: string }} [options]
 */
export function parseBonusText(raw, options = {}) {
  const bonuses = emptyBonuses();
  const seenSentences = new Set();
  const text = sentences(benefitText(raw)).filter((sentence) => {
    const key = sentence.toLowerCase();
    if (seenSentences.has(key)) return false;
    seenSentences.add(key);
    return true;
  }).join(" ");
  if (!text) return bonuses;
  const level = Math.max(0, Math.floor(Number(options.level) || 0));
  const designatedDodge = /\bpsionically focused\b/i.test(text) || /\bdesignat(?:e|ed) (?:an |one )?opponent\b/i.test(text);

  const hdHp = text.match(/\b(?:gain|gains)\s+(?:a number of\s+)?hit points equal to (?:your |his or her |the character's )?current Hit Dice\b/i)
    || text.match(/\bhit points equal to (?:your |his or her )?Hit Dice\b/i)
    || text.match(/\b(?:add \+?|gain(?:s)? \+?)(\d+) to your hit points gained at each level\b/i);
  if (hdHp) bonuses.hpPerHd += Number(hdHp[1] || 1);
  const hdHpLoss = text.match(/\bsubtract (\d+) from your hit points gained at each level\b/i);
  if (hdHpLoss) bonuses.hpPerHd -= Number(hdHpLoss[1]);

  let requiredLevel = 0;
  for (let sentence of sentences(text)) {
    if (/\((?:Ex|Su|Sp)\)\s*:/.test(sentence) || /^[A-Z][^:]{0,48}:/.test(sentence)) requiredLevel = 0;
    const gated = sentence.match(/\bat (\d+)(?:st|nd|rd|th) level\b/i);
    if (gated) requiredLevel = Number(gated[1]);
    if (situational(sentence)) {
      const lead = alwaysOnLead(sentence);
      if (!lead) continue;
      sentence = lead;
    }
    if (level && requiredLevel && level < requiredLevel) continue;

    const flatHp = sentence.match(/\b(?:gain|gains)\s+\+?(\d+)\s+hit points\b/i)
      || sentence.match(/\+(\d+)\s+hit points\b/i)
      || sentence.match(/\+(\d+)\s+to your hit point total\b/i);
    if (flatHp && !/\bHit Dice\b/i.test(sentence) && !/\bper\b/i.test(sentence) && !/\beach level\b/i.test(sentence)) {
      bonuses.hp += Number(flatHp[1]);
    }

    const init = sentence.match(/([+-]\d+)\s+bonus on initiative checks\b/i)
      || sentence.match(/([+-]\d+)\s+penalty on initiative checks\b/i)
      || sentence.match(/([+-]\d+)\s+(?:bonus |penalty )?(?:on|to) initiative\b/i);
    if (init) bonuses.init += signed(init);

    const allSaves = sentence.match(/([+-]\d+)\s+(?:(?:resistance|morale|luck|sacred|profane|insight|racial)\s+)?bonus (?:on|to) all saving throws\b/i)
      || sentence.match(/([+-]\d+)\s+to all saving throws\b/i);
    if (allSaves) {
      const amount = signed(allSaves);
      bonuses.fort += amount;
      bonuses.ref += amount;
      bonuses.will += amount;
    } else {
      const oneSave = sentence.match(/([+-]\d+)\s+(?:(?:competence|resistance|morale|luck|insight|racial)\s+)?bonus on (?:all )?(Fortitude|Reflex|Will) sav(?:ing throws?|es)\b/i);
      if (oneSave) bonuses[SAVE_WORDS[oneSave[2].toLowerCase()]] += signed(oneSave);
      const savePenalty = sentence.match(/([+-]\d+)\s+penalty on (?:all )?(Fortitude|Reflex|Will) sav(?:ing throws|es)\b/i);
      if (savePenalty) bonuses[SAVE_WORDS[savePenalty[2].toLowerCase()]] += signed(savePenalty);
    }

    const dodge = sentence.match(/([+-]\d+)\s+dodge bonus to (?:your )?(?:Armor Class|AC)\b/i);
    if (dodge && !designatedDodge) bonuses.dodge += signed(dodge);
    else {
      const armor = sentence.match(/([+-]\d+)\s+(?:(?:insight|luck|sacred|profane|competence|deflection|enhancement|resistance)\s+)?bonus to (?:your )?(?:Armor Class|AC)\b/i);
      if (armor) bonuses.ac += signed(armor);
    }
    const naturalSet = sentence.match(/\bnatural armor(?: bonus)? increases to \+?(\d+)\b/i);
    if (naturalSet) bonuses.naturalArmorSet = Math.max(bonuses.naturalArmorSet, Number(naturalSet[1]));
    const natural = sentence.match(/([+-]\d+)\s+natural armor(?: bonus)?\b/i)
      || sentence.match(/\bnatural armor bonus of \+?(\d+)\b/i)
      || sentence.match(/\bnatural armor(?: bonus)? (?:improves|increases) by \+?(\d+)\b/i);
    if (natural && !naturalSet) bonuses.naturalArmor += signed(natural);
    const shield = sentence.match(/([+-]\d+)\s+shield bonus to (?:your )?(?:Armor Class|AC)\b/i);
    if (shield) bonuses.shield += signed(shield);

    if (!weaponSpecific(sentence)) {
      const attack = sentence.match(/([+-]\d+)\s+bonus on all attacks?(?: rolls)?\b/i)
        || sentence.match(/([+-]\d+)\s+bonus on all attack rolls\b/i);
      if (attack) bonuses.attack += signed(attack);
      const damage = sentence.match(/([+-]\d+)\s+bonus on all damage rolls\b/i);
      if (damage) bonuses.damage += signed(damage);
    }
    const meleeAttack = sentence.match(/([+-]\d+)\s+(?:bonus|penalty) on melee attack rolls\b/i);
    if (meleeAttack) bonuses.meleeAttack += signed(meleeAttack);
    const meleeDamage = sentence.match(/([+-]\d+)\s+bonus on damage rolls after successful melee attacks\b/i);
    if (meleeDamage) bonuses.meleeDamage += signed(meleeDamage);

    const speed = !/\b(?:swim|fly|climb|burrow) speed\b/i.test(sentence) && (
      sentence.match(/\b(?:base )?(?:land )?speed (?:increases by|is increased by)\s+\+?(\d+)\s*(?:feet|ft)\b/i)
      || sentence.match(/\+(\d+)\s*(?:foot|feet|ft)\.? bonus to (?:your )?(?:base )?(?:land )?speed\b/i)
      || sentence.match(/\bfaster than the norm for (?:his|her|your|its|their) race by \+?(\d+)\s*(?:feet|ft)\b/i)
    );
    if (speed) bonuses.landSpeed += signed(speed);
    if (/\bbase land speed is halved\b/i.test(sentence)) bonuses.speedHalf = true;
    const sr = sentence.match(/\bspell resistance increases by \+?(\d+)\b/i);
    if (sr) bonuses.sr += signed(sr);
    if (/\bmove at this speed even when wearing medium or heavy armor\b/i.test(sentence)) bonuses.steadySpeed = true;

    const grapple = sentence.match(/([+-]\d+)\s+(?:(?:racial|competence)\s+)?bonus on (?:all )?grapple checks\b/i);
    if (grapple) bonuses.grapple += signed(grapple);

    const chosen = sentence.match(/([+-]\d+)\s+bonus on all (?:skill )?checks (?:involving|with) that skill\b/i)
      || sentence.match(/([+-]\d+)\s+bonus on checks using (?:the specifi\s*ed skill|that skill)\b/i)
      || sentence.match(/([+-]\d+)\s+bonus on all checks involving the skill\b/i)
      || sentence.match(/([+-]\d+)\s+bonus on checks for each chosen skill\b/i)
      || sentence.match(/([+-]\d+)\s+(?:competence\s+)?bonus on checks made with that skill\b/i)
      || sentence.match(/([+-]\d+)\s+bonus on all skill checks with (?:the selected skill|that skill)\b/i);
    if (chosen) bonuses.chosenSkill += signed(chosen);
    const untrained = sentence.match(/([+-]\d+)\s+bonus on all untrained skill checks\b/i);
    if (untrained) bonuses.untrainedSkills += signed(untrained);
    const strSkills = sentence.match(/([+-]\d+)\s+bonus on Strength-based skill checks\b/i);
    if (strSkills) bonuses.strSkills += signed(strSkills);
    const dexSkills = sentence.match(/([+-]\d+)\s+penalty on Dexterity-based skill checks\b/i)
      || sentence.match(/([+-]\d+)\s+bonus on Dexterity-based skill checks\b/i);
    if (dexSkills) bonuses.dexSkills += signed(dexSkills);

    if (!/\bchoose\b/i.test(sentence)) {
      for (const ability of sentence.matchAll(/([+-]\d+)\s+(?:(?:inherent|racial)\s+)?(?:bonus )?to (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\b/gi)) {
        bonuses.abilities[ABILITY_WORDS[ability[2].toLowerCase()]] += signed(ability);
      }
    }

    if (
      /\bCharisma (?:bonus|modifier)\b/i.test(sentence)
      && /\bsaving throws\b/i.test(sentence)
      && /\b(?:bonus|applies)\b/i.test(sentence)
    ) {
      bonuses.chaToSaves = true;
    }

    const those = sentence.match(/([+-]\d+)\s+(?:(?:racial|competence|insight|morale|luck)\s+)?bonus on those checks\b/i);
    if (those) {
      const before = sentence.slice(0, those.index).toLowerCase();
      for (const [key, def] of Object.entries(characterSkillCatalog())) {
        const label = String(def.label || "").toLowerCase();
        if (label && before.includes(label)) addSkill(bonuses, key, signed(those));
      }
    }

    const skillPatterns = [
      /([+-]\d+)\s+(?:(?:racial|competence|insight|morale|luck|perfection)\s+)?(?:bonus|penalty)\s+(?:on|to)\s+(?:all |any )?([^.;]+?)(?=\s+and\s+a\s+[+-]\d+|\s*,\s*a\s+[+-]\d+|[.;]|$)/gi,
      /([+-]\d+)\s+to\s+([^.;]+?)\s+checks\b/gi,
    ];
    for (const pattern of skillPatterns) {
      for (const skillBonus of sentence.matchAll(pattern)) {
        const clause = skillBonus[2] || "";
        if (!/\bchecks?\b/i.test(clause) && pattern === skillPatterns[0]) continue;
        if (situational(clause)) continue;
        const amount = signed(skillBonus);
        for (const label of skillLabelsFromClause(clause)) {
          if (/initiative|attack|saving throw|caster level|grapple|damage|armor class|\bAC\b/i.test(label)) continue;
          if (/^(?:knowledge|craft|profession|perform)\b/i.test(label) && !skillKeyFromLabel(label) && !/\(/.test(label)) {
            if (/^knowledge\b/i.test(label)) {
              for (const [skillKey, def] of Object.entries(characterSkillCatalog())) {
                if (String(def?.label || "").toLowerCase().startsWith("knowledge (")) addSkill(bonuses, skillKey, amount);
              }
            }
            continue;
          }
          if (/^knowledge\b/i.test(label) && !skillKeyFromLabel(label)) {
            for (const [key, def] of Object.entries(characterSkillCatalog())) {
              if (String(def?.label || "").toLowerCase().startsWith("knowledge (")) addSkill(bonuses, key, amount);
            }
            continue;
          }
          addSkill(bonuses, skillKeyFromLabel(label), amount);
        }
      }
    }

    const dark = sentence.match(/\bdarkvision\b[^.]{0,90}?(\d+)\s*(?:feet|ft)\b/i)
      || sentence.match(/\b(\d+)\s*-?\s*(?:foot|feet|ft\.?)\s+darkvision\b/i)
      || sentence.match(/\bsee in the dark up to (\d+)\s*(?:feet|ft)\b/i);
    if (dark) bonuses.darkvision = Math.max(bonuses.darkvision, Number(dark[1]));
    else if (/\bdarkvision spell\b/i.test(sentence)) bonuses.darkvision = Math.max(bonuses.darkvision, 60);
    const darkAdd = sentence.match(/\badd (\d+) feet to the range of (?:your |the character's |his or her )?darkvision\b/i);
    if (darkAdd) bonuses.darkvisionAdd += Number(darkAdd[1]);
    if (/\brange of (?:the character's |your |his or her )?darkvision doubles\b/i.test(sentence)) bonuses.darkvisionDouble += 1;
    if (
      /\b(?:gains?|has|have|acquires?)\s+low-light vision\b/i.test(sentence)
      || /^low-light vision\b/i.test(sentence)
      || /\band low-light vision\b/i.test(sentence)
      || /,\s*low-light vision\b/i.test(sentence)
      || /\blow-light vision\s*:/i.test(sentence)
    ) {
      bonuses.lowLight = true;
    }
    const featDr = sentence.match(/\bdamage reduction\s+(\d+)\s*\/\s*(cold iron|[^\s,.):;]+)/i);
    if (featDr) {
      bonuses.dr = Math.max(bonuses.dr, Number(featDr[1]));
      bonuses.drBypass = /^[—–-]+$/.test(featDr[2]) ? "" : featDr[2];
    }
  }

  const selection = String(options.selection || "").trim();
  if (bonuses.chosenSkill && selection) {
    addSkill(bonuses, skillKeyFromLabel(selection) || selection.toLowerCase(), bonuses.chosenSkill);
  }
  return bonuses;
}

function hlSkillKey(id) {
  const key = String(id || "").trim().toLowerCase();
  if (HL_SKILLS[key]) return HL_SKILLS[key];
  const craft = key.match(/^kcraf(?:t)?(.+)$/);
  if (craft) return skillKeyFromLabel(`Craft ${craft[1]}`);
  const prof = key.match(/^kprof(.+)$/);
  if (prof) return skillKeyFromLabel(`Profession ${prof[1]}`);
  return "";
}

/**
 * Parse always-on bonuses from Hero Lab eval scripts stored on import flags.
 * @param {Iterable<string>} evals
 */
export function parseHlEvals(evals = []) {
  const bonuses = emptyBonuses();
  for (const raw of evals || []) {
    const text = String(raw || "");
    if (/field\[hIsOn/i.test(text)) continue;
    const conditional = /doneif\s*\(|\bif\s*\(/i.test(text);
    for (const match of text.matchAll(/#skillbonus\[(\w+)\]\s*([+-])=\s*(\d+)/gi)) {
      if (conditional) continue;
      addSkill(bonuses, hlSkillKey(match[1]), match[2] === "-" ? -Number(match[3]) : Number(match[3]));
    }
    for (const match of text.matchAll(/(?:hero\.|container\.)?child(?:found)?\[(\w+)\]\.field\[(?:Racial|Bonus|Misc)\]\.value\s*(?:\+=\s*(-?\d+)|=[^\n]*?\+\s*(\d+))/gi)) {
      if (conditional) continue;
      const amount = match[2] != null ? Number(match[2]) : Number(match[3]);
      addSkill(bonuses, hlSkillKey(match[1]), amount);
    }
    if (conditional) continue;
    const natural = text.match(/tACNatural\]\.value\s*\+=\s*(-?\d+)/i);
    if (natural) bonuses.naturalArmor += Number(natural[1]);
    const hpFlat = text.match(/Totals\]\.field\[tHP\]\.value\s*=\s*[\s\S]*?\+\s*(\d+)\s*$/i);
    if (hpFlat && !/tHitDice/i.test(text)) bonuses.hp += Number(hpFlat[1]);
    if (/tHP[\s\S]*tHitDice|tHitDice[\s\S]*tHP/i.test(text) && /\+/.test(text)) bonuses.hpPerHd += 1;
    const dark = text.match(/rDarkVis2?\]\.field\[Value\]\.value\s*=\s*maximum\((\d+)/i);
    if (dark) bonuses.darkvision = Math.max(bonuses.darkvision, Number(dark[1]));
    const speed = text.match(/tSpeed\]\.value\s*\+=\s*(\d+)/i);
    if (speed) bonuses.landSpeed += Number(speed[1]);
    const init = text.match(/Initiative\]\.field\[(?:Bonus|Misc|Total)\]\.value\s*\+=\s*(-?\d+)/i);
    if (init) bonuses.init += Number(init[1]);
    const dodge = text.match(/tACDodge\]\.value\s*\+=\s*(-?\d+)/i);
    if (dodge) bonuses.dodge += Number(dodge[1]);
    for (const save of text.matchAll(/child\[v(Fort|Ref|Will)\]\.field\[vBase\]\.value\s*=\s*[^+\n]*\+\s*(-?\d+)/gi)) {
      const key = save[1].toLowerCase() === "fort" ? "fort" : save[1].toLowerCase() === "ref" ? "ref" : "will";
      bonuses[key] += Number(save[2]);
    }
  }
  return bonuses;
}

const HL_BOOTSTRAP_BONUSES = {
  rdarkvis: { darkvision: 60 },
  rdarkvis2: { darkvision: 60 },
  rlowlight: { lowLight: true },
  rlowlight2: { lowLight: true },
  rsturdy: { steadySpeed: true },
  rhlsaves: { fort: 1, ref: 1, will: 1 },
};

export function parseHlBootstraps(bootstraps = []) {
  const bonuses = emptyBonuses();
  for (const raw of bootstraps || []) {
    const id = String(raw?.thing || raw || "").trim().toLowerCase();
    const extra = HL_BOOTSTRAP_BONUSES[id];
    if (!extra) continue;
    if (extra.darkvision) bonuses.darkvision = Math.max(bonuses.darkvision, extra.darkvision);
    if (extra.lowLight) bonuses.lowLight = true;
    if (extra.steadySpeed) bonuses.steadySpeed = true;
    if (extra.fort) bonuses.fort += extra.fort;
    if (extra.ref) bonuses.ref += extra.ref;
    if (extra.will) bonuses.will += extra.will;
  }
  return bonuses;
}

/**
 * Hero Lab race records store natural armor in fields.rAC, often as "1" or "+1".
 * @param {object | null | undefined} fields
 * @returns {number}
 */
export function naturalArmorFromHlFields(fields) {
  if (!fields || typeof fields !== "object") return 0;
  const raw = fields.rAC ?? fields.rac ?? fields.naturalArmor;
  if (raw == null || raw === "") return 0;
  const n = Number(String(raw).trim().replace(/^\+/, ""));
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function hlFlags(item) {
  const flags = item?.flags && typeof item.flags === "object" ? item.flags : {};
  for (const value of Object.values(flags)) {
    if (value && typeof value === "object" && (Array.isArray(value.evals) || Array.isArray(value.bootstraps) || value.fields)) return value;
  }
  if (Array.isArray(item?.system?.evals) || Array.isArray(item?.evals) || Array.isArray(item?.system?.bootstraps) || Array.isArray(item?.bootstraps)) {
    return {
      evals: item.system?.evals || item.evals || [],
      bootstraps: item.system?.bootstraps || item.bootstraps || [],
      fields: item.system?.fields || item.fields || {},
    };
  }
  return null;
}

function storedBonuses(system) {
  const source = system?.modifiers;
  if (!source || typeof source !== "object") return null;
  const bonuses = emptyBonuses();
  let any = false;
  for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "naturalArmorSet", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "blindsense", "darkvision", "darkvisionAdd", "darkvisionDouble", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage", "dr"]) {
    const value = Math.trunc(Number(source[key]) || 0);
    if (value) {
      bonuses[key] = value;
      any = true;
    }
  }
  if (source.drBypass) bonuses.drBypass = String(source.drBypass);
  if (source.lowLight === true) {
    bonuses.lowLight = true;
    any = true;
  }
  if (source.chaToSaves === true) {
    bonuses.chaToSaves = true;
    any = true;
  }
  if (source.steadySpeed === true) {
    bonuses.steadySpeed = true;
    any = true;
  }
  if (source.speedHalf === true) {
    bonuses.speedHalf = true;
    any = true;
  }
  for (const key of ["strSkills", "dexSkills"]) {
    const value = Math.trunc(Number(source[key]) || 0);
    if (value) {
      bonuses[key] = value;
      any = true;
    }
  }
  for (const key of Object.keys(bonuses.abilities)) {
    const value = Math.trunc(Number(source.abilities?.[key] ?? source[key]) || 0);
    if (value && source.abilities) {
      bonuses.abilities[key] = value;
      any = true;
    }
  }
  if (source.skills && typeof source.skills === "object") {
    for (const [key, value] of Object.entries(source.skills)) {
      const amount = Math.trunc(Number(value) || 0);
      if (!amount) continue;
      addSkill(bonuses, skillKeyFromLabel(key) || key, amount);
      any = true;
    }
  }
  return any ? bonuses : null;
}

/** Fill gaps from a second reading of the same item, without counting a bonus twice. */
function mergeSupplement(into, extra) {
  if (!extra) return into;
  for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "naturalArmorSet", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage", "darkvisionAdd", "darkvisionDouble", "dr"]) {
    if (!into[key] && extra[key]) into[key] = Math.trunc(Number(extra[key]) || 0);
  }
  if (!into.drBypass && extra.drBypass) into.drBypass = String(extra.drBypass);
  if (!into.strSkills && extra.strSkills) into.strSkills = Math.trunc(Number(extra.strSkills) || 0);
  if (!into.dexSkills && extra.dexSkills) into.dexSkills = Math.trunc(Number(extra.dexSkills) || 0);
  into.darkvision = Math.max(into.darkvision, Math.trunc(Number(extra.darkvision) || 0));
  into.blindsense = Math.max(into.blindsense, Math.trunc(Number(extra.blindsense) || 0));
  into.naturalArmorSet = Math.max(into.naturalArmorSet, Math.trunc(Number(extra.naturalArmorSet) || 0));
  into.lowLight = into.lowLight || extra.lowLight === true;
  into.chaToSaves = into.chaToSaves || extra.chaToSaves === true;
  into.steadySpeed = into.steadySpeed || extra.steadySpeed === true;
  into.speedHalf = into.speedHalf || extra.speedHalf === true;
  for (const key of Object.keys(into.abilities)) {
    if (!into.abilities[key] && extra.abilities?.[key]) into.abilities[key] = Math.trunc(Number(extra.abilities[key]) || 0);
  }
  for (const [key, value] of Object.entries(extra.skills || {})) {
    if (!into.skills[key]) addSkill(into, key, value);
  }
  return into;
}

function mergeBonuses(into, extra) {
  if (!extra) return into;
  for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage", "darkvisionAdd", "darkvisionDouble"]) {
    into[key] += Math.trunc(Number(extra[key]) || 0);
  }
  if (extra.dr && Math.trunc(Number(extra.dr) || 0) >= Math.trunc(Number(into.dr) || 0)) {
    into.dr = Math.trunc(Number(extra.dr) || 0);
    into.drBypass = String(extra.drBypass || into.drBypass || "");
  }
  into.naturalArmorSet = Math.max(into.naturalArmorSet, Math.trunc(Number(extra.naturalArmorSet) || 0));
  into.darkvision = Math.max(into.darkvision, Math.trunc(Number(extra.darkvision) || 0));
  into.blindsense = Math.max(into.blindsense, Math.trunc(Number(extra.blindsense) || 0));
  into.lowLight = into.lowLight || extra.lowLight === true;
  into.chaToSaves = into.chaToSaves || extra.chaToSaves === true;
  into.steadySpeed = into.steadySpeed || extra.steadySpeed === true;
  into.speedHalf = into.speedHalf || extra.speedHalf === true;
  into.strSkills += Math.trunc(Number(extra.strSkills) || 0);
  into.dexSkills += Math.trunc(Number(extra.dexSkills) || 0);
  for (const key of Object.keys(into.abilities)) {
    into.abilities[key] += Math.trunc(Number(extra.abilities?.[key]) || 0);
  }
  for (const [key, value] of Object.entries(extra.skills || {})) addSkill(into, key, value);
  return into;
}

function hasAnyBonus(bonuses) {
  if (!bonuses) return false;
  if (bonuses.lowLight || bonuses.darkvision || bonuses.chaToSaves || bonuses.steadySpeed || bonuses.speedHalf) return true;
  if (bonuses.strSkills || bonuses.dexSkills) return true;
  for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "naturalArmorSet", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "blindsense", "darkvisionAdd", "darkvisionDouble", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage", "dr"]) {
    if (bonuses[key]) return true;
  }
  if (Object.values(bonuses.abilities || {}).some(Boolean)) return true;
  return Object.values(bonuses.skills || {}).some(Boolean);
}

function parenChoice(name) {
  const match = String(name || "").match(/\(([^)]+)\)\s*$/);
  return match ? match[1].trim() : "";
}

/** Rules text stored as a string or as a Foundry description object. */
function itemDescriptionText(item) {
  const raw = item?.system?.description ?? item?.description ?? "";
  if (raw && typeof raw === "object") return String(raw.value ?? raw.content ?? "");
  return String(raw || "");
}

/** Always-on initiative from the Improved Initiative and Superior Initiative feat names. */
function srdInitiativeBonusForName(name) {
  const trimmed = String(name || "").trim();
  if (/^improved initiative$/i.test(trimmed)) return 4;
  if (/^superior initiative$/i.test(trimmed)) return 8;
  return 0;
}

function itemNameKey(item) {
  return String(item?.name || "").trim().toLowerCase();
}

const GEAR_TYPES = ["weapon", "armor", "equipment", "consumable", "enhancement"];

/** Passive bonuses of a magic item. At runtime these arrive as typed Changes (ext/gear-ext.mjs). */
function gearBonuses(item) {
  const bonuses = emptyBonuses();
  const name = String(item?.name || "");
  if (NO_EFFECT.test(name)) return bonuses;
  const fx = gearEffects(item);
  if (hasGearEffect(fx)) {
    for (const row of fx.changes) {
      if (row.condition) continue;
      const v = Math.trunc(Number(row.formula) || 0);
      const k = row.key;
      if (k in bonuses.abilities) bonuses.abilities[k] += v;
      else if (k.startsWith("skill:")) addSkill(bonuses, k.slice(6), v);
      else if (k === "saves") for (const s of ["fort", "ref", "will"]) bonuses[s] += v;
      else if (k === "dr") {
        bonuses.dr = v;
        bonuses.drBypass = row.note || "";
      } else if (k === "deflection" || k === "armor") bonuses.ac += v;
      else if (typeof bonuses[k] === "number") bonuses[k] += v;
    }
    return bonuses;
  }
  if (item.type === "consumable" || item.type === "enhancement") return bonuses;
  // "+1 to +5 resistance bonus" takes the value in the item's name.
  const named = /\+(\d+)/.exec(name)?.[1];
  const text = plainText(itemDescriptionText(item))
    .replace(/\+\s*\d+\s*(?:to|through|-)\s*\+\s*\d+/gi, named ? `+${named}` : "a variable")
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !/\b(?:hardness|for \d+ (?:rounds?|minutes?|hours?|days?)|lasts? (?:for )?\d|once per|times per|(?:rope|bag|object|figurine|statue|golem) (?:itself )?(?:has|gains))\b/i.test(s))
    .join(" ");
  const parsed = parseBonusText(text);
  const stored = storedBonuses(item?.system || {});
  return stored ? mergeSupplement(parsed, stored) : parsed;
}

/** Drop stored copies of bonuses that the item's text says are conditional. */
function dropConditionalCopies(stored, text) {
  if (!stored) return stored;
  for (const row of parseConditionalBonuses(text)) {
    const v = Math.trunc(Number(row.formula) || 0);
    for (const k of row.key === "saves" ? ["fort", "ref", "will"] : [row.key]) {
      if (k.startsWith("skill:")) {
        if (stored.skills[k.slice(6)] === v) delete stored.skills[k.slice(6)];
      } else if (typeof stored[k] === "number" && stored[k] === v) stored[k] = 0;
    }
  }
  return stored;
}

/** Feature blocks a class has granted so far, for reading conditional bonuses. */
export function grantedClassBlocks(item) {
  const granted = grantedFeatureKeys(item);
  if (!granted.size) return [];
  return classFeatureBlocks(itemDescriptionText(item)).filter((b) => blockGranted(b, granted) && !activatedFeature(b));
}

/**
 * Bonuses granted by one item.
 * @param {object} item
 */
export function bonusesFromItem(item) {
  const system = item?.system || {};
  if (GEAR_TYPES.includes(String(item?.type || ""))) return gearBonuses(item);
  const selection = String(system.selection || "").trim() || parenChoice(item?.name);
  const parsed = parseBonusText(itemDescriptionText(item), { selection });
  const textDarkvision = parsed.darkvision;
  const hl = hlFlags(item);
  if (hl?.bootstraps) mergeSupplement(parsed, parseHlBootstraps(hl.bootstraps));
  if (hl?.evals) {
    const evals = parseHlEvals(hl.evals);
    if (evals.darkvision) parsed.darkvision = textDarkvision ? Math.max(textDarkvision, evals.darkvision) : evals.darkvision;
    mergeSupplement(parsed, evals);
  }
  if (parsed.chosenSkill && selection && !Object.keys(parsed.skills).length) {
    addSkill(parsed, skillKeyFromLabel(selection) || selection.toLowerCase(), parsed.chosenSkill);
  }
  const stored = dropConditionalCopies(storedBonuses(system), itemDescriptionText(item));
  if (stored) mergeSupplement(parsed, stored);
  const fieldNaturalArmor = naturalArmorFromHlFields(hl?.fields);
  if (fieldNaturalArmor) {
    parsed.naturalArmor = Math.max(Math.trunc(Number(parsed.naturalArmor) || 0), fieldNaturalArmor);
  }
  if (parsed.chosenSkill && selection && !Object.keys(parsed.skills || {}).length) {
    addSkill(parsed, skillKeyFromLabel(selection) || selection.toLowerCase(), parsed.chosenSkill);
  }
  return parsed;
}

/** Compact modifier object suitable for storing on an imported item. */
export function compactBonuses(bonuses) {
  const out = {};
  for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "naturalArmorSet", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "blindsense", "darkvision", "darkvisionAdd", "darkvisionDouble", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage", "dr"]) {
    if (bonuses?.[key]) out[key] = bonuses[key];
  }
  if (bonuses?.drBypass) out.drBypass = bonuses.drBypass;
  if (bonuses?.lowLight) out.lowLight = true;
  if (bonuses?.chaToSaves) out.chaToSaves = true;
  if (bonuses?.steadySpeed) out.steadySpeed = true;
  if (bonuses?.speedHalf) out.speedHalf = true;
  if (bonuses?.strSkills) out.strSkills = bonuses.strSkills;
  if (bonuses?.dexSkills) out.dexSkills = bonuses.dexSkills;
  const abilities = {};
  for (const [key, value] of Object.entries(bonuses?.abilities || {})) {
    if (value) abilities[key] = value;
  }
  if (Object.keys(abilities).length) out.abilities = abilities;
  if (bonuses?.skills && Object.keys(bonuses.skills).length) out.skills = { ...bonuses.skills };
  return out;
}

export function stampItemBonuses(item) {
  if (!item?.system || typeof item.system !== "object") return item;
  const type = String(item.type || "");
  if (!["feat", "feature", "race", "class"].includes(type)) return item;
  const itemSystem = item.system;
  const bonuses = type === "class"
    ? bonusesForClassItem({ ...item, system: { ...itemSystem, level: Math.max(1, Math.floor(Number(itemSystem.level) || 1)) } })
    : bonusesFromItem(item);
  const compact = compactBonuses(bonuses);
  if (Object.keys(compact).length) item.system.modifiers = compact;
  return item;
}

/**
 * SRD racial traits that always apply to the listed skills or senses.
 * Situational racial bonuses stay off the sheet totals.
 */
const SRD_RACE_BONUSES = {
  elf: { skills: { lis: 2, src: 2, spt: 2 }, lowLight: true },
  gnome: { skills: { lis: 2, "crf--alchemy": 2 }, lowLight: true },
  "half-elf": { skills: { lis: 1, src: 1, spt: 1, dip: 2, gai: 2 }, lowLight: true },
  halfling: { skills: { clm: 2, jmp: 2, mov: 2, lis: 2 }, fort: 1, ref: 1, will: 1 },
  "half-giant": { lowLight: true },
  dwarf: { darkvision: 60, steadySpeed: true },
  "half-orc": { darkvision: 60 },
  drow: { skills: { lis: 2, src: 2, spt: 2 }, darkvision: 120 },
  duergar: { skills: { mov: 4, lis: 1, spt: 1 }, darkvision: 120, steadySpeed: true },
  svirfneblin: { skills: { lis: 2, hid: 2, "crf--alchemy": 2 }, darkvision: 120, lowLight: true, dodge: 4, fort: 2, ref: 2, will: 2 },
  goblin: { skills: { mov: 4, rid: 4 }, darkvision: 60 },
  hobgoblin: { skills: { mov: 4 }, darkvision: 60 },
  kobold: { skills: { src: 2, "crf--trapmaking": 2, "pro--miner": 2 }, darkvision: 60, naturalArmor: 1 },
  orc: { darkvision: 60 },
  lizardfolk: { skills: { bal: 4, jmp: 4, swm: 4 }, naturalArmor: 5 },
  gnoll: { darkvision: 60, naturalArmor: 1 },
  minotaur: { skills: { src: 4, spt: 4, lis: 4 }, darkvision: 60, naturalArmor: 5 },
  centaur: { darkvision: 60, naturalArmor: 3 },
  aasimar: { skills: { spt: 2, lis: 2 }, darkvision: 60 },
  tiefling: { skills: { blf: 2, hid: 2 }, darkvision: 60 },
};

export function bonusesForRaceLabel(label, raceDef = null) {
  const bonuses = emptyBonuses();
  if (raceDef?.modifiers) mergeBonuses(bonuses, dropConditionalCopies(storedBonuses({ modifiers: raceDef.modifiers }), raceDef.description || "") || raceDef.modifiers);
  // The stored modifiers were already read from this same writeup. Fill only gaps.
  if (raceDef?.description) mergeSupplement(bonuses, parseBonusText(raceDef.description));
  const key = String(label || raceDef?.label || "")
    .trim()
    .toLowerCase();
  const known = SRD_RACE_BONUSES[key]
    ? key
    : Object.keys(SRD_RACE_BONUSES).find((name) => key.endsWith(`, ${name}`) || key.endsWith(` ${name}`));
  const srd = known ? SRD_RACE_BONUSES[known] : null;
  if (srd) {
    mergeSupplement(bonuses, { ...emptyBonuses(), ...srd, skills: { ...(srd.skills || {}) }, abilities: emptyBonuses().abilities });
  }
  return bonuses;
}

function featureKey(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/\+\d+.*/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function classFeatureBlocks(description) {
  const html = String(description || "");
  const text = plainText(html);
  const chunks = [];
  const headed = [...text.matchAll(/([A-Z][A-Za-z0-9'’/ -]{1,48}?)\s*\((?:Ex|Su|Sp)\):\s*/g)];
  if (headed.length) {
    for (let i = 0; i < headed.length; i++) {
      const end = i + 1 < headed.length ? headed[i + 1].index : text.length;
      const slice = text.slice(headed[i].index, end).split(/\b(?:[A-Z][A-Za-z]+ Secrets|Table:)\b/)[0];
      chunks.push({ title: headed[i][1].trim(), text: slice });
    }
  } else {
    const strong = [...html.matchAll(/<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>\s*:?\s*([\s\S]*?)(?=<(?:strong|b)>|$)/gi)];
    for (const match of strong) {
      const title = plainText(match[1]).replace(/:$/, "").trim();
      let body = plainText(match[2]);
      const repeat = body.search(/\b[\w' -]{0,40}base traits\s*:/i);
      if (repeat > 40) body = body.slice(0, repeat);
      if (title) chunks.push({ title, text: `${title}: ${body}` });
    }
  }
  const seen = new Set();
  return chunks.filter((chunk) => {
    const key = featureKey(chunk.title);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function activatedFeature(block) {
  return /\b(?:rage|stance|inspire|bardic music|smite|wild shape|favored enemy)\b/i.test(block.title);
}

function grantedFeatureKeys(item) {
  const keys = new Set();
  for (const name of featureNamesForClass(item)) {
    for (const part of String(name).split(/,|\/|;/)) {
      const key = featureKey(part);
      if (key) keys.add(key);
    }
  }
  return keys;
}

function blockGranted(block, granted) {
  const key = featureKey(block.title);
  if (!key || !granted.size) return false;
  for (const name of granted) {
    if (name === key || name.startsWith(key) || key.startsWith(name)) return true;
    if (key.length >= 5 && name.includes(key)) return true;
  }
  return false;
}

function classLevel(item) {
  return Math.max(0, Math.floor(Number(item?.system?.level) || 0));
}

function racialFeatureTable(description) {
  const text = plainText(description);
  if (!/racial level/i.test(text)) return {};
  const table = {};
  const rows = [...text.matchAll(/\b(\d+)(?:st|nd|rd|th)\s+(?:\d+(?:st|nd|rd|th)|[0-9]+|[—-])\s+(.+?)(?=\b\d+(?:st|nd|rd|th)\s+(?:\d+(?:st|nd|rd|th)|[0-9]+|[—-])\s+|Class Level\s*:|$)/gi)];
  for (const row of rows) {
    const special = String(row[2] || "").replace(/[—-]+$/g, "").trim();
    if (special && special !== "—") table[Number(row[1])] = special.split(/,| and /).map((part) => part.trim()).filter(Boolean);
  }
  return table;
}

function plainClassFeatureTable(description) {
  const text = plainText(description);
  const table = {};
  const rows = [...text.matchAll(/\b(\d+)(?:st|nd|rd|th)\s+[+-]?\d+(?:\/[+-]?\d+)*\s+[+-]?\d+\s+[+-]?\d+\s+[+-]?\d+\s+(.+?)(?=\s+\d+(?:st|nd|rd|th)\s+[+-]?\d+|$)/gi)];
  for (const row of rows) {
    const special = String(row[2] || "")
      .replace(/(?:\s+[—–-])+\s*$/g, "")
      .replace(/\s+\d+(?:\s+\d+)*\s*$/g, "")
      .trim();
    if (!special || special === "—") continue;
    table[Number(row[1])] = special.split(/,| and /).map((part) => part.trim()).filter((part) => part && !/^[—–-]+$/.test(part));
  }
  if (Object.keys(table).length) return table;
  const specialOnly = text.search(/\blevel\s+special\b/i);
  if (specialOnly < 0) return table;
  const slice = text.slice(specialOnly);
  for (const row of slice.matchAll(/\b(\d+)(?:st|nd|rd|th)\s+([A-Za-z][^0-9]{2,80}?)(?=\s+\d+(?:st|nd|rd|th)\s+|$)/g)) {
    const special = String(row[2] || "").replace(/(?:\s+[—–-])+\s*$/g, "").trim();
    if (!special || special === "—") continue;
    table[Number(row[1])] = special.split(/,| and /).map((part) => part.trim()).filter(Boolean);
  }
  return table;
}

function featureNamesForClass(item) {
  const level = classLevel(item);
  const description = itemDescriptionText(item);
  const racial = racialFeatureTable(description);
  const stored = item?.system?.featuresByLevel || item?.system?.classFeaturesByLevel || {};
  const plain = Object.keys(stored).length ? {} : plainClassFeatureTable(description);
  let table = Object.keys(racial).length ? racial : (Object.keys(stored).length ? stored : plain);
  const names = [];
  for (let i = 1; i <= level; i++) {
    const row = table[i] || table[String(i)] || [];
    for (const name of row) names.push(String(name || ""));
  }
  return names;
}

function monkSpeedBonus(level) {
  if (level >= 18) return 60;
  if (level >= 15) return 50;
  if (level >= 12) return 40;
  if (level >= 9) return 30;
  if (level >= 6) return 20;
  if (level >= 3) return 10;
  return 0;
}

function monkAcBonus(level) {
  if (level >= 20) return 4;
  if (level >= 15) return 3;
  if (level >= 10) return 2;
  if (level >= 5) return 1;
  return 0;
}

function wearsArmorOrShield(items = []) {
  return [...items].some((item) => {
    if (item?.type !== "armor") return false;
    return item.system?.equipped === true || item.system?.equipped === "true";
  });
}

function loadBand(systemData) {
  return String(systemData?.attributes?.encumbrance?.speedTier || systemData?.attributes?.encumbrance?.tier || "light");
}

/**
 * Always-on class bonuses that depend on class level and current gear.
 */
export function bonusesForClassItem(item, { items = [], systemData = {} } = {}) {
  const bonuses = emptyBonuses();
  const level = classLevel(item);
  if (!level) return bonuses;
  const features = featureNamesForClass(item).map((name) => name.toLowerCase());
  const featureText = features.join(" | ");
  const armored = wearsArmorOrShield(items);
  const load = loadBand(systemData);
  const heavyLoad = load === "medium" || load === "heavy" || load === "overload";
  const heavyArmor = [...items].some((piece) => piece?.type === "armor" && piece.system?.equipped && /heavy/i.test(String(piece.system?.armorType || "")));

  const description = itemDescriptionText(item);
  const monkLike = /\bmonk\b/i.test(item.name || "")
    || (/\bac bonus\b/i.test(description) && /\b(?:unarmored speed|fast movement)\b/i.test(description));
  const lightLoad = load === "light" || load === "none" || !load;
  if (monkLike && !armored && lightLoad) {
    bonuses.landSpeed += monkSpeedBonus(level);
    bonuses.ac += monkAcBonus(level);
    const wis = Math.floor(Number(systemData?.abilities?.wis?.mod) || 0);
    if (wis > 0) bonuses.ac += wis;
    bonuses.notes.push("Unarmored AC and speed");
  }

  const granted = grantedFeatureKeys(item);
  if ([...granted].some((name) => /base traits|racial traits/.test(name)) || (!granted.size && /\bbase traits\b/i.test(description))) {
    const plain = plainText(description);
    const heading = [...plain.matchAll(/\b[\w' -]{0,40}base traits\s*:/gi)].pop();
    const start = heading ? heading.index : plain.search(/\bbase traits\b/i);
    if (start >= 0) {
      const rest = plain.slice(start);
      const later = new Set();
      const table = racialFeatureTable(description);
      for (const [rowLevel, names] of Object.entries(table)) {
        if (Number(rowLevel) <= 1) continue;
        for (const name of names) {
          const key = featureKey(name);
          if (key) later.add(key);
        }
      }
      let end = Math.min(rest.length, 3500);
      for (const match of rest.slice(24).matchAll(/\b([A-Z][A-Za-z' /-]{1,48})\s*\((?:Ex|Su|Sp)\)\s*:/g)) {
        const key = featureKey(match[1]);
        if (key && [...later].some((name) => name === key || name.startsWith(key) || key.startsWith(name))) {
          end = 24 + match.index;
          break;
        }
      }
      mergeBonuses(bonuses, parseBonusText(rest.slice(0, end), { level }));
    }
  }
  const acColumn = monkLike ? 0 : classTableBonus(description, level, /^ac bonus$/i);
  if (acColumn) {
    if (/\bdodge bonus to (?:Armor Class|AC)\b/i.test(plainText(description))) bonuses.dodge += acColumn;
    else bonuses.ac += acColumn;
  }
  const heavyOrOverload = load === "heavy" || load === "overload";
  let featureSpeed = 0;
  for (const block of classFeatureBlocks(description)) {
    if (!blockGranted(block, granted) || activatedFeature(block)) continue;
    if (/^(?:feat|ability score increase)$/i.test(block.title.trim())) continue;
    if (/\b(?:choose|choice|select one|modify self)\b/i.test(block.title)) continue;
    if (/\b(?:choose one|select one|choice of)\b/i.test(block.text.slice(0, 180))) continue;
    const parsed = parseBonusText(block.text, { level });
    const raised = block.text.match(/at (\d+)(?:st|nd|rd|th) level, the bonus increases to \+(\d+)/i);
    if (raised && level >= Number(raised[1]) && parsed.init) parsed.init = Number(raised[2]);
    if (/\bonly when\b[\s\S]{0,80}\b(?:no armor|wearing no armor)\b/i.test(block.text) && armored) {
      parsed.ref = 0;
      parsed.ac = 0;
      parsed.dodge = 0;
    }
    if (monkLike) {
      parsed.landSpeed = 0;
      parsed.ac = 0;
    }
    if (parsed.landSpeed && (heavyArmor || heavyOrOverload)) parsed.landSpeed = 0;
    if (parsed.landSpeed && /\bonly when\b[\s\S]{0,120}\blight armor\b/i.test(block.text)) {
      const mediumOrShield = [...items].some((piece) => piece?.type === "armor" && piece.system?.equipped && !/light/i.test(String(piece.system?.armorType || "")));
      if (armored || mediumOrShield || load === "medium" || heavyOrOverload) parsed.landSpeed = 0;
    }
    featureSpeed = Math.max(featureSpeed, Math.trunc(Number(parsed.landSpeed) || 0));
    parsed.landSpeed = 0;
    mergeBonuses(bonuses, parsed);
  }
  bonuses.landSpeed += featureSpeed;

  const fastMovement = [...granted].some((name) => name === "fast movement" || name.startsWith("fast movement"));
  if (fastMovement && !monkLike && !bonuses.landSpeed && !heavyArmor && !heavyOrOverload) {
    bonuses.landSpeed += 10;
    bonuses.notes.push("Fast Movement");
  }

  let naturalIncrease = 0;
  let grantedDarkvision = 0;
  let sawDarkvision = false;
  for (const name of featureNamesForClass(item)) {
    const armor = String(name).match(/natural armor(?: increase)?\s*\(?\+(\d+)\)?/i);
    if (armor) naturalIncrease = Math.max(naturalIncrease, Number(armor[1]));
    const boost = String(name).match(/ability boost\s*\((Str|Dex|Con|Int|Wis|Cha)\s*\+(\d+)\)/i);
    if (boost) bonuses.abilities[ABILITY_WORDS[boost[1].toLowerCase()]] += Number(boost[2]);
    const racialAbility = String(name).match(/^\+(\d+)\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)$/i);
    if (racialAbility) bonuses.abilities[ABILITY_WORDS[racialAbility[2].toLowerCase()]] += Number(racialAbility[1]);
    const sense = String(name).match(/blindsense\s*(\d+)\s*ft/i);
    if (sense) bonuses.blindsense = Math.max(bonuses.blindsense, Number(sense[1]));
    const dark = String(name).match(/darkvision\s*(\d+)/i);
    if (dark) {
      sawDarkvision = true;
      grantedDarkvision = Math.max(grantedDarkvision, Number(dark[1]));
    }
    const dr = String(name).match(/damage reduction\s+(\d+)\s*\/\s*([^\s,]+)/i);
    if (dr && Number(dr[1]) >= bonuses.dr) {
      bonuses.dr = Number(dr[1]);
      bonuses.drBypass = /^[—–-]+$/.test(dr[2]) ? "" : dr[2];
    }
    if (/apotheosis/i.test(name)) {
      const plain = plainText(description);
      const start = plain.search(/\bapotheosis\b/i);
      if (start >= 0) mergeBonuses(bonuses, parseBonusText(plain.slice(start, start + 700)));
    }
  }
  if (naturalIncrease) bonuses.naturalArmor = Math.max(bonuses.naturalArmor, naturalIncrease);
  if (bonuses.naturalArmorSet) bonuses.naturalArmor = Math.max(bonuses.naturalArmor, bonuses.naturalArmorSet);
  bonuses.naturalArmorSet = 0;
  if (sawDarkvision) bonuses.darkvision = grantedDarkvision;
  if ([...granted].some((name) => name === "divine grace" || name.startsWith("divine grace") || name === "dark blessing" || name.startsWith("dark blessing"))) {
    bonuses.chaToSaves = true;
  }

  const className = String(item?.name || "");
  if (/\bwarblade\b/i.test(className) && [...granted].some((name) => name === "battle clarity" || name.startsWith("battle clarity"))) {
    const flatFooted = systemData?.attributes?.combat?.flatFooted === true || systemData?.attributes?.combat?.flatFooted === "true";
    const intel = Math.floor(Number(systemData?.abilities?.int?.mod) || 0);
    if (!flatFooted && intel > 0) {
      bonuses.ref += Math.min(intel, level);
      bonuses.notes.push("Battle Clarity");
    }
  }
  if (/\bswordsage\b/i.test(className) && [...granted].some((name) => name === "quick to act" || name.startsWith("quick to act"))) {
    bonuses.init += 1 + Math.floor(level / 5);
    bonuses.notes.push("Quick to Act");
  }
  if (/\bswordsage\b/i.test(className) && level >= 2 && [...granted].some((name) => name === "ac bonus" || name.startsWith("ac bonus"))) {
    const wis = Math.floor(Number(systemData?.abilities?.wis?.mod) || 0);
    const mediumOrHeavy = [...items].some((piece) => piece?.type === "armor" && piece.system?.equipped && /medium|heavy/i.test(String(piece.system?.armorType || "")));
    const shield = [...items].some((piece) => piece?.type === "armor" && piece.system?.equipped && /shield/i.test(String(piece.system?.armorType || piece.name || "")));
    const load = loadBand(systemData);
    if (wis > 0 && !mediumOrHeavy && !shield && load !== "medium" && load !== "heavy" && load !== "overload") {
      bonuses.ac += wis;
      bonuses.notes.push("AC Bonus");
    }
  }
  if (/\bcrusader\b/i.test(className) && level >= 2 && [...granted].some((name) => name === "indomitable soul" || name.startsWith("indomitable soul"))) {
    const cha = Math.floor(Number(systemData?.abilities?.cha?.mod) || 0);
    if (cha > 0) {
      bonuses.will += cha;
      bonuses.notes.push("Indomitable Soul");
    }
  }
  return bonuses;
}

function classTableBonus(description, level, headerRx) {
  const html = String(description || "");
  const tables = [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((match) => match[1]);
  for (const table of tables) {
    const rows = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) =>
      [...match[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => plainText(cell[1])),
    );
    const header = rows.find((row) => row.some((cell) => /^level$/i.test(cell)) && row.some((cell) => headerRx.test(cell)));
    if (!header) continue;
    const column = header.findIndex((cell) => headerRx.test(cell));
    for (const row of rows) {
      const rowLevel = Number(String(row[0] || "").replace(/(?:st|nd|rd|th)$/i, ""));
      if (rowLevel !== level || column < 0) continue;
      const value = Number(String(row[column] || "").replace(/[^\d+-]/g, ""));
      if (value) return value;
    }
  }
  return 0;
}

/** Skill Focus still grants its chosen-skill bonus when the imported text is missing. */
function applySkillFocusFallback(item, bonuses) {
  const name = String(item?.name || "").trim();
  const epic = /^epic skill focus\b/i.test(name);
  if (!epic && !/^skill focus\b/i.test(name)) return;
  if (Object.keys(bonuses.skills || {}).length) return;
  const selection = String(item?.system?.selection || "").trim() || parenChoice(name);
  if (!selection) return;
  addSkill(bonuses, skillKeyFromLabel(selection) || selection.toLowerCase(), epic ? 10 : 3);
}

/** SRD feat names whose always-on numbers still apply when the item text is missing. */
function applySrdFeatFallback(item, bonuses) {
  const name = String(item?.name || "").trim();
  const namedInit = srdInitiativeBonusForName(name);
  if (namedInit && !bonuses.init) bonuses.init = namedInit;
  if (/^great fortitude$/i.test(name) && !bonuses.fort) bonuses.fort = 2;
  if (/^lightning reflexes$/i.test(name) && !bonuses.ref) bonuses.ref = 2;
  if (/^iron will$/i.test(name) && !bonuses.will) bonuses.will = 2;
  if (/^epic fortitude$/i.test(name) && !bonuses.fort) bonuses.fort = 4;
  if (/^epic reflexes$/i.test(name) && !bonuses.ref) bonuses.ref = 4;
  if (/^epic will$/i.test(name) && !bonuses.will) bonuses.will = 4;
  if (/^toughness$/i.test(name) && !bonuses.hp) bonuses.hp = 3;
  if (/^epic toughness$/i.test(name) && !bonuses.hp) bonuses.hp = 30;
  if (/^armor skin$/i.test(name) && !bonuses.naturalArmor) bonuses.naturalArmor = 1;
  if (/^epic prowess$/i.test(name) && !bonuses.attack) bonuses.attack = 1;
}

export function collectActorItemBonuses(items = [], systemData = {}) {
  const total = emptyBonuses();
  const notes = [];
  let initiativeBest = 0;
  const list = [...items];
  const subsystemOwned = subsystemOwnedFeatures(list);

  for (const item of list) {
    if (!["feat", "feature", "race", "class"].includes(item?.type)) continue;
    if (item?.type === "feature" && !featureIsOn(item)) continue;
    if (subsystemOwned(item)) continue;
    const martial = item?.type === "feature" ? parseMartialManeuver(item) : null;
    if (martial) {
      if (!martial.stance || !martialStanceIsActive(item)) continue;
      const mechanics = parseMartialMechanics(item);
      const stanceBonuses = emptyBonuses();
      stanceBonuses.ac += mechanics.ac;
      stanceBonuses.dodge += mechanics.dodge || 0;
      stanceBonuses.meleeAttack += mechanics.meleeAttack;
      stanceBonuses.meleeDamage += mechanics.meleeDamage;
      if (!hasAnyBonus(stanceBonuses) && !mechanics.extraDamage) continue;
      mergeBonuses(total, stanceBonuses);
      notes.push(item.name);
      continue;
    }
    // Granted racial traits are listed on the sheet. Their always-on numbers
    // already come from the race itself, so counting both would double them.
    if (item?.flags?.["cts-dnd-35"]?.racialTrait === true) continue;
    if (item.type === "class") {
      const classBonuses = bonusesForClassItem(item, { items: list, systemData });
      mergeBonuses(total, classBonuses);
      notes.push(...(classBonuses.notes || []));
      // Class tables list feat names such as Improved Initiative. The granted
      // item is a feature, so apply the named feat bonus until that item exists.
      for (const grantName of featureNamesForClass(item)) {
        const namedInit = srdInitiativeBonusForName(grantName);
        if (!namedInit) continue;
        const grantKey = String(grantName || "").trim().toLowerCase();
        const grantItem = list.find((other) => ["feat", "feature"].includes(other?.type) && itemNameKey(other) === grantKey);
        if (grantItem) continue;
        initiativeBest = Math.max(initiativeBest, namedInit);
      }
      continue;
    }
    const bonuses = bonusesFromItem(item);
    if (item.type === "feat") applySrdFeatFallback(item, bonuses);
    if (item.type === "feat" || item.type === "feature") applySkillFocusFallback(item, bonuses);
    if (item.type === "feature") {
      const namedInit = srdInitiativeBonusForName(item?.name);
      if (namedInit && !bonuses.init) bonuses.init = namedInit;
    }
    const featureNamedInit = item.type === "feature" && srdInitiativeBonusForName(item?.name);
    if ((item.type === "feat" || featureNamedInit) && bonuses.init) {
      initiativeBest = Math.max(initiativeBest, bonuses.init);
      bonuses.init = 0;
    }
    if (!hasAnyBonus(bonuses)) continue;
    mergeBonuses(total, bonuses);
    notes.push(item.name);
  }

  total.init += initiativeBest;

  const raceLabel = String(systemData?.details?.race || "").trim();
  const raceItem = list.find((item) => item?.type === "race" && String(item.name || "").trim().toLowerCase() === raceLabel.toLowerCase());
  const registered = Object.values(CTSDND35.races || {}).find((race) => String(race?.label || "").trim().toLowerCase() === raceLabel.toLowerCase());
  if (raceLabel && !raceItem) {
    mergeBonuses(total, bonusesForRaceLabel(raceLabel, registered));
  } else if (raceLabel && raceItem) {
    const parsed = bonusesFromItem(raceItem);
    const filled = emptyBonuses();
    mergeBonuses(filled, parsed);
    mergeSupplement(filled, bonusesForRaceLabel(raceLabel, registered));
    if (!hasAnyBonus(parsed)) mergeBonuses(total, filled);
    else {
      const extra = emptyBonuses();
      mergeBonuses(extra, filled);
      for (const key of ["hp", "hpPerHd", "init", "fort", "ref", "will", "dodge", "naturalArmor", "shield", "ac", "attack", "damage", "landSpeed", "grapple", "sr", "chosenSkill", "untrainedSkills", "meleeAttack", "meleeDamage"]) {
        extra[key] = Math.max(0, Math.trunc(Number(filled[key]) || 0) - Math.trunc(Number(parsed[key]) || 0));
      }
      extra.darkvision = filled.darkvision > parsed.darkvision ? filled.darkvision : 0;
      extra.lowLight = filled.lowLight && !parsed.lowLight;
      extra.steadySpeed = filled.steadySpeed && !parsed.steadySpeed;
      extra.chaToSaves = filled.chaToSaves && !parsed.chaToSaves;
      for (const key of Object.keys(extra.abilities)) {
        extra.abilities[key] = parsed.abilities[key] ? 0 : filled.abilities[key];
      }
      for (const key of Object.keys(extra.skills)) {
        if (parsed.skills[key]) delete extra.skills[key];
      }
      mergeBonuses(total, extra);
    }
  }

  total.notes = notes;
  return total;
}

export function toughnessHpFromBonuses(items = [], hitDice = 0) {
  let total = 0;
  let classic = 0;
  const hd = Math.max(0, Math.floor(Number(hitDice) || 0));
  for (const item of items || []) {
    if (item?.type !== "feat") continue;
    const bonuses = bonusesFromItem(item);
    let hp = Math.trunc(Number(bonuses.hp) || 0);
    if (bonuses.hpPerHd) hp += bonuses.hpPerHd * hd;
    if (!hp && /^toughness$/i.test(String(item.name || "").trim())) hp = 3;
    if (!hp) continue;
    total += hp;
    if (/^toughness$/i.test(String(item.name || "").trim())) classic += hp;
  }
  return { total, classic, extra: total - classic };
}

export { emptyBonuses, hasAnyBonus, skillKeyFromLabel };
