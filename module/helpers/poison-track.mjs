/**
 * Poison initial and secondary damage tracking.
 */

export function parsePoisonText(text) {
  const raw = String(text || "");
  if (!/poison/i.test(raw)) return null;
  const dcMatch = raw.match(/Fort(?:itude)?\s*DC\s*(\d+)/i);
  const dmgMatch = raw.match(/(\d+d\d+)\s*(Str|Dex|Con|Int|Wis|Cha)?/i) || raw.match(/DC\s*\d+[^0-9]{0,12}(\d+)\s*(Str|Dex|Con|Int|Wis|Cha)/i);
  const dc = dcMatch ? Math.floor(Number(dcMatch[1])) : 13;
  const damage = dmgMatch?.[1] || "1d4";
  const ability = String(dmgMatch?.[2] || "con").toLowerCase();
  return {
    dc,
    damage,
    ability: ability.slice(0, 3),
    secondaryDelayRounds: 10,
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
