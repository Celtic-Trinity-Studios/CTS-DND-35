/**
 * Pact magic, shadow magic, and truenaming: generic rules driven by imported
 * vestiges, mysteries, and utterances.
 */

import {
  int, slug, change, emptyPlan, linesOf, ABILITY_KEYS, ABILITY_LABELS, plain, descOf, readDescription, parseEffect, parseSave, durationRounds, spellAlias,
  hasEffect, hasExtra, memo, actorCtx, abilityMod, itemsOf, subState, resistKey, ENERGY_TYPES,
} from "./subsystems-effects.mjs";
import { parseGranted, normalizeScaling } from "./subsystems-passive.mjs";
import { classLevelsForSpecialClasses } from "./special-classes.mjs";
import { storedSpecialClass } from "./martial-maneuvers.mjs";
import { actorHitDice } from "./rules-shared.mjs";

const cache = memo(500);
const cleanName = (n) => String(n || "").replace(/\{\/?[bi]\}/g, "").trim();
const stripFlavor = (html) => html.replace(/<p>\s*<em>[^<]{30,}<\/em>\s*<\/p>/gi, "").replace(/(<\/strong>\s*)<em>[^<]{30,}<\/em>/gi, "$1");
const keyOf = (item) => { const d = descOf(item); return `${item?.name}|${d.length}|${d.slice(0, 60)}`; };
const levels = (actor) => classLevelsForSpecialClasses({ items: itemsOf(actor) });

/* ---------- binder ---------- */

export const binderLevel = (actor) => { const l = levels(actor).binder; return l ? l + int(subState(actor).pact?.eblBonus) : 0; };
export const maxVestiges = (l) => (l >= 20 ? 4 : l >= 14 ? 3 : l >= 8 ? 2 : l >= 1 ? 1 : 0);
export const maxVestigeLevel = (l) => (l < 1 ? 0 : Math.min(8, Math.floor((l + 1) / 2)));
export const bindingBonus = (actor) => binderLevel(actor) + abilityMod(actor.system, "cha") + int(subState(actor).pact?.bindBonus);
export const pactAugments = (l) => [2, 5, 10, 16, 20].filter((n) => l >= n).length;
export const vestigeDc = (actor) => 10 + Math.floor(binderLevel(actor) / 2) + abilityMod(actor.system, "cha") + int(actor.system?.attributes?.subsystems?.vestigeDc);

export const PACT_AUGMENTS = {
  hp: { label: "+5 hit points", key: "hp", v: 5 },
  saves: { label: "+1 saves", key: "saves", v: 1, t: "insight" },
  dr: { label: "DR 1/-", key: "dr", v: 1, note: "-" },
  ac: { label: "+1 AC", key: "ac", v: 1, t: "insight" },
  attack: { label: "+1 attack", key: "attack", v: 1, t: "insight" },
  damage: { label: "+1 damage", key: "damage", v: 1, t: "insight" },
  init: { label: "+2 initiative", key: "init", v: 2, t: "insight" },
  ...Object.fromEntries(ENERGY_TYPES.map((e) => [e, { label: `Resist ${e} 5`, key: resistKey(e), v: 5 }])),
};

