# CTS 3.5e SRD — Custom 3.5e SRD System

A clean, extensible Foundry VTT system for the 3.5e SRD, built from scratch by **Celtic Trinity Studios**.

## Status

**v0.14.100 (Beta)** — Ready for Foundry VTT v14 beta testing, including 8 built-in 3.5e SRD compendium packs, character & level-up wizards, merchant/trade tools, lighting & threat rings, a movement-based world calendar, and faction groups. See **[CHANGELOG.md](CHANGELOG.md)** for what changed in each release.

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
├── system.json              # System manifest (install/update URL)
├── template.json            # Actor & Item data schema
├── css/
│   └── cts-dnd-35.css       # System stylesheet
├── lang/
│   └── en.json              # English localization
├── module/
│   ├── cts-dnd-35.mjs       # Main entry point
│   ├── documents/
│   │   ├── actor.mjs        # Custom Actor document
│   │   └── item.mjs         # Custom Item document
│   ├── helpers/
│   │   ├── config.mjs       # System constants & tables
│   │   └── templates.mjs    # Template preloader
│   └── sheets/
│       ├── actor-sheet.mjs  # Actor sheet class
│       └── item-sheet.mjs   # Item sheet class
├── templates/
│   ├── actor/               # Character & NPC sheet templates
│   └── item/                # Item type sheet templates
├── assets/                  # Images and icons
├── packs/                   # 3.5e SRD compendium packs (spells, feats, skills, monsters, classes, equipment, items, domains, powers)
└── .github/workflows/
    └── release.yml          # Automated release pipeline
```

## Using features in your game

**In Foundry:** **sidebar gear → Settings → Help and Documentation → CTS 3.5e SRD — Help**, or **ESC → Configure Settings → CTS 3.5e SRD system help**. Same content covers merchants, coins, and trade rules. From code or macros: `game.ctsdnd35.openHelp()`.

Written references (also bundled under `systems/cts-dnd-35/docs/` in the release zip):

- **[docs/HOUSE-RULES.md](docs/HOUSE-RULES.md)** — Complete House Rules Wiki (all 40 settings, presets, deep-dive guides, and XP/CR tables). Also searchable in-game via **House Rules → Wiki**, **Settings → Help and Documentation → House Rules Wiki**, or `game.ctsdnd35.openHouseRulesWiki()`.
- **[docs/WORLD-FEATURES.md](docs/WORLD-FEATURES.md)** — World-facing features including merchants, coins, and trade rules.
- **[CHANGELOG.md](CHANGELOG.md)** — Update log for every release.

Mechanic gaps and audits stay under `docs/` as separate references.

## What's Included

- **Actor Types**: Character, NPC
- **Item Types**: Weapon, Armor, Equipment, Consumable, Feat, Feature, Spell, Class, Race, Buff, Attack, Skill
- **SRD-Accurate**: Ability modifiers, BAB/save progression tables, size modifiers, spell schools, alignments
- **Rollable**: Ability checks, saving throws, initiative
- **Extensible**: Clean module pattern, config-driven constants, template composition
- **Foundry v14 Compatible**: ES modules, modern API patterns
- **Auto-Update**: Install via manifest URL, updates delivered through GitHub Releases
- **Data Importer**: Built-in GM tool (Settings sidebar → **Import Data**, next to House Rules) that builds documents from a JSON file, SQL dump, or SQLite database into `3.5e` world compendiums — no separate importer module required. The system ships 3.5e SRD content; non-SRD options work after a GM adds that information through this importer.

## AI Usage Disclosure

- **Code & System Architecture (`module/`, `templates/`, `css/`, `tools/`):** AI coding assistants were used to assist with scaffolding, implementing, refactoring, and debugging JavaScript, Handlebars templates, CSS, and unit tests for Foundry VTT v14 compatibility. All architecture decisions, 3.5e SRD rules interpretations, feature requirements, in-Foundry testing, and releases are directed and reviewed by Celtic Trinity Studios.
- **Rules Content & Compendium Data (`packs/`):** Compendium content (`srd-spells`, `srd-feats`, `srd-skills`, `srd-monsters`, `srd-classes`, `srd-equipment`, `srd-items`, `srd-domains`, `srd-powers`) is derived from the 3.5e System Reference Document (SRD) under the Open Game License (OGL), not AI-generated. AI may have assisted with data import and packaging scripts.
- **Documentation & Localization (`lang/`, `docs/`, `README.md`):** AI assisted with drafting and organizing UI localization strings, help documentation, and testing checklists, all reviewed and edited by the maintainer.
- **Monster Icons (`assets/monsters/`):** 100% human-made vector SVG icons from [Game-icons.net](https://game-icons.net) (no AI-generated monster tokens are bundled).
- **Runtime AI:** None. This system does not connect to or call any external AI APIs or services at runtime.

## Credits & Artwork

- **[Game-icons.net](https://game-icons.net)** — 219 human-made SVG monster icons under **CC BY 3.0**, created by Lorc, Delapouite, Skoll, Cathelineau, Caro Asercion, Carl Olsen, DarkZaitzev, Faithtoken, Kier Heyl, and Sbed.

See `LICENSE.txt` for full license terms and author links.

## License

Content derived from the 3.5e SRD is released under the Open Game License (OGL).

**Disclaimer:** This system ships 3.5e SRD content. When the update log names a non-SRD race, feat, class, spell, or other option, that note is about functionality being fixed so the option works after you add the information yourself through the importer.
