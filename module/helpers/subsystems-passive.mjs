/**
 * Splits granted-ability text (soulmelds, vestige abilities) into passive
 * bonuses, natural attacks, and activated abilities.
 */

import {
  int, num, NUM, change, emptyPlan, sentences, parseBonuses, parseTraits, parseEffect, hasExtra, hasEffect, spellAlias, describeChange, describeExtra,
  describePlan, addDice, ABILITY_KEYS, ENERGY_TYPES, resistKey, targetKeys,
} from "./subsystems-effects.mjs";

const DT = "(acid|cold|electricity|fire|sonic|force|negative energy|positive energy|nonlethal|bludgeoning|piercing|slashing)";
const NATURAL = "bite|claws?|talons?|gore|slam|sting|stinger|tentacles?|tail|hooves|hoof|ram|horns?|wings?|rake|pincers?";
const NAT_TYPE = { bite: "piercing", claw: "slashing", talon: "slashing", gore: "piercing", slam: "bludgeoning", sting: "piercing", stinger: "piercing", tentacle: "bludgeoning", tail: "bludgeoning", hoof: "bludgeoning", ram: "bludgeoning", horn: "piercing", wing: "bludgeoning", rake: "slashing", pincer: "bludgeoning" };
const SIZES = { fine: "Fine", dim: "Diminutive", tiny: "Tiny", sm: "Small", med: "Medium", lg: "Large", huge: "Huge", grg: "Gargantuan", col: "Colossal" };

export const cleanType = (t) => ({ "negative energy": "negative", "positive energy": "positive", nonlethal: "" })[String(t || "").toLowerCase()] ?? String(t || "").toLowerCase();

export function mergeExtra(a = {}, b = {}) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (Array.isArray(v)) out[k] = [...new Set([...(out[k] || []), ...v])];
    else if (v && typeof v === "object" && ["traits", "senses", "weapon"].includes(k)) out[k] = { ...out[k], ...v };
    else out[k] = v;
  }
  return out;
}

