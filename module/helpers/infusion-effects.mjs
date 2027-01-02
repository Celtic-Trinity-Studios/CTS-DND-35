/**
 * Generic effects for artificer infusions, read from imported text,
 * plus item creation and Use Magic Device helpers.
 */

import {
  int, num, NUM, clamp, itemsOf, descOf, readDescription, parseSave, durationRounds, parseEffect, parseBonuses, emptyPlan, change,
  hasEffect, hasExtra, sentences, spellAlias, memo, ENERGY_TYPES, resistKey, addToFormula, abilityMod,
} from "./subsystems-effects.mjs";
import { isArtificerInfusion, infusionTargetNeed, infusionEnhancementBonus } from "./infusion-items.mjs";
import { infusionChoiceEquivalent } from "./infusion-choices.mjs";
import { WEAPON_ENHANCEMENTS, ARMOR_ENHANCEMENTS, BANE_TYPES, baneTags } from "./enhancements-materials.mjs";
import { craftQuote, CRAFT_FEATS } from "./crafting-rules.mjs";
import { classLevelsForSpecialClasses } from "./special-classes.mjs";

const cache = memo(300);
const CREATURES = BANE_TYPES.slice(0, 15);
const LOSE = [[/critical/, "critical"], [/sneak/, "sneak"], [/stun/, "stun"], [/ability damage/, "ability-damage"], [/death effects/, "death"], [/energy drain/, "energy-drain"], [/mind-affecting/, "mind-affecting"], [/fatigue/, "fatigue"], [/poison/, "poison"], [/paraly/, "paralysis"]];

function read(spell) {
  const raw = descOf(spell);
  return cache(`${spell?.name}|${raw.length}`, () => {
    const d = readDescription(spell);
    const body = d.body.replace(/\b(?:Material Components?|Focus|XP Cost|Special):.*$/, "").trim();
    return { headers: d.headers, body };
  });
}

/** Convert a standard weapon or armor ability into effect fields. */
export function abilityEffect(def, scope = "", dc = 14) {
  const extra = {};
  const changes = (def.changes || []).map(([k, v, t, o]) => ({ ...change(k, v, t || ""), ...(o || {}) }));
  const sc = scope ? { scope } : {};
  if (def.dmg) extra.extraDamage = [{ formula: def.dmg[0], type: def.dmg[1] || "", label: def.label, ...(def.dmg[2] ? { vs: baneTags(def.dmg[2]) } : {}), ...sc }];
  if (def.burst) (extra.extraDamage ??= []).push({ formula: `1${def.burst.replace(/^1/, "")}`, type: def.burstType ?? def.dmg?.[1] ?? "", label: `${def.label} (crit)`, onCrit: true, ...sc });
  if (def.align) extra.bypass = [def.align];
  if (def.key === "keen") extra.weapon = { keen: true, ...sc };
  if (def.key === "speed") extra.weapon = { speed: true, ...sc };
  const r = def.rider;
  const hit = (plan, more = {}) => (extra.onHit = [{ kind: "sub", label: def.label, dc: r.dc || dc, plan: { hostile: true, ...plan }, ...sc, ...more }]);
  if (r?.kind === "recoil") extra.onHit = [{ kind: "sub", label: def.label, selfDamage: r.formula, ...sc }];
  if (r?.kind === "ability") hit({ ability: [{ ability: r.ability, formula: r.formula }] });
  if (r?.kind === "slay") hit({ kill: true, save: { ability: r.save, kind: "negates" } }, { needs: [r.vs] });
  if (r?.kind === "save") hit({ conditions: [{ key: r.condition, rounds: 0 }], save: { ability: r.save, kind: "negates" } }, { onCrit: Boolean(r.onCrit) });
  if (def.traits) extra.traits = Object.fromEntries(def.traits.map((t) => [t, true]));
  return { changes, extra };
}

function abilityCap(text) {
  const m = /equivalent to an? (?:bonus of )?(?:up to )?\+(\d+)/i.exec(text);
  return m ? int(m[1]) : 0;
}

/** Generic enhancement bonus for a weapon or armor infusion. */
export function parsedEnhancement(text, level) {
  const per = new RegExp(`enhancement bonus of \\+(\\d+) per (${NUM}) (?:caster )?levels?(?:[^.]*?maximum (?:of )?\\+(\\d+))?`, "i").exec(text);
  if (per) return clamp(int(per[1]) * Math.floor(level / (num(per[2]) || 4)), int(per[1]), int(per[3]) || 5);
  const flat = /\+(\d+) enhancement bonus (?:on|to) (?:attack|armor class|ac|its)/i.exec(text) || /enhancement bonus of \+(\d+)/i.exec(text);
  return flat ? int(flat[1]) : 0;
}

