import assert from "node:assert/strict";
import { getAdjustedCarryingLimits } from "../module/helpers/carrying-capacity.mjs";
import { isContainerItem } from "../module/helpers/containers.mjs";
import {
  bardingScale,
  militarySaddleBonus,
  mountedArcheryPenalty,
  mountedAttackAdjustments,
  mountedMeleeBonusVsTarget,
  rideCheckModifier,
  scaleBardingFromArmor,
} from "../module/helpers/mount-rules.mjs";
import {
  cargoCapacityLb,
  cargoOverCapacity,
  draftSpeedFt,
  vehicleCargoLoad,
  voidShipTacticalSpeed,
} from "../module/helpers/vehicle-rules.mjs";
import { SRD_MOUNTS, SRD_MOUNT_GEAR, SRD_VEHICLES } from "../module/helpers/srd-mounts-vehicles.mjs";

const biped = getAdjustedCarryingLimits(16, "lg");
const quad = getAdjustedCarryingLimits(16, "lg", { quadruped: true });
assert.equal(quad.heavyMax, Math.floor(biped.heavyMax * 1.5));

assert.equal(isContainerItem({ type: "equipment", name: "Saddlebags", system: {} }), true);

assert.equal(mountedArcheryPenalty("double", false), -4);
assert.equal(mountedArcheryPenalty("run", false), -8);
assert.equal(mountedArcheryPenalty("double", true), -2);
assert.equal(mountedArcheryPenalty("run", true), -4);
assert.equal(mountedArcheryPenalty("still", false), 0);

const lance = mountedAttackAdjustments({ mounted: true, charging: true, weaponName: "Lance" });
assert.equal(lance.damageMultiplier, 2);
const spirited = mountedAttackAdjustments({ mounted: true, charging: true, weaponName: "Lance", spiritedCharge: true });
assert.equal(spirited.damageMultiplier, 3);

assert.equal(mountedMeleeBonusVsTarget({ mounted: true, mountSizeIndex: 5, targetSizeIndex: 4 }), 1);
assert.equal(mountedMeleeBonusVsTarget({ mounted: true, mountSizeIndex: 5, targetSizeIndex: 4, targetMounted: true }), 0);

assert.equal(militarySaddleBonus([{ name: "Saddle, military", system: { equipped: true } }]), 2);
const ride = rideCheckModifier({ items: [], bareback: true, stayInSaddle: true });
assert.equal(ride.mod, -5);

assert.deepEqual(bardingScale("lg"), { costMult: 4, weightMult: 2, label: "Large mount" });
assert.deepEqual(bardingScale("med"), { costMult: 2, weightMult: 1, label: "Medium mount" });
const leather = scaleBardingFromArmor({ price: 10, weight: 15 }, "lg");
assert.equal(leather.price, 40);
assert.equal(leather.weight, 30);

assert.equal(cargoCapacityLb({ cargoTons: 2 }), 4000);
assert.equal(vehicleCargoLoad([{ system: { weight: 10, quantity: 2 } }]), 20);
assert.equal(vehicleCargoLoad([{ system: { weight: 10, quantity: 2 } }], 50), 10);
assert.equal(vehicleCargoLoad([{ system: { weight: 10, quantity: 2 } }], 0), 0);
assert.equal(cargoOverCapacity(500, { cargoLb: 400 }), true);
assert.equal(draftSpeedFt([50, 40], 2), 40);
assert.equal(voidShipTacticalSpeed({ helmOperatorId: "", helmCasterLevel: 8 }), 0);
assert.equal(voidShipTacticalSpeed({ helmOperatorId: "abc", helmCasterLevel: 8 }), 50);

assert.ok(SRD_MOUNTS.some((row) => row.name === "Warhorse, heavy"));
assert.ok(SRD_MOUNT_GEAR.some((row) => row.name === "Saddle, military"));
assert.ok(SRD_VEHICLES.some((row) => row.name === "Wagon" && row.type === "vehicle"));
assert.ok(SRD_VEHICLES.some((row) => row.name === "Galley"));

console.log("mount-vehicle ok");
