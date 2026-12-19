/**
 * Rebuild CHANGELOG.md from git tags and commit subjects.
 * Use this only to reconstruct historical notes. After that, edit CHANGELOG.md by hand.
 *
 *   node tools/generate-changelog-from-tags.mjs
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanReleaseNote } from "../module/helpers/changelog.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const outPath = path.join(rootDir, "CHANGELOG.md");
const force = process.argv.includes("--force");

if (fs.existsSync(outPath) && !force) {
  console.error("CHANGELOG.md already exists. Edit it by hand, or rerun with --force to rebuild from tags.");
  process.exit(1);
}

function git(args) {
  return execFileSync("git", args, { cwd: rootDir, encoding: "utf8" }).trim();
}

function listTags() {
  const raw = git(["tag", "--sort=v:refname"]);
  return raw
    .split(/\r?\n/)
    .map((tag) => tag.trim())
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag));
}

function commitsForTag(tag, previousTag) {
  const range = previousTag ? `${previousTag}..${tag}` : tag;
  const raw = git(["log", "--reverse", "--pretty=format:%s", range]);
  return raw
    .split(/\r?\n/)
    .map((line) => cleanReleaseNote(line))
    .filter(Boolean);
}

function tagDate(tag) {
  return git(["log", "-1", "--pretty=format:%cs", tag]);
}

const tags = listTags();
if (!tags.length) {
  console.error("No version tags found.");
  process.exit(1);
}

const sections = [];
for (let i = tags.length - 1; i >= 0; i -= 1) {
  const tag = tags[i];
  const previous = i > 0 ? tags[i - 1] : "";
  const version = tag.replace(/^v/, "");
  const date = tagDate(tag);
  const notes = commitsForTag(tag, previous);
  const uniqueNotes = [...new Set(notes)];
  sections.push(`## [${version}] — ${date}`, "");
  if (uniqueNotes.length) {
    for (const note of uniqueNotes) sections.push(`- ${note}`);
  } else {
    sections.push(`- CTS 3.5e SRD ${version}`);
  }
  sections.push("");
}

const markdown = [
  "# Changelog",
  "",
  "Player-facing notes for each CTS 3.5e SRD release. Newest versions are first.",
  "",
  "GitHub Releases, Foundry's changelog link, and the in-game Update Log all use this file.",
  "When shipping a new version, add a section at the top before tagging.",
  "",
  ...sections,
].join("\n");

fs.writeFileSync(outPath, markdown, "utf8");
console.log(`Wrote ${outPath} (${tags.length} releases).`);
