# Changelog

Player-facing notes for each CTS 3.5e SRD release. Newest versions are first.

GitHub Releases, Foundry's changelog link, and the in-game Update Log all use this file.
When shipping a new version, add a section at the top before tagging.

**Disclaimer:** This system ships 3.5e SRD content. When the update log names a non-SRD race, feat, class, spell, or other option, that note is about functionality being fixed so the option works after you add the information yourself through the importer.

Notes for 0.14.91 and earlier were reconstructed from each release's commit messages.

## [0.56.0] — 2027-01-02

### Classes and leveling

- Core class features now work in play, with controls on each class tab. Martial maneuvers imported as spells work as maneuvers. Existing characters get them automatically. These include rage, bardic music, wild shape, ki strike, smite evil, lay on hands, favored enemy, combat style, evasion, uncanny dodge, trap sense, and rogue special abilities.
- Turn undead uses the SRD table, stops when no uses remain, and can turn, rebuke, or destroy targeted undead.
- Animal companions, familiars, and paladin mounts are built from bestiary creatures and grow with their master. Familiars grant their master's benefit.
- Core class features show rules summaries, and the Leadership feat adds a panel with your score, cohort level, and followers.
- Level-up grants the +1 ability increase every fourth level and both feats when a general feat and a bonus feat fall on the same level. Repeatable feats such as Toughness can be taken again.
- Skills that belong only to another of your classes cost 2 points per rank at level-up. Druids and other classes no longer receive companion animals as starting gear. Delete any such items from existing characters.
- Prestige classes advance the spellcasting of an existing class. Each caster's class tab has a Caster level panel for adjustments, and spells picked in the wizards belong to the class that learned them.
- Paladins and rangers cast at half their class level. Adepts, assassins, blackguards, and imported casters now spend spell slots.
- More prestige class prerequisites are checked, and requirements that need a judgment call ask for confirmation.
- Prestige classes are exempt from the multiclass XP penalty. Epic characters get epic attack and save bonuses and the standard XP thresholds, and racial Hit Dice add saves and hit points.
- Maenad, Xeph, Dromite, and Blue are available as built-in races.

### Combat

- Trip, bull rush, overrun, disarm, sunder, grapple, and feint roll both sides and apply the outcome. Grappling supports pinning, damage, and escape.
- A new Combat actions panel on the Combat tab and in the Combat Window adds Delay, Ready, 5-foot step, Withdraw, shooting into melee, splash weapons, and coup de grace.
- Cleave, Dodge, Mobility, Spring Attack, Whirlwind Attack, Shot on the Run, Stunning Fist, Deflect Arrows, Precise Shot, Combat Reflexes, and the improved maneuver feats now work.
- Attacks of opportunity target the creature that provoked them. Casting, ranged attacks, and maneuvers can provoke.
- Combatants start flat-footed until their first turn, and actions are spent as you use them. The Surprise button in the combat tracker starts a surprise round. World settings can turn off action tracking, automatic flat-footed, provoking actions, and automatic shooting into melee.
- Weapon and armor nonproficiency penalties apply automatically to characters. The Proficiencies panel on the Combat tab can add proficiencies or turn penalties off.
- Sneak attack dice from prestige and imported classes count, and concealment and fortification block sneak attack. Uncanny dodge and improved uncanny dodge protect the defender.
- Prone, pinned, deafened, helpless, blinded, invisible, incorporeal, and confused apply their full effects. Cover adds its Reflex bonus, and massive damage follows its house rule.
- Fixed light weapon and finesse detection, flurry of blows, Point Blank Shot, higher ground, Improved Trip, alchemical silver against damage reduction, plant immunity to critical hits, and combined charge and critical multipliers.
- Extra damage dice are no longer multiplied on a critical hit. Sheet attacks confirm only threats that hit, the chat apply button keeps nonlethal damage nonlethal, and spent ammunition can be recovered after combat.
- Mounted archery is penalized only on a double move or a run. The Mount tab has a double-move gait.

### Spells

- 478 SRD spells now have automatic effects, up from 223. Each target gets its own touch attack, spell resistance check, and save, including evasion and situational bonuses.
- Conditions and temporary hit points from spells expire on time. A Spell effects panel on the Status tab lists active effects and lets you end them.
- Fixed saves for spells such as Hold Monster, Deep Slumber, Delayed Blast Fireball, and Meteor Swarm, and stopped utility spells such as Teleport and Web from dealing damage. Partial saves, Sleep, Scare, Ice Storm, and Flame Strike resolve correctly.
- Cure spells harm undead, inflict spells heal them, and creature immunities apply.
- Maximize, Enlarge, and Widen Spell work, and Quicken Spell uses a swift action. Combat Casting adds +4, and bards ignore spell failure from light armor.
- Dispel Magic removes effects on a target or in an area. You can ready a counterspell, and clerics and druids can convert prepared spells.
- Summoning spells offer the SRD lists, apply celestial and fiendish templates, and place tokens that leave when the spell ends. Personal spells such as Mirror Image apply to the caster. Polymorph spells apply a chosen form, and spells such as Magic Weapon enchant a chosen item.
- Common persistent spell areas reapply their effects when a creature enters or starts its turn there.
- Specialist wizards choose a school and get an extra slot per level. Casting without a prepared spell or slot asks first, costly components and XP are deducted after confirmation, and a long rest restores preparations.

### Magic items and gear

- More than 1,400 magic items have working effects, including copies already in inventories. A Magic items panel on the Inventory tab holds their controls.
- Potions, oils, scrolls, wands, and staves cast their spells and spend charges. Cloaks of Resistance give the bonus in their name.
- Weapon and armor special abilities and materials apply their effects. Add them on the item's Details tab or drop them onto the sheet.
- Item sheets have a multi-row Modifiers editor with formulas, bonus types, and conditions. Bonuses of the same type from gear, buffs, and custom modifiers no longer stack, and situational bonuses such as +2 against poison apply when they fit.
- Craft item checks the required feat, spends gold and XP, and creates or enchants the item. Body slots are filled in automatically and conflicts show a warning.

### Monsters

- Monster base attack, grapple, AC, and natural attacks match their stat blocks. Monsters already in your worlds pick up most of these fixes.
- The Monster attacks panel on the NPC Combat tab rolls full attacks and uses special attacks such as improved grab, rend, trample, gaze, swallow whole, and frightful presence. Poison, drain, and ability damage apply on a hit.
- Creature type immunities, fast healing, and regeneration are filled in, and each spell-like ability tracks its own uses.
- Advance Hit Dice under Monster tools on the Features tab previews and applies advancement. Build attacks from stat block creates attacks for imported NPCs, one at a time or in bulk from GM Tools.
- Added the Phrenic, Pseudonatural, and Paragon Creature templates.

### Health, skills, and GM tools

- Dying creatures roll to stabilize each round in combat, and first aid is available on the Status tab. Fast healing and regeneration tick each turn.
- Negative levels cost 5 hit points each, and Constitution damage, drain, and buffs change maximum hit points. Rest heals by Hit Dice.
- SRD poisons and diseases track saves, incubation, and recovery over time. Falling and environmental hazards are on the Status tab and in GM Tools.
- The Skills tab supports Take 10, Take 20, opposed checks against a target, and checks against a DC. Untrained attempts at trained-only skills ask first.
- The treasure generator follows the SRD tables and can fill a loot chest. The encounter generator uses corrected encounter levels, filters by terrain and type, and places tokens.
- 68 SRD traps can be found, disabled, and triggered. Objects use hardness and break checks, and auras affect allies or enemies in range.
- A 3.5e Rules Reference journal is available from GM Tools and the Status tab.

### Psionics and imported classes

- Manifesting a power spends power points and lets you augment it. Most SRD powers now have effects, and psionic classes use the right ability and power limits.
- Psionic focus, metapsionic feats, wild surge, the soulknife mind blade, and psicrystals work from the class tab.
- Imported warlock, artificer, martial adept, meldshaping, binder, shadowcaster, and truenamer classes apply their abilities in play, with controls on each class tab.

## [0.55.0] — 2027-01-02

- GMs can push settings to players from the new Player Settings button in the Settings sidebar. Send performance, sheet layout, combat bar, and other per-player options to everyone or to chosen players.
- Pushed settings can apply once or stay locked until the GM releases them. Players who are offline receive them at their next login.
- Worlds with large imported compendiums load much faster. Login now downloads only imported deities, and imported soulmelds load when a character needs them.
- Recalculating characters is faster, which speeds up login and sheet updates in worlds with many NPCs.

