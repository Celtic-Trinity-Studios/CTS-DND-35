/**
 * Foundry actions for linking mounts, creating SRD mounts and vehicles, and seeding gear.
 */

import { normalizeMountState, rideCheckModifier, rideTask } from "./mount-rules.mjs";
import { normalizeVehicleState, cargoCapacityLb, vehicleCargoLoad, cargoOverCapacity } from "./vehicle-rules.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { SRD_MOUNT_GEAR, SRD_MOUNTS, SRD_VEHICLES, srdMountByName, srdVehicleByName } from "./srd-mounts-vehicles.mjs";

function actorById(id) {
  const key = String(id || "").trim();
  if (!key) return null;
  return game.actors?.get(key) || game.actors?.find((actor) => actor.uuid === key) || null;
}

export function linkedMountActor(rider) {
  const mount = normalizeMountState(rider?.system?.details?.mount);
  return actorById(mount.actorId);
}

export function linkedRiderActor(mount) {
  const state = normalizeMountState(mount?.system?.details?.mount);
  return actorById(state.riderId);
}

export async function linkMount(rider, mount) {
  if (!rider || !mount) throw new Error("Choose a rider and a mount.");
  const riderMount = normalizeMountState(rider.system?.details?.mount);
  const mountState = normalizeMountState(mount.system?.details?.mount);
  await rider.update({
    "system.details.mount": {
      ...riderMount,
      actorId: mount.id,
      mounted: riderMount.mounted,
      warTrained: mountState.warTrained || riderMount.warTrained,
    },
  });
  await mount.update({
    "system.details.mount": {
      ...mountState,
      riderId: rider.id,
      quadruped: mount.system?.traits?.quadruped !== false,
    },
    "system.traits.quadruped": mount.system?.traits?.quadruped !== false,
  });
}

export async function unlinkMount(rider) {
  const mount = linkedMountActor(rider);
  const riderMount = normalizeMountState(rider.system?.details?.mount);
  await rider.update({
    "system.details.mount": { ...riderMount, actorId: "", mounted: false, charging: false, gait: "still" },
  });
  if (mount) {
    const mountState = normalizeMountState(mount.system?.details?.mount);
    await mount.update({ "system.details.mount": { ...mountState, riderId: "" } });
  }
}

export async function setMounted(rider, mounted) {
  const state = normalizeMountState(rider.system?.details?.mount);
  if (mounted && !state.actorId) throw new Error("Link a mount first.");
  await rider.update({ "system.details.mount.mounted": Boolean(mounted) });
}

export async function createSrdMountFor(rider, mountName) {
  const template = srdMountByName(mountName);
  const [mount] = await Actor.createDocuments([{
    ...template,
    name: rider ? `${rider.name}'s ${template.name}` : template.name,
  }]);
  if (rider && mount) await linkMount(rider, mount);
  return mount;
}

export async function createSrdVehicle(vehicleName) {
  const template = srdVehicleByName(vehicleName);
  const [vehicle] = await Actor.createDocuments([template]);
  return vehicle;
}

export async function seedSrdMountsAndVehicles() {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Only a GM can add mounts and vehicles.");
    return;
  }
  const existingActors = new Set((game.actors ?? []).map((actor) => `${actor.type}:${actor.name}`));
  const actorCreates = [];
  for (const mount of SRD_MOUNTS) {
    if (!existingActors.has(`npc:${mount.name}`)) actorCreates.push(mount);
  }
  for (const vehicle of SRD_VEHICLES) {
    if (!existingActors.has(`vehicle:${vehicle.name}`)) actorCreates.push(vehicle);
  }
  if (actorCreates.length) await Actor.createDocuments(actorCreates);

  const existingItems = new Set((game.items ?? []).map((item) => `${item.type}:${item.name}`));
  const itemCreates = SRD_MOUNT_GEAR.filter((item) => !existingItems.has(`${item.type}:${item.name}`));
  if (itemCreates.length) await Item.createDocuments(itemCreates);
  ui.notifications?.info("SRD mounts, mount gear, and vehicles are in this world.");
}

export async function rollRideTask(rider, taskId) {
  const task = rideTask(taskId);
  const skill = rider.system?.skills?.rid || rider.system?.skills?.ride;
  const skillTotal = Math.floor(Number(skill?.total) || 0);
  const mount = linkedMountActor(rider);
  const items = [...(mount?.items ?? rider.items ?? [])];
  const state = normalizeMountState(rider.system?.details?.mount);
  const feats = [...(rider.items ?? [])].some((item) => item.type === "feat" && /^animal affinity$/i.test(item.name || ""));
  const extra = rideCheckModifier({
    items,
    bareback: state.bareback,
    animalAffinity: feats,
    stayInSaddle: task.id === "stay",
  });
  const bonus = skillTotal + extra.mod;
  const roll = new Roll(`1d20 + ${bonus}`);
  await roll.evaluate();
  const success = roll.total >= task.dc;
  const notes = extra.notes.length ? ` (${extra.notes.join(", ")})` : "";
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: rider }),
    flavor: `Ride: ${task.label} DC ${task.dc}${notes}. ${success ? "Success." : "Failure."}`,
  });
  return { roll, success, task };
}

export function vehicleSheetContext(actor) {
  const vehicle = normalizeVehicleState(actor?.system?.details?.vehicle);
  const cargoWeight = vehicleCargoLoad(actor?.items ?? [], getHouseRules().itemWeightPercent);
  return {
    vehicle,
    cargoWeight,
    cargoCap: cargoCapacityLb(vehicle),
    cargoOver: cargoOverCapacity(cargoWeight, vehicle),
  };
}
