/** SRD summoning lists, named as in the monster compendium. "C:" celestial, "F:" fiendish. */
export const SUMMON_LISTS = {
  monster: [
    ["C:Dog", "C:Owl", "C:Giant Fire Beetle", "C:Porpoise", "C:Badger", "C:Monkey", "F:Dire Rat", "F:Raven", "F:Monstrous Centipede, Medium", "F:Monstrous Scorpion, Small", "F:Hawk", "F:Monstrous Spider, Small", "F:Octopus", "F:Snake, Small Viper"],
    ["C:Giant Bee", "C:Giant Bombardier Beetle", "C:Dog, Riding", "C:Eagle", "F:Squid", "F:Wolf", "F:Monstrous Centipede, Large", "F:Monstrous Scorpion, Medium", "F:Shark, Medium", "F:Monstrous Spider, Medium", "F:Snake, Medium Viper"],
    ["C:Bear, Black", "C:Bison", "C:Dire Badger", "C:Hippogriff", "Air Elemental, Small", "Earth Elemental, Small", "Fire Elemental, Small", "Water Elemental, Small", "F:Ape", "F:Dire Weasel", "Hellhound", "F:Constrictor Snake", "F:Boar", "F:Dire Bat", "F:Monstrous Centipede, Huge", "F:Crocodile", "Dretch", "F:Snake, Large Viper", "F:Wolverine"],
    ["Lantern Archon", "C:Owl, Giant", "C:Eagle, Giant", "C:Lion", "Air Mephit", "Dust Mephit", "Earth Mephit", "Fire Mephit", "Ice Mephit", "Magma Mephit", "Ooze Mephit", "Salt Mephit", "Steam Mephit", "Water Mephit", "F:Dire Wolf", "F:Giant Wasp", "F:Giant Praying Mantis", "F:Shark, Large", "Yeth Hound", "F:Monstrous Spider, Large", "F:Snake, Huge Viper", "Howler"],
    ["Hound Archon", "C:Bear, Brown", "C:Giant Stag Beetle", "C:Sea Cat", "C:Griffon", "Air Elemental, Medium", "Earth Elemental, Medium", "Fire Elemental, Medium", "Water Elemental, Medium", "Achaierai", "Bearded Devil", "F:Deinonychus", "F:Dire Ape", "F:Dire Boar", "F:Shark, Huge", "F:Monstrous Scorpion, Large", "Shadow Mastiff", "F:Dire Wolverine", "F:Crocodile, Giant", "F:Tiger"],
    ["C:Bear, Polar", "C:Orca", "Bralani", "C:Dire Lion", "Air Elemental, Large", "Earth Elemental, Large", "Fire Elemental, Large", "Water Elemental, Large", "Janni", "Chaos Beast", "Chain Devil", "Xill", "F:Monstrous Centipede, Gargantuan", "F:Rhinoceros", "F:Elasmosaurus", "F:Monstrous Spider, Huge", "F:Constrictor Snake, Giant"],
    ["C:Elephant", "Avoral", "C:Baleen Whale", "Djinni", "Air Elemental, Huge", "Earth Elemental, Huge", "Fire Elemental, Huge", "Water Elemental, Huge", "Invisible Stalker", "Bone Devil", "F:Megaraptor", "F:Monstrous Scorpion, Huge", "Babau", "F:Octopus, Giant", "F:Girallon"],
    ["C:Dire Bear", "C:Cachalot Whale", "C:Triceratops", "Lillend", "Air Elemental, Greater", "Earth Elemental, Greater", "Fire Elemental, Greater", "Water Elemental, Greater", "F:Squid, Giant", "Hellcat", "F:Monstrous Centipede, Colossal", "F:Dire Tiger", "F:Monstrous Spider, Gargantuan", "F:Tyrannosaurus", "Vrock"],
    ["Couatl", "Leonal", "C:Roc", "Air Elemental, Elder", "Earth Elemental, Elder", "Fire Elemental, Elder", "Water Elemental, Elder", "Barbed Devil", "F:Dire Shark", "F:Monstrous Scorpion, Gargantuan", "Night Hag", "Bebilith", "F:Monstrous Spider, Colossal", "Hezrou"],
  ],
  nature: [
    ["Dire Rat", "Eagle", "Monkey", "Octopus", "Owl", "Porpoise", "Snake, Small Viper", "Wolf"],
    ["Bear, Black", "Crocodile", "Dire Badger", "Dire Bat", "Air Elemental, Small", "Earth Elemental, Small", "Fire Elemental, Small", "Water Elemental, Small", "Hippogriff", "Shark, Medium", "Snake, Medium Viper", "Squid", "Wolverine"],
    ["Ape", "Dire Weasel", "Dire Wolf", "Eagle, Giant", "Lion", "Owl, Giant", "Satyr", "Shark, Large", "Constrictor Snake", "Snake, Large Viper", "Thoqqua"],
    ["Juvenile Arrowhawk", "Bear, Brown", "Crocodile, Giant", "Deinonychus", "Dire Ape", "Dire Boar", "Dire Wolverine", "Air Elemental, Medium", "Earth Elemental, Medium", "Fire Elemental, Medium", "Water Elemental, Medium", "Flamebrother Salamander", "Sea Cat", "Shark, Huge", "Snake, Huge Viper", "Tiger", "Juvenile Tojanida", "Unicorn", "Minor Xorn"],
    ["Adult Arrowhawk", "Bear, Polar", "Dire Lion", "Elasmosaurus", "Air Elemental, Large", "Earth Elemental, Large", "Fire Elemental, Large", "Water Elemental, Large", "Griffon", "Janni", "Rhinoceros", "Satyr", "Constrictor Snake, Giant", "Nixie", "Adult Tojanida", "Orca"],
    ["Dire Bear", "Air Elemental, Huge", "Earth Elemental, Huge", "Fire Elemental, Huge", "Water Elemental, Huge", "Elephant", "Girallon", "Megaraptor", "Octopus, Giant", "Pixie", "Average Salamander", "Baleen Whale", "Average Xorn"],
    ["Elder Arrowhawk", "Dire Tiger", "Air Elemental, Greater", "Earth Elemental, Greater", "Fire Elemental, Greater", "Water Elemental, Greater", "Djinni", "Invisible Stalker", "Pixie", "Squid, Giant", "Triceratops", "Tyrannosaurus", "Cachalot Whale", "Elder Xorn"],
    ["Dire Shark", "Roc", "Noble Salamander", "Elder Tojanida"],
    ["Air Elemental, Elder", "Earth Elemental, Elder", "Fire Elemental, Elder", "Water Elemental, Elder", "Grig", "Pixie", "Celestial Charger, 7th-Level Cleric"],
  ],
};

/** Choices for a summon spell of the given level. */
export function summonChoices(list, level) {
  const rows = SUMMON_LISTS[list] || [];
  const out = [];
  const seen = new Set();
  for (let l = Math.min(9, level); l >= 1; l--) {
    const count = l === level ? "1" : l === level - 1 ? "1d3" : "1d4 + 1";
    for (const entry of rows[l - 1]) {
      const m = /^([CF]):(.+)$/.exec(entry);
      const name = m ? m[2] : entry;
      const template = m ? (m[1] === "C" ? "Celestial" : "Fiendish") : "";
      const label = template ? `${template} ${name}` : name;
      if (seen.has(label)) continue;
      seen.add(label);
      out.push({ id: entry, name, template, label, level: l, count });
    }
  }
  return out;
}
