/**
 * Generic parsing of blast shapes, eldritch essences, and invocations from imported text.
 */

import {
  int, num, NUM, itemsOf, descOf, plain, subState, abilityMod, emptyPlan, change, parseEffect, describePlan,
  durationRounds, sentences, spellAlias, memo, hasEffect, hasExtra, actorCtx, parseSave,
} from "./subsystems-effects.mjs";
import { classLevelsForSpecialClasses, isInvocationFeature, parseInvocationLabel, warlockEldritchBlast } from "./special-classes.mjs";

const cache = memo(300);
const CREATURES = ["aberration", "animal", "construct", "dragon", "elemental", "fey", "giant", "humanoid", "magical beast", "monstrous humanoid", "ooze", "outsider", "plant", "undead", "vermin"];

export function invocationInfo(item) {
  const raw = descOf(item);
  return cache(`${item?.name}|${raw.length}`, () => {
    const text = plain(raw).replace(/\s+([.,)])/g, "$1");
    const label = String(item?.name || "").replace(/\s*\[[^\]]*\]\s*$/, "");
    const parsed = parseInvocationLabel(label);
    const head = `${item?.name} ${text.slice(0, 200)} ${item?.system?.subschool || ""} ${item?.system?.invocationKind || ""}`;
    const inline = /\b(Least|Lesser|Greater|Dark)\s*[;,]\s*(\d+)/i.exec(head);
    const kind = parsed?.blastShape || /blast shape/i.test(head) ? "shape" : parsed?.eldritchEssence || /eldritch essence/i.test(head) ? "essence" : "invocation";
    return {
      name: parsed?.baseName || label.replace(/\s*\(.*\)\s*$/, "").trim(),
      level: parsed?.level || int(inline?.[2]) || int(item?.system?.spellLevel) || 1,
      grade: parsed?.grade || (inline?.[1] || "").toLowerCase(), kind, text,
    };
  });
}

export function isInvocation(item) {
  if (item?.type !== "spell" && item?.type !== "feature") return false;
  return Boolean(parseInvocationLabel(item.name)) || /^invocation$/i.test(String(item.system?.school || "")) || (item.type === "feature" && isInvocationFeature(item));
}

export function invocationsOf(actor) {
  const seen = new Set();
  const out = [];
  for (const item of itemsOf(actor)) {
    if (!isInvocation(item)) continue;
    const info = invocationInfo(item);
    const key = info.name.toLowerCase();
    if (seen.has(key) || /^(eldritch blast|eldritch heal|healing blast|invocations?)$/i.test(key)) continue;
    seen.add(key);
    out.push({ item, ...info, key });
  }
  return out;
}

export const warlockLevel = (actor) => classLevelsForSpecialClasses({ items: itemsOf(actor) }).warlock;
export const blastPenetration = (actor, setup) => {
  const a = actor?.system?.attributes || {};
  return int(a.featProfile?.spellPenetration) + int(a.spellPenetrationBonus ?? a.changeTotals?.spellPenetration) + int(setup?.essence?.pen);
};
export const invocationDc = (actor, level) => 10 + int(level) + abilityMod(actor?.system, "cha") + int(actor?.system?.attributes?.changeTotals?.spellDc);

/** Parse a blast shape. */
export function parseBlastShape(info, level = 1) {
  const t = info.text.replace(/-toot/g, "-foot");
  const s = { key: info.key || info.name.toLowerCase(), name: info.name, level: info.level, mode: "ray", range: 0, area: "", save: "", chain: 0, jump: 30, melee: false, weapon: false };
  let m;
  if ((m = /range of (?:an? |your )?[a-z ]*?(?:blast|attack)[^.]*? to (\d+) f/i.exec(t)) || (m = /increases? (?:the|its) range[^.]*?(\d+) f/i.exec(t))) s.range = int(m[1]);
  if ((m = /(\d+)[- ](?:foot|ft\.?)[- ]?(?:long )?(cone|line)/i.exec(t))) {
    s.mode = "area"; s.range = int(m[1]); s.area = `${m[1]}-ft. ${m[2].toLowerCase()}`;
  } else if ((m = /(\d+)[- ](?:foot|ft\.?)[- ]radius/i.exec(t))) {
    s.mode = "area"; s.area = `${m[1]}-ft.-radius burst${/centered on you|around you|from you/i.test(t) ? " centered on you" : ""}`;
  } else if ((m = /any number of targets[^.]*?within (\d+) f/i.exec(t))) {
    s.mode = "burst"; s.range = int(m[1]); s.area = `${m[1]}-ft.-radius burst centered on you`;
  } else if (/secondary targets?/i.test(t)) {
    s.mode = "chain";
    const per = new RegExp(`one (?:secondary|additional) target per (${NUM}) (?:caster |class )?levels`, "i").exec(t);
    s.chain = per ? Math.max(1, Math.floor(level / (num(per[1]) || 5))) : 1;
    s.jump = int(/within (\d+) f/i.exec(t)?.[1]) || 30;
  } else if (/melee touch attack/i.test(t)) {
    s.mode = "melee"; s.melee = true; s.range = /reach/i.test(t) ? 10 : 5;
  } else if (/hideous blow/i.test(info.name) || /channel your eldritch blast through|in addition to any weapon damage/i.test(t)) {
    s.mode = "weapon"; s.weapon = true;
  }
  if (s.mode === "area" || s.mode === "burst") s.save = parseSave(/(Fortitude|Reflex|Will) sav/i.exec(t)?.[1] || "reflex").ability;
  return s;
}

