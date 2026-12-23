/**
 * Rebuild tools/implementation-desk/index.html from the mechanics gap analysis.
 *
 * Run from the repo root:
 *   node tools/implementation-desk/build.mjs
 *
 * Rows come from docs/MECHANICS-GAP-ANALYSIS.md. RULES below refile a row
 * into a more useful area. Everything else stays with its audit section.
 * Checks and notes are not in the markdown — the page stores those in the browser.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const gapPath = path.join(root, "docs", "MECHANICS-GAP-ANALYSIS.md");
const templatePath = path.join(here, "page.html");
const outPath = path.join(here, "index.html");

const CATEGORIES = [
  {
    id: "pipeline",
    group: "First",
    short: "One bonus path",
    title: "Start here — one bonus path",
    blurb: "Test stacking. Add two bonuses of the same type and one of a different type, then read AC, saves, skills, and attacks.",
  },
  {
    id: "armor",
    group: "First",
    short: "Armor and load",
    title: "Armor, weight, and the penalties they cause",
    blurb: "Armor check penalty, spell failure, speed loss, and carrying capacity — including the skills those penalties touch.",
  },
  {
    id: "character",
    group: "Play",
    short: "The character",
    title: "The character",
    blurb: "Test scores, hit points, senses, movement, and the identity fields on the character.",
  },
  {
    id: "levels",
    group: "Play",
    short: "Levels and classes",
    title: "Levels and class gains",
    blurb: "Hit dice, skill points, features granted by level, prestige entry, familiars, and multiclass math.",
  },
  {
    id: "skills",
    group: "Play",
    short: "Skills",
    title: "Skills",
    blurb: "Test synergies, take 10, opposed checks, and each skill procedure.",
  },
  {
    id: "feats",
    group: "Play",
    short: "Feats and features",
    title: "Feats and features",
    blurb: "Prerequisites, bonus-feat budgets, metamagic, and class or race features that should change the sheet.",
  },
  {
    id: "attacking",
    group: "Play",
    short: "Attacking",
    title: "Attacking",
    blurb: "Test the attack roll, extra attacks, critical hits, and the damage card.",
  },
  {
    id: "defense",
    group: "Play",
    short: "Defense",
    title: "Defense",
    blurb: "Test AC, saves, damage reduction, energy, and miss chance.",
  },
  {
    id: "round",
    group: "Play",
    short: "The combat round",
    title: "The combat round",
    blurb: "Actions, movement, attacks of opportunity, flanking, and maneuvers.",
  },
  {
    id: "conditions",
    group: "Play",
    short: "Conditions",
    title: "Conditions and recovery",
    blurb: "Status effects, poison, dying, and healing.",
  },
  {
    id: "gear",
    group: "Play",
    short: "Gear",
    title: "Gear",
    blurb: "Hands, materials, ammunition, charges, and body slots.",
  },
  {
    id: "spells",
    group: "Play",
    short: "Spellcasting",
    title: "Spellcasting",
    blurb: "Preparing, spending slots, and getting a spell from the sheet into the world.",
  },
  {
    id: "monsters",
    group: "Play",
    short: "Monsters",
    title: "Monsters and encounters",
    blurb: "Type traits, special attacks, challenge ratings, and treasure.",
  },
  {
    id: "place",
    group: "Play",
    short: "Battlefield and wild",
    title: "The battlefield and the wild",
    blurb: "Terrain, hazards, light, and token rules that should match the sheet.",
  },
  {
    id: "town",
    group: "Play",
    short: "Talk and coin",
    title: "Talk, time, and coin",
    blurb: "Social checks, downtime, crafting, and prices. Faction trade that already works stays in this area, marked in the system.",
  },
  {
    id: "authoring",
    group: "Play",
    short: "Authoring",
    title: "Authoring",
    blurb: "Test formula keys and the documented hooks a macro would call.",
  },
  {
    id: "psionics",
    group: "Optional",
    parked: true,
    short: "Psionics",
    title: "Psionics",
    blurb: "Expanded Psionics Handbook. Off the main count until you include it.",
  },
  {
    id: "house",
    group: "Play",
    short: "House rules",
    title: "House rules and later features",
    blurb: "Warlock, artificer, incarnum, the Update Log, and the other later play features.",
  },
  {
    id: "books",
    group: "Optional",
    parked: true,
    short: "Other books",
    title: "Other books",
    blurb: "Epic, the Tomes, and setting books. Listed here and left off the main count. Include one only if you mean to test it.",
  },
];

const ROADMAP = [
  {
    id: "pipeline",
    title: "One bonus path",
    blurb: "One route from equipped items, buffs, and conditions into AC, saves, skills, speed, attack, and damage.",
  },
  {
    id: "armor",
    title: "Armor and load",
    blurb: "Check penalty, spell failure, speed, weight, and the skill penalties that follow from them.",
  },
  {
    id: "combat",
    title: "Combat math",
    blurb: "Attack breakdowns, critical hits, damage reduction, and energy. Iterative attacks already roll.",
  },
  {
    id: "spells",
    title: "Spellcasting",
    blurb: "Slots, difficulty class, caster level, concentration, and armor failure, from the sheet through the cast.",
  },
  {
    id: "actions",
    title: "The combat round",
    blurb: "Attacks of opportunity, flanking, reach, and the maneuvers around them.",
  },
  {
    id: "canvas",
    title: "The map",
    blurb: "Threat and vision that follow the sheet. Worth doing after reach is trustworthy.",
  },
  {
    id: "conditions",
    title: "Conditions and healing",
    blurb: "Status effects that change numbers, plus dying and stable.",
  },
  {
    id: "monsters",
    title: "Monsters",
    blurb: "Treasure, spell-like counters, and type tags before a full trait engine.",
  },
  {
    id: "authoring",
    title: "Authoring",
    blurb: "Formulas and documented hooks for the gaps you still resolve by hand.",
  },
];

/** First match wins. Patterns run against a normalized lowercase title. */
const RULES = [
  { cat: "pipeline", test: /circumstance \/ competence \/ insight/ },
  { cat: "pipeline", test: /stacking rules \(same-source/ },
  { cat: "pipeline", test: /passive numeric bonuses from feats/ },
  { cat: "pipeline", test: /dodge, deflection, insight/ },
  { cat: "pipeline", test: /saving throw bonuses by source/ },
  { cat: "pipeline", test: /circumstance bonuses on saves/ },
  { cat: "pipeline", test: /active effects driving mods/ },
  { cat: "pipeline", test: /melee attack bonus decomposition/ },
  { cat: "armor", test: /armor check penalty on skills/ },
  { cat: "armor", test: /double armor penalty/ },
  { cat: "armor", test: /fatigue \/ encumbrance to skills/ },
  { cat: "armor", test: /^speed - land/ },
  { cat: "armor", test: /^armor stats \(bonus, max dex/ },
  { cat: "armor", test: /^weight & encumbrance$/ },
  { cat: "armor", test: /load limits by strength/ },
  { cat: "armor", test: /medium \/ heavy encumbrance penalties/ },
  { cat: "town", test: /appraise tied to trade/ },
  { cat: "place", test: /threatened-area overlay/ },
  { cat: "round", test: /automatic flanking/ },
  { cat: "gear", test: /equipment slot enforcement/ },
  { cat: "gear", test: /advanced ammunition/ },
  { cat: "monsters", test: /npc treasure blocks/ },
  { cat: "round", test: /optional heavy combat tracker/ },
  { cat: "round", test: /encounter \/ initiative extensions/ },
];

const SECTION_CATEGORY = {
  1: "character",
  2: "levels",
  3: "skills",
  4: "feats",
  5: "attacking",
  6: "defense",
  7: "round",
  8: "conditions",
  9: "gear",
  10: "spells",
  11: "psionics",
  12: "monsters",
  13: "place",
  14: "town",
  15: "town",
  16: "place",
  17: "authoring",
  20: "books",
  21: "house",
};

function plain(md) {
  return String(md || "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function keyOf(title) {
  return plain(title)
    .toLowerCase()
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[—–]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function auditOf(cell, section) {
  const text = plain(cell);
  if (/out of scope/i.test(text)) return "out";
  if (/\bpartial\b/i.test(text)) return "partial";
  if (/\bmissing\b/i.test(text)) return "missing";
  if (/\bpresent\b/i.test(text)) return "present";
  if (section === 20) return "out";
  return null;
}

function roadmapOf(cat, section) {
  switch (cat) {
    case "pipeline":
      return "pipeline";
    case "armor":
      return "armor";
    case "attacking":
    case "defense":
      return "combat";
    case "spells":
      return "spells";
    case "round":
      return "actions";
    case "conditions":
      return "conditions";
    case "monsters":
      return "monsters";
    case "authoring":
      return "authoring";
    case "place":
      return section === 13 ? null : "canvas";
    default:
      return null;
  }
}

function slug(section, title, used) {
  const base = `${section}-${keyOf(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 72)}`;
  let id = base || `${section}-row`;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  used.add(id);
  return id;
}

function parseGap(markdown) {
  const items = [];
  const used = new Set();
  let section = 0;
  let sectionTitle = "";
  let table = [];

  function flush() {
    if (!table.length || !SECTION_CATEGORY[section]) {
      table = [];
      return;
    }
    for (const line of table) {
      if (!line.trim().endsWith("|")) continue;
      const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
      if (!cells.length) continue;
      if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
      const head = plain(cells[0]).toLowerCase();
      if (head === "topic" || head === "capability") continue;
      const title = plain(cells[0]);
      if (!title) continue;
      const audit = auditOf(cells[1] || "", section);
      if (!audit) {
        throw new Error(`No status for §${section} “${title}”`);
      }
      let gap = plain(cells[2] || "");
      if (!gap) {
        gap = audit === "out"
          ? plain(cells[1] || "")
          : plain(cells[1] || "").replace(/^(Present|Partial|Missing|Out of scope)\b\s*/i, "").trim();
      }
      items.push({
        id: slug(section, title, used),
        title,
        audit,
        gap,
        section,
        sectionTitle,
        order: items.length,
      });
    }
    table = [];
  }

  for (const line of markdown.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(\d+)\.\s+(.+)$/);
    if (heading) {
      flush();
      section = Number(heading[1]);
      sectionTitle = plain(heading[2]);
      continue;
    }
    if (line.startsWith("|")) {
      table.push(line);
      continue;
    }
    if (table.length) flush();
  }
  flush();
  return items;
}

const HOW = {
  pipeline: "On a character, add two bonuses of the same type and one of a different type. Pass when same-type bonuses do not stack and different types do.",
  armor: "Equip the armor or change the load, then read AC, speed, skills, and spell failure. Pass when those numbers follow the armor and encumbrance rules.",
  character: "Set the score, flag, or sense this row names and read the derived number. Pass when it matches the character rule.",
  levels: "Level the class or spend the experience this row names. Pass when hit dice, skills, features, or the experience bar update.",
  skills: "Make the skill check this row names, including take 10 or an opposed check if that is the rule. Pass when the modifier and the result match.",
  feats: "Add the feat or class feature, then make the roll it should change. Pass when the bonus, the extra option, or the prerequisite check is right.",
  attacking: "Roll the attack this row names and read the chat card. Pass when the attack bonus, threat range, damage, and notes match the combat rule.",
  defense: "Force the save, the reduction, or the miss chance this row names. Pass when the remaining damage or the save total is right.",
  round: "Start a turn and take the action this row names. Pass when actions, attacks of opportunity, movement, or durations update.",
  conditions: "Apply the condition and try to act or be hit. Pass when attack, AC, movement, and actions match that condition.",
  gear: "Add or equip the item and use it. Pass when the slot, the price, the quantity, or the combat note is right.",
  spells: "Prepare or cast the spell and read the card. Pass when the difficulty class, the slot, failure chance, and save notes match the spell.",
  psionics: "Set manifester level and power points, then spend or manifest. Pass when the pool and the difficulty class follow the psionics rule. Off the main count until you include it.",
  monsters: "Open the creature and use the special this row names. Pass when challenge rating, attacks, or the special ability resolve.",
  place: "Use the token or the scene action this row names. Pass when reach, light, cover, or the hazard matches the table.",
  town: "Run the downtime, price, or social check this row names. Pass when the result matches the rule.",
  authoring: "Create or edit the record this row names. Pass when it shows on the sheet or in the compendium the way you entered it.",
  house: "Open the live world and try the feature this row names. Pass when the screen, the roll, or the saved result matches the note.",
  books: "Out of scope. Leave it parked unless you decide to test a book this system does not claim to support.",
};

function assign(items) {
  const hits = RULES.map(() => []);
  for (const item of items) {
    const key = keyOf(item.title);
    const index = RULES.findIndex((rule) => rule.test.test(key));
    const fallback = SECTION_CATEGORY[item.section];
    if (!fallback) throw new Error(`No category for section ${item.section}`);
    if (index >= 0) {
      hits[index].push(item.title);
      item.cat = RULES[index].cat;
      item.moved = item.cat !== fallback;
    } else {
      item.cat = fallback;
      item.moved = false;
    }
    if (item.section === 20 && (item.audit === "present" || item.audit === "partial")) {
      item.cat = "house";
      item.moved = true;
    }
    item.roadmap = roadmapOf(item.cat, item.section);
    item.how = HOW[item.cat] || HOW.character;
    if (!CATEGORIES.some((cat) => cat.id === item.cat)) {
      throw new Error(`Unknown category ${item.cat} on ${item.title}`);
    }
  }
  const problems = [];
  RULES.forEach((rule, index) => {
    if (hits[index].length !== 1) {
      problems.push(`${rule.test} matched ${hits[index].length}: ${hits[index].join(" | ")}`);
    }
  });
  if (problems.length) {
    throw new Error(`Regroup rules must match one row each:\n${problems.join("\n")}`);
  }
}

const items = parseGap(fs.readFileSync(gapPath, "utf8"));
assign(items);

if (items.length < 250 || items.length > 400) {
  throw new Error(`Unexpected row count: ${items.length}`);
}

const counts = items.reduce((bag, item) => {
  bag[item.audit] = (bag[item.audit] || 0) + 1;
  return bag;
}, {});
const byCat = items.reduce((bag, item) => {
  bag[item.cat] = (bag[item.cat] || 0) + 1;
  return bag;
}, {});

const data = {
  builtAt: new Date().toISOString(),
  source: "docs/MECHANICS-GAP-ANALYSIS.md",
  intro: "This is the test list for a workable 3.5e SRD game. Every in-scope feature starts unchecked. Tick a row only after you have tried it in Foundry and it worked. If it fails, mark it not working and write what you saw. Out-of-scope books stay under Books and do not count until you include them. Results and notes stay in this browser.",
  regroup: [
    { title: "One bonus path", text: "pulls typed bonuses, stacking, and active effects out of skills, feats, attacks, and defense." },
    { title: "Armor and load", text: "pulls check penalty, weight, and speed loss out of skills, the character, and gear." },
    { title: "Battlefield and wild", text: "joins wilderness hazards with tokens, vision, and reach." },
    { title: "Talk and coin", text: "joins social downtime with prices and crafting. Faction trade that already works stays here as in the system." },
    { title: "The old UX grab-bag", text: "is split: threat goes to the battlefield, the combat tracker to the round, ammunition to gear, treasure to monsters." },
  ],
  offpathBlurb: "Test these after the main steps. They are real rules, and they are not on the nine steps: identity, leveling detail, skill special cases, feat catalogs, leftover gear, town procedures, and wilderness hazards.",
  categories: CATEGORIES,
  roadmap: ROADMAP,
  items,
};

const json = JSON.stringify(data).replace(/</g, "\\u003c");
const template = fs.readFileSync(templatePath, "utf8");
if (!template.includes("__DESK_DATA__")) throw new Error("page.html is missing __DESK_DATA__");
const html = template.replace("__DESK_DATA__", json);
if (html.includes("__DESK_DATA__")) throw new Error("token remained");
fs.writeFileSync(outPath, html);

console.log(`Wrote ${path.relative(root, outPath)}`);
console.log(`Rows: ${items.length}`, counts);
console.log("By area:", byCat);
console.log(`Moved: ${items.filter((item) => item.moved).length}`);
