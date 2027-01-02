/**
 * 3.5e SRD mount, Ride, barding, and mounted-combat helpers.
 * Pure functions — no Foundry runtime globals required.
 */

export const RIDE_TASKS = Object.freeze([
  { id: "guide", label: "Guide with knees", dc: 5 },
  { id: "stay", label: "Stay in saddle", dc: 5 },
  { id: "warhorse", label: "Fight with war-trained mount", dc: 10 },
  { id: "cover", label: "Cover", dc: 15 },
  { id: "soft-fall", label: "Soft fall", dc: 15 },
  { id: "leap", label: "Leap", dc: 15 },
  { id: "spur", label: "Spur mount", dc: 15 },
  { id: "control", label: "Control mount in battle", dc: 20 },
  { id: "fast-mount", label: "Fast mount or dismount", dc: 20 },
]);

export const MOUNT_GAITS = Object.freeze(["still", "moved", "double", "run"]);

export function rideTask(id) {
  return RIDE_TASKS.find((row) => row.id === id) || RIDE_TASKS[0];
}

export function normalizeMountState(raw = {}) {
  const gait = MOUNT_GAITS.includes(raw.gait) ? raw.gait : "still";
  return {
    actorId: String(raw.actorId || "").trim(),
    riderId: String(raw.riderId || "").trim(),
    mounted: raw.mounted === true || raw.mounted === "true",
    gait,
    charging: raw.charging === true || raw.charging === "true",
    bareback: raw.bareback === true || raw.bareback === "true",
    warTrained: raw.warTrained === true || raw.warTrained === "true",
    quadruped: raw.quadruped === true || raw.quadruped === "true",
  };
}

export function militarySaddleBonus(items = []) {
  return [...items].some((item) => {
    if (item?.system?.equipped === false) return false;
    return /\bmilitary saddle\b|\bsaddle,\s*military\b|\bexotic military\b/i.test(String(item?.name || ""));
  })
    ? 2
    : 0;
}

export function hasRidingSaddle(items = []) {
  return [...items].some((item) => /\b(riding|military) saddle\b|\bsaddle,\s*(riding|military|exotic)/i.test(String(item?.name || "")));
}

/**
 * Ride check modifier from saddle, bareback, and Animal Affinity.
 */
export function rideCheckModifier({ items = [], bareback = false, animalAffinity = false, stayInSaddle = false } = {}) {
  let mod = 0;
  const notes = [];
  if (bareback || !hasRidingSaddle(items)) {
    mod -= 5;
    notes.push("Bareback −5");
  }
  if (stayInSaddle) {
    const saddle = militarySaddleBonus(items);
    if (saddle) {
      mod += saddle;
      notes.push("Military saddle +2");
    }
  }
  if (animalAffinity) {
    mod += 2;
    notes.push("Animal Affinity +2");
  }
  return { mod, notes };
}

export function mountedArcheryPenalty(gait, mountedArchery = false) {
  if (gait === "run") return mountedArchery ? -4 : -8;
  if (gait === "double") return mountedArchery ? -2 : -4;
  return 0;
}

export function isLanceWeapon(name = "", system = {}) {
  return /\blance\b/i.test(String(name || "")) || /\blance\b/i.test(String(system.properties || ""));
}

/**
 * Situational mounted attack and damage changes that do not need a target.
 */
export function mountedAttackAdjustments({
  mounted = false,
  gait = "still",
  charging = false,
  ranged = false,
  weaponName = "",
  weaponSystem = {},
  mountedArchery = false,
  spiritedCharge = false,
} = {}) {
  const notes = [];
  let attack = 0;
  let damageMultiplier = 1;
  if (!mounted) return { attack, damageMultiplier, notes };

  if (ranged) {
    const pen = mountedArcheryPenalty(gait, mountedArchery);
    if (pen) {
      attack += pen;
      notes.push(mountedArchery ? `Mounted Archery ${pen}` : `Mounted ranged ${pen}`);
    }
  }

  const lance = isLanceWeapon(weaponName, weaponSystem);
  if (charging && !ranged) {
    if (spiritedCharge) {
      damageMultiplier = lance ? 3 : 2;
      notes.push(lance ? "Spirited Charge: triple lance damage" : "Spirited Charge: double damage");
    } else if (lance) {
      damageMultiplier = 2;
      notes.push("Lance charge: double damage");
    }
  }

  return { attack, damageMultiplier, notes };
}

export function mountedMeleeBonusVsTarget({ mounted = false, mountSizeIndex = 4, targetSizeIndex = 4, targetMounted = false } = {}) {
  if (!mounted || targetMounted) return 0;
  return mountSizeIndex > targetSizeIndex ? 1 : 0;
}

export function stayInSaddleChance(items = []) {
  return militarySaddleBonus(items) ? 75 : 50;
}

/**
 * Barding for a nonhumanoid mount. SRD: Large mount costs ×4 and weighs ×2;
 * Medium mount costs ×2 and weighs the same as the humanoid armor.
 */
export function bardingScale(mountSizeKey = "lg") {
  const key = String(mountSizeKey || "lg");
  if (key === "med" || key === "sm") return { costMult: 2, weightMult: 1, label: "Medium mount" };
  if (key === "lg") return { costMult: 4, weightMult: 2, label: "Large mount" };
  if (key === "huge") return { costMult: 8, weightMult: 4, label: "Huge mount" };
  return { costMult: 4, weightMult: 2, label: "Large mount" };
}

export function scaleBardingFromArmor(armor, mountSizeKey = "lg") {
  const scale = bardingScale(mountSizeKey);
  const price = Math.max(0, Number(armor?.price) || 0) * scale.costMult;
  const weight = Math.max(0, Number(armor?.weight) || 0) * scale.weightMult;
  return { ...armor, price, weight, barding: true, scale };
}

export function riderUsesMountSpeed(riderSystem = {}) {
  const mount = normalizeMountState(riderSystem.details?.mount);
  return mount.mounted && Boolean(mount.actorId);
}