/** Rewrite level-scaled phrasing into plain numbers the generic parser reads. */
export function normalizeScaling(text, level) {
  let t = String(text || "").replace(/\s+/g, " ").replace(/\bf ly\b/g, "fly").replace(/\blire\b/g, "fire").replace(/(\d+) feat\b/g, "$1 feet").replace(/effective binder level/gi, "binder level").replace(/\byou gan\b/gi, "you gain").replace(/\bdamge\b/gi, "damage").replace(/knowledge \(architecture and engineering\)/gi, "Knowledge (engineering)");
  const LV = "(?:(?:two|three|four|five|six|\\d+) )?(?:binder |caster |meldshaper |character )?levels?(?: you possess)?(?: (?:above|beyond) \\d+(?:st|nd|rd|th)?)?";
  const CAP = "(?: \\(max(?:imum)?(?: of)? \\+?\\d+[^)]*\\))?";
  const steps = (l) => Math.floor(Math.max(0, level - int(/(?:above|beyond) (\d+)/i.exec(l)?.[1])) / (num(/^(two|three|four|five|six|\d+) /i.exec(l)?.[1]) || 1));
  const capOf = (c) => int(/(\d+)/.exec(c || "")?.[1]) || Infinity;
  const unit = (ty) => `points of ${ty ? `${ty} ` : ""}damage`;
  t = t.replace(new RegExp(`(\\d+)d(\\d+) points? of (?:([a-z]+) )?damage,? (?:\\+|plus) (?:an )?(?:additional |extra )?(\\d+)d\\d+(?: points?)?(?: of (?:[a-z]+ )?damage)? (?:for every|for each|per) (${LV}(?: you possess)?)(${CAP})`, "gi"),
    (_m, n, d, ty, k, l, cap) => `${Math.min(capOf(cap), int(n) + int(k) * steps(l))}d${d} ${unit(ty)}`);
  t = t.replace(new RegExp(`(\\d+)d(\\d+) points? of (?:([a-z]+) )?damage (?:for every|for each|per) (${LV})(${CAP})`, "gi"),
    (_m, n, d, ty, l, cap) => `${Math.max(1, Math.min(capOf(cap), int(n) * steps(l)))}d${d} ${unit(ty)}`);
  t = t.replace(new RegExp(`(?:an? )?([a-z]+ )?bonus equal to \\+(\\d+) per (${LV}) (on|to) `, "gi"), (_m, ty, n, l, prep) => `a +${int(n) * steps(l)} ${ty || ""}bonus ${prep} `);
  t = t.replace(new RegExp(`for every (${LV}),[^.]*?increases by (?:an additional )?(\\d+)d6`, "gi"), (_m, l, k) => `SNEAKPLUS${int(k) * steps(l)}`);
  t = t.replace(/(?:when|once) you attain an? (?:binder )?level of (\d+)(?:st|nd|rd|th)?, /gi, (m, a) => (level >= int(a) ? "" : `NEVER${m}`));
  if (t.includes("NEVER")) t = sentences(t).filter((s) => !s.includes("NEVER")).join(" ");
  t = t.replace(/(\d+) feet per (?:(two|three|\d+) )?(?:[a-z]+ )?levels?(?: you possess)?(?: \(maximum (?:of )?(\d+) feet\))?/gi,
    (_m, n, per, cap) => `${Math.min(cap ? int(cap) : Infinity, int(n) * Math.floor(level / (num(per) || 1)))} feet`);
  t = t.replace(/equal to (\d+) (?:x|times) your (?:[a-z]+ )?level/gi, (_m, n) => `equal to ${int(n) * level}`);
  t = t.replace(/equal to (?:(half|one-half|1\/2|twice) )?your (?:effective )?(?:binder|meldshaper|character|caster|class) level(?: \+ (\d+))?/gi,
    (_m, f, plus) => `equal to ${Math.floor(level * (!f ? 1 : /twice/i.test(f) ? 2 : 0.5)) + int(plus)}`);
  t = t.replace(/(\d+) (extra|additional) points? of (?:(\w+) )?damage per (?:[a-z]+ )?level/gi, (_m, n, _e, ty) => `an extra ${int(n) * level} points of ${ty ? `${ty} ` : ""}damage`);
  t = t.replace(/(\d+) points? of (?:(\w+) )?damage (?:for every|per) (\w+) (?:[a-z]+ )?levels/gi, (_m, n, ty, per) => `${int(n) * Math.floor(level / (num(per) || 1))} points of ${ty ? `${ty} ` : ""}damage`);
  t = t.replace(/(\d+)d(\d+) points of (?:(\w+) )?damage (?:for every|per) (two|three|\d+) (?:[a-z]+ )?levels/gi, (_m, n, d, ty, per) => `${Math.max(1, int(n) * Math.floor(level / (num(per) || 1)))}d${d} points of ${ty ? `${ty} ` : ""}damage`);
  return t;
}

/** Apply "improves to +4 at 16th level" style upgrades. */
function upgrades(text, level) {
  let best = null;
  for (const m of text.matchAll(/(?:improves?|increases?|rises?|changes?)?(?: to)? \+?(\d+(?:d\d+)?) at (?:an? )?(?:[a-z]+ level )?(\d+)(?:st|nd|rd|th)?(?: level)?/gi)) {
    if (!/improves?|increases?|rises?|changes?|becomes/i.test(text.slice(Math.max(0, m.index - 120), m.index + m[0].length))) continue;
    if (level >= int(m[2])) best = m[1];
  }
  return best;
}

