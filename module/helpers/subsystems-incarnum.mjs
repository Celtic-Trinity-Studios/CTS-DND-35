/**
 * Soulmeld effects parsed from imported text and scaled by invested essentia and chakra binds.
 */

import { int, num, slug, change, linesOf, sentences, descOf, parseSave, memo, actorCtx, abilityMod, itemsOf, subState, addDice, parseBonuses, hasEffect, targetKeys } from "./subsystems-effects.mjs";
import { parseGranted, mergeExtra, describeGranted, cleanType } from "./subsystems-passive.mjs";
import { classLevelsForSpecialClasses, meldshaperProfile, shapedSoulmelds, soulmeldSaveDc, specialClassKind, soulmeldText } from "./special-classes.mjs";
import { creatureTags } from "./rules-shared.mjs";

const CHAKRAS = ["crown", "feet", "hands", "arms", "brow", "shoulders", "throat", "waist", "heart", "soul", "totem"];
const cache = memo(300);
const PER = "(?:for )?(?:every|each|per) (?:single )?point of (?:invested )?essentia(?: (?:that )?(?:you )?(?:have )?(?:invest(?:ed)?|is invested))?(?: in (?:it|this soulmeld|(?:your|the|this) [a-z' -]+?(?=[,.;)]| (?:grants?|gives?|increases?|improves?|adds?|provides?|extends?|on|to|for|and|as|when|while|with|though|but)\b|$)))?";
const COUNT = "(?:the )?(?:number|amount) of (?:points of )?essentia(?: (?:that )?(?:you )?(?:have )?(?:invest(?:ed)?|is invested))?(?: in (?:it|this soulmeld|(?:your|the|this) [a-z' -]+?(?=[,.;)]| (?:on|to|for|and|as|when|while|with)\\b|$)))?";

/** Split a soulmeld description into its base text, essentia text, and bind sections. */
export function soulmeldSections(html) {
  const clean = String(html || "").replace(/<em>[^<]{60,}<\/em>/gi, "").replace(/<i>[^<]{60,}<\/i>/gi, "").replace(/[[{]\/?[bi][\]}]/g, "");
  const out = { chakras: [], save: "", descriptors: "", base: [], essentia: [], binds: {} };
  let cur = out.base;
  let inEss = false;
  for (const line of linesOf(clean)) {
    let m = /^chakras?\s*:\s*(.*)/i.exec(line);
    if (m) { out.chakras = CHAKRAS.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(m[1])); continue; }
    if ((m = /^saving throw\s*:\s*(.*)/i.exec(line))) { out.save = m[1]; continue; }
    if ((m = /^descriptors?\s*:\s*(.*)/i.exec(line))) { out.descriptors = m[1]; continue; }
    if (/^class(?:es)?\s*:/i.test(line)) continue;
    if ((m = /^chakra binds?\s*[(:-]?\s*([a-z ,]+?)\)?\s*:?\s*$/i.exec(line)) || (m = /^chakra binds?\s*\(([^)]+)\)\s*:?\s*(.*)/i.exec(line))) {
      const keys = CHAKRAS.filter((c) => new RegExp(`\\b${c}\\b`, "i").test(m[1]));
      cur = m[2] ? [m[2]] : [];
      for (const k of keys) out.binds[k] = cur;
      inEss = false;
      continue;
    }
    if ((m = /^essentia\s*:?\s*(.*)/i.exec(line)) && cur === out.base) { inEss = true; if (m[1]) out.essentia.push(m[1]); continue; }
    (inEss ? out.essentia : cur).push(line);
  }
  return { ...out, base: out.base.join(" "), essentia: out.essentia.join(" "), binds: Object.fromEntries(Object.entries(out.binds).map(([k, v]) => [k, v.join(" ")])) };
}

const times = (amt, n) => {
  const d = /^(\d+)d(\d+)$/.exec(amt);
  return d ? `${int(d[1]) * n}d${d[2]}` : String(int(amt) * n);
};

