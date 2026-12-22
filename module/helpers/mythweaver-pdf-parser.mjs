/**
 * Pure parser and actor-mapping helpers for MythWeaver 3.5e character sheet PDFs
 * (exported via browser Print -> Save as PDF from app.mythweaver.co).
 *
 * Kept free of Foundry runtime globals so it can be unit-tested directly with Node.
 */

import { CTSDND35 } from "./config.mjs";
import { characterSkillCatalog } from "./imported-skills.mjs";
import { isSpecialtyParentKey, uniqueSpecialtyKey } from "./skill-specialties.mjs";

const ABILITY_PAIRS = [
  ["str", "STR", "STRENGTH"],
  ["dex", "DEX", "DEXTERITY"],
  ["con", "CON", "CONSTITUTION"],
  ["int", "INT", "INTELLIGENCE"],
  ["wis", "WIS", "WISDOM"],
  ["cha", "CHA", "CHARISMA"],
];

const ABILITY_ABBR_SET = new Set(["STR", "DEX", "CON", "INT", "WIS", "CHA"]);

const SECTION_HEADERS = new Map([
  ["FEATS", "feats"],
  ["RACIAL TRAITS", "racialTraits"],
  ["CLASS FEATURES", "classFeatures"],
  ["SPECIAL ABILITIES", "classFeatures"],
  ["SPELLS", "spells"],
  ["PSIONICS", "spells"],
  ["POWERS", "spells"],
  ["EQUIPMENT", "equipment"],
  ["INVENTORY", "equipment"],
  ["GEAR", "equipment"],
  ["WEAPONS", "weapons"],
  ["ARMOR", "armor"],
  ["FLAWS", "flaws"],
  ["NOTES", "notes"],
  ["BIOGRAPHY", "biography"],
  ["BACKGROUND", "biography"],
]);

const SIZE_WORD_TO_KEY = {
  fine: "fine",
  diminutive: "dim",
  tiny: "tiny",
  small: "sm",
  medium: "med",
  large: "lg",
  huge: "huge",
  gargantuan: "grg",
  colossal: "col",
};

const KNOWN_SKILL_ALIASES = {
  "knowledge (architecture and engineering)": "ken",
  "knowledge (architecture & engineering)": "ken",
  "knowledge (nobility and royalty)": "kno",
  "knowledge (nobility & royalty)": "kno",
  "knowledge (planes)": "kpl",
  "knowledge (the planes)": "kpl",
  "knowledge (arcana)": "kar",
  "knowledge (dungeoneering)": "kdu",
  "knowledge (engineering)": "ken",
  "knowledge (geography)": "kge",
  "knowledge (history)": "khi",
  "knowledge (local)": "klo",
  "knowledge (nature)": "kna",
  "knowledge (nobility)": "kno",
  "knowledge (religion)": "kre",
  "use rope": "uro",
  "use magic device": "umd",
  "sleight of hand": "soh",
  "sense motive": "sen",
  "open lock": "opn",
  "move silently": "mov",
  "handle animal": "han",
  "gather information": "gai",
  "escape artist": "esc",
  "disable device": "dsb",
  "decipher script": "dcp",
};

function cleanSpaces(str) {
  return String(str ?? "").replace(/\s+/g, " ").trim();
}

function normalizeMinus(str) {
  return String(str ?? "").replace(/[−–—]/g, "-");
}

function parseSignedInt(str) {
  const m = normalizeMinus(str).match(/[+-]?\d+/);
  return m ? parseInt(m[0], 10) : null;
}

function parseNumber(str) {
  const m = normalizeMinus(str).match(/[+-]?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

function titleCaseName(str) {
  const raw = cleanSpaces(str);
  if (!raw) return "";
  if (raw !== raw.toUpperCase()) return raw;
  return raw
    .toLowerCase()
    .replace(/\b([a-z])/g, (m, ch) => ch.toUpperCase());
}

function isBrowserHeaderOrFooter(item, pageHeight) {
  const s = cleanSpaces(item.str);
  if (!s) return true;
  if (item.y > pageHeight - 28) {
    if (/^\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}/.test(s)) return true;
    if (/^Sheet\s*[·•|].*[·•|]\s*MythWeaver$/i.test(s)) return true;
    if (item.height <= 8.5 && /MythWeaver/i.test(s)) return true;
  }
  if (item.y < 26) {
    if (/^https?:\/\//i.test(s)) return true;
    if (/^\d+\s*\/\s*\d+$/.test(s)) return true;
  }
  return false;
}

function groupIntoLines(items, yTolerance = 3.0) {
  if (!items.length) return [];
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });
  const lines = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= yTolerance) {
      last.items.push(it);
    } else {
      lines.push({ y: it.y, items: [it] });
    }
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.x = line.items[0].x;
    line.y = line.items.reduce((sum, it) => sum + it.y, 0) / line.items.length;
    line.height = Math.max(...line.items.map((it) => it.height || 0));
    line.fontName = line.items[0].fontName || "";
    line.text = cleanSpaces(line.items.map((it) => it.str).join(" "));
  }
  return lines;
}

/**
 * Resolve the largest embedded portrait image on a pdf.js page (typically page 1).
 * Returns `{ width, height, kind, data, bitmap }` or `null` when none is found.
 * @param {object} page
 * @param {object} pdfjsLib
 * @returns {Promise<object|null>}
 */
