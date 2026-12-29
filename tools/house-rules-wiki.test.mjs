import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_HOUSE_RULES,
  HOUSE_RULE_PRESETS,
  RAW_D35_RULES,
} from "../module/helpers/house-rules.mjs";
import {
  HOUSE_RULE_WIKI_CATEGORIES,
  HOUSE_RULE_WIKI_ENTRIES,
  buildCombinedXpTable,
  buildCrXpComparisonTable,
  buildHouseRulesWikiData,
  detectMatchingPreset,
  filterHouseRulesWikiEntries,
  formatHouseRuleValue,
  inlineTextToHtml,
  renderHouseRulesWikiMarkdown,
} from "../module/helpers/house-rules-wiki.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// --- 1:1 coverage with DEFAULT_HOUSE_RULES ---
{
  const ruleKeys = Object.keys(DEFAULT_HOUSE_RULES).sort();
  const wikiKeys = HOUSE_RULE_WIKI_ENTRIES.map((e) => e.key);
  const uniqueWikiKeys = new Set(wikiKeys);
  assert.equal(wikiKeys.length, uniqueWikiKeys.size, "Wiki entries must not contain duplicate keys");
  assert.deepEqual(
    [...uniqueWikiKeys].sort(),
    ruleKeys,
    "Every key in DEFAULT_HOUSE_RULES must have a matching wiki entry (and no orphan entries)",
  );
}

// --- Category & related links validity ---
{
  const validCategories = new Set(HOUSE_RULE_WIKI_CATEGORIES.map((c) => c.id));
  const validKeys = new Set(HOUSE_RULE_WIKI_ENTRIES.map((e) => e.key));
  for (const entry of HOUSE_RULE_WIKI_ENTRIES) {
    assert.ok(validCategories.has(entry.category), `Invalid category "${entry.category}" on ${entry.key}`);
    assert.ok(entry.title && entry.title.trim(), `Missing title on ${entry.key}`);
    assert.ok(entry.summary && entry.summary.trim(), `Missing summary on ${entry.key}`);
    assert.ok(entry.details && entry.details.trim(), `Missing details on ${entry.key}`);
    assert.ok(entry.raw && entry.raw.trim(), `Missing raw text on ${entry.key}`);
    for (const rel of entry.related || []) {
      assert.ok(validKeys.has(rel), `Broken related key "${rel}" on ${entry.key}`);
      assert.notEqual(rel, entry.key, `Self-referencing related key on ${entry.key}`);
    }
    // Formatting should never return empty for RAW or default values
    assert.ok(formatHouseRuleValue(entry, RAW_D35_RULES[entry.key]).length > 0);
    assert.ok(formatHouseRuleValue(entry, DEFAULT_HOUSE_RULES[entry.key]).length > 0);
  }
}

// --- Preset detection & value formatting ---
assert.equal(detectMatchingPreset(RAW_D35_RULES), "raw");
assert.equal(detectMatchingPreset(DEFAULT_HOUSE_RULES), "cts");
assert.equal(detectMatchingPreset(HOUSE_RULE_PRESETS.modern.values), "modern");
assert.equal(detectMatchingPreset({ ...RAW_D35_RULES, flankingBonus: 4 }), null);

assert.equal(formatHouseRuleValue("classUnlockXpBase", 0), "0 (Disabled)");
assert.equal(formatHouseRuleValue("classUnlockXpBase", 500), "500 XP base");
assert.equal(formatHouseRuleValue("itemWeightPercent", 100), "100% (RAW)");
assert.equal(formatHouseRuleValue("itemWeightPercent", 50), "50% of listed weight");
assert.equal(formatHouseRuleValue("itemWeightPercent", 0), "0% (weightless for load)");
assert.equal(formatHouseRuleValue("nat20AutoCrit", true), "Enabled");
assert.equal(formatHouseRuleValue("nat20AutoCrit", false), "Disabled");

// --- HTML escaping & inline formatting ---
{
  const html = inlineTextToHtml("Use `1d8` for **bold** & *italic* <script>");
  assert.equal(html, "Use <code>1d8</code> for <strong>bold</strong> &amp; <em>italic</em> &lt;script&gt;");
}

// --- View model & filtering ---
{
  const data = buildHouseRulesWikiData({ ...RAW_D35_RULES, flankingBonus: 4, critDamageMode: "maxBase" }, { isGM: true });
  assert.equal(data.activeCount, 2);
  assert.equal(data.totalCount, HOUSE_RULE_WIKI_ENTRIES.length);
  assert.equal(data.activePresetId, null);
  assert.equal(data.activePresetLabel, "Custom");

  const activeOnly = filterHouseRulesWikiEntries(data, { activeOnly: true });
  assert.deepEqual(activeOnly.sort(), ["critDamageMode", "flankingBonus"]);

  const perkins = filterHouseRulesWikiEntries(data, { query: "perkins" });
  assert.deepEqual(perkins, ["critDamageMode"]);

  const combatOnly = filterHouseRulesWikiEntries(data, { category: "combat" });
  assert.ok(combatOnly.includes("flankingBonus"));
  assert.ok(!combatOnly.includes("critDamageMode"));

  const multiToken = filterHouseRulesWikiEntries(data, { query: "trainer apprentice" });
  assert.deepEqual(multiToken, ["requireTrainerForNewClass"]);
}

// --- Reference tables ---
{
  const xpRows = buildCombinedXpTable(1);
  assert.equal(xpRows.length, 20);
  assert.equal(xpRows[0].d35, "0");
  assert.equal(xpRows[1].d35, "1,000");
  assert.equal(xpRows[1].pf1Medium, "2,000");

  const crRows = buildCrXpComparisonTable();
  assert.ok(crRows.length >= 20);
  const cr1 = crRows.find((r) => r.cr === "1");
  assert.equal(cr1?.pf1, 400);
}

// --- Generated docs/HOUSE-RULES.md must stay in sync ---
{
  const docPath = path.join(rootDir, "docs", "HOUSE-RULES.md");
  assert.ok(fs.existsSync(docPath), "docs/HOUSE-RULES.md must exist");
  const disk = fs.readFileSync(docPath, "utf8");
  const generated = renderHouseRulesWikiMarkdown();
  assert.equal(disk, generated, "docs/HOUSE-RULES.md is out of date; run node tools/generate-house-rules-wiki.mjs");
}

console.log(`house-rules-wiki.test.mjs passed (${HOUSE_RULE_WIKI_ENTRIES.length} rules verified).`);
