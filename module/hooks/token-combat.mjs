/**
 * Token reach ring, sense vision, and per-turn attacks of opportunity.
 */

import { visionFromSenses } from "../helpers/table-combat.mjs";
import { lightingPreset } from "../helpers/lighting.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";
import { hasExplicitNpcXp, monsterXpForCr } from "../helpers/house-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { parseSrdHitDiceFormula } from "../helpers/progression-rules.mjs";
import { computeTokenSizeSyncPatch, getSizeIndex, getSizeKey, gridSizeForSizeKey } from "../helpers/size-rules.mjs";
import { processCritFumbleTurnStart } from "../utils/crit-fumble-effects.mjs";
import { clearMartialBoosts } from "../helpers/martial-maneuver-use.mjs";
import { registerMoveRangeHooks } from "./token-movement-range.mjs";
import { registerTargetRingHooks } from "./token-target-ring.mjs";
import { registerCursorDistanceHooks } from "./token-cursor-distance.mjs";
import { registerBlindSpotHooks } from "./token-blind-spot.mjs";

function drawThreat(token) {
  let show = true;
  try {
    show = game.settings.get("cts-dnd-35", "showThreatRings") !== false;
  } catch {
    show = true;
  }
  const existing = token.children?.find?.((child) => child?.name === "cts-threat");
  const active = Boolean(token.hover || token.controlled);
  const gridType = canvas.grid?.type ?? canvas.scene?.grid?.type;
  if (!show || !active || gridType === 0) {
    existing?.destroy?.();
    return;
  }
  const reach = Number(token.actor?.system?.traits?.reachFt) || 0;
  if (!reach || typeof PIXI === "undefined") {
    existing?.destroy?.();
    return;
  }
  const graphic = existing || new PIXI.Graphics();
  if (!existing) {
    graphic.name = "cts-threat";
    token.addChild(graphic);
  }
  graphic.clear?.();
  const grid = canvas.grid?.size || 100;
  const rawFeet = Number(canvas.scene?.grid?.distance);
  const feet = Number.isFinite(rawFeet) && rawFeet >= 5 ? rawFeet : 5;
  const wide = Math.max(1, Math.floor(Number(token.document?.width) || 1));
  const tall = Math.max(1, Math.floor(Number(token.document?.height) || wide));
  const squares = Math.max(1, Math.ceil(reach / feet));
  const paint = () => {
    for (let gx = -squares; gx < wide + squares; gx++) {
      for (let gy = -squares; gy < tall + squares; gy++) {
        if (gx >= 0 && gx < wide && gy >= 0 && gy < tall) continue;
        const dx = gx < 0 ? -gx : gx >= wide ? gx - wide + 1 : 0;
        const dy = gy < 0 ? -gy : gy >= tall ? gy - tall + 1 : 0;
        const steps = Math.max(dx, dy) + Math.floor(Math.min(dx, dy) / 2);
        const distance = steps * feet;
        if (distance <= 0 || distance > reach) continue;
        if (typeof graphic.drawRect === "function") graphic.drawRect(gx * grid, gy * grid, grid, grid);
        else if (typeof graphic.rect === "function") graphic.rect(gx * grid, gy * grid, grid, grid);
      }
    }
  };
  if (typeof graphic.lineStyle === "function") {
    graphic.lineStyle(2, 0xc45c26, 0.75);
    paint();
  } else if (typeof graphic.rect === "function") {
    paint();
    graphic.stroke?.({ width: 2, color: 0xc45c26, alpha: 0.75 });
  }
}