export async function extractPortraitFromPdfPage(page, pdfjsLib) {
  const OPS = pdfjsLib?.OPS || {};
  const imageOps = new Set(
    [
      OPS.paintImageXObject,
      OPS.paintInlineImageXObject,
      OPS.paintImageXObjectRepeat,
      OPS.paintJpegXObject,
    ].filter((v) => v != null)
  );
  if (!imageOps.size || typeof page?.getOperatorList !== "function") return null;

  let opList;
  try {
    opList = await page.getOperatorList();
  } catch {
    return null;
  }

  const seenNames = new Set();
  const candidates = [];

  const getObjSafe = (store, name) =>
    new Promise((resolve) => {
      if (!store || typeof store.get !== "function") return resolve(null);
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, 2500);
      try {
        store.get(name, (obj) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(obj || null);
          }
        });
      } catch {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      }
    });

  for (let i = 0; i < (opList?.fnArray?.length || 0); i++) {
    const fn = opList.fnArray[i];
    if (!imageOps.has(fn)) continue;
    const args = opList.argsArray[i] || [];
    let obj = null;

    if (fn === OPS.paintInlineImageXObject) {
      obj = args[0] || null;
    } else {
      const name = args[0];
      if (!name || typeof name !== "string" || seenNames.has(name)) continue;
      seenNames.add(name);
      obj = await getObjSafe(page.objs, name);
      if (!obj && page.commonObjs) obj = await getObjSafe(page.commonObjs, name);
    }

    if (!obj) continue;
    const width = Number(obj.width) || Number(obj.bitmap?.width) || 0;
    const height = Number(obj.height) || Number(obj.bitmap?.height) || 0;
    if (width < 48 || height < 48) continue;
    if (!obj.data && !obj.bitmap) continue;

    // Prefer square-ish / portrait images over ultra-wide decorative banners
    const aspect = Math.max(width / height, height / width);
    if (aspect > 4) continue;

    candidates.push({
      width,
      height,
      kind: obj.kind ?? null,
      data: obj.data ?? null,
      bitmap: obj.bitmap ?? null,
      area: width * height,
    });
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => b.area - a.area);
  const best = candidates[0];
  return {
    width: best.width,
    height: best.height,
    kind: best.kind,
    data: best.data,
    bitmap: best.bitmap,
  };
}

/**
 * Extract positioned text items and metadata from a PDF buffer using pdf.js.
 * @param {ArrayBuffer|Uint8Array} buffer
 * @param {object} pdfjsLib
 * @param {object} [options]
 * @param {boolean} [options.includePortrait=false]  Also extract the primary portrait image from page 1.
 * @returns {Promise<{ pages: Array, metadata: object, portrait: object|null }>}
 */
export async function extractPdfPagesFromBuffer(buffer, pdfjsLib, { includePortrait = false } = {}) {
  const data = ArrayBuffer.isView(buffer)
    ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    : new Uint8Array(buffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  let info = {};
  try {
    const meta = await pdf.getMetadata();
    info = meta?.info || {};
  } catch {
    info = {};
  }
  const pages = [];
  let portrait = null;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = [];
    for (const raw of tc.items || []) {
      if (typeof raw?.str !== "string") continue;
      if (!raw.str.trim()) continue;
      const tr = raw.transform || [1, 0, 0, 1, 0, 0];
      items.push({
        str: raw.str,
        x: tr[4],
        y: tr[5],
        width: raw.width || 0,
        height: Math.abs(tr[3]) || Math.abs(raw.height) || 0,
        fontName: raw.fontName || "",
      });
    }
    pages.push({ pageNumber: p, width: vp.width, height: vp.height, items });
    if (includePortrait && p === 1 && !portrait) {
      portrait = await extractPortraitFromPdfPage(page, pdfjsLib);
    }
  }
  return {
    pages,
    metadata: {
      title: String(info.Title || "").trim(),
      producer: String(info.Producer || "").trim(),
      creator: String(info.Creator || "").trim(),
    },
    portrait,
  };
}

/**
 * Resolve a MythWeaver skill name string into a CTS 3.5e skill key.
 * @param {string} rawName
 * @param {object} [skillsConfig]
 * @returns {{ key: string|null, subskill: string|null, isBareKnowledge: boolean }}
 */
export function resolveSkillKey(rawName, skillsConfig = characterSkillCatalog()) {
  const cleaned = cleanSpaces(rawName).replace(/^[★☆*•]+\s*/, "").trim();
  const lower = cleaned.toLowerCase();
  if (!lower) return { key: null, subskill: null, isBareKnowledge: false };

  if (lower === "knowledge") {
    return { key: null, subskill: null, isBareKnowledge: true };
  }

  // Normalize "Knowledge: Arcana" -> "Knowledge (Arcana)"
  const colonMatch = lower.match(/^(knowledge|craft|perform|profession)\s*[:\-–]\s*(.+)$/);
  const normalized = colonMatch ? `${colonMatch[1]} (${colonMatch[2].trim()})` : lower;

  if (Object.hasOwn(KNOWN_SKILL_ALIASES, normalized)) {
    return { key: KNOWN_SKILL_ALIASES[normalized], subskill: null, isBareKnowledge: false };
  }

  for (const [key, def] of Object.entries(skillsConfig)) {
    if (def.label.toLowerCase() === normalized) {
      return { key, subskill: null, isBareKnowledge: false };
    }
  }

  // Handle Craft (...), Perform (...), Profession (...)
  const parenMatch = cleaned.match(/^(Craft|Perform|Profession)\s*\(([^)]+)\)$/i);
  if (parenMatch) {
    const base = parenMatch[1].toLowerCase();
    const sub = cleanSpaces(parenMatch[2]);
    if (base === "craft") return { key: "crf", subskill: sub, isBareKnowledge: false };
    if (base === "perform") return { key: "prf", subskill: sub, isBareKnowledge: false };
    if (base === "profession") return { key: "pro", subskill: sub, isBareKnowledge: false };
  }

  // Fuzzy Knowledge (foo)
  const knowMatch = normalized.match(/^knowledge\s*\(([^)]+)\)$/);
  if (knowMatch) {
    const topic = knowMatch[1].trim();
    for (const [key, def] of Object.entries(skillsConfig)) {
      if (!key.startsWith("k")) continue;
      const lbl = def.label.toLowerCase();
      if (lbl.includes(topic) || topic.includes(lbl.replace(/^knowledge\s*\(|\)$/g, ""))) {
        return { key, subskill: null, isBareKnowledge: false };
      }
    }
  }

  return { key: null, subskill: null, isBareKnowledge: false };
}

