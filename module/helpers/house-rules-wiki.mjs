/**
 * Single-source-of-truth House Rules Wiki catalog, view-model builder,
 * search/filter helpers, and Markdown generator for CTS 3.5e SRD.
 *
 * Zero Foundry globals so this module can be imported by both Foundry
 * (`HouseRulesWikiApp`) and Node scripts/tests (`tools/generate-house-rules-wiki.mjs`).
 */

import {
  DEFAULT_HOUSE_RULES,
  HOUSE_RULE_PRESETS,
  RAW_D35_RULES,
  XP_CURVE_LABELS,
  buildClassXpTable,
  computeClassCountXpMultiplier,
  countActiveHouseRules,
  monsterXpForCr,
  normalizeHouseRules,
} from "./house-rules.mjs";

export const HOUSE_RULE_WIKI_CATEGORIES = Object.freeze([
  { id: "crits", label: "Crits & Fumbles", icon: "fas fa-dice-d20" },
  { id: "combat", label: "Combat & Spells", icon: "fas fa-swords" },
  { id: "character", label: "Character & Skills", icon: "fas fa-user-shield" },
  { id: "health", label: "Health & Rest", icon: "fas fa-heart-pulse" },
  { id: "rolls", label: "Rolls & Checks", icon: "fas fa-dice" },
]);

/**
 * Complete documentation for every key in `DEFAULT_HOUSE_RULES`.
 * A unit test verifies 1:1 coverage with `Object.keys(DEFAULT_HOUSE_RULES)`.
 */
