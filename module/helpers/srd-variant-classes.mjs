/**
 * Unearthed Arcana (3.5e SRD / OGL) Variant Character Classes for `packs/srd-classes`.
 *
 * Used by `packLocal.js` to populate `cts-dnd-35.srd-classes` and by companion
 * modules (e.g. `cts-dnd-35-local-hl`) to deduplicate SRD entries.
 */

export const SRD_VARIANT_CLASSES = Object.freeze([
  {
    name: "Cloistered Cleric",
    variantOf: "Cleric",
    startingGold: "4d4*10",
    hitDie: "d6",
    bab: "low",
    saves: { fort: "high", ref: "low", will: "high" },
    skillRanksPerLevel: 6,
    classSkills: [
      "Concentration", "Craft", "Decipher Script", "Diplomacy", "Heal",
      "Knowledge (All Skills)", "Profession", "Speak Language", "Spellcraft",
    ],
    alignment: "Within one step of deity's alignment",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Cleric",
      domainSlots: 3,
      inheritProgressionFrom: "Cleric",
      customSpells: [
        { name: "Message", level: 0 },
        { name: "Erase", level: 1 },
        { name: "Identify", level: 1 },
        { name: "Unseen Servant", level: 1 },
        { name: "Fox's Cunning", level: 2 },
        { name: "Illusory Script", level: 3 },
        { name: "Secret Page", level: 3 },
        { name: "Tongues", level: 3 },
        { name: "Detect Scrying", level: 4 },
        { name: "Analyze Dweomer", level: 6 },
        { name: "Sequester", level: 7 },
        { name: "Vision", level: 7 },
        { name: "Foresight", level: 9 },
      ],
    },
    featuresByLevel: {
      1: ["Aura", "Domains (2 + Knowledge)", "Lore", "Spontaneous Casting", "Turn or Rebuke Undead"],
    },
    description: `<h2>Cloistered Cleric (Variant Class)</h2>
<p><em>Variant of Cleric — Unearthed Arcana (3.5e SRD).</em></p>
<p>The cloistered cleric spends more time than other clerics in study and prayer and less in martial training.</p>
<ul>
  <li><strong>Hit Die:</strong> d6 (instead of d8).</li>
  <li><strong>BAB:</strong> Poor (as wizard).</li>
  <li><strong>Skill Points:</strong> 6 + Int modifier per level.</li>
  <li><strong>Class Skills:</strong> Adds Decipher Script, Speak Language, and all Knowledge skills.</li>
  <li><strong>Proficiencies:</strong> Simple weapons and light armor only (no shields).</li>
  <li><strong>Lore:</strong> Identical to bardic knowledge, using cloistered cleric level + Int modifier.</li>
  <li><strong>Deity, Domains, and Domain Spells:</strong> Gains the <strong>Knowledge</strong> domain in addition to any two other domains selected (total 3 domains).</li>
  <li><strong>Spell List:</strong> Adds <em>message</em> (0), <em>erase</em>, <em>identify</em>, <em>unseen servant</em> (1st), <em>fox's cunning</em> (2nd), <em>illusory script</em>, <em>secret page</em>, <em>tongues</em> (3rd), <em>detect scrying</em> (4th), <em>analyze dweomer</em> (6th), <em>sequester</em>, <em>vision</em> (7th), and <em>foresight</em> (9th).</li>
</ul>`,
  },
  {
    name: "Paladin of Freedom",
    variantOf: "Paladin",
    startingGold: "6d4*10",
    hitDie: "d10",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Bluff", "Concentration", "Craft", "Handle Animal", "Heal",
      "Knowledge (Nobility and Royalty)", "Knowledge (Religion)", "Profession", "Ride", "Sense Motive",
    ],
    alignment: "Chaotic Good",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Paladin",
      inheritProgressionFrom: "Paladin",
    },
    featuresByLevel: {
      1: ["Aura of Good", "Detect Evil", "Smite Evil 1/day"],
      2: ["Divine Grace", "Lay on Hands"],
      3: ["Aura of Resolve", "Divine Health"],
      4: ["Turn Undead"],
      5: ["Smite Evil 2/day", "Special Mount"],
      6: ["Remove Disease 1/week"],
      9: ["Remove Disease 2/week"],
      10: ["Smite Evil 3/day"],
      12: ["Remove Disease 3/week"],
      15: ["Remove Disease 4/week", "Smite Evil 4/day"],
      18: ["Remove Disease 5/week"],
      20: ["Smite Evil 5/day"],
    },
    description: `<h2>Paladin of Freedom (Variant Class)</h2>
<p><em>Variant of Paladin — Unearthed Arcana (3.5e SRD).</em></p>
<p>A chaotic good champion of liberty and personal freedom.</p>
<ul>
  <li><strong>Alignment:</strong> Chaotic Good.</li>
  <li><strong>Class Skills:</strong> Replaces Diplomacy with Bluff.</li>
  <li><strong>Aura of Resolve (Su):</strong> At 3rd level, immune to compulsion effects; allies within 10 ft. gain +4 morale bonus on saves against compulsion effects (replaces Aura of Courage).</li>
  <li><strong>Spell List:</strong> Replaces lawful spells with chaotic equivalents (e.g. <em>protection from law</em>, <em>magic circle against law</em>, <em>dispel law</em>, <em>break enchantment</em>).</li>
</ul>`,
  },
  {
    name: "Paladin of Slaughter",
    variantOf: "Paladin",
    startingGold: "6d4*10",
    hitDie: "d10",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Concentration", "Craft", "Handle Animal", "Intimidate",
      "Knowledge (Nobility and Royalty)", "Knowledge (Religion)", "Profession", "Ride", "Sense Motive",
    ],
    alignment: "Chaotic Evil",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Paladin",
      inheritProgressionFrom: "Paladin",
    },
    featuresByLevel: {
      1: ["Aura of Evil", "Detect Good", "Smite Good 1/day"],
      2: ["Divine Grace", "Deadly Touch"],
      3: ["Debilitating Aura", "Divine Health"],
      4: ["Rebuke Undead"],
      5: ["Smite Good 2/day", "Special Mount"],
      6: ["Cause Disease 1/week"],
      9: ["Cause Disease 2/week"],
      10: ["Smite Good 3/day"],
      12: ["Cause Disease 3/week"],
      15: ["Cause Disease 4/week", "Smite Good 4/day"],
      18: ["Cause Disease 5/week"],
      20: ["Smite Good 5/day"],
    },
    description: `<h2>Paladin of Slaughter (Variant Class)</h2>
<p><em>Variant of Paladin — Unearthed Arcana (3.5e SRD).</em></p>
<p>A chaotic evil avatar of wanton destruction and cruelty.</p>
<ul>
  <li><strong>Alignment:</strong> Chaotic Evil.</li>
  <li><strong>Class Skills:</strong> Replaces Diplomacy with Intimidate (loses Heal).</li>
  <li><strong>Features:</strong> Aura of Evil, Detect Good, Smite Good, Deadly Touch (deals damage instead of healing), Debilitating Aura (−1 AC to enemies within 10 ft.), Rebuke Undead, Cause Disease.</li>
</ul>`,
  },
  {
    name: "Paladin of Tyranny",
    variantOf: "Paladin",
    startingGold: "6d4*10",
    hitDie: "d10",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Concentration", "Craft", "Diplomacy", "Handle Animal", "Intimidate",
      "Knowledge (Nobility and Royalty)", "Knowledge (Religion)", "Profession", "Ride", "Sense Motive",
    ],
    alignment: "Lawful Evil",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Paladin",
      inheritProgressionFrom: "Paladin",
    },
    featuresByLevel: {
      1: ["Aura of Evil", "Detect Good", "Smite Good 1/day"],
      2: ["Divine Grace", "Deadly Touch"],
      3: ["Aura of Despair", "Divine Health"],
      4: ["Rebuke Undead"],
      5: ["Smite Good 2/day", "Special Mount"],
      6: ["Cause Disease 1/week"],
      9: ["Cause Disease 2/week"],
      10: ["Smite Good 3/day"],
      12: ["Cause Disease 3/week"],
      15: ["Cause Disease 4/week", "Smite Good 4/day"],
      18: ["Cause Disease 5/week"],
      20: ["Smite Good 5/day"],
    },
    description: `<h2>Paladin of Tyranny (Variant Class)</h2>
<p><em>Variant of Paladin — Unearthed Arcana (3.5e SRD).</em></p>
<p>A lawful evil oppressor who enforces iron-fisted dominion.</p>
<ul>
  <li><strong>Alignment:</strong> Lawful Evil.</li>
  <li><strong>Features:</strong> Aura of Evil, Detect Good, Smite Good, Deadly Touch, Aura of Despair (−2 penalty on saving throws to enemies within 10 ft.), Rebuke Undead, Cause Disease.</li>
</ul>`,
  },
  {
    name: "Urban Ranger",
    variantOf: "Ranger",
    startingGold: "6d4*10",
    hitDie: "d8",
    bab: "high",
    saves: { fort: "high", ref: "high", will: "low" },
    skillRanksPerLevel: 6,
    classSkills: [
      "Climb", "Concentration", "Craft", "Gather Information", "Handle Animal", "Heal", "Hide",
      "Jump", "Knowledge (Dungeoneering)", "Knowledge (Geography)", "Knowledge (Local)",
      "Listen", "Move Silently", "Profession", "Ride", "Search", "Sense Motive", "Spot", "Swim", "Use Rope",
    ],
    alignment: "Any",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Ranger",
      inheritProgressionFrom: "Ranger",
    },
    featuresByLevel: {
      1: ["1st Favored Enemy", "Urban Tracking", "Wild Empathy (urban)"],
      2: ["Combat Style"],
      3: ["Endurance"],
      4: ["Animal Companion (urban)"],
      5: ["2nd Favored Enemy"],
      6: ["Improved Combat Style"],
      8: ["Swift Tracker"],
      9: ["Evasion"],
      10: ["3rd Favored Enemy"],
      11: ["Combat Style Mastery"],
      13: ["Camouflage (urban)"],
      15: ["4th Favored Enemy"],
      17: ["Hide in Plain Sight (urban)"],
      20: ["5th Favored Enemy"],
    },
    description: `<h2>Urban Ranger (Variant Class)</h2>
<p><em>Variant of Ranger — Unearthed Arcana (3.5e SRD).</em></p>
<p>A tracker and hunter adapted to city streets, alleys, and rooftops.</p>
<ul>
  <li><strong>Class Skills:</strong> Replaces Knowledge (nature) and Survival with Gather Information, Knowledge (local), and Sense Motive.</li>
  <li><strong>Urban Tracking:</strong> Replaces Track at 1st level; uses Gather Information to locate individuals.</li>
  <li><strong>No Woodland Stride:</strong> Loses woodland stride; Animal Companion, Camouflage, and Hide in Plain Sight function in urban environments.</li>
</ul>`,
  },
  {
    name: "Battle Sorcerer",
    variantOf: "Sorcerer",
    startingGold: "3d4*10",
    hitDie: "d8",
    bab: "med",
    saves: { fort: "low", ref: "low", will: "high" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Bluff", "Concentration", "Craft", "Intimidate", "Knowledge (Arcana)", "Profession", "Spellcraft",
    ],
    alignment: "Any",
    spellcasting: {
      type: "arcane",
      ability: "cha",
      spellLists: "Sorcerer/Wizard",
      inheritProgressionFrom: "Sorcerer",
      spellSlotDelta: -1,
    },
    featuresByLevel: {
      1: ["Armored Mage (Light)", "Martial Weapon Proficiency (1 chosen)", "Summon Familiar"],
    },
    description: `<h2>Battle Sorcerer (Variant Class)</h2>
<p><em>Variant of Sorcerer — Unearthed Arcana (3.5e SRD).</em></p>
<p>A sorcerer who combines martial durability with innate arcane power.</p>
<ul>
  <li><strong>Hit Die:</strong> d8 (instead of d4).</li>
  <li><strong>BAB:</strong> Medium (as cleric).</li>
  <li><strong>Class Skills:</strong> Adds Intimidate.</li>
  <li><strong>Proficiencies:</strong> Proficient with light armor and one light or one-handed martial weapon. Can cast battle sorcerer spells in light armor with no arcane spell failure chance.</li>
  <li><strong>Spellcasting:</strong> Casts 1 fewer spell per day of each spell level than a standard sorcerer (minimum 0; if 0, gains only bonus spells from high Charisma). Knows 1 fewer spell of each level (minimum 1).</li>
</ul>`,
  },
  {
    name: "Bardic Sage",
    variantOf: "Bard",
    startingGold: "4d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "low", ref: "low", will: "high" },
    skillRanksPerLevel: 6,
    classSkills: [
      "Appraise", "Balance", "Bluff", "Climb", "Concentration", "Craft", "Decipher Script",
      "Diplomacy", "Disguise", "Escape Artist", "Gather Information", "Hide", "Jump",
      "Knowledge (All Skills)", "Listen", "Move Silently", "Perform", "Profession",
      "Sense Motive", "Sleight of Hand", "Speak Language", "Spellcraft", "Swim", "Tumble", "Use Magic Device",
    ],
    alignment: "Any nonlawful",
    spellcasting: {
      type: "arcane",
      ability: "int",
      spellLists: "Bard",
      inheritProgressionFrom: "Bard",
    },
    featuresByLevel: {
      1: ["Bardic Knowledge (+2)", "Bardic Music", "Countersong", "Fascinate", "Inspire Courage +1"],
      3: ["Inspire Competence"],
      6: ["Suggestion"],
      8: ["Inspire Courage +2"],
      9: ["Inspire Greatness"],
      12: ["Song of Freedom"],
      14: ["Inspire Courage +3"],
      15: ["Inspire Heroics"],
      18: ["Mass Suggestion"],
      20: ["Inspire Courage +4"],
    },
    description: `<h2>Bardic Sage (Variant Class)</h2>
<p><em>Variant of Bard — Unearthed Arcana (3.5e SRD).</em></p>
<p>A scholarly bard who emphasizes lore and divination over agility.</p>
<ul>
  <li><strong>Saves:</strong> Poor Reflex save (Will remains good).</li>
  <li><strong>Bardic Knowledge:</strong> Gains a +2 bonus on all bardic knowledge checks.</li>
  <li><strong>Spellcasting:</strong> Uses Intelligence to determine highest spell level known (bonus spells and DCs still use Charisma). Adds 1 extra spell known of each level from the divination school.</li>
</ul>`,
  },
  {
    name: "Divine Bard",
    variantOf: "Bard",
    startingGold: "4d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "low", ref: "high", will: "high" },
    skillRanksPerLevel: 6,
    classSkills: [
      "Appraise", "Balance", "Bluff", "Climb", "Concentration", "Craft", "Decipher Script",
      "Diplomacy", "Disguise", "Escape Artist", "Gather Information", "Hide", "Jump",
      "Knowledge (All Skills)", "Listen", "Move Silently", "Perform", "Profession",
      "Sense Motive", "Sleight of Hand", "Speak Language", "Spellcraft", "Swim", "Tumble", "Use Magic Device",
    ],
    alignment: "Any nonlawful",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Bard",
      inheritProgressionFrom: "Bard",
    },
    featuresByLevel: {
      1: ["Bardic Knowledge", "Bardic Music", "Countersong", "Fascinate", "Inspire Courage +1"],
      3: ["Inspire Competence"],
      6: ["Suggestion"],
      8: ["Inspire Courage +2"],
      9: ["Inspire Greatness"],
      12: ["Song of Freedom"],
      14: ["Inspire Courage +3"],
      15: ["Inspire Heroics"],
      18: ["Mass Suggestion"],
      20: ["Inspire Courage +4"],
    },
    description: `<h2>Divine Bard (Variant Class)</h2>
<p><em>Variant of Bard — Unearthed Arcana (3.5e SRD).</em></p>
<p>A bard whose spells are divine rather than arcane, drawing inspiration from sacred song.</p>
<ul>
  <li><strong>Spellcasting:</strong> Casts divine spells (no arcane spell failure from armor). Uses Wisdom to determine highest spell level known (bonus spells and DCs use Charisma).</li>
  <li><strong>Spell List:</strong> Adds divine protection and restoration spells (<em>create water</em>, <em>detect poison</em>, <em>protection from chaos/evil/good/law</em>, <em>consecrate/desecrate</em>, <em>prayer</em>, <em>divination</em>, <em>commune</em>, <em>hallow/unhallow</em>, etc.).</li>
</ul>`,
  },
  {
    name: "Savage Bard",
    variantOf: "Bard",
    startingGold: "4d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "high", ref: "low", will: "high" },
    skillRanksPerLevel: 6,
    classSkills: [
      "Appraise", "Balance", "Bluff", "Climb", "Concentration", "Craft",
      "Diplomacy", "Disguise", "Escape Artist", "Gather Information", "Hide", "Intimidate", "Jump",
      "Knowledge (All Skills)", "Listen", "Move Silently", "Perform", "Profession",
      "Sense Motive", "Sleight of Hand", "Spellcraft", "Survival", "Swim", "Tumble", "Use Magic Device",
    ],
    alignment: "Any nonlawful",
    spellcasting: {
      type: "arcane",
      ability: "cha",
      spellLists: "Bard",
      inheritProgressionFrom: "Bard",
    },
    featuresByLevel: {
      1: ["Illiteracy", "Bardic Knowledge", "Bardic Music", "Countersong", "Fascinate", "Inspire Courage +1"],
      3: ["Inspire Competence"],
      6: ["Suggestion"],
      8: ["Inspire Courage +2"],
      9: ["Inspire Greatness"],
      12: ["Song of Freedom"],
      14: ["Inspire Courage +3"],
      15: ["Inspire Heroics"],
      18: ["Mass Suggestion"],
      20: ["Inspire Courage +4"],
    },
    description: `<h2>Savage Bard (Variant Class)</h2>
<p><em>Variant of Bard — Unearthed Arcana (3.5e SRD).</em></p>
<p>A skald or tribal storyteller from the untamed wilds.</p>
<ul>
  <li><strong>Saves:</strong> Good Fortitude and Will saves (poor Reflex).</li>
  <li><strong>Class Skills:</strong> Replaces Decipher Script and Speak Language with Intimidate and Survival.</li>
  <li><strong>Illiteracy:</strong> Begins play illiterate (as barbarian).</li>
  <li><strong>Spell List:</strong> Gains primal spells like <em>summon nature's ally</em>, <em>bull's strength</em>, <em>endure elements</em>, <em>commune with nature</em>, and <em>reincarnate</em> in place of urban/scholarly spells.</li>
</ul>`,
  },
  {
    name: "Thug",
    variantOf: "Fighter",
    startingGold: "6d4*10",
    hitDie: "d10",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 4,
    classSkills: [
      "Bluff", "Climb", "Craft", "Gather Information", "Handle Animal", "Intimidate",
      "Jump", "Knowledge (Local)", "Ride", "Sleight of Hand", "Swim",
    ],
    alignment: "Any",
    spellcasting: { type: "none", ability: "" },
    featuresByLevel: {
      2: ["Bonus Feat"],
      4: ["Bonus Feat"],
      6: ["Bonus Feat"],
      8: ["Bonus Feat"],
      10: ["Bonus Feat"],
      12: ["Bonus Feat"],
      14: ["Bonus Feat"],
      16: ["Bonus Feat"],
      18: ["Bonus Feat"],
      20: ["Bonus Feat"],
    },
    description: `<h2>Thug (Variant Class)</h2>
<p><em>Variant of Fighter — Unearthed Arcana (3.5e SRD).</em></p>
<p>A street-smart fighter who trades heavy armor and 1st-level feat training for broader skills.</p>
<ul>
  <li><strong>Skill Points:</strong> 4 + Int modifier per level (instead of 2).</li>
  <li><strong>Class Skills:</strong> Adds Bluff, Gather Information, Knowledge (local), and Sleight of Hand.</li>
  <li><strong>Proficiencies:</strong> Light armor only (no medium/heavy armor or shields).</li>
  <li><strong>Bonus Feats:</strong> Loses the 1st-level fighter bonus feat (still gains bonus feats at 2nd level and every even level thereafter).</li>
</ul>`,
  },
  {
    name: "Martial Rogue",
    variantOf: "Rogue",
    startingGold: "5d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "low", ref: "high", will: "low" },
    skillRanksPerLevel: 8,
    classSkills: [
      "Appraise", "Balance", "Bluff", "Climb", "Craft", "Decipher Script", "Diplomacy",
      "Disable Device", "Disguise", "Escape Artist", "Forgery", "Gather Information",
      "Hide", "Intimidate", "Jump", "Knowledge (Local)", "Listen", "Move Silently",
      "Open Lock", "Perform", "Profession", "Search", "Sense Motive", "Sleight of Hand",
      "Spot", "Swim", "Tumble", "Use Magic Device", "Use Rope",
    ],
    alignment: "Any",
    spellcasting: { type: "none", ability: "" },
    featuresByLevel: {
      1: ["Bonus Feat", "Trapfinding"],
      2: ["Bonus Feat", "Evasion"],
      3: ["Trap Sense +1"],
      4: ["Bonus Feat", "Uncanny Dodge"],
      6: ["Bonus Feat", "Trap Sense +2"],
      8: ["Bonus Feat", "Improved Uncanny Dodge"],
      9: ["Trap Sense +3"],
      10: ["Bonus Feat", "Special Ability"],
      12: ["Bonus Feat", "Trap Sense +4"],
      13: ["Special Ability"],
      14: ["Bonus Feat"],
      15: ["Trap Sense +5"],
      16: ["Bonus Feat", "Special Ability"],
      18: ["Bonus Feat", "Trap Sense +6"],
      19: ["Special Ability"],
      20: ["Bonus Feat"],
    },
    description: `<h2>Martial Rogue (Variant Class)</h2>
<p><em>Variant of Rogue — Unearthed Arcana (3.5e SRD).</em></p>
<p>A rogue who trades sneak attack for martial combat feats.</p>
<ul>
  <li><strong>Bonus Feats:</strong> Gains bonus feats (from the fighter bonus feat list) at 1st level, 2nd level, and every even-numbered level thereafter.</li>
  <li><strong>No Sneak Attack:</strong> Loses the sneak attack class feature.</li>
</ul>`,
  },
  {
    name: "Wilderness Rogue",
    variantOf: "Rogue",
    startingGold: "5d4*10",
    hitDie: "d6",
    bab: "med",
    saves: { fort: "low", ref: "high", will: "low" },
    skillRanksPerLevel: 8,
    classSkills: [
      "Balance", "Bluff", "Climb", "Craft", "Disable Device", "Disguise", "Escape Artist",
      "Handle Animal", "Hide", "Intimidate", "Jump", "Knowledge (Geography)", "Knowledge (Nature)",
      "Listen", "Move Silently", "Open Lock", "Perform", "Profession", "Ride", "Search",
      "Sense Motive", "Sleight of Hand", "Spot", "Survival", "Swim", "Tumble", "Use Magic Device", "Use Rope",
    ],
    alignment: "Any",
    spellcasting: { type: "none", ability: "" },
    featuresByLevel: {
      1: ["Sneak Attack +1d6", "Trapfinding"],
      2: ["Evasion"],
      3: ["Sneak Attack +2d6", "Trap Sense +1"],
      4: ["Uncanny Dodge"],
      5: ["Sneak Attack +3d6"],
      6: ["Trap Sense +2"],
      7: ["Sneak Attack +4d6"],
      8: ["Improved Uncanny Dodge"],
      9: ["Sneak Attack +5d6", "Trap Sense +3"],
      10: ["Special Ability"],
      11: ["Sneak Attack +6d6"],
      12: ["Trap Sense +4"],
      13: ["Sneak Attack +7d6", "Special Ability"],
      15: ["Sneak Attack +8d6", "Trap Sense +5"],
      16: ["Special Ability"],
      17: ["Sneak Attack +9d6"],
      18: ["Trap Sense +6"],
      19: ["Sneak Attack +10d6", "Special Ability"],
    },
    description: `<h2>Wilderness Rogue (Variant Class)</h2>
<p><em>Variant of Rogue — Unearthed Arcana (3.5e SRD).</em></p>
<p>A scout and woodsman rogue who excels outside civilization.</p>
<ul>
  <li><strong>Class Skills:</strong> Replaces Appraise, Decipher Script, Diplomacy, Forgery, and Gather Information with Handle Animal, Knowledge (geography), Knowledge (nature), Ride, and Survival.</li>
  <li><strong>Special Abilities:</strong> May select Woodland Stride, Camouflage, and Hide in Plain Sight in place of standard rogue special abilities.</li>
</ul>`,
  },
  {
    name: "Martial Wizard",
    variantOf: "Wizard",
    startingGold: "3d4*10",
    hitDie: "d4",
    bab: "low",
    saves: { fort: "low", ref: "low", will: "high" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Concentration", "Craft", "Decipher Script", "Knowledge (All Skills)", "Profession", "Spellcraft",
    ],
    alignment: "Any",
    spellcasting: {
      type: "arcane",
      ability: "int",
      spellLists: "Sorcerer/Wizard",
      inheritProgressionFrom: "Wizard",
    },
    featuresByLevel: {
      1: ["Summon Familiar", "Bonus Feat"],
      5: ["Bonus Feat"],
      10: ["Bonus Feat"],
      15: ["Bonus Feat"],
      20: ["Bonus Feat"],
    },
    description: `<h2>Martial Wizard (Variant Class)</h2>
<p><em>Variant of Wizard — Unearthed Arcana (3.5e SRD).</em></p>
<p>A wizard who focuses bonus feat training on martial prowess instead of metamagic and item creation.</p>
<ul>
  <li><strong>Bonus Feats:</strong> Gains a fighter bonus feat at 1st, 5th, 10th, 15th, and 20th level (replaces Scribe Scroll and standard wizard bonus feats).</li>
</ul>`,
  },
  {
    name: "Domain Wizard",
    variantOf: "Wizard",
    startingGold: "3d4*10",
    hitDie: "d4",
    bab: "low",
    saves: { fort: "low", ref: "low", will: "high" },
    skillRanksPerLevel: 2,
    classSkills: [
      "Concentration", "Craft", "Decipher Script", "Knowledge (All Skills)", "Profession", "Spellcraft",
    ],
    alignment: "Any",
    spellcasting: {
      type: "arcane",
      ability: "int",
      spellLists: "Sorcerer/Wizard",
      domainSlots: 1,
      inheritProgressionFrom: "Wizard",
    },
    featuresByLevel: {
      1: ["Summon Familiar", "Scribe Scroll", "Arcane Domain"],
      5: ["Bonus Feat"],
      10: ["Bonus Feat"],
      15: ["Bonus Feat"],
      20: ["Bonus Feat"],
    },
    description: `<h2>Domain Wizard (Variant Class)</h2>
<p><em>Variant of Wizard — Unearthed Arcana (3.5e SRD).</em></p>
<p>A wizard who selects an arcane domain rather than specializing in a school of magic.</p>
<ul>
  <li><strong>Arcane Domain:</strong> Cannot specialize in a school of magic. Chooses one arcane domain (Abjuration, Antimagic, Battle, Cold, Conjuration, Divination, Enchantment, Evocation, Fire, Illusion, Necromancy, Storm, or Transmutation), gaining its spell automatically at each spell level and 1 bonus slot per spell level to prepare that domain spell, cast at +1 caster level.</li>
</ul>`,
  },
  {
    name: "Totem Barbarian",
    variantOf: "Barbarian",
    startingGold: "4d4*10",
    hitDie: "d12",
    bab: "high",
    saves: { fort: "high", ref: "low", will: "low" },
    skillRanksPerLevel: 4,
    classSkills: [
      "Climb", "Craft", "Handle Animal", "Intimidate", "Jump", "Listen", "Ride", "Survival", "Swim",
    ],
    alignment: "Any nonlawful",
    spellcasting: { type: "none", ability: "" },
    featuresByLevel: {
      1: ["Illiteracy", "Rage 1/day", "Totem Feature (1st)"],
      2: ["Totem Feature (2nd)"],
      3: ["Totem Feature (3rd)"],
      4: ["Rage 2/day"],
      5: ["Totem Feature (5th)"],
      7: ["Damage Reduction 1/—"],
      8: ["Rage 3/day"],
      10: ["Damage Reduction 2/—"],
      11: ["Greater Rage"],
      12: ["Rage 4/day"],
      13: ["Damage Reduction 3/—"],
      14: ["Indomitable Will"],
      16: ["Damage Reduction 4/—", "Rage 5/day"],
      17: ["Tireless Rage"],
      19: ["Damage Reduction 5/—"],
      20: ["Mighty Rage", "Rage 6/day"],
    },
    description: `<h2>Totem Barbarian (Variant Class)</h2>
<p><em>Variant of Barbarian — Unearthed Arcana (3.5e SRD).</em></p>
<p>A barbarian dedicated to a specific animal totem (Ape, Bear, Boar, Dragon, Eagle, Horse, Jaguar, Lion, Serpent, or Wolf), trading Fast Movement, Uncanny Dodge, Trap Sense, and Improved Uncanny Dodge for totem-specific abilities at 1st, 2nd, 3rd, and 5th level.</p>`,
  },
  {
    name: "Druidic Avenger",
    variantOf: "Druid",
    startingGold: "2d4*10",
    hitDie: "d8",
    bab: "med",
    saves: { fort: "high", ref: "low", will: "high" },
    skillRanksPerLevel: 4,
    classSkills: [
      "Concentration", "Craft", "Handle Animal", "Heal", "Intimidate",
      "Knowledge (Nature)", "Listen", "Profession", "Ride", "Spellcraft", "Spot", "Survival", "Swim",
    ],
    alignment: "Neutral Good, Lawful Neutral, True Neutral, Chaotic Neutral, or Neutral Evil",
    spellcasting: {
      type: "divine",
      ability: "wis",
      spellLists: "Druid",
      inheritProgressionFrom: "Druid",
    },
    featuresByLevel: {
      1: ["Fast Movement", "Nature Sense", "Rage 1/day", "Wild Empathy"],
      2: ["Woodland Stride"],
      3: ["Trackless Step"],
      4: ["Resist Nature's Lure"],
      5: ["Wild Shape (1/day)"],
      6: ["Rage 2/day", "Wild Shape (2/day)"],
      7: ["Wild Shape (3/day)"],
      8: ["Wild Shape (Large)"],
      9: ["Venom Immunity"],
      10: ["Wild Shape (4/day)"],
      11: ["Rage 3/day", "Wild Shape (Tiny)"],
      12: ["Wild Shape (plant)"],
      13: ["A Thousand Faces"],
      14: ["Wild Shape (5/day)"],
      15: ["Timeless Body", "Wild Shape (Huge)"],
      16: ["Rage 4/day", "Wild Shape (elemental 1/day)"],
      17: ["Tireless Rage"],
      18: ["Wild Shape (6/day, elemental 2/day)"],
      20: ["Wild Shape (elemental 3/day, Huge elemental)"],
    },
    description: `<h2>Druidic Avenger (Variant Class)</h2>
<p><em>Variant of Druid — Unearthed Arcana (3.5e SRD).</em></p>
<p>A fierce defender of nature who trades an animal companion and spontaneous casting for speed and rage.</p>
<ul>
  <li><strong>Class Skills:</strong> Replaces Diplomacy with Intimidate.</li>
  <li><strong>Fast Movement &amp; Rage:</strong> Gains barbarian fast movement (+10 ft.) and rage at 1st level (2/day at 6th, 3/day at 11th, 4/day at 16th), plus Tireless Rage at 17th.</li>
  <li><strong>Lost Features:</strong> Loses Animal Companion and Spontaneous Casting; suffers −4 penalty on Handle Animal and Wild Empathy checks.</li>
</ul>`,
  },
]);

