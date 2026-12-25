/**
 * Encounter level helpers and a simple CR-matching picker.
 */

export function parseCr(value) {
  const text = String(value ?? "").trim();
  if (!text) return 0;
  if (text.includes("/")) {
    const [a, b] = text.split("/").map(Number);
    if (b) return a / b;
  }
  const n = Number(text);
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
  if (delta <= -3) return "easy";
  if (delta <= -1) return "challenging";
  if (delta === 0) return "even";
  if (delta <= 2) return "hard";
  return "overpowering";
}

export function pickEncounterMonsters(monsters, targetEl, rng = Math.random) {
  const pool = [...(monsters ?? [])]
    .map((row) => ({ ...row, crValue: parseCr(row.cr ?? row.system?.details?.cr) }))
    .filter((row) => row.crValue > 0 && row.crValue <= targetEl + 1);
  if (!pool.length) return [];
  const picks = [];
  let remaining = Number(targetEl) || 1;
  let guard = 0;
  while (remaining > 0.2 && guard < 12) {
    guard += 1;
    const candidates = pool.filter((row) => row.crValue <= remaining + 0.5);
    const choice = (candidates.length ? candidates : pool)[Math.floor(rng() * (candidates.length ? candidates.length : pool.length))];
    picks.push(choice);
    remaining -= choice.crValue;
  }
  return picks;
}

export function encounterElFromCrs(crs) {
  const values = (crs ?? []).map(parseCr).filter((n) => n > 0).sort((a, b) => b - a);
  if (!values.length) return 0;
  let el = values[0];
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] >= el) el += 1;
    else if (values[i] >= el - 1) el += 0.5;
  }
  return Math.round(el * 2) / 2;
}
