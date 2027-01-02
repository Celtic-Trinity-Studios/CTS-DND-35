/**
 * Familiars, animal companions, and summoned creatures.
 */

import { abMod, hitDiceOf, naturalAttacksOf, statBlockRow } from "./classes-forms.mjs";

export const SRD_FAMILIARS = Object.freeze([
  { key: "bat", name: "Bat", benefit: "+3 Listen" },
  { key: "cat", name: "Cat", benefit: "+3 Move Silently" },
  { key: "hawk", name: "Hawk", benefit: "+3 Spot in bright light" },
  { key: "lizard", name: "Lizard", benefit: "+3 Climb" },
  { key: "owl", name: "Owl", benefit: "+3 Spot in shadows" },
  { key: "rat", name: "Rat", benefit: "+2 Fortitude" },
  { key: "raven", name: "Raven", benefit: "+3 Appraise; speaks one language" },
  { key: "snake", name: "Tiny viper", benefit: "+3 Bluff" },
  { key: "toad", name: "Toad", benefit: "+3 hit points" },
  { key: "weasel", name: "Weasel", benefit: "+2 Reflex" },
]);

export function familiarHp(masterHp) {
  return Math.max(1, Math.floor(Math.max(1, Number(masterHp) || 1) / 2));
}

export function companionHd(druidLevel) {
  const lvl = Math.max(1, Math.floor(Number(druidLevel) || 1));
  return Math.min(16, 2 + Math.floor((lvl - 1) / 3) * 2);
}

export function summonDurationRounds(casterLevel) {
  return Math.max(1, Math.floor(Number(casterLevel) || 1));
}

export function companionActorData({ name, masterUuid, kind = "familiar", hp = 2 } = {}) {
  return {
    name: name || "Companion",
    type: "npc",
    system: {
      attributes: { hp: { value: hp, max: hp } },
      details: { creatureType: "animal", companionKind: kind, masterUuid: masterUuid || "" },
    },
    flags: {
      "cts-dnd-35": { companion: { kind, masterUuid: masterUuid || "" } },
    },
  };
}

/* ---------- Advancement tables ---------- */

const n = (v) => Math.trunc(Number(v) || 0);
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));
const goodSave = (hd) => 2 + Math.floor(hd / 2);
const poorSave = (hd) => Math.floor(hd / 3);
const gained = (level, rows) => rows.filter(([at]) => level >= at).map(([, name]) => name);

export const COMPANION_LABELS = { animal: "Animal Companion", mount: "Special Mount", familiar: "Familiar" };

/** Animal companion advancement for an effective druid level. */
export function animalCompanionAdvancement(level) {
  const l = n(level);
  if (l < 1) return null;
  const tier = Math.floor(Math.min(l, 21) / 3);
  return {
    level: l, hd: tier * 2, naturalArmor: tier * 2, str: tier, dex: tier, tricks: tier + 1, int: 0, speed: 0, sr: 0,
    evasion: l >= 3, improvedEvasion: l >= 15, devotion: l >= 6, multiattack: l >= 9,
    abilities: gained(l, [[1, "Link"], [1, "Share spells"], [3, "Evasion"], [6, "Devotion"], [9, "Multiattack"], [15, "Improved evasion"]]),
  };
}

export function mountAdvancement(level) {
  const l = n(level);
  if (l < 5) return null;
  const tier = [8, 11, 15].filter((s) => l >= s).length;
  return {
    level: l, hd: 2 + tier * 2, naturalArmor: 4 + tier * 2, str: tier + 1, dex: 0, tricks: 0, int: 6 + tier,
    speed: l >= 8 ? 10 : 0, sr: l >= 15 ? l + 5 : 0, evasion: true, improvedEvasion: true, shareSaves: true,
    command: l >= 11 ? Math.floor(l / 2) : 0,
    abilities: gained(l, [[5, "Empathic link"], [5, "Improved evasion"], [5, "Share spells"], [5, "Share saving throws"], [8, "Improved speed"], [11, "Command creatures of its kind"], [15, "Spell resistance"]]),
  };
}

