/**
 * Caster level, prestige casting advancement, preparation mode, and psionic power points.
 * Pure helpers shared by actor preparation, both wizards, and the sheet editor.
 *
 * Persistent choices live in system.rules.progression:
 *   advance[prestigeKey] = { mode, targets: { t0, t1 }, byLevel: { t0: { l3: key } }, bonusSlot }
 *   casting[casterKey]   = { casterLevel, clBonus, extraLevels, preparation, ability, ppBonus }
 */

const int = (v) => Math.trunc(Number(v) || 0);
const lower = (v) => String(v ?? "").trim().toLowerCase();

export function castingKey(name) {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "class";
}

const ABILITIES = Object.assign(Object.create(null), { str: "str", strength: "str", dex: "dex", dexterity: "dex", con: "con", constitution: "con", int: "int", intelligence: "int", wis: "wis", wisdom: "wis", cha: "cha", charisma: "cha" });
export function castingAbility(raw) {
  return ABILITIES[lower(raw)] || "";
}

export function classText(system) {
  const raw = system?.description;
  if (typeof raw === "string") return raw;
  if (!raw || typeof raw !== "object") return "";
  return String(raw.value ?? raw.content ?? raw.html ?? raw.text ?? "");
}

export function plainText(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/* ------------------------------------------------------------------ SRD data */

const range = (a, b, step = 1) => { const out = []; for (let i = a; i <= b; i += step) out.push(i); return out; };

const CORE_CASTERS = Object.assign(Object.create(null), {
  wizard: ["arcane", "int", "prepared"],
  sorcerer: ["arcane", "cha", "spontaneous"],
  bard: ["arcane", "cha", "spontaneous"],
  cleric: ["divine", "wis", "prepared"],
  druid: ["divine", "wis", "prepared"],
  paladin: ["divine", "wis", "prepared"],
  ranger: ["divine", "wis", "prepared"],
  adept: ["divine", "wis", "prepared"],
  assassin: ["arcane", "int", "spontaneous"],
  blackguard: ["divine", "wis", "prepared"],
});

const PSION_PP = [2, 6, 11, 17, 25, 35, 46, 58, 72, 88, 106, 126, 147, 170, 195, 221, 250, 280, 311, 343];
const PSION_MAX = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9];
const PSION_DISCIPLINES = ["egoist", "kineticist", "nomad", "seer", "shaper", "telepath"];

function psiTable(pp, known, max) {
  const out = {};
  pp.forEach((p, i) => { out[i + 1] = { pp: p, known: known[i], max: max[i] }; });
  return out;
}

const SRD_PSIONICS = Object.assign(Object.create(null), {
  psion: { ability: "int", lists: ["psion", ...PSION_DISCIPLINES], table: psiTable(PSION_PP, [3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 22, 24, 25, 27, 28, 30, 31, 33, 34, 36], PSION_MAX) },
  wilder: { ability: "cha", lists: ["wilder"], table: psiTable(PSION_PP, [1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11], [1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9]) },
  "psychic warrior": {
    ability: "wis", lists: ["psychic warrior"],
    table: psiTable([0, 1, 3, 5, 7, 11, 15, 19, 23, 27, 35, 43, 51, 59, 67, 79, 91, 103, 115, 127], range(1, 20), [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 6, 6]),
  },
  "psionic fist": { ability: "wis", lists: ["psychic warrior"], table: psiTable([1, 3, 6, 10, 15, 23, 31, 43, 55, 71], range(1, 10), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5]) },
  "war mind": { ability: "wis", lists: ["psychic warrior"], table: psiTable([2, 5, 9, 14, 20, 28, 37, 47, 58, 70], [1, 2, 2, 3, 3, 4, 4, 5, 5, 6], [1, 1, 1, 2, 2, 3, 3, 4, 4, 5]) },
});

/** Fallback for SRD prestige classes whose rules text is missing from the item. */
const SRD_ADVANCEMENT = Object.assign(Object.create(null), {
  "eldritch knight": [["arcane", range(2, 10)]],
  archmage: [["arcane", range(1, 5)]],
  loremaster: [["any", range(1, 10)]],
  "arcane trickster": [["any", range(1, 10)]],
  thaumaturgist: [["any", range(1, 5)]],
  "mystic theurge": [["arcane", range(1, 10)], ["divine", range(1, 10)]],
  cerebremancer: [["arcane", range(1, 10)], ["psionic", range(1, 10)]],
  "agent retriever": [["any", range(1, 10)]],
  "divine emissary": [["any", range(1, 10)]],
  "cosmic descryer": [["any", range(2, 10, 2)]],
  "high proselytizer": [["divine", range(2, 10, 2)]],
  hierophant: [["any", range(1, 5), "casterOnly"]],
  "dragon disciple": [["any", [1, 2, 4, 5, 6, 8, 9], "bonusSpells"]],
  "psion uncarnate": [["psionic", [2, 3, 5, 6, 8, 9]]],
  metamind: [["psionic", range(2, 10, 2)]],
  slayer: [["psionic", range(2, 10)]],
  thrallherd: [["psionic", range(2, 9)]],
  elocater: [["psionic", [1, 3, 4, 6, 7, 9, 10]]],
});

export const SRD_PRESTIGE_CLASSES = new Set([
  ...Object.keys(SRD_ADVANCEMENT), "psionic fist", "war mind", "assassin", "blackguard", "arcane archer",
  "dwarven defender", "duelist", "horizon walker", "shadowdancer", "pyrokineticist", "perfect wight",
  "union sentinel", "epic infiltrator", "guardian paramount", "legendary dreadnought",
]);

const hasReq = (v) => { const s = lower(v); return Boolean(s) && s !== "none" && s !== "any" && s !== "-" && s !== "—"; };

