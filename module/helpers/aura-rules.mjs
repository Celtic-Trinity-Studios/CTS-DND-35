/**
 * Aura items: radius, optional save, and bonus payload.
 */

export function normalizeAura(system = {}) {
  return {
    active: system.active === true || system.active === "true",
    radiusFt: Math.max(0, Math.floor(Number(system.radiusFt ?? system.radius) || 10)),
    saveAbility: String(system.saveAbility || "").toLowerCase(),
    saveDc: system.saveDc == null || system.saveDc === "" ? null : Math.floor(Number(system.saveDc)),
    affects: String(system.affects || "allies"),
    description: String(system.description || ""),
  };
}

export function tokenInAura(origin, target, radiusFt, gridDistanceFt = 5) {
  if (!origin || !target) return false;
  const dx = Math.abs(Number(origin.x) - Number(target.x));
  const dy = Math.abs(Number(origin.y) - Number(target.y));
  const squares = Math.max(dx, dy) / Math.max(1, Number(origin.size) || 1);
  return squares * gridDistanceFt <= radiusFt + 0.01;
}

export function auraAppliesTo({ sourceDisposition = 1, targetDisposition = 1, affects = "allies" } = {}) {
  if (affects === "all") return true;
  const same = Math.sign(sourceDisposition || 0) === Math.sign(targetDisposition || 0);
  if (affects === "enemies") return !same;
  return same;
}