export function detectFlanking(actor, attackerToken = null, targetToken = null) {
  try {
    const tokens = actor?.getActiveTokens?.() || [];
    const attacker = attackerToken || tokens[0];
    const target = targetToken || [...(globalThis.game?.user?.targets || [])][0];
    if (!attacker || !target || attacker === target) return false;
    const atkDoc = attacker.document ?? attacker;
    const tgtDoc = target.document ?? target;
    if (atkDoc?.id && tgtDoc?.id && atkDoc.id === tgtDoc.id) return false;
    const center = (token) => {
      if (token.center) return token.center;
      const g = canvas?.grid?.size || 100;
      const d = token.document ?? token;
      return { x: (d.x ?? 0) + ((d.width || 1) * g) / 2, y: (d.y ?? 0) + ((d.height || 1) * g) / 2 };
    };
    const from = center(attacker);
    const at = center(target);
    const vx = from.x - at.x;
    const vy = from.y - at.y;
    const vLen = Math.hypot(vx, vy);
    if (!vLen) return false;
    const grid = canvas?.grid?.size || 100;
    const feet = Number(canvas?.scene?.grid?.distance) || 5;
    const reach = Number(actor?.system?.traits?.reachFt) || 5;
    const tgtHalf = ((tgtDoc?.width || 1) + (tgtDoc?.height || 1)) / 4;
    const atkHalf = ((atkDoc?.width || 1) + (atkDoc?.height || 1)) / 4;
    if (vLen > ((reach / feet) * Math.SQRT2 + atkHalf + tgtHalf) * grid) return false;
    // Also verify grid-edge Chebyshev distance is within reach
    const edgeDistFt = (aDoc, bDoc) => {
      const ax1 = (aDoc.x ?? 0) / grid, ay1 = (aDoc.y ?? 0) / grid;
      const ax2 = ax1 + (aDoc.width || 1), ay2 = ay1 + (aDoc.height || 1);
      const bx1 = (bDoc.x ?? 0) / grid, by1 = (bDoc.y ?? 0) / grid;
      const bx2 = bx1 + (bDoc.width || 1), by2 = by1 + (bDoc.height || 1);
      const dx = Math.max(0, ax1 - bx2, bx1 - ax2);
      const dy = Math.max(0, ay1 - by2, by1 - ay2);
      return (Math.max(dx, dy) + 1) * feet;
    };
    if (edgeDistFt(atkDoc, tgtDoc) > reach + 0.01) return false;
    for (const other of canvas?.tokens?.placeables || []) {
      if (!other || other === attacker || other === target) continue;
      const oDoc = other.document ?? other;
      if ((oDoc?.id && oDoc.id === atkDoc?.id) || (oDoc?.id && oDoc.id === tgtDoc?.id)) continue;
      if ((oDoc?.disposition ?? 0) !== (atkDoc?.disposition ?? 0)) continue;
      const otherActor = other.actor;
      if (!otherActor) continue;
      const oConds = otherActor.system?.details?.status?.conditions || {};
      if (otherActor.statuses?.has?.("dead") || oConds.dead || oConds.unconscious || oConds.helpless || oConds.dying) continue;
      const otherReach = Number(otherActor.system?.traits?.reachFt) || 5;
      if (edgeDistFt(oDoc, tgtDoc) > otherReach + 0.01) continue;
      const spot = center(other);
      const ox = spot.x - at.x;
      const oy = spot.y - at.y;
      const oLen = Math.hypot(ox, oy);
      if (!oLen) continue;
      // Opposite sides (angle >= ~120 deg; cos <= -0.5)
      if ((vx * ox + vy * oy) / (vLen * oLen) <= -0.5) return true;
    }
  } catch (err) {
    console.warn("CTS 3.5e SRD | Flanking check failed.", err);
  }
  return false;
}

function visionModeForScene(vision, scene) {
  const modes = globalThis.CONFIG?.Canvas?.visionModes || {};
  let mode = modes[vision.visionMode] ? vision.visionMode : "basic";
  const band = lightingPreset(scene?.getFlag?.("cts-dnd-35", "lighting"))?.band;
  if (band === "magical" && mode !== "blindsight") mode = "basic";
  return mode;
}

export async function applySensesToTokens(actor, scene = null) {
  if (!actor) return;
  const vision = visionFromSenses(actor.system?.traits?.senses || {});
  const range = vision.range || 0;
  const home = scene || canvas?.scene;
  const visionMode = visionModeForScene(vision, home);
  const sightActor = actorForPersist(actor);
  const docs = new Set();

  if (actor.isToken) {
    const tokDoc = actor.token;
    if (tokDoc?.id && tokDoc.parent?.tokens?.get(tokDoc.id) === tokDoc) docs.add(tokDoc);
  } else {
    const prototype = {
      "prototypeToken.sight.enabled": true,
      "prototypeToken.sight.visionMode": visionMode,
      "prototypeToken.sight.range": range,
    };
    if (sightActor && (sightActor.isOwner || game.user?.isGM)) {
      try {
        await sightActor.update(prototype);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not update prototype token sight.", err);
      }
    }
    for (const token of home?.tokens || []) {
      if (!token?.id || token.parent?.tokens?.get(token.id) !== token) continue;
      if (token.actor === actor || token.actor === sightActor || (token.actorLink && (token.actorId === actor.id || token.actorId === sightActor?.id))) {
        docs.add(token);
      }
    }
    for (const token of actor.getActiveTokens?.(false, true) || []) {
      if (token?.id && token.parent?.tokens?.get(token.id) === token) docs.add(token);
    }
  }

  for (const token of docs) {
    if (!token.isOwner && !game.user?.isGM) continue;
    const mode = visionModeForScene(vision, token.parent || home);
    const patch = { "sight.enabled": true, "sight.visionMode": mode, "sight.range": range };
    try {
      await token.update(patch);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not update token sight.", err);
    }
  }
}