/** Fold per-essentia scaling written inline into literal values. */
export function scaleInline(text, e) {
  let t = text;
  // "X/magic, where X equals the number of points"
  t = t.replace(new RegExp(`\\bX\\b([^,]*), where X (?:is )?equals? (?:(\\d+) (?:x|times) )?${COUNT}`, "gi"), (_m, rest, k) => `${(int(k) || 1) * e}${rest}`);
  t = t.replace(new RegExp(`equal to (?:(\\d+) (?:x|times) |(twice|double|half) )?${COUNT}`, "gi"), (_m, k, f) => `equal to ${Math.floor(e * (int(k) || (/twice|double/i.test(f || "") ? 2 : /half/i.test(f || "") ? 0.5 : 1)))}`);
  // "2d6 points of fire damage + an extra 1d6 points ... for every point"
  t = t.replace(new RegExp(`(\\d+d\\d+|\\d+) (points? of (?:[a-z]+ )?damage|feet(?: long)?|temporary hit points) ?,? ?(?:\\+|plus) (?:an )?(?:extra |additional )?(\\d+d\\d+|\\d+)(?: (?:more |additional )?(?:points?|feet|hit points))?(?: of (?:[a-z]+ )?damage)? ${PER}`, "gi"),
    (_m, a, unit, b) => `${e ? addDice(a, times(b, e)).replace(/ \+ /g, "+") : a} ${unit}`);
  t = sentences(t).map((s) => (/(?:increas|improv|rais|extend|boost|reduc)[a-z]*[^.;]*? by\b/i.test(s) ? s
    : s.replace(new RegExp(`(\\d+d\\d+|\\d+)( points?| feet|-foot| hit points| rounds?| minutes?)((?: of)?(?: [a-z]+){0,3}?) ${PER}`, "gi"), (_m, a, unit, mid) => `${times(a, e)}${unit}${mid}`))).join(" ");
  t = t.replace(new RegExp(`(?:as long as|if|while|when) (?:you have )?(?:at least )?(${"\\d+|one|two|three"}) points? of essentia (?:is |are )?invested[^,]*,`, "gi"), (_m, n) => (e >= num(n) ? "" : "NEVER,"));
  return sentences(t).filter((s) => !/NEVER,/.test(s) && !/(?:^|\s)0(?:d\d+)? (?:points?|feet|-foot|hit points|rounds?)|equal to 0\b|\b0\//.test(s)).join(" ");
}

/** Apply one "for every point of essentia" sentence to already parsed effects. */
function applyScaling(g, s, e, ctx) {
  if (!/essentia/i.test(s) || !/(?:every|each|per) (?:single )?point/i.test(s) || /^for example/i.test(s)) return false;
  const inc = /(?:increas|improv|rais|extend|boost)[a-z]*\s*((?:[^.;]*?dealt by [^.;]*?|[^.;]*?)\s*)by \+?(\d+d\d+|\d+)(%| feet| points?| rounds?)?/i.exec(s);
  const grant = new RegExp(`${PER}[^.;]*?(?:grants?|gives?|provides?|you gain|gains?|adds?)(?: you)?(?: an?)? \\+(\\d+)((?:-foot| feet)?) ((?:[a-z]+ )?)bonus (on|to) ([^.;]+)`, "i").exec(s)
    || new RegExp(`(?:grants?|gives?|provides?|you gain|gains?|adds?)(?: you)?(?: an?)? \\+(\\d+)((?:-foot| feet)?) ((?:[a-z]+ )?)bonus (on|to) ([^.;]+?) ${PER}`, "i").exec(s);
  const nat = g.natural[0];
  if (grant) {
    const [, n, unit, type, prep, target] = grant;
    const v = int(n) * e;
    const what = target.split(/,| as well| and (?:an? )?\+/)[0];
    if (nat && /attack|damage/i.test(what) && (/with|made|its|the [a-z']+ attack/i.test(s) || ctx.inBind)) {
      if (/attack/i.test(what) && /damage/i.test(what)) nat.enhancement += v;
      else if (/attack/i.test(what)) nat.attack += v;
      else nat.dmg += v;
      return true;
    }
    if (v) g.changes.push(...parseBonuses(`You gain a +${v}${unit ? "-foot" : ""} ${type}bonus ${prep} ${what}.`, { ...ctx, situational: "keep" }));
    return true;
  }
  const grant2 = new RegExp(`${PER}[^.;]*?grants?(?: you)? an? ([a-z]+ )?bonus of \\+(\\d+) (feet )?(on|to) ([^.;]+)`, "i").exec(s);
  if (grant2) {
    if (e) g.changes.push(...parseBonuses(`You gain a +${int(grant2[2]) * e}${grant2[3] ? "-foot" : ""} ${grant2[1] || ""}bonus ${grant2[4]} ${grant2[5]}.`, { ...ctx, situational: "keep" }));
    return true;
  }
  const extra = new RegExp(`(?:deals?|dealing|inflicts?) (?:an )?(?:extra |additional )?(\\d+d\\d+|\\d+) (?:extra |additional )?points? of (?:nonlethal )?(?:([a-z]+) )?damage`, "i").exec(s);
  if (extra && !inc && !/heal|cure/i.test(s)) {
    if (!e) return true;
    const f = times(extra[1], e);
    const type = cleanType(/acid|cold|electricity|fire|sonic|force/i.test(extra[2] || "") ? extra[2] : "");
    const act = g.active.find((a) => a.plan.damage);
    const touch = g.active.find((a) => a.plan.hostile && !a.plan.damage);
    if (touch && /touch/i.test(s)) touch.plan.damage = { formula: f, type, nonlethal: /nonlethal/i.test(s) };
    else if (nat) { nat.extra = nat.extra ? addDice(nat.extra, f) : f; nat.extraType ||= type; }
    else if (act && !/melee attacks|weapon/i.test(s)) act.plan.damage.formula = addDice(act.plan.damage.formula, f);
    else if (g.extra.extraDamage) g.extra.extraDamage[0].formula = addDice(g.extra.extraDamage[0].formula, f);
    else g.extra.extraDamage = [{ formula: f, type, label: g.name, scope: /ranged/i.test(s) ? "ranged" : "melee" }];
    return true;
  }
  if (!inc) return false;
  const what = `${inc[1]} ${s.slice(0, inc.index)}`.toLowerCase();
  const subj = inc[1].trim().toLowerCase() || s.slice(0, inc.index).toLowerCase();
  const amt = inc[2];
  const bump = (f) => (e ? addDice(f, times(amt, e)) : f);
  const v = /d/.test(amt) ? 0 : int(amt) * e;
  if (/\bdc\b|save dc/.test(subj) && !/bonus/.test(subj)) return true;
  if (/range|distance|radius|length|duration/.test(subj) && !/darkvision|blinds|speed/.test(subj)) {
    const dur2 = /duration increases by (\d+) round/i.exec(s);
    if (dur2 && !/duration/.test(subj)) for (const a of g.active) { a.plan.rounds += int(dur2[1]) * e; for (const c of a.plan.conditions) if (c.rounds) c.rounds += int(dur2[1]) * e; }
    for (const a of g.active) {
      if (/duration/.test(subj) && a.plan.rounds) { a.plan.rounds += v; for (const c of a.plan.conditions) if (c.rounds) c.rounds += v; }
      else if (a.plan.area && /feet/.test(inc[3] || "")) a.plan.area = a.plan.area.replace(/^\d+/, (n) => String(int(n) + v));
    }
    return true;
  }
  const pickRows = (pred) => { const r = g.changes.filter(pred); for (const c of r) c.formula = String(int(c.formula) + v); return r.length > 0; };
  if (/damage reduction|\bdr\b/.test(subj)) return pickRows((c) => c.key === "dr") || true;
  if (/resistance/.test(subj) && !/bonus/.test(subj)) return pickRows((c) => c.key.startsWith("resist") || c.key === "sr") || true;
  if (/fast healing/.test(subj)) return pickRows((c) => c.key === "fastHealing") || true;
  if (/miss chance|concealment/.test(subj) || inc[3] === "%") return pickRows((c) => c.key === "concealment" || c.key === "fortification") || true;
  if (/darkvision/.test(subj)) return pickRows((c) => c.key === "darkvision") || true;
  if (/speed/.test(subj)) return pickRows((c) => /Speed$/.test(c.key)) || true;
  if (/heal|cur/.test(subj)) { for (const a of g.active) if (a.plan.heal) a.plan.heal = bump(a.plan.heal); return true; }
  if (/temporary hit points/.test(subj)) { for (const a of g.active) if (a.plan.tempHp) a.plan.tempHp = bump(a.plan.tempHp); return true; }
  if (/damage|dice/.test(subj) && !/bonus/.test(subj)) {
    let done = false;
    for (const a of g.active) {
      for (const ab of a.plan.ability) { ab.formula = bump(ab.formula); done = true; }
      if (!done && a.plan.damage) { a.plan.damage.formula = bump(a.plan.damage.formula); done = true; }
    }
    if (g.extra.retaliate) { g.extra.retaliate.formula = bump(g.extra.retaliate.formula); done = true; }
    if (g.extra.extraDamage) { g.extra.extraDamage[0].formula = bump(g.extra.extraDamage[0].formula); done = true; }
    if (!done && nat) { if (nat.poison) nat.poison.formula = bump(nat.poison.formula); else nat.dmg += v; }
    if (!done) pickRows((c) => c.key === "sneakDice");
    return true;
  }
  if (/bonus|penalt|it\b|this|these/.test(what)) {
    const keys = targetKeys(subj);
    const scalable = (c) => !/^(dr|sr|resist|fastHealing|concealment|darkvision|flySpeed|swimSpeed|climbSpeed)/.test(c.key);
    const pool = g.recent?.length ? g.recent : g.changes;
    let rows = pool.filter((c) => scalable(c) && keys.some((k) => k === c.key || (/armor|ac|deflection|shield|dodge/.test(k) && /armor|ac|deflection|shield|dodge/i.test(c.key))));
    if (!rows.length) rows = pool.filter(scalable);
    if (!rows.length) rows = g.changes.filter(scalable);
    if (!rows.length) rows = g.changes;
    for (const c of rows) c.formula = String(int(c.formula) + (int(c.formula) < 0 ? -v : v));
    return true;
  }
  return false;
}

function fold(g, text, e, ctx) {
  const scaled = scaleInline(text, e);
  const rest = [];
  const later = [];
  for (const s of sentences(scaled)) {
    if (/essentia/i.test(s) && /(?:every|each|per) (?:single )?point/i.test(s)) later.push(s);
    else rest.push(s);
  }
  const part = parseGranted(g.name, rest.join(" "), ctx);
  g.recent = part.changes;
  g.changes.push(...part.changes);
  g.extra = mergeExtra(g.extra, part.extra);
  if (part.natural) g.natural.push(part.natural);
  if (ctx.inBind && (!part.active || !hasEffect(part.active.plan)) && g.extra.retaliate && /as if they had attacked you/i.test(scaled)) {
    g.active.push({ plan: { ...parseGranted(g.name, "As a standard action, all adjacent creatures take 1 point of damage (Reflex half).", ctx).active.plan, damage: { ...g.extra.retaliate }, linked: true }, alias: "", cooldown: 0, perDay: 0, text: scaled });
  } else if (part.active) g.active.push(part.active);
  for (const s of later) {
    if (applyScaling(g, s, e, ctx)) continue;
    const hp = /bonus hit points equal to your (?:meldshaper )?level/i.test(s);
    if (hp && e) { g.changes.push(change("hp", e * (ctx.level || 1))); continue; }
    const hpFlat = /gain (\d+) (?:bonus |additional |extra )?hit points/i.exec(s);
    if (hpFlat) { if (e) g.changes.push(change("hp", e * int(hpFlat[1]))); continue; }
    const m = /(\d+d\d+|\d+)( points? of (?:[a-z]+ )?damage| temporary hit points| hit points| feet)/i.exec(s);
    if (m && e && !/reduc/i.test(s)) {
      const lit = s.replace(new RegExp(PER, "i"), "").replace(/^,\s*/, "").replace(m[1], times(m[1], e));
      const more = parseGranted(g.name, lit, ctx);
      g.changes.push(...more.changes);
      g.extra = mergeExtra(g.extra, more.extra);
      if (more.active) g.active.push(more.active);
    }
  }
  delete g.recent;
}

/** Effects of one soulmeld. ctx: { level, mods, size, align[], dc } */
export function soulmeldEffects(name, html, essentia = 0, bind = "", ctx = {}) {
  const e = Math.max(0, int(essentia));
  const b = String(bind || "").toLowerCase();
  const key = `${name}|${html.length}|${e}|${b}|${ctx.level}|${ctx.size}|${ctx.choice || ""}|${(ctx.align || []).join()}|${Object.values(ctx.mods || {}).join()}`;
  return structuredClone(cache(key, () => {
    const sec = soulmeldSections(html);
    const c = { level: 1, ...ctx, save: parseSave(sec.save) };
    const g = { name, changes: [], extra: {}, natural: [], active: [], chakras: sec.chakras, binds: Object.keys(sec.binds), known: Boolean(html) };
    const AL = { chaos: "chaotic", chaotic: "chaotic", evil: "evil", good: "good", law: "lawful", lawful: "lawful" };
    const byAlign = (t) => {
      const parts = t.split(/\b(Chaos|Chaotic|Evil|Good|Law|Lawful): /);
      if (parts.length < 5) return t;
      const opts = [];
      for (let i = 1; i < parts.length; i += 2) opts.push([AL[parts[i].toLowerCase()], parts[i + 1]]);
      const hit = opts.find(([a]) => (c.align || []).includes(a)) || opts[0];
      return `${parts[0]} ${hit[1]}`;
    };
    sec.essentia = byAlign(sec.essentia);
    let base = sec.base;
    // "Chaotic incarnates gain resistance to electricity 10, ..."
    if (/(?:chaotic|evil|good|lawful) (?:incarnates|soulborn|characters|meldshapers) gain/i.test(base)) {
      const opts = [...base.matchAll(/(chaotic|evil|good|lawful) (?:incarnates|soulborn|characters|meldshapers) gain ([^,.;]+)/gi)];
      const hit = opts.find((o) => (c.align || []).includes(o[1].toLowerCase())) || opts[0];
      base = sentences(base).filter((s) => !/based on your alignment/i.test(s)).map((s) => (/(?:incarnates|soulborn|characters|meldshapers) gain/i.test(s) ? `You gain ${hit[2]}.` : s)).join(" ");
    }
    const charge = /if you hit with a melee attack at the end of a charge, the target takes an (?:additional|extra) (\d+d\d+) points of (?:([a-z]+) )?damage/i.exec(base);
    fold(g, base, e, c);
    if (charge) g.extra.extraDamage = [{ formula: charge[1], type: cleanType(charge[2]), label: name, scope: "melee", vs: "charge" }];
    if (/enhancement bonus on attack rolls and damage rolls equal to the number of points of essentia/i.test(sec.essentia)) {
      if (e) g.extra.weapon = { enhancement: e, scope: "melee" };
      const al = (c.align || []).filter((a) => /good|evil|lawful|chaotic/.test(a));
      if (al.length && /penetrates damage reduction/i.test(base)) g.extra.bypass = al;
    } else fold(g, sec.essentia, e, c);
    let bindText = sec.binds[b];
    if (b && !bindText && Object.keys(sec.binds).length === 1 && sec.chakras.includes(b)) bindText = Object.values(sec.binds)[0];
    if (bindText) bindText = byAlign(bindText);
    if (b && bindText) {
      const up = /damage(?: dealt)? increases to (\d+d\d+)/i.exec(bindText);
      if (up && g.natural[0]) g.natural[0].damage = up[1];
      fold(g, bindText, e, { ...c, inBind: true, keepActive: /as an? (?:standard|full-round|move|swift|immediate) action/i.test(bindText) });
    }
    for (const a of g.active) if (a.plan.linked) { a.plan.damage = { ...g.extra.retaliate }; delete a.plan.linked; }
    g.changes = g.changes.filter((r) => int(r.formula));
    g.text = bindText ? `${sec.base} ${bindText}` : sec.base;
    return g;
  }));
}

export const describeSoulmeld = describeGranted;

/** Meldshaper profile for a shaped row, independent of prepared special-class state. */
export function shaperFor(actor, row) {
  const levels = classLevelsForSpecialClasses({ items: itemsOf(actor) });
  const kind = [specialClassKind(row?.className), "incarnate", "totemist", "soulborn"].find((k) => ["incarnate", "totemist", "soulborn"].includes(k) && levels[k]);
  return kind ? meldshaperProfile(kind, levels[kind]) : null;
}

export function soulmeldSource(actor, name, system = actor?.system) {
  const key = String(name || "").toLowerCase();
  const own = itemsOf(actor).find((i) => i?.type === "feature" && String(i.name).toLowerCase() === key);
  return (own && descOf(own)) || soulmeldText(name) || subState(system).melds?.[slug(name)] || "";
}

/** Every shaped soulmeld on an actor with its current effects. */
export function shapedEffects(actor, system = actor?.system) {
  const rows = shapedSoulmelds(system);
  if (!rows.length) return [];
  const align = creatureTags(system);
  return rows.map((row, index) => {
    const prof = shaperFor(actor, row);
    if (!prof) return null;
    const e = Math.max(0, int(row.essentia));
    const level = Math.max(1, prof.meldshaperLevel);
    const dc = soulmeldSaveDc({ essentia: e, abilityMod: abilityMod(system, prof.ability) });
    const fx = soulmeldEffects(row.name, soulmeldSource(actor, row.name, system), e, row.bind, actorCtx(system, level, { size: system.traits?.size || "med", align, hd: prof.classLevel }));
    return { index, name: row.name, essentia: e, bind: row.bind || "", dc, level, fx };
  }).filter(Boolean);
}