export const HOUSE_RULE_WIKI_ENTRIES = Object.freeze([
  // =========================================================================
  // CRITS & FUMBLES
  // =========================================================================
  {
    key: "nat20AutoCrit",
    category: "crits",
    section: "Critical Hits",
    title: "Natural 20 Is an Automatic Critical Hit",
    type: "boolean",
    summary: "Natural 20s automatically deal multiplied critical damage without needing to confirm.",
    details:
      "When enabled, rolling a natural 20 on an attack roll always hits and automatically applies the weapon's critical multiplier (unless the target is immune to critical hits or passes fortification). A 2nd d20 is still rolled only if needed for a critical table/deck draw or a triple-20 instant-kill check.",
    raw: "A natural 20 always hits and threatens a critical, but you must roll a confirmation attack that beats the target's AC to multiply damage.",
    examples: [
      "A longsword (×2) rolls a natural 20 against AC 25 and misses the confirmation roll (total 18). With this ON, it still deals ×2 critical damage, but does not draw from the Critical Table.",
    ],
    related: ["autoConfirmCrits", "critConfirmDrawsTable", "triple20AutoKill", "critDamageMode"],
    tags: ["nat 20", "natural 20", "auto crit", "confirm", "confirmation"],
  },
  {
    key: "autoConfirmCrits",
    category: "crits",
    section: "Critical Hits",
    title: "Auto-Confirm All Critical Threats",
    type: "boolean",
    summary: "Every hit inside a weapon's threat range is automatically confirmed with no 2nd d20.",
    details:
      "Skips the confirmation roll for all critical threats — both natural 20s and expanded ranges (such as 19–20 or 18–20) — as long as the initial attack hits the target's AC. Note: if Triple Natural 20 Instant Kill is enabled, a natural 20 still rolls a follow-up die to check for consecutive 20s.",
    raw: "Every critical threat requires a confirmation roll against the target's AC.",
    examples: [
      "A scimitar (18–20/×2) rolls a natural 18 and hits AC 19. It is immediately treated as a confirmed critical hit.",
    ],
    related: ["nat20AutoCrit", "expandedCritDrawsTable", "stackKeenAndImprovedCrit"],
    tags: ["confirm", "confirmation", "threat range", "fast combat"],
  },
  {
    key: "critConfirmDrawsTable",
    category: "crits",
    section: "Critical Hits",
    title: "Confirmed Rolls Draw on Critical Table / Deck",
    type: "boolean",
    summary: "When a critical confirmation roll hits the target's AC, draw an extra effect from your Critical Hit table or card deck.",
    details:
      "Controls whether confirmed critical hits draw a bonus rider effect from the configured Critical Hit source (the built-in Pathfinder-style table, a custom RollTable, or a Foundry Card Deck). By default this applies to confirmed natural 20s; turn on Expanded Threat Ranges Also Draw to include 19–20, 18–20, etc.",
    raw: "3.5e SRD has no critical hit effect table; confirmed crits only multiply damage.",
    related: ["expandedCritDrawsTable", "autoApplyCritFumbleEffects", "nat20AutoCrit"],
    tags: ["crit table", "deck", "cards", "pathfinder", "rider", "critical hit deck"],
  },
  {
    key: "expandedCritDrawsTable",
    category: "crits",
    section: "Critical Hits",
    title: "Expanded Threat Ranges Also Draw on Critical Table",
    type: "boolean",
    summary: "Allow confirmed expanded threats (e.g. 19–20, 18–20) to draw from the Critical Table / Deck, not only natural 20s.",
    details:
      "When OFF, only a confirmed natural 20 triggers a Critical Table / Deck draw (preventing high-crit weapons like keen scimitars from flooding combat with extra effects). When ON, any confirmed critical threat draws from the table.",
    raw: "Not applicable (no critical hit table in RAW).",
    related: ["critConfirmDrawsTable", "stackKeenAndImprovedCrit", "autoConfirmCrits"],
    tags: ["19-20", "18-20", "15-20", "keen", "scimitar", "rapier", "threat"],
  },
  {
    key: "triple20AutoKill",
    category: "crits",
    section: "Critical Hits",
    title: "Triple Natural 20 Instant Kill",
    type: "boolean",
    summary: "Three consecutive natural 20s (attack → confirm → 3rd d20) instantly slay the target (HP set to −10).",
    details:
      "Classic optional variant rule. If your attack roll is a natural 20 and your confirmation roll is also a natural 20, the system rolls a 3rd d20. A 3rd natural 20 (1-in-8,000 odds) immediately slays the target by setting its HP to −10.",
    raw: "Optional variant rule (instant kill on confirm hitting after two nat 20s); off in strict 3.5e SRD rules.",
    examples: [
      "Roll 1: nat 20 → Roll 2: nat 20 → Roll 3: nat 20 → target drops immediately to −10 HP.",
    ],
    related: ["nat20AutoCrit", "deathThreshold"],
    tags: ["instant kill", "triple 20", "vorpal", "variant", "one shot"],
  },
  {
    key: "critDamageMode",
    category: "crits",
    section: "Critical Hits",
    title: "Critical Damage Calculation",
    type: "enum",
    summary: "Chooses how multiplied weapon damage dice are calculated on a critical hit.",
    details:
      "Determines the formula used for the base weapon damage (dice + flat modifiers like Str and enhancement) multiplied by the weapon's crit multiplier (×2, ×3, ×4). Precision dice (Sneak Attack, skirmish) and extra elemental dice (e.g. flaming 1d6) are never multiplied under any mode.",
    raw: "Roll damage multiple times (with all eligible flat bonuses) and sum the results.",
    options: [
      {
        value: "standard",
        label: "Standard 3.5e (roll all dice × mult)",
        description: "Rolls the full base formula `mult` times and adds them together. Example (1d8+4, ×2): `(1d8 + 4) + (1d8 + 4)`.",
      },
      {
        value: "maxBase",
        label: "Crunchy / Perkins (max base + roll extra)",
        description: "Maximizes the first set of dice and rolls the remaining `mult - 1` sets so a crit never feels worse than a normal hit. Example (1d8+4, ×2): `(8 + 4) + (1d8 + 4)`.",
      },
      {
        value: "maxAll",
        label: "Brutal (maximize all crit dice)",
        description: "Maximizes every weapon die across all `mult` sets. Example (1d8+4, ×2): `(8 + 4) + (8 + 4)` = 24.",
      },
      {
        value: "doubleTotal",
        label: "Multiply single roll × mult",
        description: "Rolls the base formula once and multiplies the total by `mult` (swingier results). Example (1d8+4, ×2): `(1d8 + 4) * 2`.",
      },
    ],
    related: ["nat20AutoCrit", "autoConfirmCrits"],
    tags: ["crunchy", "perkins", "brutal", "max crit", "damage", "multiplier", "sneak attack"],
  },
  {
    key: "stackKeenAndImprovedCrit",
    category: "crits",
    section: "Critical Hits",
    title: "Keen & Improved Critical Stack (3.0e Rule)",
    type: "boolean",
    summary: "Allows Keen and Improved Critical to stack their threat-range doublings.",
    details:
      "Follows the classic 3.0e stacking behavior using the multiplier addition rule (two doublings = ×3 total threat width). For example, an 18–20 weapon (3-number range) becomes 15–20 (6 numbers) with one effect, or 12–20 (9 numbers) with both when enabled.",
    raw: "Multiple effects that increase a weapon's threat range do not stack (only one doubling applies).",
    examples: [
      "Longsword (19–20, width 2): 1 doubling → 17–20; 2 stacked doublings → 15–20.",
      "Falchion (18–20, width 3): 1 doubling → 15–20; 2 stacked doublings → 12–20.",
    ],
    related: ["expandedCritDrawsTable", "autoConfirmCrits"],
    tags: ["keen", "improved critical", "3.0e", "threat range", "stacking"],
  },
  {
    key: "nat1Fumble",
    category: "crits",
    section: "Critical Fumbles",
    title: "Enable Natural 1 Critical Fumbles",
    type: "boolean",
    summary: "Natural 1s trigger critical fumble rules instead of simply being an automatic miss.",
    details:
      "Master toggle for fumble behavior on attack rolls. Turn this OFF if you want natural 1s to behave as strict RAW automatic misses with no confirmation roll, table draw, or turn loss.",
    raw: "A natural 1 on an attack roll is always an automatic miss, with no additional penalty.",
    related: ["fumbleConfirmDrawsTable", "fumbleLosesTurn", "autoApplyCritFumbleEffects"],
    tags: ["nat 1", "natural 1", "fumble", "botch", "critical miss"],
  },
  {
    key: "fumbleConfirmDrawsTable",
    category: "crits",
    section: "Critical Fumbles",
    title: "Failed Fumble Check Draws on Fumble Table / Deck",
    type: "boolean",
    summary: "On a natural 1, roll a 2nd d20; if strictly below target AC, draw from the Fumble Table / Deck.",
    details:
      "When a natural 1 is rolled, the attacker makes a confirmation roll using the same attack bonus. If the total is strictly less than the target's AC, the fumble is confirmed and the system draws an effect from the configured Fumble table or card deck. Meeting or beating the target's AC avoids the extra mishap (the attack still misses).",
    raw: "Not applicable (no critical fumble table in RAW).",
    related: ["nat1Fumble", "fumbleLosesTurn", "autoApplyCritFumbleEffects"],
    tags: ["fumble table", "deck", "cards", "confirm", "mishap"],
  },
  {
    key: "fumbleLosesTurn",
    category: "crits",
    section: "Critical Fumbles",
    title: "Fumble Ends Turn & Loses Remaining Iterative Attacks",
    type: "boolean",
    summary: "A fumble cancels remaining attacks in a full-attack routine and advances the combat tracker turn.",
    details:
      "When enabled, fumbling during an active combat immediately cancels any leftover iterative or off-hand attacks in that routine and advances the active turn in the combat tracker.",
    raw: "Missing with a natural 1 does not stop remaining iterative attacks in a full-attack action.",
    related: ["nat1Fumble", "fumbleConfirmDrawsTable"],
    tags: ["end turn", "full attack", "iterative", "combat tracker"],
  },
  {
    key: "autoApplyCritFumbleEffects",
    category: "crits",
    section: "Critical Fumbles",
    title: "Auto-Apply Built-In Crit & Fumble Table Effects",
    type: "boolean",
    summary: "Automatically applies saves, damage, conditions, and temporary penalties from the built-in crit/fumble tables.",
    details:
      "When using the built-in Pathfinder-style tables, the system automatically rolls required saving throws, deals bonus or self-strike damage (including bleed), and applies status conditions or temporary AC/attack/speed penalties. Turn OFF to only post the drawn card/result to chat and apply effects manually.",
    raw: "Not applicable (no built-in crit/fumble tables in RAW).",
    related: ["critConfirmDrawsTable", "fumbleConfirmDrawsTable"],
    tags: ["automation", "bleed", "self-strike", "conditions", "effects"],
  },

  // =========================================================================
  // COMBAT & SPELLS
  // =========================================================================
  {
    key: "freeWeaponFinesse",
    category: "combat",
    section: "Combat Rules",
    title: "Free Weapon Finesse",
    type: "boolean",
    summary: "Light and finesse melee weapons automatically use Dex instead of Str when Dex is higher.",
    details:
      "Removes the Weapon Finesse feat tax. Any light melee weapon (or weapon explicitly marked finesse, such as a rapier, whip, or spiked chain) automatically substitutes Dexterity for Strength on melee attack rolls whenever the attacker's Dex modifier is higher. Damage rolls still use Strength as normal.",
    raw: "Characters must take the Weapon Finesse feat (requires BAB +1) to use Dexterity on melee attack rolls with light/finesse weapons.",
    related: ["featProgression"],
    tags: ["dex", "str", "finesse", "feat tax", "light weapon", "rapier"],
  },
  {
    key: "flankingBonus",
    category: "combat",
    section: "Combat Rules",
    title: "Flanking Attack Bonus",
    type: "enum",
    summary: "Sets the melee attack bonus granted when flanking an opponent.",
    details:
      "Adjusts the flat melee attack bonus applied whenever an attack is flagged as flanking (or detected as flanking in combat). Does not affect ranged attacks unless another feature specifically allows them to flank.",
    raw: "+2 bonus on melee attack rolls when flanking a target.",
    options: [
      { value: 2, label: "+2 (RAW 3.5e)", description: "Standard 3.5e SRD flanking bonus." },
      { value: 4, label: "+4 (Strong flanking)", description: "Rewards tactical positioning more heavily." },
      { value: 0, label: "Disabled (+0)", description: "Removes the flanking attack bonus entirely." },
    ],
    tags: ["flank", "melee", "positioning", "tactics"],
  },
  {
    key: "diagonalRule",
    category: "combat",
    section: "Combat Rules",
    title: "Diagonal Movement Cost",
    type: "enum",
    summary: "Chooses alternating 5-10-5 ft (RAW) or simplified 5-5-5 ft diagonal grid measurement.",
    details:
      "Controls how diagonal grid squares are counted for token movement overlays and distance measurement (also synced to Foundry's `enforceD35Diagonals` setting).",
    raw: "5-10-5 ft: the first diagonal counts as 5 ft (1 square), the second as 10 ft (2 squares), alternating thereafter.",
    options: [
      { value: "5-10-5", label: "5-10-5 ft (RAW 3.5e)", description: "Every second diagonal square costs 10 ft (1, 2, 1, 2…)." },
      { value: "5-5-5", label: "5-5-5 ft (Simplified)", description: "Every diagonal square costs 5 ft (4e/5e style)." },
    ],
    examples: [
      "Moving 2 squares diagonally costs 15 ft under 5-10-5, or 10 ft under 5-5-5.",
    ],
    tags: ["grid", "movement", "distance", "diagonals", "squares", "5e"],
  },
  {
    key: "crittingUndeadConstructs",
    category: "combat",
    section: "Combat Rules",
    title: "Allow Critical Hits on Undead & Constructs",
    type: "boolean",
    summary: "Undead and constructs are no longer automatically immune to critical hits (Pathfinder-style).",
    details:
      "Overrides the default creature-type critical immunity for undead and constructs. Targets with an explicit *Crit Immune* flag or *Fortification* armor/trait still retain their protection, and other immune types (such as oozes, elementals, plants, and incorporeal creatures) remain unaffected.",
    raw: "Undead and constructs are automatically immune to critical hits (and precision damage).",
    related: ["nat20AutoCrit", "critDamageMode"],
    tags: ["undead", "constructs", "immune", "crit immune", "pathfinder", "fortification"],
  },
  {
    key: "massiveDamageRule",
    category: "combat",
    section: "Combat Rules",
    title: "Massive Damage Threshold",
    type: "enum",
    summary: "Single-hit damage threshold that triggers a DC 15 Fortitude save or die.",
    details:
      "Configures the world's massive damage threshold reference when a creature takes heavy damage from a single attack or effect. Note: this setting records the chosen threshold for your table (DC 15 Fortitude save by default).",
    raw: "50 or more points of damage from a single attack requires a DC 15 Fortitude save or die immediately (3.5e SRD).",
    options: [
      { value: "50", label: "50+ damage (RAW 3.5e)", description: "Fixed 50-point threshold regardless of level or size." },
      { value: "halfMaxHp", label: "≥ Half Max HP (min 15)", description: "Pathfinder-style scaling threshold: half the target's max HP, minimum 15." },
      { value: "disabled", label: "Disabled", description: "Massive damage saves are not used." },
    ],
    tags: ["massive damage", "fortitude", "save or die", "50 damage", "threshold"],
  },
  {
    key: "potionsAsSwiftAction",
    category: "combat",
    section: "Combat Rules",
    title: "Drink Potion as a Swift Action",
    type: "boolean",
    summary: "Table-rule reminder: drinking a potion yourself takes a swift action instead of a standard action.",
    details:
      "A popular action-economy house rule tracked here as a table-rule reminder. Drinking your own potion uses a swift action (administering a potion to an unconscious or willing ally still takes a standard action).",
    raw: "Drinking a potion or applying an oil is a standard action that provokes attacks of opportunity.",
    tags: ["potion", "swift action", "bonus action", "action economy", "healing"],
  },
  {
    key: "autoApplySpellEffects",
    category: "combat",
    section: "Spellcasting & Automation",
    title: "Auto-Apply Spell Buffs, Changes & Damage",
    type: "boolean",
    summary: "Automatically applies buffs, size changes, conditions, damage, healing, and temp HP to targeted actors when casting spells.",
    details:
      "When enabled, casting a spell with targets applies its parsed Active Effects/buffs (including size changes and automatic token resizing such as *Enlarge Person* / *Reduce Person*), status conditions, damage, healing, and temporary HP. Turn OFF if you prefer spells to post chat cards only so the GM/players can apply effects manually.",
    raw: "Foundry VTT automation preference (not a tabletop rule).",
    tags: ["spells", "buffs", "automation", "enlarge person", "damage", "healing", "targets"],
  },
  {
    key: "divineHealingWarlock",
    category: "combat",
    section: "Spellcasting & Automation",
    title: "Divine Healing Blasts",
    type: "boolean",
    summary: "An imported blast class may choose a divine blast. A divine blast ignores arcane spell failure and heals instead of dealing damage.",
    details:
      "When enabled, an imported blast class chooses standard or divine when the class is taken, during character creation or the first level in that class. The choice is locked afterward; only the GM can change it. Divine invocations count as divine magic, so armor does not impose arcane spell failure. The blast automatically affects a creature in range, using the same dice. It heals a living creature for that amount, deals that damage to undead, and has no effect on constructs or objects. A standard blast keeps dealing damage.",
    raw: "Imported blast invocations are normally arcane, and the blast deals damage. A divine healing blast is an optional table rule.",
    tags: ["divine", "healing", "blast", "invocation", "variant"],
  },

  // =========================================================================
  // CHARACTER & SKILLS
  // =========================================================================
  {
    key: "classLevelXp",
    category: "character",
    section: "Classes & Advancement",
    title: "Separate XP & Leveling Per Class",
    type: "boolean",
    summary: "Tracks XP and level-ups independently for each class. XP Split itself is always available.",
    details:
      "Replaces the single shared character XP pool with an independent XP bar on every class a character holds (similar to classic old-school multiclassing). The XP Split tab is always on: players assign percentages for leveling, LA buyoff, and the remainder goes to the Spell & Crafting Pool. With this rule on, leveling XP is split across classes (defaulting to an even split of the leveling share). Each class levels up independently when its own XP reaches the next threshold on the selected XP curve. Enabling this disables core 3.5e multiclass XP penalties.",
    raw: "Characters have a single total XP pool and advance one class level whenever total XP reaches the next ECL threshold.",
    examples: [
      "A Fighter 2 / Rogue 1 sets a 60% / 40% split and receives 500 XP → Fighter gains +300 XP, Rogue gains +200 XP.",
      "A character sets LA Buyoff to 20% and Character XP to 70% → 10% of each award goes to the Spell & Crafting Pool.",
    ],
    related: ["xpCurve", "classXpCountMultiplier", "classUnlockXpBase", "requireTrainerForNewClass", "noMulticlassXpPenalty"],
    tags: ["class xp", "split xp", "percentage", "multiclass", "independent leveling", "old-school"],
  },
  {
    key: "xpCurve",
    category: "character",
    section: "Classes & Advancement",
    title: "XP Advancement Curve & Monster XP",
    type: "enum",
    summary: "Selects the level XP advancement table and the default flat XP auto-filled on NPCs from CR.",
    details:
      "Controls both the cumulative XP required per level (for characters or individual classes) and the default flat monster XP lookup from CR. Selecting any Pathfinder 1e curve uses PF1e CRB Table 12-2 for monster XP; selecting 3.5e SRD uses the core 3.5e CR XP table. Any custom XP typed directly on an NPC sheet (`system.details.xpValue`) always overrides the auto-filled value. Above level 20, PF1e curves continue doubling every 2 levels (rounded to the nearest 50,000).",
    raw: "Core 3.5e progression table (level 2 at 1,000 XP, level 3 at 3,000 XP, …, level 20 at 190,000 XP) and core 3.5e CR XP.",
    options: [
      { value: "d35", label: "3.5e SRD (Core CR XP)", description: "Classic 3.5e progression: 0 / 1,000 / 3,000 / 6,000 / 10,000… (190,000 at level 20)." },
      { value: "pf1Fast", label: "Pathfinder 1e — Fast (PF1e flat XP)", description: "Fast progression: 0 / 1,300 / 3,300 / 6,000 / 10,000… (2,400,000 at level 20)." },
      { value: "pf1Medium", label: "Pathfinder 1e — Medium (PF1e flat XP)", description: "Standard PF1e progression: 0 / 2,000 / 5,000 / 9,000 / 15,000… (3,600,000 at level 20)." },
      { value: "pf1Slow", label: "Pathfinder 1e — Slow (PF1e flat XP)", description: "Slow progression: 0 / 3,000 / 7,500 / 14,000 / 23,000… (5,350,000 at level 20)." },
    ],
    related: ["classLevelXp", "classXpCountMultiplier"],
    tags: ["xp table", "pathfinder", "pf1e", "fast", "medium", "slow", "cr", "monster xp"],
  },
  {
    key: "classXpCountMultiplier",
    category: "character",
    section: "Classes & Advancement",
    title: "Per-Class XP Multiplier by Class Count (1×, 1.5×, 2×, …)",
    type: "boolean",
    summary: "Each active class (Level 1+) increases the XP required for every class by +0.5×.",
    details:
      "Applies when *Separate XP & Leveling Per Class* is enabled. The multiplier is `1 + 0.5 × (activeClassCount - 1)` where `activeClassCount` counts only classes at Level 1 or higher (Level 0 apprentice classes do not increase the multiplier). It multiplies the curve's level-up thresholds, **not** the Level 0 → 1 unlock cost.",
    raw: "Not applicable (single XP pool in RAW).",
    examples: [
      "1 active class = 1.0× (1,000 XP to level 2 on 3.5e curve).",
      "2 active classes = 1.5× (1,500 XP to level 2 on 3.5e curve).",
      "3 active classes = 2.0× (2,000 XP to level 2 on 3.5e curve).",
      "4 active classes = 2.5× (2,500 XP to level 2 on 3.5e curve).",
    ],
    related: ["classLevelXp", "xpCurve", "classUnlockXpBase"],
    tags: ["multiplier", "1.5x", "2x", "multiclass", "class count"],
  },
  {
    key: "classUnlockXpBase",
    category: "character",
    section: "Classes & Advancement",
    title: "Additional Class Unlock XP (Per Extra Class)",
    type: "number",
    summary: "XP cost to promote each additional Level 0 (Training) class to Level 1, scaling as `base × existingClassCount`.",
    details:
      "Applies when *Separate XP & Leveling Per Class* is enabled. A character's 1st class is always free (0 XP). Each additional class starts at Level 0 (apprentice/training) and requires `base × existingClassCount` XP routed into it before it can unlock Level 1. Individual class items can also set an explicit `unlockXp` override. Set to `0` (default) to disable unlock XP costs. Not multiplied by the class-count XP multiplier. Clamped to `0–100,000`.",
    raw: "Not applicable (no XP unlock fee in RAW).",
    examples: [
      "Base = 500: 1st class = free, 2nd class = 500 XP, 3rd class = 1,000 XP, 4th class = 1,500 XP.",
    ],
    related: ["classLevelXp", "requireTrainerForNewClass", "classXpCountMultiplier"],
    tags: ["unlock", "level 0", "apprentice", "training", "multiclass cost"],
  },
  {
    key: "requireTrainerForNewClass",
    category: "character",
    section: "Classes & Advancement",
    title: "Require a Trainer to Start an Additional Class",
    type: "boolean",
    summary: "Prevents players from picking a brand-new additional class themselves; the GM adds it at Level 0 once they find a trainer.",
    details:
      "Applies when *Separate XP & Leveling Per Class* is enabled. A player's 1st class is still freely selectable. To pick up a 2nd or subsequent class, the player cannot select it directly in the Level Up Wizard — once they find an in-world trainer, the GM adds the class to their sheet as a Level 0 apprentice (and marks it trained / lets them earn any configured unlock XP).",
    raw: "Characters may freely take a level in any qualifying base or prestige class upon leveling up (3.5e SRD).",
    related: ["classLevelXp", "classUnlockXpBase"],
    tags: ["trainer", "mentor", "gm approval", "level 0", "apprentice", "roleplay"],
  },
  {
    key: "noMulticlassXpPenalty",
    category: "character",
    section: "Classes & Advancement",
    title: "Remove Multiclass XP Penalties",
    type: "boolean",
    summary: "Disables the −20% XP penalty for uneven multiclassing outside a character's favored class.",
    details:
      "Sets the multiclass XP penalty calculation to 0% regardless of level gaps between base classes or favored class selection. (Also automatically bypassed when *Separate XP & Leveling Per Class* is enabled.)",
    raw: "Each non-favored base class more than 1 level below your highest non-favored base class imposes a cumulative −20% XP penalty (3.5e SRD).",
    related: ["classLevelXp", "fractionalBabSaves"],
    tags: ["multiclass", "favored class", "xp penalty", "20%"],
  },
  {
    key: "fractionalBabSaves",
    category: "character",
    section: "Classes & Advancement",
    title: "Fractional BAB & Saves",
    type: "boolean",
    summary: "Enables fractional Base Attack Bonus and saving throw progression globally for all multiclassed characters.",
    details:
      "Uses fractional bonus rules. Instead of rounding down each class's BAB and saves before summing (which penalizes dips in 3/4 BAB classes and lets 1-level dips repeatedly stack the +2 good-save bonus), each class contributes its exact fraction (BAB: +1, +0.75, or +0.5; Saves: +0.5 good, +1/3 poor, plus a single +2 bonus if at least one class has a good save) and the total is floored once.",
    raw: "Each class's BAB and base save bonuses are read individually from its table (already rounded down) and summed.",
    examples: [
      "Rogue 1 / Cleric 1: RAW BAB is 0 + 0 = +0; Fractional BAB is 0.75 + 0.75 = 1.5 → +1.",
      "Fighter 1 / Paladin 1 Fortitude: RAW is 2 + 2 = +4; Fractional is 2 + 0.5 + 0.5 = +3.",
    ],
    related: ["gestaltCampaign", "noMulticlassXpPenalty"],
    tags: ["bab", "saves", "fractional", "dip"],
  },
  {
    key: "gestaltCampaign",
    category: "character",
    section: "Classes & Advancement",
    title: "Gestalt Characters",
    type: "boolean",
    summary: "Enables gestalt BAB and save calculation globally, taking the best progression at each level.",
    details:
      "Uses gestalt character rules for BAB and base saves (using the better class progression across paired classes at each level). Ideal for small parties or high-powered campaigns.",
    raw: "Characters take one class per character level and sum progressions.",
    related: ["fractionalBabSaves"],
    tags: ["gestalt", "high power", "small party"],
  },
  {
    key: "featProgression",
    category: "character",
    section: "Classes & Advancement",
    title: "General Feat Progression",
    type: "enum",
    summary: "Controls which character levels grant a general feat in the Level Up Wizard (level 1 always grants a feat).",
    details:
      "Affects automatic general feat slots during character advancement. Bonus feats from race (e.g. Human) or class (e.g. Fighter, Wizard) are unchanged.",
    raw: "General feats are gained at 1st level and every 3rd level thereafter (1, 3, 6, 9, 12, 15, 18).",
    options: [
      { value: "every3", label: "Every 3 levels — 1, 3, 6, 9… (RAW)", description: "7 general feats by level 20 (1, 3, 6, 9, 12, 15, 18)." },
      { value: "odd", label: "Every odd level — 1, 3, 5, 7… (PF-style)", description: "10 general feats by level 20 (1, 3, 5, 7, 9, 11, 13, 15, 17, 19)." },
      { value: "every2", label: "Every 2 levels — 1, 2, 4, 6…", description: "11 general feats by level 20 (1, plus every even level 2–20)." },
    ],
    related: ["maxFlaws", "freeWeaponFinesse"],
    tags: ["feats", "level up", "pathfinder", "odd levels"],
  },
  {
    key: "maxFlaws",
    category: "character",
    section: "Classes & Advancement",
    title: "Flaws per Character",
    type: "number",
    summary: "Maximum number of flaws a character may take at creation in exchange for bonus feats (0–4).",
    details:
      "Each imported flaw taken at 1st level grants one bonus feat. Set to `0` to disable flaws completely, `2` for the table default, or up to `4`.",
    raw: "0 flaws (optional variant).",
    options: [
      { value: 0, label: "0 (Disabled)", description: "No flaws allowed (strict 3.5e SRD)." },
      { value: 1, label: "1 Flaw", description: "Up to 1 flaw for 1 bonus feat." },
      { value: 2, label: "2 Flaws (Default)", description: "Up to 2 flaws for 2 bonus feats." },
      { value: 3, label: "3 Flaws", description: "Up to 3 flaws for 3 bonus feats." },
      { value: 4, label: "4 Flaws", description: "Up to 4 flaws for 4 bonus feats." },
    ],
    related: ["featProgression"],
    tags: ["flaws", "bonus feat", "character creation"],
  },
  {
    key: "ignoreAlignmentRestrictions",
    category: "character",
    section: "Classes & Advancement",
    title: "Ignore Class Alignment Restrictions",
    type: "boolean",
    summary: "Allows characters to take any class regardless of alignment (e.g. non-lawful Monk/Paladin, lawful Barbarian).",
    details:
      "Bypasses class alignment prerequisites during character creation and leveling up so concepts like chaotic monks, neutral paladins, or lawful barbarians aren't blocked by the UI.",
    raw: "Classes such as Barbarian (non-lawful), Bard (non-lawful), Druid (any neutral), Monk (any lawful), and Paladin (LG) enforce alignment prerequisites.",
    tags: ["alignment", "paladin", "monk", "barbarian", "bard", "druid", "restrictions"],
  },
  {
    key: "ignoreItemCreationXp",
    category: "character",
    section: "Classes & Advancement",
    title: "No XP Cost for Crafting Magic Items",
    type: "boolean",
    summary: "Removes the XP cost from magic item creation; crafting costs only gold (half base price) and time.",
    details:
      "Sets the XP cost returned by the system's item creation calculator to `0`, matching Pathfinder 1e and popular 3.5e tables. Gold cost (half the base market price) and crafting time remain unchanged.",
    raw: "Crafting a magic item costs 1/25 of the item's base price in XP (in addition to half the base price in GP and 1 day per 1,000 GP).",
    tags: ["crafting", "magic items", "xp cost", "scroll", "wand", "wondrous"],
  },
  {
    key: "itemWeightPercent",
    category: "character",
    section: "Equipment & Encumbrance",
    title: "Item Weight Percentage",
    type: "number",
    summary: "Scales every item's listed weight from 0% to 100% for carried load, container capacity, and vehicle cargo.",
    details:
      "Carried weight, inventory row weights, backpack and bag-of-holding capacity checks, and vehicle cargo all use `listed weight × percentage / 100`. `100` is the 3.5e SRD default. `50` makes a 10 lb rope count as 5 lb. `0` makes gear weightless for load. Item sheets still show each item's listed weight. Container capacity limits themselves stay at the listed pound values.",
    raw: "Each item uses its full listed weight (100%).",
    examples: [
      "A fighter carrying 80 lb of gear at 50% item weight is treated as carrying 40 lb.",
      "At 0%, worn armor and packed gear do not add to carrying capacity.",
    ],
    tags: ["weight", "encumbrance", "carrying capacity", "load", "inventory", "containers"],
  },
  {
    key: "crossClassCost1",
    category: "character",
    section: "Skills",
    title: "Cross-Class Skills Cost 1 Point per Rank",
    type: "boolean",
    summary: "Buying a rank in a cross-class skill costs 1 skill point instead of 2.",
    details:
      "Simplifies skill math by eliminating half-ranks and 2:1 costs. Note that this rule is separate from the maximum rank cap — combine it with *Cross-Class Skills Use Full Max Rank* if you want cross-class skills to behave identically to class skills.",
    raw: "Cross-class skills cost 2 skill points per 1 full rank (1 skill point buys ½ rank).",
    related: ["crossClassFullCap", "extraSkillPointsPerLevel"],
    tags: ["skills", "cross-class", "ranks", "skill points", "pathfinder"],
  },
  {
    key: "crossClassFullCap",
    category: "character",
    section: "Skills",
    title: "Cross-Class Skills Use Full Max Rank (Level + 3)",
    type: "boolean",
    summary: "Removes the halved rank cap on cross-class skills, setting max ranks to `character level + 3`.",
    details:
      "Raises the maximum rank cap for cross-class skills from `(level + 3) / 2` to `level + 3`, matching class skills. Separate from the point cost rule.",
    raw: "Cross-class skills are capped at `(character level + 3) / 2` ranks.",
    related: ["crossClassCost1", "extraSkillPointsPerLevel"],
    tags: ["skills", "cross-class", "max rank", "cap"],
  },
  {
    key: "extraSkillPointsPerLevel",
    category: "character",
    section: "Skills",
    title: "Bonus Skill Points per Level",
    type: "enum",
    summary: "Grants extra skill points to every character at each level (multiplied by ×4 at level 1).",
    details:
      "Adds a flat bonus to every character's skill points per level (on top of class base + Int modifier + racial bonus). Helps 2+Int classes like Fighter, Paladin, and Cleric participate outside combat.",
    raw: "+0 bonus skill points per level.",
    options: [
      { value: 0, label: "+0 (RAW)", description: "No extra skill points." },
      { value: 2, label: "+2 per level", description: "+8 at level 1, +2 at each subsequent level." },
      { value: 4, label: "+4 per level", description: "+16 at level 1, +4 at each subsequent level." },
    ],
    related: ["crossClassCost1", "crossClassFullCap"],
    tags: ["skill points", "bonus skills", "level 1", "fighter"],
  },

  // =========================================================================
  // HEALTH & REST
  // =========================================================================
  {
    key: "levelUpHpRule",
    category: "health",
    section: "Hit Points & Dying",
    title: "Level-Up Hit Die Rolling",
    type: "enum",
    summary: "Controls how Hit Dice are rolled in the Level Up Wizard (level 1 is always max HP).",
    details:
      "Modifies the Hit Die roll formula or minimum floor when advancing past level 1. Constitution modifier is still added afterward (minimum +1 HP per level).",
    raw: "Roll `1dHD` (or take fixed average if your table chooses) each level after 1st.",
    options: [
      { value: "standard", label: "Standard (Roll 1dHD or Fixed avg)", description: "Rolls `1dHD` normally with no rerolls or floor." },
      { value: "max", label: "Max HP every level", description: "Always grants the maximum face of the Hit Die (e.g. 10 for d10)." },
      { value: "reroll1", label: "Reroll 1s (1dHDr1)", description: "Uses Foundry's `1dHDr1` formula to automatically reroll any 1." },
      { value: "minHalf", label: "Roll, minimum ⌊HD/2⌋ + 1", description: "Rolls `1dHD`, raising low rolls to at least half + 1 (e.g. min 5 on d8, min 6 on d10)." },
    ],
    related: ["deathThreshold", "restHealingRule"],
    tags: ["hp", "hit points", "hit die", "level up", "reroll 1s", "max hp"],
  },
  {
    key: "deathThreshold",
    category: "health",
    section: "Hit Points & Dying",
    title: "Death Threshold (Negative HP)",
    type: "enum",
    summary: "Sets the negative HP value at which a living creature dies.",
    details:
      "Determines the threshold where a dying creature (`-1` HP and below) transitions from dying to dead. Scales survival cleanly at higher levels when switched away from the flat −10.",
    raw: "A living creature dies at −10 HP.",
    options: [
      { value: "neg10", label: "−10 HP (RAW 3.5e)", description: "Flat −10 HP for all creatures." },
      { value: "negCon", label: "−Constitution score (PF-style)", description: "Dead at `−Con score` (e.g. Con 14 dies at −14 HP)." },
      { value: "neg10MinusLevel", label: "−(10 + Character Level)", description: "Dead at `−(10 + level)` (e.g. level 8 dies at −18 HP)." },
      { value: "negHalfMax", label: "−½ Max HP (min −10)", description: "Dead at `−max(10, ⌊maxHP / 2⌋)` (e.g. 60 max HP dies at −30 HP)." },
    ],
    related: ["levelUpHpRule", "triple20AutoKill"],
    tags: ["death", "dying", "negative hp", "-10", "constitution", "pathfinder"],
  },
  {
    key: "restHealingRule",
    category: "health",
    section: "Hit Points & Dying",
    title: "Natural Overnight Healing",
    type: "enum",
    summary: "HP recovered per 8-hour night of rest (doubled with long-term Heal care, except Full HP).",
    details:
      "Controls how much HP the system's rest action restores for a full night's sleep. Providing long-term care with the Heal skill (DC 15) doubles the recovered HP under `raw`, `double`, and `levelPlusCon`.",
    raw: "1 HP per character level per 8-hour night of rest (2 HP/level with long-term care).",
    options: [
      { value: "raw", label: "1 HP / level (RAW 3.5e)", description: "`level` HP per night (×2 with care)." },
      { value: "double", label: "2 HP / level (Fast healing)", description: "`level × 2` HP per night (×2 with care)." },
      { value: "levelPlusCon", label: "Level + Con mod (min 1)", description: "`max(1, level + Con mod)` HP per night (×2 with care)." },
      { value: "full", label: "Full HP (5e-style long rest)", description: "Restores all missing HP (up to max HP)." },
    ],
    related: ["levelUpHpRule"],
    tags: ["rest", "sleep", "healing", "long rest", "overnight", "5e", "long-term care"],
  },

  // =========================================================================
  // ROLLS & CHECKS
  // =========================================================================
  {
    key: "nat20Nat1Skills",
    category: "rolls",
    section: "Dice & Checks",
    title: "Natural 20 / Natural 1 on Skill & Ability Checks",
    type: "enum",
    summary: "Adds special handling when rolling a natural 20 or natural 1 on skill and ability checks.",
    details:
      "Applies either an automatic success/failure banner or a ±10 numeric swing to skill and ability check rolls.",
    raw: "Natural 20 and natural 1 have no special meaning on skill or ability checks; only the total matters.",
    options: [
      { value: "none", label: "None (RAW 3.5e)", description: "Treat 1 and 20 like any other die result." },
      { value: "auto", label: "Automatic success / failure", description: "Tags Nat 20 as Automatic Success and Nat 1 as Automatic Failure (no bonus added)." },
      { value: "plusMinus10", label: "+10 on Nat 20 / −10 on Nat 1", description: "Adds +10 to the total on a Nat 20 and −10 on a Nat 1 (optional epic/variant flavor without making impossible tasks auto-succeed)." },
    ],
    related: ["nat20Nat1SavesBadge"],
    tags: ["skills", "ability checks", "nat 20", "nat 1", "crit skill", "plus 10"],
  },
  {
    key: "nat20Nat1SavesBadge",
    category: "rolls",
    section: "Dice & Checks",
    title: "Highlight Natural 20 / Natural 1 on Saving Throws",
    type: "boolean",
    summary: "Tags saving throw chat cards with Automatic Success on Nat 20 and Automatic Failure on Nat 1.",
    details:
      "Visual chat-card reminder of the standard 3.5e SRD saving throw rule (enabled by default in both RAW and CTS presets).",
    raw: "A natural 20 on a saving throw is always a success; a natural 1 is always a failure (and may expose an item to damage).",
    related: ["nat20Nat1Skills"],
    tags: ["saves", "saving throws", "badge", "chat card", "nat 20", "nat 1"],
  },
  {
    key: "initiativeDie",
    category: "rolls",
    section: "Dice & Checks",
    title: "Initiative Die",
    type: "enum",
    summary: "Changes the base die rolled for combat initiative before adding your Initiative modifier.",
    details:
      "Tighter dice distributions (like `2d10` or `1d10`) make high Dexterity and Improved Initiative matter much more reliably than a flat `1d20`.",
    raw: "`1d20` + Initiative modifier.",
    options: [
      { value: "1d20", label: "1d20 (RAW 3.5e)", description: "Standard flat 1–20 distribution." },
      { value: "2d10", label: "2d10 (Bell curve)", description: "2–20 bell curve averaging 11; modifiers matter more in the middle." },
      { value: "1d10", label: "1d10 (Classic / tighter spread)", description: "1–10 spread (1e/2e style); initiative bonuses heavily dictate turn order." },
    ],
    tags: ["initiative", "combat", "turn order", "2d10", "1d10", "bell curve"],
  },
  {
    key: "stackAllBonuses",
    category: "rolls",
    section: "Bonuses & Stacking",
    title: "All Bonuses Stack (Ignore Bonus Types)",
    type: "boolean",
    summary: "Stacks bonuses of the same type instead of keeping only the highest.",
    details:
      "Turns off 3.5e's typed-bonus overlap rule. Typed buff bonuses (abilities, AC, attacks, damage, saves, initiative, grapple, speed, and skills), same-named active buffs, multiple armor/shield bonuses (including the *Shield* spell), masterwork + enhancement bonuses on weapons, and masterwork + circumstance bonuses on skills all stack additively. Penalties always stack as normal.",
    raw: "In the 3.5e SRD, positive bonuses of the same type (e.g. two enhancement or two deflection bonuses) do not stack — only the highest applies (except dodge, untyped, and most circumstance bonuses). Penalties always stack.",
    examples: [
      "A +1 shield (+3 AC total) plus the *Shield* spell (+4 shield AC): RAW gives +4 (highest); Stack All gives +7.",
      "*Bull's Strength* (+4 enhancement Str), *Strength of Stone* (+8 enhancement Str), and *Enlarge Person* (+2 size Str): RAW gives +10 (8 enhancement + 2 size); Stack All gives +14.",
    ],
    tags: ["stacking", "bonuses", "types", "buffs", "ac", "masterwork", "enhancement"],
  },
]);

