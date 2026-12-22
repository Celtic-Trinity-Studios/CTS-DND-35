import assert from "node:assert/strict";
import test from "node:test";
import {
  computeTokenSizeSyncPatch,
  formatChartEntry,
  getSizeIndex,
  getSizeKey,
  getSizeLabel,
  getSizeMods,
  getSizeReachFt,
  gridSizeForSizeKey,
  scaleDamageDie,
  scaleDamageDieBySteps,
  scaleDamageFormula,
  tokenGridSizeForCreature,
} from "../module/helpers/size-rules.mjs";
import { buildWeaponDerived } from "../module/helpers/combat-rules.mjs";
import { monkUnarmedDamage, weaponSizePenalty } from "../module/helpers/phb-rest.mjs";
import { getAdjustedCarryingLimits } from "../module/helpers/carrying-capacity.mjs";

test("size index/key/label parsing includes Fine..Colossal and beyond Colossal", () => {
  assert.equal(getSizeIndex("fine"), 0);
  assert.equal(getSizeIndex("med"), 4);
  assert.equal(getSizeIndex("Medium"), 4);
  assert.equal(getSizeIndex("col"), 8);
  assert.equal(getSizeIndex("Colossal"), 8);
  assert.equal(getSizeIndex("col+"), 9);
  assert.equal(getSizeIndex("colossal+"), 9);
  assert.equal(getSizeIndex("colp"), 9);
  assert.equal(getSizeIndex("col++"), 10);
  assert.equal(getSizeIndex("col+2"), 10);
  assert.equal(getSizeIndex("col+5"), 13);
  assert.equal(getSizeIndex("colossal + 3"), 11);
  assert.equal(getSizeIndex("unknown"), -1);

  assert.equal(getSizeKey(0), "fine");
  assert.equal(getSizeKey(-3), "fine");
  assert.equal(getSizeKey(8), "col");
  assert.equal(getSizeKey(9), "col+");
  assert.equal(getSizeKey(10), "col+2");
  assert.equal(getSizeKey(13), "col+5");

  assert.equal(getSizeLabel("col+"), "Colossal+");
  assert.equal(getSizeLabel("col+3"), "Colossal+3");
});

test("Colossal+ and beyond retain ELH Colossal attack/grapple/hide/reach and double carrying", () => {
  assert.deepEqual(getSizeMods("col+"), { attack: -8, grapple: 16, hide: -16 });
  assert.deepEqual(getSizeMods("col+4"), { attack: -8, grapple: 16, hide: -16 });
  assert.equal(getSizeReachFt("col+"), 30);

  const colCarry = getAdjustedCarryingLimits(20, "col");
  const colPlusCarry = getAdjustedCarryingLimits(20, "col+");
  assert.equal(colPlusCarry.heavyMax, colCarry.heavyMax * 2);
});

test("Pathfinder FAQ chart extends unbounded past 16d6 by doubling every 2 pairs", () => {
  assert.equal(formatChartEntry(0), "1");
  assert.equal(formatChartEntry(7), "2d6");
  assert.equal(formatChartEntry(17), "12d6");
  assert.equal(formatChartEntry(18), "12d8");
  assert.equal(formatChartEntry(19), "16d6");
  assert.equal(formatChartEntry(20), "16d8");
  assert.equal(formatChartEntry(21), "24d6");
  assert.equal(formatChartEntry(22), "24d8");
  assert.equal(formatChartEntry(23), "32d6");
  assert.equal(formatChartEntry(25), "48d6");
  assert.equal(formatChartEntry(27), "64d6");
});