## [0.54.0] — 2027-01-02

- Clicking anywhere on the collapsed party window opens it again. Dragging the collapsed bar still moves it, and the window keeps its normal height when you reopen it.
- Character and NPC sheets have a Resistances tab for damage reduction, energy resistance, immunities, and vulnerabilities.
- Mount and riding controls have their own Mount tab on character and NPC sheets.
- Carried weight is shown on the Inventory tab and no longer appears on the Combat tab.

## [0.53.0] — 2027-01-02

- Character sheets open in the Tabs on Top layout by default. Click Classic Layout in the sheet's title bar to switch back.

## [0.52.0] — 2027-01-02

- Combat XP now goes only to actors listed in the party window. To include someone, check List in the party window on their Factions tab. If the party window is empty, no one receives combat XP.
- Every party member starts selected in the XP window, including members who were not in the fight. Uncheck anyone who should skip that award.

## [0.51.0] — 2027-01-02

- Character sheets have an optional Tabs on Top layout. Click Tabs on Top in the sheet's title bar to move the tabs to the top and give each tab the whole window. The character header moves into the Stats tab, which also shows touch AC, flat-footed AC, BAB, grapple, and weapon damage. Classic Layout switches back.
- Players can talk to an NPC by double-clicking its token or using Talk on the token HUD. The Talk window shows that NPC's biography.
- Faction items can price goods by faction relations. Turn on Price by faction relations on a faction's Trade tab to set a discount or markup for each customer faction. Fill in races adds the usual attitudes between known races.

## [0.50.0] — 2027-01-02

- NPC sheets put the Factions tab after Features, with the other character tabs.

## [0.49.0] — 2027-01-02

- Character and NPC sheets have a Factions tab for faction membership, prices, and reactions.
- The party window starts empty. A GM lists someone with List in the party window on that actor's Factions tab. Party faction membership still changes prices and reactions.

## [0.48.0] — 2027-01-01

- Spiked chain and other reach weapons use their real reach, including a spiked chain's ability to strike adjacent foes. Ranged and thrown weapons use their range increment against the live target distance, and the weapon sheet has a Range (ft) field.
- Skill Focus and Weapon Focus add their bonuses when the feat is stored as a feature. Weapon Focus also matches names such as Chain, spiked with Spiked Chain.
- Two-Weapon Defense adds its shield bonus to AC while two weapons or a double weapon are equipped, and the combat tab lists that bonus.
- The character wizard and level-up wizard require the listed base save for feats such as Giant's Toughness. That check uses the base save, not the total after ability modifiers.

## [0.47.0] — 2027-01-01

- Improved Initiative now adds its +4 initiative bonus when a class grants it as a feature, including imported writeups that name the feat without the usual +4 sentence. Superior Initiative still uses the higher bonus, and the two do not stack.

## [0.46.0] — 2027-01-01

- The character wizard and level-up wizard show the Domains step for Cleric again when an imported cleric class stores no domain slots. Cleric subclasses use that same domain step.
- Imported races keep their natural armor bonus on the sheet.

## [0.45.0] — 2026-12-30

- Hovering a token shows a damage estimate such as Uninjured, Wounded, Bloodied, or Critical. The party window shows that same estimate in place of exact hit points.

## [0.44.0] — 2026-12-30

- Adding someone to a faction keeps the chosen actor selected, so Add can place every remaining character and NPC in the faction. There is still no member limit.

## [0.43.0] — 2026-12-30

- The Party faction has no member limit. The party window lists every Party faction member, shows the count in the header, and scrolls when the window is shorter than the party.

## [0.42.0] — 2026-12-30

- The party window lists only characters and NPCs in the Party faction. Each row keeps the portrait, name, hit points, and armor class aligned, including after the window is resized.

## [0.41.0] — 2026-12-30

- The party window can be moved and resized. Drag the title bar or the collapsed pill to place it, and drag the corner grip to change its size. The window remembers that layout. It still starts docked above the player list until you move it.

## [0.40.0] — 2026-12-30

- Crusader, swordsage, and warblade maneuvers can be initiated from the class tab or by clicking the maneuver. A strike rolls an equipped melee weapon when the writeup calls for a melee attack, extra damage dice are rolled, and the maneuver is expended until recovered. Recover Maneuvers refreshes expended maneuvers. Boosts such as Burning Blade add their extra melee damage until the end of the turn.
- Martial stances start off. Enter Stance applies the stance's listed AC, attack, and damage changes, including extra melee damage dice such as Punishing Stance. Leave Stance turns those changes off. Only one stance is active, or two for a 20th-level warblade.
- Warblade Battle Clarity adds Intelligence to Reflex saves while the warblade is not flat-footed, up to warblade level. Uncanny Dodge keeps Dexterity to AC while flat-footed. Battle Ardor adds Intelligence to critical confirmation rolls, and Battle Cunning adds Intelligence to melee damage against a flanked or flat-footed foe. Swordsage Quick to Act adds its initiative bonus, and AC Bonus adds Wisdom to AC in light armor with no shield. Crusader Indomitable Soul adds Charisma to Will saves.
- Granted martial adept class features keep the class writeup instead of a blank grant note. Greater Insightful Strike and other maneuvers whose names contain a class-feature word can be picked.

## [0.39.0] — 2026-12-29

- NPC sheets have a Quests tab. Turn on quest giving, then add each quest's title, details, and reward. Players open the quest window from the sheet, the token HUD, or by double-clicking a quest giver who is not also a merchant. Accepting a quest needs a selected player character or an assigned character. The GM marks the quest complete, and Complete and pay hands the listed gold from the NPC to that character.

## [0.38.0] — 2026-12-29

- House Rules can set item weight from 0% to 100%. Carried load, inventory weights, container capacity, and vehicle cargo use that percentage of each item's listed weight. 100% is the default. Item sheets still show the listed weight.
- The party window sits in the bottom left above the player list and shows party portraits, HP, AC, and conditions. You can collapse it, hide it, open a sheet, or center the camera on a token. The Settings Party button shows or hides it.
- Opening a monster sheet or the Cast screen restores missing breath weapons and spells from the matching SRD monster or the actor writeup. Breath weapons written as 100-ft. lines and cones are recognized.

## [0.37.0] — 2026-12-29

- Item sheets open with the item portrait, name, and type chips. Description sits beside quantity, weight, and price. Weapons, armor, and equipment also show Equipped and Identified there. The other item details stay on the Details tab.

## [0.36.0] — 2026-12-29

- Breath weapons are used from the Cast screen. Breathe aims the cone or line outward from the creature, then every creature in that area is hit automatically, the same way Fireball hits its area. Each target rolls the listed save, and a successful save halves energy damage. Character and NPC sheets have a Cast button, and the combat bar Cast button stays available for a creature that has a breath weapon. A half-dragon breath with no shape yet asks for a 30-ft cone or a 60-ft line.

## [0.35.0] — 2026-12-28

- Breath weapons on dragons, other monsters, and half-dragons are usable attacks. The Combat window shows Breathe, rolls the listed damage, and uses the listed save. Targeted tokens roll that save, and energy resistance applies. Opening the sheet adds a missing breath weapon or fills in a blank damage or DC. Applying Half-Dragon adds the breath weapon. Removing the template removes it. The attack sheet lists the save, save DC, half damage on a successful save, and a breath-weapon checkbox.
- Shadow Creature grants one extra special ability per 4 Hit Dice, minimum one. The Character Wizard asks you to choose those abilities before finishing. Applying the template also asks. Opening the sheet on a creature that already has the template asks if a choice is still missing, and extra dumped options are removed. Re-import `docs/import-shadow-creature.json` to pick up the updated choice list.
- Leaving a threatened square prompts an attack of opportunity for the threatened opponent. The check uses reach, helpless and similar conditions, remaining attacks of opportunity, and whether the tokens are opponents. Teleporting or displacing does not prompt. The prompt goes to the opponent's owner, or to the GM if no owner is connected.

## [0.34.0] — 2026-12-28

- Bonus languages can be any language except secret languages such as Druidic. A dwarf, catfolk, or other race with a listed bonus-language set can still pick Elven or another language outside that list. The Character Wizard, Level-up Wizard, and character sheet language lists use that same rule.
- Teleport pads are drawn by dragging on the map, so a pad can be a rectangle such as 1×3, 2×2, or 1×2, up to 20 squares on a side. The pad list and edit dialog show width and height. Older square pads keep their size.
- Linked pads with the same width and height keep the square the token entered. Pads of different sizes still arrive at the destination center.

