const { ClassicLevel } = require('classic-level');
const fs = require('fs');
const path = require('path');

function generateId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < 16; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function readJson(filename) {
    let str = fs.readFileSync(path.join(__dirname, 'srd-source', filename), 'utf16le');
    if (str.charCodeAt(0) === 0xFEFF) str = str.slice(1);
    return JSON.parse(str);
}

function parseSpellLevel(levelStr) {
    if (!levelStr) return 0;
    const match = levelStr.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
}

const COMPENDIUM_IMAGES = {
    classes: "systems/cts-dnd-35/assets/compendium/srd-classes.png",
    domains: "systems/cts-dnd-35/assets/compendium/srd-domains.png",
    equipment: "systems/cts-dnd-35/assets/compendium/srd-equipment.png",
    feats: "systems/cts-dnd-35/assets/compendium/srd-feats.png",
    items: "systems/cts-dnd-35/assets/compendium/srd-items.png",
    monsters: "systems/cts-dnd-35/assets/compendium/srd-monsters.png",
    powers: "systems/cts-dnd-35/assets/compendium/srd-powers.png",
    spells: "systems/cts-dnd-35/assets/compendium/srd-spells.png"
};

const MONSTER_TOKEN_DIR = path.join(__dirname, "assets", "monsters");
const MONSTER_TOKENS = new Set(
    fs.existsSync(MONSTER_TOKEN_DIR)
        ? fs.readdirSync(MONSTER_TOKEN_DIR)
            .filter(f => f.toLowerCase().endsWith(".svg"))
            .map(f => f.slice(0, -4))
        : []
);

