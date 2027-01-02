/**
 * Poison initial and secondary damage tracking.
 * The full tables and effect parser live in world-afflictions.mjs.
 */

import { afflictionInText, parseAfflictionEffect } from "./world-afflictions.mjs";

export function parsePoisonText(text) {
  const raw = String(text || "").replace(/<[^>]+>/g, " ");
  if (!/poison/i.test(raw)) return null;
  const dcMatch = raw.match(/Fort(?:itude)?\s*(?:save\s*)?\(?DC\s*(\d+)/i) || raw.match(/DC\s*(\d+)\s*Fort/i);
  const dmgMatch = raw.match(/(\d+d\d+)\s*(Str|Dex|Con|Int|Wis|Cha)/i) || raw.match(/(\d+d\d+)\s*(Str|Dex|Con|Int|Wis|Cha)?/i) || raw.match(/DC\s*\d+[^0-9]{0,12}(\d+)\s*(Str|Dex|Con|Int|Wis|Cha)/i);
  const known = afflictionInText(raw, "poison");
  const knownEffect = known ? parseAfflictionEffect(`${known.initial} + ${known.secondary}`).find((e) => e.type === "ability") : null;
  const dc = dcMatch ? Math.floor(Number(dcMatch[1])) : known?.dc ?? 13;
  const damage = knownEffect?.formula || dmgMatch?.[1] || "1d4";
  const ability = (knownEffect?.ability || String(dmgMatch?.[2] || "con").toLowerCase()).slice(0, 3);
  const ab = ability[0].toUpperCase() + ability.slice(1);
  const eff = "(\\d+(?:d\\d+)?\\s*(?:Str|Dex|Con|Int|Wis|Cha)|paralysis|unconsciousness|death)";
  const first = new RegExp(`initial(?:\\s+and\\s+secondary)?(?:\\s+damage)?\\s*(?:is\\s*)?${eff}`, "i").exec(raw)?.[1];
  const second = new RegExp(`secondary(?:\\s+damage)?\\s*(?:is\\s*)?${eff}`, "i").exec(raw)?.[1];
  const initial = known?.initial ?? first ?? `${damage} ${ab}`;
  return {
    dc,
    damage,
    ability,
    secondaryDelayRounds: 10,
    name: known?.name || "Poison",
    initial,
    secondary: known?.secondary ?? second ?? initial,
  };
}

export function poisonSaveSucceeds(d20, fortBonus, dc) {
  return Math.floor(Number(d20) || 0) + Math.floor(Number(fortBonus) || 0) >= Math.floor(Number(dc) || 0);
}

export function nextPoisonState(current, { failed = false, round = 0 } = {}) {
  const state = current && typeof current === "object" ? { ...current } : null;
  if (!failed) return state;
  if (!state) {
    return { stage: "initial", appliedRound: round, secondaryRound: round + 10 };
  }
  return { ...state, stage: "secondary", appliedRound: round };
}