## [0.33.0] — 2026-12-27

- Crusader, swordsage, and warblade pick maneuvers and stances in the Character Wizard and Level-up Wizard from imported Tome of Battle features. The class tab shows how many are known, readied, and stances against the class limits, and Choose Maneuvers and Stances opens the same picker.
- The feat type filter lists Fighter Bonus Feat and General as separate choices when an imported feat uses both. The feat list always shows a feat whose prerequisites are not met, with the reason, so you can plan. Level-up lists Improved Critical when the gained fighter level reaches base attack bonus +8.
- A creature template reads its level adjustment from the stored field, the writeup, or an ECL line when the field is blank. Applying that template then adds the numeric LA. The template sheet shows the LA delta.
- Fortitude, Reflex, and Will still add Constitution, Dexterity, and Wisdom when a save has no ability stored.

## [0.32.0] — 2026-12-27

- The Character Wizard race list nests alternate races under the parent, the same way variant classes nest. Moon Elf and Wood Elf appear under Elf. Drow nests under Elf, duergar under Dwarf, and svirfneblin under Gnome.
- Race and domain pickers list names first. The writeup, granted power, and domain spells load when you select that entry.
- A feature can be marked as an ability that turns on or off. The Status tab and Features tab show On or Off. While the ability is on, its concealment applies, and its stored bonuses count.
- Applying Shadow Creature adds Shadow Blend as a feature that starts off. Turning it on gives 50% concealment. Opening the sheet on a character that already has the template also adds Shadow Blend if it is missing. Re-import `docs/import-shadow-creature.json` to pick up the updated Shadow Blend feature.

## [0.31.0] — 2026-12-26

- An applied creature template adds its skill bonuses while it remains on the character. The template sheet lists those bonuses. Shadow Creature grants +6 Move Silently.
- Applying a template that lists spell-like abilities puts those abilities on the character. They appear in the Spellcasting window and use the listed caster level. Removing the template removes those abilities. Opening Spellcasting on a character that already has the template also adds any missing abilities.
- Shadow Creature can be imported from `docs/import-shadow-creature.json`.

## [0.30.0] — 2026-12-26

- The Character Wizard opens on abilities and identity without waiting for compendium packs. Feat lists again show the feat type, and searching for two weapon finds Two-Weapon Fighting.
- Character creation uses the same general-feat progression as level-up. A fighter can take the Two-Weapon Fighting chain, and Improved Critical still asks for a weapon. Filling every feat slot shows a warning instead of silently ignoring the click.
- Compendium Search shows matches as packs finish indexing and keeps the list scroll position. Hit point, movement, and other ordinary actor updates no longer restart the search index.

## [0.29.1] — 2026-12-26

## [0.29.0] — 2026-12-26

- After a large import, the Character Wizard, Level-up Wizard, and Add Item lists open without loading every feat, spell, or class writeup. Clicking an entry still shows its writeup.
- Compendium Search starts indexing again if a previous load was interrupted. A pack that never finishes indexing no longer leaves Search stuck.

## [0.28.0] — 2026-12-26

- The Inventory tab lists backpacks, sacks, pouches, and magic bags as containers. Gear can be dragged onto a bag or put in from the item row, taken out, and sorted by type, name, or weight. A bag of holding, handy haversack, or portable hole does not add the weight of its contents to carried load.
- Looting a packed bag moves its contents with it. Take all keeps items in the same containers.
- A rider can link a mount on the Combat tab, ride it, and roll Ride tasks. While mounted, land speed comes from the mount. Mounted melee gets +1 against a smaller unmounted foe. Mount gait sets the ranged penalty, Mounted Archery halves it, a charging lance doubles damage, and Spirited Charge triples it.
- GM Tools can add SRD horses, ponies, donkeys, mules, riding dogs, saddles, saddlebags, feed, barding, carts, wagons, carriages, sleds, and ships. Carts, wagons, and ships are vehicle actors with cargo, crew, and travel speed. Void hulls and unusual mounts can be imported from the docs folder.
- Two-Weapon Fighting still applies when the imported feat name uses a space instead of a hyphen. Oversized Two-Weapon Fighting treats a one-handed off-hand weapon as light. Ambidexterity reduces the two-weapon penalty by 2 on each hand.
- When a 3.5 feat and a 3.0 reprint share a name, Compendium Search and the feat pickers keep the 3.5 copy. The feat type filter still matches imported types such as Fighter Bonus Feat, General. Search no longer stalls on Indexing after a large import that duplicates thousands of names.

## [0.27.0] — 2026-12-26

- Compendium Search and the Character Wizard work again after a large import. Search no longer loads every pack's full writeups just to compare duplicate names.
- Imported flaws and traits go into their own 3.5e Flaws and 3.5e Traits compendiums. Flaws and traits already stored with feats move into those packs when the GM loads the world.
- Compendium Search lists Flaws and Traits, and the category row no longer includes All. Type a name to search, or pick a category to browse it.
- Updating an existing import shows progress while documents are rewritten, instead of staying on the name check.

## [0.26.0] — 2026-12-26

- After the world loads, the GM importer again updates imported pack names and bestiary art.
- Attack and spell chat cards still show apply damage, heal, save, and spell resistance buttons.
- Drawing the scene no longer writes a compatibility warning for character sheets that are not open.

## [0.25.0] — 2026-12-26

- Importing a large JSON file continues through the feature pack instead of stalling after the feat list. The progress line keeps moving while existing names are skipped.
- After import, catalog weapons stored as equipment are still repaired, without loading every imported item first.
- An inactive companion race pack no longer logs a pack-index error when the world loads.

## [0.24.0] — 2026-12-26

- Rebuilding a character in the Character Wizard keeps imported flaws. Flaw names still match when the imported spelling differs, such as Slow (flaw), Murky-Eyed, and Meagre Fortitude.
- The character sheet GM tools can add a flaw. Importing a flaw list, or a feat whose name ends in (flaw), marks that entry as a flaw so it appears in the flaw picker.
- Meager Fortitude, Murky-Eyed, and the other Unearthed Arcana flaws still apply their penalties when the imported name uses the book spelling.
- SRD bestiary monsters now use their printed ability scores, armor class, hit points, attacks, saves, skills, and spells.

## [0.23.0] — 2026-12-26

- Taking Spell Focus, Skill Focus, Weapon Focus, and the other feats that need a school, skill, or weapon now asks for that choice. The pick is stored on the feat and shown in the feat name. Spell Focus can be taken again for a different school.
- Imported catalog weapons that were stored as equipment are converted into weapons with their damage. Compendium search keeps the weapon copy when the same gear also exists as equipment.

## [0.22.0] — 2026-12-25

- Attack and spell chat cards can apply damage or healing, roll a save, and check spell resistance against a targeted token.
- Gear sheets store identification, wand and staff charges, containers, and formula Changes such as `floor(@level/2)+@str`.
- New item types are aura, enhancement, and material. New actor types are trap and object.
- Settings includes GM Tools for statblock import, treasure, encounters, crafting quotes, formulas, familiars, and SRD extras such as journals, schools, buffs, materials, and a sample trap and door.
- The Party window shows player-character hit points and armor class.
- Leaving a threatened square can prompt an attack of opportunity. A poisoned weapon posts a Fortitude save. After combat, half of expended ammunition is recovered.
- Token vision follows darkvision, blindsight, tremorsense, and scent.
- An imported race keeps its racial traits and can take ability adjustments from another copy of that race.

## [0.21.0] — 2026-12-24

- Melee weapons such as the ranseur, short sword, wakizashi, and katana are melee weapons again, so the attack adds Strength to damage.
- Martial and exotic weapons keep that proficiency. A critical listed as ×3 threatens on 20. Arrows, bolts, and other ammunition are equipment.
- Classes use the base attack bonus and saving throws from their advancement tables. A 1st-level samurai, and the other classes that had started with medium base attack and low saves, now use the printed values.
- Opening the character sheet repairs a weapon or class that was already on the character.

## [0.20.0] — 2026-12-23

