# 3.5e SRD Mechanics — Gap Analysis

This document maps **3.5e SRD mechanics** against **CTS 3.5e SRD** in one consolidated pass. Use it for roadmap and prioritization. CTS implements **SRD/OGL** rules and the house rules in this system.

**Legend**

| Status | Meaning |
|--------|---------|
| **Present** | Implemented in templates/code/packs at a usable level |
| **Partial** | Data or UI exists; rule is incomplete, manual, or pack-dependent |
| **Missing** | No meaningful first-class support |

**Code pointers (common)** — `module/documents/actor.mjs`, `module/helpers/config.mjs`, `module/helpers/progression-rules.mjs`, `module/hooks/actor-character-mechanics.mjs` (Con→HP), `module/sheets/actor-sheet.mjs`, `module/apps/character-wizard.mjs`, `module/apps/level-up-wizard.mjs`, `module/utils/trade-modifiers.mjs`, item sheets under `templates/item/`, character partials `templates/actor/parts/actor-identity.hbs`, `actor-ability-adjustments.hbs`, `actor-combat.hbs`.

---

## Executive summary

CTS-DND-35 automates most of what happens at the table: character creation and level-up, core class features, weapon combat and maneuvers, about two thirds of SRD spells, magic items, monsters, and common hazards.

**Present** means the rule changes numbers or resolves in play. **Partial** means it is incomplete, manual, or only a calculator in the Combat tab Rules list (`module/helpers/phb-rest.mjs`).

Shared code: modifiers in `module/helpers/item-changes.mjs` and `rules-apply.mjs`, per-area rules in `module/helpers/ext/` and `module/hooks/ext/`. Manual checklist: [`CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md`](./CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md).

---

## 1. Character fundamentals

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Ability scores & modifiers | **Present** | Effective score → `mod = floor((effective−10)/2)`; **`effective`** accounts for polymorph base, damage/drain/aging, optional fractional **bonus** (`actor.mjs`, ability-adjustments partial) |
| Ability damage / drain / burn | **Present** | Tracked per ability, applied by poisons, spells, and monster attacks, and healed on rest. |
| Hit points (current / max / temp / nonlethal) | **Present** | Sheet inputs, tracked temp HP, automatic vitality states, dying checks, and massive damage. |
| Constitution changes & HP | **Present** | Base Con edits adjust HP (`actor-character-mechanics.mjs`). Con damage, drain, and buffs adjust HP temporarily (`world-health.mjs`). |
| Level (total) | **Present** | Sum of **class** item levels (`actor.mjs`) |
| Experience points & next level | **Present** | XP thresholds through epic levels, ECL, and combat XP awards. |
| Favored class / multiclass XP penalty | **Present** | Favored class and prestige classes are exempt. Each other class more than one level behind costs 20%. |
| Race (SRD quick picks) | **Present** | Built-in SRD races, including the psionic races, with ability adjustments and traits. |
| Size category | **Present** | `traits.size`; feeds AC size mod & grapple; default **reach** table in **`CTSDND35.sizeReachFt`** (`config.mjs`) |
| Reach by size / creature | **Present** | Default reach by size with an override; used for attacks and threatened squares. |
| Speed — land / fly / swim / climb / burrow | **Present** | All five modes. Armor and load reduce speed; modifiers can grant a new mode. |
| Alignment | **Present** | Stored; used in **feat** prereq checks |
| Deity, gender, biography, notes | **Present** | Narrative fields |
| Age, height, weight, eyes/hair | **Present** | **`system.details`**: `age`, `height`, `weight`, `eyes`, `hair` — Identity partial (+ NPC bio partial) |
| Languages | **Present** | **`details.languages`** text with a catalog picker + **`details.literate`** (Yes/No) |
| Vision & senses (darkvision, low-light, etc.) | **Present** | Stored senses feed token vision and detection modes. |
| Level drain / negative levels | **Present** | Each negative level costs 5 HP and −1 on attacks, saves, checks, and caster level. Permanent loss after a failed save is applied by the GM. |
| Creature type / subtype (PC) | **Present** | Filled from race or stat block; drives immunities and favored enemy checks. |
| Humanoid subtype / racial traits as flags | **Present** | Core racial traits apply automatically, including conditional bonuses such as +2 against poison. |
| Polymorph / wild shape “replacement stats” mode | **Present** | Wild shape and polymorph spells apply a bestiary form's stats, size, speed, and attacks. A manual override remains. |
| Aging bonuses & penalties (optional v3.5 tables) | **Present** | Optional aging table adjustments. |
| Fractional ability scores (effects that grant +2 vs +1) | **Present** | **`abilities.<key>.bonus`** with fractional **`step`** on sheet; effective uses **`floor(value + bonus − penalties)`** |
| Temporary HP sources (spells, rage) separate tracking | **Present** | Spell temp HP expires with its source. Rage adjusts max HP and reverts. |