export function parseNatural(text, size = "med") {
  const t = text;
  const m = new RegExp(`(?:gain|have|make|use|grants? you|granting you|form|grow|with|gives? you)[^.]*?\\b(?:(${NUM}) )?(?:natural |secondary |primary )?(${NATURAL})\\b(?: attacks?)?`, "i").exec(t)
    || new RegExp(`\\b(?:(${NUM}) )?(${NATURAL}) attacks?`, "i").exec(t);
  if (!m || !/attack|natural weapon|damage/i.test(t)) return null;
  let kind = m[2].toLowerCase().replace(/^hooves$/, "hoof").replace(/(claw|talon|tentacle|horn|wing|pincer)s$/, "$1");
  let dice = "";
  const row = new RegExp(`\\b${SIZES[size] || "Medium"}\\s+(\\d+d\\d+|\\d+)`, "i").exec(t);
  const d = /(?:deals?|dealing|inflicts?|for|does|is)\s+(?:a base (?:of )?)?(\d+d\d+)|(\d+d\d+) (?:points of )?(?:[a-z]+ )?damage|\((\d+d\d+)/i.exec(t);
  const bySize = new RegExp(`(\\d+d\\d+)(?: points)?(?: of damage)? if you are ${SIZES[size] || "Medium"}`, "i").exec(t);
  if (bySize) dice = bySize[1];
  else if (!d && !row && /according to your size|damage on the table/i.test(t)) dice = { tiny: "1d2", sm: "1d3", med: "1d4", lg: "1d6", huge: "1d8" }[size] || "1d4";
  else if (row && /table|size/i.test(t)) dice = row[1];
  else if (d) dice = d[1] || d[2] || d[3];
  if (!dice) return null;
  const ty = new RegExp(`${dice} points of (bludgeoning|piercing|slashing)`, "i").exec(t);
  const count = /per hand/i.test(t) ? 2 : num(m[1]) || (/claws|talons/i.test(m[2]) ? 2 : 1);
  const out = { name: kind[0].toUpperCase() + kind.slice(1), damage: dice, type: ty?.[1]?.toLowerCase() || NAT_TYPE[kind] || "bludgeoning", count: Math.min(6, count), enhancement: 0, attack: 0, dmg: 0 };
  const poison = /initial (?:and secondary )?damage(?: is)? (\d+d\d+|\d+) (str|dex|con|int|wis|cha)[a-z]*/i.exec(t) || /poison[^.]*?(\d+d\d+|\d+) (?:points? of )?(str|dex|con|int|wis|cha)[a-z]* damage/i.exec(t);
  if (poison) out.poison = { ability: ABILITY_KEYS[poison[2].toLowerCase()], formula: poison[1] };
  const ex = new RegExp(`(?:extra|additional) (\\d+d\\d+) points of ${DT} damage`, "i").exec(t);
  const mat = /(?:considered|treated as|count as) (cold iron|silver|adamantine|magic)/i.exec(t);
  if (mat) out.bypass = mat[1].toLowerCase();
  if (ex) { out.extra = ex[1]; out.extraType = cleanType(ex[2]); }
  return out;
}

const ACTIVATED = /\bas an? (?:standard|full-round|move|swift|immediate|free) action|\b(?:is|requires|takes|using this ability is) an? (?:standard|full-round|move|swift|immediate) action|\((?:an? )?(?:standard|move|swift|immediate|full-round) action\)|once you have used|cannot (?:do so|use (?:this|it)[^.]*?) again|once per (?:round|day|minute|hour|encounter)|times? per day|\bat will\b|when you (?:use|activate|invoke) this|touch attack|you can (?:attempt to )?(?:use|create|emit|unleash|call|breathe|exhale|fire|hurl|loose|project|direct|cause|force|heal|cure|become|activate|invoke|summon|conjure|produce|generate|release|shoot|launch|spit)\b/i;

function areaIn(t) {
  let m = /(\d+)[- ](?:foot|ft\.?|feet)[- ]?(?:long )?(cone|line)/i.exec(t) || /()/.exec("");
  if (m[1]) return /line/i.test(m[2]) ? `${m[1]}-ft. line` : `${m[1]}-ft. cone-shaped burst`;
  m = /\b(cone|line)\b[^.]*?(\d+) feet/i.exec(t) || /(\d+) feet[^.]*?\b(cone|line)\b/i.exec(t);
  if (m) {
    const [k, n] = /\d/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]];
    return /line/i.test(k) ? `${n}-ft. line` : `${n}-ft. cone-shaped burst`;
  }
  m = /(?:creatures?|opponents?|enem(?:y|ies)|foes?|allies|everyone|anyone|targets?)[^.]*?within (?:an? )?(\d+)(?: feet|[- ]foot|[- ]ft)/i.exec(t) || /(\d+)[- ]foot[- ](?:radius|spread|burst|emanation)/i.exec(t);
  if (m && !/\b(?:a single|one|any one|single) (?:living )?(?:target|creature|opponent|foe)/i.test(t)) return `${m[1]}-ft.-radius burst centered on you`;
  if (/all adjacent (?:squares|creatures|enemies|opponents)|(?:each|every|all) (?:adjacent )?(?:creature|opponent|enemy|foe)s? adjacent/i.test(t)) return "5-ft.-radius burst centered on you";
  return "";
}