- Armor check penalties from the equipment list now apply. Chain shirt and the other armors and shields show their penalty in the item wizard, on the inventory line, and on skill totals. Swim takes double that penalty.
- The Inventory tab says Equipped or Not equipped, shows each item's weight, and shows carried weight, the current load, and the light, medium, and heavy limits. A bar under those numbers fills from green to red as carried weight approaches the heavy-load limit.
- The Skills tab says whether a check penalty comes from worn armor or from the weight being carried.
- The Combat window lists weapon attacks separately from special attacks. Trip, disarm, sunder, and bull rush can be rolled from that list.
- Sneak attack is offered when the attacker is flanking, in the target's rear blind spot, or the target is denied its Dexterity bonus. A ranged sneak attack applies within 30 feet. Hovering a token shows the rear blind spot.
- Class special attacks appear on the character sheet Attacks list and in the Combat window.
- Press A to attack and C to cast. If the character sheet was also using C, that shortcut moves to S. Token movement stays on the arrow keys.

## [0.19.0] — 2026-12-23

- Trip, disarm, sunder, and bull rush include size, weapon grip, and Powerful Build. Disarm uses the size difference against the targeted creature. The chat card shows the d20 and each modifier.
- Powerful Build is recognized from the race, the racial trait, or the race writeup, and a weapon one size larger is still used without the size penalty.
- A class that begins play with specific weapons grants those weapons when the character is created or the sheet is opened. The starting merchant lists those weapons when they are missing from the catalog.
- An area spell that applies a debuff or condition and deals no damage leaves party members unaffected. Damaging area spells still affect every creature in the area.
- The selected-spells list in the character wizard and the level-up wizard scrolls when the list is long.

## [0.18.0] — 2026-12-22

- Imported spellcasting classes show their spells in the character wizard and on the class tab.
- A class that automatically knows every spell on its list receives those spells when the character is created or leveled, and when the sheet is opened.
- Class features from an imported advancement table are granted with the class. A class touch attack, such as Charnel Touch, appears on the Attacks list.
- A spell level listed as 0 still counts as a spell level the class can cast, including bonus spells.
- When two copies of the same spell are present, the spell keeps every class listed on either copy.

## [0.17.0] — 2026-12-22

- Racial traits are granted with the race and listed on the Features tab.
- Powerful Build, including Half-Giant and Goliath, lets the character use a weapon one size larger without the size penalty and grapple as one size larger.
- Naturally psionic races add their bonus power points.
- Changing a weapon's size on the weapon sheet or in the item wizard updates its damage and weight.
- The starting-character merchant can sell weapons and armor in a chosen size. Weapon damage and weight change with size, and armor cost and weight follow the size table. The regular merchant is unchanged.
- Imported skills, races, deities, and class starting gold are used after that content is imported.
- Built-in starting gold and deity lists cover the SRD classes and deities.

## [0.16.0] — 2026-12-22

- The shipped compendiums now include SRD classes, feats, and skills only. Unearthed Arcana variant classes, character flaws, incarnum classes, and supplement feats are no longer in the release.
- Built-in races are the SRD races, the SRD monsters used as races, Elan, and Half-Giant. Other races appear after you import them.
- Imported races still use their language profiles, and the Character Wizard shows an imported race description when the system has no built-in blurb.
- Opening a skill reference also checks imported skill compendiums and world items, so a private-table skill can still open after import.
- Imported variant classes, flaws, Able Learner, Master Linguist, Knowledge Devotion, warlock, artificer, and incarnum still work after you add that content yourself.

## [0.15.0] — 2026-12-21

- Version increment only. Game rules and sheet behavior are unchanged from 0.14.136.

## [0.14.136] — 2026-12-21

- Always-on bonuses now include initiative penalties, grapple bonuses, darkvision range changes, hit-point changes per level, and melee attack and damage adjustments
- Class advancement tables stored as plain text still grant speed, damage reduction, saves, and similar benefits at the level that lists them
- Load-gated class speed, such as Fast Movement, checks the character's current load
- Imported Hero Lab races use the darkvision range in their scripts, and racial save and dodge bonuses from those scripts apply on the sheet

## [0.14.135] — 2026-12-21

- Always-on bonuses from feats, classes, and races are read from the rules text, so extra hit points, skill bonuses, saves, speed, and similar benefits apply without typing them in by hand
- Imported feats, classes, and races keep their rules text and any stored Hero Lab scripts, and the sheet applies the always-on numbers those scripts grant
- Class features that raise Armor Class, damage reduction, natural armor, or saves apply at the level that grants them
- Situational bonuses, such as a bonus that works only against one foe or only while fighting defensively, stay off the always-on totals

## [0.14.134] — 2026-12-21

- The Update Log now includes a disclaimer: non-SRD options named in these notes are functionality fixes, and those options work after you add the information yourself through the importer

## [0.14.133] — 2026-12-21

- Kobolds and spellscales count as dragonblood, so feats that require that subtype (such as Dragon Tail and Dragon Wings) are available
- Spellscales automatically know Common and Draconic
- Draconian (Baaz), Draconian (Kapak), and Draconian (Bozak) are playable races
- Imported races use their listed automatic and bonus languages during character creation

## [0.14.132] — 2026-12-21

- Giant's Toughness adds +9 hit points, and Dwarf's Toughness, Dragon's Toughness, and Epic Toughness add their hit points as well
- Toughness, including those variants, now updates max HP when the feat is added or removed
- If a character already had those extra hit points entered by hand, subtract them once so they are not counted twice

## [0.14.131] — 2026-12-21

- Skills tab columns (Abi, Mod, Ranks, and the bonus fields) line up with their headers again

## [0.14.130] — 2026-12-21

- Dragontouched lets you qualify for draconic feats as a sorcerer of your character level (for example Draconic Heritage)
- Dragontouched and Draconic Heritage also count as the dragonblood subtype for feat prerequisites
- Class level prerequisites written as "Sorcerer level 1 or higher" are checked correctly

## [0.14.129] — 2026-12-21

- Character and Level Up wizards open class, feat, and spell lists much faster after large imports
- Pickers read pack indexes instead of loading every full Item document up front
- Class availability is computed once per refresh, and feat/spell catalogs load only when those steps need them

## [0.14.128] — 2026-12-21

- Generic imported labels like "Druid Variant" or "Fighter Variant" are hidden from class subclasses entirely (even when they have rules text)
- Named variants such as Druidic Avenger still nest under their parent class

## [0.14.127] — 2026-12-21

- Empty imported shells named like "Druid Variant" or "Fighter Variant" no longer show as subclasses under the parent class
- Named variants such as Druidic Avenger still nest normally; a bare "X Variant" entry only nests once it has real rules text

## [0.14.126] — 2026-12-21

- GMs open **Import Data** from the Settings sidebar (next to House Rules), not from Actors or Items

## [0.14.125] — 2026-12-21

- The CTS 3.5 data importer is built into the system — no separate importer module needed
- GMs can load a JSON file, SQL dump, or SQLite database into `3.5e` category compendiums
- Worlds that used the old importer module keep their existing import packs; the separate module can be disabled

## [0.14.124] — 2026-12-21

- Welcome screen opens when you load into a world, with links to System Help, the Update Log, and Ko-fi support
- Players can hide the welcome screen on future loads from the checkbox or Game Settings

## [0.14.123] — 2026-12-21

- Variant classes such as Cloistered Cleric and Paladin of Freedom show under their parent class again in the character and level-up wizards
- A described imported copy of a variant class keeps that parent link, even when the import left the variant fields blank

## [0.14.122] — 2026-12-21

- Creature templates such as Half-Dragon now add their level adjustment to the character
- Character XP uses ECL (class levels + racial Hit Dice + level adjustment), so a 1st-level Half-Dragon needs 10,000 XP to advance and starts at the ECL 4 total of 6,000 XP
- Already-applied templates pick up missing level adjustment when the sheet or world loads

## [0.14.121] — 2026-12-21

- Compendium search and the character, level-up, and add-item lists stay responsive after a large import
- Search loads rules text only when two copies of the same name need to be compared, and later opens reuse the cached lists

## [0.14.120] — 2026-12-21

- Blank imported copies no longer replace SRD entries that already have a description, so classes such as Monk and Fighter keep their SRD text after a Forgotten Realms import
- Unique imported entries still appear, and a described homebrew copy can still override the matching SRD entry

## [0.14.119] — 2026-12-21

- Choose a deity from a dropdown in the Character Wizard and on the character sheet
- Filter and sort the deity list by campaign setting and alignment
- Custom deity names can still be typed when needed

## [0.14.118] — 2026-12-21

- Imported `3.5e` world compendiums are hidden in the Compendium tab the same way system and companion packs are, and stay available through Search Compendiums

## [0.14.117] — 2026-12-21