/** Parse an eldritch essence into a damage type and an on-hit rider. */
export function parseEssence(info, level = 1, choice = "") {
  const t = info.text;
  const e = { key: info.key || info.name.toLowerCase(), name: info.name, level: info.level, type: "", ignoreSr: /ignor\w* spell resistance|not subject to spell resistance|spell resistance does not apply/i.test(t), pen: 0, extra: [], rider: null, choices: [], healsUndead: false, notes: [] };
  const type = /deals (acid|cold|electricity|fire|sonic|force|negative energy) damage/i.exec(t) || /(?:into|becomes?) (acid|cold|electricity|fire|sonic) damage/i.exec(t);
  if (type) e.type = type[1].toLowerCase().replace("negative energy", "negative");
  if (/heals undead/i.test(t)) e.healsUndead = true;
  e.pen = int(/\+(\d+) bonus on caster level checks/i.exec(t)?.[1]);
  const dice = warlockEldritchBlast(level)?.dice || 1;
  let m;
  if ((m = /extra (\d+) points? of damage per die (?:to|against) ([a-z ]+?)(?:s)?(?:[.,]|$)/i.exec(t))) {
    const who = m[2].toLowerCase().split(" ");
    e.extra.push({ formula: String(int(m[1]) * dice), vs: who[who.length - 1], also: who.length > 1 ? who[0] : "" });
  }
  if ((m = /extra (\d+d\d+) points? of damage against creatures of a specific type/i.exec(t))) {
    e.choices = CREATURES;
    e.extra.push({ formula: m[1], vs: CREATURES.includes(choice) ? choice : "undead" });
  } else if ((m = new RegExp(`extra (\\d+d\\d+) points? of (?:[a-z]+ )?damage (?:to|against) (${CREATURES.join("|")})`, "i").exec(t))) {
    e.extra.push({ formula: m[1], vs: m[2].toLowerCase() });
  }

  const body = sentences(t).filter((s) => !/^(for example|if the creature strikes)/i.test(s)).join(" ");
  const save = /(Fortitude|Reflex|Will) sav/i.exec(body);
  const rider = emptyPlan({ hostile: true, save: save ? { ability: parseSave(save[1]).ability, kind: "negates" } : { ability: "", kind: "" } });
  const parsed = parseEffect(body, { level, rider: true, save: rider.save });
  rider.conditions = parsed.conditions;
  rider.changes = parsed.hostile ? parsed.changes : [];
  rider.ability = parsed.ability;
  rider.negativeLevels = parsed.negativeLevels;
  rider.rounds = parsed.rounds;
  if (/living creature/i.test(body)) rider.living = true;
  if (/mind-affecting/i.test(body)) rider.tags = ["mind-affecting"];
  if (/knocked prone/i.test(body) && !rider.conditions.some((c) => c.key === "prone")) rider.conditions.push({ key: "prone", rounds: 0 });
  if ((m = /hurled (\d+d\d+)\s*x\s*(\d+) f/i.exec(body))) rider.special = "push";
  if (rider.special) rider.push = { dice: m[1], per: int(m[2]) };
  if ((m = /damage reduction (?:lowered|reduced) by (\d+)/i.exec(body))) rider.extra.drPenalty = int(m[1]);
  if ((m = /spell resistance (?:lowered|reduced) by (\d+)/i.exec(body))) rider.extra.srPenalty = int(m[1]);
  const dot = /(\d+d\d+) points? of (?:(acid|cold|electricity|fire|sonic) )?damage (?:per round|each round|on (?:the )?following rounds|each subsequent round)/i.exec(body);
  if (dot) {
    const per = new RegExp(`(\\d+) rounds? per (${NUM}) (?:class |caster )?levels`, "i").exec(body);
    rider.extra.dot = { formula: dot[1], type: (dot[2] || e.type).toLowerCase() };
    rider.rounds = per ? Math.max(1, int(per[1]) * Math.floor(level / (num(per[2]) || 1))) : rider.rounds || 1;
  } else if (parsed.extraDamage && !e.extra.length) {
    rider.damage = { ...parsed.extraDamage };
  }
  if (!rider.rounds && (rider.changes.length || hasExtra(rider.extra))) rider.rounds = durationRounds(body, level) || 1;
  if (hasEffect(rider)) e.rider = rider;
  else if (!e.type && !e.extra.length && !e.pen) e.notes.push(sentences(t)[0] || "");
  return e;
}

