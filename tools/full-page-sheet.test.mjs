import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const sheet = read("templates/actor/actor-character-sheet.hbs");
const stats = read("templates/actor/parts/actor-full-page-stats.hbs");
const classic = sheet.slice(0, sheet.indexOf('data-group="primary" data-tab="combat"'));

test("tabs-on-top Stats tab keeps every classic field and control", () => {
  assert.ok(sheet.includes("actor-full-page-stats.hbs"));
  assert.ok(read("module/helpers/templates.mjs").includes("actor-full-page-stats.hbs"));
  const patterns = [
    / name="[^"]+"/g,
    /data-sync-field="[^"]+"/g,
    /\b(?:open-levelup|open-wizard|cts-open-[\w-]+|cts-place-on-map|cts-class-xp-award-btn|data-cts-jump-status|data-cts-jump-tab|ability-roll|save-roll|init-roll|data-edit="img"|deity-picker\.hbs)\b/g,
  ];
  for (const pattern of patterns) {
    for (const match of new Set(classic.match(pattern) ?? [])) {
      assert.ok(stats.includes(match), `${match} is missing from the Stats tab`);
    }
  }
});

test("tabs-on-top is the default character sheet layout", () => {
  const main = read("module/cts-dnd-35.mjs");
  const setting = main.slice(main.indexOf('"actorSheetLayout"'));
  assert.match(setting.slice(0, setting.indexOf("onChange")), /default: "fullpage"/);
});

test("tabs-on-top layout keeps the standard sheet size", () => {
  const js = read("module/sheets/actor-sheet.mjs");
  const apply = js.slice(js.indexOf("async applySheetLayout"), js.indexOf("get template()"));
  assert.ok(apply.length > 0);
  assert.doesNotMatch(apply, /width|height|setPosition/);
});