function sensesChanged(changes) {
  if (changes?.system?.traits?.senses) return true;
  return Object.keys(changes || {}).some((key) => key.startsWith("system.traits.senses"));
}

function getActorBaseSize(actor) {
  return String(actor?._source?.system?.traits?.size ?? actor?.system?.traits?.size ?? "med").trim() || "med";
}

function getActorEffectiveGridSize(actor) {
  const baseSize = getActorBaseSize(actor);
  const sizeSteps = Math.trunc(Number(actor?.system?.traits?.sizeSteps) || 0);
  const baseIdx = getSizeIndex(baseSize);
  const baseGrid = gridSizeForSizeKey(baseSize);
  const effGrid = sizeSteps !== 0 && baseIdx >= 0 ? gridSizeForSizeKey(getSizeKey(baseIdx + sizeSteps)) : baseGrid;
  return { baseSize, sizeSteps, baseGrid, effGrid };
}

/**
 * Sync placed tokens for an actor after its base `system.traits.size` changes.
 * Linked world actors update their linked tokens across all scenes; synthetic
 * unlinked token actors update only their own token document.
 * @param {Actor} actor
 */
export async function syncActorTokensToSize(actor) {
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return;
  const { sizeSteps, baseGrid, effGrid } = getActorEffectiveGridSize(actor);

  const tokenDocs = [];
  if (actor.isToken) {
    if (actor.token) tokenDocs.push(actor.token);
  } else {
    const seen = new Set();
    for (const scene of game.scenes ?? []) {
      for (const tok of scene.tokens ?? []) {
        if (tok.actorLink && tok.actorId === actor.id && !seen.has(tok.uuid || tok.id)) {
          seen.add(tok.uuid || tok.id);
          tokenDocs.push(tok);
        }
      }
    }
  }

  for (const tok of tokenDocs) {
    if (!tok.isOwner && !game.user?.isGM) continue;
    const patch = {};
    if (Number(tok.width) !== effGrid.width) patch.width = effGrid.width;
    if (Number(tok.height) !== effGrid.height) patch.height = effGrid.height;
    if (sizeSteps !== 0) {
      const saved = tok.getFlag?.("cts-dnd-35", "baseTokenSize");
      if (Number(saved?.width) !== baseGrid.width || Number(saved?.height) !== baseGrid.height) {
        patch["flags.cts-dnd-35.baseTokenSize"] = { width: baseGrid.width, height: baseGrid.height };
      }
    } else if (tok.getFlag?.("cts-dnd-35", "baseTokenSize") !== undefined) {
      patch["flags.cts-dnd-35.-=baseTokenSize"] = null;
    }
    if (!Object.keys(patch).length) continue;
    try {
      await tok.update(patch);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not sync token size for "${tok.name || actor.name}":`, err);
    }
  }
}

/**
 * One-time GM migration for existing worlds: updates default 1×1 actor
 * prototype tokens and placed tokens whose creature size has a non-1×1 footprint.
 * Preserves tokens that already have explicit custom dimensions.
 */
export async function syncAllTokenSizesForExistingWorld() {
  if (!game.user?.isGM) return;

  for (const actor of game.actors ?? []) {
    if (actor.type !== "character" && actor.type !== "npc") continue;
    const baseSize = getActorBaseSize(actor);
    const patch = computeTokenSizeSyncPatch(actor.prototypeToken?.width, actor.prototypeToken?.height, baseSize, 0);
    if (!patch) continue;
    try {
      await actor.update({
        "prototypeToken.width": patch.width,
        "prototypeToken.height": patch.height,
      });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not migrate prototype token size for "${actor.name}":`, err);
    }
  }

  for (const scene of game.scenes ?? []) {
    for (const tok of scene.tokens ?? []) {
      const actor = tok.actor;
      if (!actor || (actor.type !== "character" && actor.type !== "npc")) continue;
      if (tok.getFlag?.("cts-dnd-35", "baseTokenSize") !== undefined) continue;
      const baseSize = getActorBaseSize(actor);
      const sizeSteps = Math.trunc(Number(actor.system?.traits?.sizeSteps) || 0);
      const res = computeTokenSizeSyncPatch(tok.width, tok.height, baseSize, sizeSteps);
      if (!res) continue;
      const patch = { width: res.width, height: res.height };
      if (res.baseTokenSize) patch["flags.cts-dnd-35.baseTokenSize"] = res.baseTokenSize;
      try {
        await tok.update(patch);
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not migrate token size for "${tok.name || actor.name}":`, err);
      }
    }
  }
}

export function computeTokenCreationDefaultsPatch(tokenDoc, actor, scene = null) {
  const patch = {};
  if (!actor || (actor.type !== "character" && actor.type !== "npc")) return patch;

  const baseSize = getActorBaseSize(actor);
  const sizeSteps = Math.trunc(Number(actor.system?.traits?.sizeSteps) || 0);
  const res = computeTokenSizeSyncPatch(tokenDoc?.width, tokenDoc?.height, baseSize, sizeSteps);
  if (res) {
    patch.width = res.width;
    patch.height = res.height;
    if (res.baseTokenSize) patch["flags.cts-dnd-35.baseTokenSize"] = res.baseTokenSize;
  }

  // Enable vision by default when a player character token hits the map.
  if (actor.type === "character" && !tokenDoc?.sight?.enabled) {
    const vision = visionFromSenses(actor.system?.traits?.senses || {});
    const mode = visionModeForScene(vision, scene || tokenDoc?.parent || globalThis.canvas?.scene);
    patch["sight.enabled"] = true;
    const curRange = Number(tokenDoc?.sight?.range) || 0;
    if (curRange === 0 && (vision.range || 0) > 0) {
      patch["sight.range"] = vision.range;
    }
    const curMode = tokenDoc?.sight?.visionMode;
    if ((!curMode || curMode === "basic") && mode !== "basic") {
      patch["sight.visionMode"] = mode;
    }
  }

  // Default the HP bar to bound and visible when not explicitly configured.
  const noneMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.NONE ?? 0;
  const alwaysMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
  const bar1Attr = tokenDoc?.bar1?.attribute;
  if (bar1Attr === undefined || bar1Attr === null || bar1Attr === "") {
    patch["bar1.attribute"] = "attributes.hp";
  }
  if (tokenDoc?.displayBars === undefined || tokenDoc?.displayBars === null || Number(tokenDoc.displayBars) === noneMode) {
    patch.displayBars = alwaysMode;
  }
  if (tokenDoc?.displayName === undefined || tokenDoc?.displayName === null || Number(tokenDoc.displayName) === noneMode) {
    patch.displayName = alwaysMode;
  }

  return patch;
}

/**
 * One-time GM migration for existing worlds: enables vision and the HP bar on
 * existing player character prototype tokens and already-placed character tokens
 * that still have Foundry's off-by-default values.
 */
export async function syncAllCharacterTokenDefaultsForExistingWorld() {
  if (!game.user?.isGM) return;

  const noneMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.NONE ?? 0;
  const alwaysMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;

  for (const actor of game.actors ?? []) {
    if (actor.type !== "character") continue;
    const proto = actor.prototypeToken ?? {};
    const patch = {};
    if (!proto.sight?.enabled) {
      const vision = visionFromSenses(actor.system?.traits?.senses || {});
      const mode = visionModeForScene(vision, globalThis.canvas?.scene);
      patch["prototypeToken.sight.enabled"] = true;
      if ((Number(proto.sight?.range) || 0) === 0 && (vision.range || 0) > 0) {
        patch["prototypeToken.sight.range"] = vision.range;
      }
      if ((!proto.sight?.visionMode || proto.sight.visionMode === "basic") && mode !== "basic") {
        patch["prototypeToken.sight.visionMode"] = mode;
      }
    }
    if (!proto.bar1?.attribute) {
      patch["prototypeToken.bar1.attribute"] = "attributes.hp";
    }
    if (proto.displayBars === undefined || proto.displayBars === null || Number(proto.displayBars) === noneMode) {
      patch["prototypeToken.displayBars"] = alwaysMode;
    }
    if (!Object.keys(patch).length) continue;
    try {
      await actor.update(patch);
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not migrate prototype token defaults for "${actor.name}":`, err);
    }
  }

  for (const scene of game.scenes ?? []) {
    for (const tok of scene.tokens ?? []) {
      const actor = tok.actor;
      if (!actor || actor.type !== "character") continue;
      const patch = {};
      if (!tok.sight?.enabled) {
        const vision = visionFromSenses(actor.system?.traits?.senses || {});
        const mode = visionModeForScene(vision, scene);
        patch["sight.enabled"] = true;
        if ((Number(tok.sight?.range) || 0) === 0 && (vision.range || 0) > 0) {
          patch["sight.range"] = vision.range;
        }
        if ((!tok.sight?.visionMode || tok.sight.visionMode === "basic") && mode !== "basic") {
          patch["sight.visionMode"] = mode;
        }
      }
      if (!tok.bar1?.attribute) {
        patch["bar1.attribute"] = "attributes.hp";
      }
      if (tok.displayBars === undefined || tok.displayBars === null || Number(tok.displayBars) === noneMode) {
        patch.displayBars = alwaysMode;
      }
      if (!Object.keys(patch).length) continue;
      try {
        await tok.update(patch);
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not migrate token defaults for "${tok.name || actor.name}":`, err);
      }
    }
  }
}

/**
 * One-time GM migration for existing worlds: sets `displayName` to ALWAYS on
 * existing character and NPC prototype tokens and already-placed tokens whose
 * nameplate visibility is still off (`NONE` / unset).
 */
export async function syncAllTokenDisplayNamesForExistingWorld() {
  if (!game.user?.isGM) return;

  const noneMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.NONE ?? 0;
  const alwaysMode = globalThis.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;

  for (const actor of game.actors ?? []) {
    if (actor.type !== "character" && actor.type !== "npc") continue;
    const cur = actor.prototypeToken?.displayName;
    if (cur !== undefined && cur !== null && Number(cur) !== noneMode) continue;
    try {
      await actor.update({ "prototypeToken.displayName": alwaysMode });
    } catch (err) {
      console.warn(`CTS 3.5e SRD | Could not migrate prototype token displayName for "${actor.name}":`, err);
    }
  }

  for (const scene of game.scenes ?? []) {
    for (const tok of scene.tokens ?? []) {
      const actor = tok.actor;
      if (!actor || (actor.type !== "character" && actor.type !== "npc")) continue;
      if (tok.displayName !== undefined && tok.displayName !== null && Number(tok.displayName) !== noneMode) continue;
      try {
        await tok.update({ displayName: alwaysMode });
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not migrate token displayName for "${tok.name || actor.name}":`, err);
      }
    }
  }
}

