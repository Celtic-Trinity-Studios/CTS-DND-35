/**
 * Toggleable special abilities stored on feature items.
 *
 * Always-on features ignore `system.active`. A feature is switchable when
 * `system.toggleable` is true. Older Shadow Blend items with no flag still count,
 * because that ability is meant to be turned on and off.
 */

const SHADOW_BLEND_RX = /^shadow blend$/i;

export function truthyFlag(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

export function explicitFlag(value) {
  if (value === true || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  return null;
}

export function featureIsToggleable(item) {
  if (String(item?.type || "") !== "feature") return false;
  const stored = explicitFlag(item?.system?.toggleable);
  if (stored !== null) return stored;
  if (String(item?.system?.featureType || "").trim().toLowerCase() === "stance") return true;
  const name = String(item?.name || "").trim();
  const source = String(item?.system?.source || "");
  if (/\bstance\b/i.test(name) && !/stance mastery|discipline focus/i.test(name) && /tome of battle|\btob\b/i.test(source)) {
    return true;
  }
  return SHADOW_BLEND_RX.test(name);
}

export function featureIsOn(item) {
  if (!featureIsToggleable(item)) return true;
  return truthyFlag(item?.system?.active);
}

export function featureConcealment(item) {
  if (String(item?.type || "") !== "feature") return 0;
  if (!featureIsOn(item)) return 0;
  const stored = Number(item?.system?.concealment ?? item?.system?.modifiers?.concealment);
  if (Number.isFinite(stored) && stored > 0) return Math.max(0, Math.min(100, Math.floor(stored)));
  if (featureIsToggleable(item) && SHADOW_BLEND_RX.test(String(item?.name || "").trim())) return 50;
  return 0;
}

export function concealmentFromActiveFeatures(items = []) {
  let best = 0;
  for (const item of items ?? []) {
    best = Math.max(best, featureConcealment(item));
  }
  return best;
}

export function featureTogglePatch(item, nextOn) {
  return {
    "system.toggleable": true,
    "system.active": Boolean(nextOn),
  };
}