test("Pathfinder FAQ damage dice progression across standard and beyond-Colossal sizes", () => {
  // Zero change preserves original die verbatim
  assert.equal(scaleDamageDie("1d12", "med", "med"), "1d12");
  assert.equal(scaleDamageDie("2d4", "med", "med"), "2d4");

  // Medium 1d8 (Longsword)
  assert.equal(scaleDamageDie("1d8", "med", "fine"), "1d2");
  assert.equal(scaleDamageDie("1d8", "med", "dim"), "1d3");
  assert.equal(scaleDamageDie("1d8", "med", "tiny"), "1d4");
  assert.equal(scaleDamageDie("1d8", "med", "sm"), "1d6");
  assert.equal(scaleDamageDie("1d8", "med", "lg"), "2d6");
  assert.equal(scaleDamageDie("1d8", "med", "huge"), "3d6");
  assert.equal(scaleDamageDie("1d8", "med", "grg"), "4d6");
  assert.equal(scaleDamageDie("1d8", "med", "col"), "6d6");
  assert.equal(scaleDamageDie("1d8", "med", "col+"), "8d6");
  assert.equal(scaleDamageDie("1d8", "med", "col+2"), "12d6");
  assert.equal(scaleDamageDie("1d8", "med", "col+3"), "16d6");
  assert.equal(scaleDamageDie("1d8", "med", "col+4"), "24d6");

  // Medium 1d6 (Shortsword) — <= 1d6 goes +1 step to 1d8, then +2 steps
  assert.equal(scaleDamageDie("1d6", "med", "sm"), "1d4");
  assert.equal(scaleDamageDie("1d6", "med", "lg"), "1d8");
  assert.equal(scaleDamageDie("1d6", "med", "huge"), "2d6");
  assert.equal(scaleDamageDie("1d6", "med", "grg"), "3d6");
  assert.equal(scaleDamageDie("1d6", "med", "col"), "4d6");

  // Medium 1d4 (Dagger) — clamps at 1
  assert.equal(scaleDamageDie("1d4", "med", "sm"), "1d3");
  assert.equal(scaleDamageDie("1d4", "med", "tiny"), "1d2");
  assert.equal(scaleDamageDie("1d4", "med", "dim"), "1");
  assert.equal(scaleDamageDie("1d4", "med", "fine"), "1");
  assert.equal(scaleDamageDie("1d4", "med", "lg"), "1d6");
  assert.equal(scaleDamageDie("1d4", "med", "huge"), "1d8");
  assert.equal(scaleDamageDie("1d4", "med", "grg"), "2d6");

  // Medium 1d10 (Bastard sword)
  assert.equal(scaleDamageDie("1d10", "med", "sm"), "1d8");
  assert.equal(scaleDamageDie("1d10", "med", "lg"), "2d8");
  assert.equal(scaleDamageDie("1d10", "med", "huge"), "3d8");
  assert.equal(scaleDamageDie("1d10", "med", "col"), "6d8");
  assert.equal(scaleDamageDie("1d10", "med", "col+"), "8d8");

  // Medium 2d6 (Greatsword)
  assert.equal(scaleDamageDie("2d6", "med", "sm"), "1d10");
  assert.equal(scaleDamageDie("2d6", "med", "lg"), "3d6");
  assert.equal(scaleDamageDie("2d6", "med", "huge"), "4d6");
  assert.equal(scaleDamageDie("2d6", "med", "grg"), "6d6");
  assert.equal(scaleDamageDie("2d6", "med", "col"), "8d6");
  assert.equal(scaleDamageDie("2d6", "med", "col+"), "12d6");

  // Colossal 12d6 (Butchering axe) + Impact / beyond Colossal
  assert.equal(scaleDamageDieBySteps("12d6", "col", 1), "16d6");
  assert.equal(scaleDamageDieBySteps("12d6", "col", 2), "24d6");
  assert.equal(scaleDamageDieBySteps("12d6", "col", 3), "32d6");
  assert.equal(scaleDamageDieBySteps("12d6", "col", 4), "48d6");
});

test("Pathfinder FAQ equivalency rules for d4, d12, d10, and off-chart d6/d8", () => {
  // 1d12 -> 2d6
  assert.equal(scaleDamageDie("1d12", "med", "lg"), "3d6");
  assert.equal(scaleDamageDie("1d12", "med", "sm"), "1d10");
  // 2d12 -> 4d6
  assert.equal(scaleDamageDie("2d12", "med", "lg"), "6d6");
  // 2d4 -> 1d8, 3d4 -> 2d6
  assert.equal(scaleDamageDie("2d4", "med", "lg"), "2d6");
  assert.equal(scaleDamageDie("3d4", "med", "lg"), "3d6");
  // 2d10 -> +1 is 4d8, -1 is 2d8 regardless of initial size
  assert.equal(scaleDamageDie("2d10", "med", "lg"), "4d8");
  assert.equal(scaleDamageDie("2d10", "med", "sm"), "2d8");
  assert.equal(scaleDamageDie("2d10", "sm", "med"), "4d8");
  assert.equal(scaleDamageDie("2d10", "med", "huge"), "6d8");
  // Off-chart d6 (10d6 -> 8d8) and d8 (5d8 -> 6d6)
  assert.equal(scaleDamageDie("10d6", "col", "col+"), "12d8");
  assert.equal(scaleDamageDie("5d8", "lg", "huge"), "8d6");
});

test("reversibility of scaling up then back down", () => {
  for (const die of ["1d4", "1d6", "1d8", "1d10", "2d6", "2d8", "3d6"]) {
    const up = scaleDamageDie(die, "med", "col+");
    assert.equal(scaleDamageDie(up, "col+", "med"), die);
  }
});