export function familiarAdvancement(level) {
  const l = n(level);
  if (l < 1) return null;
  const tier = Math.ceil(Math.min(l, 20) / 2);
  return {
    level: l, hd: 0, naturalArmor: tier, str: 0, dex: 0, tricks: 0, int: 5 + tier, speed: 0, sr: l >= 11 ? l + 5 : 0,
    evasion: true, improvedEvasion: true, shareSaves: true, scry: l >= 13,
    abilities: gained(l, [[1, "Alertness"], [1, "Improved evasion"], [1, "Share spells"], [1, "Empathic link"], [3, "Deliver touch spells"], [5, "Speak with master"], [7, "Speak with animals of its kind"], [11, "Spell resistance"], [13, "Scry on familiar"]]),
  };
}

export function companionAdvancement(kind, level) {
  if (kind === "animal") return animalCompanionAdvancement(level);
  if (kind === "mount") return mountAdvancement(level);
  if (kind === "familiar") return familiarAdvancement(level);
  return null;
}

/* ---------- Choices ---------- */

const ANIMAL_LISTS = {
  0: ["Badger", "Camel", "Dire Rat", "Dog", "Dog, Riding", "Eagle", "Hawk", "Horse, Light", "Horse, Heavy", "Owl", "Pony", "Snake, Small Viper", "Snake, Medium Viper", "Wolf", "Porpoise*", "Shark, Medium*", "Squid*"],
  3: ["Ape", "Bear, Black", "Bison", "Boar", "Cheetah", "Crocodile", "Dire Badger", "Dire Bat", "Dire Weasel", "Leopard", "Lizard, Monitor", "Shark, Large*", "Constrictor Snake", "Snake, Large Viper", "Wolverine"],
  6: ["Bear, Brown", "Dire Wolverine", "Crocodile, Giant", "Deinonychus", "Dire Ape", "Dire Boar", "Dire Wolf", "Elasmosaurus*", "Lion", "Rhinoceros", "Snake, Huge Viper", "Tiger"],
  9: ["Bear, Polar", "Dire Lion", "Megaraptor", "Shark, Huge*", "Constrictor Snake, Giant", "Orca*"],
  12: ["Dire Bear", "Elephant", "Octopus, Giant*"],
  15: ["Dire Shark*", "Dire Tiger", "Squid, Giant*", "Triceratops", "Tyrannosaurus"],
};

export const ANIMAL_COMPANIONS = Object.entries(ANIMAL_LISTS).flatMap(([adj, names]) =>
  names.map((raw) => ({ name: raw.replace("*", ""), adjust: n(adj), aquatic: raw.endsWith("*") })));

export function animalCompanionChoices(level) {
  return ANIMAL_COMPANIONS.filter((c) => n(level) - c.adjust >= 1);
}

export function mountChoices(sizeKey) {
  const small = ["fine", "dim", "tiny", "sm"].includes(sizeKey);
  return (small ? ["Pony, War", "Dog, Riding", "Warhorse, Heavy"] : ["Warhorse, Heavy", "Warhorse, Light", "Pony, War"]).map((name) => ({ name, adjust: 0 }));
}

const FAMILIAR_BENEFITS = {
  bat: { key: "skill:lis", value: 3 },
  cat: { key: "skill:mov", value: 3 },
  hawk: { key: "skill:spt", value: 3, condition: "toggle:Familiar: bright light" },
  lizard: { key: "skill:clm", value: 3 },
  owl: { key: "skill:spt", value: 3, condition: "toggle:Familiar: shadows" },
  rat: { key: "fort", value: 2 },
  raven: { key: "skill:apr", value: 3 },
  snake: { key: "skill:blf", value: 3 },
  toad: { key: "hp", value: 3 },
  weasel: { key: "ref", value: 2 },
};
const IMPROVED_FAMILIARS = [
  [5, "Shocker Lizard"], [5, "Stirge"], [7, "Formian Worker"], [7, "Imp"], [7, "Pseudodragon"], [7, "Quasit"], [7, "Homunculus"],
  ...["Air", "Dust", "Earth", "Fire", "Ice", "Magma", "Ooze", "Salt", "Steam", "Water"].map((m) => [7, `${m} Mephit`]),
];