**Testing §1:** step-by-step checklist → [`CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md`](./CHARACTER-FUNDAMENTALS-TEST-CHECKLIST.md).

---

## 2. Classes, leveling, multiclass, prestige

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Class as **Item** | **Present** | Levels, BAB progression type, tied to wizards |
| BAB derived from all class levels | **Present** | Tables in `config.mjs`; summed in `actor.mjs` |
| Fractional BAB / saves (optional variant) | **Present** | Optional fractional progression per actor or house rule. |
| Base saves from class + level | **Present** | Class items’ high/low saves (core classes use SRD lines while the compendium stub is untouched) sum into Fort/Ref/Will; misc bonus stays manual (`actor.mjs`) |
| Hit dice / HP at level 1 & beyond | **Present** | Both wizards compute HP per level. |
| Max HP vs rolled HP history | **Partial** | The wizards compute HP. No per-level roll history is kept. |
| Skill points per level | **Present** | Skill budgets in both wizards. |
| Human bonus skill point at 1st | **Present** | Included in the wizard skill budget. |
| Max ranks (class / cross-class) | **Present** | `getSkillRankCap` |
| Class skill flags on sheet | **Present** | Per-skill class checkbox |
| Cross-class max half-ranks ceiling | **Present** | Via cap formula; sheet editing can still error |
| Starting wealth / gear at level 1 | **Present** | Class starting gold and gear packages in the character wizard. |
| Wealth-by-level for higher starts | **Present** | Wealth by level for higher-level starts. |
| Level drain affecting effective level for abilities | **Partial** | Caster level drops. Other level-based abilities use full level. |
| Prestige classes | **Present** | Prerequisites are checked and "+1 level of existing class" advances casting (`progression-advancement.mjs`). |
| Class feature grants by level (automated) | **Present** | Features are granted by level. Core class features work from class levels with controls on each class tab (`classes-rules.mjs`). |
| Gestalt | **Present** | Best BAB and saves per level when enabled. |
| NPC class vs PC class | **Present** | NPC classes use their own progressions. |
| Monster racial HD vs class levels | **Present** | Racial HD add BAB, saves by type, and HP. |
| Spellcasting progression metadata | **Present** | Per-class tables, preparation mode, and half caster level for paladins and rangers. |
| Multiclass spellcaster “combined slots” (UM rules) | **Partial** | An optional combined slot pool. |
| Familiar / animal companion / mount as linked actors | **Present** | Familiars, animal companions, and special mounts are built from bestiary stats and scale with the master (`classes-forms.mjs`). |
| Rebuilding / alternative class replacement levels | **Partial** | The character wizard can rebuild a character. Alternate class features are not modeled. |

---

## 3. Skills

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Full SRD skill list | **Present** | `CTSDND35.skills`, including Autohypnosis, Psicraft, Use Psionic Device, and Knowledge (Psionics). Extra skills appear after import. |
| Trained-only skills | **Present** | Untrained attempts ask for confirmation; untrained Knowledge is capped at 10. |
| “Rank 0” trained-only retry behavior | **Partial** | Untrained attempts are gated. Retry limits are left to the table. |
| Ranks, ability mod, misc, **total** | **Present** | `actor.mjs` `_prepareSkills` |
| Circumstance / competence / insight bonuses (typed) | **Present** | Typed skill bonuses in the modifier editor stack by type. |
| Class skill vs cross-class **cost** | **Present** | Level-up charges 2 points per rank for skills outside the class being leveled. |
| Skill synergies | **Present** | Five ranks in the source skill add +2 on the core 3.5e SRD pairs (Bluff to Diplomacy / Intimidate / Sleight of Hand, Tumble to Balance and Jump, and the other core pairs). The bonus is inside the skill total; hover the total for the amount |
| Armor check penalty on skills | **Present** | Equipped armor ACP is subtracted in `_prepareSkills`. |
| Double armor penalty (e.g. Swim) | **Present** | Swim uses twice the armor check penalty. |
| Fatigue / encumbrance to skills | **Present** | Fatigue and exhaustion change Str and Dex. Encumbrance is inside the armor check penalty. |
| Tools & masterwork tools | **Partial** | Some tools grant bonuses; most are manual. |
| Skill tricks / substitution (non-SRD supplements) | **Partial** | A manual list that adds +2 to named skills. |
| Taking 10 / Taking 20 | **Present** | Take 10 and Take 20 modes on the Skills tab. |
| Distractions forbidding take 10 | **Present** | The distracted toggle disables Take 10. |
| Aid another | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Opposed checks (Bluff vs Sense Motive, etc.) | **Present** | Opposed mode rolls against the targeted creature. |
| Retry rules / special durations | **Missing** | Left to the table. |
| Individual skill APIs (e.g. Craft income, Decipher page/week) | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Appraise tied to **trade** pricing | **Missing** | Merchant prices do not use Appraise. |
| Knowledge checks vs DC tables | **Present** | Monster knowledge checks by type and HD (`monster-knowledge.mjs`). |
| Survival (track, endure elements, forecast) DC scaffolding | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Use Magic Device (emulate ability score / race / alignment) | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Speak Language / literacy (if using house list) | **Present** | Languages are bought with skill points in the wizards; literacy is tracked. |
| Use Rope, Swim with armor | **Partial** | Swim doubles the armor penalty. Use Rope is a plain check. |
| Jump runs off moved speed (restriction) | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Balance / Tumble vs narrow surface DCs | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |

---

## 4. Feats, traits, class features

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| **Feat** items & list | **Present** | Character sheet list |
| Prerequisite parser | **Present** | Feat and prestige prerequisites are parsed and checked. |
| Prereq: spellcasting / caster level / specific spells known | **Present** | Caster level and spell requirements are evaluated. |
| Prereq: race type (e.g. Undead) / creature subtype | **Partial** | Race names are checked; creature type requirements are partly manual. |
| Fighter bonus feat slots / scaling | **Present** | Bonus feats are granted, including two picks on shared levels. |
| Wizard bonus metamagic / item creation lists | **Present** | Wizard bonus feats are filtered in the wizards. |
| Stacking rules (same-source bonuses) | **Present** | Buffs, gear, and custom modifiers share one typed bonus pool (`rules-apply.mjs`). |
| Metamagic feats | **Present** | Empower, Maximize, Extend, Enlarge, Widen, Heighten, Quicken, Still, and Silent. |
| Item creation feats | **Present** | Crafting checks the feat and spends gold and XP (`gear-craft.mjs`). |
| Leadership / cohort / followers | **Partial** | Score, cohort level, and followers are computed. Followers are not created. |
| Passive numeric bonuses from feats | **Present** | Common numeric feats apply. Active combat feats such as Cleave and Stunning Fist work. Many epic and psionic feats remain text. |
| **Feature** items (class features) | **Present** | Core class features are automated and described. Others apply parsed or custom modifiers. |
| **Race** items | **Present** | Built-in races apply traits; imported races apply parsed or custom modifiers. |
| Alternate racial traits / subraces | **Partial** | Imported races work; no dedicated alternate-trait swap. |
| Regional / background feats (if used) | **Partial** | Imported feats apply parsed bonuses. |
| Flaws / traits (UA-style, optional) | **Present** | Common flaws apply penalties and grant a bonus feat. |

---

## 5. Combat — attacks & damage

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| **Weapon** / **attack** items | **Present** | Types exist |
| Melee attack bonus decomposition | **Present** | BAB, ability, size, enhancement, feats, and modifiers. |
| Str vs Dex on melee (finesse, rapier exception) | **Present** | Weapon Finesse and the finesse list use Dex when it is higher. |
| Off-hand light weapon penalties | **Present** | Off-hand weapons use the light and heavy two-weapon table. |
| Ranged attacks | **Present** | Range increments, shooting into melee, and ranged feats. |
| Range increments & cumulative −2 | **Present** | Weapon details field. One increment is no penalty |
| Projectile vs thrown weapon rules | **Present** | Thrown weapons add Str; thrown from melee is detected by distance. |
| Iterative attacks (BAB −5, −10, …) | **Present** | Weapon and attack items roll each iterative; off-hand and secondary natural attacks stay a single strike (`combat-rules.mjs`) |
| Natural weapons & secondary attacks | **Present** | Multi-attacks such as 2 claws roll each attack; monsters have a full attack action. |
| Primary / secondary natural attack BAB offset | **Present** | The Secondary natural flag on the weapon applies −5. |
| Unarmed strike & monk progression | **Present** | Monk damage by level, flurry with full BAB, ki strike, and Improved Unarmed Strike. |
| Touch attacks / ranged touch | **Present** | Touch and ray spells roll against touch AC before applying. |
| Holding charge / touch spell through weapon | **Partial** | A chat button reapplies a spell. Channeling through weapons is manual. |
| Critical threat / confirmation / multiplier | **Present** | Threats confirm on hits only; extra dice are not multiplied. |
| Keen / Improved Critical stacking limits | **Present** | Keen and Improved Critical do not stack unless the house rule allows it. |
| Damage rolls & chat cards | **Present** | Chat cards show a breakdown and apply damage with undo. |
| Damage types (B/S/P) & energy types | **Present** | Physical types matter for DR; energy types for resistance. |
| Half damage on successful save (spells) | **Present** | Half on a save, with evasion and improved evasion. |
| Precision damage (sneak attack, etc.) | **Present** | Sneak attack from all SRD classes; blocked by immunity, concealment, and fortification. |
| Critical immunity / fortification interaction | **Present** | Type immunity and fortification negate crits. |
| Nonlethal damage | **Present** | Tracked separately through every apply path. |
| Splash weapons (alchemy, etc.) | **Present** | Alchemist's fire, acid, holy water, tanglefoot bag, and thunderstone. |
| Weapon size / inappropriate size | **Present** | −2 per size step away from the wielder. Powerful Build (Half-Giant, Goliath, or the named trait) uses a weapon one size larger with no penalty. |
| Reach weapon “dead zone” (10 ft. no adjacent) | **Present** | Minimum reach is enforced for reach weapons. |
| Two-weapon fighting penalties | **Present** | Two-weapon penalties and feats. |
| Manyshot / Rapid Shot / Flurry linkage | **Present** | Toggles for Rapid Shot, Manyshot, and flurry. |
| Power Attack / Combat Expertise sliders | **Present** | Combat tab values, capped by BAB and the feat |
| Charge attack bonus / AC penalty | **Present** | Posture select on the Combat tab |
| Fighting defensively / total defense modifiers | **Present** | Posture select |

