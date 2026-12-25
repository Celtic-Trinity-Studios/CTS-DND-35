/**
 * SRD extras CTS can seed into a world: schools, common buffs, materials, journals, familiars.
 */

export const SPELL_SCHOOLS = Object.freeze([
  "Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation", "Universal",
]);

export const COMMON_BUFFS = Object.freeze([
  { name: "Bull's Strength", modifiers: { str: 4 }, bonusType: "enhancement" },
  { name: "Cat's Grace", modifiers: { dex: 4 }, bonusType: "enhancement" },
  { name: "Bear's Endurance", modifiers: { con: 4 }, bonusType: "enhancement" },
  { name: "Fox's Cunning", modifiers: { int: 4 }, bonusType: "enhancement" },
  { name: "Owl's Wisdom", modifiers: { wis: 4 }, bonusType: "enhancement" },
  { name: "Eagle's Splendor", modifiers: { cha: 4 }, bonusType: "enhancement" },
  { name: "Mage Armor", modifiers: { armor: 4 }, bonusType: "armor" },
  { name: "Shield of Faith", modifiers: { deflection: 2 }, bonusType: "deflection" },
  { name: "Bless", modifiers: { attack: 1, will: 1 }, bonusType: "morale" },
  { name: "Prayer", modifiers: { attack: 1, damage: 1, fort: 1, ref: 1, will: 1 }, bonusType: "luck" },
  { name: "Haste", modifiers: { attack: 1, dodge: 1, ref: 1 }, bonusType: "enhancement" },
  { name: "Barkskin", modifiers: { naturalArmor: 2 }, bonusType: "enhancement" },
  { name: "Heroism", modifiers: { attack: 2, fort: 2, ref: 2, will: 2 }, bonusType: "morale" },
  { name: "Aid", modifiers: { attack: 1, fort: 1 }, bonusType: "morale" },
]);

export const CONDITION_JOURNAL = `
<h1>Conditions</h1>
<p>These are the core 3.5e SRD conditions used by CTS 3.5e SRD.</p>
<ul>
<li><strong>Blinded</strong> — −2 AC, lose Dexterity bonus to AC, move at half speed, −4 Search and most Strength/Dexterity skills.</li>
<li><strong>Confused</strong> — act randomly; see the SRD confusion table.</li>
<li><strong>Cowering</strong> — frozen, −2 AC, lose Dexterity bonus to AC.</li>
<li><strong>Dazed</strong> — no actions, no AC penalty.</li>
<li><strong>Dazzled</strong> — −1 attack, Search, and Spot.</li>
<li><strong>Deafened</strong> — −4 initiative, 20% spell failure for verbal spells.</li>
<li><strong>Entangled</strong> — half speed, −2 attack, −4 Dexterity.</li>
<li><strong>Exhausted</strong> — half speed, −6 Strength and Dexterity.</li>
<li><strong>Fascinated</strong> — −4 Spot and Listen, no other actions.</li>
<li><strong>Fatigued</strong> — cannot run or charge, −2 Strength and Dexterity.</li>
<li><strong>Flat-footed</strong> — lose Dexterity bonus to AC and cannot make attacks of opportunity.</li>
<li><strong>Grappling</strong> — cannot move, limited attacks.</li>
<li><strong>Helpless</strong> — Dexterity 0, melee attacks get +4 and can coup de grace.</li>
<li><strong>Invisible</strong> — +2 attack, target loses Dexterity bonus to AC.</li>
<li><strong>Nauseated</strong> — move actions only.</li>
<li><strong>Panicked</strong> — drop held items, flee, −2 saves, skills, and attacks.</li>
<li><strong>Paralyzed</strong> — helpless, Strength and Dexterity 0.</li>
<li><strong>Petrified</strong> — unconscious stone.</li>
<li><strong>Pinned</strong> — helpless except to escape the pin.</li>
<li><strong>Prone</strong> — −4 melee attack, +4 AC vs ranged, −4 AC vs melee.</li>
<li><strong>Shaken</strong> — −2 attacks, saves, skills, and ability checks.</li>
<li><strong>Sickened</strong> — −2 attacks, damage, saves, skills, and ability checks.</li>
<li><strong>Stunned</strong> — drop held items, −2 AC, lose Dexterity bonus to AC.</li>
<li><strong>Unconscious</strong> — helpless and unaware.</li>
</ul>
`;

export const RULES_JOURNAL = `
<h1>CTS 3.5e SRD table reference</h1>
<p>This journal is an original CTS summary of core 3.5e SRD procedures used at the table.</p>
<h2>Combat</h2>
<ul>
<li>Attacks of opportunity trigger when a threatened creature leaves a threatened square, casts, or makes a ranged attack, unless a rule says otherwise.</li>
<li>A 5-foot step does not provoke.</li>
<li>Withdraw: the first square left does not provoke.</li>
<li>Spell resistance: d20 + caster level vs SR.</li>
<li>Half of expended arrows, bolts, and sling bullets can be recovered after a fight.</li>
</ul>
<h2>Magic items</h2>
<ul>
<li>Wands hold 50 charges. Staffs hold 50 charges.</li>
<li>Identify a magic item with identify, detect magic plus Spellcraft, or a similar effect.</li>
<li>Craft costs half the market price in gold and 1/25 of the market price in XP.</li>
</ul>
`;

export function schoolFeatureData(name) {
  return {
    name: `${name} School`,
    type: "feature",
    img: "icons/svg/book.svg",
    system: { description: `<p>Spell school reference: ${name}.</p>` },
  };
}

export function commonBuffData(buff) {
  return {
    name: buff.name,
    type: "buff",
    img: "icons/svg/light.svg",
    system: {
      description: `<p>Common SRD buff: ${buff.name}.</p>`,
      active: false,
      bonusType: buff.bonusType || "",
      modifiers: { ...(buff.modifiers || {}) },
    },
  };
}

export function materialItemData(key, material) {
  return {
    name: material.label,
    type: "material",
    img: "icons/svg/metal-bar.svg",
    system: {
      description: `<p>${material.notes || material.label}</p>`,
      materialKey: key,
      hardness: material.hardness || 0,
    },
  };
}

export function enhancementItemData(entry, slot = "weapon") {
  return {
    name: entry.label,
    type: "enhancement",
    img: "icons/svg/upgrade.svg",
    system: {
      description: `<p>${entry.notes || entry.extraDamage || entry.label}</p>`,
      bonus: entry.bonus,
      slot,
      extraDamage: entry.extraDamage || "",
    },
  };
}