/**
 * Additional non-boolean configuration controls inside the House Rules window.
 */
export const HOUSE_RULE_EXTRA_CONTROLS = Object.freeze([
  {
    category: "crits",
    title: "Critical Hit / Fumble Table or Card Deck",
    keys: ["critEffectSource", "fumbleEffectSource"],
    description:
      "Choose between the built-in Pathfinder-style table (default), None, any world Card Deck, any world RollTable, or a custom compendium UUID.",
  },
  {
    category: "crits",
    title: "Critical / Fumble Discard Pile",
    keys: ["critDiscardPile", "fumbleDiscardPile"],
    description:
      "Optional pile or hand for card-deck sources. Leave as None to draw randomly with replacement.",
  },
  {
    category: "character",
    title: "Autofill NPC XP (GM Tool)",
    keys: ["autofillNpcXp"],
    description:
      "One-click GM button on the Character & Skills tab that writes the selected XP curve's flat CR XP into every world NPC whose custom XP field is blank. Existing custom XP values are never overwritten.",
  },
]);

/**
 * Concise multi-rule guides for the trickiest interconnected mechanics.
 */
export const HOUSE_RULE_WIKI_GUIDES = Object.freeze([
  {
    id: "class-xp-guide",
    title: "Separate Class XP & Training (How the 5 Rules Fit Together)",
    icon: "fas fa-layer-group",
    intro:
      "CTS 3.5e SRD always provides an XP Split tab for leveling, LA buyoff, and crafting. Optional per-class leveling is built from these Character & Skills settings:",
    steps: [
      "The **XP Split** tab is always available. Assign leveling shares, set an **LA Buyoff** percentage, and any leftover percentage goes to the **Spell & Crafting Pool**.",
      "Turn on **Separate XP & Leveling Per Class** (`classLevelXp`) if each class should have its own XP bar and next-level target. Class shares then default to an even split of the leveling percentage.",
      "Pick an **XP Advancement Curve** (`xpCurve`): `d35`, `pf1Fast`, `pf1Medium`, or `pf1Slow`. This also sets the default flat CR XP lookup for NPCs (use **Autofill NPC XP** to populate blank world NPCs).",
      "When XP is awarded, the system distributes it by the split percentages using the largest-remainder method so no XP is lost to rounding. If custom percentages exceed 100%, they are normalized proportionally.",
      "Optionally turn on **Per-Class XP Multiplier** (`classXpCountMultiplier`) so each active Level 1+ class raises every class's required XP by +0.5× (1 class = 1×, 2 = 1.5×, 3 = 2×, 4 = 2.5×). Level 0 apprentice classes do not count toward this multiplier.",
      "Optionally gate new classes with **Additional Class Unlock XP** (`classUnlockXpBase`) and/or **Require a Trainer** (`requireTrainerForNewClass`). The 1st class is always free; extra classes start at Level 0 (Training) and cost `base × existingClassCount` XP to unlock Level 1 (unaffected by the class-count multiplier).",
    ],
  },
  {
    id: "crit-fumble-guide",
    title: "Critical Hit & Fumble Resolution Flow",
    icon: "fas fa-burst",
    intro: "On an attack roll, the system evaluates criticals and fumbles in this order:",
    steps: [
      "**Natural 20**: Always hits. If `nat20AutoCrit` or `autoConfirmCrits` is ON, multiplied damage is guaranteed. If `critConfirmDrawsTable` or `triple20AutoKill` is ON, a 2nd d20 is still rolled. A 2nd natural 20 prompts a 3rd d20 when `triple20AutoKill` is ON (3rd natural 20 sets HP to −10).",
      "**Expanded Threat (e.g. 19–20, 18–20)**: Must hit AC first. If `autoConfirmCrits` is ON, it confirms automatically; otherwise a confirmation d20 is rolled. Draws on the Critical Table only if `critConfirmDrawsTable` AND `expandedCritDrawsTable` are both ON.",
      "**Damage Multiplier**: Uses `critDamageMode` (`standard`, `maxBase`, `maxAll`, or `doubleTotal`). Precision/sneak and bonus elemental dice are never multiplied. Target crit immunity (undead/constructs unless `crittingUndeadConstructs` is ON, explicit Crit Immune, or Fortification) still blocks criticals.",
      "**Natural 1**: Always misses. If `nat1Fumble` is ON, `fumbleConfirmDrawsTable` rolls a 2nd d20 (strictly below target AC draws from the Fumble Table/Deck), and `fumbleLosesTurn` cancels remaining iterative attacks and advances the combat tracker turn.",
      "**Auto-Apply**: When `autoApplyCritFumbleEffects` is ON and using the built-in tables, saves, bonus/self damage, bleed, and temporary penalties/conditions are applied automatically.",
    ],
  },
]);