---

## 6. Combat — AC, saves, resistances

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| AC (normal) | **Present** | Derived from all components. |
| Touch AC | **Present** | Derived line |
| Flat-footed AC | **Present** | Derived line |
| Lose Dex to AC (when applicable) | **Present** | Conditions and flat-footed remove Dex; uncanny dodge is honored. |
| Dodge, deflection, insight, sacred, profane, luck, misc AC | **Present** | Typed AC buckets reset each pass and accept buffs and Active Effects. |
| Max Dex bonus from armor | **Present** | Lowest equipped armor `maxDex` caps Dex to AC |
| Multiple armor pieces equipped edge case | **Present** | Only the best armor and shield bonus applies. |
| Shield spell / force effects | **Present** | Shield and mage armor apply typed bonuses. |
| Saving throws (Fort / Ref / Will total) | **Present** | Derived totals. |
| Saving throw bonuses by source | **Present** | Typed save bonuses share one pool. |
| Circumstance bonuses on saves (good/neutral/evil aura, etc.) | **Present** | Conditional `vs:` bonuses apply automatically to matching saves. |
| Damage reduction (DR) | **Present** | The attack chat subtracts the highest DR row the weapon does not bypass. Rows do not stack |
| DR bypass materials / alignment / magic | **Present** | Weapon enhancement or the Magic flag, Material, and Alignment are matched against the bypass text. A dash bypass is never skipped |
| Energy resistance / immunity | **Present** | Resistance and immunity reduce damage. |
| Vulnerability / healing amp for energy | **Present** | Vulnerability adds 50%. |
| Spell resistance (SR) | **Present** | Checked per target for single and area spells. |
| Hardness & object HP | **Present** | Object hardness reduces damage. |
| Attacking objects / breaking doors | **Present** | Break DC checks on object actors. |
| Miss chance (concealment / blur / displacement) | **Present** | Concealment rolls a miss chance. |
| Incorporeal 50% miss vs nonmagical | **Present** | 50% miss chance against corporeal magic; nonmagical attacks fail. |
| Fortification (crit immunity %) | **Present** | Rolls to negate crits and sneak attack. |

---