let lastTurnId = "";

export function registerTokenCombatHooks() {
  const safeDrawThreat = (token) => {
    try {
      drawThreat(token);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Threat ring failed.", err);
    }
  };

  Hooks.on("refreshToken", safeDrawThreat);
  Hooks.on("hoverToken", safeDrawThreat);
  Hooks.on("controlToken", safeDrawThreat);
  registerMoveRangeHooks();
  registerTargetRingHooks();
  registerCursorDistanceHooks();
  registerBlindSpotHooks();

  Hooks.on("preCreateToken", (tokenDoc) => {
    const actor = tokenDoc.actor;
    const patch = computeTokenCreationDefaultsPatch(tokenDoc, actor, tokenDoc.parent);
    if (Object.keys(patch).length) tokenDoc.updateSource(patch);
  });

  Hooks.on("createToken", async (tokenDoc, _options, userId) => {
    if (userId !== game.user?.id) return;
    const actor = tokenDoc.actor;
    if (!actor || actor.type !== "npc") return;

    const updates = {};
    const deltaSrc = tokenDoc.delta?.toObject?.() ?? {};

    // Populate flat XP from CR when a GM drops an NPC token without a custom XP override.
    if (game.user?.isGM && !hasExplicitNpcXp(actor.system?.details?.xpValue)) {
      const cr = actor.system?.details?.cr ?? actor.system?.details?.challengeRating;
      const xp = cr !== undefined && cr !== null && cr !== "" ? monsterXpForCr(cr, getHouseRules().xpCurve) : 0;
      if (xp > 0) updates["system.details.xpValue"] = xp;
    }

    // Roll NPC HP from HD formula for unlinked tokens when enabled.
    let rollHp = !tokenDoc.actorLink;
    if (rollHp) {
      try {
        rollHp = game.settings.get("cts-dnd-35", "rollNpcHpOnDrop") !== false;
      } catch {
        rollHp = true;
      }
    }
    if (
      rollHp &&
      foundry.utils.getProperty(deltaSrc, "system.attributes.hp.value") === undefined &&
      foundry.utils.getProperty(deltaSrc, "system.attributes.hp.max") === undefined
    ) {
      const formula = parseSrdHitDiceFormula(actor.system?.attributes?.hp?.formula);
      if (formula) {
        try {
          const roll = await new Roll(formula).evaluate();
          const rolled = Math.max(1, Math.floor(Number(roll.total) || 1));
          updates["system.attributes.hp.value"] = rolled;
          updates["system.attributes.hp.max"] = rolled;
        } catch (err) {
          console.warn(`CTS 3.5e SRD | Could not roll HP formula "${formula}" for ${tokenDoc.name}:`, err);
        }
      }
    }

    if (Object.keys(updates).length > 0) {
      try {
        await actor.update(updates);
      } catch (err) {
        console.warn(`CTS 3.5e SRD | Could not initialize token "${tokenDoc.name}":`, err);
      }
    }
  });

  Hooks.on("preUpdateActor", (actor, update) => {
    if (actor.isToken || (actor.type !== "character" && actor.type !== "npc")) return;
    if (!foundry.utils.hasProperty(update, "system.traits.size")) return;
    if (
      foundry.utils.hasProperty(update, "prototypeToken.width") ||
      foundry.utils.hasProperty(update, "prototypeToken.height")
    ) {
      return;
    }
    const nextSize = String(foundry.utils.getProperty(update, "system.traits.size") ?? "med").trim() || "med";
    const baseGrid = gridSizeForSizeKey(nextSize);
    if (Number(actor.prototypeToken?.width) !== baseGrid.width) {
      foundry.utils.setProperty(update, "prototypeToken.width", baseGrid.width);
    }
    if (Number(actor.prototypeToken?.height) !== baseGrid.height) {
      foundry.utils.setProperty(update, "prototypeToken.height", baseGrid.height);
    }
  });

  Hooks.on("updateActor", (actor, changes, _options, userId) => {
    if (userId && userId !== game.user?.id) return;
    if (foundry.utils.hasProperty(changes, "system.traits.size")) {
      syncActorTokensToSize(actor);
    }
    if (sensesChanged(changes)) {
      applySensesToTokens(actor);
    }
  });

  Hooks.on("updateCombat", async (combat, changed, options) => {
    if (changed.turn === undefined && changed.round === undefined) return;
    if (!combat?.round || combat.round <= 0) return;
    if (typeof options?.direction === "number" && options.direction < 0) return;
    const actor = combat.combatant?.actor;
    if (!actor) return;
    const activeGM = game.users?.activeGM;
    if (activeGM ? game.user?.id !== activeGM.id : !actor.isOwner) return;
    // Reordering initiative can shift the turn index without changing whose turn it is.
    const turnId = `${combat.id}:${combat.round}:${combat.combatant.id}`;
    if (lastTurnId === turnId && options?.direction === undefined) return;
    lastTurnId = turnId;
    let flow = null;
    if (activeGM) {
      try {
        flow = await import("../utils/combat-initiative.mjs");
        if (options?.ctsCombatStart) await flow.onCombatStart(combat);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not start combat tracking.", err);
      }
    }
    for (const combatant of combat.combatants || []) {
      if (combatant?.actor) await clearMartialBoosts(combatant.actor);
    }
    const durations = foundry.utils.deepClone(actor.system?.details?.status?.durations || {});
    const conditions = foundry.utils.deepClone(actor.system?.details?.status?.conditions || {});
    for (const [key, rounds] of Object.entries(durations)) {
      const cur = Math.floor(Number(rounds) || 0);
      if (cur <= 0) continue;
      const left = Math.max(0, cur - 1);
      durations[key] = left;
      if (left <= 0) conditions[key] = false;
    }
    try {
      await actor.update({
        "system.attributes.combat.aooSpent": 0,
        "system.attributes.combat.standardLeft": true,
        "system.attributes.combat.moveLeft": true,
        "system.attributes.combat.swiftLeft": true,
        "system.attributes.combat.delayed": false,
        "system.attributes.combat.readied": false,
        "system.details.status.durations": durations,
        "system.details.status.conditions": conditions,
      });
      await processCritFumbleTurnStart(combat, actor);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not refresh the turn.", err);
    }
    try {
      await flow?.onCombatTurn(combat, actor);
    } catch (err) {
      console.warn("CTS 3.5e SRD | Turn start rules failed.", err);
    }
  });
}
