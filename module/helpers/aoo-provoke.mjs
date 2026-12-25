/**
 * Attacks of opportunity provoked by leaving a threatened square.
 */

export function threatensSquare({ attackerReachFt = 5, distanceFt = 5, attackerHelpless = false } = {}) {
  if (attackerHelpless) return false;
  const reach = Math.max(0, Number(attackerReachFt) || 0);
  const dist = Math.max(0, Number(distanceFt) || 0);
  return dist <= reach + 0.01 && dist > 0;
}

export function movementProvokesAoo({ fromThreatened = false, toThreatened = false, usedWithdraw = false, isFiveFootStep = false } = {}) {
  if (usedWithdraw || isFiveFootStep) return false;
  return Boolean(fromThreatened && !toThreatened);
}

export function threatenedByTokens(mover, tokens, distanceFn) {
  const list = [];
  for (const token of tokens ?? []) {
    if (!token || token === mover || token.id === mover?.id) continue;
    const dist = distanceFn(mover, token);
    const reach = Number(token.actor?.system?.attributes?.reach ?? token.actor?.system?.traits?.reach) || 5;
    if (threatensSquare({ attackerReachFt: reach, distanceFt: dist })) list.push(token);
  }
  return list;
}