## 7. Combat — actions, movement, positioning

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Initiative order | **Present** | Foundry combat + sheet initiative roll |
| Initiative modifiers (feat, familiar, etc.) | **Present** | Feats, familiars, and modifiers. |
| Flat-footed until first turn | **Present** | Automatic at combat start until the creature acts. |
| Turn structure (standard / move / swift / immediate / full-round) | **Partial** | Actions are spent automatically and warn when exhausted. Immediate actions are not tracked separately. |
| Full-round action lock (no 5-ft step) | **Partial** | Tracked with warnings only. |
| Delay / ready | **Present** | Delay and Ready reorder initiative. |
| Charge, withdraw, run, tumble through threatened squares | **Partial** | Charge and withdraw are supported. Run and tumbling through are manual. |
| Run ×4 speed & straight-line limit | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| 5-foot step | **Present** | A 5-foot step action that avoids provoking. |
| Difficult terrain (half speed) | **Present** | The terrain select halves land speed. |
| Hampered movement (climb/swim/balance) | **Missing** | Left to the table. |
| Grappling rules (initiate, hold, pin, damage, escape) | **Present** | Opposed grapple with pin, damage, and escape. |
| Grapple size modifier table | **Present** | Size is included in the grapple modifier. |
| Trip, bull rush, overrun, disarm, sunder, feint | **Present** | All maneuvers roll both sides and apply outcomes. |
| Improved Trip / Stand from prone interactions | **Partial** | Improved Trip applies. Standing from prone does not provoke automatically. |
| Mounted combat | **Present** | The Mount tab links a mount, applies mount speed, and rolls Ride tasks. Mounted melee gets +1 against a smaller unmounted foe. |
| Mounted archery / charge / leap | **Present** | Mount gait sets the ranged penalty. Mounted Archery halves it. A charging lance doubles damage, and Spirited Charge triples it. Leap is a Ride DC 15 task. |
| Reach weapons & threatened squares | **Present** | Threatened squares follow reach. |
| Flanking (+2 melee) | **Present** | Detected from token positions. |
| Soft cover from allies (Precise Shot gate) | **Present** | Shooting into melee is −4 without Precise Shot. |
| Attacks of opportunity | **Present** | Leaving a threatened square prompts an attack on the mover. |
| Provoking: casting in threat, ranged in threat, movement | **Present** | Casting, ranged attacks, and movement provoke. |
| Tumble through threatened (vs AoO) | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Cover / concealment modifiers | **Present** | Manual cover selection gives AC and Reflex bonuses. |
| Higher ground, squeezing | **Partial** | Higher ground +1. Squeezing is manual. |
| Teleport / dimension door & AoOs | **Partial** | A teleported flag skips movement checks. |
| Underwater combat penalties | **Present** | Underwater attack penalties. |

---

## 8. Conditions, healing, death

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| **Buff** item type | **Present** | Buffs carry modifiers and expire by round or world time. |
| SRD condition catalog (applied effects) | **Present** | Core conditions change stats and are listed in the rules reference. |
| Foundry **Active Effects** driving mods | **Partial** | Active Effects show token icons. Modifiers come from buffs and the Changes editor. |
| Condition duration (rounds / minutes / Dismissible) | **Present** | Timed conditions count down in combat. |
| Fatigued / exhausted track | **Present** | Status checkboxes apply the Str, Dex, and speed penalties. Exhausted replaces fatigued. |
| Shaken / frightened / panicked | **Present** | Fear is −2 and the conditions do not stack. |
| Confused / fascinated | **Partial** | Confused rolls behavior each turn. Fascinated is a marker. |
| Nauseated / sickened | **Present** | Sickened is −2. Nauseated blocks attacks. |
| Stunned / dazed / helpless | **Present** | Dazed and stunned block attacks. Helpless uses Dex −5 and −4 AC against melee. |
| Paralyzed / petrified | **Present** | Treated as helpless. |
| Sleeping / unconscious | **Present** | Unconscious is helpless. |
| Prone modifiers (melee vs ranged) | **Present** | −4 melee attack, −4 AC against melee, +4 against ranged. |
| Invisible / blind | **Present** | Attack bonus, denied Dex, and miss chances. |
| Deafened / silence interaction | **Present** | −4 initiative and 20% verbal spell failure. |
| Poison & disease (frequency, DC track) | **Present** | SRD tables with initial and secondary saves, incubation, and daily checks (`afflictions.mjs`). |
| Ability damage / drain over time | **Present** | Ongoing afflictions advance with time and rest. |
| Energy drain stacking | **Present** | Negative levels stack. |
| Stable / dying / dead | **Present** | 10% stabilization per round in combat and first aid. |
| Coup de grâce auto-hit / crit | **Present** | Automatic crit and Fortitude save. |
| Massive damage Fort save | **Present** | Follows the massive damage house rule. |
| Natural healing / long-term care | **Present** | Rest heals by Hit Dice, with long-term care. |
| Fast healing / regeneration | **Present** | Both tick each turn; regeneration converts damage to nonlethal. |
| Raise dead / resurrection / restoration (spell effects) | **Partial** | Common restoration spells apply; level loss details are partly manual. |
| Construct / undead immunity bundles | **Present** | Type immunities apply to spells, poison, and conditions. |

---