test("scaleDamageFormula scales only leading weapon die, preserving bonus dice and flat modifiers", () => {
  assert.equal(scaleDamageFormula("1d8 + 1d6 fire", "med", "lg"), "2d6 + 1d6 fire");
  assert.equal(scaleDamageFormula("2d6 + 3", "med", "huge"), "4d6 + 3");
  assert.equal(scaleDamageFormula("1", "med", "lg"), "1d2");
  assert.equal(scaleDamageFormula("1 + 1d6", "med", "lg"), "1d2 + 1d6");
  assert.equal(scaleDamageFormula("0", "med", "lg"), "0");
  assert.equal(scaleDamageFormula("", "med", "lg"), "");
});

test("monkUnarmedDamage and weaponSizePenalty scale across all sizes including beyond Colossal", () => {
  assert.equal(monkUnarmedDamage(1, "sm"), "1d4");
  assert.equal(monkUnarmedDamage(1, "med"), "1d6");
  assert.equal(monkUnarmedDamage(1, "lg"), "1d8");
  assert.equal(monkUnarmedDamage(1, "huge"), "2d6");
  assert.equal(monkUnarmedDamage(20, "sm"), "2d8");
  assert.equal(monkUnarmedDamage(20, "med"), "2d10");
  assert.equal(monkUnarmedDamage(20, "lg"), "4d8");
  assert.equal(monkUnarmedDamage(20, "col"), "12d8");
  assert.equal(monkUnarmedDamage(20, "col+"), "16d8");
  assert.equal(monkUnarmedDamage(0, "lg"), "1d4");

  assert.equal(weaponSizePenalty("col", "col+").penalty, 2);
  assert.equal(weaponSizePenalty("med", "col+").penalty, 10);
  assert.equal(weaponSizePenalty("med", "lg", { powerfulBuild: true }).penalty, 0);
});

test("buildWeaponDerived scales weapons accurately without double-scaling monster gear", () => {
  // Compendium Longsword (size: "med", no weaponSize) scales to wielder size
  const lsMed = buildWeaponDerived({ size: "med", damage: { parts: [["1d8", "slashing"]] } }, { sizeKey: "med" });
  assert.equal(lsMed.baseDamageFormula, "1d8");
  const lsLg = buildWeaponDerived({ size: "med", damage: { parts: [["1d8", "slashing"]] } }, { sizeKey: "lg" });
  assert.equal(lsLg.baseDamageFormula, "2d6");
  const lsSm = buildWeaponDerived({ size: "med", damage: { parts: [["1d8", "slashing"]] } }, { sizeKey: "sm" });
  assert.equal(lsSm.baseDamageFormula, "1d6");

  const largeSword = { weaponSize: "lg", damageSize: "lg", damageFormula: "2d6", proficient: true };
  const mediumWielder = buildWeaponDerived(largeSword, { sizeKey: "med", bab: 0, strMod: 0 });
  assert.equal(mediumWielder.attackBonuses[0], -2);
  const powerfulBuild = buildWeaponDerived(largeSword, { sizeKey: "med", bab: 0, strMod: 0, powerfulBuild: true });
  assert.equal(powerfulBuild.attackBonuses[0], 0);
  assert.equal(powerfulBuild.notes.some((note) => /Powerful Build/.test(note)), true);

  // Pre-sized monster weapon (Frost Giant Huge greataxe) does NOT double-scale
  const fgAxe = buildWeaponDerived(
    { size: "huge", weaponSize: "huge", damageFormula: "3d6", damageType: "slashing" },
    { sizeKey: "lg" },
  );
  assert.equal(fgAxe.baseDamageFormula, "3d6");

  // Monster natural attack item (Dragon Bite) does NOT double-scale until resized
  const biteHuge = buildWeaponDerived(
    { damageFormula: "2d8", damageType: "piercing" },
    { sizeKey: "huge", itemType: "attack" },
  );
  assert.equal(biteHuge.baseDamageFormula, "2d8");
  const biteGrg = buildWeaponDerived(
    { damageFormula: "2d8", damageSize: "huge", damageType: "piercing" },
    { sizeKey: "grg", itemType: "attack" },
  );
  assert.equal(biteGrg.baseDamageFormula, "3d8");

  // Weapon with explicit weaponSize & damageSize + effective sizeSteps beyond Colossal
  const epicAxe = buildWeaponDerived(
    { weaponSize: "col", damageSize: "col", sizeSteps: 2, damageFormula: "12d6 + 1d6" },
    { sizeKey: "col" },
  );
  assert.equal(epicAxe.baseDamageFormula, "24d6 + 1d6");

  // Fallback unarmed strike (damageSize: "med")
  const unarmedColPlus = buildWeaponDerived(
    { weaponType: "unarmed", damageFormula: "1d3", damageSize: "med" },
    { sizeKey: "col+", itemName: "Unarmed Strike" },
  );
  assert.equal(unarmedColPlus.baseDamageFormula, "3d6");
});