/** Active shape and essence. `named` forces the invocation that was clicked. */
export function blastSetup(actor, named = "") {
  const level = warlockLevel(actor);
  const st = subState(actor).warlock || {};
  const all = invocationsOf(actor);
  const forced = named ? invocationInfo({ name: named }).name.toLowerCase() : "";
  const hit = all.find((i) => i.key === forced);
  const pick = (kind) => (hit?.kind === kind ? hit : all.find((i) => i.kind === kind && i.key === st[kind]));
  let sh = pick("shape");
  // Until a shape is chosen, a known range-extending shape stays on.
  if (!sh && st.shape === undefined) sh = all.find((i) => i.kind === "shape" && (i.key === "eldritch spear" || parseBlastShape(i, level).mode === "ray" && parseBlastShape(i, level).range));
  const es = pick("essence");
  const shape = sh ? parseBlastShape(sh, level) : null;
  if (shape && !shape.range && shape.key === "eldritch spear") shape.range = 250;
  const essence = es ? parseEssence(es, level, st.bane) : null;
  const blast = warlockEldritchBlast(level);
  return {
    level, blast, shape, essence,
    range: shape?.range || 60,
    srCheck: essence?.ignoreSr ? null : level + int(actor?.system?.attributes?.changeTotals?.casterLevel),
    shapes: all.filter((i) => i.kind === "shape"), essences: all.filter((i) => i.kind === "essence"),
    dc: invocationDc(actor, essence?.level || blast?.spellLevel || 1),
    shapeDc: invocationDc(actor, shape?.level || blast?.spellLevel || 1),
    label: [shape?.name, essence?.name].filter(Boolean).join(" + "),
  };
}