const ENTRY_BY_KEY = new Map(HOUSE_RULE_WIKI_ENTRIES.map((e) => [e.key, e]));

/**
 * Format a house rule value into a concise, human-readable label.
 * @param {string|object} entryOrKey
 * @param {*} value
 * @returns {string}
 */
export function formatHouseRuleValue(entryOrKey, value) {
  const entry = typeof entryOrKey === "string" ? ENTRY_BY_KEY.get(entryOrKey) : entryOrKey;
  if (!entry) return String(value ?? "");

  if (entry.type === "boolean") {
    return value ? "Enabled" : "Disabled";
  }

  if (Array.isArray(entry.options) && entry.options.length) {
    const match = entry.options.find((opt) => opt.value === value || String(opt.value) === String(value));
    if (match) return match.label;
  }

  if (entry.key === "classUnlockXpBase") {
    const n = Math.max(0, Math.floor(Number(value) || 0));
    return n === 0 ? "0 (Disabled)" : `${n.toLocaleString("en-US")} XP base`;
  }

  if (entry.key === "itemWeightPercent") {
    const n = Math.max(0, Math.min(100, Math.round(Number(value))));
    if (!Number.isFinite(n)) return "100% (RAW)";
    if (n === 100) return "100% (RAW)";
    if (n === 0) return "0% (weightless for load)";
    return `${n}% of listed weight`;
  }

  if (entry.type === "number") {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString("en-US") : String(value ?? "");
  }

  return String(value ?? "");
}