/**
 * Parse a MythWeaver subline such as:
 *   "Dwarf · Fighter · Level 8"
 *   "Human · Fighter 4 / Rogue 2 · Level 6"
 *   "Elf · Wizard 5"
 */
export function parseSubline(subline) {
  const parts = cleanSpaces(subline)
    .split(/\s*[·•|]\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  let race = "";
  let totalLevel = null;
  const classes = [];
  const remaining = [];

  for (const part of parts) {
    const lvlMatch = part.match(/^(?:Level|Lvl\.?)\s*(\d+)$/i);
    if (lvlMatch) {
      totalLevel = parseInt(lvlMatch[1], 10);
      continue;
    }
    remaining.push(part);
  }

  let classChunk = "";
  if (remaining.length >= 2) {
    race = remaining[0];
    classChunk = remaining.slice(1).join(" / ");
  } else if (remaining.length === 1) {
    if (/\d/.test(remaining[0])) {
      classChunk = remaining[0];
    } else {
      race = remaining[0];
    }
  }

  if (classChunk) {
    const classParts = classChunk
      .split(/\s*(?:\/|,|&|\+)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const cp of classParts) {
      const m = cp.match(/^(.+?)\s+(?:Level\s+|Lvl\.?\s*)?(\d+)$/i);
      if (m) {
        classes.push({ name: cleanSpaces(m[1]), level: parseInt(m[2], 10) });
      } else {
        classes.push({ name: cleanSpaces(cp), level: null });
      }
    }
  }

  if (classes.length === 1 && classes[0].level == null && totalLevel != null) {
    classes[0].level = totalLevel;
  } else if (classes.length > 1) {
    const assigned = classes.reduce((sum, c) => sum + (c.level || 0), 0);
    const missing = classes.filter((c) => c.level == null);
    if (missing.length === 1 && totalLevel != null && totalLevel > assigned) {
      missing[0].level = totalLevel - assigned;
    }
  }

  if (totalLevel == null && classes.length > 0) {
    const sum = classes.reduce((s, c) => s + (c.level || 0), 0);
    if (sum > 0) totalLevel = sum;
  }

  return { race, classes, totalLevel };
}

function findValueInRowBoxes(items, rowLabels, pageWidth, maxDrop = 40) {
  const sorted = [...rowLabels].sort((a, b) => a.x - b.x);
  const results = new Map();
  for (let i = 0; i < sorted.length; i++) {
    const lbl = sorted[i];
    const minX = lbl.x - 10;
    const maxX = i + 1 < sorted.length ? sorted[i + 1].x - 10 : pageWidth;
    const candidates = items.filter((it) => {
      if (it === lbl) return false;
      const dy = lbl.y - it.y;
      if (dy <= 2 || dy > maxDrop) return false;
      if (it.x < minX || it.x > maxX) return false;
      return /\d/.test(it.str);
    });
    candidates.sort((a, b) => {
      // Prefer larger font, then closer vertically
      if (Math.abs((b.height || 0) - (a.height || 0)) > 2) return (b.height || 0) - (a.height || 0);
      return (lbl.y - a.y) - (lbl.y - b.y);
    });
    if (candidates.length) {
      results.set(cleanSpaces(lbl.str).toUpperCase(), candidates[0]);
    }
  }
  return results;
}

function parseEntryStream(columnLines) {
  if (!columnLines.length) return {};

  // Estimate body font height using the mode/lower cluster of non-header lines
  const heights = columnLines
    .filter((l) => !SECTION_HEADERS.has(l.text.toUpperCase()))
    .map((l) => Math.round(l.height * 10) / 10)
    .filter((h) => h > 0);

  let bodyH = 9.0;
  if (heights.length) {
    const counts = new Map();
    for (const h of heights) counts.set(h, (counts.get(h) || 0) + 1);
    const distinct = [...counts.keys()].sort((a, b) => a - b);
    // The smallest frequent height is the body font; if only one height exists, treat as body
    bodyH = distinct[0];
  }
  const titleThreshold = bodyH + 0.35;

  const sections = {};
  let currentSection = null;
  let currentEntry = null;
  let prevLine = null;
  let prevWasTitle = false;

  const flush = () => {
    if (!currentSection || !currentEntry) return;
    const titleRaw = cleanSpaces(currentEntry.titleLines.join(" "));
    const bodyRaw = cleanSpaces(currentEntry.bodyLines.join(" "));
    if (!titleRaw && !bodyRaw) return;
    sections[currentSection] ??= [];
    sections[currentSection].push({
      name: titleRaw,
      description: bodyRaw,
    });
    currentEntry = null;
  };

  for (const line of columnLines) {
    const upper = line.text.toUpperCase();
    if (SECTION_HEADERS.has(upper) && line.height <= bodyH + 1.5) {
      flush();
      currentSection = SECTION_HEADERS.get(upper);
      prevLine = line;
      prevWasTitle = false;
      continue;
    }
    if (!currentSection) continue;

    const isTitle = line.height >= titleThreshold;
    const samePage = prevLine && prevLine.pageNumber === line.pageNumber;
    const dy = samePage ? prevLine.y - line.y : Infinity;

    if (isTitle) {
      // Continuation of a wrapped bold title / single-paragraph bold trait
      if (
        currentEntry &&
        prevWasTitle &&
        currentEntry.bodyLines.length === 0 &&
        samePage &&
        dy > 0 &&
        dy <= line.height * 1.85
      ) {
        currentEntry.titleLines.push(line.text);
      } else {
        flush();
        currentEntry = { titleLines: [line.text], bodyLines: [] };
      }
      prevWasTitle = true;
    } else {
      if (!currentEntry) {
        currentEntry = { titleLines: [], bodyLines: [line.text] };
      } else {
        currentEntry.bodyLines.push(line.text);
      }
      prevWasTitle = false;
    }
    prevLine = line;
  }
  flush();

  return sections;
}

function finalizeRacialTraits(rawTraits) {
  const details = {
    size: null,
    senses: {},
    languages: "",
    favoredClass: "",
  };
  const features = [];

  for (const entry of rawTraits || []) {
    let name = cleanSpaces(entry.name);
    let description = cleanSpaces(entry.description);
    const combined = cleanSpaces([name, description].filter(Boolean).join(" "));
    const lowerName = name.toLowerCase();

    // Pure ability-modifier line (e.g. "+2 Constitution, –2 Charisma.")
    if (!description && /^[+-−–]\d+\s+(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)/i.test(name)) {
      continue;
    }

    // Size entry (e.g. "Medium")
    if (Object.hasOwn(SIZE_WORD_TO_KEY, lowerName)) {
      details.size = SIZE_WORD_TO_KEY[lowerName];
      continue;
    }

    // Automatic Languages
    if (/^automatic languages$/i.test(name)) {
      const autoPart = description.split(/\.\s*Bonus Languages/i)[0] || description;
      const langs = autoPart
        .replace(/\.$/, "")
        .split(/\s*(?:,|\band\b)\s*/i)
        .map((s) => s.trim())
        .filter(Boolean);
      if (langs.length) details.languages = langs.join(", ");
      continue;
    }

    // Favored Class
    if (/^favored class$/i.test(name)) {
      const firstSentence = (description.split(/\.\s*/)[0] || "").trim();
      if (firstSentence) details.favoredClass = firstSentence;
      continue;
    }

    // Senses extraction (still keep the feature item for reference)
    const dvMatch = combined.match(/darkvision[^.\n]*?(\d+)\s*(?:ft\.?|feet)/i)
      || (lowerName === "darkvision" ? combined.match(/(\d+)\s*(?:ft\.?|feet)/i) : null);
    if (dvMatch) {
      details.senses.darkvision = parseInt(dvMatch[1], 10);
    }
    if (/low-light vision/i.test(combined)) {
      details.senses.lowLightVision = true;
    }
    const bsMatch = combined.match(/blindsense[^.\n]*?(\d+)\s*(?:ft\.?|feet)/i);
    if (bsMatch) details.senses.blindsense = parseInt(bsMatch[1], 10);
    const bsiMatch = combined.match(/blindsight[^.\n]*?(\d+)\s*(?:ft\.?|feet)/i);
    if (bsiMatch) details.senses.blindsight = parseInt(bsiMatch[1], 10);
    const tsMatch = combined.match(/tremorsense[^.\n]*?(\d+)\s*(?:ft\.?|feet)/i);
    if (tsMatch) details.senses.tremorsense = parseInt(tsMatch[1], 10);
    if (/\bscent\b/i.test(lowerName)) {
      details.senses.scent = true;
    }

    // Split overly long title-only traits into a crisp name + full description
    if (!description && name.length > 84) {
      const dotIdx = name.indexOf(". ");
      if (dotIdx > 10 && dotIdx <= 84) {
        description = name.slice(dotIdx + 2).trim();
        name = name.slice(0, dotIdx).trim();
      } else {
        description = name;
        name = `${name.slice(0, 76).trim().replace(/[,;:\s]+$/, "")}…`;
      }
    } else if (!description) {
      name = name.replace(/\.$/, "");
    }

    if (name) {
      features.push({ name, description });
    }
  }

  return { details, features };
}

function deduplicateFeatures(rawFeatures) {
  const byKey = new Map();
  const order = [];
  for (const entry of rawFeatures || []) {
    const name = cleanSpaces(entry.name).replace(/\.$/, "");
    const description = cleanSpaces(entry.description);
    if (!name) continue;
    const key = name.toLowerCase();
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      if (description.length > existing.description.length) {
        existing.description = description;
      }
    } else {
      const rec = { name, description, count: 1 };
      byKey.set(key, rec);
      order.push(rec);
    }
  }
  return order;
}

