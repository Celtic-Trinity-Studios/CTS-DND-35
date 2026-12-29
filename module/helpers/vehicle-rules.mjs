/**
 * Vehicle cargo, draft, travel, and void-ship helpers.
 * Pure functions — no Foundry runtime globals required.
 * Void-ship rules are unlabeled table mechanics, not a named setting.
 */

export const VEHICLE_KINDS = Object.freeze(["land", "water", "air", "void"]);

export function normalizeVehicleState(raw = {}) {
  const kind = VEHICLE_KINDS.includes(raw.kind) ? raw.kind : "land";
  return {
    kind,
    cargoLb: Math.max(0, Number(raw.cargoLb) || 0),
    cargoTons: Math.max(0, Number(raw.cargoTons) || 0),
    passengers: Math.max(0, Math.floor(Number(raw.passengers) || 0)),
    crew: Math.max(0, Math.floor(Number(raw.crew) || 0)),
    draftNeeded: Math.max(0, Math.floor(Number(raw.draftNeeded) || 0)),
    draftIds: String(raw.draftIds || "").trim(),
    hardness: Math.max(0, Math.floor(Number(raw.hardness) || 5)),
    travelMph: Math.max(0, Number(raw.travelMph) || 0),
    tacticalFt: Math.max(0, Math.floor(Number(raw.tacticalFt) || 0)),
    helmCasterLevel: Math.max(0, Math.floor(Number(raw.helmCasterLevel) || 0)),
    helmOperatorId: String(raw.helmOperatorId || "").trim(),
    airEnvelope: raw.airEnvelope === true || raw.airEnvelope === "true",
    gravityPlane: raw.gravityPlane !== false && raw.gravityPlane !== "false",
    occupantIds: String(raw.occupantIds || "").trim(),
  };
}

export function cargoCapacityLb(vehicle = {}) {
  const state = normalizeVehicleState(vehicle);
  if (state.cargoLb > 0) return state.cargoLb;
  if (state.cargoTons > 0) return Math.round(state.cargoTons * 2000);
  return 0;
}

export function draftSpeedFt(draftSpeeds = [], draftNeeded = 1) {
  const speeds = draftSpeeds.map((n) => Math.max(0, Number(n) || 0)).filter((n) => n > 0);
  if (!speeds.length) return 0;
  if (speeds.length < Math.max(1, draftNeeded)) return Math.min(...speeds);
  return Math.min(...speeds);
}

export function overlandMilesPerHour(speedFt) {
  const ft = Math.max(0, Number(speedFt) || 0);
  return Math.round((ft / 10) * 10) / 10;
}

/**
 * Unlabeled void-ship tactical speed. An attended helm moves the hull
 * 30 ft plus 10 ft per four caster levels of the operator.
 */
export function voidShipTacticalSpeed({ helmOperatorId = "", helmCasterLevel = 0 } = {}) {
  if (!String(helmOperatorId || "").trim()) return 0;
  const cl = Math.max(1, Math.floor(Number(helmCasterLevel) || 1));
  return 30 + Math.floor(cl / 4) * 10;
}

export function voidShipTravelMph(tacticalFt) {
  const ft = Math.max(0, Number(tacticalFt) || 0);
  return Math.round((ft / 10) * 4 * 10) / 10;
}

export function airEnvelopeMinutes(helmCasterLevel) {
  return Math.max(1, Math.floor(Number(helmCasterLevel) || 1));
}

export function vehicleCargoLoad(items = [], weightPercent = 100) {
  const percent = Number(weightPercent);
  const scale = (Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 100) / 100;
  return Math.round([...items].reduce((sum, item) => {
    const qty = Math.max(0, Number(item?.system?.quantity ?? item?.quantity) || 1);
    const weight = Math.max(0, Number(item?.system?.weight ?? item?.weight) || 0);
    return sum + qty * weight;
  }, 0) * scale * 10) / 10;
}

export function cargoOverCapacity(weightLb, vehicle = {}) {
  const cap = cargoCapacityLb(vehicle);
  if (cap <= 0) return false;
  return Math.max(0, Number(weightLb) || 0) > cap;
}