## 9. Equipment & inventory

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Weapons, armor, shields, goods | **Present** | Item types + sheets |
| Equipped flag (armor/shield) | **Present** | Feeds AC |
| Multiple weapon equip / main-hand off-hand | **Present** | Main and off hand assignment. |
| Weapon stats (damage, crit, type, reach flags in data?) | **Present** | Damage, crit, type, and reach in data. |
| Armor stats (bonus, max Dex, ACP, arcane spell failure, speed) | **Present** | All armor fields in data. |
| Masterwork (+1 nonmagical) | **Present** | +1 attack. |
| Magic enhancement (+1 armor / weapon) | **Present** | +N on weapons and armor. |
| Enhancement bonus caps & stacking with MW | **Present** | Enhancement replaces masterwork. |
| Ghost touch / holy / axiomatic weapon props vs DR | **Present** | Special abilities add damage and DR bypass. |
| Material (cold iron, silver, adamantine) | **Present** | Materials bypass DR and change armor properties. |
| Adamantine bypass hardness | **Present** | Choose adamantine when damaging an object. |
| Weapon sizing & handedness | **Present** | Damage scales with size; handedness affects Str. |
| Double weapons / two-bladed swords | **Present** | Double weapons work with two-weapon fighting. |
| Ammunition & consumption | **Present** | Optional consumption and recovery after combat. |
| Thrown weapon returning / replenishing | **Partial** | A returning flag skips consumption. |
| Charges / per-day item uses | **Present** | Charges and daily uses, restored on rest. |
| Staff / wand / potion identification | **Present** | Potions, scrolls, wands, and staves cast their spells. |
| Weight & encumbrance | **Present** | Carried weight and the load band are on the Inventory tab. The load band, speed tier, and check penalty are also on the Combat tab. |
| Load limits by Strength | **Present** | Carrying capacity comes from Strength. |
| Medium / heavy encumbrance penalties | **Present** | Medium and heavy load reduce speed and add the check penalty. |
| Body slots (ring ×2, head, eyes, …) | **Present** | Slots are filled from item names; conflicts warn. |
| Slotless / combining rules | **Partial** | Slotless items are allowed. Combining items is manual. |
| Drawing / sheathing / dropping | **Missing** | Left to the table. |
| Breaking / sundering gear | **Present** | Sunder damages the held weapon. |
| Inventory sort / container nesting | **Present** | Inventory lists backpacks, sacks, pouches, and magic bags as containers. Gear can be dragged in, put in from the row, taken out, and the lists can be sorted by type, name, or weight. |

---

## 10. Spells & divine casting

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| **Spell** items & per-level lists | **Present** | Per-class spell lists. |
| Spell preparation (Vancian) | **Present** | Preparation limits, enforcement on cast, and re-preparation on rest. |
| Spellbook / known spells list per class | **Present** | Spells are assigned to a casting class. |
| Spontaneous casting (known spells / slots) | **Present** | Casting a spontaneous spell spends the metamagic-adjusted slot. |
| Spell slots per level | **Present** | Per-class slots. |
| Bonus spells from high ability | **Present** | Core 3.5e SRD bonus spells table added only for spell levels the class can already cast (`bonusSpellsForScore`) |
| Domain spell slots | **Present** | Domain slots in the Spellcasting Window. |
| Specialist wizard forbidden schools | **Present** | Specialization picker with an extra slot per level. |
| Caster level (global per class) | **Present** | Per class, including prestige advancement. |
| Penetration vs SR (Spell Penetration feats) | **Present** | The spell card rolls 1d20 + caster level + Spell Penetration. |
| Spell DC (10 + level + ability) | **Present** | Shown per spell and per slot; click a spell to post DC and an arcane failure check |
| Heightened / empowered metamagic adjusted DC & level | **Present** | Heighten raises DC and slot; Empower scales effects. |
| Spell resistance check | **Present** | Rolled per target from the sheet and the Spellcasting Window. |
| Concentration (DC = 10 + damage + spell level, etc.) | **Partial** | Defensive casting is automated. Concentration after damage is a calculator. |
| Defensive casting option | **Present** | Rolled on cast, including Combat Casting. |
| Components V / S / M / F / DF / XP | **Present** | Components gate failure; costly components and XP are deducted. |
| Arcane spell failure chance | **Present** | Bards ignore light armor. |
| Divine focus / inexpensive material defaults | **Partial** | Stored on spells only. |
| Somatic components in grapple | **Partial** | Flagged on the spell. |
| Counterspells | **Present** | Ready a counterspell against the next enemy spell. |
| Dispel magic / greater dispel checks | **Present** | Targeted and area dispels remove effects. |
| Buff stacking (same spell multiple times) | **Present** | The same buff does not stack. |
| Persistent / metamagic rods | **Missing** | Metamagic rods have no automation. |
| Swift / immediate action spells | **Partial** | Quicken spends a swift action. |
| Summon lists & augmented summons | **Present** | SRD summon lists create tokens that expire. |
| Antimagic field / dead magic areas | **Partial** | Tracked as an effect on the caster only. |
| Domains & domain spells | **Present** | Domain choices and spells. |
| Turn / rebuke undead | **Present** | Uses are enforced and targets can be turned or destroyed. |
| Turning damage / destruction thresholds | **Present** | Exact SRD table. |
| Divine metamagic / divine feats | **Missing** | Not automated. |
| Divine spell morality (cleric alignment) | **Missing** | Left to the table. |
| Paladin / ranger spell lists by level | **Present** | Class lists and half caster level. |

