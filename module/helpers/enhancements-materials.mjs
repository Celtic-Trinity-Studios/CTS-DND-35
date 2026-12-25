/**
 * SRD weapon/armor special materials and stacking enhancement bonuses.
 */

export const SPECIAL_MATERIALS = Object.freeze({
  adamantine: { label: "Adamantine", hardness: 20, hpPerInch: 40, dr: "—", notes: "Ignores hardness less than 20. Masterwork cost is included in adamantine armor and weapons." },
  mithral: { label: "Mithral", hardness: 15, hpPerInch: 30, notes: "Armor is one category lighter, max Dex +2, ACP −3, arcane failure −10%." },
  darkwood: { label: "Darkwood", hardness: 5, hpPerInch: 10, notes: "Wooden items weigh half. Shields and wooden weapons are masterwork." },
  alchemicalSilver: { label: "Alchemical silver", notes: "Bypasses DR/silver. −1 damage. Extra cost by weapon size." },
  coldIron: { label: "Cold iron", notes: "Bypasses DR/cold iron. Masterwork cost is doubled." },
  dragonhide: { label: "Dragonhide", notes: "Armor made from dragon hide. Cost is twice masterwork hide of that type." },
});

export const WEAPON_ENHANCEMENTS = Object.freeze([
  { key: "flaming", label: "Flaming", bonus: 1, extraDamage: "1d6 fire" },
  { key: "frost", label: "Frost", bonus: 1, extraDamage: "1d6 cold" },
  { key: "shock", label: "Shock", bonus: 1, extraDamage: "1d6 electricity" },
  { key: "keen", label: "Keen", bonus: 1, notes: "Doubles threat range." },
  { key: "holy", label: "Holy", bonus: 2, extraDamage: "2d6 vs evil" },
  { key: "unholy", label: "Unholy", bonus: 2, extraDamage: "2d6 vs good" },
  { key: "anarchic", label: "Anarchic", bonus: 2, extraDamage: "2d6 vs lawful" },
  { key: "axiomatic", label: "Axiomatic", bonus: 2, extraDamage: "2d6 vs chaotic" },
  { key: "speed", label: "Speed", bonus: 3, notes: "One extra attack at full BAB on a full attack." },
  { key: "vorpal", label: "Vorpal", bonus: 5, notes: "Natural 20 that confirms severs the head of a creature that has one." },
]);

export const ARMOR_ENHANCEMENTS = Object.freeze([
  { key: "shadow", label: "Shadow", bonus: 1, notes: "+5 competence Hide." },
  { key: "silentMoves", label: "Silent moves", bonus: 1, notes: "+5 competence Move Silently." },
  { key: "slick", label: "Slick", bonus: 1, notes: "+5 competence Escape Artist." },
  { key: "energyResistance", label: "Energy resistance", bonus: 1, notes: "Resist 10 against one energy type." },
  { key: "fortificationLight", label: "Light fortification", bonus: 1, notes: "25% chance to negate a critical or sneak attack." },
  { key: "invulnerability", label: "Invulnerability", bonus: 3, notes: "DR 5/magic." },
]);

export function enhancementPriceGp(bonus, { armor = false } = {}) {
  const n = Math.max(0, Math.floor(Number(bonus) || 0));
  if (n <= 0) return 0;
  return armor ? n * n * 1000 : n * n * 2000;
}

export function stackedEnhancementBonus(base, extras = []) {
  const numeric = Math.max(0, Math.floor(Number(base) || 0));
  const extra = extras.reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row?.bonus ?? row) || 0)), 0);
  return Math.min(10, numeric + extra);
}

export function materialKeyFromName(name) {
  const text = String(name || "").toLowerCase();
  if (text.includes("adamantine")) return "adamantine";
  if (text.includes("mithral") || text.includes("mithril")) return "mithral";
  if (text.includes("darkwood")) return "darkwood";
  if (text.includes("alchemical silver") || text.includes("silvered")) return "alchemicalSilver";
  if (text.includes("cold iron")) return "coldIron";
  if (text.includes("dragonhide")) return "dragonhide";
  return "";
}

export function applyMaterialToArmor(system = {}, materialKey) {
  const next = { ...system };
  if (materialKey === "mithral") {
    const type = String(next.armorType || "").toLowerCase();
    if (type === "heavy") next.armorType = "medium";
    else if (type === "medium") next.armorType = "light";
    next.maxDex = next.maxDex == null || next.maxDex === "" ? next.maxDex : Math.floor(Number(next.maxDex) || 0) + 2;
    next.armorCheckPenalty = Math.min(0, Math.floor(Number(next.armorCheckPenalty) || 0) + 3);
    next.spellFailure = Math.max(0, Math.floor(Number(next.spellFailure) || 0) - 10);
    next.weight = Math.max(0, Number(next.weight) || 0) / 2;
  }
  if (materialKey === "darkwood") {
    next.weight = Math.max(0, Number(next.weight) || 0) / 2;
    next.masterwork = true;
  }
  next.material = materialKey || next.material || "";
  return next;
}