export function familiarMonsterName(key) {
  return key === "snake" ? "Snake, Tiny Viper" : SRD_FAMILIARS.find((f) => f.key === key)?.name || "";
}

export function familiarChoices(level, improved = false) {
  const list = SRD_FAMILIARS.map((f) => ({ key: f.key, name: familiarMonsterName(f.key), label: `${f.name} (${f.benefit})`, adjust: 0 }));
  if (improved) for (const [at, name] of IMPROVED_FAMILIARS) if (n(level) >= at) list.push({ key: "", name, label: `${name} (improved)`, adjust: 0 });
  return list;
}

export function familiarBenefit(key) {
  const b = FAMILIAR_BENEFITS[key];
  return b ? [{ key: b.key, formula: String(b.value), bonusType: "", source: "Familiar", ...(b.condition ? { condition: b.condition } : {}) }] : [];
}

/* ---------- Building ---------- */

const ABILITY_TEXT = {
  "Link": "Handle as a free action or push as a move action. +4 on wild empathy and Handle Animal checks with this companion.",
  "Share spells": "Spells the master casts on themselves can also affect the companion within 5 ft.",
  "Evasion": "No damage on a successful Reflex save for half.",
  "Improved evasion": "No damage on a successful Reflex save for half, and half damage on a failure.",
  "Devotion": "+4 morale bonus on Will saves against enchantment.",
  "Multiattack": "Secondary natural attacks take only -2, or the companion gains a second primary attack at -5.",
  "Empathic link": "Share emotions with the master up to 1 mile away.",
  "Share saving throws": "Uses the higher of its own or its master's base save bonuses.",
  "Improved speed": "Moves 10 ft. faster.",
  "Command creatures of its kind": "Command animals of its kind with fewer Hit Dice, once per day per two paladin levels (Will negates).",
  "Spell resistance": "Spell resistance equals the master's level + 5.",
  "Alertness": "While within arm's reach, the master gains the Alertness feat.",
  "Deliver touch spells": "Can deliver the master's touch spells.",
  "Speak with master": "Communicates verbally with its master.",
  "Speak with animals of its kind": "Communicates with animals of approximately its own kind.",
  "Scry on familiar": "The master can scry on the familiar once per day.",
};

/** Snapshot of the master's numbers a companion depends on. */
export function masterSnapshot(master, level) {
  const s = master?.system || {};
  const a = s.attributes || {};
  const saves = {};
  for (const k of ["fort", "ref", "will"]) saves[k] = n(a.savingThrows?.[k]?.baseUsed ?? a.savingThrows?.[k]?.base);
  const skills = {};
  for (const [k, sk] of Object.entries(s.skills || {})) if (Number(sk?.ranks) > 0 && !k.includes("--")) skills[k] = Math.floor(Number(sk.ranks));
  return {
    level: n(level), name: master?.name || "", uuid: master?.uuid || "", id: master?.id || "",
    hp: n(a.hp?.max), bab: n(a.bab?.total), hd: n(a.hitDice) || n(s.details?.level?.value) || n(level),
    cha: n(s.abilities?.cha?.mod), saves, skills,
  };
}

function baseSnapshot(doc) {
  const s = doc.system || {};
  const a = s.attributes || {};
  const hd = hitDiceOf(s);
  const block = /\+?(-?\d+)/.exec(statBlockRow(s.details?.biography, "Base Attack/Grapple"));
  const attacks = naturalAttacksOf(doc);
  return {
    species: doc.name, hd, hp: n(a.hp?.max) || 1, formula: String(a.hp?.formula || `${hd}d8`),
    bab: block ? n(block[1]) : n(a.bab?.value) || Math.floor((hd * 3) / 4),
    naturalArmor: n(a.ac?.naturalArmor), sr: n(a.sr?.value),
    str: n(s.abilities?.str?.value) || 10, dex: n(s.abilities?.dex?.value) || 10, con: n(s.abilities?.con?.value) || 10, int: n(s.abilities?.int?.value) || 1,
    saves: { fort: n(a.savingThrows?.fort?.base), ref: n(a.savingThrows?.ref?.base), will: n(a.savingThrows?.will?.base) },
    speed: { land: n(a.speed?.land?.base), fly: n(a.speed?.fly?.base), swim: n(a.speed?.swim?.base) },
    attacks: attacks.reduce((t, x) => t + x.count, 0), primary: attacks[0]?.name || "",
    multiattack: (doc.items || []).some((i) => /^multiattack$/i.test(i.name || "")),
  };
}