---

## 11. Psionics (SRD Expanded — if used)

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Power **Item** compendium | **Present** | `srd-powers` compendium. About 200 powers have hand-built effects (`subsystems-powers.mjs`). |
| Power points (reserve / spend / regain) | **Present** | Pool with bonus points, spending on manifest, refill on rest. |
| Manifester level / discipline | **Present** | Manifester level and key ability per class. |
| Display / augment | **Present** | Augmentation capped by manifester level, psionic focus, and common metapsionic feats. |
| Power resistance vs powers | **Present** | Checked like spell resistance. |
| Psi-like abilities ( monsters ) | **Partial** | Handled as spell-like abilities. |
| Dorjes / power stones / cognizance crystals | **Partial** | Some psionic items work; most are manual. |
| Wild surge / enervation (class variants) | **Present** | Wild surge, enervation, surging euphoria, mind blades, and psicrystals. |

---

## 12. Monsters & NPCs

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| **NPC** actor sheet | **Present** | Includes trade / factions tab |
| Challenge Rating field | **Present** | Stored and used for XP. |
| Encounter EL / mixed CR calculator | **Present** | Correct EL math and an encounter generator in GM Tools. |
| Monster ability scores & skills | **Present** | Parsed from stat blocks. |
| Monster type / subtype traits (construct, undead, swarm…) | **Present** | Type and subtype immunities and defenses. |
| Special attacks & qualities | **Present** | Common special attacks resolve (`monster-specials.mjs`). One-off abilities stay text. |
| Breath weapon DC (10 + ½ HD + Con) automation | **Present** | Breath weapons resolve saves and damage. |
| Spell-like abilities per day | **Present** | Daily uses per ability. |
| Treasure type / encounter loot tables | **Present** | SRD treasure tables by level, with real output. |
| Advancement by HD / templates | **Present** | Advance Hit Dice on NPC sheets and 14 templates. |
| Half-celestial / half-fiend / lich template toggles | **Present** | Templates apply stat changes. |
| Summoned creatures / generic tokens | **Present** | Summons come from the bestiary. |
| Mob rules / swarm math | **Partial** | Swarm damage is supported; mob rules are not. |
| Bestiary compendium | **Present** | `srd-monsters` pack |

---

## 13. Environment & hazards

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Falling damage | **Present** | Falling action with Tumble, Jump, and water. |
| Falling object damage | **Present** | In GM Tools. |
| Suffocation / drowning | **Present** | Hazard actions on the Status tab. |
| Fire / cold environmental damage | **Present** | Hazard actions. |
| Lava / acid immersion | **Present** | Hazard actions. |
| Starvation / thirst / forced Con damage | **Partial** | Available as hazard checks; days without food are tracked by hand. |
| Extreme heat / cold (Fort cycles) | **Partial** | Single hazard checks; cycles are manual. |
| Light sources vs darkvision radius | **Present** | Light sources and token vision. |
| Magical darkness vs mundane light | **Partial** | A lighting preset; no interaction rules. |
| Weather & forced saves | **Partial** | Some weather hazards. |
| Wind effects on ranged attacks / flight | **Missing** | Not automated. |
| Traps (Search / Disable / Reflex) | **Present** | 68 SRD traps with search, disable, and trigger. |
| Haunts / encounters tied to scenes | **Missing** | Not automated. |

---

## 14. Social play & downtime

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Diplomacy / Gather Information DC scaffolding | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| NPC attitude track (hostile → helpful) | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Sense Motive vs Bluff | **Present** | Opposed check. |
| Intimidate / demoralize | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Perform / bardic performance hooks | **Present** | Bardic music performances. |
| Urban encounters / reputation | **Partial** | A reputation field and urban encounter filter. |
| Research / knowledge library downtime | **Missing** | Not automated. |
| Training for new languages or ranks (time + gold) | **Missing** | Not automated. |
| Spell research / item crafting downtime | **Partial** | Item crafting works. Spell research does not. |

---

## 15. Economy & CTS-specific systems

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Currency (cp/sp/gp/pp) | **Present** | Actor field |
| Selling gear (half base price, masterwork, magic) | **Present** | Merchants buy at a configurable rate. |
| Trade goods / gems / art objects | **Present** | Gems and art from the treasure generator. |
| Loans / letters of credit / banks | **Missing** | Not automated. |
| Craft / Profession income | **Partial** | A standalone calculator in the Combat tab Rules list (`phb-rest.mjs`). It posts text and changes nothing on the sheet. |
| Item crafting cost & time (feats + spells) | **Present** | Crafting spends gold and XP. |
| Treasure allocation | **Partial** | Treasure goes to a chest or one actor. |
| Party loot sheet / merchant actor | **Present** | Loot and merchant windows. |
| **Faction** items & Gear % stacking | **Present** | Trade buyer modifiers |
| Race-based buyer/seller trade % | **Present** | NPC sheet + `computeGearPricePercentTotal` |
| Item pricing helpers | **Present** | Crafting price formulas. |
| Cost adjustment by settlement size (optional house rule) | **Partial** | Merchant multipliers. |