/** True for prestige classes, including imports that were filed as base classes. */
export function isPrestigeClass(doc) {
  const system = doc?.system || doc || {};
  const type = lower(system.classType ?? doc?.classType);
  if (/prestige/.test(type)) return true;
  const name = lower(doc?.name);
  if (SRD_PRESTIGE_CLASSES.has(name) && !/base/.test(type)) return true;
  if (importTags(doc).some((t) => t.g === "ClassType" && t.t === "Prestige")) return true;
  if (/variant|npc|monster|paragon|racial/.test(type) || system.variantOf || CORE_CASTERS[name]) return false;
  const req = system.requirements;
  if (!req || typeof req !== "object") return false;
  return ["req_spells", "req_psionics", "req_skill", "req_base_attack_bonus", "req_epic_feat"].some((k) => hasReq(req[k]));
}

/* ------------------------------------------------------------------ parsing */

function importFlags(doc) {
  const flags = doc?.flags;
  if (!flags || typeof flags !== "object") return null;
  for (const scope of Object.values(flags)) {
    if (scope && typeof scope === "object" && (Array.isArray(scope.tags) || Array.isArray(scope.bootstraps))) return scope;
  }
  return null;
}
function importTags(doc) {
  const tags = importFlags(doc)?.tags;
  return Array.isArray(tags) ? tags.filter(Boolean) : [];
}
export function importBootstraps(doc) {
  const list = importFlags(doc)?.bootstraps;
  return Array.isArray(list) ? list.map(String) : [];
}

export function progressionTable(system) {
  const sc = system?.spellcasting || {};
  let table = sc.progression || sc.spellsPerDayByLevel || {};
  if (typeof table === "string") {
    try { table = JSON.parse(table); } catch { table = {}; }
  }
  return table && typeof table === "object" ? table : {};
}
const perDayOf = (row) => row?.spellsPerDay || row?.perDay || {};
const knownOf = (row) => row?.spellsKnown || row?.known || {};
const hasSlots = (map) => Object.values(map || {}).some((n) => Number(n) > 0);
const hasKeys = (map) => Boolean(map) && typeof map === "object" && Object.keys(map).length > 0;