/** Stored values a companion should have for this master. */
export function companionStats(kind, base, master, adjust = 0) {
  const adv = companionAdvancement(kind, n(master.level) - n(adjust));
  if (!adv) return null;
  const hd = base.hd + adv.hd;
  const saves = {};
  for (const k of ["fort", "ref", "will"]) {
    const prog = k === "will" ? poorSave : goodSave;
    saves[k] = base.saves[k] + (adv.hd ? prog(hd) - prog(base.hd) : 0);
    if (adv.shareSaves) saves[k] = Math.max(saves[k], n(master.saves?.[k]));
  }
  const con = abMod(base.con);
  const hp = kind === "familiar" ? familiarHp(master.hp) : base.hp + (adv.hd ? Math.max(adv.hd, Math.floor(adv.hd * (4.5 + con))) : 0);
  const bab = kind === "familiar" ? Math.max(base.bab, n(master.bab)) : base.bab + Math.floor((hd * 3) / 4) - Math.floor((base.hd * 3) / 4);
  const speed = {};
  for (const k of ["land", "fly", "swim"]) speed[k] = base.speed[k] ? base.speed[k] + adv.speed : 0;
  const extraFeats = adv.hd ? Math.max(0, 1 + Math.floor(hd / 3) - (1 + Math.floor(base.hd / 3))) : 0;
  return {
    adv, hd: kind === "familiar" ? Math.max(base.hd, n(master.hd)) : hd, hp, bab, saves, speed, extraFeats,
    formula: adv.hd ? `${hd}d8${con ? `${con > 0 ? "+" : ""}${con * hd}` : ""}` : base.formula,
    naturalArmor: base.naturalArmor + adv.naturalArmor, str: base.str + adv.str, dex: base.dex + adv.dex,
    int: Math.max(base.int, adv.int), sr: Math.max(base.sr, adv.sr),
  };
}

export function companionFeatureItem(kind, stats, master) {
  const { adv } = stats;
  const facts = [`${COMPANION_LABELS[kind]} of ${master.name || "its master"} (effective level ${adv.level}).`];
  // Worded so the bonus parser does not apply these a second time.
  if (adv.hd) facts.push(`Bonus Hit Dice: ${adv.hd}.`);
  if (adv.naturalArmor) facts.push(`Natural armor adjustment: ${adv.naturalArmor}.`);
  if (adv.str) facts.push(`${adv.dex ? "Str/Dex" : "Str"} adjustment: ${adv.str}.`);
  if (adv.tricks) facts.push(`${adv.tricks} bonus trick${adv.tricks > 1 ? "s" : ""}.`);
  if (stats.extraFeats) facts.push(`${stats.extraFeats} additional feat${stats.extraFeats > 1 ? "s" : ""} from bonus Hit Dice.`);
  return {
    name: COMPANION_LABELS[kind] === "Animal Companion" ? "Companion Advancement" : `${COMPANION_LABELS[kind]} Advancement`,
    type: "feature", img: "icons/svg/upgrade.svg",
    system: {
      description: `<p>${facts.join(" ")}</p><ul>${adv.abilities.map((a) => `<li><strong>${a}:</strong> ${ABILITY_TEXT[a] || ""}</li>`).join("")}</ul>`,
      featureType: "monster", source: "SRD",
    },
    flags: { "cts-dnd-35": { companionAdvancement: true } },
  };
}

