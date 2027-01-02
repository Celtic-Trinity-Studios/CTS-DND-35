/**
 * Reads a bestiary creature's statistics for wild shape and companions.
 */

import { getSizeIndex, getSizeKey, getSizeMods } from "./size-rules.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const abMod = (score) => Math.floor((n(score) - 10) / 2);
const plain = (v) => String((v && typeof v === "object" ? v.value : v) ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/[−–]/g, "-").replace(/\s+/g, " ").trim();
const title = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

export function hitDiceOf(system) {
  const f = String(system?.details?.hitDice || system?.attributes?.hp?.formula || "");
  let hd = 0;
  for (const m of f.matchAll(/(\d+)\s*d\s*\d+/gi)) hd += n(m[1]);
  return hd || n(f) || 1;
}

export function sizeKeyOf(size) {
  const i = getSizeIndex(size || "med");
  return i < 0 ? "med" : getSizeKey(i);
}

/** Value of one row in an SRD stat block, e.g. "Full Attack". */
export function statBlockRow(html, label) {
  const src = String(html || "");
  const m = new RegExp(`(?:^|[>\\s])${label}:\\s*(?:</b>|</strong>)?[\\s\\S]{0,40}?<td[^>]*>([\\s\\S]*?)</td>`, "i").exec(src);
  if (m) return plain(m[1]);
  const t = new RegExp(`${label}:\\s*([^\\n]+)`, "i").exec(src.replace(/<[^>]+>/g, " "));
  return t ? plain(t[1]) : "";
}

function singular(word) {
  const w = word.trim().toLowerCase();
  if (w === "hooves") return "hoof";
  if (/(talons|claws|tentacles|slams|stamps|bites|wings|pincers|tendrils|arms|branches)$/.test(w)) return w.slice(0, -1);
  return w;
}

function damageTypeFor(name) {
  if (/claw|talon|rake/i.test(name)) return "slashing";
  if (/slam|hoof|hoove|stamp|tail|tentacle|butt|wing|arm/i.test(name)) return "bludgeoning";
  return "piercing";
}