/**
 * Determine which preset (if any) matches the normalized rules exactly.
 * @param {object} rules
 * @returns {string|null}
 */
export function detectMatchingPreset(rules) {
  const norm = normalizeHouseRules(rules);
  for (const preset of Object.values(HOUSE_RULE_PRESETS)) {
    const target = normalizeHouseRules(preset.values);
    const same = Object.keys(RAW_D35_RULES).every((k) => norm[k] === target[k]);
    if (same) return preset.id;
  }
  return null;
}

const CR_XP_REFERENCE_LIST = Object.freeze([
  "1/8", "1/6", "1/4", "1/3", "1/2",
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "10",
  "11", "12", "13", "14", "15", "16", "17", "18", "19", "20",
]);

/**
 * Build the combined XP advancement table (Levels 1..20) across all 4 curves.
 * @param {number} [multiplier=1]
 */
export function buildCombinedXpTable(multiplier = 1) {
  const curves = ["d35", "pf1Fast", "pf1Medium", "pf1Slow"];
  const tables = Object.fromEntries(curves.map((c) => [c, buildClassXpTable(20, { curve: c, multiplier })]));
  const rows = [];
  for (let i = 0; i < 20; i++) {
    rows.push({
      level: i + 1,
      d35: tables.d35[i].xpFormatted,
      pf1Fast: tables.pf1Fast[i].xpFormatted,
      pf1Medium: tables.pf1Medium[i].xpFormatted,
      pf1Slow: tables.pf1Slow[i].xpFormatted,
    });
  }
  return rows;
}

