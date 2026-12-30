import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  actorHasDamageEstimate,
  canObserveTokenDamageEstimate,
  describeDamageEstimate,
} from "../module/helpers/damage-estimate.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("describeDamageEstimate uses qualitative wound labels", () => {
  assert.equal(describeDamageEstimate({ value: 20, max: 20 }).label, "Uninjured");
  assert.equal(describeDamageEstimate({ value: 14, max: 20 }).label, "Wounded");
  assert.equal(describeDamageEstimate({ value: 10, max: 20 }).label, "Bloodied");
  assert.equal(describeDamageEstimate({ value: 4, max: 20 }).label, "Critical");
  assert.equal(describeDamageEstimate({ value: 0, max: 20 }).label, "Disabled");
  assert.equal(describeDamageEstimate({ value: -3, max: 20 }).label, "Dying");
  assert.equal(describeDamageEstimate({ value: -10, max: 20 }).label, "Dead");
  assert.equal(describeDamageEstimate({ value: 8, max: 8, nonlethal: 8 }).label, "Staggered");
});

test("token damage estimates follow bar visibility and ownership", () => {
  assert.equal(canObserveTokenDamageEstimate({ isSecret: true, isGM: true }), false);
  assert.equal(canObserveTokenDamageEstimate({ isGM: true }), true);
  assert.equal(canObserveTokenDamageEstimate({ isOwner: true }), true);
  assert.equal(canObserveTokenDamageEstimate({ barsVisible: true }), true);
  assert.equal(canObserveTokenDamageEstimate({}), false);
  assert.equal(actorHasDamageEstimate({ system: { attributes: { hp: { value: 8, max: 8 } } } }), true);
  assert.equal(actorHasDamageEstimate({ system: { attributes: {} } }), false);
});

test("token hover and party window share the damage estimate", () => {
  const hook = fs.readFileSync(path.join(rootDir, "module/hooks/token-damage-estimate.mjs"), "utf8");
  const entry = fs.readFileSync(path.join(rootDir, "module/cts-dnd-35.mjs"), "utf8");
  const hbs = fs.readFileSync(path.join(rootDir, "templates/apps/party-hud.hbs"), "utf8");
  const css = fs.readFileSync(path.join(rootDir, "css/cts-dnd-35.css"), "utf8");
  assert.match(hook, /hoverToken/);
  assert.match(hook, /describeDamageEstimate/);
  assert.match(entry, /registerTokenDamageEstimateHooks/);
  assert.match(hbs, /damageEstimate/);
  assert.match(css, /\.cts-token-damage-estimate/);
});
