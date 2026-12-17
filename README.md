# CTS DND 3.5 — Custom D&D 3.5 Edition System

A clean, extensible Foundry VTT system for D&D 3.5 Edition, built from scratch by **Celtic Trinity Studios**.

## Status

**v0.6.0 (Beta)** — Ready for Foundry VTT v14 beta testing, including 8 built-in 3.5e SRD compendium packs, character & level-up wizards, merchant/trade tools, lighting & threat rings, and faction groups.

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
2. Commit and push
3. Tag the commit: `git tag v0.1.0 && git push origin v0.1.0`
4. GitHub Actions automatically creates a release with the zip and updated manifest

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
├── packs/                   # 3.5e SRD compendium packs (spells, feats, monsters, classes, equipment, items, domains, powers)
└── .github/workflows/
    └── release.yml          # Automated release pipeline
```

## Using features in your game

**In Foundry:** **sidebar gear → Settings → Help and Documentation → CTS DND 3.5 — Help**, or **ESC → Configure Settings → CTS DND 3.5 system help**. Same content covers merchants, coins, and trade rules. From code or macros: `game.ctsdnd35.openHelp()`.

Written reference: **[docs/WORLD-FEATURES.md](docs/WORLD-FEATURES.md)** (also bundled under `systems/cts-dnd-35/docs/` in the release zip).

Mechanic gaps and audits stay under `docs/` as separate references.

## What's Included

- **Actor Types**: Character, NPC
- **Item Types**: Weapon, Armor, Equipment, Consumable, Feat, Feature, Spell, Class, Race, Buff, Attack
- **SRD-Accurate**: Ability modifiers, BAB/save progression tables, size modifiers, spell schools, alignments
- **Rollable**: Ability checks, saving throws, initiative
- **Extensible**: Clean module pattern, config-driven constants, template composition
- **Foundry v14 Compatible**: ES modules, modern API patterns
- **Auto-Update**: Install via manifest URL, updates delivered through GitHub Releases

## AI Usage Disclosure

- **Code & System Architecture (`module/`, `templates/`, `css/`, `tools/`):** AI coding assistants were used to assist with scaffolding, implementing, refactoring, and debugging JavaScript, Handlebars templates, CSS, and unit tests for Foundry VTT v14 compatibility. All architecture decisions, D&D 3.5e rules interpretations, feature requirements, in-Foundry testing, and releases are directed and reviewed by Celtic Trinity Studios.
- **Rules Content & Compendium Data (`packs/`):** Compendium content (`srd-spells`, `srd-feats`, `srd-monsters`, `srd-classes`, `srd-equipment`, `srd-items`, `srd-domains`, `srd-powers`) is derived from the D&D 3.5e System Reference Document (SRD) under the Open Game License (OGL), not AI-generated. AI may have assisted with data import and packaging scripts.
- **Documentation & Localization (`lang/`, `docs/`, `README.md`):** AI assisted with drafting and organizing UI localization strings, help documentation, and testing checklists, all reviewed and edited by the maintainer.
- **Monster Token Artwork (`assets/monsters/`):** Bundled tokens come from third-party open-license AI-generated token collections listed under **Credits & Artwork** below.
- **Runtime AI:** None. This system does not connect to or call any external AI APIs or services at runtime.

## Credits & Artwork

- **[Dread Menagerie](https://atlas-vtt.dev/armarium/dread-menagerie)** by `suspicious_turnip_47` — 336 monster and NPC tokens (artwork dedicated to the public domain under **CC0 1.0 Universal**; only the token artwork is bundled, not the SRD 5.2.1 statblocks).
- **[TooManyTokens-DnD](https://github.com/IsThisMyRealName/too-many-tokens-dnd)** & **[TooManyTokens-PF](https://github.com/IsThisMyRealName/too-many-tokens-pf)** by `IsThisMyRealName` — 25 additional creature and humanoid tokens (**MIT License** / license-free artwork).

See `LICENSE.txt` for full license terms and file attributions.

## License

Content derived from the d20 SRD is released under the Open Game License (OGL).
