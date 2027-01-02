/**
 * Generic parsing of martial maneuver text: strikes, counters, boosts, and stances,
 * plus the recovery rules of the martial adept classes.
 */

import {
  int, num, NUM, slug, change, emptyPlan, hasExtra, hasEffect, readDescription, sentences, parseEffect, parseBonuses, parseTraits,
  parseSave, durationRounds, spellAlias, skillKeysIn, skillLabel, targetKeys, resistKey, descOf, memo, addToFormula, describeChange, describeExtra,
  describePlan, ABILITY_KEYS, ENERGY_TYPES, actorCtx, itemsOf,
} from "./subsystems-effects.mjs";
import { parseMartialManeuver, parseMartialMechanics, martialManeuverKindForActor, actorClassLevel, storedSpecialClass, activeMartialStances } from "./martial-maneuvers.mjs";

export const ADEPTS = ["crusader", "swordsage", "warblade"];
const DEFAULT_ABILITY = { "Diamond Mind": "int", "White Raven": "cha", "Devoted Spirit": "cha", "Desert Wind": "wis", "Shadow Hand": "wis" };
const DT = "(acid|cold|electricity|fire|sonic|force|nonlethal|unholy|holy)";
const AMT = "(\\d+d\\d+(?:\\s*\\+\\s*\\d+(?!d))?|\\d+)";
const cache = memo(300);

/** Initiator level: levels in the adept class plus half of all other levels. */
export function initiatorLevel(actor, itemName = "") {
  const kind = martialManeuverKindForActor(actor, itemName);
  let total = 0;
  for (const i of itemsOf(actor)) if (i?.type === "class") total += Math.max(0, int(i.system?.level));
  const own = kind ? actorClassLevel(actor, kind) : 0;
  if (!total) total = int(actor?.system?.details?.level?.value);
  return Math.max(1, own ? own + Math.floor(Math.max(0, total - own) / 2) : Math.floor(total / 2));
}

export function maneuverDc(parsed, text, mods = {}) {
  const m = /DC (\d+)\s*\+\s*(?:your )?(str|dex|con|int|wis|cha)[a-z]*/i.exec(text);
  const ab = m ? ABILITY_KEYS[m[2].toLowerCase()] : DEFAULT_ABILITY[parsed?.discipline] || "str";
  const base = m ? int(m[1]) : 10 + (int(parsed?.level) || 1);
  return base + int(mods[ab]);
}

function readManeuver(item, parsed) {
  const html = (item?.type === "spell" ? parsed.description : descOf(item)).replace(/<p>\s*<em>[\s\S]*?<\/em>\s*<\/p>/i, "");
  const d = readDescription({ system: { description: html } });
  const paragraphs = d.paragraphs.filter((p) => !/^[^.]{0,40}\d\s*\((Stance|Strike|Boost|Counter)\)/i.test(p) && !/^This (maneuver|stance) is a supernatural ability/i.test(p));
  const body = readDescription({ system: { description: paragraphs.join("\n") } }).body
    .replace(/\bfl ow\b/g, "flow").replace(/([a-z])- aligned/g, "$1-aligned");
  return { headers: d.headers, body, paragraphs };
}

function amount(s, level, extraOnly = false) {
  const rx = new RegExp(`(extra |additional |bonus )?${AMT}\\s*(?:points?\\s*)?(?:of\\s+)?(?:(extra|additional|bonus)\\s+)?(?:${DT}\\s+)?damage`, "i");
  const m = rx.exec(s);
  if (!m) return null;
  const extra = Boolean(m[1] || m[3]);
  if (extraOnly && !extra) return null;
  let formula = m[2].replace(/\s+/g, "");
  const after = s.slice(m.index + m[0].length);
  const per = /^\s*(?:\+|plus)\s*(\d+)(?:\s*points?)?\s*(?:per|\/)\s*(?:initiator |character )?level(?:\s*\(max(?:imum)?(?: of)?\s*\+?(\d+)\))?/i.exec(after);
  if (per) formula = addToFormula(formula, Math.min(per[2] ? int(per[2]) : Infinity, int(per[1]) * level));
  const type = String(m[4] || "").toLowerCase();
  return { formula, type: type === "nonlethal" ? "" : type, nonlethal: type === "nonlethal", extra, after };
}