export const SRD_VARIANT_CLASS_NAMES = Object.freeze(
  new Set(SRD_VARIANT_CLASSES.map((c) => c.name.toLowerCase()))
);

/**
 * Return true if a class choice or Item document is a variant class.
 * @param {object} cls
 * @returns {boolean}
 */
export function isVariantClass(cls) {
  if (!cls) return false;
  if (cls.system?.isVariant === true || cls.isVariant === true) return true;
  const ct = String(cls.system?.classType ?? cls.classType ?? "").toLowerCase();
  return /\bvariant\b/.test(ct);
}

const SRD_VARIANT_PARENT_BY_NAME = new Map(
  SRD_VARIANT_CLASSES.map((entry) => [entry.name.toLowerCase(), entry.variantOf])
);

/** Minimum plain-text length before a bare "X Variant" name is treated as a real subclass. */
const BARE_VARIANT_BODY_MIN = 60;

/**
 * Strip HTML from a class description for labeling checks.
 * @param {object|string|null|undefined} clsOrDescription
 * @returns {string}
 */
export function plainClassDescription(clsOrDescription) {
  const raw = typeof clsOrDescription === "string"
    ? clsOrDescription
    : (clsOrDescription?.system?.description ?? clsOrDescription?.description ?? "");
  return String(raw || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * True when the class name is exactly "{Base} Variant" with no subtitle
 * (dndtools' label for UA simple feature-swap pages).
 * @param {string} name
 * @returns {boolean}
 */
export function isBareNamedClassVariant(name) {
  const raw = String(name || "").trim();
  if (!raw || /Variant\s*:/i.test(raw)) return false;
  return /^.+\s+Variant$/i.test(raw);
}

/**
 * Incomplete import shells named like "Druid Variant" / "Fighter Variant":
 * bare title, not an SRD named variant, and no usable rules text yet.
 * These should not appear as subclasses in the wizards.
 * @param {object} cls
 * @returns {boolean}
 */
export function isIncompleteClassVariantShell(cls) {
  if (!cls || !isBareNamedClassVariant(cls.name)) return false;
  const key = String(cls.name || "").trim().toLowerCase();
  if (SRD_VARIANT_CLASS_NAMES.has(key) || SRD_VARIANT_PARENT_BY_NAME.has(key)) return false;
  return plainClassDescription(cls).length < BARE_VARIANT_BODY_MIN;
}

/**
 * Find the base class a variant belongs under.
 * Uses the stored parent, the SRD variant list, then the class name or rules text.
 * Bare "X Variant" names only nest when they have real rules text (or a subtitle).
 * @param {string} name
 * @param {string} [description]
 * @returns {string}
 */
export function inferClassVariantParent(name, description = "") {
  const known = SRD_VARIANT_PARENT_BY_NAME.get(String(name || "").trim().toLowerCase());
  if (known) return known;

  const plain = plainClassDescription(description);
  const described = plain.match(/\bvariant(?:\s+character)?\s+class\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z'\/ -]{1,40})/i)
    || plain.match(/\bvariant\s+of\s+(?:the\s+)?([A-Za-z][A-Za-z'\/ -]{1,40})/i);
  if (described) {
    const parent = described[1].replace(/\s+(class|from|in|for)\b.*$/i, "").trim();
    if (parent) return parent;
  }

  const raw = String(name || "").trim();
  const variantName = raw.match(/^(.+?)\s+Variant(?:\s*:.*)?$/i);
  if (variantName) {
    const parent = variantName[1].trim();
    if (/^sorcerer\s*\/\s*wizard$/i.test(parent)) return "Wizard";
    // dndtools often ships empty "Druid Variant" chassis; don't nest those.
    if (isBareNamedClassVariant(raw) && plain.length < BARE_VARIANT_BODY_MIN) return "";
    return parent;
  }
  const labeled = raw.match(/^.+\s+\(variant\s+([^)]+)\)$/i);
  if (labeled) return labeled[1].trim();
  return "";
}

/**
 * Resolve whether a class is a variant and which base class it nests under.
 * Imported copies that lost `variantOf` still nest when the name or text identifies the parent.
 * Empty bare "X Variant" shells are ignored even if the importer stamped variant fields.
 * @param {object} cls
 * @returns {{ isVariant: boolean, variantOf: string }}
 */
export function resolveClassVariant(cls) {
  if (isIncompleteClassVariantShell(cls)) return { isVariant: false, variantOf: "" };
  const storedParent = String(cls?.variantOf ?? cls?.system?.variantOf ?? "").trim();
  if (storedParent && isVariantClass(cls)) return { isVariant: true, variantOf: storedParent };
  const classType = String(cls?.system?.classType ?? cls?.classType ?? "");
  if (/\bprestige\b/i.test(classType)) return { isVariant: false, variantOf: "" };
  const parent = storedParent || inferClassVariantParent(cls?.name, cls?.system?.description ?? cls?.description ?? "");
  if (!parent) return { isVariant: isVariantClass(cls), variantOf: storedParent };
  return { isVariant: true, variantOf: parent };
}

/**
 * Copy a missing variant parent onto a class document or index entry.
 * @param {object} target
 * @param {{ isVariant?: boolean, variantOf?: string }} [link]
 * @returns {object}
 */
export function applyClassVariantLink(target, link = null) {
  if (!target || isIncompleteClassVariantShell(target)) return target;
  const resolved = link?.variantOf ? link : resolveClassVariant(target);
  if (!resolved?.variantOf) return target;
  const system = target.system && typeof target.system === "object" ? target.system : target;
  if (!String(system.variantOf || "").trim()) system.variantOf = resolved.variantOf;
  system.isVariant = true;
  const classType = String(system.classType || "");
  if (!/\bvariant\b/i.test(classType) && !/\bprestige\b/i.test(classType)) {
    system.classType = classType ? `${classType}, variant` : "base, variant";
  }
  if (target.system && typeof target.system === "object") target.system = system;
  return target;
}

/**
 * Clone a spellcasting progression map `{ [classLvl]: { spellsPerDay: { [spellLvl]: count } } }`
 * and optionally apply a delta (e.g. `-1` for Battle Sorcerer) to each positive entry.
 * @param {object} baseProgression
 * @param {number} [delta=0]
 * @returns {object}
 */
export function deriveVariantSpellProgression(baseProgression = {}, delta = 0) {
  const d = Math.trunc(Number(delta) || 0);
  const out = {};
  for (const [lvlKey, row] of Object.entries(baseProgression || {})) {
    const src = row?.spellsPerDay || row?.perDay || {};
    const spellsPerDay = {};
    for (const [spKey, count] of Object.entries(src)) {
      const n = Number(count);
      if (!Number.isFinite(n)) continue;
      spellsPerDay[spKey] = Math.max(0, n + d);
    }
    out[lvlKey] = { spellsPerDay };
  }
  return out;
}

/**
 * Group a list of annotated class entries so variant classes nest under their
 * parent (`variantOf`) class as subclasses. Variants whose parent is not
 * present in `classes` remain top-level entries with `isOrphanVariant: true`.
 *
 * @param {Array<object>} classes
 * @param {object} [options]
 * @param {string} [options.searchQuery=""]
 * @param {Set<string>|Record<string, boolean>} [options.expandedParents]
 * @param {string} [options.activeUuid=""]
 * @param {Set<string>} [options.selectedUuids]
 * @returns {Array<object>}
 */
export function groupClassesWithVariants(
  classes,
  { searchQuery = "", expandedParents = null, activeUuid = "", selectedUuids = null } = {}
) {
  const q = String(searchQuery || "").trim().toLowerCase();
  const isExpanded = (uuid) => {
    if (!expandedParents || !uuid) return false;
    return expandedParents instanceof Set ? expandedParents.has(uuid) : Boolean(expandedParents[uuid]);
  };
  const isSelected = (uuid) => Boolean(uuid && selectedUuids instanceof Set && selectedUuids.has(uuid));

  const mains = [];
  const mainsByName = new Map();
  const variants = [];

  for (const cls of classes || []) {
    if (!cls) continue;
    // Drop empty dndtools "X Variant" shells so they never nest or clutter the list.
    if (isIncompleteClassVariantShell(cls)) continue;
    const link = resolveClassVariant(cls);
    const variantOf = link.variantOf;
    if (link.isVariant && variantOf) {
      if (!String(cls.variantOf ?? cls.system?.variantOf ?? "").trim()) cls.variantOf = variantOf;
      cls.isVariant = true;
      variants.push({ cls, parentKey: variantOf.toLowerCase() });
    } else {
      mains.push(cls);
      const key = String(cls.name || "").trim().toLowerCase();
      if (key && !mainsByName.has(key)) mainsByName.set(key, cls);
    }
  }

  const variantsByParentUuid = new Map();
  const orphans = [];
  for (const { cls, parentKey } of variants) {
    const parent = mainsByName.get(parentKey);
    if (parent) {
      const list = variantsByParentUuid.get(parent.uuid) || [];
      list.push(cls);
      variantsByParentUuid.set(parent.uuid, list);
    } else {
      orphans.push(cls);
    }
  }

  const grouped = [];
  for (const main of mains) {
    const allSubs = (variantsByParentUuid.get(main.uuid) || []).sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || ""))
    );
    const mainMatches = !q || String(main.name || "").toLowerCase().includes(q);
    const matchingSubs = q
      ? allSubs.filter((s) => String(s.name || "").toLowerCase().includes(q))
      : allSubs;

    if (q && !mainMatches && matchingSubs.length === 0) continue;

    const visibleSubs = q && !mainMatches ? matchingSubs : allSubs;
    const hasActiveOrSelectedSub = visibleSubs.some(
      (s) => (activeUuid && s.uuid === activeUuid) || isSelected(s.uuid)
    );
    const expanded =
      visibleSubs.length > 0 &&
      (isExpanded(main.uuid) || hasActiveOrSelectedSub || (Boolean(q) && matchingSubs.length > 0));

    grouped.push({
      ...main,
      variants: visibleSubs,
      variantCount: allSubs.length,
      hasVariants: allSubs.length > 0,
      expanded,
    });
  }

  for (const orphan of orphans) {
    if (q && !String(orphan.name || "").toLowerCase().includes(q)) continue;
    grouped.push({
      ...orphan,
      variants: [],
      variantCount: 0,
      hasVariants: false,
      expanded: false,
      isOrphanVariant: true,
    });
  }

  grouped.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  return grouped;
}
