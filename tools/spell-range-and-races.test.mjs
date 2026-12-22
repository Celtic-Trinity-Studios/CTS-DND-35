import test from "node:test";
import assert from "node:assert/strict";

import { CTSDND35 } from "../module/helpers/config.mjs";
import { raceChoiceMatchesSearch } from "../module/helpers/compendium-races.mjs";
import {
  detectSpellTouchAttack,
  parseSpellRangeFt,
  spellSummarySnippet,
} from "../module/helpers/spell-range.mjs";

test("parseSpellRangeFt resolves standard 3.5e range bands and explicit distances", () => {
  assert.deepEqual(parseSpellRangeFt("Personal", 5), { kind: "personal", feet: 0, label: "Personal" });
  assert.deepEqual(parseSpellRangeFt("Touch", 5), { kind: "touch", feet: null, label: "Touch" });
  assert.equal(parseSpellRangeFt("Close (25 ft. + 5 ft./2 levels)", 1).feet, 25);
  assert.equal(parseSpellRangeFt("Close (25 ft. + 5 ft./2 levels)", 6).feet, 40);
  assert.equal(parseSpellRangeFt("Medium (100 ft. + 10 ft./level)", 5).feet, 150);
  assert.equal(parseSpellRangeFt("Long (400 ft. + 40 ft./level)", 10).feet, 800);
  assert.equal(parseSpellRangeFt("60 ft.", 3).feet, 60);
  assert.equal(parseSpellRangeFt("1,000 feet", 3).feet, 1000);
  assert.equal(parseSpellRangeFt("Unlimited", 3).feet, Infinity);
  assert.equal(parseSpellRangeFt("", 3).kind, "unknown");
});

test("detectSpellTouchAttack distinguishes ranged, melee, and none", () => {
  assert.equal(detectSpellTouchAttack("<p>You must succeed on a ranged touch attack to hit.</p>"), "ranged");
  assert.equal(detectSpellTouchAttack("Your successful melee touch attack deals 1d6/level electricity damage."), "melee");
  assert.equal(detectSpellTouchAttack("A glowing bead streaks from your pointing finger."), null);
});

test("spellSummarySnippet strips HTML and truncates cleanly", () => {
  assert.equal(spellSummarySnippet("<p>Hello   <strong>world</strong>!</p>", 50), "Hello world!");
  assert.equal(spellSummarySnippet("abcdefghij", 6), "abcde…");
});

test("CTSDND35.races includes standard and non-standard races with valid metadata", () => {
  const entries = Object.entries(CTSDND35.races);
  const standard = entries.filter(([, r]) => r.category === "standard");
  const nonStandard = entries.filter(([, r]) => r.category === "nonstandard");

  assert.equal(standard.length, 7);
  assert.ok(nonStandard.length >= 10, `Expected SRD non-standard races, got ${nonStandard.length}`);
  assert.equal(CTSDND35.races.custom, undefined, "custom must not live inside CTSDND35.races");
  assert.equal(CTSDND35.races.kobold?.label, "Kobold");
  assert.equal(CTSDND35.races.elan?.label, "Elan");
  assert.equal(CTSDND35.races.spellscale, undefined);
  assert.equal(CTSDND35.races.draconianBaaz, undefined);
  assert.equal(CTSDND35.races.warforged, undefined);
  assert.equal(CTSDND35.races.githyanki, undefined);

  const validSizes = new Set(Object.keys(CTSDND35.sizes));
  const validAbilities = new Set(Object.keys(CTSDND35.abilities));

  for (const [key, race] of entries) {
    assert.ok(race.label && typeof race.label === "string", `${key} missing label`);
    assert.ok(validSizes.has(race.size), `${key} invalid size: ${race.size}`);
    assert.ok(Number.isFinite(race.speed) && race.speed >= 5, `${key} invalid speed: ${race.speed}`);
    assert.ok(Number.isFinite(race.la) && race.la >= 0, `${key} invalid LA: ${race.la}`);
    assert.ok(race.abilities && typeof race.abilities === "object", `${key} missing abilities`);
    for (const [ab, mod] of Object.entries(race.abilities)) {
      assert.ok(validAbilities.has(ab), `${key} invalid ability key: ${ab}`);
      assert.ok(Number.isInteger(mod), `${key} non-integer ability mod for ${ab}: ${mod}`);
    }
  }
});

test("raceChoiceMatchesSearch filters wizard race rows by label, source, and tag", () => {
  const halfGiant = { key: "halfGiant", label: "Half-Giant", tag: "LA +1", source: "XPH" };
  assert.equal(raceChoiceMatchesSearch(halfGiant, ""), true);
  assert.equal(raceChoiceMatchesSearch(halfGiant, "giant"), true);
  assert.equal(raceChoiceMatchesSearch(halfGiant, "xph"), true);
  assert.equal(raceChoiceMatchesSearch(halfGiant, "la +1"), true);
  assert.equal(raceChoiceMatchesSearch(halfGiant, "elf"), false);
});