const isDot = (s) => /each round|per round|at the (?:start|beginning) of (?:its|each of its|his|her|the target's) (?:next )?turns?|each subsequent round/i.test(s);
const alignIn = (s) => (/\bif (?:the|your) (?:target|opponent|foe|enemy) is (?:an? )?(lawful|chaotic|good|evil)/i.exec(s) || /\bif (?:this|your|the) attack hits an? (construct|undead|outsider|dragon|aberration|magical beast)\b/i.exec(s))?.[1]?.toLowerCase() || "";

function levelBonus(s, level) {
  const m = /bonus (?:on|to) ([^.;]{3,60}?) equal to (1\/2 |half |one-half )?your (?:initiator|character) level/i.exec(s);
  if (!m) return [];
  const v = m[2] ? Math.floor(level / 2) : level;
  return v ? targetKeys(m[1].split(/\s(?:against|while|when|for)\s/i)[0]).map((k) => change(k, v)) : [];
}

/** Parse a strike or an attack-style counter. */
function parseStrike(parsed, headers, body, ctx) {
  const level = ctx.level;
  const save = parseSave(headers["saving throw"]);
  const rounds = durationRounds(headers.duration, level);
  const range = headers.range || "";
  const target = headers.target || "";
  const list = sentences(body);
  const out = {
    mode: "melee", attacks: 1, spread: false, mod: 0, acMode: "auto", extra: [], ignoreDr: false, charge: false,
    dc: maneuverDc(parsed, body, ctx.mods), rider: null, selfBuff: null, selfPenalty: [], selfHeal: "", selfTempHp: "", allyBuff: null,
    repeat: 0, full: 0, check: null, checkDamage: 0, trip: null, area: "", range, notes: [],
  };

  const touchR = /ranged touch attack/i.test(body);
  const touchM = /(?:make|succeed on|attempt) an? (?:single |immediate )?melee touch attack/i.test(body);
  const melee = /(?:make|makes|attempt|must make) (?:an? |one |two |three |four |your )?(?:single |successful |immediate |additional |free )?(?:melee |charge )?attacks?|single melee attack|melee attack|charge (?:an opponent|attack)|full attack|shield bash/i.test(body) || /melee/i.test(range);
  if (touchR) out.mode = "rangedTouch";
  else if (touchM) out.mode = "meleeTouch";
  else if (!melee || (headers.area && !/melee/i.test(range) && !/charge/i.test(body))) out.mode = "effect";

  if (/is a touch attack|as a touch attack|resolved as a (?:melee )?touch attack/i.test(body)) out.acMode = "touch";
  if (/(?:must|you) charge an opponent|must make a charge attack|make a charge attack|resolve your charge attack/i.test(body)) { out.charge = true; out.mod += 2; }
  const full = /full attack action (two|three) times|make (two|three) full attacks/i.exec(body);
  if (full) out.full = num(full[1] || full[2]);
  else if (/(?:you can|you may|you) (?:make|take) a full attack/i.test(body)) out.full = 1;
  if (out.full && /one additional attack/i.test(body)) out.extraAttack = 1;
  const many = new RegExp(`make (${NUM}) (?:separate )?(?:melee )?attacks`, "i").exec(body);
  if (many && num(many[1]) > 1) { out.attacks = num(many[1]); out.spread = /different|each against/i.test(body); }
  if (/attack with both weapons|an attack with each weapon|attack with each of your weapons/i.test(body)) { out.attacks = 2; out.twoWeapons = true; }
  if (/(?:every|each|all) (?:adjacent )?(?:opponent|foe|enem)/i.test(`${target} ${body}`) && /attacks? against (?:every|each|all)|all adjacent/i.test(`${target} ${body}`)) { out.spread = true; out.all = true; }
  if (/each time you exit a square adjacent/i.test(body)) { out.spread = true; out.all = true; }
  const rep = /another attack[^.]*?with a -(\d+) penalty/i.exec(body);
  if (rep && /additional -\d+ penalty|continue to make additional attacks/i.test(body)) out.repeat = int(rep[1]);
  if (/(?:overcomes?|ignores?|bypasses?) (?:all |the [a-z']+ |its |any )?(?:damage reduction|DR)/i.test(body)) out.ignoreDr = true;

  if (/concentration check/i.test(body) && /AC/.test(body) && /if your (?:concentration )?check succeeds/i.test(body)) {
    out.check = { skill: "con", failMod: -int(/check fails[^.]*?-(\d+) penalty/i.exec(body)?.[1]) || 0, extra: [], mult: 1, flat: false };
  }
  const gate = /(?:attempt|make) an? (?:DC (\d+) )?([A-Z][a-z]+) check/.exec(body);
  if (!out.check && gate && skillKeysIn(gate[2])[0] && (gate[1] || /AC/.test(body)) && /if (?:this|the|your)[^.]*check succeeds/i.test(body)) {
    out.check = { skill: skillKeysIn(gate[2])[0], dc: int(gate[1]), failMod: 0, extra: [], mult: 1, flat: false, gate: /check succeeds, you can (?:then )?make/i.test(body) };
  }
  const cd = /deal damage equal to (?:(\d+) ?x |twice |double )?(?:the|your) (?:concentration )?check(?:'s)? result/i.exec(body);
  if (cd) out.checkDamage = int(cd[1]) || (/twice|double/i.test(cd[0]) ? 2 : 1);
  if (/trip attempt/i.test(body)) out.trip = { bonus: int(/\+(\d+) bonus on the (?:ability |trip )?check/i.exec(body)?.[1]) };

  const riderText = [];
  const selfText = [];
  let onSave = null;
  let failed = null;
  for (const s of list) {
    const inCheck = out.check && !out.check.gate && /check succeeds/i.test(s);
    if (out.check && /check fails/i.test(s)) continue;
    if (/^for (?:each|every)\b/i.test(s) || /(?:penalty|bonus) on (?:this|the|that) save/i.test(s) || /for each negative level|negative levels? (?:imposes|gives)|each negative level/i.test(s)) continue;
    const expose = /(?:opponents|enemies|foes)[^.]*gain an? \+(\d+) (?:[a-z]+ )?bonus on attack rolls against you/i.exec(s);
    if (expose) { out.selfPenalty.push(change("ac", -int(expose[1]))); continue; }
    if (/you are considered flat-footed/i.test(s)) { out.selfFlat = true; continue; }
    const vs = alignIn(s);
    const flatNow = /flat-footed (?:against|for) (?:this|your|the)|(?:is|are|considered|treated as|caught) flat-footed against/i.test(s);
    if (flatNow) { if (inCheck) out.check.flat = true; else out.acMode = "flatFooted"; }

    const atk = /\+(\d+) (?:[a-z]+ )?bonus on (?:this|your|each|the|these|that|all)? ?(?:of these )?(?:melee |charge )?attack/i.exec(s);
    const pen = /(?:take|with|made with|at) an? -(\d+) penalty(?: on (?:each|this|your|the|that) (?:melee )?attack)?/i.exec(s);
    if (atk && !/all(?:y|ies)[^.]*gain|allies gain|against you/i.test(s)) { if (vs) out.vsMod = { vs, mod: int(atk[1]) }; else out.mod += int(atk[1]); }
    else if (pen && !out.repeat && /attack/i.test(s) && !/penalty (?:to|on) (?:ac|armor|sav|fort|ref|will|speed)/i.test(s) && !/(?:target|opponent|foe|creature) (?:takes|suffers)/i.test(s) && !/-\d+ penalty (?:to|on) (?!each|this|your attack|the attack|that attack)/i.test(s)) out.mod -= int(pen[1]);

    if (inCheck) {
      const mult = /(double|twice|triple|three times|four times) (?:your )?(?:normal )?(?:melee )?damage/i.exec(s);
      if (mult) out.check.mult = /four/i.test(mult[1]) ? 4 : /tri|three/i.test(mult[1]) ? 3 : 2;
    }
    if (/allies[^.]*gain|your allies (?:gain|receive)/i.test(s) && !/you and/i.test(s)) {
      const rows = parseBonuses(s, { level, mods: ctx.mods, situational: "keep" });
      if (rows.length) { out.allyBuff = { changes: rows, rounds: durationRounds(s, level) || 1 }; continue; }
    }
    const healSpell = /benefits? of an? ([a-z ]+?) spell/i.exec(s);
    if (healSpell && /heal|cure/i.test(healSpell[1])) { out.healAlias = healSpell[1].toLowerCase(); continue; }
    if (/\bheals?\b|\bcures?\b/i.test(s) && /\d/.test(s)) {
      const h = parseEffect(s, { level, hostile: false });
      if (h.heal) { out.selfHeal ||= h.heal; continue; }
    }
    if (/you (?:also )?(?:gain|receive)[^.]*temporary hit points/i.test(s)) {
      const perNeg = /(\d+) temporary hit points (?:for each|per) negative level/i.exec(s);
      if (perNeg) { out.tempPerNegative = int(perNeg[1]); continue; } out.selfTempHp ||= parseEffect(s, { level, hostile: false }).tempHp; continue; }
    if (/\byou (?:also )?(?:take|suffer|incur) an? -\d+ (?:[a-z]+ )?penalty (?:to|on) (?:your )?(?:ac|armor|sav|fort|ref|will|melee)/i.test(s)) {
      out.selfPenalty.push(...parseBonuses(s, { level, penalties: true, onlyPenalties: true, situational: "keep" }));
      continue;
    }
    if (/\byou (?:also )?(?:gain|receive)|grants? you/i.test(s) && !/negative level/i.test(s) && !atk) { selfText.push(s); continue; }

    const a = amount(s, level);
    if (a && out.mode === "melee") {
      const row = { formula: a.formula, type: a.type, label: parsed.name };
      if (vs) row.vs = vs;
      if (inCheck) { out.check.extra.push(row); continue; }
      if (isDot(s)) { out.dot = { formula: a.formula, type: a.type, rounds: durationRounds(s, level) || rounds || 1 }; continue; }
      if (/if (?:the target|it|she|he|your opponent) fails|on a failed save/i.test(s)) { failed = row; continue; }
      if (/if (?:her|his|its|the|the target's) sav\w* (?:throw )?(?:succeeds|is successful)|on a successful save|if (?:it|she|he|the target) succeeds/i.test(s)) { onSave = row; continue; }
      if (!out.extra.length && !/you take/i.test(s)) out.extra.push(row);
      else if (out.extra.length && /if [^.]*hit points/i.test(s)) out.notes.push(s);
    } else if (a && out.trip) {
      out.trip.damage ||= a.formula;
    }
    riderText.push(s);
  }

  let text = riderText.join(" ")
    .replace(/speed (?:is reduced|decreases|is decreased) by (\d+) feet/gi, "takes a -$1-foot penalty to speed")
    .replace(/(?:drops|reduces|reduce) (?:the target's|its|his|her|your opponent's) speed to 0 feet|speed (?:is reduced|drops) to 0/gi, "the target is immobilized")
    .replace(/falling prone/gi, "the target falls prone")
    .replace(/unable to take any actions/gi, "dazed")
    .replace(/(?:unable to take|lose its ability to take) a standard action/gi, "staggered")
    .replace(/(?:lose its ability to take|unable to take) a move action/gi, "the target is immobilized")
    .replace(/(?:knock(?:s|ed|ing)?|trip(?:s|ped)?) (?:it|him|her|them|the target|your opponent|the creature|your foe|the opponent) prone/gi, "the target falls prone");
  const flat = /(?:become|becomes|be|is|rendered|considered|treated as|left) flat-footed (?:for|until)|(?:or|and) (?:is |be |become )?flat-footed/i.test(text);
  const rider = parseEffect(text, { ...ctx, save, rounds, rider: out.mode === "melee" });
  if (out.mode === "melee") {
    delete rider.extraDamage;
    rider.damage = null;
    rider.touch = "";
    if (failed) {
      rider.damage = { formula: failed.formula, type: failed.type, dr: !failed.type && !out.ignoreDr };
    }
    if (onSave) rider.savedDamage = onSave.formula;
    if (out.dot && !out.charge) rider.extra.dot = { formula: out.dot.formula, type: out.dot.type };
    if (rider.conditions.some((c) => c.key === "restrained")) {
      rider.conditions = rider.conditions.filter((c) => c.key !== "restrained");
      rider.extra.immobile = true;
    }
    if (flat) rider.extra.flatFooted = true;
    if (!rider.hostile) { rider.changes = []; rider.extra = { ...(out.dot && !out.charge ? { dot: rider.extra.dot } : {}), ...(flat ? { flatFooted: true } : {}), ...(/immobilized/.test(text) ? { immobile: true } : {}) }; }
    rider.hostile = true;
    rider.heal = "";
    rider.tempHp = "";
    delete rider.selfBuff; delete rider.selfHeal; delete rider.selfTempHp; delete rider.cure;
    if (!rider.save.ability) {
      const sv = /\b(Fortitude|Reflex|Will) sav/i.exec(text);
      if (sv) rider.save = { ability: parseSave(sv[1]).ability, kind: "negates" };
    }
    if (rider.save.ability && rider.damage && !rider.savedDamage && rider.save.kind === "partial") rider.damage.always = true;
    rider.rounds ||= out.dot?.rounds || 1;
    for (const c of rider.conditions) if (!c.rounds && c.key !== "prone") c.rounds = rider.rounds;
    if (hasEffect(rider)) out.rider = rider;
  } else {
    if (out.trip) { rider.damage = null; rider.conditions = []; }
    rider.hostile = rider.hostile || Boolean(out.trip);
    rider.touch = out.mode === "rangedTouch" ? "ranged" : out.mode === "meleeTouch" ? "melee" : "";
    if (flat) rider.extra.flatFooted = true;
    if (rider.hostile && !rider.save.ability) {
      const sv = /\b(Fortitude|Reflex|Will) sav/i.exec(text);
      if (sv) rider.save = { ability: parseSave(sv[1]).ability, kind: /half/i.test(text) ? "half" : "negates" };
    }
    if (rider.save.kind === "partial" && rider.damage && !hasEffect({ ...rider, damage: null })) rider.save.kind = "half";
    if (rider.hostile && !rider.rounds && (rider.changes.length || hasExtra(rider.extra) || rider.conditions.length)) rider.rounds = 1;
    for (const c of rider.conditions) if (!c.rounds && c.key !== "prone") c.rounds = rider.rounds || 1;
    out.rider = rider;
    out.area = areaText(headers, body);
    if (/living/i.test(target)) rider.living = true;
  }
  const self = selfText.join(" ");
  const selfChanges = parseBonuses(self, { level, mods: ctx.mods, landSpeed: ctx.landSpeed, situational: "keep" }).filter((c) => !/attack/i.test(c.key));
  const selfExtra = parseTraits(self);
  if (selfChanges.length || hasExtra(selfExtra)) out.selfBuff = { changes: selfChanges, extra: selfExtra, rounds: rounds || durationRounds(self, level) || 1 };
  if (out.charge) out.selfPenalty.push(change("ac", -2));
  if (out.check?.gate && !out.rider && !out.extra.length) out.notes.push("A failed check leaves only a normal attack.");
  if (!hasEffect(out.rider) && !out.extra.length && !out.check && !out.trip && !out.selfBuff && !out.selfHeal && !out.allyBuff && !out.full && !out.checkDamage) {
    const key = list.filter((s) => /as part of|if (?:this|your|the|it)|in addition|must|cannot|can't/i.test(s)).slice(0, 3).join(" ");
    if (key) out.notes.push(key);
  }
  return out;
}

function areaText(headers, body) {
  const a = headers.area || "";
  const ft = int(/(\d+)/.exec(headers.range || "")?.[1]);
  if (/^cone/i.test(a)) return `${ft || 15}-ft. cone-shaped burst`;
  if (/^line/i.test(a)) return `${ft || 30}-ft. line`;
  const line = /(\d+)-ft\.? line/i.exec(a);
  if (line) return `${line[1]}-ft. line`;
  if (a && /\d/.test(a) && !/square/i.test(a)) return a.replace(/centered on you/i, "centered on you");
  if (a && /special/i.test(a)) {
    const m = /(\d+)-foot[- ]radius/i.exec(body);
    if (m) return `${m[1]}-ft.-radius burst`;
  }
  return "";
}

function parseCounter(parsed, headers, body, ctx) {
  const out = { kind: "text", dc: maneuverDc(parsed, body, ctx.mods), notes: [] };
  const skill = /(?:make|roll|attempt) an? ([A-Za-z ]+?) check instead of (?:the|a|that|your) (Fortitude|Reflex|Will)/i.exec(body)
    || /replace (?:a|your|the) (Fortitude|Reflex|Will) sav\w* (?:throw )?with an? ([A-Za-z ]+?) check/i.exec(body);
  if (skill) {
    const flip = /replace/i.test(skill[0]);
    const key = skillKeysIn(flip ? skill[2] : skill[1])[0];
    if (key) return { ...out, kind: "skillSave", skill: key, save: parseSave(flip ? skill[1] : skill[2]).ability };
  }
  const acSkill = /replace your (?:AC|armor class) with the result of an? ([A-Za-z ]+?) check/i.exec(body);
  if (acSkill && skillKeysIn(acSkill[1])[0]) return { ...out, kind: "skillAc", skill: skillKeysIn(acSkill[1])[0] };
  if (/reroll an? sav/i.test(body)) return { ...out, kind: "rerollSave" };
  if (/bonus on (?:that|the|a|your|one) sav\w*(?: throw)? equal to your initiator level/i.test(body)) return { ...out, kind: "saveBonus", bonus: ctx.level };
  const sb = /\+(\d+) (?:[a-z]+ )?bonus on (?:that|the|a|your|one|a single) (?:(Fortitude|Reflex|Will) )?sav/i.exec(body);
  if (sb) return { ...out, kind: "saveBonus", bonus: int(sb[1]), save: sb[2] ? parseSave(sb[2]).ability : "" };
  if (/opposed attack roll|oppose that attack by making an attack roll|(?:greater|higher) than your (?:foe's|opponent's|enemy's) attack roll|attack roll[^.]*opposed/i.test(body)) {
    return { ...out, kind: "parry", mod: -int(/-(\d+) penalty on (?:this|your|that) (?:attack )?roll/i.exec(body)?.[1]) || 0 };
  }
  const ab = /opposed (strength|dexterity|constitution)(?: or (strength|dexterity|constitution))? check/i.exec(body);
  if (ab) return { ...out, kind: "opposed", abilities: [ab[1], ab[2]].filter(Boolean).map((k) => ABILITY_KEYS[k.toLowerCase()]) };
  const shield = /shield's (?:AC|shield) bonus \+ ?(\d+)/i.exec(body);
  if (shield) return { ...out, kind: "ac", bonus: int(shield[1]), shield: true, ally: true };
  const ac = /\+(\d+) (?:([a-z]+) )?bonus to (?:your )?(?:AC|armor class)/i.exec(body);
  if (ac) return { ...out, kind: "ac", bonus: int(ac[1]), type: String(ac[2] || "").toLowerCase(), ally: /ally/i.test(headers.target || "") };
  if (/become incorporeal/i.test(body)) return { ...out, kind: "incorporeal" };
  if (/(?:immediate|free) (?:melee )?(?:touch )?attack|make an? (?:single )?(?:melee )?(?:touch )?attack against|attempt a shield bash/i.test(body)) {
    const strike = parseStrike(parsed, headers, body, ctx);
    if (/next attack automatically misses/i.test(body)) {
      strike.rider ??= emptyPlan({ hostile: true, rounds: 1 });
      strike.rider.extra.missChance = 100;
    }
    return { ...out, kind: "riposte", strike };
  }
  const plan = parseEffect(body, { ...ctx, rounds: durationRounds(headers.duration, ctx.level) || 1, save: parseSave(headers["saving throw"]), hostile: /personal/i.test(headers.range || "") ? false : undefined });
  if (hasEffect(plan)) { if (!plan.hostile) plan.self = true; return { ...out, kind: "effect", plan }; }
  return out;
}

/** Passive effects of a stance or boost. */
function parsePassive(parsed, headers, body, paragraphs, ctx, { boost = false } = {}) {
  const level = ctx.level;
  const toggle = `sub-${slug(parsed.name)}`;
  const changes = [];
  const extra = {};
  const add = (rows) => { for (const r of rows) if (!changes.some((c) => c.key === r.key && (c.condition || "") === (r.condition || ""))) changes.push(r); };
  const sneak = /sneak attack[^.]*?(\d+)d6/i.exec(body);
  if (sneak) add([change("sneakDice", int(sneak[1]))]);

  // Rank table: "determined by your ranks in Tumble" followed by "4-8 / 5".
  const rankSkill = /ranks in ([A-Za-z ]+?)(?:[.,]|$| )/i.exec(body);
  const rankEnergy = new RegExp(`resistance to ${DT}|${DT} resistance`, "i").exec(body);
  let tabled = false;
  if (rankSkill && rankEnergy) {
    const key = skillKeysIn(body.slice(rankSkill.index, rankSkill.index + 40))[0];
    const energy = (rankEnergy[1] || rankEnergy[2]).toLowerCase();
    const ranks = int(ctx.ranks?.[key]);
    for (const p of paragraphs) {
      const m = /^(\d+)\s*(?:-\s*(\d+)|\+)\s*\/?\s*(\d+|immunity)/i.exec(p.trim());
      if (!m) continue;
      tabled = true;
      if (ranks < int(m[1]) || (m[2] && ranks > int(m[2]))) continue;
      if (/imm/i.test(m[3])) extra.immunities = [energy];
      else if (ENERGY_TYPES.includes(energy)) add([change(resistKey(energy), int(m[3]))]);
    }
  }

  for (const raw of sentences(body)) {
    let s = raw.replace(/^(?:while|as long as|so long as|when|whenever) you(?:'re| are| remain)? in this stance,?\s*/i, "")
      .replace(/,?\s*(?:while|as long as|so long as) you (?:are|remain) in this stance/i, "")
      .replace(/^(?:until the end of your turn|for the rest of your turn|when you (?:initiate|enter|activate) this (?:maneuver|boost|stance)),?\s*/i, "");
    if (/^(for example|for instance)/i.test(s)) continue;
    if (sneak && /sneak attack/i.test(s)) continue;
    if (tabled && /ranks in/i.test(s)) continue;
    const a = amount(s, level);
    if (/(?:hits?|strikes?|hitting|striking|attacks) you\b/i.test(s) && a && !/you deal/i.test(s)) { extra.retaliate ??= { formula: a.formula, type: a.type }; continue; }
    if (/\bheals?\b/i.test(s) && a && /each (?:time|successful)|whenever|with each/i.test(s)) {
      extra.healOnHit = a.formula;
      extra.scope = "melee";
      const vs = /against an? (evil|good|lawful|chaotic)/i.exec(s);
      if (vs) extra.healVs = vs[1].toLowerCase();
      continue;
    }
    if (a?.extra && /attack|strike|hit|weapon/i.test(s)) {
      if (!extra.extraDamage && !/^(if|when|whenever|each time)\b/i.test(s)) extra.extraDamage = [{ formula: a.formula, type: a.type, scope: /ranged/i.test(s) && !/melee/i.test(s) ? "ranged" : "melee", label: parsed.name }];
      continue;
    }
    if (/(?:opponent|enemy|foe|creature|attacker)s?[^.]*\b(?:takes?|suffers?|incurs?) an? -\d+/i.test(s)) continue;
    if (!boost && /^(?:if [^,]*, )?(?:all |any )?(?:your )?allies/i.test(s) && !/you and/i.test(s)) {
      if (!/saves/i.test(s)) continue;
      s = s.split(/,? or a \+/i)[0];
    }
    if (/one size (?:category )?larger/i.test(s) && /damage/i.test(s)) extra.weapon = { ...extra.weapon, sizeSteps: 1, scope: "melee" };
    const reach = /reach increases by (\d+) feet|increases your reach by (\d+) feet/i.exec(s);
    if (reach) extra.reach = int(reach[1] || reach[2]);
    const fixed = /your speed becomes (\d+) feet/i.exec(s);
    if (fixed) extra.fixedSpeed = int(fixed[1]);
    const stackMiss = /each time an opponent misses you[^.]*\+(\d+) dodge bonus/i.exec(s);
    if (stackMiss) { extra.acOnMiss = int(stackMiss[1]); continue; }
    if (/stacks with each successful critical/i.test(body)) {
      const st = /\+(\d+) bonus on attack rolls and damage rolls/i.exec(s);
      if (st) { extra.onCritStack = int(st[1]); continue; }
    }
    s = s.replace(/(strength|dexterity)(?: or (?:strength|dexterity))? checks/gi, "ability checks");
    if (/(?:do not|don't|ignore) (?:take )?the -\d+ penalty/i.test(s)) continue;
    const charge = /charg/i.test(s);
    const gate = { toggle };
    const lb = levelBonus(s, level);
    if (lb.length) {
      for (const r of lb) {
        if (charge && /damage|attack/i.test(r.key)) r.condition = "vs:charge";
        else if (/\b(if|when|whenever|flank)/i.test(s) || /\b(if|when|whenever)\b/i.test(raw.replace(/when you are in this stance/i, ""))) r.condition = `toggle:${toggle}`;
      }
      add(lb);
      continue;
    }
    const situational = /\b(?:if|when|whenever|each time|each successful|with each|for each|the next|your next)\b/i.test(s) || /stacks with each/i.test(body) && /attack rolls and damage/i.test(s);
    const rows = parseBonuses(s, { level, mods: ctx.mods, landSpeed: ctx.landSpeed, penalties: true, situational: boost ? "keep" : "toggle", toggle });
    if (!boost && /against all other/i.test(s)) {
      for (const r of rows) {
        delete r.condition;
        const t = changes.find((c) => c.key === "ac" && c.condition);
        if (t) t.formula = String(int(t.formula) - int(r.formula));
      }
    }
    else if (situational && !boost) for (const r of rows) if (!r.condition) r.condition = `toggle:${gate.toggle}`;
    add(rows);
    const t = parseTraits(s);
    delete t.energyChoice;
    if (t.immunities) extra.immunities = [...new Set([...(extra.immunities || []), ...t.immunities])];
    if (t.traits) extra.traits = { ...extra.traits, ...t.traits };
    if (t.senses) extra.senses = { ...extra.senses, ...t.senses };
  }
  return { changes, extra };
}

function parseBoost(parsed, headers, body, paragraphs, ctx) {
  const level = ctx.level;
  const endOfTurn = /end of (?:your )?turn/i.test(headers.duration || "") || /(?:until the end|for the rest) of your turn/i.test(body);
  const rounds = endOfTurn ? 1 : durationRounds(headers.duration, level);
  const out = { rounds, endOfTurn, dc: maneuverDc(parsed, body, ctx.mods), notes: [] };
  const init = /initiative count (?:improves|increases) by (\d+)/i.exec(body);
  if (init) return { ...out, initiative: int(init[1]) };
  if (/initiative count (?:immediately )?equals your initiative count/i.test(body)) return { ...out, allyInitiative: true };
  const more = new RegExp(`make (${NUM}) (?:additional|extra) attacks?`, "i").exec(body);
  if (more) out.extraAttacks = num(more[1]);
  else if (/make a free attack/i.test(body)) out.extraAttacks = 1;
  const rend = paragraphs.map((p) => /^(\d+)\+?\s*\/\s*(\d+d\d+)/.exec(p.trim())).filter(Boolean);
  if (rend.length && /rend/i.test(body)) return { ...out, changes: [], extra: { rend: Object.fromEntries(rend.map((m) => [m[1], m[2]])) } };
  const healX = /heal (?:a number of )?hit points equal to (?:(\d+) ?x |twice )?your (?:initiator |character )?level/i.exec(body);
  if (healX) return { ...out, heal: String(level * (int(healX[1]) || (/twice/i.test(healX[0]) ? 2 : 1))), halfHp: /half or fewer/i.test(body) };
  const area = areaText(headers, body);
  const save = parseSave(headers["saving throw"]);
  if (save.ability) {
    const plan = parseEffect(body, { ...ctx, save, rounds, rider: true });
    delete plan.extraDamage;
    plan.hostile = true;
    plan.touch = "";
    if (hasEffect(plan)) return { ...out, plan, area };
  }
  const sk = /(?:make|attempt) an? ([A-Za-z]+) check as a swift action/i.exec(body);
  if (sk && skillKeysIn(sk[1])[0]) out.skill = skillKeysIn(sk[1])[0];
  const { changes, extra } = parsePassive(parsed, headers, body, paragraphs, ctx, { boost: true });
  if (/(?:turn|become) invisible/i.test(body)) out.invisible = true;
  if (/deal (fire|cold|acid|electricity|sonic) damage equal to your normal/i.test(body)) extra.damageType = /deal (fire|cold|acid|electricity|sonic) damage equal/i.exec(body)[1].toLowerCase();
  const h = parseEffect(body, { ...ctx, hostile: false });
  if (h.heal) out.heal = h.heal;
  if (h.tempHp) out.tempHp = h.tempHp;
  if (h.cure) out.cure = h.cure;
  out.changes = changes;
  out.extra = extra;
  const allies = /(?:you and )?all(?:y|ies|ied)[^.]{0,40}?within (\d+)/i.exec(`${headers.target || ""} ${body}`);
  if (allies || /allies within range/i.test(body)) out.allies = int(allies?.[1]) || int(/(\d+)/.exec(headers.range || "")?.[1]) || 30;
  if (!changes.length && !hasExtra(extra) && !out.invisible && !out.extraAttacks) out.alias = spellAlias(body);
  return out;
}

function parseStance(parsed, headers, body, paragraphs, ctx) {
  const { changes, extra } = parsePassive(parsed, headers, body, paragraphs, ctx);
  // item-bonuses already applies the basic stance numbers.
  const base = parseMartialMechanics(parsed.description);
  const covered = (c) => (base.ac && c.key === "ac") || (base.dodge && c.key === "dodge") || (base.meleeAttack && /attack$/i.test(c.key)) || (base.meleeDamage && /damage$/i.test(c.key));
  if (base.extraDamage && !extra.extraDamage && !extra.retaliate && !/\b(if|when|whenever|each time)\b/i.test(body.replace(/(?:when|whenever) you are in this stance/gi, ""))) extra.extraDamage = [{ formula: base.extraPerInitiator ? `${base.extraDamage}+${ctx.level}` : base.extraDamage, type: "", scope: "melee", label: parsed.name }];
  return { changes: changes.filter((c) => !covered(c)), extra, base };
}

/** Full parsed mechanics for one maneuver item. */
export function maneuverEffects(item, ctx = { level: 1, mods: {} }) {
  const parsed = parseMartialManeuver(item);
  if (!parsed) return null;
  const c = { level: Math.max(1, int(ctx.level) || 1), mods: ctx.mods || {}, landSpeed: ctx.landSpeed || 30, ranks: ctx.ranks || {} };
  const key = `${parsed.name}|${parsed.description.length}|${parsed.description.slice(-40)}|${c.level}|${Object.values(c.mods).join(",")}|${c.landSpeed}|${/ranks in/i.test(parsed.description) ? JSON.stringify(c.ranks) : ""}`;
  return structuredClone(cache(key, () => {
    const { headers, body, paragraphs } = readManeuver(item, parsed);
    const out = { name: parsed.name, type: parsed.type, level: parsed.level, discipline: parsed.discipline, action: headers["initiation action"] || "", body, headers };
    if (parsed.stance) out.stance = parseStance(parsed, headers, body, paragraphs, c);
    else if (parsed.type === "counter") out.counter = parseCounter(parsed, headers, body, c);
    else if (parsed.type === "boost") out.boost = parseBoost(parsed, headers, body, paragraphs, c);
    else out.strike = parseStrike(parsed, headers, body, c);
    return out;
  }));
}

export function martialCtx(actor, item, system = actor?.system) {
  const ranks = {};
  for (const [k, s] of Object.entries(system?.skills || {})) if (int(s?.ranks)) ranks[k] = int(s.ranks);
  return actorCtx(system, initiatorLevel(actor, item?.name), { ranks });
}

/** Effects of every active stance on an actor. */
export function activeStanceEffects(actor, system = actor?.system) {
  return activeMartialStances(actor).map((item) => {
    const fx = maneuverEffects(item, martialCtx(actor, item, system));
    return { name: item.name, changes: fx.stance.changes.map((c) => ({ ...c, source: item.name })), extra: fx.stance.extra };
  });
}

export function describeManeuver(fx) {
  if (!fx) return "";
  const rows = (c = [], x = {}) => [...c.map(describeChange), ...describeExtra(x)];
  const dmg = (list) => list.map((d) => `+${d.formula}${d.type ? ` ${d.type}` : ""} damage${d.vs ? ` vs ${d.vs}` : ""}`);
  if (fx.stance) {
    const b = fx.stance.base;
    return [b.ac && `${b.ac > 0 ? "+" : ""}${b.ac} AC`, b.dodge && `+${b.dodge} dodge AC`, b.meleeAttack && `+${b.meleeAttack} melee attack`, b.meleeDamage && `+${b.meleeDamage} melee damage`, ...rows(fx.stance.changes, fx.stance.extra)].filter(Boolean).join(", ");
  }
  if (fx.boost) {
    const b = fx.boost;
    return [b.initiative && `+${b.initiative} initiative`, b.allyInitiative && "moves an ally in initiative", b.extraAttacks && `${b.extraAttacks} extra attack(s)`, b.heal && `heals ${b.heal}`, b.tempHp && `${b.tempHp} temp HP`,
      b.invisible && "invisible", b.skill && `${skillLabel(b.skill)} check`, b.plan && describePlan(b.plan), ...rows(b.changes, b.extra)].filter(Boolean).join(", ");
  }
  if (fx.counter) {
    const c = fx.counter;
    return { skillSave: "skill check replaces a save", skillAc: "skill check replaces AC", rerollSave: "reroll a save", saveBonus: `+${c.bonus} on one save`, parry: "opposed attack roll", opposed: "opposed ability check",
      ac: `+${c.bonus}${c.shield ? " + shield" : ""} AC`, incorporeal: "incorporeal", riposte: c.strike ? describeManeuver({ strike: c.strike }) || "immediate attack" : "", effect: c.plan ? describePlan(c.plan) : "" }[c.kind] || "";
  }
  const s = fx.strike;
  return [s.charge && "charge", s.mod && `${s.mod > 0 ? "+" : ""}${s.mod} attack`, s.attacks > 1 && `${s.attacks} attacks`, s.all && "attacks each foe", s.full && `${s.full} full attack(s)`, s.repeat && `repeat at -${s.repeat}`,
    s.acMode === "touch" && "touch attack", s.acMode === "flatFooted" && "target flat-footed", ...dmg(s.extra), s.ignoreDr && "ignores DR",
    s.check && `${skillLabel(s.check.skill)} check${s.check.gate ? " required" : ""}: ${[...dmg(s.check.extra), s.check.mult > 1 && `x${s.check.mult} damage`, s.check.flat && "target flat-footed"].filter(Boolean).join(", ")}`.replace(/: $/, ""),
    s.checkDamage && `damage = ${s.checkDamage > 1 ? `${s.checkDamage}x ` : ""}Concentration check`, s.trip && "trip attempt", s.rider && describePlan(s.rider),
    s.selfHeal && `heals ${s.selfHeal}`, s.healAlias && `as ${s.healAlias}`, s.selfTempHp && `${s.selfTempHp} temp HP`, s.selfBuff && `you: ${rows(s.selfBuff.changes, s.selfBuff.extra).join(", ")}`,
    s.allyBuff && `allies: ${rows(s.allyBuff.changes).join(", ")}`, ...rows(s.selfPenalty)].filter(Boolean).join(", ");
}

/* ---------- recovery ---------- */

export function crusaderGrantedCount(level) {
  return level >= 20 ? 4 : level >= 10 ? 3 : 2;
}

function pick(list, n, rng) {
  const pool = [...list];
  const out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  return out;
}

/** Start a crusader's cycle: a few readied maneuvers are granted, the rest withheld. */
export function crusaderDeal(readied, level, rng = Math.random) {
  return { granted: pick(readied, crusaderGrantedCount(level), rng), expended: [], refreshed: false };
}

/** End of a crusader's turn: grant one withheld maneuver, or refresh everything when none remain. */
export function crusaderAdvance(readied, granted, expended, level, rng = Math.random) {
  const has = (list, n) => list.some((x) => x.toLowerCase() === n.toLowerCase());
  const kept = granted.filter((g) => has(readied, g));
  const withheld = readied.filter((n) => !has(kept, n) && !has(expended, n));
  if (!withheld.length) return { ...crusaderDeal(readied, level, rng), refreshed: true };
  return { granted: [...kept, ...pick(withheld, 1, rng)], expended: [...expended], refreshed: false };
}

export function martialLists(actor, kind) {
  const s = storedSpecialClass(actor, kind);
  const arr = (v) => (Array.isArray(v) ? [...v] : []);
  return { known: arr(s.maneuversKnown), readied: arr(s.maneuversReadied), expended: arr(s.maneuversExpended), stances: arr(s.stancesKnown) };
}