---

## 16. Canvas, tokens & Foundry integration

| Topic | Status | Notes / gaps |
|-------|--------|----------------|
| Token ↔ actor link | **Present** | Foundry default |
| Vision modes on token | **Present** | Foundry; not driven by 3.5 sense aggregation |
| Darkvision / low-light radius from actor | **Present** | Token vision follows senses. |
| Multi-token linked summons | **Present** | Summons are owned by the caster's player. |
| Elevation / flight bands | **Missing** | Not automated. |
| Grid diagonal policy (3.5 style) | **Present** | System setting enforces 5-10-5 option |
| Enforce 5-ft square scale | **Present** | World setting option in system init |
| Template placement / areas | **Present** | Templates select targets. |
| Measured templates & spell areas | **Present** | Persistent areas reapply common effects. |
| Walls / doors blocking LoS & movement | **Partial** | Foundry walls; cover is chosen by hand. |
| Ruler & waypoints (movement audit) | **Present** | Foundry core |

---

## 17. UX, macros & authoring

These rows track table tools such as threat overlays, formula helpers, ammunition, treasure, and token senses.

| Capability | CTS status |
|------------|------------|
| Threatened-area overlay & reach-aware melee | **Present** | Threat rings and reach checks. |
| Automatic flanking / threat detection at attack time | **Present** | Detected at attack time. |
| Formula builder / `@variable` picker on item fields | **Partial** | Formulas accept `@str`, `@level`, and similar. No picker. |
| Equipment slot enforcement + bonus slots from effects | **Partial** | Conflicts warn. |
| Advanced ammunition (no consume / ammo damage riders) | **Partial** | Consumption is optional; no ammo riders. |
| NPC treasure blocks & treasure generator hooks | **Present** | Treasure generator with ratings. |
| Optional heavy combat tracker (actions, AoOs, buff ticks) | **Present** | Action tracking, AoOs, and per-turn ticks. |
| Encounter / initiative extensions beyond core Foundry | **Present** | Delay, Ready, and surprise rounds. |
| Compendium drag-drop onto sheet | **Present** | Foundry + your item types |
| System hooks documented for macro authors | **Partial** | Extension points are documented in `rules-extensions.mjs` and `rules-shared.mjs`. |

---

## 18. Suggested roadmap (ordered)

1. **Concentration** — Roll concentration automatically when a caster is damaged.
2. **Remaining spells** — Utility spells and metamagic rods.
3. **Skill uses** — Aid another, demoralize, and Diplomacy tied to NPC attitude.
4. **Movement** — Running, tumbling through threatened squares, and standing from prone.
5. **Feats** — More epic, divine, and psionic feats.
6. **Downtime** — Craft and Profession income, training, and research.

---

## 19. Maintaining this document

- After shipping a feature, change **Missing** → **Partial** → **Present** and add the owning path (`module/…`, `templates/…`).
- Add a **Non-goals** subsection if you intentionally stay theatre-of-the-mind for some rows.

---

## 20. Appendix — optional / non-SRD scope

These are **common 3.5-era extensions**; track only if you officially support them.

| Topic | Default stance |
|-------|----------------|
| Epic levels / epic feats | **Partial** — epic attack and save bonuses, XP, and content. Many epic feats are text only |
| Imported meldshaping classes | **Present** — soulmeld effects scale with essentia and binds (`module/helpers/subsystems-incarnum.mjs`) |
| Imported invocation and infusion classes | **Present** — blast shapes and essences, invocation effects, infusions, and craft reserve. About half of infusions have effects (`module/helpers/warlock-essences.mjs`, `infusion-effects.mjs`) |
| Imported martial adept classes | **Present** — strikes, boosts, counters, stances, and per-class recovery (`module/utils/martial-runtime.mjs`) |
| Imported binder, mystery, and utterance classes | **Present** — binding checks, mystery uses, and Truespeak checks with parsed effects (`module/utils/subsystems-pact.mjs`) |
| Setting-specific classes | **Import only** |
| Void hulls, spell helms, unusual mounts | **Import** — `docs/import-void-travel.json` and `docs/import-exotic-mounts.json`. Helm, air envelope, and gravity-plane mechanics are on the vehicle sheet. |
| Optional variant rules already flagged as house rules | **Case-by-case** |

---

*CTS-DND-35 mechanics audit (expanded).*
