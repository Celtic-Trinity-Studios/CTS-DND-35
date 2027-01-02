/**
 * Default attitudes between races, drawn from classic 3.5e race relations.
 * Values are price percentages: negative is a discount, positive is a markup.
 */

export const SAME_RACE_PCT = -10;

const PEOPLES = [
  "Human", "Silverbrow Human", "Dwarf", "Elf", "Gnome", "Half-Elf",
  "Half-Orc", "Halfling", "Goliath", "Catfolk", "Kobold", "Goblin",
];

// Row = the race doing the judging. Column = the race being judged, in PEOPLES order.
const PEOPLE_TABLE = {
  //                 Hu  Si  Dw  El  Gn  He  Ho  Hf  Go  Ca  Ko  Gb
  Human:            [0, -5, -2, -2, -2, -5,  5, -5,  0,  0, 10, 15],
  "Silverbrow Human": [-5, 0, -2, -2, -2, -5,  5, -5,  0,  0,  5, 15],
  Dwarf:            [-2, -2, 0,  5, -5,  0, 10, -2, -5,  5, 15, 20],
  Elf:              [0,  0,  5,  0, -2, -2, 10, -2,  0, -5, 10, 15],
  Gnome:            [-2, -2, -5, -2, 0, -2,  5, -5,  0,  0, 20, 15],
  "Half-Elf":       [-5, -5, 0, -5, -2,  0,  0, -5,  0, -2, 10, 15],
  "Half-Orc":       [0,  0, 10, 10,  5,  0,  0, -2, -2,  0,  5,  5],
  Halfling:         [-5, -5, -2, -2, -5, -5,  0,  0, -2, -5, 10, 15],
  Goliath:          [-2, -2, -5,  0,  0, -2,  0, -2,  0,  0, 10, 15],
  Catfolk:          [-2, -2,  5, -5,  0, -2,  5, -5,  0,  0, 10, 15],
  Kobold:           [10, 10, 15, 10, 20, 10, 10, 10, 10, 10,  0,  5],
  Goblin:           [15, 15, 20, 15, 15, 15,  5, 15, 15, 15,  5,  0],
};

const CREATURES = {
  Dragon: "dragon",
  Androsphinx: "sphinx",
  Aboleth: "aboleth",
  "Air Elemental": "elemental",
  Horse: "horse",
  Rat: "rat",
  "Dire Rat": "rat",
  "Monstrous Spider": "vermin",
  "Monstrous Centipede": "vermin",
  Skeleton: "undead",
};

const ROUGH = new Set(["Kobold", "Goblin"]);

// How an ordinary people regards each kind of creature, with per-race exceptions.
const PEOPLE_VIEW = { dragon: 10, sphinx: -2, aboleth: 20, elemental: 0, horse: -5, rat: 15, vermin: 15, undead: 20 };
const ROUGH_VIEW = { dragon: 0, sphinx: 15, aboleth: 15, elemental: 5, horse: 5, rat: 0, vermin: 5, undead: 10 };
const PEOPLE_EXCEPTIONS = {
  "Silverbrow Human": { Dragon: 0 },
  Dwarf: { Dragon: 15, Horse: 0 },
  Elf: { Horse: -8, Androsphinx: -5 },
  Gnome: { Horse: -5 },
  "Half-Orc": { Androsphinx: 0, Rat: 10, "Dire Rat": 10 },
  Goliath: { Horse: 0, Androsphinx: -5 },
  Catfolk: { Androsphinx: -8, Horse: 0, Rat: 10 },
  Kobold: { Dragon: -8 },
  Goblin: { Rat: -5, "Dire Rat": -5 },
};

// How each kind of creature regards others.
const CREATURE_VIEW = {
  dragon: { people: 10, rough: 10, dragon: 0, sphinx: 5, aboleth: 10, elemental: 5, horse: 5, rat: 10, vermin: 10, undead: 10 },
  sphinx: { people: 0, rough: 15, dragon: 5, sphinx: 0, aboleth: 20, elemental: 0, horse: 0, rat: 10, vermin: 10, undead: 20 },
  aboleth: { people: 15, rough: 15, dragon: 10, sphinx: 15, aboleth: 0, elemental: 5, horse: 10, rat: 10, vermin: 10, undead: 10 },
  elemental: { people: 0, rough: 0, dragon: 0, sphinx: 0, aboleth: 0, elemental: -5, horse: 0, rat: 0, vermin: 0, undead: 0 },
  horse: { people: -5, rough: 10, dragon: 15, sphinx: 5, aboleth: 15, elemental: 5, horse: -5, rat: 5, vermin: 10, undead: 15 },
  rat: { people: 10, rough: 0, dragon: 10, sphinx: 10, aboleth: 10, elemental: 5, horse: 5, rat: -8, vermin: 10, undead: 5 },
  vermin: { people: 15, rough: 15, dragon: 15, sphinx: 15, aboleth: 15, elemental: 10, horse: 15, rat: 15, vermin: 10, undead: 5 },
  undead: { people: 20, rough: 20, dragon: 20, sphinx: 20, aboleth: 20, elemental: 10, horse: 20, rat: 15, vermin: 10, undead: -5 },
};
const CREATURE_EXCEPTIONS = {
  Dragon: { Kobold: -5, "Silverbrow Human": 0, Dwarf: 15 },
  Androsphinx: { Catfolk: -8, Elf: -5, Goliath: -5, Human: -2 },
  Horse: { Elf: -8, Catfolk: 5 },
  Rat: { Catfolk: 20, Goblin: -5 },
  "Dire Rat": { Catfolk: 20, Goblin: -5 },
};

const CANONICAL = new Map([...PEOPLES, ...Object.keys(CREATURES)].map((n) => [n.toLowerCase(), n]));
CANONICAL.set("half elf", "Half-Elf");
CANONICAL.set("half orc", "Half-Orc");

function _kind(name) {
  if (ROUGH.has(name)) return "rough";
  return PEOPLE_TABLE[name] ? "people" : CREATURES[name];
}

export function hasDefaultRaceRelations(name) {
  return CANONICAL.has(String(name ?? "").trim().toLowerCase());
}

/** Default price % that `from` applies to `to`, or null when either race is unknown. */
export function defaultRaceRelationPct(from, to) {
  const a = CANONICAL.get(String(from ?? "").trim().toLowerCase());
  const b = CANONICAL.get(String(to ?? "").trim().toLowerCase());
  if (!a || !b) return null;
  if (a === b) return SAME_RACE_PCT;
  const ka = _kind(a);
  const kb = _kind(b);
  if (PEOPLE_TABLE[a]) {
    if (PEOPLE_TABLE[b]) return PEOPLE_TABLE[a][PEOPLES.indexOf(b)];
    return PEOPLE_EXCEPTIONS[a]?.[b] ?? (ROUGH.has(a) ? ROUGH_VIEW : PEOPLE_VIEW)[kb];
  }
  return CREATURE_EXCEPTIONS[a]?.[b] ?? CREATURE_VIEW[ka][kb];
}

/** Build relation rows from `from` toward each known race in `targets` ({ name, uuid }). */
export function buildDefaultRaceRelations(from, targets) {
  const rows = [];
  for (const t of targets ?? []) {
    if (String(t?.name ?? "").trim().toLowerCase() === String(from ?? "").trim().toLowerCase()) continue;
    const pct = defaultRaceRelationPct(from, t?.name);
    if (pct === null) continue;
    rows.push({ name: String(t.name).trim(), uuid: String(t.uuid ?? ""), pct });
  }
  return rows.sort((x, y) => x.pct - y.pct || x.name.localeCompare(y.name));
}