export function usageOf(t, level = 1) {
  const cd = /(?:cannot|can't) (?:do so|use (?:this|that|it|the)[^.]{0,40}?|be used) again for (\d+|one|two|three|five) (rounds?|minutes?)/i.exec(t) || /once (?:every|per) (\d+)? ?(rounds?|minute)/i.exec(t);
  let cooldown = cd ? (num(cd[1]) || 1) * (/min/i.test(cd[2]) ? 10 : 1) : 0;
  if (cooldown === 1) cooldown = 0;
  let perDay = 0;
  const d = new RegExp(`(once|twice|${NUM})(?: times?)? (?:per|a|each) day`, "i").exec(t);
  if (d) perDay = /once/i.test(d[1]) ? 1 : /twice/i.test(d[1]) ? 2 : num(d[1]);
  if (perDay) for (const m of t.matchAll(new RegExp(`at (\\d+)(?:st|nd|rd|th) level,? you can use (?:this ability|it) (twice|${NUM})`, "gi"))) if (level >= int(m[1])) perDay = /twice/i.test(m[2]) ? 2 : num(m[2]);
  if (/number of times per day equal to (\d+)/i.test(t)) perDay = int(/number of times per day equal to (\d+)/i.exec(t)[1]);
  return { cooldown, perDay };
}

/** Build an activated plan from ability text. */
export function activePlan(text, ctx = {}) {
  const level = ctx.level || 1;
  let t = text.replace(/\((Fortitude|Reflex|Will) (half|negates|partial)\)/gi, "($1 save $2)").replace(/\(Fortitude save half\)/g, "(Fortitude save half)");
  t = t.replace(/(\d+d\d+) points of (?:(\w+) )?damage (?:\+|plus) (?:an )?(?:extra |additional )?(\d+d\d+)(?: points)?(?: of (?:\w+ )?damage)?/gi, (_m, a, ty, b) => `${addDice(a, b).replace(/ \+ /g, "+")} points of ${ty ? `${ty} ` : ""}damage`);
  t = t.replace(/(\d+d\d+) points of nonlethal (cold|fire|acid|electricity|sonic) damage/gi, "$1 points of nonlethal damage");
  t = t.replace(/than you (become|are|fall)/gi, "than yours $1");
  t = t.replace(/\b(is|are) ([a-z]+) unless (?:it|they|he|she|the [a-z]+) succeeds? on an? (Fortitude|Reflex|Will) sav\w*(?: throw)?/gi, "must succeed on a $3 save or be $2");
  const plan = parseEffect(t, { ...ctx, level });
  if (/to an? undead creature|against undead/i.test(t) && plan.hostile) plan.only = ["undead"];
  const sv = /\b(Fortitude|Reflex|Will) sav/i.exec(t);
  if (plan.hostile && !plan.save.ability && sv) plan.save = { ability: { f: "fort", r: "ref", w: "will" }[sv[1][0].toLowerCase()], kind: /half|halve/i.test(t) ? "half" : "negates" };
  if (plan.hostile && plan.save.ability && plan.damage && /halves|half damage|for half|save half/i.test(t)) plan.save.kind = "half";
  if (plan.hostile) {
    if (!plan.touch) plan.area = areaIn(t) || (/gaze/i.test(t) ? "30-ft.-radius burst centered on you" : "");
    if (!plan.rounds && (plan.changes.length || hasExtra(plan.extra))) plan.rounds = 1;
    for (const c of plan.conditions) if (!c.rounds && c.key !== "prone") c.rounds = plan.rounds || 1;
    if (/fewer hit dice than you/i.test(t) && ctx.hd) plan.maxHd = ctx.hd - 1;
    if (/living (?:creature|target)/i.test(t)) plan.living = true;
    if (/gaze/i.test(t)) plan.tags = [...(plan.tags || []), "gaze"];
  } else if (!/ally|creature touched|touch/i.test(t) || !plan.heal) plan.self = true;
  if (plan.kill && (!plan.save.ability || /either you or/i.test(t))) { delete plan.kill; plan.hostile = false; }
  if (plan.selfHeal && /(?:can|you) (?:cure|heal) \d/i.test(t)) {
    const best = /(?:cure|heal)s? (\d+d\d+) points of damage(?: ?\+ ?(\d+) points? per (?:[a-z]+ )?level(?: \(maximum \d+d\d+\+(\d+)\))?)?/i.exec(t);
    const heal = best ? (best[2] ? `${best[1]} + ${Math.min(int(best[3]) || Infinity, int(best[2]) * level)}` : best[1]) : plan.selfHeal;
    return emptyPlan({ heal });
  }
  const range = /within (\d+) feet|range of (\d+) feet|up to (\d+) feet away/i.exec(t);
  if (range) plan.range = `${range[1] || range[2] || range[3]} ft.`;
  return plan;
}

/**
 * Parse one granted ability.
 * Returns { changes, extra, natural, active: { plan, alias, cooldown, perDay, text } | null }.
 */
export function parseGranted(name, raw, ctx = {}) {
  const level = Math.max(1, int(ctx.level) || 1);
  const text = normalizeScaling(raw, level);
  const out = { name, text, changes: [], extra: {}, natural: null, active: null };
  const usage = usageOf(text, level);
  const list = sentences(text).filter((s) => !/^\(?(for example|for instance|as always|see )/i.test(s));

  // Natural attacks and summoned weapons.
  const nat = parseNatural(text, ctx.size);
  const isNat = nat && !/attack against you/i.test(text) && /natural|attack/i.test(text) && !/touch attack|breath weapon/i.test(text.slice(0, 200)) && (new RegExp(NATURAL, "i").test(name) || /gain|grants? you|you form|can use|can strike|can make/i.test(text)) && !/your (?:melee|weapon) attacks/i.test(text);
  if (isNat) out.natural = nat;
  const summoned = /summon an? (?:[A-Za-z]+ ){0,3}?([a-z]+) \((\d+d\d+) damage(?:, x(\d) crit)?/i.exec(text);
  if (summoned) out.natural = { name: summoned[1][0].toUpperCase() + summoned[1].slice(1), damage: summoned[2], type: "bludgeoning", count: 1, mult: int(summoned[3]) || 2, manufactured: true, enhancement: 0 };

  if (/(?:damage|attacks?) as (?:those of )?a monk of a level equal to/i.test(text)) out.natural = { name: "Unarmed strike", damage: level >= 20 ? "2d10" : level >= 16 ? "2d8" : level >= 12 ? "2d6" : level >= 8 ? "1d10" : level >= 4 ? "1d8" : "1d6", type: "bludgeoning", count: 1, enhancement: 0, attack: 0, dmg: 0, unarmed: true };
  const charge = /next (?:melee )?attack[^.]*?deals? an (?:extra|additional) (\d+d\d+|\d+) points? of (?:(\w+) )?damage(?: and (\d+d\d+) points? of (\w+) damage)?/i.exec(text);
  if (charge && !out.natural) {
    const pickE = /chosen energy type/i.test(text);
    const row = { formula: charge[1], type: pickE ? (ENERGY_TYPES.includes(ctx.choice) ? ctx.choice : "fire") : cleanType(charge[2]), label: name, scope: "melee" };
    const plan = emptyPlan({ self: true, rounds: 1, extra: { extraDamage: charge[3] ? [row, { ...row, formula: charge[3], type: cleanType(charge[4]) }] : [row], onHit: [{ kind: "sub", label: name, once: true, scope: "melee" }] } });
    if (pickE) plan.choices.push({ name: "choice", label: "Energy type", options: ENERGY_TYPES.filter((e) => text.toLowerCase().includes(e)) });
    out.active = { plan, alias: "", ...usage, text };
    return out;
  }
  const sneakHit = /(?:extra|additional) (\d+)d6 points of damage[^.]*?(?:flanking|denied its dexterity)/i.exec(text);
  if (sneakHit) {
    out.changes.push(change("sneakDice", int(sneakHit[1]) + int(/SNEAKPLUS(\d+)/.exec(text)?.[1])));
    return out;
  }
  const toggled = /(?:suppress or activate|activate or suppress) this ability/i.test(text);
  const activated = !out.natural && !toggled && (usage.cooldown || usage.perDay || list.some((s) => ACTIVATED.test(s)) || /gaze (?:attack|causes)|your gaze/i.test(text));
  let alias = (/functions? (?:like|as) (?:the |an? )?([a-z' ]+?) spell/i.exec(text)?.[1] || /(?:produce|gain) an? ([a-z' ]+?) effect (?:\(as the spell|with a touch)/i.exec(text)?.[1] || spellAlias(text)).toLowerCase().replace(/^(?:influence|effects?|benefits?) of (?:an? |the )?/, "");
  if (/\bfeat\b|\bor\b/.test(alias) || toggled) alias = "";

  const passive = [];
  const activeText = [];
  let inActive = false;
  for (const s of list) {
    const retal = /(?:strikes?|striking|hits?|hitting) you (?:with|in melee|unarmed)/i.test(s);
    if (retal) {
      const d = new RegExp(`(\\d+d\\d+|\\d+) points? of (?:${DT} )?damage`, "i").exec(s);
      if (d && !out.extra.retaliate) { out.extra.retaliate = { formula: d[1], type: cleanType(d[2]) }; continue; }
    }
    if (activated && !inActive && (ACTIVATED.test(s) || /gaze/i.test(s) || ctx.wholeActive)) inActive = true;
    if (inActive || (activated && (usage.cooldown || ctx.wholeActive))) activeText.push(s);
    else passive.push(s);
  }

  if (!out.natural) {
    const p = passive.join(" ")
      .replace(/\b(?:while|when|as long as|so long as) (?:you (?:have|wear|shape|are bound|remain)|bound|wearing|this soulmeld)[^,]*,\s*(\w?)/gi, (_m, ch) => ch.toUpperCase())
      .replace(/constitution-based skill checks/gi, "Concentration checks")
      .replace(/strength-based skill checks(?:, such as)?/gi, "")
      .replace(/,?\s*(?:while|as long as|so long as) (?:this soulmeld is shaped|you (?:have|wear|are bound)[^,.]*)/gi, "")
      .replace(/(strength|dexterity|constitution|intelligence|wisdom|charisma)(?:-based)? (?:ability )?checks/gi, "ability checks")
      .replace(/\(but not[^)]*\)/gi, "")
      .replace(/,? even if you have no ranks[^.]*/gi, "").replace(/,? as if you were (?:trained|protected by [^.]*)/gi, "")
      .replace(/bonus of \+(\d+) (feet )?(on|to)/gi, "+$1$2 bonus $3".replace("$2", "$2")).replace(/\+(\d+)feet /g, "+$1-foot ");
    let rows = parseBonuses(p, { level, mods: ctx.mods, landSpeed: ctx.landSpeed, situational: "skip", penalties: true, choice: ctx.choice });
    const up = upgrades(text, level);
    if (up && /^\d+$/.test(up) && rows.length && !rows[0].key.startsWith("skill:")) rows = rows.map((r) => ({ ...r, formula: up }));
    const add = (r) => { if (int(r.formula) && !rows.some((x) => x.key === r.key)) rows.push(r); };
    for (const m of p.matchAll(/resistance (?:to )?((?:(?:acid|cold|electricity|fire|sonic)(?:,? (?:and )?)?)+) (?:equal to |of )?(\d+)/gi)) {
      if (!/resistance to \w+ \d/i.test(m[0])) for (const e of ENERGY_TYPES) if (m[1].toLowerCase().includes(e)) add(change(resistKey(e), int(m[2])));
    }
    const eq = (rx, key, o) => { const m = rx.exec(p); if (m) add(change(key, int(m[1]), "", o)); };
    eq(/fast healing (?:equal to |of )?(\d+)/i, "fastHealing");
    eq(/regeneration (?:equal to |of )?(\d+)/i, "regeneration");
    eq(/(?:gain|have) (\d+) (?:bonus |additional |extra )?hit points|(?:bonus|additional|extra) hit points equal to (\d+)/i, "hp");
    const hp2 = /(?:bonus|additional|extra) hit points equal to (\d+)|hit points equal to (\d+)/i.exec(p);
    if (hp2 && !/temporary hit points equal/i.test(p)) add(change("hp", int(hp2[1] || hp2[2])));
    const dr = /damage reduction (?:equal to )?(\d+)\s*\/\s*(-|[a-z]+(?: iron)?)/i.exec(p) || /damage reduction equal to (\d+)(?:[^/]{0,20}\/\s*(-|[a-z]+))?/i.exec(p);
    if (dr && !/overcome|bypass/i.test(p.slice(Math.max(0, dr.index - 30), dr.index))) add(change("dr", int(dr[1]), "", { note: (dr[2] || "-").toLowerCase() }));
    const beq = /(?:an? )?([a-z]+ )?bonus (on|to) ([^.]{3,60}?) equal to (\d+)|(?:an? )?([a-z]+ )?bonus equal to (\d+) (on|to) ([^.,]{3,60})/i.exec(p);
    if (beq) {
      const type = String(beq[1] || beq[5] || "").trim().toLowerCase();
      const bt = /^(insight|morale|competence|enhancement|deflection|dodge|luck|sacred|profane|resistance|armor|shield|circumstance)$/.test(type) ? type : "";
      for (const k of targetKeys(beq[3] || beq[8], bt)) add(change(k, int(beq[4] || beq[6]), bt));
    }
    const fly = /fly (?:with \w+ maneuverability )?at a speed of (\d+) feet/i.exec(p);
    if (fly) add(change("flySpeed", int(fly[1])));
    if (/see (?:perfectly|normally) (?:in|through) (?:magical )?darkness/i.test(p)) add(change("darkvision", 60));
    const half = /bonus to (?:your )?natural armor equal to (one-half |half )?your (\w+) (?:bonus|modifier)/i.exec(p);
    if (half) add(change("naturalArmor", Math.floor(Math.max(0, int(ctx.mods?.[ABILITY_KEYS[half[2].toLowerCase()]])) / (half[1] ? 2 : 1)), "enhancement"));
    const sneak = /(?:sudden strike|sneak attack)[^.]*?(\d+)d6|(\d+)d6 points of (?:sneak attack|sudden strike)/i.exec(p);
    if (sneak) add(change("sneakDice", int(sneak[1] || sneak[2])));
    out.changes = rows;

    const tr = parseTraits(p.replace(/grants? you immunity|have immunity to any/gi, "you gain immunity to").replace(/immunity to to/gi, "immunity to"), ctx.choice);
    delete tr.energyChoice;
    out.extra = mergeExtra(out.extra, tr);
    const bs = /within (\d+) feet as if you possessed the (blindsense|blindsight)/i.exec(p);
    if (bs) out.extra = mergeExtra(out.extra, { senses: { [bs[2].toLowerCase()]: int(bs[1]) } });
    for (const s of passive) {
      const ex = new RegExp(`(?:extra|additional) (\\d+d\\d+|\\d+) points? of (?:${DT} )?damage`, "i").exec(s);
      if (ex && /(?:melee|weapon|natural|your|ranged|unarmed)[^.]*attacks?|attacks? (?:deal|with)/i.test(s) && !/who can/i.test(s) && !/^(?:if|when|whenever)\b/i.test(s) && !out.extra.extraDamage) {
        const vs = /against (evil|good|lawful|chaotic|undead)/i.exec(s)?.[1]?.toLowerCase();
        out.extra.extraDamage = [{ formula: ex[1], type: cleanType(ex[2]), label: name, scope: /ranged/i.test(s) ? "ranged" : /natural/i.test(s) ? "natural" : /melee/i.test(s) ? "melee" : "", ...(vs ? { vs } : {}) }];
      }
      const by = /(?:overcome|bypass|penetrate)s? damage reduction as (?:if they were |though they were )?(magic|silver|cold iron|adamantine|good|evil|lawful|chaotic)/i.exec(s)
        || /(?:count as|considered|treated as) (magic|silver|cold iron|adamantine|good|evil|lawful|chaotic)(?:-aligned)?(?: weapons)? for the purpose of overcoming/i.exec(s);
      if (by) out.extra.bypass = [...new Set([...(out.extra.bypass || []), by[1].toLowerCase()])];
      if (/strike incorporeal creatures/i.test(s)) out.extra.bypass = [...new Set([...(out.extra.bypass || []), "ghost"])];
      if (/threat range[^.]*doubled|doubles? the threat range/i.test(s)) out.extra.weapon = { ...out.extra.weapon, keen: true };
    }
  }

  if (activeText.length) {
    const at = activeText.join(" ");
    const plan = activePlan(at, { ...ctx, level, save: ctx.save });
    const smite = /add your charisma bonus[^.]*to the attack roll and deal an extra (\d+) points/i.exec(at);
    if (smite) {
      Object.assign(plan, { hostile: false, self: true, damage: null, changes: [], rounds: 1, save: { ability: "", kind: "" },
        extra: { weapon: { attack: Math.max(0, int(ctx.mods?.cha)), damage: int(smite[1]), scope: "melee" }, onHit: [{ kind: "sub", label: name, once: true, scope: "melee" }] } });
    }
    if (out.extra.retaliate && !hasEffect(plan) && /as if they had attacked you/i.test(at)) {
      Object.assign(plan, { hostile: true, self: false, damage: { ...out.extra.retaliate }, area: areaIn(at) || "5-ft.-radius burst centered on you", save: { ability: "ref", kind: "half" } });
    }
    const al = alias || (ctx.nameAlias ? name.toLowerCase() : "");
    if (hasEffect(plan) || al || ctx.keepActive) out.active = { plan, alias: hasEffect(plan) && !alias ? "" : al, byName: !alias, ...usage, text: at };
  } else if (alias && !out.changes.length && !hasExtra(out.extra) && !out.natural) {
    out.active = { plan: activePlan("", ctx), alias, ...usage, text };
  } else if (ctx.keepActive && !out.changes.length && !hasExtra(out.extra) && !out.natural) {
    const plan = activePlan(text, { ...ctx, level });
    const src = list.find((s) => /\+\d|immun|conceal|resistance/i.test(s)) || "if";
    if (!plan.hostile && !plan.heal && !plan.tempHp && !plan.cure && (plan.changes.length || hasExtra(plan.extra)) && !/\b(?:if|when|whenever|while)\b/i.test(src.replace(/even if/gi, ""))) {
      out.changes = plan.changes; out.extra = mergeExtra(out.extra, plan.extra);
      return out;
    }
    out.active = { plan, alias: hasEffect(plan) ? "" : ctx.nameAlias ? name.toLowerCase() : "", byName: true, ...usage, text };
  }
  return out;
}

export function describeGranted(g) {
  const know = g.changes.filter((c) => /^skill:k/.test(c.key));
  const bits = know.length > 5 ? [...g.changes.filter((c) => !know.includes(c)).map(describeChange), `+${know[0].formula} all Knowledge`, ...describeExtra(g.extra)] : [...g.changes.map(describeChange), ...describeExtra(g.extra)];
  for (const n of [].concat(g.natural || [])) bits.push(`${n.count > 1 ? `${n.count} ` : ""}${n.name.toLowerCase()} ${n.damage}${n.enhancement ? ` +${n.enhancement}` : ""}${n.poison ? " (poison)" : ""}`);
  for (const a of [].concat(g.active || [])) bits.push(`use: ${describePlan(a.plan) || (a.alias && !a.byName ? `as ${a.alias}` : "manual")}${a.perDay ? ` ${a.perDay}/day` : ""}`);
  return bits.join(", ");
}
