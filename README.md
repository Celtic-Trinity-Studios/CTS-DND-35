# CTS 3.5e SRD — Custom 3.5e SRD System

A clean, extensible Foundry VTT system for the 3.5e SRD, built from scratch by **Celtic Trinity Studios**.

## Status

**Beta** for Foundry VTT v14, with 10 built-in 3.5e SRD compendium packs, character and level-up wizards, automated class features, combat, spells, magic items, and monsters. See **[CHANGELOG.md](CHANGELOG.md)** for what changed in each release.

## Installation

### Via Foundry VTT (Recommended)

1. In Foundry VTT, go to **Settings → Game Systems → Install System**
2. Paste this manifest URL:
   ```
   https://github.com/Celtic-Trinity-Studios/CTS-DND-35/releases/latest/download/system.json
   ```
3. Click **Install**

Updates will appear automatically in Foundry when a new release is published.

### Manual Installation

1. Download the latest `CTS-DND-35.zip` from [Releases](https://github.com/Celtic-Trinity-Studios/CTS-DND-35/releases)
2. Extract to your Foundry VTT `Data/systems/` directory
3. Restart Foundry VTT

## Releasing a New Version

1. Update `version` in `system.json`
2. Add a matching section at the top of `CHANGELOG.md`
3. Commit and push
4. Tag the commit: `git tag v0.1.0 && git push origin v0.1.0`
5. GitHub Actions creates a release whose notes come from that changelog section

The same notes appear in Foundry through the system changelog link, and in-game from **Settings → Help and Documentation → CTS 3.5e SRD — Update Log** or `game.ctsdnd35.openChangelog()`.

## Project Structure

```
CTS-DND-35/
├── system.json              # System manifest
├── packLocal.js             # Builds compendium packs from srd-source/
├── css/                     # Stylesheets
├── lang/en.json             # English localization
├── module/
│   ├── cts-dnd-35.mjs       # Main entry point
│   ├── apps/                # Wizards, combat and spellcasting windows, GM tools
│   ├── documents/           # Actor, Item, and Combat documents
│   ├── helpers/             # Rules logic (ext/ holds per-area actor rules)
│   ├── hooks/               # Foundry hooks (ext/ holds per-area hooks)
│   ├── importer/            # JSON, SQL, and SQLite import
│   ├── sheets/              # Actor and item sheets
│   └── utils/               # Runtime actions
├── templates/               # Handlebars templates
├── tools/                   # Tests and pack builders
├── docs/                    # Documentation
├── assets/                  # Images and icons
├── packs/                   # SRD compendium packs
└── .github/workflows/       # Release pipeline
```

Run the tests with `npm test`. Rebuild the compendiums with `npm run build:packs`.

## Using features in your game

**In Foundry:** **sidebar gear → Settings → Help and Documentation → CTS 3.5e SRD — Help**, or **ESC → Configure Settings → CTS 3.5e SRD system help**. Same content covers merchants, coins, and trade rules. From code or macros: `game.ctsdnd35.openHelp()`.

Written references (also bundled under `systems/cts-dnd-35/docs/` in the release zip):

- **[docs/HOUSE-RULES.md](docs/HOUSE-RULES.md)** — Complete House Rules Wiki (all 42 settings, presets, deep-dive guides, and XP/CR tables). Also searchable in-game via **House Rules → Wiki**, **Settings → Help and Documentation → House Rules Wiki**, or `game.ctsdnd35.openHouseRulesWiki()`.
- **[docs/WORLD-FEATURES.md](docs/WORLD-FEATURES.md)** — World-facing features including merchants, coins, and trade rules.
- **[CHANGELOG.md](CHANGELOG.md)** — Update log for every release.

- **[docs/MECHANICS-GAP-ANALYSIS.md](docs/MECHANICS-GAP-ANALYSIS.md)** — Which 3.5e rules are automated, partial, or missing.

## What's Included

- **Characters**: Creation and level-up wizards with ability increases, bonus feats, prestige casting advancement, epic progression, and racial Hit Dice.
- **Classes**: Rage, bardic music, turning, wild shape, ki strike, smite evil, lay on hands, favored enemies, sneak attack, companions, and familiars, each on its class tab.
- **Combat**: A combat window with flanking, critical hits, damage reduction, opposed maneuvers, attacks of opportunity, action tracking, delay, ready, surprise rounds, and active combat feats.
- **Magic**: Per-target saves, touch attacks, and spell resistance, plus metamagic, dispelling, counterspelling, summoning, and persistent areas. Psionic powers spend power points and support augmentation, focus, metapsionics, and wild surge.
- **Imported subsystems**: Warlock blasts and invocations, artificer infusions, martial maneuvers, soulmelds, vestiges, mysteries, and utterances apply effects once that content is imported.
- **Gear**: Magic items with working effects, usable potions, scrolls, wands, and staves, special weapon and armor abilities, materials, crafting, and a typed modifier editor.
- **Monsters**: Full attacks, special attacks, type immunities, spell-like abilities, Hit Dice advancement, and templates.
- **Health and hazards**: Dying checks, fast healing, regeneration, poison, disease, falling, traps, and objects.
- **GM tools**: Treasure and encounter generators, merchants, looting, factions, quests, a calendar, and a rules reference journal.
- **Actor types**: Character, NPC, Trap, Object, Vehicle
- **Item types**: Weapon, Armor, Equipment, Consumable, Feat, Feature, Spell, Class, Race, Template, Buff, Attack, Faction, Skill, Aura, Enhancement, Material
- **Extensible**: Clean module pattern, config-driven constants, template composition
- **Foundry v14 Compatible**: ES modules, modern API patterns
- **Auto-Update**: Install via manifest URL, updates delivered through GitHub Releases
- **Data Importer**: Built-in GM tool (Settings sidebar → **Import Data**, next to House Rules) that builds documents from a JSON file, SQL dump, or SQLite database into `3.5e` world compendiums — no separate importer module required. The system ships 3.5e SRD content; non-SRD options work after a GM adds that information through this importer.

## AI Usage Disclosure

- **Code & System Architecture (`module/`, `templates/`, `css/`, `tools/`):** AI coding assistants were used to assist with scaffolding, implementing, refactoring, and debugging JavaScript, Handlebars templates, CSS, and unit tests for Foundry VTT v14 compatibility. All architecture decisions, 3.5e SRD rules interpretations, feature requirements, in-Foundry testing, and releases are directed and reviewed by Celtic Trinity Studios.
- **Rules Content & Compendium Data (`packs/`):** Compendium content (`srd-spells`, `srd-feats`, `srd-skills`, `srd-monsters`, `srd-classes`, `srd-equipment`, `srd-items`, `srd-domains`, `srd-powers`, `srd-templates`) is derived from the 3.5e System Reference Document (SRD) under the Open Game License (OGL), not AI-generated. AI may have assisted with data import and packaging scripts.
- **Documentation & Localization (`lang/`, `docs/`, `README.md`):** AI assisted with drafting and organizing UI localization strings, help documentation, and testing checklists, all reviewed and edited by the maintainer.
- **Monster Icons (`assets/monsters/`):** 100% human-made vector SVG icons from [Game-icons.net](https://game-icons.net) (no AI-generated monster tokens are bundled).
- **Runtime AI:** None. This system does not connect to or call any external AI APIs or services at runtime.

## Credits & Artwork

- **[Game-icons.net](https://game-icons.net)** — 219 human-made SVG monster icons under **CC BY 3.0**, created by Lorc, Delapouite, Skoll, Cathelineau, Caro Asercion, Carl Olsen, DarkZaitzev, Faithtoken, Kier Heyl, and Sbed.

See `LICENSE.txt` for full license terms and author links.

## License

Content derived from the 3.5e SRD is released under the Open Game License (OGL).

**Disclaimer:** This system ships 3.5e SRD content. When the update log names a non-SRD race, feat, class, spell, or other option, that note is about functionality being fixed so the option works after you add the information yourself through the importer.