- Imported and world content shows up in Search Compendiums and in the character and level-up wizards, including classes, feats, spells, domains, races, and gear
- Search refreshes after items or compendiums are added, so newly imported entries can be found without reloading

## [0.14.116] — 2026-12-21

- Knowledge (Local) can be split into regional skills such as Knowledge (Local) (Thesk)
- Prestige entry that requires a region's local knowledge accepts 2 ranks in that regional skill, or that region as the character's home region

## [0.14.115] — 2026-12-21

- Master Linguist grants a language slot for the level it is taken and for each later level
- Languages have their own sheet tab: chosen languages stay locked, open slots can be filled, and the GM can override
- Master Linguist is available in the feats compendium and requires speaking four or more languages

## [0.14.114] — 2026-12-21

- Place newly created player characters in a Party folder, creating the folder if it does not exist

## [0.14.113] — 2026-12-21

- Filter the Character Wizard and Level Up class lists by source book with a By Book dropdown

## [0.14.112] — 2026-12-21

- Add a Skills category to Compendium Search so you can look up what each skill does
- Open a skill's rules from the character or NPC sheet with the book icon, or by right-clicking the skill name
- Clicking a skill still rolls the check

## [0.14.111] — 2026-12-21

- Give characters racial automatic languages and Intelligence bonus languages from the 3.5e lists
- Clerics, druids, and wizards can take their class bonus languages; druids also know Druidic
- Speak Language buys one extra language per rank and has no skill check
- Barbarians start illiterate and can spend 2 skill points to read and write; taking another class grants literacy
- Pick languages in the Character Wizard and Level Up wizard, and edit them on the Identity tab

## [0.14.110] — 2026-12-21

- Hovering a token now also shows a red range for squares it can reach by spending the whole turn on a double move

## [0.14.109] — 2026-12-21

- Add a world setting that keeps players from moving tokens during combat unless it is their turn
- The GM can still move any token, and the setting can be turned off for free movement

## [0.14.108] — 2026-12-21

- Show every damage die on a critical hit, including each multiplied weapon roll

## [0.14.107] — 2026-12-21

- Add Knowledge Devotion to the feat compendium
- Choosing the feat asks which Knowledge skill becomes a class skill
- Attacking a creature rolls the matching Knowledge check once per creature type and adds the insight bonus to attack and damage rolls for the rest of the combat
- Knowledge (any) 5 ranks now counts as meeting that feat prerequisite

## [0.14.106] — 2026-12-21

- Show the Details categories in a horizontal row: Identity, Advancement, Creature, Abilities, Options, and Biography
- Keep the Status Conditions and Spells tabs in a horizontal row as well

## [0.14.105] — 2026-12-21

- Let the GM turn on Override requirements in the Character Wizard and Level Up wizard
- With that override, the GM can add classes, feats, flaws, and spells whose requirements are not met
- Add GM Add buttons on the character and NPC sheets for classes, feats, features, domains, spells, gear, and templates
- When a class or feat is dropped onto a sheet, players are blocked if requirements are not met; the GM can confirm and add it anyway

## [0.14.104] — 2026-12-21

- Split the character Details tab into Identity, Advancement, Creature, Abilities, Options, and Biography
- Use the same Details categories on the NPC Bio tab
- Show gender, biography, and notes on player character sheets

## [0.14.103] — 2026-12-20

- Able Learner now makes every skill rank cost 1 skill point, including cross-class skills
- Cross-class skills can take half ranks: 1 skill point buys ½ rank, and a half rank does not add to the check until it becomes a full rank
- Cross-class maximum ranks keep the half-rank cap, such as 2½ at 2nd level
- Add Able Learner to the feat compendium

## [0.14.102] — 2026-12-20

- Add Autohypnosis, Psicraft, Use Psionic Device, Knowledge (Psionics), Iaijutsu Focus, Martial Lore, and Truespeak to the skill list
- Offer language and special-material catalogs on the character and item sheets
- Show race ability adjustments, level adjustment, Hit Dice, and languages on race items
- Track readied maneuvers for Crusader, Swordsage, and Warblade
- Track active vestiges, mysteries, and utterances for Binder, Shadowcaster, and Truenamer

## [0.14.101] — 2026-12-20

- Keep the XP Split tab on every character sheet, even when per-class leveling is off
- Let players send a share of gained XP to LA buyoff or the Spell & Crafting Pool
- Show LA buyoff progress and the Unearthed Arcana cost for the next buyoff step
- Award combat XP through the same split so crafting and LA savings are not skipped

## [0.14.100] — 2026-12-20

- Keep the calendar paused until someone moves a token
- Advance movement time from distance and the creature's speed
- Let the GM switch the clock to As time passes, or pause it
- Show seconds on the calendar clock

## [0.14.99] — 2026-12-20

- Let players reopen the Character Wizard to tweak a character until that character gains a level
- Keep Zero to Hero characters able to reopen the wizard after the free Level 1 class
- Saving wizard tweaks updates class, feats, spells, domains, and starting gear instead of stacking old choices
- Lock the Character Wizard after the first real level-up

## [0.14.98] — 2026-12-19

- Players can upload their own character image from the sheet portrait or the Character Wizard
- The uploaded picture is used for both the character portrait and the token
- If a player cannot upload files, the active GM completes the upload for a character that player owns

## [0.14.97] — 2026-12-19

- Add a token light button that turns an equipped light source on or off
- Make torches, lanterns, lamps, candles, sunrods, everburning torches, and gems of brightness light the map
- Use 3.5e bright and shadowy radii, including the bullseye lantern cone
- Let item sheets set custom light distances for homebrew light sources

## [0.14.96] — 2026-12-19

- Check feat and class requirements against the race, class, skills, and feats chosen in the character wizard
- Let a human take race feats such as Able Learner during character creation
- Treat race lists such as Human or doppelganger, and Elf, gnome, or half-elf, as alternatives
- Keep half-elves and half-orcs from counting as elves or orcs for race requirements
- Enforce level prerequisites written as “must be at least 6th level”

## [0.14.95] — 2026-12-19

- Let a cleric give up a domain for a bonus feat during character creation, level-up, or from the class tab
- Remove the given-up domain’s granted power, bonus class skills, and domain spells
- Keep domain spell slots while at least one domain is still kept

## [0.14.94] — 2026-12-19

- Open the Domains wizard step when you click Domains after choosing a class that grants them

## [0.14.93] — 2026-12-19

- Add a world calendar that keeps running while you play
- Let the GM pause, speed up, jump, or set the date and time
- Advance 6 seconds each combat round and pause the play clock during combat
- Expire timed buffs, infusions, and spell areas from the world clock, including outside combat
- Change day, dusk, and night light on scenes marked above ground
- Let a GM rest advance the calendar by the rest duration

## [0.14.92] — 2026-12-19

- Add a searchable update log for every release
- Show those notes on GitHub Releases, in Foundry's changelog link, and in an in-game Update Log window
- Backfill notes for earlier versions so past changes are easy to review

## [0.14.91] — 2026-12-19

- Choose infusion gear and store effects on item statuses

## [0.14.90] — 2026-12-19

- Let each warlock choose divine healing at creation

## [0.14.89] — 2026-12-19

- Break down combat damage and apply resistance and vulnerability

## [0.14.88] — 2026-12-19

- Stop doubled artificer infusions and apply them to equipped items

## [0.14.87] — 2026-12-19

- Make Eldritch Heal always hit

## [0.14.86] — 2026-12-19

- Apply Eldritch Heal to the target even when the caster does not own it

## [0.14.85] — 2026-12-19

- Make the divine warlock house rule rename Eldritch Blast to Eldritch Heal

## [0.14.84] — 2026-12-19

- Rename a divine warlock's blast to Eldritch Heal

## [0.14.83] — 2026-12-19

- Grant artificers every usable infusion and daily uses

## [0.14.82] — 2026-12-19

- Put eldritch blast and Hideous Blow on the attack and cast screens

## [0.14.81] — 2026-12-19

- Reroll 1s and 2s on 6x6 ability grid rolls

## [0.14.80] — 2026-12-19

- Bind Cast to C so Attack and Cast sit on A and C

## [0.14.79] — 2026-12-19

- Add a divine warlock variant whose blast can heal

## [0.14.78] — 2026-12-19

- Make warlock, artificer, and incarnum classes playable

## [0.14.77] — 2026-12-19

- Show domain spells on the casting screen as daily uses that renew after rest

## [0.14.76] — 2026-12-19

- Add a Domains wizard step so domain descriptions can be previewed

## [0.14.75] — 2026-12-19

