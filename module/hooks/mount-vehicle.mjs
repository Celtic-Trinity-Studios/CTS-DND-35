/**
 * Keep a mounted rider and mount together on the canvas, and apply void-ship helm speed.
 */

import { linkedMountActor, linkedRiderActor } from "../helpers/mount-vehicle-actions.mjs";
import { normalizeMountState } from "../helpers/mount-rules.mjs";
import { normalizeVehicleState, voidShipTacticalSpeed } from "../helpers/vehicle-rules.mjs";

const moving = new Set();

function tokenForActor(actor) {
  return actor?.getActiveTokens?.()?.[0] ?? null;
}

async function movePairedToken(sourceToken, destToken, dx, dy) {
  if (!sourceToken || !destToken || moving.has(destToken.id)) return;
  moving.add(destToken.id);
  try {
    await destToken.document.update({ x: destToken.document.x + dx, y: destToken.document.y + dy });
  } finally {
    moving.delete(destToken.id);
  }
}

export function registerMountVehicleHooks() {
  Hooks.on("preUpdateToken", (token, change) => {
    if (moving.has(token.id)) return;
    if (change.x == null && change.y == null) return;
    token._ctsMountDelta = {
      dx: (change.x ?? token.x) - token.x,
      dy: (change.y ?? token.y) - token.y,
    };
  });

  Hooks.on("updateToken", async (token, change) => {
    if (change.x == null && change.y == null) return;
    const delta = token._ctsMountDelta;
    delete token._ctsMountDelta;
    if (!delta || (!delta.dx && !delta.dy)) return;
    const actor = token.actor;
    if (!actor) return;

    const mountState = normalizeMountState(actor.system?.details?.mount);
    if (mountState.mounted && mountState.actorId) {
      const mount = linkedMountActor(actor);
      await movePairedToken(token, tokenForActor(mount), delta.dx, delta.dy);
      return;
    }
    if (mountState.riderId) {
      const rider = linkedRiderActor(actor);
      const riderState = normalizeMountState(rider?.system?.details?.mount);
      if (riderState.mounted) await movePairedToken(token, tokenForActor(rider), delta.dx, delta.dy);
    }
  });

  Hooks.on("updateActor", async (actor, change) => {
    if (actor.type !== "vehicle") return;
    if (!foundry.utils.hasProperty(change, "system.details.vehicle")) return;
    const vehicle = normalizeVehicleState(actor.system?.details?.vehicle);
    if (vehicle.kind !== "void") return;
    const speed = voidShipTacticalSpeed(vehicle);
    if (Number(actor.system?.attributes?.speed?.fly?.base) === speed) return;
    await actor.update({
      "system.attributes.speed.fly.base": speed,
      "system.details.vehicle.tacticalFt": speed,
      "system.details.vehicle.airEnvelope": Boolean(vehicle.helmOperatorId),
    });
  });
}
