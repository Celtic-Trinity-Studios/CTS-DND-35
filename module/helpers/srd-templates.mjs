/**
 * Core 3.5e SRD (OGL) creature templates for `packs/srd-templates`.
 *
 * Used by `packLocal.js` to populate the `cts-dnd-35.srd-templates` compendium
 * and by companion modules (e.g. `cts-dnd-35-local-hl`) to deduplicate SRD entries.
 */

export const SRD_CREATURE_TEMPLATES = [
  {
    name: "Celestial Creature",
    img: "icons/svg/angel.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Celestial ",
      crAdjustment: "+0 (≤3 HD), +1 (4–7 HD), +2 (8+ HD)",
      levelAdjustment: "+2",
      levelAdjustmentDelta: 2,
      creatureType: "Magical Beast",
      alignment: "Always good (any)",
      minAbilities: { int: 3 },
      senses: { darkvision: 60 },
      srFormula: "HD + 5 (max 25)",
      srHdBonus: 5,
      srMax: 25,
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 3, value: 0 },
          { minHd: 4, maxHd: 7, value: 1 },
          { minHd: 8, value: 2 },
        ],
        drByHd: [
          { minHd: 1, maxHd: 3, value: [] },
          { minHd: 4, maxHd: 11, value: [{ amount: 5, bypass: "magic" }] },
          { minHd: 12, value: [{ amount: 10, bypass: "magic" }] },
        ],
        resistByHd: [
          { minHd: 1, maxHd: 7, value: { acid: 5, cold: 5, electricity: 5 } },
          { minHd: 8, value: { acid: 10, cold: 10, electricity: 10 } },
        ],
      },
      specialQualities: "Smite Evil 1/day (+HD damage, max +20); darkvision 60 ft.; acid/cold/electricity resistance; DR vs. magic; SR HD+5 (max 25).",
      description:
        "<p><strong>Celestial</strong> is an inherited template that can be added to any living, corporeal aberration, animal, dragon, fey, giant, humanoid, magical beast, monstrous humanoid, plant, or vermin of good or neutral alignment (Int 3 or less). Animals and vermin become magical beasts (augmented).</p>" +
        "<ul>" +
        "<li><strong>Special Attacks:</strong> <em>Smite Evil (Su)</em> 1/day — adds HD (max +20) to damage against an evil foe on a normal melee attack.</li>" +
        "<li><strong>Special Qualities:</strong> Darkvision 60 ft.; resistance to acid, cold, and electricity (5 for 1–7 HD, 10 for 8+ HD); DR (5/magic for 4–11 HD, 10/magic for 12+ HD); SR equal to HD + 5 (max 25). Natural weapons count as magic for overcoming DR.</li>" +
        "<li><strong>Abilities:</strong> Same as base creature, except Intelligence is at least 3.</li>" +
        "<li><strong>Challenge Rating:</strong> Up to 3 HD +0; 4–7 HD +1; 8+ HD +2.</li>" +
        "<li><strong>Alignment:</strong> Always good (any). <strong>Level Adjustment:</strong> +2.</li>" +
        "</ul>",
    },
  },
  {
    name: "Fiendish Creature",
    img: "icons/svg/fire.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Fiendish ",
      crAdjustment: "+0 (≤3 HD), +1 (4–7 HD), +2 (8+ HD)",
      levelAdjustment: "+2",
      levelAdjustmentDelta: 2,
      creatureType: "Magical Beast",
      alignment: "Always evil (any)",
      minAbilities: { int: 3 },
      senses: { darkvision: 60 },
      srFormula: "HD + 5 (max 25)",
      srHdBonus: 5,
      srMax: 25,
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 3, value: 0 },
          { minHd: 4, maxHd: 7, value: 1 },
          { minHd: 8, value: 2 },
        ],
        drByHd: [
          { minHd: 1, maxHd: 3, value: [] },
          { minHd: 4, maxHd: 11, value: [{ amount: 5, bypass: "magic" }] },
          { minHd: 12, value: [{ amount: 10, bypass: "magic" }] },
        ],
        resistByHd: [
          { minHd: 1, maxHd: 7, value: { cold: 5, fire: 5 } },
          { minHd: 8, value: { cold: 10, fire: 10 } },
        ],
      },
      specialQualities: "Smite Good 1/day (+HD damage, max +20); darkvision 60 ft.; cold/fire resistance; DR vs. magic; SR HD+5 (max 25).",
      description:
        "<p><strong>Fiendish</strong> is an inherited template that can be added to any living, corporeal aberration, animal, dragon, fey, giant, humanoid, magical beast, monstrous humanoid, plant, or vermin of nongood alignment. Animals and vermin become magical beasts (augmented).</p>" +
        "<ul>" +
        "<li><strong>Special Attacks:</strong> <em>Smite Good (Su)</em> 1/day — adds HD (max +20) to damage against a good foe on a normal melee attack.</li>" +
        "<li><strong>Special Qualities:</strong> Darkvision 60 ft.; resistance to cold and fire (5 for 1–7 HD, 10 for 8+ HD); DR (5/magic for 4–11 HD, 10/magic for 12+ HD); SR equal to HD + 5 (max 25). Natural weapons count as magic for overcoming DR.</li>" +
        "<li><strong>Abilities:</strong> Same as base creature, except Intelligence is at least 3.</li>" +
        "<li><strong>Challenge Rating:</strong> Up to 3 HD +0; 4–7 HD +1; 8+ HD +2.</li>" +
        "<li><strong>Alignment:</strong> Always evil (any). <strong>Level Adjustment:</strong> +2.</li>" +
        "</ul>",
    },
  },
  {
    name: "Ghost",
    img: "icons/svg/invisible.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "acquired",
      namePrefix: "Ghost ",
      crAdjustment: "+2",
      crDelta: 2,
      levelAdjustment: "+5",
      levelAdjustmentDelta: 5,
      creatureType: "Undead",
      creatureSubtype: "Incorporeal, Augmented",
      hitDie: "d12",
      abilities: { cha: 4 },
      nonabilities: { con: true },
      speed: { fly: 30, flyManeuverability: "perfect" },
      specialQualities: "Manifestation, Rejuvenation, Turn Resistance +4, Incorporeal traits, +8 Hide/Listen/Search/Spot.",
      description:
        "<p><strong>Ghost</strong> is an acquired template that can be added to any aberration, animal, dragon, giant, humanoid, magical beast, monstrous humanoid, or plant with a Charisma score of at least 6.</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Type changes to undead (augmented, incorporeal).</li>" +
        "<li><strong>Hit Dice:</strong> All current and future Hit Dice become d12s.</li>" +
        "<li><strong>Speed:</strong> Fly 30 ft. (perfect), unless the base creature has a higher fly speed.</li>" +
        "<li><strong>AC:</strong> Natural armor is unchanged on the Ethereal Plane, or 0 while manifested; gains a deflection bonus equal to Cha modifier (min +1) while manifested.</li>" +
        "<li><strong>Special Attacks:</strong> Choose 1 to 3 ghost special attacks (corrupting gaze, corrupting touch, draining touch, frightful moan, horrific appearance, malevolence, telekinesis).</li>" +
        "<li><strong>Special Qualities:</strong> Manifestation, rejuvenation, turn resistance +4, undead traits.</li>" +
        "<li><strong>Abilities:</strong> Cha +4. No Constitution score (and no Strength score against non-ethereal foes while manifested).</li>" +
        "<li><strong>Skills:</strong> +8 racial bonus on Hide, Listen, Search, and Spot checks.</li>" +
        "<li><strong>CR:</strong> +2. <strong>Level Adjustment:</strong> +5.</li>" +
        "</ul>",
    },
  },
  {
    name: "Half-Celestial",
    img: "icons/svg/sun.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Half-Celestial ",
      crAdjustment: "+1 (≤5 HD), +2 (6–10 HD), +3 (11+ HD)",
      levelAdjustment: "+4",
      levelAdjustmentDelta: 4,
      creatureType: "Outsider",
      creatureSubtype: "Native",
      alignment: "Always good (any)",
      naturalArmor: 1,
      abilities: { str: 4, dex: 2, con: 4, int: 2, wis: 4, cha: 4 },
      speed: { flyFromLandMultiplier: 2, flyManeuverability: "good" },
      senses: { darkvision: 60 },
      srFormula: "HD + 10 (max 35)",
      srHdBonus: 10,
      srMax: 35,
      energy: { resist: { acid: 10, cold: 10, electricity: 10 } },
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 5, value: 1 },
          { minHd: 6, maxHd: 10, value: 2 },
          { minHd: 11, value: 3 },
        ],
        drByHd: [
          { minHd: 1, maxHd: 11, value: [{ amount: 5, bypass: "magic" }] },
          { minHd: 12, value: [{ amount: 10, bypass: "magic" }] },
        ],
      },
      specialQualities: "Daylight (at will), Smite Evil 1/day, Spell-like abilities (by HD, Int/Wis 8+), immunity to disease, +4 vs. poison, acid/cold/elec resist 10, DR vs. magic, SR HD+10 (max 35).",
      description:
        "<p><strong>Half-Celestial</strong> is an inherited template that can be added to any living, corporeal creature with an Intelligence score of 4 or higher and nonevil alignment. Type becomes outsider (native).</p>" +
        "<ul>" +
        "<li><strong>Speed:</strong> Gains feathered wings and a fly speed equal to twice base land speed (good maneuverability).</li>" +
        "<li><strong>AC:</strong> Natural armor improves by +1.</li>" +
        "<li><strong>Special Attacks:</strong> <em>Daylight (Su)</em>, <em>Smite Evil (Su)</em> 1/day (+HD damage, max +20), plus spell-like abilities scaling with HD (if Int or Wis 8+).</li>" +
        "<li><strong>Special Qualities:</strong> Darkvision 60 ft.; immunity to disease; +4 racial bonus on Fortitude saves against poison; resistance to acid 10, cold 10, electricity 10; DR 5/magic (1–11 HD) or 10/magic (12+ HD); SR HD + 10 (max 35). Natural weapons count as magic for overcoming DR.</li>" +
        "<li><strong>Abilities:</strong> Str +4, Dex +2, Con +4, Int +2, Wis +4, Cha +4.</li>" +
        "<li><strong>CR:</strong> Up to 5 HD +1; 6–10 HD +2; 11+ HD +3.</li>" +
        "<li><strong>Alignment:</strong> Always good (any). <strong>Level Adjustment:</strong> +4.</li>" +
        "</ul>",
    },
  },
  {
    name: "Half-Dragon",
    img: "icons/svg/wing.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Half-Dragon ",
      crAdjustment: "+2 (min 3)",
      crDelta: 2,
      crMin: 3,
      levelAdjustment: "+3",
      levelAdjustmentDelta: 3,
      creatureType: "Dragon",
      naturalArmor: 4,
      abilities: { str: 8, con: 2, int: 2, cha: 2 },
      speed: { flyFromLandMultiplier: 2, flyMax: 120, flyManeuverability: "average", flyMinSize: "lg" },
      senses: { darkvision: 60, lowLightVision: true },
      specialQualities: "Breath weapon 1/day (6d8, DC 10 + 1/2 HD + Con), 2 claws and bite, immunity to sleep, paralysis, and draconic energy type, darkvision 60 ft., low-light vision.",
      description:
        "<p><strong>Half-Dragon</strong> is an inherited template that can be added to any living, corporeal creature. Type becomes dragon.</p>" +
        "<ul>" +
        "<li><strong>Hit Dice:</strong> Increase racial Hit Dice by one die type, to a maximum of d12 (do not increase class Hit Dice).</li>" +
        "<li><strong>Speed:</strong> A half-dragon of Large or larger size has wings and can fly at twice its base land speed (maximum 120 ft., average maneuverability).</li>" +
        "<li><strong>AC:</strong> Natural armor improves by +4.</li>" +
        "<li><strong>Attacks:</strong> Gains two claw attacks and a bite attack (scaled by size: Medium 1d4 claws, 1d6 bite).</li>" +
        "<li><strong>Special Attacks:</strong> <em>Breath Weapon (Su)</em> 1/day, 6d8 damage (Reflex half DC 10 + 1/2 racial HD + Con mod); line or cone based on dragon variety.</li>" +
        "<li><strong>Special Qualities:</strong> Darkvision 60 ft.; low-light vision; immunity to sleep and paralysis; immunity to the energy type matching its dragon variety (mark manually on the sheet).</li>" +
        "<li><strong>Abilities:</strong> Str +8, Con +2, Int +2, Cha +2.</li>" +
        "<li><strong>CR:</strong> +2 (minimum 3). <strong>Level Adjustment:</strong> +3.</li>" +
        "</ul>",
    },
  },
  {
    name: "Half-Fiend",
    img: "icons/svg/skull.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Half-Fiend ",
      crAdjustment: "+1 (≤4 HD), +2 (5–10 HD), +3 (11+ HD)",
      levelAdjustment: "+4",
      levelAdjustmentDelta: 4,
      creatureType: "Outsider",
      creatureSubtype: "Native",
      alignment: "Always evil (any)",
      naturalArmor: 1,
      abilities: { str: 4, dex: 4, con: 2, int: 4, cha: 2 },
      speed: { flyFromLandMultiplier: 1, flyManeuverability: "average" },
      senses: { darkvision: 60 },
      srFormula: "HD + 10 (max 35)",
      srHdBonus: 10,
      srMax: 35,
      energy: { resist: { acid: 10, cold: 10, electricity: 10, fire: 10 } },
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 4, value: 1 },
          { minHd: 5, maxHd: 10, value: 2 },
          { minHd: 11, value: 3 },
        ],
        drByHd: [
          { minHd: 1, maxHd: 11, value: [{ amount: 5, bypass: "magic" }] },
          { minHd: 12, value: [{ amount: 10, bypass: "magic" }] },
        ],
      },
      specialQualities: "Smite Good 1/day, 2 claws and bite, Spell-like abilities (by HD, Int/Wis 8+), immunity to poison, acid/cold/elec/fire resist 10, DR vs. magic, SR HD+10 (max 35).",
      description:
        "<p><strong>Half-Fiend</strong> is an inherited template that can be added to any living, corporeal creature with an Intelligence score of 4 or higher and nongood alignment. Type becomes outsider (native).</p>" +
        "<ul>" +
        "<li><strong>Speed:</strong> Gains bat wings and a fly speed equal to base land speed (average maneuverability).</li>" +
        "<li><strong>AC:</strong> Natural armor improves by +1.</li>" +
        "<li><strong>Attacks:</strong> Gains two claw attacks and a bite attack (Medium: 1d4 claws, 1d6 bite).</li>" +
        "<li><strong>Special Attacks:</strong> <em>Smite Good (Su)</em> 1/day (+HD damage, max +20), plus spell-like abilities scaling with HD (if Int or Wis 8+).</li>" +
        "<li><strong>Special Qualities:</strong> Darkvision 60 ft.; immunity to poison; resistance to acid 10, cold 10, electricity 10, fire 10; DR 5/magic (1–11 HD) or 10/magic (12+ HD); SR HD + 10 (max 35). Natural weapons count as magic for overcoming DR.</li>" +
        "<li><strong>Abilities:</strong> Str +4, Dex +4, Con +2, Int +4, Cha +2.</li>" +
        "<li><strong>CR:</strong> Up to 4 HD +1; 5–10 HD +2; 11+ HD +3.</li>" +
        "<li><strong>Alignment:</strong> Always evil (any). <strong>Level Adjustment:</strong> +4.</li>" +
        "</ul>",
    },
  },
  {
    name: "Lich",
    img: "icons/svg/cowled.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "acquired",
      namePrefix: "Lich ",
      crAdjustment: "+2",
      crDelta: 2,
      levelAdjustment: "+4",
      levelAdjustmentDelta: 4,
      creatureType: "Undead",
      creatureSubtype: "Augmented",
      alignment: "Any evil",
      hitDie: "d12",
      naturalArmor: 5,
      naturalArmorMode: "min",
      abilities: { int: 2, wis: 2, cha: 2 },
      nonabilities: { con: true },
      dr: [{ amount: 15, bypass: "bludgeoning and magic" }],
      energy: { immune: { cold: true, electricity: true } },
      specialQualities: "Fear Aura (60 ft., <5 HD), Paralyzing Touch (1d8+5 + permanent paralysis), Turn Resistance +4, immunity to cold, electricity, polymorph, mind-affecting, +8 Hide/Listen/Move Silently/Search/Sense Motive/Spot, Phylactery.",
      description:
        "<p><strong>Lich</strong> is an acquired template that can be added to any humanoid creature that can create a phylactery (caster level 11th+ and Craft Wondrous Item).</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Type changes to undead (augmented humanoid).</li>" +
        "<li><strong>Hit Dice:</strong> Increase all current and future Hit Dice to d12.</li>" +
        "<li><strong>AC:</strong> Natural armor bonus +5 (or the base creature's, whichever is better — default adds +5; adjust if replacing).</li>" +
        "<li><strong>Special Attacks:</strong> <em>Touch Attack</em> (1d8+5 negative energy, Will half), <em>Fear Aura (Su)</em> (60 ft. radius, creatures of &lt;5 HD), <em>Paralyzing Touch (Su)</em> (permanent paralysis, Fort negates; DC 10 + 1/2 HD + Cha mod).</li>" +
        "<li><strong>Special Qualities:</strong> Turn resistance +4; DR 15/bludgeoning and magic; immunity to cold, electricity, polymorph (except own effects), and mind-affecting attacks; undead traits.</li>" +
        "<li><strong>Abilities:</strong> Int +2, Wis +2, Cha +2. No Constitution score.</li>" +
        "<li><strong>Skills:</strong> +8 racial bonus on Hide, Listen, Move Silently, Search, Sense Motive, and Spot.</li>" +
        "<li><strong>CR:</strong> +2. <strong>Alignment:</strong> Any evil. <strong>Level Adjustment:</strong> +4.</li>" +
        "</ul>",
    },
  },
  {
    name: "Lycanthrope",
    img: "icons/svg/pawprint.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "either",
      namePrefix: "Lycanthrope ",
      crAdjustment: "+2 (base animal HD) +2/+3",
      crDelta: 2,
      levelAdjustment: "+2 (afflicted) / +3 (natural)",
      levelAdjustmentDelta: 2,
      creatureSubtype: "Shapechanger",
      naturalArmor: 2,
      abilities: { wis: 2 },
      senses: { lowLightVision: true, scent: true },
      dr: [{ amount: 5, bypass: "silver" }],
      bonusFeats: "Iron Will",
      specialQualities: "Alternate Form (animal/hybrid), Animal Empathy, Curse of Lycanthropy (natural only), Low-light vision, Scent, DR 5/silver (afflicted) or 10/silver (natural) in animal/hybrid form.",
      description:
        "<p><strong>Lycanthrope</strong> is an inherited (natural) or acquired (afflicted) template that can be added to any humanoid or giant (the base creature), paired with a base animal within one size category.</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Retains type and gains the <em>shapechanger</em> subtype.</li>" +
        "<li><strong>Hit Dice:</strong> Add the base animal's Hit Dice (d8s), BAB, base saves, and skill points.</li>" +
        "<li><strong>AC:</strong> Natural armor improves by +2 in all forms (in animal/hybrid form, use the animal's natural armor +2 if better).</li>" +
        "<li><strong>Special Qualities:</strong> Alternate form, lycanthropic empathy, low-light vision, scent, DR 5/silver (afflicted) or 10/silver (natural) in animal/hybrid form, curse of lycanthropy (natural only).</li>" +
        "<li><strong>Abilities:</strong> Wis +2 in all forms. In animal/hybrid form, add the base animal's physical ability adjustments (Str, Dex, Con minus 10/11).</li>" +
        "<li><strong>Bonus Feats:</strong> Iron Will (plus the base animal's bonus feats).</li>" +
        "<li><strong>Level Adjustment:</strong> +2 (afflicted) or +3 (natural), in addition to animal Hit Dice.</li>" +
        "</ul>",
    },
  },
  {
    name: "Skeleton",
    img: "icons/svg/bones.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "acquired",
      nameSuffix: " Skeleton",
      crAdjustment: "By HD (1/3 to 10)",
      levelAdjustment: "—",
      creatureType: "Undead",
      alignment: "Always neutral evil",
      hitDie: "d12",
      naturalArmor: 2,
      naturalArmorMode: "min",
      abilities: { dex: 2 },
      nonabilities: { con: true, int: true },
      setAbilities: { wis: 10, cha: 1 },
      dr: [{ amount: 5, bypass: "bludgeoning" }],
      energy: { immune: { cold: true } },
      bonusFeats: "Improved Initiative",
      specialQualities: "DR 5/bludgeoning, immunity to cold, undead traits. Loses class HD (max 20 HD), retains claws/weapons.",
      description:
        "<p><strong>Skeleton</strong> is an acquired template that can be added to any corporeal creature (other than an undead) that has a skeletal system (max 20 HD).</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Type changes to undead. Loses subtypes except alignment subtypes and subtypes that indicate kind.</li>" +
        "<li><strong>Hit Dice:</strong> Drop class Hit Dice (minimum 1 HD), convert remaining HD to d12s. BAB becomes 1/2 HD; saves: Fort +1/3 HD, Ref +1/3 HD, Will +1/2 HD + 2.</li>" +
        "<li><strong>AC:</strong> Natural armor depends on size: Tiny or smaller +0, Small +1, Medium +2, Large +2, Huge +3, Gargantuan +6, Colossal +10 (defaults to +2 Medium).</li>" +
        "<li><strong>Special Qualities:</strong> DR 5/bludgeoning, immunity to cold, undead traits. Loses all special attacks and special qualities of the base creature.</li>" +
        "<li><strong>Abilities:</strong> Dex +2, Con —, Int —, Wis 10, Cha 1.</li>" +
        "<li><strong>Feats:</strong> Loses all feats and gains Improved Initiative. <strong>Skills:</strong> None.</li>" +
        "<li><strong>Alignment:</strong> Always neutral evil.</li>" +
        "</ul>",
    },
  },
  {
    name: "Vampire",
    img: "icons/svg/blood.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "acquired",
      namePrefix: "Vampire ",
      crAdjustment: "+2",
      crDelta: 2,
      levelAdjustment: "+8",
      levelAdjustmentDelta: 8,
      creatureType: "Undead",
      creatureSubtype: "Augmented",
      alignment: "Always evil (any)",
      hitDie: "d12",
      naturalArmor: 6,
      abilities: { str: 6, dex: 4, int: 2, wis: 2, cha: 4 },
      nonabilities: { con: true },
      dr: [{ amount: 10, bypass: "silver and magic" }],
      energy: { resist: { cold: 10, electricity: 10 } },
      bonusFeats: "Alertness, Combat Reflexes, Dodge, Improved Initiative, Lightning Reflexes",
      specialQualities: "Blood Drain, Children of the Night, Create Spawn, Dominate (DC 10 + 1/2 HD + Cha), Energy Drain (2 levels on slam), Alternate Form, DR 10/silver and magic, Fast Healing 5, Gaseous Form, Cold/Elec resist 10, Spider Climb, Turn Resistance +4, +8 Bluff/Hide/Listen/Move Silently/Search/Sense Motive/Spot.",
      description:
        "<p><strong>Vampire</strong> is an acquired template that can be added to any humanoid or monstrous humanoid creature.</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Type changes to undead (augmented humanoid/monstrous humanoid).</li>" +
        "<li><strong>Hit Dice:</strong> Increase all current and future Hit Dice to d12.</li>" +
        "<li><strong>AC:</strong> Natural armor improves by +6.</li>" +
        "<li><strong>Attacks:</strong> Gains a slam attack (Medium: 1d6 + energy drain).</li>" +
        "<li><strong>Special Attacks:</strong> Blood drain, children of the night, create spawn, dominate (Will DC 10 + 1/2 HD + Cha mod), energy drain (2 negative levels on slam).</li>" +
        "<li><strong>Special Qualities:</strong> Alternate form (bat, dire bat, wolf, dire wolf), DR 10/silver and magic, fast healing 5, gaseous form, resistance to cold 10 and electricity 10, spider climb, turn resistance +4, vampire weaknesses (garlic, mirrors, holy symbols, running water, sunlight, wooden stake).</li>" +
        "<li><strong>Abilities:</strong> Str +6, Dex +4, Con —, Int +2, Wis +2, Cha +4.</li>" +
        "<li><strong>Skills:</strong> +8 racial bonus on Bluff, Hide, Listen, Move Silently, Search, Sense Motive, and Spot.</li>" +
        "<li><strong>Bonus Feats:</strong> Alertness, Combat Reflexes, Dodge, Improved Initiative, Lightning Reflexes.</li>" +
        "<li><strong>CR:</strong> +2. <strong>Alignment:</strong> Always evil (any). <strong>Level Adjustment:</strong> +8.</li>" +
        "</ul>",
    },
  },
  {
    name: "Zombie",
    img: "icons/svg/degen.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "acquired",
      nameSuffix: " Zombie",
      crAdjustment: "By HD (1/8 to 6)",
      levelAdjustment: "—",
      creatureType: "Undead",
      alignment: "Always neutral evil",
      hitDie: "d12",
      naturalArmor: 2,
      naturalArmorMode: "min",
      abilities: { str: 2, dex: -2 },
      nonabilities: { con: true, int: true },
      setAbilities: { wis: 10, cha: 1 },
      dr: [{ amount: 5, bypass: "slashing" }],
      bonusFeats: "Toughness",
      specialQualities: "DR 5/slashing, Single Actions Only (Ex), undead traits. Doubles racial HD (max 20 HD).",
      description:
        "<p><strong>Zombie</strong> is an acquired template that can be added to any corporeal creature (other than an undead) with 10 or fewer Hit Dice.</p>" +
        "<ul>" +
        "<li><strong>Size and Type:</strong> Type changes to undead.</li>" +
        "<li><strong>Hit Dice:</strong> Drop class HD (min 1 HD), change to d12s, and <strong>double</strong> the number of Hit Dice (max 20 HD). BAB becomes 1/2 HD; saves: Fort +1/3 HD, Ref +1/3 HD, Will +1/2 HD + 2.</li>" +
        "<li><strong>AC:</strong> Natural armor improves/sets by size: Tiny or smaller +0, Small +1, Medium +2, Large +3, Huge +4, Gargantuan +7, Colossal +11 (defaults to +2 Medium).</li>" +
        "<li><strong>Attacks:</strong> Retains natural weapons and gains a slam attack (Medium: 1d6).</li>" +
        "<li><strong>Special Qualities:</strong> DR 5/slashing, single actions only (only a move or standard action each round), undead traits.</li>" +
        "<li><strong>Abilities:</strong> Str +2, Dex -2, Con —, Int —, Wis 10, Cha 1.</li>" +
        "<li><strong>Feats:</strong> Loses all feats and gains Toughness. <strong>Skills:</strong> None.</li>" +
        "<li><strong>Alignment:</strong> Always neutral evil.</li>" +
        "</ul>",
    },
  },
  {
    name: "Phrenic Creature",
    img: "icons/svg/eye.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "inherited",
      namePrefix: "Phrenic ",
      crAdjustment: "+1 (≤5 HD), +2 (6–10 HD), +3 (11+ HD)",
      levelAdjustment: "+2",
      levelAdjustmentDelta: 2,
      creatureSubtype: "Psionic",
      abilities: { wis: 2, cha: 4 },
      srFormula: "HD + 10",
      srHdBonus: 10,
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 5, value: 1 },
          { minHd: 6, maxHd: 10, value: 2 },
          { minHd: 11, value: 3 },
        ],
      },
      specialQualities: "Psi-like abilities by HD (manifester level = HD), 1 bonus power point, power resistance HD + 10.",
      description:
        "<p><strong>Phrenic</strong> is an inherited template for any creature that is not mindless and does not already have the psionic subtype.</p><ul>" +
        "<li><strong>Size and Type:</strong> Gains the psionic subtype. An animal becomes a magical beast (augmented animal).</li>" +
        "<li><strong>Psi-Like Abilities (Sp):</strong> Cumulative, manifester level equals HD, save DCs are Charisma-based. 1–2 HD: 3/day defensive precognition, 1/day force screen. 3–4: 3/day empty mind, mind thrust. 5–6: 1/day body adjustment, brain lock. 7–8: 1/day aversion, psionic blast. 9–10: 3/day intellect fortress, 1/day psychic crush. 11–12: 1/day psionic dominate. 13–14: 1/day energy current, tower of iron will. 15–16: 3/day psionic teleport. 17–18: 1/day fission. 19–20: 1/day ultrablast.</li>" +
        "<li><strong>Special Qualities:</strong> 1 bonus power point; power resistance equal to HD + 10.</li>" +
        "<li><strong>Abilities:</strong> Int +2 (if Int is 3 or more), Wis +2, Cha +4.</li>" +
        "<li><strong>Feats:</strong> May take psionic feats.</li>" +
        "<li><strong>CR:</strong> Up to 5 HD +1; 6–10 HD +2; 11+ HD +3. <strong>Level Adjustment:</strong> +2.</li></ul>",
    },
  },
  {
    name: "Pseudonatural Creature",
    img: "icons/svg/tentacles.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "either",
      namePrefix: "Pseudonatural ",
      crAdjustment: "+16 (≤6 HD), +13 (7–15 HD), +10 (16+ HD)",
      levelAdjustment: "—",
      creatureType: "Outsider",
      creatureSubtype: "Extraplanar",
      naturalArmor: 35,
      abilities: { str: 22, dex: 10, con: 10, wis: 10 },
      minAbilities: { int: 3 },
      srFormula: "HD × 5",
      hdScaling: {
        crByHd: [
          { minHd: 1, maxHd: 6, value: 16 },
          { minHd: 7, maxHd: 15, value: 13 },
          { minHd: 16, value: 10 },
        ],
      },
      specialAbilities: [
        { name: "Constant Insight", description: "<p>+15 insight bonus on all attack rolls. Ignores the miss chance from concealment.</p>" },
        { name: "Improved Grab", description: "<p>On a tentacle hit against a smaller opponent, deals normal damage and may start a grapple as a free action.</p>" },
        { name: "Rotting Constriction", description: "<p>Each successful grapple check after establishing a hold drains 2d4 Constitution and restores 10 hit points to this creature.</p>" },
        { name: "Alternate Form", toggleable: true, modifiers: { ac: 1 }, description: "<p>At will, as a standard action, take the form of a tentacled mass. Other creatures take a -1 morale penalty on attacks against it, shown here as +1 AC while active.</p>" },
      ],
      specialQualities: "Maximum HP, doubled speed, +15 insight on attacks, extra tentacle rakes, improved grab, rotting constriction, spell-like abilities (CL 20), acid and electricity resistance, DR/epic, SR HD × 5.",
      description:
        "<p><strong>Pseudonatural</strong> is an epic template for any corporeal creature.</p><ul>" +
        "<li><strong>Size and Type:</strong> Becomes an outsider (extraplanar). Base attack, saves, and skill points are not recalculated.</li>" +
        "<li><strong>Hit Dice:</strong> Always maximum hit points. <strong>Speed:</strong> Doubled for all modes.</li>" +
        "<li><strong>AC:</strong> Natural armor improves by 35.</li>" +
        "<li><strong>Attacks:</strong> Tentacle rakes deal 2d8 + Str at the best attack bonus. Gains one extra rake at 1–3 HD and one more for every 4 HD.</li>" +
        "<li><strong>Special Attacks:</strong> Constant insight (+15 on attacks, ignores concealment), improved grab, rotting constriction (2d4 Con drain, heals 10). Spell-like abilities at will: blur, dimension door, shield, unhallow (caster level 20th).</li>" +
        "<li><strong>Special Qualities:</strong> Acid and electricity resistance 15, plus 5 per 4 HD. DR 5/epic (1–7 HD), 10/epic (8–15 HD), 15/epic (16+ HD). SR equals HD × 5. Natural weapons count as epic. Alternate form at will.</li>" +
        "<li><strong>Abilities:</strong> Str +22, Dex +10, Con +10, Wis +10, Int at least 3.</li>" +
        "<li><strong>CR:</strong> Up to 6 HD +16; 7–15 HD +13; 16+ HD +10.</li></ul>",
    },
  },
  {
    name: "Paragon Creature",
    img: "icons/svg/aura.svg",
    system: {
      source: "SRD 3.5",
      templateKind: "either",
      namePrefix: "Paragon ",
      crAdjustment: "+15",
      crDelta: 15,
      levelAdjustment: "—",
      naturalArmor: 5,
      naturalArmorMode: "min",
      abilities: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 15 },
      saves: { fort: 10, ref: 10, will: 10 },
      srFormula: "CR + 25",
      dr: [{ amount: 10, bypass: "epic" }],
      energy: { resist: { fire: 10, cold: 10 } },
      bonusFeats: "One bonus feat",
      specialQualities: "Maximum HP + 12 per HD, tripled speed, +12 insight and +12 luck AC, +25 luck on attacks, +20 luck on damage, +13 on special attack DCs, +15 caster level, fast healing 20, DR 10/epic, SR CR + 25.",
      description:
        "<p><strong>Paragon</strong> is an epic template for any creature. Its type is unchanged.</p><ul>" +
        "<li><strong>Hit Dice:</strong> Maximum hit points plus 12 per HD. <strong>Speed:</strong> Tripled for all modes.</li>" +
        "<li><strong>AC:</strong> Insight 12, luck 12, and natural armor of at least 5.</li>" +
        "<li><strong>Attacks:</strong> Luck 25 on all attack rolls and luck 20 on damage with melee and thrown attacks.</li>" +
        "<li><strong>Special Attacks:</strong> Insight 13 on special attack DCs. Existing spell-like abilities gain 15 caster levels. 3/day greater dispel magic, haste, see invisibility (caster level 15th).</li>" +
        "<li><strong>Special Qualities:</strong> Fire and cold resistance 10, DR 10/epic, SR equal to CR + 25, fast healing 20. Natural weapons count as epic.</li>" +
        "<li><strong>Saves:</strong> Insight 10 on all saves. <strong>Abilities:</strong> All scores +15.</li>" +
        "<li><strong>Skills:</strong> Competence 10 on all skill checks. <strong>Feats:</strong> One bonus feat.</li>" +
        "<li><strong>CR:</strong> +15.</li></ul>",
    },
  },
];