- Nest variant classes and add domain picks in the Level Up Wizard

## [0.14.74] — 2026-12-19

- Make the combat bar movable, resizable, and lockable

## [0.14.73] — 2026-12-19

- Put starting-gear descriptions beside the wizard merchant list

## [0.14.72] — 2026-12-19

- Restyle character wizard starting equipment as an NPC-style merchant shop

## [0.14.71] — 2026-12-19

- Split character wizard spells from gold and add an affordable starting-equipment merchant

## [0.14.70] — 2026-12-19

- Honor ignore class alignment restrictions during character creation

## [0.14.69] — 2026-12-19

- Start character wizard on Abilities and keep starting mode with that first step

## [0.14.68] — 2026-12-19

- Block out-of-reach melee attacks so combat cannot hit beyond reach

## [0.14.67] — 2026-12-19

- Let players drag compendium gear onto character sheets

## [0.14.66] — 2026-12-19

- Add Craft, Perform, and Profession specialty skills

## [0.14.65] — 2026-12-18

- Allow independent Show All/Available and Base/Prestige class filters

## [0.14.64] — 2026-12-18

- Fix [object Object] domain bonus class skill labels in character wizard

## [0.14.63] — 2026-12-18

- Polish character wizard: unified class filter, nested variant subclasses, domain picker, gold styling, and templates step

## [0.14.62] — 2026-12-18

- Add cleric domains, starting gold, NPC merchant services, and UA variant classes

## [0.14.61] — 2026-12-18

- Add touch opening/targeting support and docked Combat Bar

## [0.14.60] — 2026-12-18

- Add creature template item type, SRD pack, and apply/revert workflow

## [0.14.59] — 2026-12-18

- Add Members tab to Faction sheet to add/remove players and NPCs

## [0.14.58] — 2026-12-18

- Sync faction changes dynamically across world actors, unlinked tokens, and shops

## [0.14.57] — 2026-12-18

- Break out Compendium Search gear filter by item type

## [0.14.56] — 2026-12-18

- Add top-level Merchant tab, faction picker, stock manager, and player click-to-shop

## [0.14.55] — 2026-12-18

- Move NPC Trade & Factions to top-level Character / Trade & Factions tabs

## [0.14.54] — 2026-12-18

- Keep Trade & Factions on top NPC tab row and fix cramped trade row inputs

## [0.14.53] — 2026-12-18

- Allow converting actors between Character and NPC

## [0.14.52] — 2026-12-18

- Extract and upload character portrait from MythWeaver PDF imports

## [0.14.51] — 2026-12-18

- Add MythWeaver 3.5e PDF character sheet importer

## [0.14.50] — 2026-12-18

- Detect AoE areas on headerless/HL spells and hide spell window while picking target

## [0.14.49] — 2026-12-18

- Fix AoE spells to place without a target and hit all tokens in area

## [0.14.48] — 2026-12-18

- Enforce prepared spell slot limits by class and level

## [0.14.47] — 2026-12-18

- Rename display branding from CTS DND 3.5 to CTS 3.5e SRD

## [0.14.46] — 2026-12-18

- Add spellbook preparation UI to class tabs and preserve Status Spells tab

## [0.14.45] — 2026-12-18

- Add player rest dialog for healing and ability recovery

## [0.14.44] — 2026-12-18

- Add per-player monster knowledge and default visible token names

## [0.14.43] — 2026-12-18

- Restrict Character Wizard to one class unless Gestalt is enabled

## [0.14.42] — 2026-12-18

- Enable character token vision and HP bar by default

## [0.14.41] — 2026-12-18

- Allow players to place owned characters on the map via button, toolbar, or drag

## [0.14.40] — 2026-12-18

- Avoid duplicate Scene#view call during cross-scene teleport pulls

## [0.14.39] — 2026-12-18

- Improve token status icon visibility with high-contrast badges and tints

## [0.14.38] — 2026-12-18

- Fix cross-scene teleport pads for Foundry v14 Scene Levels and Scene#pullUsers

## [0.14.37] — 2026-12-18

- Sync token dimensions with creature sizes across creation, updates, and SRD bestiary

## [0.14.36] — 2026-12-18

- Deduplicate in-combat characters in Combat XP dialog

## [0.14.35] — 2026-12-18

- Auto-calculate NPC XP on token drop and advance CR/XP on NPC level up

## [0.14.34] — 2026-12-18

- Treat NPC xpValue 0 as unset for CR-derived XP and preserve fractional CRs

## [0.14.33] — 2026-12-18

- Support classes, level-up, and card layout on NPC/monster sheets

## [0.14.32] — 2026-12-18

- Add Teleport Pads for same-scene and cross-scene token travel

## [0.14.31] — 2026-12-18

- Improve 6x6 ability grid assignment feedback and duplicate-score picking

## [0.14.30] — 2026-12-18

- Save edited Player Name before creating character in User Configuration

## [0.14.29] — 2026-12-18

- Remove unrelated in-progress typed-bonus test hunks from house-rules.test.mjs
- Enforce typed bonus stacking for spell and buff modifiers

## [0.14.28] — 2026-12-18

- Restrict editing XP fields and adding XP to GM only

## [0.14.27] — 2026-12-18

- Add dedicated XP Split tab with +/- controls and Spell & Crafting Pool

## [0.14.26] — 2026-12-18

- Add searchable in-game House Rules Wiki and docs/HOUSE-RULES.md

## [0.14.25] — 2026-12-18

- Fix actorData ReferenceError breaking class XP splits and style unlock XP number input

## [0.14.24] — 2026-12-18

- Allow dragging spells onto Buffs & effects to apply as active buffs

## [0.14.23] — 2026-12-18

- Add PF1e XP curves, editable flat NPC XP, class-count multiplier, and trainer/XP unlock gates

## [0.14.22] — 2026-12-18

- Show class-level XP controls and XP tables on player character sheet

## [0.14.21] — 2026-12-18

- Auto-sync player login name to assigned character name

## [0.14.20] — 2026-12-18

- Hide hovered movement range on unowned tokens for players

## [0.14.19] — 2026-12-18

- Double-click to add wizard choices and hide selected unique items

## [0.14.18] — 2026-12-18

- Link Zero to Hero level-up ability points and optional feat trade

## [0.14.17] — 2026-12-18

- Hide epic feats, classes, and spells until combined level exceeds 20

## [0.14.16] — 2026-12-18

- Allow Zero to Hero stats down to 2 (-14 pts) and widen ability list layout

## [0.14.15] — 2026-12-18

- Show distance from selected token beneath mouse cursor

## [0.14.14] — 2026-12-18

- Add Zero to Hero (Level 0) character creation and advancement mode

## [0.14.13] — 2026-12-18

- Allow players to rename their user (login name) in User Configuration

## [0.14.12] — 2026-12-18

- Add separate class-level XP house rule with percentage splitting

## [0.14.11] — 2026-12-18

- Fix class spell progression table parsing and spontaneous spells-known picks

## [0.14.10] — 2026-12-18

- Separate Feats and Spells steps and group current classes in Level Up Wizard

## [0.14.9] — 2026-12-18

- Add interactive map square painter for shapeable spells like Caltrops

## [0.14.8] — 2026-12-18

- Add spell automation (buffs, size changes, conditions, damage, healing) and House Rules toggle

## [0.14.7] — 2026-12-18

- Open loot window when a player right-clicks a dead corpse

## [0.14.6] — 2026-12-18

- Add automatic Level Up status effect when character has enough XP

## [0.14.5] — 2026-12-18

- Remove Player Pronouns from User Configuration and enable player character creation

## [0.14.4] — 2026-12-18

- Add stackAllBonuses house rule to stack same-type bonuses

## [0.14.3] — 2026-12-18

- Scale weapon and attack damage dice by size using Pathfinder FAQ progression

## [0.14.2] — 2026-12-18

- Draw covered grid squares for persistent area spells cast on a square

## [0.14.1] — 2026-12-18

- Fix ReferenceError for armorPen in actor speed derivation breaking saves/AC/init/reach

## [0.14.0] — 2026-12-18

- Add House Rules window, button, and custom D&D 3.5 house ruleset

## [0.13.5] — 2026-12-18

- Fix Level Up Wizard UI layout and add spell sorting by level and class

## [0.13.4] — 2026-12-18

- Default wizard Show All / Available toggle to Available

## [0.13.3] — 2026-12-18

- Support unlimited Add Class multiclassing in Character Wizard and match Level Up Wizard dark theme

