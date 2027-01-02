/**
 * Encounter level math and a CR-matching encounter builder.
 * Doubling the number of equal creatures raises EL by 2.
 */

export function parseCr(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const text = String(value ?? "").trim().replace(/^cr\s*/i, "");
  if (!text) return 0;
  const glyphs = { "½": 0.5, "⅓": 1 / 3, "¼": 0.25, "⅛": 0.125 };
  if (glyphs[text]) return glyphs[text];
  const frac = /^(\d+)\s*\/\s*(\d+)/.exec(text);
  if (frac) return Number(frac[2]) ? Number(frac[1]) / Number(frac[2]) : 0;
  const n = parseFloat(text);
  return Number.isFinite(n) ? n : 0;
}

export function partyEncounterLevel(levels) {
  const list = (levels ?? []).map((n) => Math.max(1, Math.floor(Number(n) || 1)));
  if (!list.length) return 1;
  const avg = list.reduce((sum, n) => sum + n, 0) / list.length;
  const extra = list.length <= 3 ? -1 : list.length >= 6 ? 1 : 0;
  return Math.max(1, Math.round(avg + extra));
}

export function encounterDifficulty(partyEl, encounterEl) {
  const delta = Number(encounterEl) - Number(partyEl);
  if (delta <= -4) return "easy";
  if (delta <= -1) return "easy if handled properly";
  if (delta === 0) return "challenging";
  if (delta <= 4) return "very difficult";
  return "overpowering";
}

/** Weight of one creature: CR 1 = 1, and each +2 CR doubles it. */
export function crWeight(cr) {
  const c = parseCr(cr);
  if (c <= 0) return 0;
  return c < 1 ? c : 2 ** ((c - 1) / 2);
}

/** Unrounded encounter level for a list of CRs. */
export function exactEncounterEl(crs) {
  const w = (crs ?? []).reduce((t, c) => t + crWeight(c), 0);
  if (w <= 0) return 0;
  return w < 1 - 1e-9 ? w : 1 + 2 * Math.log2(w);
}

export function encounterElFromCrs(crs) {
  const el = exactEncounterEl(crs);
  if (el < 1) return Math.round(el * 100) / 100;
  return Math.round(el + 1e-9);
}

export function formatEl(el) {
  if (el >= 1 || el <= 0) return String(el);
  for (const d of [2, 3, 4, 6, 8, 10]) if (Math.abs(el - 1 / d) < 0.01) return `1/${d}`;
  return String(Math.round(el * 100) / 100);
}

export const ENVIRONMENTS = [
  ["", "Any environment"], ["forest", "Forest"], ["hill", "Hills"], ["mountain", "Mountains"], ["plain", "Plains"], ["marsh", "Marsh"],
  ["desert", "Desert"], ["aquatic", "Aquatic"], ["underground", "Underground"], ["urban", "Urban"], ["planar", "Other planes"],
].map(([value, label]) => ({ value, label }));
export const CLIMATES = [["", "Any climate"], ["cold", "Cold"], ["temperate", "Temperate"], ["warm", "Warm"]].map(([value, label]) => ({ value, label }));

const TERRAIN = { forest: /forest|jungle|wood/, hill: /hill/, mountain: /mountain/, plain: /plain/, marsh: /marsh|swamp/, desert: /desert/, aquatic: /aquatic|ocean|sea\b|underwater|coast/, underground: /underground|underdark|cave|dungeon/, urban: /urban|city|settlement/, planar: /\bplanes?\b|limbo|abyss|hells?\b|astral|ethereal/ };

/** Whether a stat block environment line fits the chosen terrain and climate. */
export function matchesEnvironment(text, terrain = "", climate = "") {
  if (!terrain && !climate) return true;
  const t = String(text || "").replace(/\([^)]*\)/g, " ").toLowerCase().trim();
  if (!t) return false;
  const anyAll = /^any\s*\.?$/.test(t) || /^any (cold|temperate|warm)\s*$/.test(t);
  const anyLand = /\bany\b[^,]*\bland\b|\bland\b/.test(t);
  if (terrain) {
    const hit = TERRAIN[terrain]?.test(t) ?? t.includes(terrain);
    const landOk = anyLand && !["aquatic", "underground", "planar"].includes(terrain);
    if (!hit && !landOk && !(anyAll && terrain !== "planar")) return false;
  }
  if (climate && !t.includes(climate)) {
    const named = /cold|temperate|warm/.test(t);
    if (named || !(anyAll || /^any/.test(t) || terrain === "underground" || terrain === "planar")) return false;
  }
  return true;
}