/** Effect plan for an invocation. */
export function invocationPlan(actor, info, choice = "") {
  const level = Math.max(1, warlockLevel(actor));
  const ctx = actorCtx(actor.system, level, { choice });
  const t = info.text;
  const durM = /(?:duration (?:of this (?:ability|invocation) )?is|lasts?(?: for)?|for (?:a period of )?|disperses on its own after|with a duration of|or after|or for)\s+((?:\d+|one|ten|a number of)[^.,;]*?(?:rounds?|minutes?|hours?|days?)(?:\s*(?:per|\/)\s*(?:caster |class |warlock )?level)?)/i.exec(t);
  const rounds = durM ? durationRounds(durM[1], level) : 0;
  const alias = spellAlias(t);
  const form = /you (?:can )?(?:becomes?|transform|take on|assume)\b/i.test(t.slice(0, 250)) && /\byou (?:also )?gain|grants you/i.test(t);
  const plan = parseEffect(t, { ...ctx, rounds, situational: "keep", hostile: form ? false : undefined });
  plan.alias = alias;
  plan.selfOnly = form || /self only|only yourself|target only yourself|grant yourself|affects only you/i.test(t);
  if (form) {
    const later = parseEffect(t, { ...ctx, rounds });
    if (later.hostile && (later.damage || later.conditions.length)) plan.notes.push(`Secondary effect: ${describePlan({ ...later, selfBuff: null })}.`);
  }
  const rad = /(\d+)[- ](?:foot|ft\.?)[- ]radius (?:burst )?(around you|from you|centered on you)?/i.exec(t);
  if (rad && plan.hostile && !alias) { plan.area = `${rad[1]}-ft.-radius spread${rad[2] ? " centered on you" : ""}`; plan.range = `${rad[1]} ft.`; }
  if (rad && !plan.range) plan.range = `${rad[1]} ft.`;

  if (/dispel magic/i.test(alias) || /targeted (?:greater )?dispel/i.test(t)) {
    const per = int(/(\d+) temporary hit points for each spell level/i.exec(t)?.[1]);
    const burn = int(/takes (\d+) points? of damage per level of the spell/i.exec(t)?.[1]);
    return emptyPlan({ hostile: true, special: "dispel", specialOnly: true, amount: Math.min(/greater/i.test(alias) ? 20 : 10, level), devour: per, burn, summary: "dispels effects" });
  }
  if (/dimension door|teleport/i.test(alias)) return emptyPlan({ special: "teleport", specialOnly: true, range: /short|close/i.test(t) ? "close" : "long", summary: "teleports" });

  const saved = /even if the sav\w* [^.]*?succeeds[^.]*\./i.exec(t);
  if (saved) {
    const sp = parseEffect(saved[0], { level });
    plan.savedChanges = sp.changes;
    plan.savedRounds = sp.rounds || 10;
    plan.changes = plan.changes.filter((c) => !sp.changes.some((x) => x.key === c.key && x.formula === c.formula));
  }
  const abil = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) score increases by (\d+)/i.exec(t);
  if (abil && !plan.hostile) plan.changes.push(change(abil[1].slice(0, 3).toLowerCase(), int(abil[2])));
  const defl = /deflection bonus to (?:AC|Armor Class) equal to your (Charisma|Intelligence|Wisdom)/i.exec(t);
  if (defl && !plan.hostile) plan.changes = [...plan.changes.filter((c) => !(c.key === "cha" && c.bonusType === "size")), change("deflection", Math.max(0, ctx.mods[defl[1].slice(0, 3).toLowerCase()]), "deflection")];
  if (/entropic shield/i.test(alias)) {
    return emptyPlan({ self: true, rounds: rounds || level * 10, changes: [change("concealment", 20, "", { note: "ranged" })], summary: "vs ranged attacks" });
  }
  if (plan.hostile && plan.selfBuff) {
    plan.selfBuff.rounds = rounds;
    if (/adjacent to you/i.test(t)) { plan.area = "5-ft.-radius emanation centered on you"; plan.range = "5 ft."; }
  }
  if (plan.hostile && /touched opponent|melee touch|touch attack/i.test(t) && !plan.touch) plan.touch = /ranged touch/i.test(t) ? "ranged" : "melee";
  if (!plan.hostile && hasEffect(plan)) plan.self = plan.selfOnly || !/(?:\ban ally|creature touched|touched creature|willing creature|target creature)/i.test(t);
  if (/see invisible/i.test(t)) plan.notes.push("You see invisible creatures and objects.");
  // Own mechanics win over a loosely cited spell, unless the spell is the main effect.
  const first = sentences(t)[0] || "";
  const leads = alias && plan.hostile && spellAlias(first) === alias && !/except that|in addition/i.test(t.slice(0, 400));
  if (alias && hasEffect(plan) && !leads && !/curse/i.test(alias)) plan.alias = "";
  if (/^(greater )?invisibility$/i.test(alias)) {
    const inv = emptyPlan({ self: plan.selfOnly, rounds: rounds || (/greater/i.test(alias) ? level : level * 10), conditions: [{ key: "invisible", rounds: rounds || (/greater/i.test(alias) ? level : level * 10) }] });
    return inv;
  }
  if (!hasEffect(plan) && rounds) { plan.self = true; plan.track = (sentences(t)[0] || info.name).slice(0, 200); }
  return plan;
}

/** One-line summary of an essence. */
export function describeEssence(e) {
  return [e.type && `${e.type} damage`, e.ignoreSr && "ignores SR", e.pen && `+${e.pen} vs SR`, ...e.extra.map((x) => `+${x.formula} vs ${x.also ? `${x.also} ` : ""}${x.vs}`), e.rider && describePlan(e.rider)].filter(Boolean).join(", ");
}
export function describeShape(s) {
  if (s.mode === "area" || s.mode === "burst") return `${s.area}, Reflex half`.replace("Reflex", { fort: "Fortitude", will: "Will", ref: "Reflex" }[s.save]);
  if (s.mode === "chain") return `jumps to ${s.chain} more`;
  if (s.mode === "melee") return `melee touch ${s.range} ft`;
  if (s.mode === "weapon") return "through a melee weapon";
  return s.range ? `range ${s.range} ft` : "";
}