/**
 * Describe what an infusion does.
 * Returns { kind, plan, enhancement, gearAbility, action, own }.
 * `own` means this module resolves the effect and the shared resolver should stand aside.
 */
export function infusionEffect(spell, level = 1, { choice = "", dc = 14, mods = null, landSpeed = 30 } = {}) {
  level = Math.max(1, int(level) || 1);
  const { headers, body } = read(spell);
  const name = String(spell?.name || "");
  const kind = infusionTargetNeed(spell).kind;
  const target = `${headers.target || ""} ${headers.effect || ""}`;
  const rounds = durationRounds(headers.duration || spell?.system?.duration?.value || spell?.system?.duration, level);
  const save = parseSave(headers["saving throw"]);
  const out = { kind, plan: emptyPlan({ rounds }), enhancement: infusionEnhancementBonus(name, level), gearAbility: "", action: null, own: false, rounds };
  const plan = out.plan;
  const gear = !["creature", "construct"].includes(kind);
  const done = () => { out.own = true; return out; };
  let m;

  // Named fallbacks for the repair and inflict families.
  const fam = /^(?:(mass) )?(repair|inflict) (light|moderate|serious|critical) damage(, mass)?$/i.exec(name.trim());
  if (fam) {
    const n = ["light", "moderate", "serious", "critical"].indexOf(fam[3].toLowerCase()) + 1;
    const mass = Boolean(fam[1] || fam[4]);
    const f = addToFormula(`${n}d8`, Math.min(level, (mass ? 20 : 0) + n * 5));
    if (/repair/i.test(fam[2])) plan.heal = f;
    else Object.assign(plan, { hostile: true, damage: { formula: f, type: "" }, touch: mass ? "" : "melee", save: mass ? { ability: "will", kind: "half" } : plan.save });
    return done();
  }
  if (out.enhancement) return out;
  if (/^keen edge$/i.test(name)) { out.gearAbility = "Keen"; return done(); }
  if (!body || /^artificer infusion\.?$/i.test(body)) return out;

  // Choice of a standard special ability.
  const cap = abilityCap(body) || (/natural weapon/i.test(name) ? infusionChoiceEquivalent(spell) || 1 : 0);
  if (cap && !gear) {
    const pool = WEAPON_ENHANCEMENTS.filter((d) => d.bonus && d.bonus <= cap && !d.epic).map((d) => ({ d, fx: abilityEffect(d, "natural", dc) })).filter((x) => hasExtra(x.fx.extra));
    const pick = pool.find((x) => x.d.key === choice) || pool[0];
    plan.choices = [{ label: "Special ability", options: pool.map((x) => ({ value: x.d.key, label: `${x.d.label} (+${x.d.bonus})` })) }];
    plan.extra = pick.fx.extra;
    plan.changes = pick.fx.changes;
    plan.self = /caster|^you/i.test(target.trim());
    return done();
  }
  if (cap || infusionChoiceEquivalent(spell)) return out;

  if ((m = new RegExp(`(\\d+) temporary charges? per (${NUM})?\\s*(?:caster )?levels?`, "i").exec(body))) {
    out.action = { type: "charges", amount: int(m[1]) * Math.max(1, Math.floor(level / (num(m[2]) || 1))) };
    return done();
  }
  if ((m = /total of (\d+)d(\d+) points? of (?:(\w+) )?damage per (?:caster )?level(?: \(maximum (\d+)d\d+\))?/i.exec(body)) && /divided|how many dice/i.test(body)) {
    out.action = { type: "pool", dice: Math.min(int(m[4]) || 99, int(m[1]) * level), die: int(m[2]), damageType: (m[3] || "").toLowerCase(), range: int(/within (\d+) f/i.exec(body)?.[1]) || 60 };
    return done();
  }
  if (/place a spell effect into an item|store (?:a|one) spell/i.test(body)) {
    const top = int(/(\d+)(?:st|nd|rd|th) level or lower/i.exec(body)?.[1]) || 4;
    out.action = { type: "store", max: Math.max(1, Math.min(top, /one-half/i.test(body) ? Math.floor(level / 2) : top)) };
    return done();
  }
  if ((m = /reroll of (?:an? |one )?(attack roll|saving throw|skill check)/i.exec(body))) {
    out.action = { type: "reroll", what: m[1].toLowerCase() };
    return done();
  }
  if (/good, evil, lawful,? or chaotic/i.test(body) && gear) {
    plan.choices = [{ label: "Alignment", options: ["good", "evil", "lawful", "chaotic"] }];
    plan.extra = { bypass: [["good", "evil", "lawful", "chaotic"].includes(choice) ? choice : "good"] };
    return done();
  }
  if (kind === "weapon" && (m = /(?:transform\w*|turn\w*|convert\w*) (?:it |the weapon )?into (adamantine|cold iron|(?:alchemical )?silver)/i.exec(body))) {
    plan.extra = { bypass: [m[1].toLowerCase().replace("alchemical ", "")] };
    return done();
  }
  if (/creatures? of a type (?:specified|chosen)|creature type (?:chosen|specified)/i.test(body) && /save or (?:die|be destroyed)/i.test(body)) {
    const vs = CREATURES.includes(choice) ? choice : "undead";
    const scope = /arrow|bolt|projectile/i.test(target) ? "ranged" : "weapon";
    const enh = parsedEnhancement(body, level);
    plan.choices = [{ label: "Creature type", options: [...CREATURES] }];
    plan.extra = { onHit: [{ kind: "sub", label: `${name} (${vs})`, scope, once: true, needs: [vs], dc, plan: { hostile: true, kill: true, save: { ability: save.ability || "fort", kind: "negates" } } }] };
    if (enh) plan.extra.weapon = { enhancement: enh, scope };
    plan.self = true;
    return done();
  }
  if (kind === "weapon" && (m = /any (\w+) creature with HD equal to or less than your caster level must succeed on an? (Fortitude|Reflex|Will) save or be destroyed/i.exec(body))) {
    plan.extra = { onHit: [{ kind: "sub", label: name, needs: [m[1].toLowerCase()], dc, plan: { hostile: true, kill: true, maxHd: level, save: { ability: parseSave(m[2]).ability, kind: "negates" } } }] };
    return done();
  }
  if ((m = /absorbs (\d+) points? of damage from the next attack/i.exec(body))) {
    plan.extra = { absorb: int(m[1]), absorbOnce: true, absorbPhysical: /damage reduction/i.test(body) };
    return done();
  }
  if (/ignores? the (?:standard )?movement penalt(?:y|ies) for wearing/i.test(body)) {
    plan.extra = { unburdened: true };
    plan.summary = "ignores armor speed penalty";
    return done();
  }
  if ((m = /(?:is now|becomes) subject to ([^.]+)/i.exec(body))) {
    const lose = LOSE.filter(([rx]) => rx.test(m[1].toLowerCase())).map(([, t]) => t);
    if (lose.length) {
      Object.assign(plan, { hostile: !save.harmless, save: { ability: save.ability, kind: save.kind }, extra: { loseImmunity: lose }, summary: `loses immunity to ${lose.join(", ")}` });
      return done();
    }
  }
  const alias = spellAlias(body);
  if (alias === "resist energy") {
    plan.choices = [{ label: "Energy type", options: ENERGY_TYPES }];
    plan.changes = [change(resistKey(ENERGY_TYPES.includes(choice) ? choice : "fire"), level >= 11 ? 30 : level >= 7 ? 20 : 10)];
    plan.rounds ||= level * 100;
    return done();
  }
  if (alias === "protection from energy") {
    plan.choices = [{ label: "Energy type", options: ENERGY_TYPES }];
    plan.extra = { absorb: Math.min(120, 12 * level), absorbType: ENERGY_TYPES.includes(choice) ? choice : "fire" };
    plan.rounds ||= level * 100;
    return done();
  }

  if (gear) {
    const enh = kind !== "item" ? parsedEnhancement(body, level) : 0;
    if (enh) { out.enhancement = enh; return done(); }
    if (kind === "weapon" || kind.startsWith("armor") || kind === "shield") {
      const g = /(?:gains?|grants?|imbues? [^.]*?with|confers?) the ([a-z ]{3,30}?) (?:special )?(?:ability|property)/i.exec(body);
      const def = g && (kind === "weapon" ? WEAPON_ENHANCEMENTS : ARMOR_ENHANCEMENTS).find((d) => d.label.toLowerCase() === g[1].toLowerCase());
      if (def) { out.gearAbility = def.label; return done(); }
    }
    const text = sentences(body).filter((s) => !/for example|for instance/i.test(s)).join(" ");
    const p = parseEffect(text, { level, mods, landSpeed, rounds, choice, hostile: false, situational: "skip" });
    if (kind === "weapon") {
      const r = parseEffect(text, { level, rider: true });
      if (r.extraDamage) p.extra.extraDamage = [{ formula: r.extraDamage.formula, type: r.extraDamage.type, label: name }];
      const atk = p.changes.find((c) => /attack$/i.test(c.key));
      const dmg = p.changes.find((c) => /damage$/i.test(c.key));
      if (atk || dmg) p.extra.weapon = { attack: int(atk?.formula), damage: int(dmg?.formula) };
      p.changes = p.changes.filter((c) => !/attack$|damage$/i.test(c.key));
    }
    p.heal = "";
    delete p.cure;
    p.rounds = rounds;
    if (hasEffect(p)) { out.plan = p; return done(); }
    return out;
  }

  const harmless = save.harmless || (/^none/i.test(headers["saving throw"] || "") && /harmless/i.test(headers["spell resistance"] || ""));
  const p = parseEffect(body, { level, mods, landSpeed, rounds, choice, save, hostile: harmless ? false : undefined, situational: "skip" });
  if (harmless) {
    for (const c of parseBonuses(body, { level, penalties: true, onlyPenalties: true })) if (!p.changes.some((x) => x.key === c.key)) p.changes.push(c);
  }
  if (p.hostile && /creature\/|creatures|allies/i.test(target)) p.touch = "";
  if (/caster|^you/i.test(target.trim()) && !p.hostile) p.self = true;
  if (alias && !hasEffect(p)) p.alias = alias;
  if (p.hostile) delete p.selfBuff;
  out.plan = p;
  // Ordinary attack spells on the artificer list stay with the shared resolver.
  if (kind === "creature" && (p.hostile || headers.area || (!headers.target && headers.effect) || /pebble|stone|staff|pole/i.test(target))) return out;
  out.own = hasEffect(p) || Boolean(p.alias);
  return out;
}

