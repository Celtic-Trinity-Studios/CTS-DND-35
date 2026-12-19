/**
 * Write GitHub Release notes for one version from CHANGELOG.md.
 *
 *   node tools/extract-changelog-notes.mjs 0.14.92
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractChangelogNotes } from "../module/helpers/changelog.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const version = String(process.argv[2] ?? "").replace(/^v/i, "").trim();

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Usage: node tools/extract-changelog-notes.mjs <version>");
  process.exit(1);
}

const changelogPath = path.join(rootDir, "CHANGELOG.md");
if (!fs.existsSync(changelogPath)) {
  console.error("CHANGELOG.md is missing.");
  process.exit(1);
}

const notes = extractChangelogNotes(fs.readFileSync(changelogPath, "utf8"), version);
if (!notes.trim()) {
  console.error(`CHANGELOG.md has no section for ${version}. Add it before tagging.`);
  process.exit(1);
}

const outPath = path.join(rootDir, "release-notes.md");
fs.writeFileSync(outPath, notes, "utf8");
console.log(`Wrote ${outPath} for ${version}.`);