/**
 * Parse extracted positioned PDF pages into a structured MythWeaver character object.
 * @param {Array<{ pageNumber: number, width: number, height: number, items: Array }>} pages
 * @param {object} [metadata]
 * @returns {object}
 */
export function parseMythWeaverPdfPages(pages, metadata = {}) {
  const warnings = [];
  if (!Array.isArray(pages) || !pages.length) {
    throw new Error("PDF contains no readable pages.");
  }

  let sourceUrl = "";
  let headerTitleName = "";

  const metaTitle = cleanSpaces(metadata.title || "");
  const metaMatch = metaTitle.match(/^Sheet\s*[·•|]\s*(.+?)\s*[·•|]\s*MythWeaver$/i);
  if (metaMatch) headerTitleName = cleanSpaces(metaMatch[1]);

  // Filter out browser headers/footers while harvesting URL/title
  const cleanPages = pages.map((page) => {
    const kept = [];
    for (const it of page.items || []) {
      const s = cleanSpaces(it.str);
      if (!s) continue;
      if (!sourceUrl && /^https?:\/\/app\.mythweaver\.co\//i.test(s)) {
        sourceUrl = s;
      }
      if (!headerTitleName && it.y > page.height - 30) {
        const hm = s.match(/^Sheet\s*[·•|]\s*(.+?)\s*[·•|]\s*MythWeaver$/i);
        if (hm) headerTitleName = cleanSpaces(hm[1]);
      }
      if (isBrowserHeaderOrFooter(it, page.height)) continue;
      kept.push(it);
    }
    return { ...page, items: kept };
  });

  const p1 = cleanPages[0];
  const p1Items = p1.items;

  // --- 1. Header: Name, Subline (Race · Class · Level), Speed ---
  const vitalsAnchor = p1Items.find((it) => /^(ARMOR CLASS|INITIATIVE|HP)$/i.test(cleanSpaces(it.str)));
  const headerMinY = vitalsAnchor ? vitalsAnchor.y + 8 : p1.height * 0.72;
  const headerItems = p1Items.filter((it) => it.y >= headerMinY);
  const headerLines = groupIntoLines(headerItems, 4.0);

  let nameLine = null;
  for (const line of headerLines) {
    if (!nameLine || line.height > nameLine.height) nameLine = line;
  }
  let name = nameLine ? titleCaseName(nameLine.text) : "";
  if (headerTitleName && (!name || headerTitleName.toLowerCase() === name.toLowerCase())) {
    name = headerTitleName;
  }
  if (!name) warnings.push("Could not detect character name from page 1.");

  const sublineObj = headerLines.find((l) => l !== nameLine && /[·•|]/.test(l.text));
  const { race, classes, totalLevel } = sublineObj
    ? parseSubline(sublineObj.text)
    : { race: "", classes: [], totalLevel: null };
  if (!classes.length) warnings.push("Could not detect class/level from header line.");

  const speed = { land: 30, fly: 0, swim: 0, climb: 0, burrow: 0 };
  const speedLine = headerLines.find((l) => /\bSpeed\b/i.test(l.text));
  if (speedLine) {
    const landM = speedLine.text.match(/Speed\s+(\d+)\s*ft/i);
    if (landM) speed.land = parseInt(landM[1], 10);
    for (const mode of ["fly", "swim", "climb", "burrow"]) {
      const m = speedLine.text.match(new RegExp(`\\b${mode}\\s+(\\d+)\\s*ft`, "i"));
      if (m) speed[mode] = parseInt(m[1], 10);
    }
  } else {
    warnings.push("Could not detect movement speed; defaulted to 30 ft.");
  }

  // --- 2. Vitals: HP, AC, Initiative ---
  const strAnchor = p1Items.find((it) => cleanSpaces(it.str) === "STR" && it.height <= 11);
  const vitalsFloorY = strAnchor ? strAnchor.y + 10 : p1.height * 0.58;
  const vitalsItems = p1Items.filter((it) => it.y < headerMinY && it.y >= vitalsFloorY);

  let hp = { value: null, max: null };
  const hpLabel = vitalsItems.find((it) => cleanSpaces(it.str) === "HP");
  if (hpLabel) {
    const band = vitalsItems
      .filter((it) => Math.abs(it.y - hpLabel.y) <= 14 && it.x >= hpLabel.x - 4 && it.x <= hpLabel.x + 110)
      .sort((a, b) => a.x - b.x);
    const joined = cleanSpaces(band.map((it) => it.str).join(" "));
    const slashM = joined.match(/HP\s+(-?\d+)\s*\/\s*(\d+)/i);
    if (slashM) {
      hp.value = parseInt(slashM[1], 10);
      hp.max = parseInt(slashM[2], 10);
    } else {
      const singleM = joined.match(/HP\s+(\d+)/i);
      if (singleM) {
        hp.value = parseInt(singleM[1], 10);
        hp.max = hp.value;
      }
    }
  }
  if (hp.max == null) warnings.push("Could not detect Hit Points.");

  const acInitLabels = vitalsItems.filter((it) =>
    /^(ARMOR CLASS|INITIATIVE)$/i.test(cleanSpaces(it.str))
  );
  const acInitValues = findValueInRowBoxes(vitalsItems, acInitLabels, p1.width, 45);
  const ac = {
    normal: acInitValues.has("ARMOR CLASS") ? parseSignedInt(acInitValues.get("ARMOR CLASS").str) : null,
    touch: null,
    flatFooted: null,
  };
  const initiative = acInitValues.has("INITIATIVE") ? parseSignedInt(acInitValues.get("INITIATIVE").str) : null;

  // --- 3. Ability Scores ---
  const abilities = {};
  for (const [key, abbr, full] of ABILITY_PAIRS) {
    const shortLbl = p1Items.find((it) => cleanSpaces(it.str) === abbr && it.height <= 11);
    if (!shortLbl) {
      abilities[key] = { value: 10, mod: 0 };
      warnings.push(`Could not detect ${abbr} ability score; defaulted to 10.`);
      continue;
    }
    const shortCx = shortLbl.x + (shortLbl.width || 0) / 2;
    const fullLbl = p1Items.find(
      (it) =>
        cleanSpaces(it.str) === full &&
        it.y < shortLbl.y &&
        shortLbl.y - it.y < 80 &&
        Math.abs((it.x + (it.width || 0) / 2) - shortCx) < 60
    );
    const floorY = fullLbl ? fullLbl.y : shortLbl.y - 60;
    const cardNums = p1Items.filter((it) => {
      if (it.y >= shortLbl.y - 1 || it.y <= floorY + 1) return false;
      const cx = it.x + (it.width || 0) / 2;
      if (Math.abs(cx - shortCx) > 50) return false;
      return /^[+-−–]?\d+$/.test(normalizeMinus(cleanSpaces(it.str)));
    });
    cardNums.sort((a, b) => a.y - b.y); // bottom-most (closest to STRENGTH) is the score
    let score = null;
    let mod = null;
    if (cardNums.length >= 2) {
      // Distinguish score (smaller font / lower y) vs modifier (larger font / higher y)
      const byHeight = [...cardNums].sort((a, b) => a.height - b.height);
      score = parseSignedInt(byHeight[0].str);
      mod = parseSignedInt(byHeight[byHeight.length - 1].str);
    } else if (cardNums.length === 1) {
      const val = parseSignedInt(cardNums[0].str);
      if (val != null) {
        score = val;
        mod = Math.floor((val - 10) / 2);
      }
    }
    if (score == null) {
      score = 10;
      mod = 0;
      warnings.push(`Could not detect ${abbr} score value; defaulted to 10.`);
    } else if (mod == null) {
      mod = Math.floor((score - 10) / 2);
    }
    abilities[key] = { value: score, mod };
  }

  // --- 4. Saves, Touch AC, Flat-Footed, Grapple ---
  const saveRowLabels = p1Items.filter((it) =>
    /^(FORTITUDE|REFLEX|WILL|TOUCH AC|FLAT-FOOTED)$/i.test(cleanSpaces(it.str))
  );
  const saveRowValues = findValueInRowBoxes(p1Items, saveRowLabels, p1.width, 40);
  const saves = {
    fort: saveRowValues.has("FORTITUDE") ? parseSignedInt(saveRowValues.get("FORTITUDE").str) : null,
    ref: saveRowValues.has("REFLEX") ? parseSignedInt(saveRowValues.get("REFLEX").str) : null,
    will: saveRowValues.has("WILL") ? parseSignedInt(saveRowValues.get("WILL").str) : null,
  };
  if (saveRowValues.has("TOUCH AC")) ac.touch = parseSignedInt(saveRowValues.get("TOUCH AC").str);
  if (saveRowValues.has("FLAT-FOOTED")) ac.flatFooted = parseSignedInt(saveRowValues.get("FLAT-FOOTED").str);

  const grappleLabels = p1Items.filter((it) => /^GRAPPLE$/i.test(cleanSpaces(it.str)));
  const grappleValues = findValueInRowBoxes(p1Items, grappleLabels, p1.width, 40);
  const grapple = grappleValues.has("GRAPPLE") ? parseSignedInt(grappleValues.get("GRAPPLE").str) : null;

  // --- 5. Attack Routine (BAB, Melee, Ranged) ---
  const atkLabels = p1Items.filter((it) =>
    /^(BASE ATTACK|MELEE|RANGED)$/i.test(cleanSpaces(it.str))
  );
  const atkValues = findValueInRowBoxes(p1Items, atkLabels, p1.width, 40);
  const babText = atkValues.has("BASE ATTACK") ? cleanSpaces(atkValues.get("BASE ATTACK").str) : "";
  const attackRoutine = {
    bab: babText ? parseSignedInt(babText.split("/")[0]) : null,
    babText,
    meleeText: atkValues.has("MELEE") ? cleanSpaces(atkValues.get("MELEE").str) : "",
    rangedText: atkValues.has("RANGED") ? cleanSpaces(atkValues.get("RANGED").str) : "",
  };

  // --- 6. Locate Skills header & Post-Skills Section start ---
  let skillsStart = null; // { pageNumber, y }
  let sectionsStart = null; // { pageNumber, y }

  for (const page of cleanPages) {
    const lines = groupIntoLines(page.items, 3.0);
    for (const line of lines) {
      if (!skillsStart && /^SKILL\s+KEY\s+RANKS\s+TOTAL$/i.test(line.text)) {
        skillsStart = { pageNumber: page.pageNumber, y: line.y };
        continue;
      }
      if (!sectionsStart) {
        const hasSectionHeader = line.items.some(
          (it) => SECTION_HEADERS.has(cleanSpaces(it.str).toUpperCase()) && it.height <= 11
        );
        if (hasSectionHeader && (!skillsStart || page.pageNumber > skillsStart.pageNumber || line.y < skillsStart.y)) {
          sectionsStart = { pageNumber: page.pageNumber, y: line.y + 4 };
        }
      }
    }
  }

  // --- 7. Parse Skills Table ---
  const skills = [];
  if (skillsStart) {
    for (const page of cleanPages) {
      if (page.pageNumber < skillsStart.pageNumber) continue;
      if (sectionsStart && page.pageNumber > sectionsStart.pageNumber) break;
      const lines = groupIntoLines(page.items, 3.0);
      for (const line of lines) {
        if (page.pageNumber === skillsStart.pageNumber && line.y >= skillsStart.y - 2) continue;
        if (sectionsStart && page.pageNumber === sectionsStart.pageNumber && line.y <= sectionsStart.y) continue;
        if (/^SKILLS$|^SKILL\s+KEY\s+RANKS/i.test(line.text)) continue;

        // Find the ability abbreviation token in the right half of the row
        const keyIdx = line.items.findIndex(
          (it) => ABILITY_ABBR_SET.has(cleanSpaces(it.str).toUpperCase()) && it.x > page.width * 0.45
        );
        if (keyIdx === -1) continue;

        const leftTokens = line.items.slice(0, keyIdx).map((it) => cleanSpaces(it.str)).filter(Boolean);
        const classSkill = leftTokens.some((t) => /^[★☆*•]/.test(t));
        const rawSkillName = cleanSpaces(leftTokens.join(" ")).replace(/^[★☆*•]+\s*/, "");
        const ability = cleanSpaces(line.items[keyIdx].str).toLowerCase();
        const rightTokens = line.items.slice(keyIdx + 1).map((it) => cleanSpaces(it.str)).filter(Boolean);

        const ranks = rightTokens.length >= 1 ? (parseNumber(rightTokens[0]) ?? 0) : 0;
        const total = rightTokens.length >= 2 ? parseSignedInt(rightTokens[1]) : null;
        const { key, subskill, isBareKnowledge } = resolveSkillKey(rawSkillName);

        if (isBareKnowledge && ranks > 0) {
          warnings.push(`Skill "Knowledge" has ${ranks} rank(s) without a subskill (e.g. Arcana); assign it manually after import.`);
        } else if (!key && !isBareKnowledge && ranks > 0) {
          warnings.push(`Unrecognized skill "${rawSkillName}" (${ranks} rank(s)); skipped.`);
        }

        skills.push({
          name: rawSkillName,
          key,
          subskill,
          ability,
          ranks,
          total,
          classSkill,
        });
      }
    }
  }

  // --- 8. Parse Multi-Section Area (Feats, Racial Traits, Class Features, etc.) ---
  let parsedSections = {};
  if (sectionsStart) {
    const startPage = cleanPages.find((p) => p.pageNumber === sectionsStart.pageNumber) || cleanPages[0];
    const startPageLines = groupIntoLines(startPage.items, 3.0);
    const firstHeaderLine = startPageLines.find((l) => Math.abs(l.y - (sectionsStart.y - 4)) <= 6);
    const headerItemsOnFirstLine = (firstHeaderLine?.items || []).filter((it) =>
      SECTION_HEADERS.has(cleanSpaces(it.str).toUpperCase())
    );

    let splitX = null;
    if (headerItemsOnFirstLine.length >= 2) {
      headerItemsOnFirstLine.sort((a, b) => a.x - b.x);
      splitX = headerItemsOnFirstLine[1].x - 12;
    }

    const leftLines = [];
    const rightLines = [];

    for (const page of cleanPages) {
      if (page.pageNumber < sectionsStart.pageNumber) continue;
      const relevant = page.items.filter((it) => {
        if (page.pageNumber === sectionsStart.pageNumber && it.y > sectionsStart.y) return false;
        return true;
      });
      if (splitX != null) {
        const leftItems = relevant.filter((it) => it.x < splitX);
        const rightItems = relevant.filter((it) => it.x >= splitX);
        for (const l of groupIntoLines(leftItems, 3.0)) {
          leftLines.push({ ...l, pageNumber: page.pageNumber });
        }
        for (const l of groupIntoLines(rightItems, 3.0)) {
          rightLines.push({ ...l, pageNumber: page.pageNumber });
        }
      } else {
        for (const l of groupIntoLines(relevant, 3.0)) {
          leftLines.push({ ...l, pageNumber: page.pageNumber });
        }
      }
    }

    const leftSections = parseEntryStream(leftLines);
    const rightSections = parseEntryStream(rightLines);
    parsedSections = { ...leftSections };
    for (const [k, list] of Object.entries(rightSections)) {
      parsedSections[k] = [...(parsedSections[k] || []), ...list];
    }
  }

  const feats = (parsedSections.feats || []).map((f) => ({
    name: cleanSpaces(f.name).replace(/\.$/, ""),
    description: cleanSpaces(f.description),
  })).filter((f) => f.name);

  const classFeatures = deduplicateFeatures(parsedSections.classFeatures || []);
  const { details: racialDetails, features: racialFeatures } = finalizeRacialTraits(parsedSections.racialTraits || []);

  // Resolve size & race defaults from config
  const matchedRaceDef = race
    ? Object.values(CTSDND35.races).find((r) => r.label.toLowerCase() === race.toLowerCase())
    : null;
  const size = racialDetails.size || matchedRaceDef?.size || "med";

  const isTruncatedFeat = feats.some((f) => f.description.endsWith("…"));
  if (isTruncatedFeat) {
    warnings.push("One or more feat descriptions are truncated in the PDF; matching feats will pull full text from compendiums.");
  }

  return {
    source: "mythweaver",
    sourceUrl,
    name: name || "Imported Character",
    race,
    matchedRaceKey: matchedRaceDef ? Object.keys(CTSDND35.races).find((k) => CTSDND35.races[k] === matchedRaceDef) : null,
    size,
    classes,
    totalLevel: totalLevel ?? 0,
    speed,
    hp,
    ac,
    initiative,
    saves,
    grapple,
    attackRoutine,
    abilities,
    senses: racialDetails.senses,
    languages: racialDetails.languages,
    favoredClass: racialDetails.favoredClass,
    skills,
    feats,
    flaws: deduplicateFeatures(parsedSections.flaws || []),
    classFeatures,
    racialFeatures,
    spells: deduplicateFeatures(parsedSections.spells || []),
    equipment: deduplicateFeatures([
      ...(parsedSections.equipment || []),
      ...(parsedSections.weapons || []),
      ...(parsedSections.armor || []),
    ]),
    notes: (parsedSections.notes || []).map((n) => [n.name, n.description].filter(Boolean).join(": ")).join("\n\n"),
    biography: (parsedSections.biography || []).map((n) => [n.name, n.description].filter(Boolean).join(": ")).join("\n\n"),
    warnings,
  };
}