/** True when the shared resolver should leave this infusion to the infusion flow. */
export function ownsInfusion(spell, level) {
  if (!spell || spell.system?.subsystemsResolved || !isArtificerInfusion(spell)) return false;
  try { return infusionEffect(spell, level).own; } catch { return false; }
}

/* ---------- crafting ---------- */

export const artificerLevel = (actor) => classLevelsForSpecialClasses({ items: itemsOf(actor) }).artificer;

const FEAT_LEVELS = { scroll: 1, potion: 2, wondrous: 3, weapon: 5, armor: 5, wand: 5, rod: 6, staff: 9, ring: 12 };

export function artificerCraftKinds(actor) {
  const level = artificerLevel(actor);
  const feats = new Set(itemsOf(actor).filter((i) => i.type === "feat").map((i) => String(i.name).toLowerCase()));
  return CRAFT_FEATS.flatMap((f) => f.kinds.filter((k) => feats.has(f.label.toLowerCase()) || level >= (FEAT_LEVELS[k] || 99)));
}

export const artificerKnowledge = (actor) => artificerLevel(actor) + abilityMod(actor.system, "int");
export const umdBonus = (actor) => int(actor.system?.skills?.umd?.total) + (artificerLevel(actor) ? 2 : 0);
export const emulateDc = (casterLevel) => 20 + int(casterLevel);

export const UMD_TASKS = [
  { key: "wand", label: "Activate a wand or staff", dc: () => 20 },
  { key: "scroll", label: "Use a scroll", dc: (cl) => 20 + cl },
  { key: "decipher", label: "Decipher a written spell", dc: (_cl, sl) => 25 + sl },
  { key: "blind", label: "Activate blindly", dc: () => 25 },
  { key: "class", label: "Emulate a class feature", dc: () => 20 },
  { key: "race", label: "Emulate a race", dc: () => 25 },
  { key: "align", label: "Emulate an alignment", dc: () => 30 },
  { key: "emulate", label: "Emulate a spell for crafting", dc: (cl) => emulateDc(cl) },
];

/** Quote a crafting job, paying XP from the craft reserve first. */
export function artificerQuote(opts, reserve = 0) {
  const q = craftQuote(opts);
  const fromReserve = Math.min(Math.max(0, int(reserve)), q.xp);
  return { ...q, fromReserve, xpPaid: q.xp - fromReserve, reserveLeft: Math.max(0, int(reserve)) - fromReserve };
}
export const retainedEssence = (marketPrice) => Math.floor(Math.max(0, Number(marketPrice) || 0) / 25);
