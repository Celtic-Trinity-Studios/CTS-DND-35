import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHANGELOG_NON_SRD_DISCLAIMER,
  cleanReleaseNote,
  compareVersions,
  extractChangelogNotes,
  filterChangelogReleases,
  parseChangelog,
} from "../module/helpers/changelog.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

assert.equal(
  cleanReleaseNote("Choose infusion gear and store effects on item statuses (v0.14.91)."),
  "Choose infusion gear and store effects on item statuses",
);
assert.equal(
  cleanReleaseNote("feat: Full character sheet with skills, CSS fixes, and skill rolls"),
  "Full character sheet with skills, CSS fixes, and skill rolls",
);
assert.equal(
  cleanReleaseNote("fix(sheet): remove all inline Add Item buttons; drag-drop only (v0.4.50)"),
  "Remove all inline Add Item buttons; drag-drop only",
);
assert.equal(
  cleanReleaseNote("Release v0.6.0: AI usage disclosure, character/level-up wizard and sheet updates"),
  "AI usage disclosure, character/level-up wizard and sheet updates",
);

const sample = `# Changelog

## [0.14.92] — 2026-12-19

- Add a searchable update log for each release

## [0.14.91] — 2026-12-19

- Choose infusion gear and store effects on item statuses
`;

const parsed = parseChangelog(sample);
assert.equal(parsed.length, 2);
assert.equal(parsed[0].version, "0.14.92");
assert.equal(parsed[0].date, "2026-12-19");
assert.deepEqual(parsed[0].items, ["Add a searchable update log for each release"]);
assert.equal(filterChangelogReleases(parsed, "infusion").length, 1);
assert.equal(filterChangelogReleases(parsed, "0.14.92")[0].version, "0.14.92");
assert.equal(compareVersions("0.14.92", "0.14.91") > 0, true);

const notes = extractChangelogNotes(sample, "0.14.92");
assert.match(notes, /Add a searchable update log for each release/);
assert.match(notes, /CHANGELOG\.md/);
assert.match(notes, /non-SRD/);
assert.ok(notes.includes(CHANGELOG_NON_SRD_DISCLAIMER));
assert.equal(extractChangelogNotes(sample, "9.9.9"), "");

const changelogPath = path.join(rootDir, "CHANGELOG.md");
const systemPath = path.join(rootDir, "system.json");
assert.ok(fs.existsSync(changelogPath), "CHANGELOG.md must exist");

const disk = fs.readFileSync(changelogPath, "utf8");
assert.ok(
  disk.includes(CHANGELOG_NON_SRD_DISCLAIMER.replace(/^Disclaimer:\s*/, "")),
  "CHANGELOG.md must include the non-SRD importer disclaimer",
);
const releases = parseChangelog(disk);
assert.ok(releases.length >= 250, "CHANGELOG.md should include the historical releases");

const versions = releases.map((entry) => entry.version);
assert.equal(new Set(versions).size, versions.length, "CHANGELOG.md versions must be unique");
for (let i = 1; i < versions.length; i += 1) {
  assert.ok(
    compareVersions(versions[i - 1], versions[i]) > 0,
    `CHANGELOG.md must stay newest-first (${versions[i - 1]} before ${versions[i]})`,
  );
}

const system = JSON.parse(fs.readFileSync(systemPath, "utf8"));
assert.equal(
  releases[0].version,
  system.version,
  `CHANGELOG.md must start with the current system.json version (${system.version})`,
);
assert.ok(
  extractChangelogNotes(disk, system.version).trim(),
  "Current version must have extractable release notes",
);
assert.equal(
  system.changelog,
  "https://github.com/Celtic-Trinity-Studios/CTS-DND-35/blob/main/CHANGELOG.md",
);

console.log(`changelog.test.mjs: ${releases.length} releases checked.`);