function statFields(st) {
  return {
    "system.abilities.str.value": st.str, "system.abilities.dex.value": st.dex, "system.abilities.int.value": st.int,
    "system.attributes.hp.max": st.hp, "system.attributes.hp.formula": st.formula,
    "system.attributes.ac.naturalArmor": st.naturalArmor, "system.attributes.bab.value": st.bab, "system.attributes.sr.value": st.sr,
    "system.attributes.savingThrows.fort.base": st.saves.fort, "system.attributes.savingThrows.ref.base": st.saves.ref, "system.attributes.savingThrows.will.base": st.saves.will,
    "system.attributes.speed.land.base": st.speed.land, "system.attributes.speed.fly.base": st.speed.fly, "system.attributes.speed.swim.base": st.speed.swim,
  };
}

function setPath(o, path, v) {
  const parts = path.split(".");
  const last = parts.pop();
  let cur = o;
  for (const p of parts) cur = cur[p] ??= {};
  cur[last] = v;
}

/** Actor data for a companion built from compendium monster data. */
export function buildCompanionData(monster, { kind, master, adjust = 0, key = "", name = "", owner = null }) {
  const data = clone(monster);
  delete data._id;
  const base = baseSnapshot(data);
  const st = companionStats(kind, base, master, adjust);
  if (!st) return null;
  for (const [p, v] of Object.entries(statFields(st))) setPath(data, p, v);
  setPath(data, "system.attributes.hp.value", st.hp);
  setPath(data, "system.attributes.bab.effectBonus", 0);
  data.name = name || `${master.name}'s ${base.species}`;
  data.type = "npc";
  const d = (data.system.details ??= {});
  d.companionKind = kind;
  d.masterUuid = master.uuid;
  d.treasure = "None";
  if (d.hitDice) d.hitDice = st.formula;
  if (kind !== "animal" && /animal/i.test(d.creatureType || "")) {
    d.creatureType = "Magical Beast";
    d.creatureSubtype = "Augmented Animal";
    setPath(data, "system.traits.type", "Magical Beast");
    setPath(data, "system.traits.subtype", "Augmented Animal");
  }
  if (key === "raven") d.languages = "Common";
  setPath(data, "system.rules.classes.companion", { kind, key, adjust: n(adjust), base, master, bab: st.bab, hd: st.hd, tricks: [] });

  const attacks = naturalAttacksOf(monster);
  data.items = (data.items || []).map((i) => {
    delete i._id;
    if (i.type === "weapon" && !i.system?.rules?.monsters && (i.system?.natural || i.system?.weaponType === "natural") && !i.system.damageFormula) {
      const a = attacks.find((x) => String(i.name).toLowerCase().startsWith(x.name.toLowerCase().slice(0, 3)));
      if (a) Object.assign(i.system, { damageFormula: a.dice, twoHanded: a.single, secondary: a.secondary, damageType: a.damageType });
    }
    return i;
  });
  data.items.push(companionFeatureItem(kind, st, master));
  data.flags = { ...(data.flags || {}), "cts-dnd-35": { ...(data.flags?.["cts-dnd-35"] || {}), companion: { kind, masterUuid: master.uuid } } };
  data.prototypeToken = { ...(data.prototypeToken || {}), name: data.name, actorLink: true, disposition: 1 };
  if (owner) data.ownership = clone(owner);
  return data;
}

/** Update patch that brings an existing companion in line with its master. */
export function companionUpdate(system, master, { hpApplied = 0 } = {}) {
  const c = system?.rules?.classes?.companion;
  if (!c?.base) return null;
  const st = companionStats(c.kind, c.base, master, c.adjust);
  if (!st) return null;
  const patch = statFields(st);
  const hp = system.attributes?.hp || {};
  const max = st.hp + n(hpApplied);
  patch["system.attributes.hp.max"] = max;
  patch["system.attributes.hp.value"] = Math.min(max, n(hp.value) + (max - n(hp.max)));
  if (system.details?.hitDice) patch["system.details.hitDice"] = st.formula;
  patch["system.rules.classes.companion.master"] = master;
  patch["system.rules.classes.companion.bab"] = st.bab;
  patch["system.rules.classes.companion.hd"] = st.hd;
  return { patch, feature: companionFeatureItem(c.kind, st, master), stats: st };
}

export const ANIMAL_TRICKS = ["Attack", "Come", "Defend", "Down", "Fetch", "Guard", "Heel", "Perform", "Seek", "Stay", "Track", "Work"];