const MONSTER_TOKEN_ALIASES = {
    // Aberrations
    "aboleth": "squid-head",
    "choker": "monster-grasp",
    "chuul": "crab",
    "cloaker": "manta-ray",
    "darkmantle": "octopus",
    "drider": "spider-face",
    "ettercap": "spider-face",
    "gibbering-mouther": "all-seeing-eye",
    "gibbering-orb": "all-seeing-eye",
    "grick": "earth-worm",
    "grimlock": "brute",
    "intellect-devourer": "brain-tentacle",
    "mimic": "mimic-chest",
    "naga": "sea-serpent",
    "dark-naga": "sea-serpent",
    "guardian-naga": "sea-serpent",
    "spirit-naga": "sea-serpent",
    "water-naga": "sea-serpent",
    "ha-naga": "sea-serpent",
    "neothelid": "curled-tentacle",
    "otyugh": "curled-tentacle",
    "phasm": "transparent-slime",
    "roper": "curled-tentacle",
    "rust-monster": "long-antennae-bug",
    "skum": "fish-monster",
    "thought-eater": "brain-tentacle",
    "thought-slayer": "brain-tentacle",
    "will-o-wisp": "spark-spirit",
    "worm-that-walks": "leeching-worm",
    // Animals & dinosaurs
    "allosaurus": "velociraptor",
    "ape": "gorilla",
    "giant-ape": "gorilla",
    "baboon": "monkey",
    "bear": "bear-head",
    "black-bear": "bear-head",
    "brown-bear": "bear-head",
    "bear-black": "bear-head",
    "bear-brown": "bear-head",
    "bear-polar": "polar-bear",
    "dire-bear": "bear-head",
    "legendary-bear": "bear-head",
    "camel": "camel",
    "cheetah": "tiger-head",
    "crocodile": "croc-jaws",
    "giant-crocodile": "croc-jaws",
    "deinonychus": "velociraptor",
    "megaraptor": "velociraptor",
    "deer": "deer-head",
    "elk": "stag-head",
    "dog": "hound",
    "riding-dog": "hound",
    "mastiff": "hound",
    "blink-dog": "hound",
    "death-dog": "hound",
    "eagle": "eagle-head",
    "giant-eagle": "eagle-head",
    "legendary-eagle": "eagle-head",
    "behemoth-eagle": "eagle-head",
    "behemoth-gorilla": "gorilla",
    "elasmosaurus": "sea-serpent",
    "plesiosaurus": "sea-serpent",
    "elephant": "elephant-head",
    "fox": "fox-head",
    "hawk": "hawk-emblem",
    "blood-hawk": "hawk-emblem",
    "horse": "horse-head",
    "horse-heavy": "horse-head",
    "horse-light": "horse-head",
    "draft-horse": "horse-head",
    "riding-horse": "horse-head",
    "warhorse": "horse-head",
    "warhorse-heavy": "horse-head",
    "warhorse-light": "horse-head",
    "legendary-horse": "horse-head",
    "pony": "horse-head",
    "mule": "donkey",
    "hyena": "hyena-head",
    "jackal": "fox-head",
    "leopard": "tiger-head",
    "panther": "cat",
    "lizard": "lizard-tongue",
    "giant-lizard": "lizard-tongue",
    "shocker-lizard": "lizard-tongue",
    "mule": "donkey",
    "orca": "whale-tail",
    "killer-whale": "whale-tail",
    "baleen-whale": "whale-tail",
    "cachalot-whale": "sperm-whale",
    "owl": "owl",
    "giant-owl": "barn-owl",
    "porpoise": "dolphin",
    "pteranodon": "pterodactylus",
    "rhinoceros": "rhinoceros-horn",
    "shark": "shark-jaws",
    "shark-medium": "shark-jaws",
    "shark-large": "shark-jaws",
    "shark-huge": "shark-jaws",
    "dire-shark": "shark-jaws",
    "legendary-shark": "shark-jaws",
    "constrictor-snake": "snake",
    "giant-constrictor-snake": "snake",
    "venomous-snake": "cobra",
    "giant-venomous-snake": "cobra",
    "flying-snake": "cobra",
    "tiger": "tiger-head",
    "dire-tiger": "saber-toothed-cat-head",
    "legendary-tiger": "saber-toothed-cat-head",
    "toad": "toad-teeth",
    "giant-toad": "toad-teeth",
    "triceratops": "triceratops-head",
    "tyrannosaurus": "dinosaur-rex",
    "weasel": "badger",
    "wolverine": "badger",
    "dire-badger": "badger",
    "dire-wolverine": "badger",
    "dire-weasel": "badger",
    "dire-bat": "evil-bat",
    "giant-bat": "evil-bat",
    "dire-boar": "boar",
    "dire-lion": "lion",
    "dire-rat": "rat",
    "dire-wolf": "wolf-howl",
    "legendary-wolf": "wolf-howl",
    "winter-wolf": "wolf-howl",
    "wolf": "wolf-head",
    "worg": "wolf-howl",
    // Constructs
    "animated-object": "spiked-armor",
    "clay-golem": "golem-head",
    "flesh-golem": "golem-head",
    "flesh-colossus": "golem-head",
    "stone-golem": "rock-golem",
    "greater-stone-golem": "rock-golem",
    "stone-colossus": "rock-golem",
    "iron-golem": "metal-golem-head",
    "iron-colossus": "metal-golem-head",
    "mithral-golem": "metal-golem-head",
    "adamantine-golem": "metal-golem-head",
    "shield-guardian": "metal-golem-head",
    "marut": "robot-golem",
    "zelekhut": "robot-golem",
    "anaxim": "robot-golem",
    "homunculus": "imp",
    "retriever": "spider-alt",
    "psicrystal": "crystal-eye",
    // Dragons
    "dragon-turtle": "sea-turtle",
    "pseudodragon": "wyvern",
    "half-dragon": "dragon-head",
    "dragonne": "spiked-dragon-head",
    "force-dragon": "dragon-spiral",
    "prismatic-dragon": "dragon-spiral",
    // Elementals
    "air-elemental": "tornado",
    "earth-elemental": "rock-golem",
    "fire-elemental": "fire-silhouette",
    "water-elemental": "wave-crest",
    "belker": "fluffy-cloud",
    "crysmal": "crystal-eye",
    "invisible-stalker": "fluffy-cloud",
    "magmin": "ifrit",
    "thoqqua": "salamander",
    "xorn": "rock-golem",
    // Fey
    "dryad": "tree-face",
    "nymph": "fairy",
    "pixie": "fairy",
    "grig": "fairy",
    "nixie": "fairy",
    "satyr": "ram",
    // Humanoids & monstrous humanoids & giants
    "bugbear": "orc-head",
    "doppelganger": "cowled",
    "drow": "elf-ear",
    "duergar": "dwarf-face",
    "dwarf": "dwarf-face",
    "elf": "elf-ear",
    "gnoll": "hyena-head",
    "gnome": "bad-gnome",
    "svirfneblin": "bad-gnome",
    "goblin": "goblin-head",
    "blue": "goblin-head",
    "hag": "witch-face",
    "annis": "witch-face",
    "green-hag": "witch-face",
    "sea-hag": "witch-face",
    "night-hag": "witch-face",
    "halfling": "bandit",
    "hobgoblin": "goblin-head",
    "kobold": "horned-reptile",
    "lizardfolk": "lizardman",
    "locathah": "fish-monster",
    "medusa": "medusa-head",
    "merfolk": "mermaid",
    "orc": "orc-head",
    "sahuagin": "fish-monster",
    "troglodyte": "horned-reptile",
    "ogre-mage": "oni",
    "scrag": "troll",
    "troll-scrag": "troll",
    "pseudonatural-troll": "troll",
    "ettin": "ogre",
    "cloud-giant": "giant",
    "fire-giant": "giant",
    "frost-giant": "giant",
    "hill-giant": "giant",
    "stone-giant": "giant",
    "storm-giant": "giant",
    "half-giant": "giant",
    "titan": "giant",
    "derro": "bad-gnome",
    // Magical beasts
    "ankheg": "insect-jaws",
    "aranea": "spider-alt",
    "basilisk": "horned-reptile",
    "behir": "sea-dragon",
    "bulette": "spiked-shell",
    "chimera": "double-dragon",
    "cockatrice": "bird-claw",
    "frost-worm": "leeching-worm",
    "girallon": "gorilla",
    "gorgon": "charging-bull",
    "griffon": "griffin-symbol",
    "hippogriff": "griffin-symbol",
    "hydra": "hydra",
    "kraken": "kraken-tentacle",
    "krenshar": "saber-toothed-cat-head",
    "lamia": "lion",
    "lammasu": "egyptian-sphinx",
    "manticore": "lion",
    "owlbear": "barn-owl",
    "phase-spider": "spider-alt",
    "purple-worm": "swallower",
    "remorhaz": "centipede",
    "roc": "eagle-head",
    "sea-cat": "lion",
    "androsphinx": "egyptian-sphinx",
    "gynosphinx": "greek-sphinx",
    "criosphinx": "egyptian-sphinx",
    "hieracosphinx": "egyptian-sphinx",
    "spider-eater": "wasp-sting",
    "stirge": "evil-bat",
    "tarrasque": "spiked-dragon-head",
    "worg": "wolf-howl",
    "yrthak": "pterodactylus",
    // Oozes
    "black-pudding": "slime",
    "elder-black-pudding": "slime",
    "gelatinous-cube": "cube",
    "gray-ooze": "transparent-slime",
    "ochre-jelly": "slime",
    "genius-loci": "slime",
    // Outsiders
    "angel-astral-deva": "angel-wings",
    "angel-planetar": "angel-wings",
    "angel-solar": "angel-wings",
    "trumpet-archon": "angel-wings",
    "hound-archon": "anubis",
    "lantern-archon": "spark-spirit",
    "aasimar": "angel-outfit",
    "avoral": "eagle-head",
    "leonal": "lion",
    "bralani": "tornado",
    "ghaele": "angel-wings",
    "lillend": "mermaid",
    "couatl": "cobra",
    "azer": "dwarf-face",
    "balor": "diablo-skull",
    "pit-fiend": "diablo-skull",
    "babau": "daemon-skull",
    "bebilith": "spider-face",
    "dretch": "imp",
    "glabrezu": "diablo-skull",
    "hezrou": "toad-teeth",
    "marilith": "cobra",
    "nalfeshnee": "boar",
    "quasit": "imp-laugh",
    "succubus": "devil-mask",
    "vrock": "vulture",
    "barbed-devil": "devil-mask",
    "bearded-devil": "devil-mask",
    "bone-devil": "horned-skull",
    "chain-devil": "devil-mask",
    "erinyes": "devil-mask",
    "horned-devil": "diablo-skull",
    "ice-devil": "ice-golem",
    "djinni": "djinn",
    "efreeti": "ifrit",
    "janni": "djinn",
    "hell-hound": "hound",
    "shadow-mastiff": "hound",
    "yeth-hound": "hound",
    "barghest": "wolf-howl",
    "greater-barghest": "wolf-howl",
    "hellcat": "tiger-head",
    "nightmare": "horse-head",
    "rakshasa": "tiger-head",
    "tiefling": "devil-mask",
    "triton": "mermaid",
    "vargouille": "evil-bat",
    "xill": "alien-bug",
    // Plants
    "assassin-vine": "thorny-vine",
    "phantom-fungus": "mushroom",
    "shrieker": "mushroom-gills",
    "violet-fungus": "mushroom-gills",
    "mu-spore": "mushroom",
    "shambling-mound": "vines",
    "tendriculos": "carnivorous-plant",
    "treant": "tree-face",
    // Undead
    "allip": "spectre",
    "bodak": "dread-skull",
    "caller-in-darkness": "floating-ghost",
    "demilich": "crowned-skull",
    "lich": "crowned-skull",
    "devourer": "grim-reaper",
    "ghast": "goo-skull",
    "ghoul": "fanged-skull",
    "mummy": "mummy-head",
    "mummy-lord": "mummy-head",
    "hunefer": "mummy-head",
    "mohrg": "skeleton",
    "shadow": "shadow-follower",
    "shadow-of-the-void": "shadow-grasp",
    "nightcrawler": "leeching-worm",
    "nightwalker": "grim-reaper",
    "nightwing": "evil-bat",
    "vampire-spawn": "vampire-dracula",
    "vampire": "vampire-dracula",
    "wight": "dread-skull",
    "lavawight": "burning-skull",
    "winterwight": "dread-skull",
    "wraith": "spectre",
    "shape-of-fire": "burning-skull",
    // Vermin
    "giant-bee": "bee",
    "giant-wasp": "wasp-sting",
    "giant-bombardier-beetle": "beetle-shell",
    "giant-fire-beetle": "scarab-beetle",
    "giant-stag-beetle": "scarab-beetle",
    "devastation-beetle": "scarab-beetle",
    "devastation-centipede": "centipede",
    "devastation-scorpion": "scorpion",
    "devastation-spider": "spider-alt",
    "bat-swarm": "bat",
    "rat-swarm": "rat",
    "centipede-swarm": "centipede",
    "locust-swarm": "fly",
    "spider-swarm": "spider-alt",
    "hellwasp-swarm": "wasp-sting",
    "ruin-swarm": "hive-mind"
};