function htmlTables(html) {
  if (!/<table/i.test(html)) return [];
  return [...html.matchAll(/<table[^>]*>([\s\S]*?)<\/table>/gi)].map((m) =>
    [...m[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((r) =>
      [...r[1].matchAll(/<t[dh]\b[^>]*?(?:\/>|>([\s\S]*?)<\/t[dh]>)/gi)].map((c) => plainText(c[1] || ""))));
}
const rowLevel = (row) => {
  const m = /^(\d{1,2})(?:st|nd|rd|th)?$/i.exec(String(row?.[0] || "").trim());
  return m ? Number(m[1]) : 0;
};

function featureRows(system) {
  let raw = system?.featuresByLevel || system?.classFeaturesByLevel || system?.classFeatures || system?.features;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { return []; }
  }
  if (!raw || typeof raw !== "object") return [];
  const out = [];
  const push = (level, list) => {
    for (const f of Array.isArray(list) ? list : [list]) {
      const name = typeof f === "object" ? f?.name || f?.feature : f;
      if (level > 0 && name) out.push({ level, name: String(name) });
    }
  };
  if (Array.isArray(raw)) for (const r of raw) push(int(r?.level ?? r?.lvl), r?.features ?? r?.feature ?? r?.name);
  else for (const [k, v] of Object.entries(raw)) push(int(k) || int(v?.level), Array.isArray(v) ? v : v?.features ?? v);
  return out;
}

function trackKind(text) {
  const t = lower(text);
  const arcane = /\barcane\b/.test(t);
  const divine = /\bdivine\b/.test(t);
  if (/manifest|psionic|psychic/.test(t) && !arcane && !divine) return "psionic";
  if (arcane && !divine) return "arcane";
  if (divine && !arcane) return "divine";
  return "any";
}

const ADV_RE = /\+\s*1\s+(?:(?:caster|manifester|spellcasting)\s+)?level\s+(?:of|in|to)\s+((?:an?\s+)?[a-z' /-]{0,60}?(?:class|spellcasting|casting|manifesting)(?:\s+ability)?)/gi;

function addTrack(tracks, kind, level, mode = "full") {
  let track = tracks.find((t) => t.kind === kind && t.mode === mode && !t.levels.includes(level));
  if (!track) {
    track = { kind, mode, levels: [] };
    tracks.push(track);
  }
  track.levels.push(level);
}

function collectAdvancement(tracks, text, level) {
  for (const m of String(text).matchAll(ADV_RE)) {
    if (/soul ?bind|binder|meldshap|initiat/i.test(m[1])) continue;
    addTrack(tracks, trackKind(m[1]), level);
  }
}

function parseAdvancement(html, tables, features, system) {
  const tracks = [];
  let maxLevel = 0;
  for (const rows of tables) {
    const header = rows.find((r) => /^(?:class\s+)?level$/i.test(r[0] || ""));
    const bonusCol = header ? header.findIndex((c) => /^bonus spells?$/i.test(c)) : -1;
    for (const row of rows) {
      const level = rowLevel(row);
      if (!level) continue;
      if (header) maxLevel = Math.max(maxLevel, level);
      for (const cell of row.slice(1)) collectAdvancement(tracks, cell, level);
      if (bonusCol > 0 && int(row[bonusCol]) > 0) {
        for (let i = 0; i < int(row[bonusCol]); i++) {
          let t = tracks.find((x) => x.mode === "bonusSpells");
          if (!t) tracks.push(t = { kind: "any", mode: "bonusSpells", levels: [] });
          t.levels.push(level);
        }
      }
    }
    if (tracks.length) break;
  }
  // Feature lists often stop early, so round up to a usual prestige class length.
  if (!maxLevel) {
    const top = Math.max(0, ...features.map((f) => f.level));
    maxLevel = top ? (top <= 10 ? 10 : top <= 15 ? 15 : 20) : 0;
  }
  if (!tracks.length) {
    for (const f of features) {
      if (/\+\s*1/.test(f.name)) collectAdvancement(tracks, f.name, f.level);
      else if (/^(?:increased|improved|advanced|continued) (?:arcane |divine )?(?:spellcasting|manifesting)(?: ability)?$|^(?:spellcasting|manifesting) (?:advancement|progression|increase)$/i.test(f.name.trim())) {
        addTrack(tracks, trackKind(f.name), f.level);
      }
    }
  }
  if (tracks.length) return { tracks, maxLevel };
  if (!/as if|stack with|\+\s*1\s+level/i.test(html)) return { tracks, maxLevel };

  const text = plainText(html.replace(/<table[\s\S]*?<\/table>/gi, " "));
  const cap = Math.min(20, maxLevel || 10);
  const levelsFor = (sentence) => {
    const s = lower(sentence);
    let m = s.match(/from (\d+)(?:st|nd|rd|th)(?: level)? (?:through|to|until) (\d+)/);
    if (m) return range(int(m[1]), int(m[2]));
    const listed = s.match(/\bat ((?:\d+(?:st|nd|rd|th)(?:,? and |, ))+\d+(?:st|nd|rd|th)) levels?/);
    if (listed) return [...listed[1].matchAll(/\d+/g)].map((x) => int(x[0]));
    const except = s.match(/(?:except|other than)(?: at)?(?: the)? ((?:\d+(?:st|nd|rd|th)(?:,? and |, | and | or )?)+)/);
    let out;
    if (/every other|every second|every two|every 2|each even|every even|even-numbered|even numbered|on even/.test(s)) out = range(2, cap, 2);
    else if (/every odd|each odd|odd-numbered/.test(s)) out = range(1, cap, 2);
    else if ((m = s.match(/(?:beginning|starting) (?:at|with) (?:the )?(\d+)|(?:from|at) (\d+)(?:st|nd|rd|th) level (?:on|onward|and (?:higher|beyond|thereafter))|after (?:the )?1st level/))) out = range(int(m[1] || m[2]) || 2, cap);
    else out = range(1, cap);
    if (except) {
      const skip = [...except[1].matchAll(/\d+/g)].map((x) => int(x[0]));
      out = out.filter((l) => !skip.includes(l));
    }
    return out;
  };

  for (const sentence of text.split(/(?<=[.;])\s+|\s;\s/)) {
    const m = sentence.match(/as if (?:he|she|you|they|it|the character|he or she|she or he)(?: or she| or he)? (?:had|has|have) (?:also )?(?:gained|attained|taken|advanced) (?:a|one|another) level in (.{0,260})/i);
    if (!m) continue;
    const before = sentence.slice(0, m.index);
    if (!/spells? per day|spells known|power points|new powers|caster level|manifester level|spellcasting|new spells|invocations|mysteries/i.test(before)) continue;
    if (/\binstead of\b/i.test(before)) continue;
    const after = m[1];
    const levels = levelsFor(before);
    const kinds = [];
    if (/\bboth\b|\band (?:in )?(?:any |an? |your |one )/i.test(after) && !/\bor\b/i.test(after.split(/\band\b/i)[0])) {
      if (/arcane/i.test(after)) kinds.push("arcane");
      if (/divine/i.test(after)) kinds.push("divine");
      if (/manifest|psionic/i.test(after)) kinds.push("psionic");
    }
    if (!kinds.length) {
      let kind = trackKind(after.slice(0, 80));
      if (kind === "any" && /power points|new powers|manifester/i.test(before) && !/spells/i.test(before)) kind = "psionic";
      kinds.push(kind);
    }
    for (const kind of kinds) if (!tracks.some((t) => t.kind === kind)) tracks.push({ kind, mode: "full", levels });
  }
  if (!tracks.length) {
    const m = text.match(/[^.]*(?:do not|don't|does not) advance spell[^.]*(?:stack|add)[^.]*caster level[^.]*/i)
      || text.match(/[^.]*levels? (?:in this (?:prestige )?class )?stack with[^.]{0,80}(?:spellcasting|casting)[^.]{0,60}(?:to determine|for determining|for the purpose of determining) (?:your |his |her )?caster level[^.]*/i);
    if (m) tracks.push({ kind: trackKind(m[0]), mode: "casterOnly", levels: range(1, cap) });
  }
  return { tracks, maxLevel };
}

function parsePsionicTable(tables) {
  for (const rows of tables) {
    const hi = rows.findIndex((r) => r.some((c) => /points\s*\/?\s*(?:per\s*)?day|power points/i.test(c)) && r.some((c) => /level/i.test(c)));
    if (hi < 0) continue;
    const header = rows[hi];
    const pp = header.findIndex((c) => /points/i.test(c));
    const known = header.findIndex((c) => /powers known/i.test(c));
    const max = header.findIndex((c) => /max|level known/i.test(c));
    const out = {};
    for (const row of rows.slice(hi + 1)) {
      const level = rowLevel(row);
      if (!level) continue;
      // Rows that drop an empty Special cell are shifted left.
      const shift = row.length < header.length && header.some((c) => /^special$/i.test(c)) ? header.length - row.length : 0;
      const cell = (i) => (i < 0 ? 0 : parseInt(row[i - shift], 10) || 0);
      out[level] = { pp: cell(pp), known: cell(known), max: cell(max) || Math.min(9, Math.ceil(level / 2)) };
    }
    if (Object.keys(out).length) return out;
  }
  return null;
}

function storedPsionicTable(table) {
  const out = {};
  for (const [lvl, row] of Object.entries(table)) {
    const pp = row?.powerPoints ?? row?.pp;
    if (pp === undefined) continue;
    out[int(lvl)] = { pp: int(pp), known: int(row.powersKnown ?? row.known), max: int(row.maxPowerLevel ?? row.max) || Math.min(9, Math.ceil(int(lvl) / 2)) };
  }
  return Object.keys(out).length ? out : null;
}

function inferAbility(text) {
  const m = text.match(/(?:must have|need|requires?) an? (Intelligence|Wisdom|Charisma)(?: score)? (?:of |equal to )?(?:at least )?10/i)
    || text.match(/bonus (?:spells|power points)[^.]*?(?:high|based on) (?:your |his |her )?(Intelligence|Wisdom|Charisma)/i)
    || text.match(/\b(Intelligence|Wisdom|Charisma)(?:-based| determines (?:the strength|how powerful|how many))/i)
    || text.match(/(?:spell|power)'?s? level \+ (?:the |your |his |her )?[a-z' ]{0,30}?(Intelligence|Wisdom|Charisma) (?:modifier|bonus)/i);
  return m ? castingAbility(m[1]) : "";
}

/** Preparation mode named by rules text, or "". */
export function preparationFromText(text) {
  const t = String(text || "");
  if (/without (?:preparing|preparation|needing to prepare)|(?:need not|needs not|do(?:es)? not need to|don't need to|doesn't need to|never needs? to) prepare|casts? (?:any )?spells? (?:he|she|you|they) knows? (?:at any time|without)|casts? (?:his |her |your )?spells (?:just )?(?:as|like|the (?:same )?way) (?:a |an )?(?:sorcerer|bard)|(?:like|as) a (?:sorcerer|bard),? (?:he|she|you|they|an? [a-z ]+) (?:can |may )?casts?|is a spontaneous (?:spell)?caster|spontaneous(?:ly)? casts? (?:arcane|divine) spells/i.test(t)) return "spontaneous";
  if (/must (?:choose and )?prepare|prepares? and casts?|prepares? (?:his |her |your |their )?spells (?:in advance|ahead|each day|daily|as|like|the (?:same )?way|just as)|chooses? and prepares?|(?:like|as) a (?:wizard|cleric|druid),? [a-z ]{0,30}?(?:must )?prepares?|casts? (?:his |her |your )?spells (?:just )?(?:as|like|the (?:same )?way) (?:a |an )?(?:wizard|cleric|druid|paladin|ranger)/i.test(t)) return "prepared";
  return "";
}

/** Preparation mode for well-known SRD class names. */
export function preparationFromName(name) {
  const n = lower(name);
  if (CORE_CASTERS[n]) return CORE_CASTERS[n][2];
  if (/\b(wizard|cleric|druid|druidic|paladin|ranger|blackguard)\b/.test(n)) return "prepared";
  if (/\b(sorcerer|bard|bardic)\b/.test(n)) return "spontaneous";
  return "";
}

function preparationFromShape(table) {
  const levels = Object.keys(table).map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (!levels.length) return "";
  const first = perDayOf(table[levels[0]]);
  const last = perDayOf(table[levels.at(-1)]);
  const peak = Math.max(0, ...Object.entries(last).filter(([k]) => int(k) > 0).map(([, v]) => int(v)));
  if (levels[0] === 1 && int(first[0]) >= 5 && int(first[1]) >= 3) return "spontaneous";
  if (peak >= 6) return "spontaneous";
  return "";
}

/** Last-resort mode so that daily slots are spent. */
export function defaultPreparation(type, ability = "") {
  const t = lower(type);
  if (!/arcane|divine|spell|magic|cast/.test(t) || /psion|invocation|infusion|incarnum|spell-like/.test(t)) return "";
  // Spontaneous spends a slot on every cast; divine Wisdom casters are nearly always prepared.
  if (/divine/.test(t) && castingAbility(ability) === "wis") return "prepared";
  return "spontaneous";
}

/* ------------------------------------------------------------------ profile */

const profileCache = new Map();

/**
 * Static casting facts about one class document.
 * { key, name, type, kind, ability, preparation, preparationSource, knowsAll, table, hasTable, firstLevel, lastLevel,
 *   half, psionic, tracks, prestige, ownCaster, canOptIn, lists }
 */
export function classCastingProfile(doc, fallbackName = "") {
  const system = doc?.system || {};
  const name = String(doc?.name || fallbackName || "");
  const sc = system.spellcasting || {};
  const html = classText(system);
  const table = progressionTable(system);
  const tags = importTags(doc);
  const stamp = [name, sc.type, sc.ability, sc.preparation, sc.spellLists, sc.knowsAllSpells, sc.halfCaster, system.classType, system.variantOf,
    html.length, html.slice(0, 60), html.slice(-60), Object.keys(table).length, tags.length,
    typeof sc.advancement === "object" ? JSON.stringify(sc.advancement) : sc.advancement,
    Object.keys(system.featuresByLevel || {}).length].join("|");
  let profile = profileCache.get(stamp);
  if (!profile) {
    profile = buildProfile(doc, system, name, sc, html, table, tags);
    if (profileCache.size > 600) profileCache.clear();
    profileCache.set(stamp, profile);
  }
  return { ...profile, table };
}

function buildProfile(doc, system, name, sc, html, table, tags) {
  const n = lower(name);
  const parent = lower(system.variantOf);
  const core = CORE_CASTERS[n] || CORE_CASTERS[parent] || null;
  const tag = (g) => tags.filter((t) => t.g === g).map((t) => String(t.t || ""));
  const helpers = tag("Helper");
  let type = lower(sc.type);
  if (type === "none") type = "";
  const srdPsi = SRD_PSIONICS[n] || SRD_PSIONICS[parent] || (/^psion\b(?! uncarnate)/.test(n) ? SRD_PSIONICS.psion : null);
  const psiTagged = tag("psiClass").some((t) => t && t !== "AddNewTag");
  const prestige = isPrestigeClass({ ...doc, name, system, flags: doc?.flags });
  const special = /^(invocation|infusion|incarnum)$/.test(type) || /^(warlock|artificer|dragonfire adept|incarnate|soulborn|totemist)\b/.test(n);

  const levels = Object.keys(table).map(Number).filter((l) => l > 0 && (hasKeys(perDayOf(table[l])) || hasKeys(knownOf(table[l])))).sort((a, b) => a - b);
  const hasTable = levels.some((l) => hasSlots(perDayOf(table[l])) || hasSlots(knownOf(table[l])));
  const needsTables = prestige || /psion/.test(type) || Boolean(srdPsi) || psiTagged || !type || Boolean(SRD_ADVANCEMENT[n]);
  const tables = needsTables ? htmlTables(html) : [];

  let tracks = [];
  let maxLevel = 0;
  if (!special && (prestige || SRD_ADVANCEMENT[n] || (type && !hasTable) || sc.advancement)) {
    const explicit = normalizeExplicitAdvancement(sc.advancement);
    if (explicit) tracks = explicit;
    else {
      ({ tracks, maxLevel } = parseAdvancement(html, tables, featureRows(system), system));
      if (!tracks.length && SRD_ADVANCEMENT[n] && !hasTable) {
        tracks = SRD_ADVANCEMENT[n].map(([kind, lv, mode]) => ({ kind, levels: [...lv], mode: mode || "full" }));
      }
      if (!tracks.length && !hasTable && (helpers.includes("TwoExtraMg") || tag("ClassPanel").includes("ExtraMagic"))) {
        const req = lower(`${system.requirements?.req_spells || ""} ${system.requirements?.req_psionics || ""} ${system.requirements?.req_special || ""}`);
        const lv = range(1, Math.min(20, maxLevel || 10));
        const kinds = [];
        if (/arcane/.test(req)) kinds.push("arcane");
        if (/divine/.test(req)) kinds.push("divine");
        if (/manifest|psionic/.test(req)) kinds.push("psionic");
        if (helpers.includes("TwoExtraMg")) {
          while (kinds.length < 2) kinds.push("any");
          tracks = kinds.slice(0, 2).map((kind) => ({ kind, mode: "full", levels: lv }));
        } else tracks = [{ kind: kinds.length === 1 ? kinds[0] : "any", mode: "full", levels: lv }];
      }
    }
  }
  tracks = tracks.map((t) => ({ ...t, levels: [...t.levels].sort((a, b) => a - b) }));

  let psionic = null;
  const wantsPsi = /psion|manifest/.test(type) || Boolean(srdPsi) || psiTagged;
  let text = null;
  const prose = () => (text ??= plainText(html));
  let psiLists = [];
  if (wantsPsi || (!type && /points/i.test(html))) {
    let psi = storedPsionicTable(table) || (srdPsi && !system.variantOf && SRD_PSIONICS[n] ? srdPsi.table : null) || parsePsionicTable(tables) || srdPsi?.table || null;
    let estimated = false;
    if (!psi && wantsPsi && !tracks.length && !prestige && !hasTable) {
      // Imported manifester without a table: approximate with the SRD curve that fits its chassis.
      const full = lower(system.bab) === "low" || /^d4$/i.test(String(system.hitDie || ""));
      psi = (full ? SRD_PSIONICS.psion : SRD_PSIONICS["psychic warrior"]).table;
      estimated = true;
    }
    if (psi) {
      const fromList = srdPsi ? "" : (prose().match(/(?:choose|chooses|select|selects)[^.]*?powers?[^.]*?from the ([a-z ]+?) (?:power )?list/i)?.[1] || "");
      const lists = srdPsi ? [...srdPsi.lists] : [n, ...(fromList ? [lower(fromList)] : [])];
      if (estimated && !fromList) lists.push(psi === SRD_PSIONICS.psion.table ? "psion" : "psychic warrior");
      psionic = { table: psi, estimated };
      type = "psionic";
      psiLists = lists;
    }
  }

  let ability = castingAbility(sc.ability) || srdPsi?.ability || core?.[1] || "";
  const ownCaster = Boolean(psionic) || (Boolean(type) && type !== "incarnum" && (hasTable || special || (!tracks.length && (!prestige || Boolean(core) || tag("CasterType").length > 0))));
  if (!ability && ownCaster && !special) ability = inferAbility(prose());
  if (!ability && psionic) ability = "int";

  let preparation = "";
  let preparationSource = "";
  let knowsAll = sc.knowsAllSpells === true;
  if (ownCaster && !psionic && !special) {
    const stored = lower(sc.preparation);
    const casterType = tag("CasterType")[0] || "";
    const set = (mode, src) => { if (!preparation && mode) { preparation = mode; preparationSource = src; } };
    if (stored === "prepared" || stored === "spontaneous") set(stored, "stored");
    if (/^spont/i.test(casterType)) { set("spontaneous", "import"); if (/all/i.test(casterType)) knowsAll = true; }
    if (/^mem/i.test(casterType)) set("prepared", "import");
    if (type.includes("spontaneous")) set("spontaneous", "type");
    if (type.includes("prepared")) set("prepared", "type");
    if (CORE_CASTERS[n]) set(CORE_CASTERS[n][2], "name");
    if (levels.some((l) => hasSlots(knownOf(table[l])))) set("spontaneous", "table");
    if (!preparation) set(preparationFromText(prose()), "text");
    set(preparationFromName(n) || preparationFromName(parent), "name");
    set(preparationFromShape(table), "shape");
    set(defaultPreparation(type, ability) || (hasTable ? "spontaneous" : ""), "default");
  }

  let half = sc.halfCaster === true || helpers.includes("HalfCaster")
    || /^(paladin|ranger)\b/.test(n) || /^(paladin|ranger)$/.test(parent);
  if (!half && ownCaster && !psionic && !special && sc.halfCaster !== false && html) {
    half = /caster level (?:is|equals) (?:equal to )?(?:one-half|one half|half|1\/2) (?:of )?(?:his|her|your|their|its|the)?\s*[a-z' -]{0,30}level/i.test(prose())
      && !/for this (?:spell|ability)[^.]*caster level is/i.test(prose());
  }
  if (sc.halfCaster === false) half = false;

  const kind = psionic ? "psionic" : /arcane/.test(type) && !/divine/.test(type) ? "arcane" : /divine/.test(type) && !/arcane/.test(type) ? "divine" : /psion/.test(type) ? "psionic" : type ? "any" : "";
  return {
    key: castingKey(name), name, type, kind, ability, preparation, preparationSource, knowsAll,
    hasTable, firstLevel: levels[0] || 0, lastLevel: levels.at(-1) || 0, half, psionic, tracks, prestige, special,
    ownCaster, maxLevel,
    canOptIn: !tracks.length && !ownCaster && !special && !SRD_PRESTIGE_CLASSES.has(n) && (prestige || (Boolean(type) && !hasTable)),
    lists: psiLists || [],
  };
}

function normalizeExplicitAdvancement(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (s.startsWith("[") || s.startsWith("{")) {
      try { raw = JSON.parse(s); } catch { return null; }
    } else {
      if (/^none$/i.test(s)) return [];
      return [{ kind: trackKind(s), mode: /caster/i.test(s) ? "casterOnly" : "full", levels: modeLevels(/half|even|every other/i.test(s) ? "even" : "full") }];
    }
  }
  const list = Array.isArray(raw) ? raw : Array.isArray(raw.tracks) ? raw.tracks : [raw];
  return list.filter(Boolean).map((t) => ({
    kind: ["arcane", "divine", "psionic", "any"].includes(lower(t.kind)) ? lower(t.kind) : trackKind(t.kind),
    mode: ["full", "casterOnly", "bonusSpells"].includes(t.mode) ? t.mode : "full",
    levels: Array.isArray(t.levels) ? t.levels.map(int).filter((l) => l > 0) : modeLevels(t.levels || "full"),
  }));
}

export const ADVANCE_MODES = [
  { value: "auto", label: "As written for the class" },
  { value: "full", label: "Every level" },
  { value: "from2", label: "Every level after 1st" },
  { value: "even", label: "Even levels" },
  { value: "odd", label: "Odd levels" },
  { value: "casterOnly", label: "Caster level only, every level" },
  { value: "none", label: "No advancement" },
];

function modeLevels(mode) {
  if (mode === "from2") return range(2, 20);
  if (mode === "even") return range(2, 20, 2);
  if (mode === "odd") return range(1, 20, 2);
  if (mode === "none") return [];
  return range(1, 20);
}

/** Caster level a class has on its own, before prestige advancement. */
export function baseCasterLevel(profile, level) {
  const l = Math.max(0, int(level));
  if (!profile?.half) return l;
  const start = profile.firstLevel || 4;
  return l < Math.min(start, 4) ? 0 : Math.floor(l / 2);
}

/** Table row for an effective level. Past the end of the table the last row holds. */
export function castingRowAt(profile, level) {
  const l = int(level);
  if (l <= 0) return { spellsPerDay: {}, spellsKnown: {} };
  const table = profile.table || {};
  let row = table[l];
  if (!row && profile.lastLevel && l > profile.lastLevel) row = table[profile.lastLevel];
  return { spellsPerDay: { ...perDayOf(row) }, spellsKnown: { ...knownOf(row) } };
}

export function psionicRowAt(profile, level) {
  const l = int(level);
  const table = profile?.psionic?.table;
  if (!table || l <= 0) return { pp: 0, known: 0, max: 0 };
  if (table[l]) return { ...table[l] };
  const last = Math.max(...Object.keys(table).map(Number));
  return l > last ? { ...table[last] } : { pp: 0, known: 0, max: 0 };
}

export function maxCastableLevel(profile, level) {
  if (profile?.psionic) return psionicRowAt(profile, level).max || -1;
  const row = castingRowAt(profile, level);
  const lv = [...Object.keys(row.spellsPerDay), ...Object.keys(row.spellsKnown)].map(Number).filter(Number.isFinite);
  return lv.length ? Math.max(...lv) : -1;
}

/* ------------------------------------------------------------------ actor plan */

function itemsOf(actor) {
  const items = actor?.items;
  if (!items) return [];
  return Array.isArray(items) ? items : Array.from(items);
}

function kindFits(trackKindName, caster) {
  if (trackKindName === "psionic") return caster.kind === "psionic";
  if (caster.kind === "psionic") return false;
  if (trackKindName === "any") return true;
  return caster.kind === trackKindName || caster.kind === "any";
}

export function tracksFor(profile, choice = {}) {
  const mode = String(choice?.mode || "auto");
  if (mode === "auto") return profile.tracks;
  if (mode === "none") return [];
  const levels = modeLevels(mode);
  const kindMode = mode === "casterOnly" ? "casterOnly" : "full";
  if (profile.tracks.length) return profile.tracks.map((t) => ({ kind: t.kind, mode: kindMode, levels }));
  return [{ kind: profile.kind === "psionic" ? "psionic" : "any", mode: kindMode, levels }];
}

/**
 * Resolve every caster on an actor.
 * @param {object[]} classes class items ({ name, system, flags })
 * @param {object} system actor system
 * @returns {{ casters: object[], byKey: object, advancers: object[], hidden: string[] }}
 */
export function buildCastingPlan(classes, system = {}, rules = system?.rules?.progression) {
  rules = rules || {};
  const stored = system?.spellcasting?.classes || {};
  const casters = [];
  const byKey = {};
  const advancers = [];
  const hidden = [];
  const seen = new Set();

  for (const doc of classes || []) {
    if (!doc || (doc.type && doc.type !== "class")) continue;
    const profile = classCastingProfile(doc);
    if (seen.has(profile.key)) continue;
    seen.add(profile.key);
    const level = Math.max(0, int(doc.system?.level));
    const choice = rules.advance?.[profile.key] || {};
    const tracks = tracksFor(profile, choice);
    const row = stored[profile.key] || {};
    if (tracks.length || profile.canOptIn || profile.tracks.length) {
      advancers.push({ key: profile.key, name: profile.name, id: doc.id || doc._id || "", level, profile, choice, tracks: [], source: tracks });
    }
    if (!profile.ownCaster) {
      if (profile.type && !hasSlots(row.spellsPerDay) && !(int(rules.casting?.[profile.key]?.casterLevel) > 0)) hidden.push(profile.key);
      if (!hasSlots(row.spellsPerDay) && !(int(rules.casting?.[profile.key]?.casterLevel) > 0)) continue;
    }
    const caster = {
      key: profile.key, name: row.className || profile.name, id: doc.id || doc._id || "", doc, profile, stored: row,
      kind: profile.kind || trackKind(row.type), type: profile.type || lower(row.type), classLevel: level,
      advanced: 0, clOnly: 0, bonusSpells: [], sources: [],
    };
    casters.push(caster);
    byKey[caster.key] = caster;
  }
  for (const [key, row] of Object.entries(stored)) {
    if (key === "combined" || seen.has(key) || !row || typeof row !== "object") continue;
    const level = int(row.classLevel) || int(row.casterLevel);
    if (!level && !hasSlots(row.spellsPerDay)) continue;
    const core = CORE_CASTERS[lower(row.className || key)];
    const profile = classCastingProfile({ name: row.className || key, system: { spellcasting: { type: row.type || core?.[0] || "", ability: row.ability, preparation: row.preparation } } });
    const caster = {
      key, name: row.className || key, id: "", doc: null, profile, stored: row, standalone: true,
      kind: core?.[0] || profile.kind || "any", type: lower(row.type) || core?.[0] || "", classLevel: level,
      advanced: 0, clOnly: 0, bonusSpells: [], sources: [],
    };
    casters.push(caster);
    byKey[key] = caster;
  }

  for (const adv of advancers) {
    const used = new Set();
    adv.source.forEach((track, i) => {
      const id = `t${i}`;
      const candidates = casters
        .filter((c) => c.key !== adv.key && c.classLevel > 0 && kindFits(track.kind, c) && !(c.profile.special && track.kind === "any" && casters.some((o) => !o.profile.special && o.kind !== "psionic" && o.key !== adv.key)))
        .sort((a, b) => (Number(a.profile.prestige) - Number(b.profile.prestige)) || (Number(a.profile.half) - Number(b.profile.half)) || (b.classLevel - a.classLevel));
      const chosen = adv.choice.targets?.[id];
      const fallback = (candidates.find((c) => !used.has(c.key)) || candidates[0])?.key || "";
      const target = chosen === "none" ? "" : candidates.some((c) => c.key === chosen) ? chosen : fallback;
      if (target) used.add(target);
      const perLevel = adv.choice.byLevel?.[id] || {};
      const gained = {};
      for (const lvl of track.levels) {
        if (lvl > adv.level) continue;
        const pick = perLevel[`l${lvl}`];
        const dest = pick === "none" ? "" : candidates.some((c) => c.key === pick) ? pick : target;
        if (!dest) continue;
        gained[dest] = (gained[dest] || 0) + 1;
        const c = byKey[dest];
        if (track.mode === "casterOnly") c.clOnly += 1;
        else if (track.mode === "bonusSpells") c.bonusSpells.push(int(adv.choice.bonusSlot));
        else c.advanced += 1;
      }
      for (const [dest, count] of Object.entries(gained)) byKey[dest].sources.push({ key: adv.key, name: adv.name, count, mode: track.mode });
      adv.tracks.push({ id, kind: track.kind, mode: track.mode, levels: track.levels, target, chosen: chosen || "", candidates: candidates.map((c) => ({ key: c.key, name: c.name })), gained });
    });
  }

  for (const c of casters) {
    const edit = rules.casting?.[c.key] || {};
    const p = c.profile;
    const row = c.stored;
    c.edit = edit;
    c.effectiveLevel = Math.max(0, c.classLevel + c.advanced + int(edit.extraLevels));
    c.ability = castingAbility(edit.ability) || castingAbility(row.ability) || p.ability;
    const editPrep = lower(edit.preparation);
    const rowPrep = lower(row.preparation);
    c.preparation = editPrep === "prepared" || editPrep === "spontaneous" ? editPrep
      : rowPrep === "prepared" || rowPrep === "spontaneous" ? rowPrep : p.preparation;

    const own = c.standalone ? int(row.casterLevel ?? row.classLevel) : baseCasterLevel(p, c.classLevel);
    let auto = own + c.advanced + c.clOnly + int(edit.extraLevels);
    if (p.half && !own && auto > 0) auto += Math.floor(c.classLevel / 2);
    auto = Math.max(0, auto);
    const storedCl = int(row.casterLevel);
    c.legacyCasterLevel = false;
    if (!c.standalone && storedCl > 0 && row.autoCasterLevel === undefined) {
      const storedLevel = int(row.classLevel) || c.classLevel;
      const expected = new Set([c.classLevel, storedLevel, auto, baseCasterLevel(p, storedLevel), baseCasterLevel(p, c.classLevel), c.effectiveLevel]);
      if (!expected.has(storedCl)) { c.legacyCasterLevel = true; auto = storedCl; }
    }
    c.autoCasterLevel = auto;
    c.casterLevel = int(edit.casterLevel) > 0 ? int(edit.casterLevel) : Math.max(0, auto + int(edit.clBonus));

    const tableRow = castingRowAt(p, c.effectiveLevel);
    const storedPerDay = row.spellsPerDay || {};
    const shifted = c.effectiveLevel !== c.classLevel || (row.effectiveLevel !== undefined && int(row.effectiveLevel) !== c.effectiveLevel);
    c.customSlots = false;
    if (hasSlots(storedPerDay)) {
      if (shifted && p.hasTable) {
        if (slotsComeFromTable(p, storedPerDay) || row.effectiveLevel !== undefined) c.spellsPerDay = tableRow.spellsPerDay;
        else { c.spellsPerDay = { ...storedPerDay }; c.customSlots = true; }
      } else c.spellsPerDay = { ...storedPerDay };
    } else c.spellsPerDay = hasKeys(tableRow.spellsPerDay) ? tableRow.spellsPerDay : { ...storedPerDay };
    c.spellsKnown = (shifted || !hasKeys(row.spellsKnown)) && hasKeys(tableRow.spellsKnown) ? tableRow.spellsKnown : { ...(row.spellsKnown || {}) };

    c.extraSlots = {};
    const top = Math.max(0, ...Object.keys(c.spellsPerDay).map(Number).filter(Number.isFinite));
    for (const want of c.bonusSpells) {
      const lvl = want > 0 ? Math.min(want, top) : top;
      if (lvl <= 0) continue;
      c.extraSlots[lvl] = (c.extraSlots[lvl] || 0) + 1;
      c.spellsPerDay[lvl] = int(c.spellsPerDay[lvl]) + 1;
    }
    if (p.psionic) {
      const psi = psionicRowAt(p, c.effectiveLevel);
      c.psionic = { base: psi.pp, known: psi.known, maxLevel: psi.max, bonus: 0 };
      c.maxSpellLevel = psi.max || -1;
    } else {
      const lv = [...Object.keys(c.spellsPerDay), ...Object.keys(c.spellsKnown)].map(Number).filter(Number.isFinite);
      c.maxSpellLevel = lv.length ? Math.max(...lv) : -1;
    }
  }
  return { casters, byKey, advancers, hidden };
}

function slotsComeFromTable(profile, stored) {
  const norm = (m) => Object.entries(m || {}).filter(([, v]) => int(v) > 0).map(([k, v]) => `${k}:${int(v)}`).sort().join(",");
  const want = norm(stored);
  return Object.values(profile.table || {}).some((row) => norm(perDayOf(row)) === want);
}

/** Power point pool for a plan. Bonus points from ability apply once, for the highest psionic class. */
export function powerPointPool(plan, system = {}, { items = [], naturallyPsionic = false } = {}) {
  const manifesters = plan.casters.filter((c) => c.psionic && c.effectiveLevel > 0);
  let base = 0;
  let bonus = 0;
  let extra = 0;
  const top = [...manifesters].sort((a, b) => (b.effectiveLevel - a.effectiveLevel)
    || (int(system.abilities?.[b.ability]?.mod) - int(system.abilities?.[a.ability]?.mod)))[0];
  for (const c of manifesters) {
    const mod = int(system.abilities?.[c.ability]?.mod);
    c.psionic.bonus = c === top && mod > 0 ? Math.floor((mod * c.effectiveLevel) / 2) : 0;
    c.psionic.extra = int(c.edit?.ppBonus);
    c.psionic.total = Math.max(0, c.psionic.base + c.psionic.bonus + c.psionic.extra);
    base += c.psionic.base;
    bonus += c.psionic.bonus;
    extra += c.psionic.extra;
  }
  let talent = 0;
  let manifestation = 0;
  let feats = 0;
  let wildTalent = false;
  for (const item of items) {
    if (item?.type !== "feat") continue;
    const n = lower(item.name);
    if (n === "wild talent") wildTalent = true;
    else if (n === "psionic talent") feats += 2 + talent++;
    else if (n === "improved manifestation") feats += 19 + 2 * manifestation++;
  }
  if (wildTalent) feats += 2;
  const racial = naturallyPsionic && (manifesters.length || wildTalent) ? 2 : 0;
  const total = Math.max(0, base + bonus + extra + feats + racial);
  return { total, base, bonus, feats, racial, extra, manifesters: manifesters.length };
}

/* ------------------------------------------------------------------ wizard helpers */

/** Row written to system.spellcasting.classes for one planned caster. */
export function storedCastingRow(c) {
  const perDay = { ...c.spellsPerDay };
  for (const [lvl, n] of Object.entries(c.extraSlots || {})) perDay[lvl] = Math.max(0, int(perDay[lvl]) - n);
  const out = {
    className: c.name,
    type: c.type,
    ability: c.ability || "",
    classLevel: c.classLevel,
    casterLevel: c.autoCasterLevel,
    spellsPerDay: perDay,
    spellsKnown: c.spellsKnown,
  };
  if (!c.legacyCasterLevel) out.autoCasterLevel = c.autoCasterLevel;
  if (!c.customSlots && c.profile.hasTable) out.effectiveLevel = c.effectiveLevel;
  if (c.stored.expended) out.expended = c.stored.expended;
  if (c.stored.domainExpended) out.domainExpended = c.stored.domainExpended;
  if (c.stored.preparation) out.preparation = c.stored.preparation;
  return out;
}

/**
 * What changes in casting when one class goes from `from` to `to`.
 * Returns { plan, before, advancer, gains: [{ caster, doc, from, to, advanced }] }.
 */
export function castingGain(classes, system, doc, from, to, rules) {
  const key = castingKey(doc?.name);
  const others = (classes || []).filter((c) => c?.type === "class" || !c?.type).filter((c) => castingKey(c.name) !== key);
  const owned = (classes || []).find((c) => c?.type === "class" && castingKey(c.name) === key);
  const at = (level) => [...others, { name: doc.name, type: "class", id: owned?.id, flags: doc.flags || owned?.flags, system: { ...(doc.system || {}), level } }];
  const state = rules ?? system?.rules?.progression ?? {};
  const before = buildCastingPlan(at(from), system, state);
  const plan = buildCastingPlan(at(to), system, state);
  const advancer = plan.advancers.find((a) => a.key === key) || null;
  const gains = [];
  for (const c of plan.casters) {
    const prev = before.byKey[c.key]?.effectiveLevel || 0;
    if (c.effectiveLevel > prev && c.doc) gains.push({ caster: c, doc: c.key === key ? doc : c.doc, from: prev, to: c.effectiveLevel, advanced: c.key !== key });
  }
  return { plan, before, advancer, gains };
}

/** Record which class receives this level's advancement. Returns a new advance entry. */
export function recordAdvanceChoice(advancer, level, picks = {}, mode) {
  const entry = JSON.parse(JSON.stringify(advancer?.choice || {}));
  if (mode !== undefined) entry.mode = mode;
  entry.targets ??= {};
  entry.byLevel ??= {};
  for (const track of advancer?.tracks || []) {
    const pick = picks[track.id] || track.target;
    if (!pick) continue;
    const prior = entry.targets[track.id] || track.target;
    const per = (entry.byLevel[track.id] ??= {});
    if (prior && prior !== pick) {
      for (const l of track.levels) if (l < level && !per[`l${l}`]) per[`l${l}`] = prior;
    }
    entry.targets[track.id] = pick;
    if (track.levels.includes(level)) per[`l${level}`] = pick;
  }
  return entry;
}

export function trackLabel(track) {
  const what = track.kind === "psionic" ? "manifesting" : track.kind === "any" ? "spellcasting" : `${track.kind} spellcasting`;
  if (track.mode === "casterOnly") return `Caster level (${what})`;
  if (track.mode === "bonusSpells") return "Bonus spells";
  return `Advance ${what}`;
}