/** Parse "2 claws +11 melee (1d8+8) and bite +6 melee (2d6+4)". */
export function parseNaturalAttacks(text) {
  const out = [];
  const line = plain(text).split(/;?\s+or\s+/i)[0];
  const rx = /(?:(\d+)\s+)?([a-z][a-z' -]*?)\s+([+-]\d+)(?:\/[+-]?\d+)*\*?\s*(?:(melee|ranged)(?:\s+touch)?\*?\s*)?\(([^)]*)\)/gi;
  for (const m of line.matchAll(rx)) {
    const name = singular(m[2].replace(/^(and|or)\s+/i, ""));
    const body = m[5];
    const d = /^\s*(\d+d\d+|\d+)\s*([+-]\s*\d+)?/.exec(body);
    if (!d) continue;
    const crit = /\/(\d+)-20/.exec(body);
    const mult = /\/\s*[x×](\d)/i.exec(body);
    const fire = /plus\s+(\d+d\d+)\s+(fire|cold|acid|electricity|sonic)/i.exec(body);
    const rider = /plus\s+([a-z ]+)/i.exec(body);
    out.push({
      name: title(name), count: Math.max(1, n(m[1]) || 1), bonus: n(m[3]),
      ranged: /ranged/i.test(m[0]), dice: d[1], flat: n(String(d[2] || "0").replace(/\s/g, "")),
      crit: crit ? n(crit[1]) : 20, mult: mult ? n(mult[1]) : 2,
      extra: fire ? { formula: fire[1], type: fire[2].toLowerCase() } : null,
      rider: rider ? rider[1].trim() : "", text: m[0].trim().replace(/^(and|or)\s+/i, ""),
    });
  }
  return out;
}

/** Natural attacks of a creature, preferring its stat block line. */
export function naturalAttacksOf(doc) {
  const bio = doc?.system?.details?.biography || "";
  const fromBlock = parseNaturalAttacks(statBlockRow(bio, "Full Attack") || statBlockRow(bio, "Attack"));
  const items = [...(doc?.items || [])].filter((i) => (i.type === "weapon" || i.type === "attack") && (i.system?.natural || i.system?.weaponType === "natural" || i.type === "attack") && !i.system?.breathWeapon);
  let list = fromBlock;
  const rebuilt = items.filter((i) => i.system?.rules?.monsters);
  if (rebuilt.length) {
    const first = Math.min(...rebuilt.map((i) => n(i.system.rules.monsters.routines?.[0])));
    const rows = rebuilt.filter((i) => (i.system.rules.monsters.routines || [0]).includes(first) && i.system.damageFormula && i.system.damageFormula !== "0")
      .map((i) => {
        const m = i.system.rules.monsters;
        const extra = (m.extra || []).find((x) => x?.formula && !x.onCrit);
        return {
          name: i.name, count: Math.max(1, n(m.count) || n(i.system.quantity) || 1), bonus: m.attack ?? null,
          ranged: /ranged/i.test(i.system.weaponSubtype || ""), dice: String(i.system.damageFormula), flat: 0,
          crit: n(i.system.critRange) || 20, mult: n(i.system.critMultiplier) || 2,
          extra: extra ? { formula: extra.formula, type: extra.type || "" } : null,
          rider: (m.riders || []).map((r) => r?.text || r?.kind || "").filter(Boolean).join(", "),
          text: plain(i.system.description), secondary: Boolean(i.system.secondary), single: m.strMode === "1.5",
          damageType: i.system.damageType || damageTypeFor(i.name),
        };
      });
    if (rows.length) return rows;
  }
  if (!list.length) {
    for (const i of items) {
      const parsed = parseNaturalAttacks(i.system?.description)[0];
      if (parsed) list.push({ ...parsed, name: i.name, secondary: Boolean(i.system?.secondary) });
      else if (i.system?.damageFormula) list.push({ name: i.name, count: 1, bonus: null, dice: (/\d+d\d+|^\d+/.exec(String(i.system.damageFormula)) || ["1"])[0], single: Boolean(i.system.twoHanded), flat: 0, crit: n(i.system.critRange) || 20, mult: n(i.system.critMultiplier) || 2, secondary: Boolean(i.system.secondary), ranged: /ranged/i.test(i.system.weaponSubtype || ""), text: "" });
    }
  }
  const sys = doc?.system || {};
  const str = abMod(sys.abilities?.str?.value ?? 10);
  const total = list.reduce((s, a) => s + a.count, 0);
  const top = list[0]?.bonus ?? 0;
  const block = /([+-]?\d+)/.exec(statBlockRow(bio, "Base Attack/Grapple"));
  const expected = block ? n(block[1]) + str + (getSizeMods(sizeKeyOf(sys.traits?.size)).attack || 0) : null;
  return list.map((a, idx) => {
    const item = items.find((i) => singular(String(i.name).replace(/hoove$/i, "hooves")) === a.name.toLowerCase());
    const built = item?.system?.rules?.monsters;
    let secondary = a.secondary ?? (built ? Boolean(item.system.secondary) : undefined);
    if (secondary === undefined) {
      secondary = idx > 0 && a.bonus != null && top - a.bonus >= 2 && top - a.bonus <= 6;
      if (idx === 0 && expected != null && a.bonus != null && !a.ranged) secondary = expected - a.bonus >= 4 && expected - a.bonus <= 6;
    }
    const single = a.single ?? (built?.strMode ? built.strMode === "1.5" : (total === 1 && str > 0 && a.flat > str && a.flat >= Math.floor(str * 1.5)));
    return { ...a, secondary, single, damageType: /claw|talon|rake|slam|hoof|stamp|tail|tentacle|butt|wing|arm|bite|gore|sting/i.test(a.name) ? damageTypeFor(a.name) : item?.system?.damageType || damageTypeFor(a.name) };
  });
}

function featureText(doc, name) {
  const f = [...(doc?.items || [])].find((i) => i.type === "feature" && String(i.name).toLowerCase() === name);
  return plain(f?.system?.description);
}

/** Snapshot of a creature for wild shape. */
export function formFromMonster(doc, { elemental = false } = {}) {
  const s = doc?.system || {};
  const a = s.attributes || {};
  const bio = s.details?.biography || "";
  const speed = {};
  for (const k of ["land", "fly", "swim", "climb", "burrow"]) speed[k] = Math.max(0, n(a.speed?.[k]?.base));
  const man = /fly\s+\d+\s*ft\.?\s*\((\w+)\)/i.exec(statBlockRow(bio, "Speed"));
  const senses = { ...(a.senses || {}), ...(s.traits?.senses || {}) };
  const abilities = featureText(doc, "special abilities").split(/,\s*/).filter(Boolean)
    .filter((t) => elemental || /\(ex\)/i.test(t));
  const feats = [...(doc?.items || [])].filter((i) => i.type === "feat").map((i) => i.name);
  const blockFeats = statBlockRow(bio, "Feats");
  return {
    name: String(doc?.name || ""),
    img: doc?.img || "",
    token: doc?.prototypeToken?.texture?.src || doc?.img || "",
    subtype: String(s.details?.creatureSubtype || s.traits?.subtype || ""),
    type: String(s.details?.creatureType || s.traits?.type || "").toLowerCase(),
    hd: hitDiceOf(s),
    size: sizeKeyOf(s.traits?.size),
    str: n(s.abilities?.str?.value) || 10,
    dex: n(s.abilities?.dex?.value) || 10,
    con: n(s.abilities?.con?.value) || 10,
    naturalArmor: Math.max(0, n(a.ac?.naturalArmor)),
    reach: s.traits?.reachOverride == null || s.traits.reachOverride === "" ? null : n(s.traits.reachOverride),
    speed,
    maneuverability: man ? man[1].toLowerCase() : "",
    senses: { darkvision: n(senses.darkvision), lowLightVision: Boolean(senses.lowLightVision), blindsense: n(senses.blindsense), blindsight: n(senses.blindsight), tremorsense: n(senses.tremorsense), scent: Boolean(senses.scent) },
    attacks: naturalAttacksOf(doc),
    abilities,
    elemental,
    finesse: /weapon finesse/i.test(`${blockFeats} ${feats.join(",")}`),
    dr: elemental ? (a.dr || []).filter((r) => !r.derived && n(r.amount)).map((r) => ({ amount: n(r.amount), bypass: String(r.bypass || "") })) : [],
    energy: elemental ? JSON.parse(JSON.stringify(a.energy || {})) : {},
    feats: elemental ? feats : [],
  };
}

/** Weapon items for a wild shape form. */
export function formAttackItems(form) {
  return (form.attacks || []).map((a) => ({
    name: `${a.name} (${form.name})`,
    type: "weapon",
    img: "icons/svg/combat.svg",
    system: {
      description: `<p>${a.count > 1 ? `${a.count} attacks. ` : ""}${a.text || a.dice}${a.rider ? ` (plus ${a.rider})` : ""}</p>`,
      quantity: 1, weight: 0, price: 0, equipped: true, proficient: true,
      weaponType: "natural", weaponSubtype: a.ranged ? "ranged" : "melee", natural: true,
      secondary: Boolean(a.secondary), twoHanded: Boolean(a.single),
      damageFormula: a.dice, damageType: a.damageType, damageSize: form.size, weaponSize: form.size,
      attackMisc: 0, enhancement: 0, critRange: a.crit || 20, critMultiplier: a.mult || 2,
    },
    flags: { "cts-dnd-35": { wildShape: { count: a.count, extra: a.extra || null, rider: a.rider || "" } } },
  }));
}

export { abMod };