export const ENCOUNTER_STYLES = [["", "Any mix"], ["solo", "Solo"], ["pair", "Pair"], ["group", "Group (3–6)"], ["horde", "Horde (7–12)"], ["mixed", "Leader and followers"]]
  .map(([value, label]) => ({ value, label }));
const COUNTS = { solo: [1], pair: [2], group: [3, 4, 5, 6], horde: [7, 8, 9, 10, 11, 12] };

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/**
 * Choose creatures whose combined EL matches the target.
 * @returns {Array<object>} one entry per creature
 */
export function pickEncounterMonsters(monsters, targetEl, rng = Math.random, { environment = "", climate = "", style = "", type = "", maxCount = 12 } = {}) {
  const target = Math.max(0.1, Number(targetEl) || 1);
  const goal = crWeight(target);
  const wantType = String(type || "").toLowerCase();
  const pool = [...(monsters ?? [])]
    .map((row) => {
      const cr = row.cr ?? row.system?.details?.cr;
      return { ...row, cr, crValue: parseCr(cr), weight: crWeight(cr) };
    })
    .filter((row) => row.crValue > 0 && row.weight <= goal * 1.5
      && matchesEnvironment(row.environment ?? row.system?.details?.environment, environment, climate)
      && (!wantType || String(row.creatureType ?? row.system?.details?.creatureType ?? "").toLowerCase() === wantType));
  if (!pool.length) return [];

  const fits = (w, tol) => Math.abs(Math.log2(w / goal)) <= tol;
  const exact = (w) => (target >= 1 ? encounterElFromCrsWeight(w) === Math.round(target) : fits(w, 0.3));

  if (style === "mixed") {
    const leaders = pool.filter((r) => r.weight >= goal * 0.3 && r.weight <= goal * 0.75);
    for (let i = 0; i < 12 && leaders.length; i++) {
      const lead = pick(leaders, rng);
      const kind = lead.creatureType ?? lead.system?.details?.creatureType;
      const options = [];
      for (const r of pool) {
        if (r.crValue >= lead.crValue || r.name === lead.name) continue;
        const n = Math.round((goal - lead.weight) / r.weight);
        if (n >= 2 && n < maxCount && exact(lead.weight + n * r.weight)) options.push({ r, n, same: (r.creatureType ?? r.system?.details?.creatureType) === kind });
      }
      if (!options.length) continue;
      const same = options.filter((o) => o.same);
      const o = pick(same.length ? same : options, rng);
      return [lead, ...Array(o.n).fill(o.r)];
    }
  }

  let counts = COUNTS[style] || [1, 2, 3, 4, 5, 6, 8, 10, 12];
  counts = counts.filter((n) => n <= maxCount);
  const options = [];
  for (const r of pool) {
    const best = Math.min(Math.max(...counts), Math.max(Math.min(...counts), Math.round(goal / r.weight)));
    const ok = counts.filter((n) => exact(n * r.weight)).sort((a, b) => Math.abs(a - best) - Math.abs(b - best));
    if (ok.length) options.push({ r, n: ok[0] });
  }
  if (options.length) {
    // Choose a group size first so lone monsters are as likely as packs.
    const sizes = [...new Set(options.map((o) => o.n))];
    const size = pick(sizes, rng);
    const o = pick(options.filter((x) => x.n === size), rng);
    return Array(o.n).fill(o.r);
  }
  let best = null;
  for (const r of pool) {
    for (const n of counts) {
      const err = Math.abs(Math.log2((n * r.weight) / goal));
      if (!best || err < best.err) best = { r, n, err };
    }
  }
  return best ? Array(best.n).fill(best.r) : [];
}

function encounterElFromCrsWeight(w) {
  return w < 1 - 1e-9 ? 0 : Math.round(1 + 2 * Math.log2(w) + 1e-9);
}

/** Collapse a list of creatures into [{ ...creature, count }]. */
export function groupEncounter(picks) {
  const out = new Map();
  for (const p of picks ?? []) {
    const k = p.id ?? p.name;
    if (out.has(k)) out.get(k).count += 1;
    else out.set(k, { ...p, count: 1 });
  }
  return [...out.values()];
}
