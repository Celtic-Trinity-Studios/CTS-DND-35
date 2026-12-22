/**
 * Parse and present the CTS 3.5e SRD release changelog.
 * CHANGELOG.md is the source of truth for GitHub Releases and the in-game Update Log.
 */

const RELEASE_HEADING =
  /^##\s+\[?v?(\d+\.\d+\.\d+)\]?(?:\s+[—–-]\s+(\d{4}-\d{2}-\d{2}))?\s*$/;
const BULLET = /^\s*[-*]\s+(.+)$/;
const CATEGORY = /^###\s+(.+)$/;

export const CHANGELOG_GITHUB_URL =
  "https://github.com/Celtic-Trinity-Studios/CTS-DND-35/blob/main/CHANGELOG.md";
export const RELEASES_GITHUB_URL =
  "https://github.com/Celtic-Trinity-Studios/CTS-DND-35/releases";
export const CHANGELOG_NON_SRD_DISCLAIMER =
  "Disclaimer: This system ships 3.5e SRD content. When the update log names a non-SRD race, feat, class, spell, or other option, that note is about functionality being fixed so the option works after you add the information yourself through the importer.";

/**
 * Turn a git commit subject into a short player-facing note.
 * @param {string} subject
 * @returns {string}
 */
export function cleanReleaseNote(subject) {
  let text = String(subject ?? "").trim();
  if (!text) return "";

  text = text.replace(/^(feat|fix|chore|docs|refactor|test|style|perf)(\([^)]+\))?:\s*/i, "");
  text = text.replace(/^Release v?\d+\.\d+\.\d+:\s*/i, "");
  text = text.replace(/\s*\(v?\d+\.\d+\.\d+\)\.?\s*$/i, "");
  text = text.replace(/\.+$/, "").trim();
  if (!text) return String(subject ?? "").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * @param {string} markdown
 * @returns {{ version: string, date: string, items: string[] }[]}
 */
export function parseChangelog(markdown) {
  const lines = String(markdown ?? "").replace(/^\uFEFF/, "").split(/\r?\n/);
  /** @type {{ version: string, date: string, items: string[] }[]} */
  const releases = [];
  let current = null;
  let category = "";

  for (const line of lines) {
    const heading = line.match(RELEASE_HEADING);
    if (heading) {
      current = { version: heading[1], date: heading[2] || "", items: [] };
      releases.push(current);
      category = "";
      continue;
    }
    if (!current) continue;

    const categoryMatch = line.match(CATEGORY);
    if (categoryMatch) {
      category = categoryMatch[1].trim();
      continue;
    }

    const bullet = line.match(BULLET);
    if (!bullet) continue;
    const item = bullet[1].trim();
    current.items.push(category ? `${category}: ${item}` : item);
  }

  return releases;
}

/**
 * @param {{ version: string, date?: string, items?: string[] }[]} releases
 * @param {string} query
 */
export function filterChangelogReleases(releases, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return releases ?? [];
  return (releases ?? []).filter((release) => {
    if (String(release.version ?? "").toLowerCase().includes(q)) return true;
    if (String(release.date ?? "").toLowerCase().includes(q)) return true;
    return (release.items ?? []).some((item) => String(item).toLowerCase().includes(q));
  });
}

/**
 * Extract GitHub Release notes for one version from CHANGELOG.md.
 * @param {string} markdown
 * @param {string} version
 * @returns {string}
 */
export function extractChangelogNotes(markdown, version) {
  const wanted = String(version ?? "").replace(/^v/i, "").trim();
  const releases = parseChangelog(markdown);
  const release = releases.find((entry) => entry.version === wanted);
  if (!release) return "";

  const lines = [];
  if (release.date) lines.push(`Released ${release.date}`, "");
  if (release.items.length) {
    for (const item of release.items) lines.push(`- ${item}`);
  } else {
    lines.push(`- CTS 3.5e SRD ${release.version}`);
  }
  lines.push("", CHANGELOG_NON_SRD_DISCLAIMER, "", `Full update log: ${CHANGELOG_GITHUB_URL}`);
  return `${lines.join("\n")}\n`;
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function compareVersions(a, b) {
  const left = String(a ?? "").replace(/^v/i, "").split(".").map((n) => Number(n) || 0);
  const right = String(b ?? "").replace(/^v/i, "").split(".").map((n) => Number(n) || 0);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff;
  }
  return 0;
}
