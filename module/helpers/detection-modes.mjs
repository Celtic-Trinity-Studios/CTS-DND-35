/**
 * Map CTS senses onto Foundry token vision / detection.
 */

export function detectionFromSenses(senses = {}) {
  const darkvision = Math.max(0, Math.floor(Number(senses.darkvision) || 0));
  const blindsight = Math.max(0, Math.floor(Number(senses.blindsight) || 0));
  const blindsense = Math.max(0, Math.floor(Number(senses.blindsense) || 0));
  const tremorsense = Math.max(0, Math.floor(Number(senses.tremorsense) || 0));
  const lowLight = senses.lowLightVision === true || senses.lowLightVision === "true";
  return {
    sightEnabled: true,
    sightRange: Math.max(darkvision, blindsight, blindsense, tremorsense),
    visionMode: blindsight ? "blindsight" : darkvision ? "darkvision" : "basic",
    lowLight,
    detectionModes: [
      darkvision ? { id: "basicSight", range: darkvision, enabled: true } : null,
      blindsight ? { id: "seeAll", range: blindsight, enabled: true } : null,
      tremorsense ? { id: "feelTremor", range: tremorsense, enabled: true } : null,
      senses.scent ? { id: "senseAll", range: 30, enabled: true } : null,
    ].filter(Boolean),
  };
}

export function tokenVisionPatch(actor) {
  const senses = actor?.system?.traits?.senses ?? {};
  const detection = detectionFromSenses(senses);
  return {
    "sight.enabled": true,
    "sight.range": detection.sightRange,
    "sight.visionMode": detection.visionMode,
  };
}