/**
 * Build the CR -> flat XP comparison table (3.5e SRD vs PF1e).
 */
export function buildCrXpComparisonTable() {
  return CR_XP_REFERENCE_LIST.map((cr) => {
    const d35 = monsterXpForCr(cr, "d35");
    const pf1 = monsterXpForCr(cr, "pf1Medium");
    return {
      cr,
      d35,
      d35Formatted: d35 > 0 ? d35.toLocaleString("en-US") : "—",
      pf1,
      pf1Formatted: pf1 > 0 ? pf1.toLocaleString("en-US") : "—",
    };
  });
}

/**
 * Render basic `**bold**` and `` `code` `` and `*italic*` inline formatting to safe HTML.
 * Input text is strictly authored in this module (still HTML-escaped first).
 * @param {string} text
 * @returns {string}
 */
export function inlineTextToHtml(text) {
  const escaped = String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return escaped
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

/**
 * Build the complete view-model for the in-game House Rules Wiki window.
 * @param {object} [activeRules]
 * @param {{ isGM?: boolean, version?: string }} [opts]
 */
export function buildHouseRulesWikiData(activeRules = DEFAULT_HOUSE_RULES, opts = {}) {
  const rules = normalizeHouseRules(activeRules);
  const activeCount = countActiveHouseRules(rules);
  const totalCount = HOUSE_RULE_WIKI_ENTRIES.length;
  const activePresetId = detectMatchingPreset(rules);

  const presets = Object.values(HOUSE_RULE_PRESETS).map((preset) => {
    const norm = normalizeHouseRules(preset.values);
    const diffs = [];
    for (const entry of HOUSE_RULE_WIKI_ENTRIES) {
      if (norm[entry.key] !== RAW_D35_RULES[entry.key]) {
        diffs.push({
          key: entry.key,
          title: entry.title,
          valueLabel: formatHouseRuleValue(entry, norm[entry.key]),
        });
      }
    }
    return {
      id: preset.id,
      label: preset.label,
      description: preset.description,
      isActive: activePresetId === preset.id,
      diffCount: diffs.length,
      diffs,
    };
  });

  const categories = HOUSE_RULE_WIKI_CATEGORIES.map((cat) => {
    const catEntries = HOUSE_RULE_WIKI_ENTRIES.filter((e) => e.category === cat.id);
    const sectionMap = new Map();

    let catActiveCount = 0;
    for (const entry of catEntries) {
      const currentValue = rules[entry.key];
      const rawValue = RAW_D35_RULES[entry.key];
      const defaultValue = DEFAULT_HOUSE_RULES[entry.key];
      const isModified = currentValue !== rawValue;
      if (isModified) catActiveCount += 1;

      const options = Array.isArray(entry.options)
        ? entry.options.map((opt) => ({
            ...opt,
            descriptionHtml: inlineTextToHtml(opt.description),
            isCurrent: opt.value === currentValue || String(opt.value) === String(currentValue),
            isRaw: opt.value === rawValue || String(opt.value) === String(rawValue),
          }))
        : [];

      const relatedEntries = (entry.related || [])
        .map((rk) => ENTRY_BY_KEY.get(rk))
        .filter(Boolean)
        .map((re) => ({ key: re.key, title: re.title }));

      const searchParts = [
        entry.key,
        entry.title,
        entry.section,
        entry.summary,
        entry.details,
        entry.raw,
        ...(entry.tags || []),
        ...(entry.examples || []),
        ...options.flatMap((o) => [o.label, o.description]),
      ];

      const viewEntry = {
        ...entry,
        currentValue,
        currentLabel: formatHouseRuleValue(entry, currentValue),
        rawLabel: formatHouseRuleValue(entry, rawValue),
        defaultLabel: formatHouseRuleValue(entry, defaultValue),
        isModified,
        detailsHtml: inlineTextToHtml(entry.details),
        rawHtml: inlineTextToHtml(entry.raw),
        examplesHtml: (entry.examples || []).map(inlineTextToHtml),
        options,
        hasOptions: options.length > 0,
        relatedEntries,
        hasRelated: relatedEntries.length > 0,
        searchText: searchParts.join(" ").toLowerCase(),
      };

      if (!sectionMap.has(entry.section)) {
        sectionMap.set(entry.section, { title: entry.section, entries: [] });
      }
      sectionMap.get(entry.section).entries.push(viewEntry);
    }

    return {
      ...cat,
      activeCount: catActiveCount,
      totalCount: catEntries.length,
      sections: Array.from(sectionMap.values()),
    };
  });

  const multiplierPreview = [1, 2, 3, 4].map((count) => ({
    count,
    mult: computeClassCountXpMultiplier(count, true),
    label: `${computeClassCountXpMultiplier(count, true)}×`,
  }));

  return {
    isGM: Boolean(opts.isGM),
    version: String(opts.version || ""),
    activeCount,
    totalCount,
    activePresetId,
    activePresetLabel: activePresetId ? HOUSE_RULE_PRESETS[activePresetId]?.label : "Custom",
    activeXpCurve: rules.xpCurve,
    activeXpCurveLabel: XP_CURVE_LABELS[rules.xpCurve] || rules.xpCurve,
    classXpCountMultiplier: Boolean(rules.classXpCountMultiplier),
    presets,
    categories,
    extraControls: HOUSE_RULE_EXTRA_CONTROLS,
    guides: HOUSE_RULE_WIKI_GUIDES.map((g) => ({
      ...g,
      stepsHtml: g.steps.map(inlineTextToHtml),
    })),
    xpTableRows: buildCombinedXpTable(1),
    crXpRows: buildCrXpComparisonTable(),
    multiplierPreview,
  };
}

/**
 * Filter wiki entries by text query, category id ("all" or specific id), and active-vs-RAW flag.
 * Returns a list of matching entry keys.
 * @param {ReturnType<typeof buildHouseRulesWikiData>} wikiData
 * @param {{ query?: string, category?: string, activeOnly?: boolean }} [filter]
 * @returns {string[]}
 */
export function filterHouseRulesWikiEntries(wikiData, { query = "", category = "all", activeOnly = false } = {}) {
  const q = String(query || "").trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const catFilter = category && category !== "all" ? String(category) : null;
  const matched = [];

  for (const cat of wikiData.categories || []) {
    if (catFilter && cat.id !== catFilter) continue;
    for (const sec of cat.sections || []) {
      for (const entry of sec.entries || []) {
        if (activeOnly && !entry.isModified) continue;
        if (tokens.length && !tokens.every((t) => entry.searchText.includes(t))) continue;
        matched.push(entry.key);
      }
    }
  }
  return matched;
}

/**
 * Convert a heading string into a GitHub-flavored Markdown anchor slug.
 * @param {string} text
 * @returns {string}
 */
function toAnchor(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s/g, "-");
}