export function parseVestige(item) {
  const html = descOf(item);
  if (!/vestige level|binding dc/i.test(html.slice(0, 400)) && String(item?.system?.featureType || "").toLowerCase() !== "vestige") return null;
  return cache(`v|${keyOf(item)}`, () => {
    const head = plain(html.slice(0, 500));
    const level = int(/(?:vestige level:?\s*(\d+)|(\d+)(?:st|nd|rd|th)-level vestige)/i.exec(head)?.slice(1).find(Boolean)) || int(item.system?.spellLevel) || 1;
    const dc = int(/binding dc:?\s*(\d+)/i.exec(head)?.[1]) || 15 + level * 2;
    const section = (label) => {
      const m = new RegExp(`${label}\\s*:?\\s*(?:</[a-z]+>)?\\s*:?([\\s\\S]*?)(?:</p>|$)`, "i").exec(html);
      return m ? plain(m[1]) : "";
    };
    let at = html.search(/granted abilities\s*(?:<\/[a-z]+>)?\s*:/i);
    if (at < 0) { const inf = html.search(/Influence\s*(?:<\/[a-z]+>)?\s*:/i); at = inf >= 0 ? html.indexOf("</p>", inf) : html.search(/granted abilities/i); }
    const tail = at >= 0 ? html.slice(at) : "";
    const abilities = [];
    const rx = /<(em|i|strong|b)>\s*([^<]{2,60}?):?\s*<\/\1>\s*:?/gi;
    const marks = [...tail.matchAll(rx)].filter((m) => /:/.test(m[0]));
    marks.forEach((m, i) => {
      const text = plain(tail.slice(m.index + m[0].length, i + 1 < marks.length ? marks[i + 1].index : undefined));
      if (text && !/^granted (?:powers|abilities):?$/i.test(plain(m[2]))) abilities.push({ name: plain(m[2]).replace(/:$/, ""), text });
    });
    if (!abilities.length && tail) {
      for (const line of linesOf(tail).slice(1)) {
        const m = /^([A-Z][^:.]{2,50}):\s*(.+)/.exec(line);
        if (m) abilities.push({ name: m[1], text: m[2] });
      }
    }
    if (!abilities.length && tail) {
      const inline = plain(tail).replace(/^granted abilities\s*:?\s*/i, "");
      inline.split(/;\s*/).forEach((s, i) => {
        const text = s.trim().replace(/\bDR (\d+)/, "damage reduction $1").replace(/(\w+) resistance (\d+)/, "resistance to $1 $2").replace(/equal to (twice )?binder level/, "equal to $1your binder level");
        if (text) abilities.push({ name: `Ability ${i + 1}`, text: `You gain ${text}` });
      });
    }
    const name = cleanName(item.name);
    return { name, short: name.split(",")[0].trim(), level, dc, sign: section("Sign"), influence: section("Influence"), requirement: section("Special Requirements?"), abilities };
  });
}

export function vestigeAbility(ab, ctx) {
  return structuredClone(cache(`a|${ab.name}|${ab.text.length}|${ctx.level}|${ctx.size}|${ctx.mods?.cha}|${ctx.mods?.con}|${ctx.choice || ""}`, () => {
    const g = parseGranted(ab.name, ab.text, { ...ctx, keepActive: true, nameAlias: true, wholeActive: true });
    const dcUp = /saving throw DC[^.]*granted by your vestiges increases by (\d+)/i.exec(ab.text);
    if (dcUp) { g.extra.vestigeDc = int(dcUp[1]); g.active = null; }
    return g;
  }));
}

export function boundVestiges(actor) {
  const active = (storedSpecialClass(actor, "binder").active || []).map((n) => String(n).toLowerCase());
  const out = !active.length ? [] : knownVestiges(actor).filter((r) => active.includes(String(r.item.name).toLowerCase()))
    .map((r) => ({ ...r, pact: subState(actor).pact?.bound?.[slug(r.item.name)] || {} }));
  // Loose vestige abilities imported without their vestige count as granted.
  const covered = new Set(knownVestiges(actor).flatMap((r) => r.v.abilities.map((a) => a.name.toLowerCase())));
  const loose = itemsOf(actor).filter((i) => i?.type === "feature" && i.system?.classSource === "Vestige" && !covered.has(String(i.name).toLowerCase()));
  if (loose.length) out.push({ item: null, loose: true, pact: {}, v: { name: "Granted abilities", short: "Vestige", level: 0, dc: 0, sign: "", influence: "", abilities: loose.map((i) => ({ name: i.name, text: plain(descOf(i)) })) } });
  return out;
}

const owned = (actor, parse) => itemsOf(actor).filter((i) => i?.type === "feature" || i?.type === "spell").map((item) => ({ item, v: parse(item) })).filter((r) => r.v);
export const knownVestiges = (actor) => owned(actor, parseVestige);
export const binderCtx = (actor, system = actor?.system, more = {}) => { const l = binderLevel(actor); return actorCtx(system, l, { size: system.traits?.size || "med", hd: l, ...more }); };

