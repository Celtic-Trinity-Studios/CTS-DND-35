/**
 * Reading monster stat blocks and ability paragraphs out of stored text.
 * Pure functions; results are cached because actor preparation calls them often.
 */

export function textOf(value) {
  if (value && typeof value === "object") return String(value.value ?? "");
  return String(value ?? "");
}

function decode(text) {
  return text
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&(?:mdash|ndash|#821[12]|minus);/gi, "-")
    .replace(/&(?:rsquo|lsquo|#8217|#8216|#39|apos);/gi, "'")
    .replace(/&(?:rdquo|ldquo|quot);/gi, '"')
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&frac12;/gi, "1/2")
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/[−–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"');
}

/** Plain text on one line. */
export function plainText(value) {
  return decode(textOf(value).replace(/<\/?(?:i|em|a|span|u)\b[^>]*>/gi, "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Plain text that keeps line breaks between paragraphs. */
export function blockText(value) {
  return decode(
    textOf(value)
      .replace(/\r/g, "")
      .replace(/<\/?(?:i|em|a|span|u|b|strong)\b[^>]*>/gi, "")
      .replace(/<(?:br|\/p|p|\/div|div|\/li|li|\/tr|tr|\/h\d|h\d)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

export const isBlank = (v) => /^(?:|-+|none|n\/a|see text)$/i.test(String(v ?? "").trim());

/** Split on a separator outside parentheses. */
export function splitTop(text, seps = ",") {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of String(text || "")) {
    if (ch === "(" || ch === "[") depth += 1;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && seps.includes(ch)) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const FIELD_ALIASES = {
  "hit dice": "hd", hd: "hd",
  initiative: "init", init: "init",
  speed: "speed", spd: "speed",
  "armor class": "ac", ac: "ac",
  "base attack/grapple": "babGrapple", "base attack / grapple": "babGrapple", "base atk/grp": "babGrapple",
  "base attack": "bab", "base atk": "bab", bab: "bab",
  grapple: "grapple", grp: "grapple",
  attack: "attack", attacks: "attack", atk: "attack",
  "full attack": "fullAttack", "full atk": "fullAttack",
  melee: "melee", ranged: "ranged",
  "space/reach": "spaceReach", space: "space", reach: "reach",
  "special attacks": "specialAttacks", "special actions": "specialAttacks", sa: "specialAttacks",
  "special qualities": "specialQualities", sq: "specialQualities",
  saves: "saves", sv: "saves",
  abilities: "abilities",
  skills: "skills", feats: "feats", "bonus feats": "bonusFeats", "epic feats": "epicFeats",
  "challenge rating": "cr", cr: "cr",
  alignment: "alignment", al: "alignment",
  advancement: "advancement",
  "level adjustment": "levelAdjustment",
  environment: "environment", organization: "organization", treasure: "treasure",
};

const SHORT_LABELS = "Hit Dice|Initiative|Speed|Armor Class|Base Attack\\s*/\\s*Grapple|Full Attack|Attacks?|Space\\s*/\\s*Reach|Special Attacks|Special Qualities|Saves|Abilities|Skills|Feats|Environment|Climate/Terrain|Organization|Challenge Rating|Treasure|Alignment|Advancement|Level Adjustment";
const INLINE_LABEL_RE = new RegExp(`(?:^|(?<=[\\s.;)]))(${SHORT_LABELS})\\s*:\\s*`, "gi");

function fieldKey(label) {
  return FIELD_ALIASES[plainText(label).toLowerCase().replace(/\s*:\s*$/, "").replace(/\s*\/\s*/g, "/").trim()] || "";
}

function readTable(html, fields) {
  const table = html.match(/<table[\s\S]*?<\/table>/i)?.[0];
  if (!table) return "";
  const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1].matchAll(/<t[dh]\b[^>]*?(?:\/>|>([\s\S]*?)<\/t[dh]>)/gi)].map((c) => plainText(c[1] || "")),
  );
  let hits = 0;
  for (const row of rows) {
    if (row.length < 2) continue;
    const key = fieldKey(row[0]);
    if (key) {
      if (fields[key] === undefined) fields[key] = row[1];
      hits += 1;
    } else if (!row[0] && row[1] && !hits) {
      if (!fields.name) fields.name = row[1];
      else if (!fields.sizeType) fields.sizeType = row[1];
    }
  }
  return hits ? table : "";
}

/** "Name; CR 5; Large giant; HD 6d8+36; hp 63; ..." */
function readInlineBlock(text, fields) {
  // Blocks inside an ability paragraph describe a rage, a companion, or a summoned creature.
  const lines = text.split("\n").filter((l) => !/^[A-Z][\w' ,/-]{1,50}?\s*\((?:Ex|Su|Sp|Ps)\)/.test(l) && !/\b(?:companion|familiar|mount|cohort)\b[^;]*:/i.test(l)).join("\n");
  const m = lines.match(/(?:^|\n|;)[^\n]*?;\s*CR\s+[\d/]+;[^\n]*/i) || lines.match(/[^\n]*\bHD\s+\d+d\d+[^\n]*;\s*(?:hp|Init|Spd|AC)\b[^\n]*/i);
  if (!m) return;
  const parts = splitTop(m[0].replace(/^;/, ""), ";");
  const map = [["CR", "cr"], ["HD", "hd"], ["hp", "hp"], ["Init", "init"], ["Spd", "speed"], ["AC", "ac"], ["Base Atk", "bab"], ["Grp", "grapple"],
    ["Full Atk", "fullAttack"], ["Atk", "attack"], ["Space/Reach", "spaceReach"], ["Face/Reach", "spaceReach"], ["SA", "specialAttacks"], ["SQ", "specialQualities"],
    ["AL", "alignment"], ["SV", "saves"], ["SR", "sr"]];
  parts.forEach((part, i) => {
    if (/^Str\s/i.test(part)) { fields.abilities ??= part; return; }
    for (const [label, key] of map) {
      if (part.toLowerCase().startsWith(label.toLowerCase() + " ")) {
        fields[key] ??= part.slice(label.length).trim();
        return;
      }
    }
    if (i === 0) fields.name ??= part;
    else if (/^(fine|diminutive|tiny|small|medium|large|huge|gargantuan|colossal)/i.test(part)) fields.sizeType ??= part;
  });
}

const cache = new Map();

/**
 * Pull stat block fields and ability paragraphs out of monster text.
 * @returns {{ fields: object, abilities: {name, kind, text}[], text: string, hasTable: boolean }}
 */
export function readMonsterText(value) {
  const html = textOf(value);
  if (!html.trim()) return EMPTY;
  const hit = cache.get(html);
  if (hit) return hit;
  const result = parseMonsterText(html);
  if (cache.size > 400) cache.delete(cache.keys().next().value);
  cache.set(html, result);
  return result;
}
const EMPTY = Object.freeze({ fields: {}, abilities: [], text: "", hasTable: false });

function parseMonsterText(html) {
  const fields = {};
  const table = readTable(html, fields);
  let body = table ? html.replace(table, "\n") : html;
  // Later sections describe other creatures in the same family.
  const cut = body.search(/<h[1-6][^>]*>[^<]*\bas (?:Player )?Characters\b/i);
  if (cut > 0) body = body.slice(0, cut);

  const abilities = [];
  const re = /<(b|strong)>([\s\S]{1,120}?)<\/\1>\s*(:?)/gi;
  const marks = [];
  let m;
  while ((m = re.exec(body))) {
    let label = plainText(m[2]);
    const colon = /:$/.test(label) || m[3] === ":";
    if (!colon) continue;
    label = label.replace(/\s*:$/, "");
    marks.push({ label, start: m.index, end: re.lastIndex });
  }
  marks.forEach((mark, i) => {
    let chunk = body.slice(mark.end, marks[i + 1]?.start ?? body.length);
    const head = chunk.search(/<h[1-6]\b/i);
    if (head >= 0) chunk = chunk.slice(0, head);
    const key = fieldKey(mark.label);
    const kindMatch = mark.label.match(/^(.*?)\s*\((Ex|Su|Sp|Ps|Ex or Su|Su or Ex|Ex\/Su)\)\s*$/i);
    if (key && !kindMatch) {
      const first = plainText(chunk.split(/<\/p>|<br|\n\n/i)[0]);
      const prose = first.length > 70 && /\b(?:retains?|loses?|gains?|base creature|can't|cannot)\b/i.test(first) && !/^[+-]?\d/.test(first);
      if (!prose && looksLikeField(key, first)) {
        if (fields[key] === undefined) fields[key] = first;
        return;
      }
      if (key === "skills" || key === "feats" || key === "saves" || key === "advancement") {
        abilities.push({ name: mark.label, kind: "", text: plainText(chunk).slice(0, 2500) });
        return;
      }
    }
    const text = plainText(chunk.replace(/<table[\s\S]*?<\/table>/gi, " ")).slice(0, 3000);
    abilities.push({ name: (kindMatch ? kindMatch[1] : mark.label).trim(), kind: kindMatch ? kindMatch[2] : "", text });
  });

  const text = blockText(body.replace(/<table[\s\S]*?<\/table>/gi, "\n"));
  if (!table) {
    for (const k of Object.keys(fields)) if (!fields[k]) delete fields[k];
    readInlineBlock(text, fields);
    readLabeledLines(text, fields, abilities);
  }
  return { fields, abilities, text, hasTable: Boolean(table) };
}

function looksLikeField(key, value) {
  if (isBlank(value)) return true;
  switch (key) {
    case "skills": return /^[A-Z][^.]{0,50}[+-]\d/.test(value) || /^(?:[A-Z][\w ()]*\s[+-]\d)/.test(value);
    case "feats": return value.length < 400 && !/\b(?:has|have|gains?|receives?|is|are|as bonus|bonus feat)\b/i.test(value);
    case "saves": return /^Fort/i.test(value);
    case "abilities": return /^Str/i.test(value);
    case "attack": case "fullAttack": return /[+-]\d|\(\d+d\d+/.test(value) || value.length < 40;
    case "hd": return /\dd\d|\/\d\s*d/i.test(value);
    case "init": case "ac": case "bab": case "babGrapple": case "grapple": case "cr": return /\d/.test(value.slice(0, 12));
    case "advancement": return /\d+\s*(?:-\s*\d+)?\s*\+?\s*HD|character class|as character/i.test(value) && value.length < 300;
    default: return true;
  }
}

function readLabeledLines(text, fields, abilities) {
  for (const line of text.split("\n")) {
    const marks = [...line.matchAll(INLINE_LABEL_RE)];
    if (marks.length && marks[0].index < 3) {
      marks.forEach((mark, i) => {
        const key = fieldKey(mark[1]);
        const value = line.slice(mark.index + mark[0].length, marks[i + 1]?.index ?? line.length).trim();
        if (key && fields[key] === undefined && looksLikeField(key, value)) fields[key] = value.replace(/\.$/, "");
      });
      continue;
    }
    const ab = line.match(/^([A-Z][\w' ,/-]{1,50}?)\s*\((Ex|Su|Sp|Ps)\)\s*:?\s*(.+)$/);
    if (ab && !abilities.some((a) => a.name.toLowerCase() === ab[1].trim().toLowerCase())) {
      abilities.push({ name: ab[1].trim(), kind: ab[2], text: ab[3].slice(0, 3000) });
      continue;
    }
    const sla = line.match(/^((?:Other )?(?:Spell|Psi)-Like Abilities|Psionics)\s*:\s*(.+)$/i);
    if (sla && !abilities.some((a) => a.name.toLowerCase() === sla[1].toLowerCase())) abilities.push({ name: sla[1], kind: "", text: sla[2] });
  }
}

export function actorMonsterText(system) {
  const d = system?.details || {};
  const bio = textOf(d.biography);
  const notes = textOf(d.notes);
  return notes.trim() ? `${bio}\n${notes}` : bio;
}
