/**
 * Special-ability choices for infusions that imbue armor, shields, or weapons.
 */

const ARMOR_ABILITIES = [
  { name: "Glamered", equivalent: 1 },
  { name: "Light fortification", equivalent: 1 },
  { name: "Slick", equivalent: 1 },
  { name: "Shadow", equivalent: 1 },
  { name: "Acid resistance", equivalent: 2 },
  { name: "Cold resistance", equivalent: 2 },
  { name: "Electricity resistance", equivalent: 2 },
  { name: "Fire resistance", equivalent: 2 },
  { name: "Sonic resistance", equivalent: 2 },
  { name: "Spell resistance (13)", equivalent: 2 },
  { name: "Moderate fortification", equivalent: 3 },
  { name: "Ghost touch", equivalent: 3 },
  { name: "Invulnerability", equivalent: 3 },
  { name: "Spell resistance (15)", equivalent: 3 },
  { name: "Wild", equivalent: 3 },
  { name: "Spell resistance (17)", equivalent: 4 },
  { name: "Heavy fortification", equivalent: 5 },
  { name: "Spell resistance (19)", equivalent: 5 },
];

const SHIELD_ABILITIES = [
  { name: "Arrow catching", equivalent: 1 },
  { name: "Bashing", equivalent: 1 },
  { name: "Blinding", equivalent: 1 },
  { name: "Light fortification", equivalent: 1 },
  { name: "Arrow deflection", equivalent: 2 },
  { name: "Spell resistance (13)", equivalent: 2 },
  { name: "Animated", equivalent: 2 },
  { name: "Moderate fortification", equivalent: 3 },
  { name: "Ghost touch", equivalent: 3 },
  { name: "Spell resistance (15)", equivalent: 3 },
  { name: "Wild", equivalent: 3 },
  { name: "Spell resistance (17)", equivalent: 4 },
  { name: "Heavy fortification", equivalent: 5 },
  { name: "Reflecting", equivalent: 5 },
  { name: "Spell resistance (19)", equivalent: 5 },
];

const WEAPON_ABILITIES = [
  { name: "Bane", equivalent: 1 },
  { name: "Defending", equivalent: 1 },
  { name: "Flaming", equivalent: 1 },
  { name: "Frost", equivalent: 1 },
  { name: "Ghost touch", equivalent: 1 },
  { name: "Keen", equivalent: 1 },
  { name: "Merciful", equivalent: 1 },
  { name: "Mighty cleaving", equivalent: 1 },
  { name: "Shock", equivalent: 1 },
  { name: "Spell storing", equivalent: 1 },
  { name: "Thundering", equivalent: 1 },
  { name: "Vicious", equivalent: 1 },
  { name: "Distance", equivalent: 1 },
  { name: "Returning", equivalent: 1 },
  { name: "Seeking", equivalent: 1 },
  { name: "Anarchic", equivalent: 2 },
  { name: "Axiomatic", equivalent: 2 },
  { name: "Disruption", equivalent: 2 },
  { name: "Flaming burst", equivalent: 2 },
  { name: "Holy", equivalent: 2 },
  { name: "Icy burst", equivalent: 2 },
  { name: "Shocking burst", equivalent: 2 },
  { name: "Unholy", equivalent: 2 },
  { name: "Wounding", equivalent: 2 },
  { name: "Speed", equivalent: 3 },
  { name: "Brilliant energy", equivalent: 4 },
  { name: "Vorpal", equivalent: 5 },
];

function spellKey(spell) {
  return String(spell?.name || "").trim().toLowerCase();
}

/**
 * Highest special-ability equivalent this infusion can grant.
 * @returns {number} 0 when the infusion has no ability choice
 */
export function infusionChoiceEquivalent(spell) {
  const name = spellKey(spell);
  if (name.includes("armor enhancement, lesser") || name.includes("weapon augmentation, personal")) return 1;
  if (name === "armor enhancement" || name.includes("weapon augmentation, lesser")) return 3;
  if (name.includes("armor enhancement, greater") || name.includes("weapon augmentation")) return 5;
  return 0;
}

export function infusionNeedsChoice(spell) {
  return infusionChoiceEquivalent(spell) > 0;
}

/**
 * @param {object} spell
 * @param {object} item
 * @returns {Array<{ name: string, equivalent: number }>}
 */
export function infusionChoicesForItem(spell, item) {
  const max = infusionChoiceEquivalent(spell);
  if (!max) return [];
  const type = String(item?.type || "");
  const shield = type === "armor" && String(item?.system?.armorType || "").toLowerCase() === "shield";
  const pool = type === "weapon" ? WEAPON_ABILITIES : shield ? SHIELD_ABILITIES : type === "armor" ? ARMOR_ABILITIES : [];
  return pool.filter((entry) => entry.equivalent <= max);
}

export function infusionChoiceAllowed(spell, item, choice) {
  const want = String(choice || "").trim().toLowerCase();
  if (!want) return false;
  return infusionChoicesForItem(spell, item).some((entry) => entry.name.toLowerCase() === want);
}