const MONSTER_TYPE_FALLBACKS = {
    "aberration": "tentacles-skull",
    "animal": "top-paw",
    "construct": "golem-head",
    "dragon": "dragon-head",
    "elemental": "fire-silhouette",
    "fey": "fairy",
    "giant": "giant",
    "humanoid": "cowled",
    "magical beast": "beast-eye",
    "monstrous humanoid": "brute",
    "ooze": "slime",
    "outsider": "daemon-skull",
    "plant": "carnivorous-plant",
    "undead": "dread-skull",
    "vermin": "alien-bug"
};

function slugifyTokenName(value) {
    return String(value || "")
        .toLowerCase()
        .trim()
        .replace(/[\u2019'"]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function lookupMonsterToken(candidate) {
    if (!candidate) return null;
    if (MONSTER_TOKENS.has(candidate)) return candidate;
    const alias = MONSTER_TOKEN_ALIASES[candidate];
    if (alias && MONSTER_TOKENS.has(alias)) return alias;
    return null;
}

function resolveMonsterToken(row) {
    if (!MONSTER_TOKENS.size || !row?.name) return { slug: null, kind: "none" };
    const name = String(row.name).trim();
    const lower = name.toLowerCase();
    const fam = String(row.family || "").trim();

    const direct = lookupMonsterToken(slugifyTokenName(name));
    if (direct) return { slug: direct, kind: "specific" };

    // True dragons
    if (/^[A-Za-z]+\s+Dragon,/i.test(name)) {
        const isOld = /\b(ancient|wyrm|great wyrm)\b/i.test(name);
        return { slug: isOld ? "spiked-dragon-head" : "dragon-head", kind: "specific" };
    }

    // Mephits
    if (lower.includes("mephit")) return { slug: "imp", kind: "specific" };

    // Formians / Arrowhawks / Tojanidas / Astral Constructs
    if (lower.startsWith("formian")) return { slug: "ant", kind: "specific" };
    if (lower.includes("arrowhawk")) return { slug: "hawk-emblem", kind: "specific" };
    if (lower.includes("tojanida")) return { slug: "spiked-shell", kind: "specific" };
    if (lower.includes("astral construct")) return { slug: "crystal-eye", kind: "specific" };

    if (/^snake,.*viper$/i.test(name)) return { slug: "cobra", kind: "specific" };
    if (lower.startsWith("monstrous spider")) return { slug: "spider-alt", kind: "specific" };
    if (lower.startsWith("monstrous scorpion")) return { slug: "scorpion", kind: "specific" };
    if (lower.startsWith("monstrous centipede")) return { slug: "centipede", kind: "specific" };
    if (lower.startsWith("giant ant")) return { slug: "ant", kind: "specific" };

    // Comma-inverted and prefix-stripped names (e.g. "Bear, Black", "Air Elemental, Small")
    if (name.includes(",")) {
        const parts = name.split(",").map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
            const rev = lookupMonsterToken(slugifyTokenName(`${parts[1]} ${parts[0]}`));
            if (rev) return { slug: rev, kind: "specific" };
        }
        const head = lookupMonsterToken(slugifyTokenName(parts[0]));
        if (head) return { slug: head, kind: "specific" };
    }

    if (lower.includes("skeleton")) return { slug: "skeleton", kind: "specific" };
    if (lower.includes("zombie")) return { slug: "shambling-zombie", kind: "specific" };
    if (/\b(werebear|wereboar|wererat|weretiger|werewolf)\b/i.test(name)) return { slug: "werewolf", kind: "specific" };

    if (fam) {
        const famHit = lookupMonsterToken(slugifyTokenName(fam));
        if (famHit) return { slug: famHit, kind: "specific" };
        if (fam.includes(",")) {
            const fp = fam.split(",").map(p => p.trim()).filter(Boolean);
            if (fp.length >= 2) {
                const frev = lookupMonsterToken(slugifyTokenName(`${fp[1]} ${fp[0]}`));
                if (frev) return { slug: frev, kind: "specific" };
            }
            const fhead = lookupMonsterToken(slugifyTokenName(fp[0]));
            if (fhead) return { slug: fhead, kind: "specific" };
        }
    }

    // Creature-type fallback so 100% of SRD monsters get a distinct human-made icon
    const typeKey = String(row.type || "").toLowerCase().trim();
    const typeSlug = MONSTER_TYPE_FALLBACKS[typeKey];
    if (typeSlug && MONSTER_TOKENS.has(typeSlug)) return { slug: typeSlug, kind: "type" };

    return { slug: null, kind: "none" };
}

function compendiumImageFor(kind, row) {
    if (typeof row?.img === "string" && row.img.trim()) return row.img.trim();
    if (kind === "monsters") {
        const { slug } = resolveMonsterToken(row);
        if (slug) return `systems/cts-dnd-35/assets/monsters/${slug}.svg`;
    }
    return COMPENDIUM_IMAGES[kind] || "icons/svg/item-bag.svg";
}

async function openFreshDb(dbPath) {
    if (fs.existsSync(dbPath)) fs.rmSync(dbPath, { recursive: true, force: true });
    const db = new ClassicLevel(dbPath, { keyEncoding: 'utf8', valueEncoding: 'utf8' });
    await db.open();
    return db;
}

async function packData() {
    const monstersOnly = process.argv.includes('--monsters-only');
    const featsOnly = process.argv.includes('--feats-only');
    const classesOnly = process.argv.includes('--classes-only');
    const equipmentOnly = process.argv.includes('--equipment-only');
    const domainsOnly = process.argv.includes('--domains-only');
    const templatesOnly = process.argv.includes('--templates-only');
    const skillsOnly = process.argv.includes('--skills-only');
    const hasOnly = monstersOnly || featsOnly || classesOnly || equipmentOnly || domainsOnly || templatesOnly || skillsOnly;
    const basePath = path.join(__dirname, 'packs');
    let batch;

    // ===================== SPELLS =====================
    if (!hasOnly) {
    console.log("Packing Spells...");
    const spellsDb = await openFreshDb(path.join(basePath, 'srd-spells'));
    const rawSpells = readJson('raw_spells.json');
    batch = spellsDb.batch();
    for (const row of rawSpells) {
        const comp = row.components ? row.components.toUpperCase() : "";
        const item = {
            _id: generateId(),
            name: row.name,
            type: "spell",
            img: compendiumImageFor("spells", row),
            system: {
                description: row.full_text || row.description || "", source: row.reference || "",
                spellLevel: parseSpellLevel(row.level), school: row.school || "",
                components: { verbal: comp.includes('V'), somatic: comp.includes('S'), material: comp.includes('M'), focus: comp.includes('F') && !comp.includes('DF'), divineFocus: comp.includes('DF') },
                materialComponent: row.material_components || "", castingTime: row.casting_time || "",
                spellResistance: row.spell_resistance ? row.spell_resistance.toLowerCase().includes('yes') : false,
                prepared: false, domain: row.descriptor || "",
                activation: { type: "", cost: 1 }, duration: { value: row.duration || "", units: "" },
                range: { value: row.range || "", units: "" }, target: { value: row.target || "", type: "" },
                uses: { value: 0, max: 0, per: "" }, actionType: "", attackBonus: "",
                damage: { parts: [] }, save: { ability: "", dc: null }, critical: { range: 20, multiplier: 2 },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await spellsDb.close();
    console.log(`  ${rawSpells.length} spells packed.`);
    }

    // ===================== FEATS =====================
    if (!hasOnly || featsOnly) {
    console.log("Packing Feats...");
    const { UA_OGL_FLAWS } = await import('./module/helpers/flaws.mjs');
    const { OGL_SUPPLEMENT_FEATS } = await import('./module/helpers/supplement-feats.mjs');
    const featsDb = await openFreshDb(path.join(basePath, 'srd-feats'));
    const rawFeats = readJson('raw_feats.json');
    batch = featsDb.batch();
    const seenFeatNames = new Set();
    let featCount = 0;
    for (const row of rawFeats) {
        if (row.type === "Type of Feat" && row.name === "Feat Name") continue;
        const item = {
            _id: generateId(), name: row.name, type: "feat", img: compendiumImageFor("feats", row),
            system: {
                description: row.full_text || row.benefit || "", source: row.reference || "",
                featType: (row.type || "general").toLowerCase(), prerequisites: row.prerequisite || "",
                activation: { type: "", cost: 1 }, duration: { value: "", units: "" },
                range: { value: null, units: "" }, target: { value: "", type: "" },
                uses: { value: 0, max: 0, per: "" }, actionType: "", attackBonus: "",
                damage: { parts: [] }, save: { ability: "", dc: null }, critical: { range: 20, multiplier: 2 },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        seenFeatNames.add(String(row.name || "").trim().toLowerCase());
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        featCount++;
    }
    let flawCount = 0;
    for (const flaw of UA_OGL_FLAWS) {
        if (seenFeatNames.has(flaw.name.toLowerCase())) continue;
        const item = {
            _id: generateId(), name: flaw.name, type: "feat", img: compendiumImageFor("feats", flaw),
            system: {
                description: flaw.description, source: flaw.source,
                featType: "flaw", prerequisites: flaw.prerequisites,
                activation: { type: "", cost: 1 }, duration: { value: "", units: "" },
                range: { value: null, units: "" }, target: { value: "", type: "" },
                uses: { value: 0, max: 0, per: "" }, actionType: "", attackBonus: "",
                damage: { parts: [] }, save: { ability: "", dc: null }, critical: { range: 20, multiplier: 2 },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        flawCount++;
    }
    let supplementCount = 0;
    for (const feat of OGL_SUPPLEMENT_FEATS) {
        if (seenFeatNames.has(feat.name.toLowerCase())) continue;
        const item = {
            _id: generateId(), name: feat.name, type: "feat", img: compendiumImageFor("feats", feat),
            system: {
                description: feat.description, source: feat.source,
                featType: feat.featType, prerequisites: feat.prerequisites,
                activation: { type: "", cost: 1 }, duration: { value: "", units: "" },
                range: { value: null, units: "" }, target: { value: "", type: "" },
                uses: { value: 0, max: 0, per: "" }, actionType: "", attackBonus: "",
                damage: { parts: [] }, save: { ability: "", dc: null }, critical: { range: 20, multiplier: 2 },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        seenFeatNames.add(feat.name.toLowerCase());
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        supplementCount++;
    }
    await batch.write(); await featsDb.close();
    console.log(`  ${featCount} feats, ${flawCount} UA OGL flaws, and ${supplementCount} supplement feats packed (${featCount + flawCount + supplementCount} total).`);
    if (featsOnly) {
        console.log("\n✅ Feats compendium packed successfully!");
        return;
    }
    }

    // ===================== MONSTERS =====================
    if (!hasOnly || monstersOnly) {
    console.log("Packing Monsters...");
    const {
        normalizeEquipmentIndex,
        findSharedPossessions,
        buildMonsterEquipment,
    } = await import('./module/helpers/monster-equipment.mjs');
    const { tokenGridSizeForCreature } = await import('./module/helpers/size-rules.mjs');
    const equipIndex = normalizeEquipmentIndex(readJson('raw_equipment.json'), readJson('raw_items.json'));
    const monstersDb = await openFreshDb(path.join(basePath, 'srd-monsters'));
    const rawMonsters = readJson('raw_monsters.json');
    const sharedPossessions = findSharedPossessions(rawMonsters);
    batch = monstersDb.batch();
    const sizeMap = { "Fine": "fine", "Diminutive": "dim", "Tiny": "tiny", "Small": "sm", "Medium": "med", "Large": "lg", "Huge": "huge", "Gargantuan": "grg", "Colossal": "col", "Colossal+": "col+" };
    function parseMonsterHitDiceFormula(hitDiceText) {
        let raw = String(hitDiceText || "").trim();
        const parenIdx = raw.indexOf("(");
        if (parenIdx >= 0) raw = raw.slice(0, parenIdx).trim();
        raw = raw
            .replace(/(\d),(?=\d)/g, "$1")
            .replace(/[−–—]/g, "-")
            .replace(/\bplus\b/gi, "+")
            .replace(/(\d+)\s*\/\s*(\d+)\s*d\s*(\d+)/gi, (_m, num, den, sides) => {
                const d = Number(den);
                return `1d${d > 0 ? Math.max(1, Math.floor((Number(sides) * Number(num)) / d)) : 1}`;
            })
            .replace(/\s*([+-])\s*/g, "$1")
            .replace(/\s+/g, "")
            .trim();
        return raw && /\d+d\d+/i.test(raw) && /^[\dd+\-*/()]+$/i.test(raw) ? raw.toLowerCase() : "";
    }
    let matchedMonsterTokens = 0;
    let monstersWithEquipment = 0;
    let totalMonsterItems = 0;
    for (const row of rawMonsters) {
        let crMatch = row.challenge_rating ? row.challenge_rating.match(/[\d\/]+/) : null;
        const hpMatch = String(row.hit_dice || "").match(/\(([\d,]+)\s*hp\)/i);
        const avgHp = hpMatch ? parseInt(hpMatch[1].replace(/,/g, ""), 10) || 0 : 0;
        const hpFormula = parseMonsterHitDiceFormula(row.hit_dice);
        const monsterImg = compendiumImageFor("monsters", row);
        if (monsterImg.startsWith("systems/cts-dnd-35/assets/monsters/")) matchedMonsterTokens++;
        const actorId = generateId();
        const generatedItems = buildMonsterEquipment(row, equipIndex, { sharedPossessions });
        const itemIds = [];
        for (const itemData of generatedItems) {
            const itemId = generateId();
            const embeddedItem = { _id: itemId, ...itemData, effects: [] };
            batch.put(`!actors.items!${actorId}.${itemId}`, JSON.stringify(embeddedItem));
            itemIds.push(itemId);
        }
        if (itemIds.length) {
            monstersWithEquipment++;
            totalMonsterItems += itemIds.length;
        }
        const sizeKey = sizeMap[row.size] || "med";
        const tokenSize = tokenGridSizeForCreature(sizeKey, row.space);
        const actor = {
            _id: actorId, name: row.name, type: "npc", img: monsterImg,
            prototypeToken: { texture: { src: monsterImg }, width: tokenSize.width, height: tokenSize.height, bar1: { attribute: "attributes.hp" }, displayBars: 40, displayName: 50 },
            items: itemIds,
            effects: [],
            system: {
                abilities: { str:{value:10,mod:0,bonus:0}, dex:{value:10,mod:0,bonus:0}, con:{value:10,mod:0,bonus:0}, int:{value:10,mod:0,bonus:0}, wis:{value:10,mod:0,bonus:0}, cha:{value:10,mod:0,bonus:0} },
                attributes: {
                    hp:{value:avgHp,max:avgHp,temp:0,nonlethal:0,formula:hpFormula}, ac:{normal:10,touch:10,flatFooted:10,naturalArmor:0},
                    init:{value:0,bonus:0,total:0}, bab:{value:0,total:0}, grapple:{value:0,total:0}, sr:{value:0,formula:""},
                    speed:{ land:{base:30,total:30}, fly:{base:0,total:0,maneuverability:"average"}, swim:{base:0,total:0}, climb:{base:0,total:0}, burrow:{base:0,total:0} },
                    savingThrows:{ fort:{base:0,ability:"con",bonus:0,total:0}, ref:{base:0,ability:"dex",bonus:0,total:0}, will:{base:0,ability:"wis",bonus:0,total:0} },
                    senses:{darkvision:0,blindsight:0,tremorsense:0,lowLight:false}
                },
                details: { alignment:"", race:"", deity:"", biography: row.full_text||row.stat_block||"", notes:"",
                    cr: crMatch ? crMatch[0] : "0", xpValue:null, source: row.reference||"",
                    environment: row.environment||"", organization: row.organization||"", treasure: row.treasure||"" },
                traits: { size: sizeKey, type: row.type||"", subtype: row.descriptor||"",
                    languages:[], damageReduction:[], energyResistance:[], specialQualities:[] },
                currency:{cp:0,sp:0,gp:0,pp:0}, skills:{}
            }
        };
        batch.put(`!actors!${actor._id}`, JSON.stringify(actor));
    }
    await batch.write(); await monstersDb.close();
    console.log(`  ${rawMonsters.length} monsters packed (${matchedMonsterTokens} with monster tokens, ${monstersWithEquipment} with ${totalMonsterItems} equipment items).`);
    }

    if (monstersOnly) {
        console.log("\n✅ Monsters compendium packed successfully!");
        return;
    }

    // ===================== CLASSES =====================
    if (!hasOnly || classesOnly) {
    console.log("Packing Classes...");
    const { parseClassProgressionTables } = await import('./module/helpers/progression-rules.mjs');
    const { getStartingGoldSpec } = await import('./module/helpers/starting-gold.mjs');
    const { SRD_VARIANT_CLASSES, deriveVariantSpellProgression } = await import('./module/helpers/srd-variant-classes.mjs');
    const { getDomainAllowanceForClass } = await import('./module/helpers/domains.mjs');
    const { SPECIAL_CASE_CLASSES, specialClassItemData } = await import('./module/helpers/special-classes.mjs');
    const classesDb = await openFreshDb(path.join(basePath, 'srd-classes'));
    const rawClasses = readJson('raw_classes.json');
    batch = classesDb.batch();
    const baseSpellProgressions = new Map();
    const seenClassNames = new Set();
    for (const row of rawClasses) {
        const hdMatch = row.hit_die ? row.hit_die.match(/d(\d+)/) : null;
        const progression = parseClassProgressionTables(row.full_text || "");
        const classType = String(row.type || "base").trim();
        const isPrestige = /\bprestige\b/i.test(classType);
        const startGold = !isPrestige ? getStartingGoldSpec(row.name).formula : "";
        const domainSlots = getDomainAllowanceForClass(row.name, 1);
        baseSpellProgressions.set(String(row.name || "").trim().toLowerCase(), progression.spellsPerDayByLevel || {});
        seenClassNames.add(String(row.name || "").trim().toLowerCase());
        const item = {
            _id: generateId(), name: row.name, type: "class", img: compendiumImageFor("classes", row),
            system: {
                description: row.full_text || "", source: row.reference || "",
                classType,
                startingGold: startGold,
                level: 0, hitDie: hdMatch ? `d${hdMatch[1]}` : "d8", bab: "med",
                saves: { fort: "low", ref: "low", will: "low" },
                skillRanksPerLevel: parseInt(row.skill_points) || 2,
                classSkills: row.class_skills ? row.class_skills.split(",").map(s => s.trim()) : [],
                requirements: {
                    req_base_attack_bonus: row.req_base_attack_bonus || "",
                    req_feat: row.req_feat || "",
                    req_race: row.req_race || "",
                    req_skill: row.req_skill || "",
                    req_alignment: row.alignment || "",
                    req_spells: row.req_spells || "",
                    req_special: row.req_special || "",
                    req_languages: row.req_languages || "",
                    req_psionics: row.req_psionics || "",
                    req_weapon_proficiency: row.req_weapon_proficiency || "",
                    req_epic_feat: row.req_epic_feat || ""
                },
                featuresByLevel: progression.featuresByLevel,
                spellcasting: {
                    type: row.spell_type || "none",
                    ability: row.spell_stat || "",
                    domainSlots: domainSlots || 0,
                    progression: progression.spellsPerDayByLevel
                },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    let variantCount = 0;
    for (const vc of SRD_VARIANT_CLASSES) {
        if (seenClassNames.has(vc.name.toLowerCase())) continue;
        seenClassNames.add(vc.name.toLowerCase());
        const sc = vc.spellcasting || { type: "none", ability: "" };
        const baseProg = sc.inheritProgressionFrom
            ? baseSpellProgressions.get(String(sc.inheritProgressionFrom).toLowerCase()) || {}
            : {};
        const derivedProg = deriveVariantSpellProgression(baseProg, sc.spellSlotDelta || 0);
        const item = {
            _id: generateId(),
            name: vc.name,
            type: "class",
            img: compendiumImageFor("classes", vc),
            system: {
                description: vc.description || "",
                source: vc.source || "SRD 3.5 Unearthed Arcana",
                classType: "base, variant",
                isVariant: true,
                variantOf: vc.variantOf || "",
                startingGold: vc.startingGold || getStartingGoldSpec(vc.variantOf || vc.name).formula,
                level: 0,
                hitDie: vc.hitDie || "d8",
                bab: vc.bab || "med",
                saves: vc.saves || { fort: "low", ref: "low", will: "low" },
                skillRanksPerLevel: vc.skillRanksPerLevel ?? 2,
                classSkills: Array.isArray(vc.classSkills) ? [...vc.classSkills] : [],
                requirements: {
                    req_base_attack_bonus: "",
                    req_feat: "",
                    req_race: "",
                    req_skill: "",
                    req_alignment: vc.alignment || "",
                    req_spells: "",
                    req_special: "",
                    req_languages: "",
                    req_psionics: "",
                    req_weapon_proficiency: "",
                    req_epic_feat: ""
                },
                featuresByLevel: vc.featuresByLevel || {},
                spellcasting: {
                    type: sc.type || "none",
                    ability: sc.ability || "",
                    spellLists: sc.spellLists || "",
                    domainSlots: Number(sc.domainSlots) || 0,
                    customSpells: Array.isArray(sc.customSpells) ? sc.customSpells : [],
                    progression: derivedProg,
                },
                quantity: 1, weight: 0, price: 0, identified: true
            }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        variantCount++;
    }
    let specialCount = 0;
    for (const entry of SPECIAL_CASE_CLASSES) {
        if (seenClassNames.has(entry.name.toLowerCase())) continue;
        seenClassNames.add(entry.name.toLowerCase());
        const item = specialClassItemData(entry, generateId());
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        specialCount++;
    }
    await batch.write(); await classesDb.close();
    console.log(`  ${rawClasses.length} classes, ${variantCount} UA variant classes, and ${specialCount} special-case classes packed (${rawClasses.length + variantCount + specialCount} total).`);
    if (classesOnly) {
        console.log("\n✅ Classes compendium packed successfully!");
        return;
    }
    }

    // ===================== EQUIPMENT =====================
    if (!hasOnly || equipmentOnly) {
    console.log("Packing Equipment...");
    const { SRD_NPC_SERVICES, buildServiceItemData } = await import('./module/helpers/npc-services.mjs');
    const { catalogLightSource, lightSourceSystemData, parseLightFromDescription } = await import('./module/helpers/light-sources.mjs');
    const equipDb = await openFreshDb(path.join(basePath, 'srd-equipment'));
    const rawEquip = readJson('raw_equipment.json');
    batch = equipDb.batch();
    const seenEquipNames = new Set();
    const hasEquipValue = (v) => v != null && String(v).trim() !== "" && !/^(none|—|-)$/i.test(String(v).trim());
    for (const row of rawEquip) {
        const cat = (row.category || "").toLowerCase();
        const subcat = (row.subcategory || "").toLowerCase();
        let type = "equipment"; let extra = {};
        if (cat.includes("weapon") || hasEquipValue(row.dmg_m) || hasEquipValue(row.dmg_s)) {
            type = "weapon";
            let wt = "simple"; if (subcat.includes("martial")) wt = "martial"; else if (subcat.includes("exotic")) wt = "exotic";
            let ws = "melee"; if (subcat.includes("ranged") || row.range_increment) ws = "ranged";
            extra = { weaponType:wt, weaponSubtype:ws, proficient:true, enhancement:0, material:"", size:"med", properties:{},
                activation:{type:"standard",cost:1}, duration:{value:"",units:""}, range:{value:row.range_increment||null,units:row.range_increment?"ft":""},
                target:{value:"",type:""}, uses:{value:0,max:0,per:""}, actionType:ws==="melee"?"mwak":"rwak", attackBonus:"",
                damage:{parts:hasEquipValue(row.dmg_m)?[[row.dmg_m,""]]:[]}, save:{ability:"",dc:null},
                critical:{range:row.critical?(parseInt(row.critical.match(/\d+/)?.[0])||20):20, multiplier:row.critical?(parseInt(row.critical.match(/x(\d+)/)?.[1])||2):2} };
        } else if (cat.includes("armor") || cat.includes("shield") || hasEquipValue(row.armor_shield_bonus)) {
            type = "armor";
            const armorText = `${cat} ${subcat}`;
            const at = armorText.includes("light")?"light":armorText.includes("medium")?"medium":armorText.includes("heavy")?"heavy":armorText.includes("shield")?"shield":"light";
            extra = { armorType:at, acBonus:parseInt(row.armor_shield_bonus)||0, maxDex:hasEquipValue(row.maximum_dex_bonus)?parseInt(row.maximum_dex_bonus):null,
                acp:parseInt(row.armor_check_penalty)||0, spellFailure:parseInt(row.arcane_spell_failure_chance)||0, enhancement:0, material:"", equipped:false, size:"med" };
        } else if (cat.includes("service")) {
            extra = { equipmentType: "service", service: { unlimited: true, effect: "none" } };
        }
        const packedLight = catalogLightSource(row.name) || parseLightFromDescription(row.full_text);
        if (packedLight) extra.lightSource = lightSourceSystemData(packedLight);
        const item = {
            _id: generateId(), name: row.name, type, img: compendiumImageFor("equipment", row),
            system: { description: row.full_text||"", source: row.reference||"", quantity:1, weight:parseFloat(row.weight)||0,
                price: row.cost ? parseFloat(row.cost.replace(/[^0-9.]/g,''))||0 : 0, identified:true, ...extra }
        };
        seenEquipNames.add(String(row.name || "").trim().toLowerCase());
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    let serviceCount = 0;
    for (const preset of SRD_NPC_SERVICES) {
        if (seenEquipNames.has(preset.name.toLowerCase())) continue;
        seenEquipNames.add(preset.name.toLowerCase());
        const item = { _id: generateId(), ...buildServiceItemData(preset) };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
        serviceCount++;
    }
    await batch.write(); await equipDb.close();
    console.log(`  ${rawEquip.length} equipment items and ${serviceCount} NPC services packed (${rawEquip.length + serviceCount} total).`);
    if (equipmentOnly) {
        console.log("\n✅ Equipment compendium packed successfully!");
        return;
    }
    }

    // ===================== MAGIC ITEMS =====================
    if (!hasOnly) {
    console.log("Packing Magic Items...");
    const { catalogLightSource, lightSourceSystemData } = await import('./module/helpers/light-sources.mjs');
    const itemsDb = await openFreshDb(path.join(basePath, 'srd-items'));
    const rawItems = readJson('raw_items.json');
    batch = itemsDb.batch();
    for (const row of rawItems) {
        const packedLight = catalogLightSource(row.name);
        const item = {
            _id: generateId(), name: row.name, type: "equipment", img: compendiumImageFor("items", row),
            system: { description: row.full_text||"", source: row.reference||"", equipmentType:"wondrous", equipped:false, slot:"slotless",
                quantity:1, weight:parseFloat(row.weight)||0, price: row.price ? parseFloat(row.price.replace(/[^0-9.]/g,''))||0 : 0, identified:true,
                ...(packedLight ? { lightSource: lightSourceSystemData(packedLight) } : {}) }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await itemsDb.close();
    console.log(`  ${rawItems.length} magic items packed.`);
    }

    // ===================== DOMAINS =====================
    if (!hasOnly || domainsOnly) {
    console.log("Packing Domains...");
    const { normalizeDomainSpells, extractDomainClassSkills } = await import('./module/helpers/domains.mjs');
    const { CTSDND35 } = await import('./module/helpers/config.mjs');
    const domainsDb = await openFreshDb(path.join(basePath, 'srd-domains'));
    const rawDomains = readJson('raw_domains.json');
    batch = domainsDb.batch();
    for (const row of rawDomains) {
        const grantedPower = String(row.granted_powers || "").trim();
        const domainSpells = normalizeDomainSpells(row);
        const bonusClassSkills = extractDomainClassSkills(grantedPower, CTSDND35.skills);
        const item = {
            _id: generateId(), name: row.name, type: "feature", img: compendiumImageFor("domains", row),
            system: {
                description: row.full_text||"", source: row.reference||"", featureType:"domain", classSource:"Cleric",
                grantedPower, domainSpells, bonusClassSkills,
                activation:{type:"",cost:1}, duration:{value:"",units:""}, range:{value:null,units:""}, target:{value:"",type:""},
                uses:{value:0,max:0,per:""}, actionType:"", attackBonus:"", damage:{parts:[]}, save:{ability:"",dc:null},
                critical:{range:20,multiplier:2}, quantity:1, weight:0, price:0, identified:true
            }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await domainsDb.close();
    console.log(`  ${rawDomains.length} domains packed.`);
    if (domainsOnly) {
        console.log("\n✅ Domains compendium packed successfully!");
        return;
    }
    }

    // ===================== POWERS (Psionic) =====================
    if (!hasOnly) {
    const powersDb = await openFreshDb(path.join(basePath, 'srd-powers'));
    const rawPowers = readJson('raw_powers.json');
    batch = powersDb.batch();
    for (const row of rawPowers) {
        const item = {
            _id: generateId(), name: row.name, type: "spell", img: compendiumImageFor("powers", row),
            system: { description: row.full_text||row.description||"", source: row.reference||"",
                spellLevel: parseSpellLevel(row.level), school: row.discipline||"",
                components:{verbal:false,somatic:false,material:false,focus:false,divineFocus:false},
                materialComponent:"", castingTime: row.manifesting_time||"",
                spellResistance: row.power_resistance ? row.power_resistance.toLowerCase().includes('yes') : false,
                prepared:false, domain: row.descriptor||"",
                activation:{type:"",cost:1}, duration:{value:row.duration||"",units:""}, range:{value:row.range||"",units:""},
                target:{value:row.target||"",type:""}, uses:{value:0,max:0,per:""}, actionType:"", attackBonus:"",
                damage:{parts:[]}, save:{ability:"",dc:null}, critical:{range:20,multiplier:2},
                quantity:1, weight:0, price:0, identified:true }
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await powersDb.close();
    console.log(`  ${rawPowers.length} psionic powers packed.`);
    }

    // ===================== TEMPLATES =====================
    if (!hasOnly || templatesOnly) {
    console.log("Packing Creature Templates...");
    const { SRD_CREATURE_TEMPLATES } = await import('./module/helpers/srd-templates.mjs');
    const { DEFAULT_TEMPLATE_IMG, normalizeTemplateSystem } = await import('./module/helpers/creature-templates.mjs');
    const templatesDb = await openFreshDb(path.join(basePath, 'srd-templates'));
    batch = templatesDb.batch();
    for (const tpl of SRD_CREATURE_TEMPLATES) {
        const item = {
            _id: generateId(),
            name: tpl.name,
            type: "template",
            img: tpl.img || DEFAULT_TEMPLATE_IMG,
            system: normalizeTemplateSystem(tpl.system),
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await templatesDb.close();
    console.log(`  ${SRD_CREATURE_TEMPLATES.length} creature templates packed.`);
    }

    // ===================== SKILLS =====================
    if (!hasOnly || skillsOnly) {
    console.log("Packing Skills...");
    const { SRD_SKILLS } = await import('./module/helpers/srd-skills.mjs');
    const skillsDb = await openFreshDb(path.join(basePath, 'srd-skills'));
    batch = skillsDb.batch();
    for (const skill of SRD_SKILLS) {
        const item = {
            _id: generateId(),
            name: skill.name,
            type: "skill",
            img: "icons/svg/book.svg",
            system: {
                description: skill.description || "",
                source: skill.source || "SRD 3.5",
                skillKey: skill.key,
                ability: skill.ability || "",
                trainedOnly: Boolean(skill.trainedOnly),
                armorCheck: Boolean(skill.armorCheck),
                noCheck: Boolean(skill.noCheck),
            },
        };
        batch.put(`!items!${item._id}`, JSON.stringify(item));
    }
    await batch.write(); await skillsDb.close();
    console.log(`  ${SRD_SKILLS.length} skills packed.`);
    }

    console.log("\n✅ All compendiums packed successfully!");
}

packData().catch(console.error);