/** Passive effects of every bound vestige. */
export function binderEffects(actor, system = actor?.system) {
  const l = binderLevel(actor);
  if (!l) return null;
  const bound = boundVestiges(actor);
  if (!bound.length) return null;
  const ctx = binderCtx(actor, system);
  const out = [];
  for (const { v, pact } of bound) {
    for (const ab of v.abilities) {
      const g = vestigeAbility(ab, ctx);
      out.push({ name: ab.name, vestige: v.short, ...g, changes: g.changes.map((c) => ({ ...c, source: `${v.short}: ${ab.name}` })) });
    }
    if (pact.penalty) out.push({ name: `${v.short}'s influence`, changes: ["attack", "saves", "allSkills"].map((k) => change(k, -int(pact.penalty), "", { source: `${v.short}'s influence` })), extra: {} });
  }
  const counts = {};
  for (const k of (subState(actor).pact?.augments || []).slice(0, pactAugments(l))) if (PACT_AUGMENTS[k]) counts[k] = (counts[k] || 0) + 1;
  const aug = Object.entries(counts).map(([k, n]) => { const a = PACT_AUGMENTS[k]; return change(a.key, a.v * n, a.t || "", { note: a.note, source: "Pact augmentation" }); });
  const imm = [l >= 6 && "fear", l >= 13 && "energy-drain", l >= 19 && "mind-affecting"].filter(Boolean);
  out.push({ name: "Pact", changes: aug, extra: imm.length ? { immunities: imm } : {} });
  return out;
}

/* ---------- shadowcaster ---------- */

export const shadowLevel = (actor) => levels(actor).shadowcaster;
const TIERS = ["apprentice", "initiate", "master"];

export function parseMystery(item) {
  const html = descOf(item);
  const head = plain(html.slice(0, 400));
  const m = /^(Fundamental|Apprentice|Initiate|Master)\b\s*,?\s*([^:]*?)\s*(?:Level\/School|Level)\s*:/i.exec(head);
  const typed = String(item?.system?.featureType || "").toLowerCase() === "mystery" || /mystery/i.test(String(item?.system?.school || ""));
  if (!m && !typed) return null;
  return cache(`m|${keyOf(item)}`, () => {
    const d = readDescription({ system: { description: stripFlavor(html) } });
    const ls = d.headers["level/school"] || d.headers.level || "";
    const level = m && /^fundamental/i.test(m[1]) ? 0 : int(/(\d+)/.exec(ls)?.[1] ?? item.system?.spellLevel);
    const tier = m ? m[1].toLowerCase() : level === 0 ? "fundamental" : TIERS[Math.min(2, Math.floor((level - 1) / 3))];
    const school = (/\/\s*([A-Za-z]+)/.exec(ls)?.[1] || "").toLowerCase();
    const tags = [school, ...[...ls.toLowerCase().matchAll(/mind-affecting|fear|death|compulsion|charm|fire|cold|electricity|acid|sonic|evil|good|darkness|light/g)].map((x) => x[0])].filter(Boolean);
    const body = d.paragraphs.filter((p) => p !== d.headers.preamble).join(" ");
    return { name: cleanName(item.name), tier, path: m?.[2]?.trim() || "", level, school, tags, headers: d.headers, body: plain(body) };
  });
}

/** How a mystery of this tier is cast at this shadowcaster level. */
export function mysteryCasting(tier, classLevel) {
  if (tier === "fundamental") return { uses: 3, kind: "supernatural", allowed: classLevel >= 1 };
  const idx = Math.max(0, TIERS.indexOf(tier));
  const top = classLevel >= 13 ? 2 : classLevel >= 7 ? 1 : 0;
  const gap = top - idx;
  if (gap < 0) return { uses: 0, kind: "", allowed: false };
  return { uses: gap + 1, kind: ["spell", "spell-like", "supernatural"][gap], allowed: true };
}
export const mysteryDc = (actor, level) => 10 + int(level) + abilityMod(actor.system, "cha") + int(actor.system?.attributes?.changeTotals?.spellDc);
export const knownMysteries = (actor) => owned(actor, parseMystery).map(({ item, v }) => ({ item, m: v })).sort((a, b) => a.m.level - b.m.level || a.m.name.localeCompare(b.m.name));
export const mysteryKey = (name) => `mys-${slug(name)}`;

/* ---------- shared spell-like parsing ---------- */