/**
 * Standard 3.5e minimum cumulative XP required to be at `level`.
 * @param {number} level
 * @returns {number}
 */
export function minXpForLevel(level) {
  const lvl = Math.max(0, Math.floor(Number(level) || 0));
  if (lvl <= 1) return 0;
  return (lvl * (lvl - 1) / 2) * 1000;
}

/**
 * Build the Foundry actor update patch and item creation lists from parsed MythWeaver data.
 * @param {object} parsed
 * @param {object} [options]
 * @param {object|null} [options.existingActor]
 * @param {boolean} [options.importStats=true]
 * @param {boolean} [options.importSkills=true]
 * @param {boolean} [options.setMinXp=false]
 * @returns {object}
 */
export function buildActorImportPlan(
  parsed,
  { existingActor = null, importStats = true, importSkills = true, setMinXp = false } = {}
) {
  const actorPatch = {};

  if (importStats) {
    actorPatch.name = parsed.name;
    actorPatch["system.details.race"] = parsed.race || "";
    actorPatch["system.traits.size"] = parsed.size || "med";
    // MythWeaver prints final ability scores (racial adjustments already applied).
    actorPatch["system.traits.applyRacialAdjustments"] = false;
    actorPatch["system.attributes.speed.land.base"] = Math.max(5, Math.floor(Number(parsed.speed?.land) || 30));
    for (const mode of ["fly", "swim", "climb", "burrow"]) {
      const val = Math.max(0, Math.floor(Number(parsed.speed?.[mode]) || 0));
      if (val > 0) actorPatch[`system.attributes.speed.${mode}.base`] = val;
    }

    if (parsed.hp?.max != null) {
      actorPatch["system.attributes.hp.max"] = parsed.hp.max;
      actorPatch["system.attributes.hp.value"] = parsed.hp.value ?? parsed.hp.max;
    }

    for (const key of Object.keys(CTSDND35.abilities)) {
      const val = Number(parsed.abilities?.[key]?.value);
      if (Number.isFinite(val)) {
        actorPatch[`system.abilities.${key}.value`] = val;
      }
    }

    if (parsed.senses) {
      if (parsed.senses.darkvision != null) actorPatch["system.traits.senses.darkvision"] = parsed.senses.darkvision;
      if (parsed.senses.lowLightVision != null) actorPatch["system.traits.senses.lowLightVision"] = Boolean(parsed.senses.lowLightVision);
      if (parsed.senses.blindsense != null) actorPatch["system.traits.senses.blindsense"] = parsed.senses.blindsense;
      if (parsed.senses.blindsight != null) actorPatch["system.traits.senses.blindsight"] = parsed.senses.blindsight;
      if (parsed.senses.tremorsense != null) actorPatch["system.traits.senses.tremorsense"] = parsed.senses.tremorsense;
      if (parsed.senses.scent != null) actorPatch["system.traits.senses.scent"] = Boolean(parsed.senses.scent);
    }

    if (parsed.languages) actorPatch["system.details.languages"] = parsed.languages;
    if (parsed.favoredClass) {
      actorPatch["system.details.favoredClass"] = parsed.favoredClass;
      actorPatch["system.details.racialFavoredClass"] = parsed.favoredClass;
    }
    if (parsed.notes && !existingActor?.system?.details?.notes) {
      actorPatch["system.details.notes"] = `<p>${parsed.notes.replace(/\n+/g, "</p><p>")}</p>`;
    }
    if (parsed.biography && !existingActor?.system?.details?.biography) {
      actorPatch["system.details.biography"] = `<p>${parsed.biography.replace(/\n+/g, "</p><p>")}</p>`;
    }

    if (setMinXp && parsed.totalLevel > 1) {
      const currentXp = Number(existingActor?.system?.details?.level?.xp) || 0;
      if (currentXp === 0) {
        actorPatch["system.details.level.xp"] = minXpForLevel(parsed.totalLevel);
      }
    }

    actorPatch["flags.cts-dnd-35.mythweaverImport"] = {
      sourceUrl: parsed.sourceUrl || "",
      importedAt: new Date().toISOString(),
    };
  }

  if (importSkills) {
    // Aggregate duplicate base skills; keep Craft/Perform/Profession specialties separate.
    const skillMap = new Map();
    const specialtySkills = {};
    for (const sk of parsed.skills || []) {
      if (!sk.key) continue;
      if (sk.subskill && isSpecialtyParentKey(sk.key)) {
        const specKey = uniqueSpecialtyKey(specialtySkills, sk.key, sk.subskill);
        specialtySkills[specKey] = {
          ranks: sk.ranks,
          classSkill: sk.classSkill,
          parent: sk.key,
          specialty: sk.subskill,
        };
        continue;
      }
      const prev = skillMap.get(sk.key);
      if (!prev) {
        skillMap.set(sk.key, { ranks: sk.ranks, classSkill: sk.classSkill });
      } else {
        prev.ranks = Math.max(prev.ranks, sk.ranks);
        prev.classSkill = prev.classSkill || sk.classSkill;
      }
    }
    for (const key of Object.keys(characterSkillCatalog())) {
      const entry = skillMap.get(key);
      if (entry) {
        actorPatch[`system.skills.${key}.ranks`] = entry.ranks;
        actorPatch[`system.skills.${key}.classSkill`] = Boolean(entry.classSkill);
      }
    }
    for (const [key, entry] of Object.entries(specialtySkills)) {
      actorPatch[`system.skills.${key}.ranks`] = entry.ranks;
      actorPatch[`system.skills.${key}.classSkill`] = Boolean(entry.classSkill);
      actorPatch[`system.skills.${key}.parent`] = entry.parent;
      actorPatch[`system.skills.${key}.specialty`] = entry.specialty;
    }
  }

  return { actorPatch };
}