test("gridSizeForSizeKey maps Fine..Colossal+ to standard 3.5e SRD token footprints", () => {
  assert.deepEqual(gridSizeForSizeKey("fine"), { width: 0.5, height: 0.5 });
  assert.deepEqual(gridSizeForSizeKey("dim"), { width: 0.5, height: 0.5 });
  assert.deepEqual(gridSizeForSizeKey("tiny"), { width: 0.5, height: 0.5 });
  assert.deepEqual(gridSizeForSizeKey("sm"), { width: 1, height: 1 });
  assert.deepEqual(gridSizeForSizeKey("med"), { width: 1, height: 1 });
  assert.deepEqual(gridSizeForSizeKey("lg"), { width: 2, height: 2 });
  assert.deepEqual(gridSizeForSizeKey("huge"), { width: 3, height: 3 });
  assert.deepEqual(gridSizeForSizeKey("grg"), { width: 4, height: 4 });
  assert.deepEqual(gridSizeForSizeKey("col"), { width: 6, height: 6 });
  assert.deepEqual(gridSizeForSizeKey("col+"), { width: 6, height: 6 });
  assert.deepEqual(gridSizeForSizeKey("col+2"), { width: 6, height: 6 });
  assert.deepEqual(gridSizeForSizeKey("unknown"), { width: 1, height: 1 });
});

test("tokenGridSizeForCreature respects explicit SRD space text (swarms, epic) and falls back to size", () => {
  assert.deepEqual(tokenGridSizeForCreature("lg", "10 ft."), { width: 2, height: 2 });
  assert.deepEqual(tokenGridSizeForCreature("tiny", "10 ft."), { width: 2, height: 2 }); // Rat Swarm
  assert.deepEqual(tokenGridSizeForCreature("dim", "10 ft."), { width: 2, height: 2 }); // Bat Swarm
  assert.deepEqual(tokenGridSizeForCreature("col", "40 ft."), { width: 8, height: 8 }); // Colossal Spider
  assert.deepEqual(tokenGridSizeForCreature("col", "50 ft."), { width: 10, height: 10 }); // Xixecal
  assert.deepEqual(tokenGridSizeForCreature("tiny", "2-1/2 ft."), { width: 0.5, height: 0.5 });
  assert.deepEqual(tokenGridSizeForCreature("fine", "1/2 ft."), { width: 0.5, height: 0.5 });
  assert.deepEqual(tokenGridSizeForCreature("dim", "1 ft."), { width: 0.5, height: 0.5 });
  assert.deepEqual(tokenGridSizeForCreature("col", "Varies (see text)"), { width: 6, height: 6 });
  assert.deepEqual(tokenGridSizeForCreature("huge", ""), { width: 3, height: 3 });
});

test("computeTokenSizeSyncPatch aligns default/base tokens and preserves custom footprints", () => {
  // Default 1x1 tokens resize to creature size
  assert.deepEqual(computeTokenSizeSyncPatch(1, 1, "lg"), { width: 2, height: 2 });
  assert.deepEqual(computeTokenSizeSyncPatch(1, 1, "tiny"), { width: 0.5, height: 0.5 });
  assert.deepEqual(computeTokenSizeSyncPatch(undefined, undefined, "huge"), { width: 3, height: 3 });
  assert.equal(computeTokenSizeSyncPatch(1, 1, "med"), null);
  assert.equal(computeTokenSizeSyncPatch(1, 1, "sm"), null);

  // Already-sized or custom footprints are preserved when unbuffed
  assert.equal(computeTokenSizeSyncPatch(2, 2, "lg"), null);
  assert.equal(computeTokenSizeSyncPatch(2, 2, "tiny"), null); // swarm
  assert.equal(computeTokenSizeSyncPatch(10, 10, "col"), null); // Xixecal
  assert.equal(computeTokenSizeSyncPatch(2, 1, "lg"), null); // custom rectangular token

  // Active sizeSteps buffs expand/shrink from default or base and record baseTokenSize
  assert.deepEqual(computeTokenSizeSyncPatch(1, 1, "med", 1), {
    width: 2,
    height: 2,
    baseTokenSize: { width: 1, height: 1 },
  });
  assert.deepEqual(computeTokenSizeSyncPatch(2, 2, "lg", 1), {
    width: 3,
    height: 3,
    baseTokenSize: { width: 2, height: 2 },
  });
  assert.deepEqual(computeTokenSizeSyncPatch(2, 2, "lg", -1), {
    width: 1,
    height: 1,
    baseTokenSize: { width: 2, height: 2 },
  });
  assert.deepEqual(computeTokenSizeSyncPatch(1, 1, "sm", -1), {
    width: 0.5,
    height: 0.5,
    baseTokenSize: { width: 1, height: 1 },
  });
  // Custom non-base footprint stays untouched even with sizeSteps
  assert.equal(computeTokenSizeSyncPatch(2, 1, "lg", 1), null);
});