function tidy(text, level) {
  let t = normalizeScaling(text.replace(/\s*\((?:DMG|MM) \d+\)/g, "").replace(/(\d+)d(\d+)\/(?:caster )?level (?:([a-z]+) )?damage/gi, (_m, n, d, ty) => `${n}d${d} points of ${ty ? `${ty} ` : ""}damage per caster level`), level).replace(/\bfl (ash|ame)/g, "fl$1").replace(/\bfi (end)/g, "fi$1").replace(/\bprofi ciency/g, "proficiency").replace(/\brefl exes/g, "reflexes");
  t = t.replace(/-(\d+) bonus/g, "-$1 penalty").replace(/\bwisom\b/gi, "Wisdom");
  t = t.replace(/(\d+) ?(?:ft\.|feet)\/(\d*) ?(?:caster )?levels?/gi, (_m, n, per) => `${int(n) * Math.floor(level / (int(per) || 1))} feet`);
  t = t.replace(/(\w+) damage equal to (\d+d\d+) points? ?\+ ?(\d+) points? per (two|three|four|five|\d+)? ?(?:caster )?levels?(?: \(maximum \+(\d+)\))?/gi,
    (_m, ab, d, n, per, cap) => `${d}+${Math.min(cap ? int(cap) : Infinity, int(n) * Math.floor(level / ({ two: 2, three: 3, four: 4, five: 5 }[String(per).toLowerCase()] || int(per) || 1)))} points of ${ab} damage`);
  t = t.replace(/[^.]*\b(?:due to|such as) the [^.]*spell[^.]*\./gi, "");
  t = t.replace(/grants? (?:your target|the target|the subject|a creature|him|her|it) (fast healing|damage reduction|resistance|spell resistance|immunity)/gi, "the target gains $1");
  t = t.replace(/granting (?:him|her|it|the target) immunity/gi, "the target gains immunity");
  t = t.replace(/immunity to one type of energy(?: \([^)]*\))?/gi, "immunity to acid, cold, electricity, fire, or sonic");
  t = t.replace(/(?:gives|granting|grants) (?:the target|him|her|it|your target) concealment/gi, "the target gains concealment");
  t = t.replace(/(\d+)d(\d+) points of (?:([a-z]+) )?damage (?:for every|per) (?:caster )?level(?: you possess)?(?: \(maximum (?:of )?(\d+)d\d+\))?/gi, (_m, n, d, ty, cap) => `${Math.min(cap ? int(cap) : Infinity, int(n) * level)}d${d} points of ${ty ? `${ty} ` : ""}damage`);
  t = t.replace(/(\d+)d(\d+) points of (?:([a-z]+) )?damage,? (?:\+|plus) (?:an )?(?:additional |extra )?(\d+)d\d+(?: points)?(?: of (?:[a-z]+ )?damage)? (?:for every|per) (?:(two|three|\d+) )?(?:caster )?levels?(?: (?:you possess )?(?:above|beyond) (\d+)(?:st|nd|rd|th)?)?(?: \(maximum (?:of )?(\d+)d\d+\))?/gi,
    (_m, n, d, ty, k, per, above, cap) => {
      const step = { two: 2, three: 3 }[String(per).toLowerCase()] || int(per) || 1;
      const total = Math.min(cap ? int(cap) : Infinity, int(n) + int(k) * Math.floor(Math.max(0, level - int(above)) / step));
      return `${total}d${d} points of ${ty ? `${ty} ` : ""}damage`;
    });
  t = t.replace(/knock(?:s|ing|ed)? (?:[a-z' ]{2,30}?) (?:prone|to the ground)/gi, "the target falls prone");
  return t;
}

function aliasIn(t) {
  const m = /(?:functions? (?:like|as|identically to)|duplicates?|equivalent to|gains? the (?:effect|benefit)s? of|as if (?:he|she|it|you|the target) (?:were|was|had been) (?:affected by|the target of|under the effect of)|as though (?:affected by|under the effect of)|identical to|works? (?:like|as)|same as) (?:the effects? of )?(?:the spell |the |an? )?([a-z][a-z'/ -]{2,40}?)(?: spell\b|\s*\((?:PH|see|page)| spell|,| except|$)/i.exec(t);
  if (m && (/spell/i.test(m[0]) || /\((?:PH|see|page)/i.test(m[0]))) {
    const n = m[1].trim().toLowerCase().replace(/^(?:s?spell |the |an? )+/, "").replace(/ (?:with|or)\b.*$/, "").replace(/^fredom/, "freedom").replace(/^alster/, "alter");
    if (!/^(this|that|same|normal|following|chosen|any|one|a|the|spell|ability|mystery|utterance)\b/.test(n) && !/ability|feat|mystery|utterance/.test(n)) return n;
  }
  return spellAlias(t);
}

function spellLikePlan(body, headers, ctx, { hostile, name = "" } = {}) {
  const level = ctx.level || 1;
  const t = tidy(body, level).replace(/[^.]*does not stack with itself[^.]*\./gi, "");
  const save = parseSave(headers["saving throw"]);
  const rounds = durationRounds(String(headers.duration || "").replace(/(\d)round/, "$1 round"), level);
  const personal = /^personal/i.test(headers.range || "");
  const target = headers.target || "";
  const mode = hostile ?? (save.harmless || (personal && !headers.area && !headers.effect) ? false : undefined);
  const plan = parseEffect(t, { ...ctx, level, save, rounds, hostile: mode });
  const asBuff = (o) => Object.assign(plan, emptyPlan({ rounds, ...o }));
  const asHarm = (o) => Object.assign(plan, emptyPlan({ hostile: true, rounds, save: save.ability ? { ability: save.ability, kind: save.kind } : { ability: "", kind: "" }, ...o }));
  const pick = (label, options) => { plan.choices = [{ name: "choice", label, options }]; const vals = options.map((o) => o.value ?? o); return vals.includes(ctx.choice) ? ctx.choice : vals[0]; };
  const energies = ENERGY_TYPES.filter((e) => t.toLowerCase().includes(e));
  const table = /Caster Level\s+(DR|AC Bonus)\b(.*)/i.exec(t);
  if (table) {
    const rows = [...table[2].matchAll(/(?:up to )?(\d+)(?:st|nd|rd|th)(?:\s*-\s*\d+(?:st|nd|rd|th))?\s+(?:(\d+)\/(\w+|-)|[+-]?(\d+))/gi)];
    let row = rows[0];
    for (const r of rows) if (level >= int(r[1])) row = r;
    if (row) asBuff({ changes: [row[2] ? change("dr", int(row[2]), "", { note: row[3].toLowerCase() }) : change("deflection", int(row[4]), "deflection")] });
  }
  if (!hasEffect(plan) && mode !== false) {
    const is = /(?:target|subject|creature)(?: of this \w+)? is (?:both )?(blinded|deafened|dazed|stunned|nauseated|sickened|paralyzed|confused|fatigued|exhausted|frightened|shaken|panicked)(?: and (blinded|deafened|dazed|stunned|nauseated|sickened|fatigued|shaken))?(?: for ([^.,]+))?/i.exec(t);
    if (is) asHarm({ conditions: [is[1], is[2]].filter(Boolean).map((k) => ({ key: k.toLowerCase(), rounds: durationRounds(is[3] || "", level) || rounds || 1 })) });
  }
  if (/can immediately make one (?:melee or ranged |melee |ranged )?attack/i.test(t)) asBuff({ special: "freeAttack", summary: "grants an immediate attack" });
  const fewer = /next (?:weapon )?damage roll[^.]*?deals (\d+) fewer points/i.exec(t);
  if (fewer) asHarm({ extra: { weapon: { damage: -int(fewer[1]) }, onHit: [{ kind: "sub", label: name, once: true }] } });
  const pen = /takes an? -?(\d+d\d+) penalty to an? (?:physical )?ability score/i.exec(t);
  if (pen) asHarm({ changes: [{ ...change(pick("Ability", ["str", "dex", "con"].map((value) => ({ value, label: ABILITY_LABELS[value] }))), 0), formula: `-${pen[1]}` }] });
  const either = [...t.matchAll(/(?:either|,|or) (\d+(?:d\d+)?) points of (strength|dexterity|constitution|intelligence|wisdom|charisma) damage/gi)];
  if (either.length > 1 && /choose/i.test(t)) {
    const ab = pick("Ability", either.map((e) => ({ value: ABILITY_KEYS[e[2].toLowerCase()], label: `${e[1]} ${e[2]}` })));
    plan.ability = [{ ability: ab, formula: either.find((e) => ABILITY_KEYS[e[2].toLowerCase()] === ab)[1] }];
  }
  const perHd = /(\d+) temporary hit points (?:for each of|per) (?:its )?hit dice(?: \(maximum (\d+)\))?/i.exec(t);
  if (perHd) asBuff({ tempHp: String(Math.min(int(perHd[2]) || Infinity, int(perHd[1]) * (ctx.hd || level))), notes: [`${perHd[1]} per Hit Die of the target${perHd[2] ? ` (maximum ${perHd[2]})` : ""}.`] });
  const ward = /melee attack against the subject[^.]*\.[^.]*?attacker takes (\d+d?\d*) points of (?:energy )?damage/i.exec(t);
  if (ward) { asBuff({}); plan.extra = { retaliate: { formula: ward[1], type: energies.length > 1 ? pick("Energy type", energies) : "" } }; }
  const slow = /(?:base |land )?speed is reduced by (\d+) feet/i.exec(t);
  if (slow) asHarm({ changes: [change("landSpeed", -int(slow[1]))] });
  if (/roots? your target in place|rendering it unable to move/i.test(t)) asHarm({ extra: { immobile: true } });
  if (/render a flying creature unable to fly/i.test(t)) asHarm({ extra: { grounded: true } });
  if (/cures (\d+d\d+) points of ability damage/i.test(t)) asBuff({ cure: { conditions: [], ability: /cures (\d+d\d+)/i.exec(t)[1] } });
  if (/gives the target concealment/i.test(t) && mode !== true) asBuff({ changes: [change("concealment", 20)] });
  if (/against both corporeal and incorporeal/i.test(t)) asBuff({ extra: { bypass: ["ghost"] } });
  if (/equivalent to blindsight/i.test(t)) asBuff({ extra: { senses: { blindsight: 30 } }, notes: ["Also gains the effect of true seeing."] });
  if (/successful save against an attack that normally would have a lesser effect[^.]*he instead negates/i.test(t)) asBuff({ extra: { traits: { evasion: true, mettle: true } } });
  if (!plan.hostile) {
    if (/the evasion ability/i.test(t)) plan.extra.traits = { ...plan.extra.traits, evasion: true };
    if (/ability to see in darkness/i.test(t)) plan.changes.push(change("darkvision", 60));
    plan.changes = plan.changes.filter((c) => !plan.changes.some((o) => o.key === c.key && int(o.formula) === -int(c.formula)));
  }
  if (plan.hostile && plan.damage && save.kind === "partial") plan.damage.always = true;
  if (plan.hostile && plan.damage && !plan.damage.type) {
    const half = /half of this damage is (\w+) damage/i.exec(t);
    if (half && ENERGY_TYPES.includes(half[1].toLowerCase())) plan.damage.type = half[1].toLowerCase();
  }
  if (plan.hostile && plan.damage && save.kind === "half") {
    const fail = /fails? (?:their|its|the|his|her) (?:Fortitude|Reflex|Will) sav\w* is (deafened|blinded|dazed|stunned|sickened) for ([^.,]+)/i.exec(t);
    if (fail && !plan.conditions.some((c) => c.key === fail[1].toLowerCase())) plan.conditions.push({ key: fail[1].toLowerCase(), rounds: durationRounds(fail[2], level) || 1 });
  }
  if (mode === true && !plan.hostile) { plan.hostile = true; if (save.ability) plan.save = { ability: save.ability, kind: save.kind }; }

  const cl = /caster level(?: or manifester level)? (increases|decreases|is reduced|is increased) by (\d+)/i.exec(t);
  if (cl) { const down = /decreas|reduc/i.test(cl[1]); if (down === plan.hostile || (!plan.hostile && down && hostile !== false)) { if (down) plan.hostile = true; plan.changes.push(change("casterLevel", down ? -int(cl[2]) : int(cl[2]))); } }
  const next = /next (?:weapon )?(?:damage roll|attack)[^.]*?(?:additional|extra) (\d+d\d+|\d+) points? of damage/i.exec(t);
  if (next) Object.assign(plan, { hostile: false, damage: null, save: { ability: "", kind: "" }, extra: { extraDamage: [{ formula: next[1], type: "", label: name }], onHit: [{ kind: "sub", label: name, once: true }] } });
  if (/ignore[s]? (?:penalties for |any miss chance (?:from|due to) )?concealment/i.test(t) && !plan.hostile) plan.extra.ignoreConcealment = true;
  if (/keen edge|augment the critical threat range|doubles? (?:the|its) (?:critical )?threat range/i.test(t) && !plan.hostile) plan.extra.weapon = { keen: true };
  const mat = /special material/i.test(t) && /adamantine/i.test(t);
  if (mat && !plan.hostile) {
    const opts = ["adamantine", "cold iron", "silver"].filter((o) => t.toLowerCase().includes(o));
    plan.choices.push({ name: "choice", label: "Material", options: opts });
    plan.extra.bypass = [opts.includes(ctx.choice) ? ctx.choice : opts[0]];
  }
  if (plan.negativeLevels) plan.changes = plan.changes.filter((c) => int(c.formula) !== -1);
  if (plan.damage && !plan.damage.type && (/choose the type of damage|energy type of your choice|type of energy/i.test(t) || energies.length > 2)) plan.damage.type = pick("Energy type", energies.length > 1 ? energies : ENERGY_TYPES);
  if (!plan.hostile && /(?:removes?|eliminates?|dispels?) (?:one|1d4|all|up to \w+)? ?(?:of the target's )?negative levels?/i.test(t)) plan.cure = { conditions: [], ...plan.cure, negativeLevels: true };
  const daze = /can avoid the (daze|stun)[a-z]* effect with a successful (?:Fortitude|Reflex|Will) sav/i.exec(t);
  if (daze && plan.hostile) {
    plan.conditions.push({ key: /daze/i.test(daze[1]) ? "dazed" : "stunned", rounds: rounds || 1 });
    if (/still takes/i.test(t)) plan.savedChanges = plan.changes.map((c) => ({ ...c }));
  }
  if (plan.hostile && plan.damage && /each round|per round|every round|at the (?:start|beginning) of (?:each|its|your)/i.test(t) && rounds > 1) {
    plan.extra.dot = { formula: plan.damage.formula, type: plan.damage.type };
  }
  if (plan.hostile && /(?:is|becomes|rendered) slowed|as the slow spell/i.test(t) && !plan.conditions.length) plan.conditions.push({ key: "slowed", rounds });

  if (personal && !plan.hostile) plan.self = true;
  if (plan.hostile && /^touch/i.test(headers.range || "") && !plan.touch) plan.touch = "melee";
  if (plan.hostile && /^ray/i.test(headers.effect || "")) plan.touch = "ranged";
  const ft = int(/(\d+)/.exec(headers.range || "")?.[1]);
  if (/^cone/i.test(headers.effect || headers.area || "")) plan.area = `${ft || 15}-ft. cone-shaped burst`;
  else if (/^line/i.test(headers.effect || headers.area || "")) plan.area = `${ft || 30}-ft. line`;
  else if (headers.area && /^\d+-ft\.?-radius$/i.test(headers.area.trim())) plan.area = `${headers.area.trim()} burst`;
  else if (headers.area && /square/i.test(headers.area)) plan.area = "";
  if (/^(?:one|a single) /i.test(target) && !/\/|per level|or /i.test(target)) plan.maxTargets = 1;
  if (plan.hostile && /living/i.test(target)) plan.living = true;
  if (plan.hostile && !plan.rounds && (plan.changes.length || hasExtra(plan.extra))) plan.rounds = 1;
  for (const c of plan.conditions) if (!c.rounds && c.key !== "prone") c.rounds = plan.rounds || 1;

  const alt = /functions? like either (?:the spell )?([a-z ]+?) or (?:the spell )?([a-z ]+?)[.,]/i.exec(t);
  const alias = alt ? pick("Effect", [alt[1].toLowerCase(), alt[2].toLowerCase()]) : aliasIn(t);
  const strong = plan.damage || plan.heal || plan.tempHp || plan.changes.length || hasExtra(plan.extra) || plan.ability.length;
  if (alias && !(strong && /except/i.test(t) && (plan.changes.length || plan.damage))) { plan.alias = alias; plan.selfOnly = personal; }
  else if (!hasEffect(plan) && ctx.nameAlias) { plan.alias = name.toLowerCase(); plan.aliasByName = true; }
  if (!hasEffect(plan) && !plan.alias && /dispel/i.test(t) && /check|highest caster level/i.test(t)) plan.alias = "dispel magic";
  return plan;
}

export function mysteryPlan(m, ctx) {
  return spellLikePlan(m.body, m.headers, { ...ctx, nameAlias: true }, { name: m.name });
}

/* ---------- truenamer ---------- */

export const truenamerLevel = (actor) => levels(actor).truenamer;
export const utteranceDc = (actor) => 10 + Math.floor(truenamerLevel(actor) / 2) + abilityMod(actor.system, "cha");

function side(value, which) {
  const v = String(value || "");
  const m = /^(.*?)\s*\(normal\)\s*,?\s*or\s*(.*?)\s*\(reverse\)/i.exec(v);
  return m ? (which === "reverse" ? m[2] : m[1]) : v;
}

export function parseUtterance(item) {
  const html = descOf(item);
  const head = plain(html.slice(0, 300));
  const m = /Lexicon(?: of the)?\s*:?\s*(Evolving Mind|Crafted Tool|Perfected Map)/i.exec(head);
  if (!m && String(item?.system?.featureType || "").toLowerCase() !== "utterance") return null;
  return cache(`u|${keyOf(item)}`, () => {
    const d = readDescription({ system: { description: stripFlavor(html) } });
    const lex = /tool/i.test(m?.[1]) ? "tool" : /map/i.test(m?.[1]) ? "map" : "mind";
    const level = int(/(\d+)/.exec(d.headers.level || "")?.[1]) || int(item.system?.spellLevel) || 1;
    const body = plain(d.paragraphs.filter((p) => !/^Lexicon/i.test(p)).join(" "));
    const parts = /Normal:\s*([\s\S]*?)\s*Reverse(?:d)?:\s*([\s\S]*)/i.exec(body);
    return { name: cleanName(item.name), lexicon: lex, level, headers: d.headers, normal: parts ? parts[1] : body, reverse: parts ? parts[2] : "" };
  });
}

export function utterancePlan(u, which, ctx) {
  const text = which === "reverse" && u.reverse ? u.reverse : u.normal;
  const headers = { ...u.headers, duration: side(u.headers.duration, which), "saving throw": side(u.headers["saving throw"], which) };
  const save = parseSave(headers["saving throw"]);
  let hostile;
  if (u.reverse) hostile = which === "reverse" ? undefined : save.ability ? undefined : false;
  const plan = spellLikePlan(text, headers, ctx, { hostile, name: u.name });
  if (which === "reverse" && save.ability && !plan.hostile && !hasEffect(plan)) plan.hostile = true;
  if (plan.hostile && save.ability && !plan.save.ability) plan.save = { ability: save.ability, kind: save.kind || "negates" };
  if (u.lexicon === "mind") { plan.range = "60 ft."; plan.maxTargets = 1; plan.self = false; }
  if (u.lexicon === "map" && !headers.area && !plan.area) plan.area = "20-ft.-radius burst";
  if (u.lexicon === "tool") { plan.maxTargets = 1; if (plan.alias === "keen edge") delete plan.alias; }
  return plan;
}

export function truespeakSkill(actor) {
  for (const [k, s] of Object.entries(actor?.system?.skills || {})) {
    if (/truespeak/i.test(`${k} ${s?.label || ""}`)) return { key: k, total: int(s.total), ranks: int(s.ranks), onSheet: true };
  }
  const st = subState(actor).true || {};
  const ranks = st.ranks ?? truenamerLevel(actor) + 3;
  return { key: "", total: int(ranks) + abilityMod(actor.system, "int") + int(st.misc) + int(actor.system?.attributes?.changeTotals?.allSkills), ranks: int(ranks), onSheet: false };
}

export function creatureCr(actor) {
  const raw = String(actor?.system?.details?.cr ?? actor?.system?.details?.challengeRating ?? "").trim();
  if (actor?.type !== "character" && raw && raw !== "0") {
    const f = /^(\d+)\/(\d+)$/.exec(raw);
    if (f) return 0;
    const n = parseFloat(raw);
    if (Number.isFinite(n)) return n;
  }
  return actorHitDice(actor);
}

/** DC of the Truespeak check to speak an utterance. */
export function truespeakDc(u, { cr = 1, itemCl = 0, repeats = 0, personal = false, extraTargets = 0, mod = 0 } = {}) {
  let dc;
  if (u.lexicon === "tool") dc = itemCl > 0 ? 15 + 2 * int(itemCl) : 25;
  else if (u.lexicon === "map") dc = 25 + 5 * int(u.level);
  else dc = 15 + 2 * Math.floor(cr) + (personal ? 2 : 0) + 2 * int(extraTargets);
  return dc + 2 * int(repeats) + int(mod);
}
export const knownUtterances = (actor) => owned(actor, parseUtterance).map(({ item, v }) => ({ item, u: v })).sort((a, b) => a.u.lexicon.localeCompare(b.u.lexicon) || a.u.level - b.u.level || a.u.name.localeCompare(b.u.name));
export const utteranceKey = (name) => `utt-${slug(name)}`;