## [0.13.2] — 2026-12-18

- Add bonus totals to 6x6 grid line selectors and fix assign dropdown contrast

## [0.13.1] — 2026-12-18

- Fix Character Wizard UI issues and add 6x6 ability grid generation window

## [0.13.0] — 2026-12-18

- Add target ring, A/S attack & spellcasting hotkeys, spellcasting window, and non-standard/custom races

## [0.12.8] — 2026-12-17

- Comprehensive codebase audit fixes and v0.12.8 release

## [0.12.7] — 2026-12-17

- Add unified Compendium Search and hide raw system/companion packs in sidebar

## [0.12.6] — 2026-12-17

- Preserve scroll position across all apps/sheets and fix wizard render lag

## [0.12.5] — 2026-12-17

- Show sourcebook labels for classes, feats, and spells in wizards

## [0.12.4] — 2026-12-17

- Expand prerequisite parsing for non-SRD classes and feats

## [0.12.3] — 2026-12-17

- Let world and enabled module compendiums override SRD entries

## [0.12.2] — 2026-12-17

- Discover companion module and world Item compendiums in wizards

## [0.12.1] — 2026-12-17

- Remove Template tab from Item Wizard and fix flex spacing

## [0.12.0] — 2026-12-17

- Add guided Object & Item Wizard with Flaw pre-fill support

## [0.11.1] — 2026-12-17

- Add Flaw filter chip to Items sidebar directory

## [0.11.0] — 2026-12-17

- Automate built-in critical hit and fumble effects

## [0.10.1] — 2026-12-17

- Improve wizard dropdown legibility and make feat/spell lists compact

## [0.10.0] — 2026-12-17

- Add UA OGL character flaws, wizard picker, and world feat merging

## [0.9.1] — 2026-12-17

- Fix Combat Window attack log not posting to chat in Foundry v14

## [0.9.0] — 2026-12-17

- Populate SRD monster equipment and add lootable corpse containers

## [0.8.1] — 2026-12-17

- Skip dead and unconscious combatants when ending a turn

## [0.8.0] — 2026-12-17

- Add D&D 3.5 status effects and auto-apply HP/nonlethal conditions

## [0.7.3] — 2026-12-17

- Replace AI monster tokens with 100% human-made Game-icons.net SVGs (681/681); bump to 0.7.3

## [0.7.2] — 2026-12-17

- Add End Turn button and manual custom roll inputs to Combat Window

## [0.7.1] — 2026-12-17

- Add 25 TooManyTokens monster tokens (563/681 SRD mapped) and artwork credits; bump to 0.7.1

## [0.7.0] — 2026-12-17

- Fix initiative rolling and add encounter XP distribution

## [0.6.13] — 2026-12-17

- Map 60 more SRD monsters to Dread Menagerie tokens (543/681); bump to 0.6.13

## [0.6.12] — 2026-12-17

- Auto-group imported SRD NPCs into a folder for the current scene; bump to 0.6.12

## [0.6.11] — 2026-12-17

- Add CC0 Dread Menagerie monster tokens (483/681 SRD mapped); bump to 0.6.11

## [0.6.10] — 2026-12-17

- Roll random NPC HP from Hit Dice on token placement; bump to 0.6.10

## [0.6.9] — 2026-12-17

- Fix HP for SRD monsters, character wizard, duplicate sheet inputs, and token bars; bump to 0.6.9

## [0.6.8] — 2026-12-17

- Format combat chat messages as 'Name attacks Target with Weapon and ...'; bump to 0.6.8

## [0.6.7] — 2026-12-17

- Add Nat 20 critical/triple-20 auto-kill and Nat 1 fumble rules with card/table draws; bump to 0.6.7

## [0.6.6] — 2026-12-17

- Add Combat Window showing target, available attacks, and auto-damage; bump to 0.6.6

## [0.6.5] — 2026-12-17

- Fix SRD class skill matching and add Class/Cross-Class skill filters; bump to 0.6.5

## [0.6.4] — 2026-12-17

- Fix spell/class list add inputs cleared by submitOnChange; bump to 0.6.4

## [0.6.3] — 2026-12-17

- Add custom class spell lists and spell class-level editor; bump to 0.6.3

## [0.6.2] — 2026-12-11

- Add movement range overlay on token hover; bump to 0.6.2

## [0.6.1] — 2026-12-11

- Show threatened reach only on hover/select; fix reach distance; bump to 0.6.1

## [0.6.0] — 2026-12-11

- AI usage disclosure, character/level-up wizard and sheet updates, compendium pack rebuild

## [0.5.8] — 2026-11-23

- Add a Show All / Available switch to every character and level-up choice list

## [0.5.7] — 2026-11-23

- Show every compendium class in character generation

## [0.5.6] — 2026-11-23

- Save character generation onto the world actor when its token is gone

## [0.5.5] — 2026-11-22

- Finish the remaining checklist rows except the out-of-scope books

## [0.5.4] — 2026-11-22

- Add the rules panel and the sheet math still missing from the checklist

## [0.5.3] — 2026-11-22

- Compute the sheet math that was still missing or only a reminder

## [0.5.2] — 2026-11-21

- Pick scene light in plain words instead of raw sliders

## [0.5.1] — 2026-11-21

- Round combat options, feat bonuses, spell prep, and token reach

## [0.5.0] — 2026-11-21

- Clarify actor sheet has no Submit — blur or close to save
- Wire class saves, attacks, spells, and condition penalties

## [0.4.99] — 2026-05-05

- Modifier pipeline, Active Effect buckets, armor ACP/ASF and encumbrance

## [0.4.98] — 2026-05-05

- Global Community Wiki fallback injection for sidebar button

## [0.4.97] — 2026-05-05

- Restore sidebar Help and Documentation launcher

## [0.4.96] — 2026-05-05

- Preload merchant partial and remove brittle sidebar help injection

## [0.4.95] — 2026-05-05

- Ensure merchant defaults in sheet data before render

## [0.4.94] — 2026-05-05

- Add direct launcher under CTS category in Game Settings

## [0.4.93] — 2026-05-05

- Prevent help feature failures from breaking sheet registration

## [0.4.92] — 2026-05-05

- Restore settings menu compatibility for appv1

## [0.4.91] — 2026-05-05

- Add CTS system-help menu under Configure Settings

## [0.4.90] — 2026-05-04

- Foundry v11 sidebar — h2 sibling wiki anchor + renderSidebarTab rescan

## [0.4.89] — 2026-05-04

- Robust v14 sidebar injection (wiki anchor, multi-root, renderSettings)

## [0.4.88] — 2026-05-04

- Inject sidebar help on Foundry v14 (renderApplicationV2)

## [0.4.87] — 2026-05-04

- Place system help button in Help and Documentation sidebar section

## [0.4.86] — 2026-05-04

- In-game system help window and UI entry points

## [0.4.85] — 2026-05-04

- Add world-facing guide for merchants, currency, and trade
- Build: ship docs in system zip; bump to v0.4.85

## [0.4.84] — 2026-05-04

- Native NPC shop with buy/sell and socket GM relay

## [0.4.83] — 2026-05-03

- Rewrite directory filter toolbars as one consolidated module

## [0.4.82] — 2026-05-03

- Restore v0.4.77 working pattern for all directory chips

## [0.4.81] — 2026-05-03

- Restore reference chip grid layout and mount reliability

## [0.4.80] — 2026-05-03

- Match first working Items rail — root + class checks

## [0.4.79] — 2026-05-03

- Treat unset directoryTypeToolbars as on; prune legacy tabs

## [0.4.78] — 2026-05-03

- Unified directory chips; remove NPC/Spells/Factions tabs

## [0.4.77] — 2026-05-03

- Taller Items type toolbar so chips are not clipped

## [0.4.76] — 2026-05-03

- Type filter CSS scope, labels, and compact toolbar

## [0.4.75] — 2026-05-03

- Rename display brand to CTS DND 3.5

## [0.4.74] — 2026-05-03

- Read Item types from documentTypes object (not array)

## [0.4.73] — 2026-05-03

- Type rail on main Items tab; share row tagging module

## [0.4.72] — 2026-05-03

- Fix typed sidebar tabs for Foundry v14: directory rows use data-entry-id

## [0.4.71] — 2026-05-03

- Add CTS sidebar diagnostic logging on typed-panel render

## [0.4.70] — 2026-05-03

- Sidebar typed panels: tag rows + CSS attribute filter, MutationObserver, ui.cts* refresh

## [0.4.69] — 2026-05-03