/**
 * Compute residual `bonus` adjustments so derived saves / initiative / AC match the PDF
 * (e.g. when unimported magic items or custom bonuses were present in MythWeaver).
 * Returns an empty object if everything already matches.
 *
 * @param {object} parsed
 * @param {object} derivedSystem  Actor's prepared `system` object AFTER classes & feats are attached.
 * @returns {object}
 */
export function computeCombatDeltas(parsed, derivedSystem) {
  const patch = {};
  if (!parsed || !derivedSystem) return patch;

  for (const key of ["fort", "ref", "will"]) {
    const target = parsed.saves?.[key];
    const current = derivedSystem.attributes?.savingThrows?.[key]?.total;
    const currentBonus = Number(derivedSystem.attributes?.savingThrows?.[key]?.bonus) || 0;
    if (Number.isFinite(target) && Number.isFinite(current) && target !== current) {
      patch[`system.attributes.savingThrows.${key}.bonus`] = currentBonus + (target - current);
    }
  }

  if (Number.isFinite(parsed.initiative) && Number.isFinite(derivedSystem.attributes?.init?.total)) {
    const diff = parsed.initiative - derivedSystem.attributes.init.total;
    if (diff !== 0) {
      const currentBonus = Number(derivedSystem.attributes?.init?.bonus) || 0;
      patch["system.attributes.init.bonus"] = currentBonus + diff;
    }
  }

  if (Number.isFinite(parsed.ac?.normal) && Number.isFinite(derivedSystem.attributes?.ac?.normal)) {
    const diff = parsed.ac.normal - derivedSystem.attributes.ac.normal;
    if (diff !== 0) {
      const currentMisc = Number(derivedSystem.attributes?.ac?.bonuses?.misc) || 0;
      patch["system.attributes.ac.bonuses.misc"] = currentMisc + diff;
    }
  }

  return patch;
}
