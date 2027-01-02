/**
 * Marks imported vestige, mystery, utterance, and soulmeld features whose
 * effects the subsystem rules apply. The generic feature-bonus parser skips
 * them, so an unbound vestige or an uncast mystery grants nothing.
 * Kept free of imports so item-bonuses.mjs can use it.
 */

const seen = new Map();

function kindOf(item) {
  const s = item.system || {};
  const type = String(s.featureType || "").toLowerCase();
  if (type === "vestige" || type === "mystery" || type === "utterance" || type === "soulmeld") return type;
  const src = String(s.classSource || "");
  if (src === "Vestige") return "vestige";
  const raw = typeof s.description === "string" ? s.description : String(s.description?.value || "");
  if (!raw) return "";
  const key = `${item.name}|${raw.length}`;
  if (seen.has(key)) return seen.get(key);
  const head = raw.slice(0, 600).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  let kind = "";
  if (/vestige level|-level vestige/i.test(head) && /binding dc/i.test(head)) kind = "vestige";
  else if (/^(Fundamental|Apprentice|Initiate|Master)\b[^:]{0,60}Level(\/School)?\s*:/i.test(head)) kind = "mystery";
  else if (/Lexicon( of the)?\s*:?\s*(Evolving Mind|Crafted Tool|Perfected Map)/i.test(head)) kind = "utterance";
  else if (/Chakras?\s*:/i.test(head) && /essentia|soulmeld/i.test(raw)) kind = "soulmeld";
  if (seen.size > 2000) seen.clear();
  seen.set(key, kind);
  return kind;
}

const OWNERS = { vestige: /^binder\b/i, mystery: /^shadowcaster\b/i, utterance: /^truenamer\b/i, soulmeld: /^(incarnate|soulborn|totemist)\b/i };

/** Returns a predicate telling whether a feature's bonuses belong to the subsystem rules. */
export function subsystemOwnedFeatures(items) {
  const classes = [];
  for (const i of items || []) if (i?.type === "class") classes.push(String(i.name || "").trim());
  const owned = new Set(Object.keys(OWNERS).filter((k) => classes.some((c) => OWNERS[k].test(c))));
  if (!owned.size) return () => false;
  return (item) => item?.type === "feature" && owned.has(kindOf(item));
}