- Fix faction tab empty: drop directory context mutation, stronger DOM filter

## [0.4.68] — 2026-05-03

- Fix faction (and foldered items) missing from CTS sidebar tabs

## [0.4.67] — 2026-05-03

- Fix CTS spell/faction tabs: filter directory render context and refresh on item changes

## [0.4.66] — 2026-05-03

- Fix CTS sidebar tabs: unique directory ids and item row filtering

## [0.4.65] — 2026-05-03

- Sidebar tabs (NPCs, spells, factions), sheet item drops, faction filter keys

## [0.4.63] — 2026-05-03

- Condition checkboxes were always disabled inside #each

## [0.4.62] — 2026-05-03

- Item drops on full actor form; spell compendium icons by school; clarify buff vs spell

## [0.4.61] — 2026-05-03

- Smoke line for condition checkboxes
- Conditions/Spells sub-tabs, tighter condition grid

## [0.4.60] — 2026-05-03

- Condition checkbox grid (SRD-style list)

## [0.4.59] — 2026-05-03

- Status tab, readable dark-theme fields, buff active toggle

## [0.4.58] — 2026-05-03

- Tabbed PC character sheet (Main, Combat, Skills, Features, Inventory, Details)

## [0.4.57] — 2026-05-03

- D&D 3.5 mechanics gap analysis vs CTS-DND-35
- Expand mechanics gap analysis to full single-pass SRD coverage
- Deepen mechanics gap analysis (sections 1-20, expanded rows)
- Character fundamentals, PC HP inputs, docs

## [0.4.55] — 2026-05-02

- Single-click faction push (suppress hooks during bulk)

## [0.4.54] — 2026-05-02

- Cursor rule — always tag GitHub release after system changes
- Faction refresh pushes to all actors (GM)

## [0.4.53] — 2026-05-02

- Faction sheet button to refresh open actor sheets

## [0.4.52] — 2026-05-02

- Faction/feat sheet refresh, fix Item hook args, UI tweaks

## [0.4.50] — 2026-05-02

- Drop unused faction-row rules
- Remove race trade panel from PC character sheet
- Remove Add Feat/Faction/Item buttons (drag-drop only on PC card sheet)
- Remove all inline Add Item buttons; drag-drop only

## [0.4.49] — 2026-05-02

- Faction type draggable onto actors; remove create-actor faction UI

## [0.4.48] — 2026-05-02

- Merchant race surcharges when selling (raceModsSelling)

## [0.4.47] — 2026-05-02

- Structured factions + race trade mods on sheets; remove sidebar dialog menu

## [0.4.46] — 2026-05-02

- Foundry 14 context menu + ApplicationV2 create dialog; wizard groups field

## [0.4.45] — 2026-05-02

- Sidebar group filter, context menu, create dialog presets

## [0.4.44] — 2026-04-29

- Add groups/factions field for PCs and NPCs

## [0.4.43] — 2026-04-29

- Allow add spell for prepared casters
- Bump manifest to 0.4.43

## [0.4.42] — 2026-04-29

- Collapsible spell level groups in spell picker

## [0.4.41] — 2026-04-29

- Group spells by level and hide class level inputs

## [0.4.40] — 2026-04-29

- Normalize description fields for spell level parsing
- Bump manifest to 0.4.40

## [0.4.39] — 2026-04-28

- Remove dead wizard/helpers code after refactors

## [0.4.38] — 2026-04-28

- Selection summary chips, class tags, requirements in detail pane

## [0.4.37] — 2026-04-28

- Angled/hex character sheet theme + client setting

## [0.4.36] — 2026-04-28

- Align skills controls with abilities and tighten spell filtering
- Set system.json to v0.4.36

## [0.4.35] — 2026-04-28

- Point download URL at v0.4.34 release zip
- Taller dialog, layout flex chain, unavailable default off

## [0.4.34] — 2026-04-28

- Inline classic steps, remove pop-out picker

## [0.4.33] — 2026-04-28

- Character wizard spells tab and pop-out list pickers

## [0.4.32] — 2026-04-28

- Prevent unavailable toggle overlapping wizard headings

## [0.4.31] — 2026-04-28

- Wizard larger window compact unavailable toggle scroll panels

## [0.4.30] — 2026-04-28

- Add in-wizard unavailable toggle and alignment any handling

## [0.4.29] — 2026-04-28

- Convert class selection to tabbed list UI and remove toggle checkbox

## [0.4.28] — 2026-04-28

- Add world-wide show unavailable options toggle

## [0.4.27] — 2026-04-28

- Enforce full class and feat requirement checks

## [0.4.26] — 2026-04-28

- Hide unavailable wizard options including class choices

## [0.4.25] — 2026-04-28

- Split prepared vs spontaneous spell selection behavior

## [0.4.24] — 2026-04-28

- Enforce spell picks by spell level buckets

## [0.4.23] — 2026-04-28

- Enforce spell pick caps in creation and level-up wizards

## [0.4.22] — 2026-04-28

- Add caster spell-pick workflow to creation and level-up wizards

## [0.4.21] — 2026-04-28

- Require bonus-feat selections during class progression

## [0.4.20] — 2026-04-28

- Derive class feature and spell progression in SRD packs

## [0.4.19] — 2026-04-28

- Auto-grant class features and persist spellcasting progression

## [0.4.18] — 2026-04-28

- Share progression validation across character and level-up wizards

## [0.4.17] — 2026-04-28

- Enforce skill costs/caps and feat prerequisites in level-up

## [0.4.16] — 2026-04-28

- Add full level-up wizard flow with class/skills/feat steps

## [0.4.15] — 2026-04-28

- Hide secondary class controls unless Gestalt is enabled

## [0.4.14] — 2026-04-28

- Harden actor data defaults to prevent create/render crashes

## [0.4.13] — 2026-04-28

- Hydrate wizard from actor state and apply class levels

## [0.4.12] — 2026-04-28

- Gate wizard button to level 0 and improve list usability

## [0.4.11] — 2026-04-28

- Redesign character sheet into compact card layout

## [0.4.10] — 2026-04-28

- Restore stable custom sheet registration after V2 regression

## [0.4.9] — 2026-04-28

- Complete V2 sheet migration with Handlebars mixin

## [0.4.8] — 2026-04-28

- Prefer V2 sheet classes to avoid V1 deprecation warnings

## [0.4.7] — 2026-04-28

- Make wizard tabs clickable and refresh visual theme

## [0.4.6] — 2026-04-28

- Add class-based skills grid and searchable feat picker

## [0.4.5] — 2026-04-28

- Expand character wizard with SRD feat and skills step

## [0.4.4] — 2026-04-28

- Resolve wizard app crash and restore custom actor sheet
- Remove deprecated template manifest key for v14

## [0.4.3] — 2026-04-28

- Publish clean v0.1.1 manifest and release build
- Bump release metadata to v0.1.2
- Align release metadata with v0.4.3 tag

## [0.4.2] — 2026-04-28

- Add documentTypes to manifest to fix generic Actor rendering bug

## [0.4.1] — 2026-04-28

- Resolve template.json deprecation and manifest unknown keys

## [0.4.0] — 2026-04-28

- Create Character Wizard MVP (Basics & Abilities)

## [0.3.0] — 2026-04-28

- Computed AC/BAB/Grapple from armor items, class levels, size - read-only derived values

## [0.2.6] — 2026-04-28

- Eliminate all remaining deprecated globals (toPlainObject, Roll, ChatMessage, Item)

## [0.2.5] — 2026-04-28

- Plain text config values, v14 TextEditor, remove double-prepare ActiveEffect error

## [0.2.4] — 2026-04-28

- Replace toPlainObject with direct system access for v14 compatibility

## [0.2.3] — 2026-04-28

- Migrate all globals to v14 namespaces - ActorSheet, ItemSheet, Actors, Items, loadTemplates

## [0.2.2] — 2026-04-28

- Add types arrays to sheet registration for Foundry v14 compatibility

## [0.2.1] — 2026-04-28

- Complete SRD - classes, equipment, magic items, domains, psionic powers + character sheet fixes

## [0.2.0] — 2026-04-28

- Full character sheet with skills, CSS fixes, and skill rolls

## [0.1.2] — 2026-04-28

- Pack LevelDB databases natively using classic-level

## [0.1.1] — 2026-04-28

- Add full SRD database, packager, and release workflow

## [0.1.0] — 2026-04-28

- Initial scaffold: CTS DND 35 system for Foundry VTT v14