/**
 * Generate the complete `docs/HOUSE-RULES.md` document from the single-source-of-truth catalog.
 * @returns {string}
 */
export function renderHouseRulesWikiMarkdown() {
  const data = buildHouseRulesWikiData(DEFAULT_HOUSE_RULES);
  const lines = [];

  lines.push("<!-- AUTO-GENERATED by tools/generate-house-rules-wiki.mjs from module/helpers/house-rules-wiki.mjs. Do not edit by hand. -->");
  lines.push("");
  lines.push("# CTS 3.5e SRD — House Rules Wiki");
  lines.push("");
  lines.push(`Complete reference for all **${data.totalCount} configurable house rules**, **${data.presets.length} presets**, table/deck sources, deep-dive guides, and XP advancement tables in **CTS 3.5e SRD**.`);
  lines.push("");
  lines.push("## Opening in Foundry VTT");
  lines.push("");
  lines.push("- **House Rules settings:** Sidebar (gear) → **Settings** → **House Rules**, or **ESC → Configure Settings → House Rules** (or `game.ctsdnd35.openHouseRules()`). GMs can edit and apply presets; players view active rules read-only.");
  lines.push("- **In-game searchable wiki:** Click **Wiki** in the House Rules window header, click **House Rules Wiki** under **Help and Documentation** in the Settings sidebar, or run `game.ctsdnd35.openHouseRulesWiki()` in a macro/console. The in-game wiki highlights every rule that differs from strict 3.5e RAW in your current world.");
  lines.push("");
  lines.push("## Contents");
  lines.push("");
  lines.push("- [Presets](#presets)");
  for (const cat of data.categories) {
    lines.push(`- [${cat.label}](#${toAnchor(cat.label)}) (${cat.totalCount})`);
  }
  lines.push("- [Additional Controls & GM Tools](#additional-controls--gm-tools)");
  lines.push("- [Deep-Dive Guides](#deep-dive-guides)");
  lines.push("- [XP & CR Reference Tables](#xp--cr-reference-tables)");
  lines.push("");

  // Presets
  lines.push("## Presets");
  lines.push("");
  lines.push("| Preset | Active vs RAW | Summary |");
  lines.push("|--------|--------------:|---------|");
  for (const p of data.presets) {
    lines.push(`| **${p.label}** (\`${p.id}\`) | ${p.diffCount} | ${p.description} |`);
  }
  lines.push("");

  for (const p of data.presets) {
    if (!p.diffs.length) continue;
    lines.push(`### ${p.label} — Differences from RAW`);
    lines.push("");
    for (const d of p.diffs) {
      lines.push(`- [${d.title}](#${toAnchor(d.title)}): **${d.valueLabel}**`);
    }
    lines.push("");
  }

  // Categories & rules
  for (const cat of data.categories) {
    lines.push(`## ${cat.label}`);
    lines.push("");
    lines.push("| Rule | Setting Key | RAW 3.5e | CTS Default |");
    lines.push("|------|-------------|----------|-------------|");
    for (const sec of cat.sections) {
      for (const e of sec.entries) {
        lines.push(`| [${e.title}](#${toAnchor(e.title)}) | \`${e.key}\` | ${e.rawLabel} | ${e.defaultLabel} |`);
      }
    }
    lines.push("");

    for (const sec of cat.sections) {
      lines.push(`### ${sec.title}`);
      lines.push("");
      for (const e of sec.entries) {
        lines.push(`#### ${e.title}`);
        lines.push("");
        lines.push(`> ${e.summary}`);
        lines.push("");
        lines.push(`- **Key:** \`${e.key}\` | **RAW:** ${e.rawLabel} | **CTS Default:** ${e.defaultLabel}`);
        lines.push("");
        lines.push(e.details);
        lines.push("");
        lines.push(`**RAW 3.5e:** ${e.raw}`);
        lines.push("");

        if (e.hasOptions) {
          lines.push("| Option | Details |");
          lines.push("|--------|---------|");
          for (const opt of e.options) {
            const rawTag = opt.isRaw ? " *(RAW)*" : "";
            lines.push(`| **${opt.label}**${rawTag} | ${opt.description} |`);
          }
          lines.push("");
        }

        if (e.examples && e.examples.length) {
          lines.push("**Examples:**");
          for (const ex of e.examples) {
            lines.push(`- ${ex}`);
          }
          lines.push("");
        }

        if (e.hasRelated) {
          const relLinks = e.relatedEntries.map((r) => `[${r.title}](#${toAnchor(r.title)})`).join(", ");
          lines.push(`**Related:** ${relLinks}`);
          lines.push("");
        }
      }
    }
  }

  // Extra controls
  lines.push("## Additional Controls & GM Tools");
  lines.push("");
  for (const ctrl of data.extraControls) {
    lines.push(`- **${ctrl.title}** (${ctrl.keys.map((k) => `\`${k}\``).join(", ")}): ${ctrl.description}`);
  }
  lines.push("");

  // Guides
  lines.push("## Deep-Dive Guides");
  lines.push("");
  for (const g of data.guides) {
    lines.push(`### ${g.title}`);
    lines.push("");
    lines.push(g.intro);
    lines.push("");
    g.steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
    lines.push("");
  }

  // XP & CR tables
  lines.push("## XP & CR Reference Tables");
  lines.push("");
  lines.push("### Level Advancement Curves (1× Base)");
  lines.push("");
  lines.push("Cumulative XP required to reach each level. When **Per-Class XP Multiplier** (`classXpCountMultiplier`) is enabled, multiply these values by `1×` (1 class), `1.5×` (2 classes), `2×` (3 classes), `2.5×` (4 classes), etc.");
  lines.push("");
  lines.push("| Level | 3.5e SRD | PF1e — Fast | PF1e — Medium | PF1e — Slow |");
  lines.push("|------:|---------------:|------------:|--------------:|------------:|");
  for (const row of data.xpTableRows) {
    lines.push(`| ${row.level} | ${row.d35} | ${row.pf1Fast} | ${row.pf1Medium} | ${row.pf1Slow} |`);
  }
  lines.push("");

  lines.push("### Monster Flat XP by CR (Auto-Fill Defaults)");
  lines.push("");
  lines.push("| CR | 3.5e SRD (CR) | Pathfinder 1e (CRB Table 12-2) |");
  lines.push("|---:|---------------:|-------------------------------:|");
  for (const row of data.crXpRows) {
    lines.push(`| ${row.cr} | ${row.d35Formatted} | ${row.pf1Formatted} |`);
  }
  lines.push("");

  return lines.join("\n");
}
