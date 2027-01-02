/** Actor preparation hooks for monsters. See ../rules-extensions.mjs. */

import { grappleFeatAlreadyCounted, readCombatFeats } from "../combat-feats.mjs";
import { buildSpellDerived, buildWeaponDerived } from "../combat-rules.mjs";
import { combineTypedBonus } from "../house-rules.mjs";
import { armorPieceAcBonus } from "../item-status.mjs";
import { joinFormula, splitFormula } from "../monster-attacks.mjs";
import { creatureTypeKey, ENERGY_TYPES, typeDefenses } from "../monster-defenses.mjs";
import { acOffsets, attackMeta, isNatural, modOf, monsterProfile, naturalBypass, on, scaledSpecials } from "../monster-profile.mjs";
import { isSlaItem, knownSpell, preferredSpellLevel, slaKey, usesFor } from "../monster-sla.mjs";
import { specialsForAttack } from "../monster-specials.mjs";
import { builtinTemplateSlas, templateKey, templateRuntime } from "../monster-templates.mjs";
import { getSizeIndex, getSizeMods } from "../size-rules.mjs";
import { hasPowerfulBuild } from "../phb-rest.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const state = new WeakMap();
const ctxOf = new WeakMap();
const eligible = (a) => a?.type === "npc" || a?.type === "character";
const sourceOf = (actor, system) => actor?._source?.system || system;
const label = (list) => list.map((b) => (b >= 0 ? `+${b}` : `${b}`)).join("/");
const setAttacks = (d, list) => { d.attackBonuses = list; d.attackLabel = label(list); };

function classLevels(items) {
  return items.reduce((t, i) => t + (i?.type === "class" ? Math.max(0, n(i.system?.level)) : 0), 0);
}

function wornArmor(items) {
  let armor = 0;
  let shield = 0;
  for (const i of items) {
    if (i?.type !== "armor" || !i.system?.equipped) continue;
    const b = armorPieceAcBonus(i.system);
    if (i.system.armorType === "shield") shield = combineTypedBonus(shield, b);
    else armor = combineTypedBonus(armor, b);
  }
  return { armor, shield };
}

/** Fixed offsets that bring derived numbers in line with stored or printed ones. */
function calibration(actor, system, st) {
  const src = sourceOf(actor, system);
  const at = src.attributes || {};
  const rules = system.rules?.monsters || {};
  const p = st.profile.printed;
  const comp = st.companion;
  const stored = (k) => modOf(comp?.[k] ?? src.abilities?.[k]?.value ?? 10);
  const base = (k) => (p.scores[k] != null ? modOf(p.scores[k]) : stored(k));
  const size = p.size || src.traits?.size || "med";
  const out = { bab: 0, grapple: 0, ac: {}, flat: 0, fixedBab: false };

  const bab = n(at.bab?.value);
  const printedBab = rules.bab != null ? n(rules.bab) : bab;
  if (comp) out.bab = 0; // Companion advancement sets its own BAB.
  else if (!st.levels && !n(system.details?.racialHd)) out.bab = printedBab;
  else if (rules.babMode === "add") out.bab = printedBab;
  else if (printedBab > 0) out.fixedBab = true;
  out.printedBab = printedBab;

  if (rules.grapple != null) out.grapple = n(rules.grapple);
  else {
    const g = at.grapple || {};
    const big = hasPowerfulBuild({ race: src.details?.race || "", items: st.items }) ? getSizeIndex(size) + 1 : size;
    const expected = (p.bab ?? bab) + base("str") + (getSizeMods(big).grapple || 0);
    if (p.grapple != null) out.grapple = p.grapple - expected;
    else if (n(g.effectBonus)) out.grapple = n(g.effectBonus);
    else if (n(g.value) && !st.levels) out.grapple = n(g.value) - expected;
  }

  if (rules.ac) {
    out.ac = { ...rules.ac };
    out.flat = n(rules.flat);
    if (rules.dex != null) out.dex = n(rules.dex);
  } else if (p.ac && st.profile.hasTable) {
    const off = acOffsets(p.ac, { dex: base("dex"), size, natural: p.ac.natural, ...wornArmor(st.items) });
    out.ac = off.bonuses;
    out.flat = off.flat;
    out.dex = base("dex");
  } else {
    for (const [k, v] of Object.entries(at.ac?.bonuses || {})) if (n(v)) out.ac[k] = n(v);
    const ac = at.ac || {};
    const known = n(ac.normal) && !(n(ac.normal) === 10 && n(ac.touch || 10) === 10);
    if (known && !st.levels && !comp && !st.items.some((i) => i?.type === "armor" || i?.type === "template")) {
      const typed = { ...out.ac };
      const misc = n(typed.misc);
      delete typed.misc;
      const touch = n(ac.touch) && !(n(ac.touch) === 10 && n(ac.flatFooted) === n(ac.normal)) ? n(ac.touch) : null;
      const off = acOffsets({ normal: n(ac.normal), touch, flatFooted: null, bonuses: typed }, { dex: stored("dex"), size: src.traits?.size || "med", natural: n(ac.naturalArmor) });
      if (touch == null && misc) { off.bonuses.misc = misc; off.bonuses.armor = n(off.bonuses.armor) - misc; }
      out.ac = off.bonuses;
    }
  }
  return out;
}

function applyDefenses(system, def, { overlay = true } = {}) {
  const at = system.attributes;
  Object.assign(at.immunities, def.immunities);
  for (const [k, v] of Object.entries(def.traits)) if (v && !at.traits[k]) at.traits[k] = v;
  if (!overlay) return;
  const e = at.energy;
  for (const t of ENERGY_TYPES) {
    if (def.immune[t]) e.immune[t] = true;
    if (def.resist[t]) e.resist[t] = Math.max(n(e.resist[t]), def.resist[t]);
    if (def.vulnerable[t] && !e.immune[t] && !n(e.resist[t])) e.vulnerable[t] = true;
    if (e.immune[t]) at.immunities[t] = true;
  }
  if (def.fastHealing) at.fastHealing = Math.max(n(at.fastHealing), def.fastHealing);
  if (def.regeneration) at.regeneration = Math.max(n(at.regeneration), def.regeneration);
  if (def.regenerationBypass && !at.regenerationBypass) at.regenerationBypass = def.regenerationBypass;
  if (def.sr && !n(at.sr.value)) at.sr.value = def.sr;
  if (def.dr.length && !at.dr.some((r) => n(r?.amount) && !r.derived)) {
    for (const r of def.dr) at.dr.push({ amount: r.amount, bypass: r.bypass, source: "Monster", derived: true });
  }
  const senses = system.traits?.senses;
  if (senses) for (const [k, v] of Object.entries(def.senses)) {
    if (typeof v === "boolean") senses[k] = Boolean(senses[k]) || v;
    else if (!n(senses[k])) senses[k] = v;
  }
}

/* ---------------- Spell-like abilities ---------------- */

function slaInfo(item, st, system) {
  const s = item.system || {};
  const meta = s.rules?.monsters || {};
  const flags = item.flags?.["cts-dnd-35"] || {};
  const key = slaKey(item.name);
  let listed = st.profile?.slaByKey.get(key) || null;
  if (flags.templateName) {
    const t = builtinTemplateSlas(flags.templateName).find((x) => slaKey(x.name) === key);
    listed = t ? { uses: usesFor(t.atWill ? 0 : t.perDay), casterLevel: t.casterLevel || 0, level: t.spellLevel } : null;
  }
  let uses = s.uses && n(s.uses.max) > 0 ? { value: Math.max(0, n(s.uses.value)), max: n(s.uses.max), per: s.uses.per || "day" } : null;
  if (!uses && !meta.sla && s.uses?.per !== "will") {
    if (listed) uses = listed.uses.max ? { ...listed.uses } : null;
    else if (flags.templateSource !== undefined) uses = { value: Math.min(1, Math.max(0, s.prepared === true ? 1 : n(s.prepared ?? 1))), max: 1, per: "day" };
  }
  const hd = Math.max(1, n(system.attributes.hitDice));
  let cl = n(s.casterLevel) || n(listed?.casterLevel) || (flags.templateName || meta.clFromHd ? hd : n(st.innateCl) || hd);
  if (st.tpl.clBonus && templateKey(flags.templateName || "") !== "paragon") cl += st.tpl.clBonus;
  cl += n(system.attributes.changeTotals?.casterLevel);
  const level = n(s.spellLevel) || n(listed?.level) || (meta.sla ? 0 : preferredSpellLevel(s.classLevels) || knownSpell(item.name)?.level || 0);
  const ability = meta.ability || listed?.ability || "cha";
  const storedDc = s.save?.dc != null && s.save.dc !== "" && Number.isFinite(Number(s.save.dc)) ? n(s.save.dc) : null;
  const listedDc = listed?.dc || (listed?.dcBase ? listed.dcBase + level : 0);
  const dc = storedDc ?? (listedDc ? listedDc + n(system.attributes.changeTotals?.spellDc) : null);
  return { uses, cl: Math.max(1, cl), level, ability, dc, dcBonus: n(meta.dcBonus ?? listed?.dcBonus) + st.tpl.dcBonus, psi: Boolean(meta.psi || listed?.psi) };
}

function slaRow(system, cl, ability = "cha") {
  return {
    key: "spell-like", className: "Spell-like", type: "spell-like", ability, abilityMod: n(system.abilities?.[ability]?.mod),
    casterLevel: cl, preparation: "spell-like", atWill: false, hasDomainSlots: false, domainExpended: {}, domainPerDay: [], perDay: [],
  };
}

/** Derived casting data for one spell-like ability. */
export function deriveSla(item, system, info) {
  const s = item.system || {};
  const row = { ...slaRow(system, info.cl, info.ability), dcBonus: info.dcBonus };
  const d = buildSpellDerived({
    ...s, casterClass: "spell-like", casterLevel: info.cl, spellLevel: info.level,
    save: { ...(s.save || {}), dc: info.dc }, components: { verbal: false, somatic: false },
  }, [row], system);
  if (!d.saveAbility && !s.save?.ability && !info.psi) {
    const k = knownSpell(item.name);
    if (k?.save.ability) { d.saveAbility = k.save.ability; if (k.save.half) d.halfOnSave = true; }
  }
  const u = info.uses;
  d.preparation = u ? "prepared" : "spell-like";
  d.prepared = u ? u.value : 0;
  d.sla = { value: u ? u.value : 0, max: u ? u.max : 0, per: u ? u.per : "will", level: info.level, psi: info.psi };
  d.slaLabel = u ? `${u.value}/${u.max} per ${u.per}` : "at will";
  return d;
}

/** Fallback derivation for spell-like entries that are not on the actor. */
export function deriveLooseSla(item, system) {
  const s = item.system || {};
  const meta = s.rules?.monsters || {};
  const uses = n(s.uses?.max) > 0 ? { value: n(s.uses.value), max: n(s.uses.max), per: s.uses.per || "day" } : null;
  const dc = s.save?.dc != null && s.save.dc !== "" ? n(s.save.dc) : null;
  return deriveSla(item, system, { uses, cl: n(s.casterLevel) || Math.max(1, n(system.attributes?.hitDice)), level: n(s.spellLevel), ability: meta.ability || "cha", dc, dcBonus: n(meta.dcBonus), psi: Boolean(meta.psi) });
}

/* ---------------- Attacks ---------------- */

function calibrate(item, ctx, meta, st) {
  const s = item.system;
  const stored = String(s.damageFormula || "").trim();
  const printed = splitFormula(meta.damage);
  const noDamage = meta.damage === "0";
  const want = noDamage ? "" : printed ? printed.dice || "0" : meta.damage;
  // A user who rewrote the dice keeps their own numbers.
  const edited = meta.gear ? stored !== meta.stored : stored && stored !== want && !(meta.legacy && printed && splitFormula(stored)?.dice === printed.dice);
  const mode = meta.legacy || meta.gear ? meta.mode : s.weaponSubtype;
  const strMode = meta.strMode || "full";
  const ranged = /ranged/i.test(String(mode));
  const sys = {
    ...s, weaponSubtype: mode, attackMisc: 0, secondary: strMode === "half", twoHanded: strMode === "1.5",
    thrown: ranged && strMode !== "none", ability: meta.ability || "", double: false, offHand: false,
    weaponSize: "", damageSize: meta.base.size, finesse: false,
  };
  if (!edited) { sys.damageFormula = want; sys.damage = { parts: [] }; }
  if (meta.gear) {
    sys.critRange = meta.critRange;
    sys.critMultiplier = meta.critMult;
    sys.keen = false;
    sys.proficient = true;
    sys.size = "";
  }
  if (meta.legacy) {
    sys.damageType = meta.damageType || s.damageType;
    sys.critRange = meta.critRange;
    sys.critMultiplier = meta.critMult;
    sys.nonlethal = meta.nonlethal;
  }
  const b = meta.base;
  const neutral = {
    bab: n(b.bab), strMod: n(b.str), dexMod: n(b.dex), mods: { str: n(b.str), dex: n(b.dex) }, sizeAttack: getSizeMods(b.size).attack || 0,
    attackPenalty: st.itemAtk, meleeAttackPenalty: st.itemMelee, rangedAttackPenalty: 0, damagePenalty: st.itemDmg, meleeDamageBonus: st.itemMeleeDmg,
    weaponFocus: ctx.weaponFocus, greaterWeaponFocus: ctx.greaterWeaponFocus, epicWeaponFocus: ctx.epicWeaponFocus,
    weaponSpec: ctx.weaponSpec, greaterWeaponSpec: ctx.greaterWeaponSpec, epicWeaponSpec: ctx.epicWeaponSpec,
    sizeKey: b.size, itemName: ctx.itemName, itemType: ctx.itemType,
  };
  const ref = buildWeaponDerived(meta.gear ? { ...sys, enhancement: n(meta.enh), effectiveEnhancement: undefined } : sys, neutral);
  const live = { ...ctx, twf: null, sizeKey: b.size, sizeSteps: n(ctx.sizeSteps) + st.sizeShift(b.size) };
  if (meta.gear) {
    // The gear area's own reading of this weapon is already in the printed numbers.
    live.attackPenalty = n(live.attackPenalty) - (n(ctx.attackPenalty) - n(st.shared?.attackPenalty));
    live.damagePenalty = n(live.damagePenalty) - (n(ctx.damagePenalty) - n(st.shared?.damagePenalty));
    live.rangedDamageBonus = n(st.shared?.rangedDamageBonus);
    live.nonproficient = false;
    live.flurry = false;
    live.improvedCritical = [];
  }
  if (meta.attack != null) live.attackPenalty = n(ctx.attackPenalty) - (n(meta.attack) - ref.attackBonuses[0]);
  if (!edited && printed && !noDamage) {
    const refBonus = splitFormula(ref.damageFormulaNoSneak)?.bonus ?? 0;
    live.damagePenalty = n(ctx.damagePenalty) - (printed.bonus - refBonus);
    if (strMode === "none") {
      // Cancel Strength and generic damage bonuses on attacks that deal fixed damage.
      live.damagePenalty = -(printed.bonus - refBonus) + st.itemDmg;
      live.meleeDamageBonus = st.itemMeleeDmg;
      live.rangedDamageBonus = 0;
      live.powerAttack = 0;
      live.pointBlank = false;
      if (n(ctx.powerAttack) && !ranged) live.situationalAttack = n(ctx.situationalAttack) - n(ctx.powerAttack);
    }
  }
  if (meta.ability === "str" && ctx.weaponFinesse && !ranged && n(ctx.dexMod) > n(ctx.strMod) && n(b.dex) <= n(b.str)) sys.ability = "dex";
  const d = buildWeaponDerived(sys, live);
  if (noDamage && !edited) {
    d.baseDamageFormula = "0";
    d.damageFormulaNoSneak = "0";
    d.damageFormula = d.sneakDamageFormula ? `0 + ${d.sneakDamageFormula}` : "0";
  } else if (!edited) {
    const f = splitFormula(d.damageFormulaNoSneak);
    if (f) {
      const dice = f.dice || (printed && !printed.dice && want !== "0" ? want : "");
      d.damageFormulaNoSneak = joinFormula(dice, f.bonus);
      if (!dice) d.baseDamageFormula = d.damageFormulaNoSneak;
      d.damageFormula = d.sneakDamageFormula ? `${d.damageFormulaNoSneak} + ${d.sneakDamageFormula}` : d.damageFormulaNoSneak;
    }
  }
  if (n(meta.critRange || s.critRange) < 20 && ctx.improvedCritical?.length) d.threat = n(sys.critRange);
  if (meta.gear) d.threat = n(meta.critRange) || 20;
  const top = d.attackBonuses[0];
  if (Array.isArray(meta.iter) && meta.iter.length > 1) setAttacks(d, meta.iter.map((o) => top + n(o)));
  else if (!isNatural(s) && meta.count != null) {
    const list = Array(Math.max(1, Math.min(20, n(meta.count)))).fill(top);
    if (list.length === 1 && !meta.single) {
      const steps = (v) => Math.min(3, Math.max(0, Math.floor((v - 1) / 5)));
      for (let i = steps(n(b.bab)); i < steps(n(ctx.bab)); i++) list.push(list.at(-1) - 5);
    }
    setAttacks(d, list);
  }
  if (st.tpl.thrownDamage && sys.thrown) {
    const f = splitFormula(d.damageFormulaNoSneak);
    if (f) { d.damageFormulaNoSneak = joinFormula(f.dice, f.bonus + st.tpl.thrownDamage); d.damageFormula = d.sneakDamageFormula ? `${d.damageFormulaNoSneak} + ${d.sneakDamageFormula}` : d.damageFormulaNoSneak; }
  }
  return d;
}

export default {
  beforePrepare(actor, system) {
    state.delete(actor);
    if (!eligible(actor)) return;
    const items = [...(actor.items ?? [])];
    const tpl = templateRuntime(items);
    const st = { items, tpl, npc: actor.type === "npc", rules: system.rules?.monsters || {} };
    state.set(actor, st);
    if (st.npc) {
      st.levels = classLevels(items);
      st.companion = system.rules?.classes?.companion?.base || null;
      st.profile = monsterProfile(actor, system);
      st.cal = st.rules.off ? null : calibration(actor, system, st);
      Object.assign(system.attributes.immunities, st.profile.defenses.immunities);
      const feats = items.filter((i) => i?.type === "feat").map((i) => i.name).join(", ");
      const src = sourceOf(actor, system);
      st.fallback = {
        bab: n(st.companion?.bab ?? src.attributes?.bab?.value), str: modOf(st.companion?.str ?? src.abilities?.str?.value ?? 10),
        dex: modOf(st.companion?.dex ?? src.abilities?.dex?.value ?? 10), size: system.traits?.size || "med",
        finesse: /weapon finesse/i.test(feats), multiattack: /multiattack/i.test(feats),
      };
      st.mount = !st.profile.hasTable && src.details?.source === "SRD 3.5" && on(src.details?.mount?.quadruped);
    } else {
      const d = system.details || {};
      st.def = typeDefenses(d.creatureType || system.traits?.type, [d.creatureSubtype, d.humanoidSubtype].filter(Boolean).join(","));
      Object.assign(system.attributes.immunities, st.def.immunities);
    }
  },

  changes(actor) {
    return state.get(actor)?.tpl.changes || [];
  },

  beforeCombatStats(actor, system) {
    const st = state.get(actor);
    if (!st) return;
    const at = system.attributes;
    if (st.npc) {
      applyDefenses(system, st.profile.defenses, { overlay: !st.rules.off });
      st.bypass = naturalBypass((sourceOf(actor, system).attributes?.dr || []).filter((r) => n(r?.amount)).length ? sourceOf(actor, system).attributes.dr : st.profile.defenses.dr);
      const c = st.cal;
      at.bab.effectBonus = n(at.bab.effectBonus) + n(st.rules.advBab);
      if (c) {
        at.bab.effectBonus = n(at.bab.effectBonus) + c.bab;
        let g = c.grapple;
        if (st.profile.printed.grapple != null || st.rules.grapple != null) {
          g -= n(at.itemBonuses?.grapple);
          if (readCombatFeats(actor).improvedGrapple && !grappleFeatAlreadyCounted(actor)) g -= 4;
        }
        at.grapple.effectBonus = n(at.grapple.effectBonus) + g;
        const b = at.ac.bonuses;
        const cap = at.ac.effectiveMaxDex;
        if (c.dex != null && cap != null && Number.isFinite(cap) && c.dex > cap) {
          const lost = c.dex - cap;
          b.misc = n(b.misc) + lost;
          c.flat -= lost;
        }
        for (const [k, v] of Object.entries(c.ac)) {
          if (!n(v)) continue;
          if (k === "armor") {
            // The remainder sits on top of worn armor.
            b.naturalArmor = n(b.naturalArmor) + n(v);
          } else if (k === "misc" || k === "dodge" || k === "circumstance" || k === "naturalArmor") b[k] = n(b[k]) + n(v);
          else b[k] = combineTypedBonus(n(b[k]), n(v));
        }
      }
    } else if (st.def) {
      if (!creatureTypeKey(system.details?.creatureType) || !Object.keys(st.def.immunities).length) {
        const d = system.details || {};
        st.def = typeDefenses(d.creatureType || system.traits?.type, [d.creatureSubtype, d.humanoidSubtype].filter(Boolean).join(","));
      }
      applyDefenses(system, st.def, { overlay: !st.rules.off });
    }
    if (st.tpl.fastHealing) at.fastHealing = Math.max(n(at.fastHealing), st.tpl.fastHealing);
    st.bypass = [...new Set([...(st.bypass || []), ...st.tpl.bypass])];
  },

  afterCombatStats(actor, system) {
    const st = state.get(actor);
    if (!st?.npc) return;
    const at = system.attributes;
    const c = st.cal;
    if (c?.fixedBab) {
      // Imported totals already include class levels; never add them twice.
      const own = n(at.bab.total) - n(at.bab.effectBonus);
      const delta = Math.max(0, c.printedBab - own);
      at.bab.total += delta;
      at.grapple.total += delta;
    }
    if (c?.flat) at.ac.flatFooted += c.flat;
    const ib = at.itemBonuses || {};
    st.itemAtk = -n(ib.attack);
    st.itemMelee = -n(ib.meleeAttack);
    st.itemDmg = -n(ib.damage);
    st.itemMeleeDmg = n(ib.meleeDamage);
    const mods = {};
    for (const k of ABILITIES) mods[k] = n(system.abilities[k]?.mod);
    const p = st.profile;
    const size = system.traits.effectiveSize || system.traits.size;
    st.specials = scaledSpecials(p, {
      hd: n(at.hitDice), size, mods, dcBonus: st.tpl.dcBonus,
      babDelta: n(at.bab.total) - (p.printed.bab ?? st.fallback.bab),
    });
    at.monster = { specials: st.specials, advancement: p.advancement, type: p.type, bypass: st.bypass };
  },

  afterSpellcasting(actor, system) {
    const st = state.get(actor);
    if (!st) return;
    const summary = system.spellcasting.summary || (system.spellcasting.summary = []);
    const spells = st.items.filter((i) => i?.type === "spell");
    st.slas = new Map();
    const innate = summary.find((r) => r.key === "innate");
    st.innateCl = n(innate?.casterLevel);
    const unmarked = st.npc && !st.rules.built && st.profile.hasTable && !st.profile.casting && !st.levels;
    for (const i of spells) {
      if (isSlaItem(i) || (unmarked && i.system?.casterClass === "innate" && st.profile.slaByKey.has(slaKey(i.name)))) st.slas.set(i, slaInfo(i, st, system));
    }
    if (st.npc && innate && !st.rules.built && !st.rules.off) {
      const p = st.profile;
      const hasText = p.hasTable || p.fields.specialAttacks;
      const others = spells.filter((i) => !st.slas.has(i));
      if (hasText && !p.casting && (!others.length || /^(-|none)?$/i.test(String(p.fields.specialAttacks || "").trim()) || !/spell/i.test(p.fields.specialAttacks || ""))) {
        // Older builds gave every creature with a listed caster level sorcerer slots.
        if (!others.length || (p.hasTable && !/\bspells\b/i.test(`${p.fields.specialAttacks} ${p.fields.specialQualities}`))) summary.splice(summary.indexOf(innate), 1);
      } else if (p.casting?.perDay) {
        innate.ability = p.casting.ability;
        innate.abilityMod = n(system.abilities[p.casting.ability]?.mod);
        innate.casterLevel = p.casting.casterLevel + n(system.attributes.changeTotals?.casterLevel);
        const spent = system.spellcasting.classes?.innate?.expended || {};
        const dcBase = p.casting.dcBase || 10 + innate.abilityMod;
        innate.perDay = Object.entries(p.casting.perDay).map(([l, t]) => ({ level: n(l), base: t, bonus: 0, total: t, expended: n(spent[l]), remaining: Math.max(0, t - n(spent[l])), domainSlot: false, dc: dcBase + n(l) }));
      }
    }
    if (st.npc && innate && system.spellcasting.classes?.innate?.fixedSlots) {
      const spent = system.spellcasting.classes?.innate?.expended || {};
      const row = system.spellcasting.classes.innate;
      innate.perDay = Object.entries(row.spellsPerDay || {}).map(([l, t]) => ({ level: n(l), base: n(t), bonus: 0, total: n(t), expended: n(spent[l]), remaining: Math.max(0, n(t) - n(spent[l])), domainSlot: false, dc: (n(row.dcBase) || 10 + n(innate.abilityMod)) + n(l) }));
    }
    if (st.tpl.clBonus) for (const r of summary) if (r.key !== "spell-like" && n(r.casterLevel)) r.casterLevel += st.tpl.clBonus;
    if (!st.slas.size) return;
    const first = [...st.slas.values()][0];
    const cl = Math.max(...[...st.slas.values()].map((x) => x.cl));
    const row = summary.find((r) => r.key === "spell-like");
    if (row) Object.assign(row, { casterLevel: cl, preparation: "spell-like" });
    else summary.push(slaRow(system, cl, first.ability));
  },

  attackContext(actor, system, ctx) {
    const st = state.get(actor);
    if (!st) return;
    const now = system.traits.baseSize || system.traits.size || "med";
    st.shared = ctx;
    st.sizeShift = (from) => {
      const a = getSizeIndex(from);
      const b = getSizeIndex(now);
      return a < 0 || b < 0 ? 0 : b - a;
    };
  },

  itemAttackContext(actor, system, ctx) {
    if (state.has(actor) && ctx.item) ctxOf.set(ctx.item, ctx);
  },

  afterWeapon(actor, system, item) {
    const st = state.get(actor);
    const s = item?.system;
    if (!st || !s?.derived) return;
    const ctx = ctxOf.get(item);
    let meta = s.rules?.monsters?.base || s.rules?.monsters?.best ? s.rules.monsters : null;
    if (!meta && st.npc && !st.rules.off) meta = attackMeta(item, st.profile, st.fallback);
    if (!meta && st.mount && isNatural(s) && !s.description) {
      const f = st.fallback;
      meta = { attack: n(s.attackMisc), damage: String(s.damageFormula || "0"), strMode: "full", ability: "str", count: 1, base: { bab: f.bab, str: f.str, dex: f.dex, size: f.size }, legacy: true, mode: "melee", critRange: 20, critMult: 2 };
    }
    const natural = isNatural(s);
    if (meta?.base && ctx && item.type === "weapon" && !st.rules.off) {
      s.derived = calibrate(item, ctx, meta, st);
      if (meta.gear) (st.gear ??= []).push({ d: s.derived, meta, list: [...s.derived.attackBonuses], threat: s.derived.threat });
    }
    const d = s.derived;
    if (item.type === "attack") {
      if (st.tpl.dcBonus && d.attackLabel) d.attackLabel = d.attackLabel.replace(/DC (\d+)/, (m, x) => `DC ${n(x) + st.tpl.dcBonus}`);
      return;
    }
    if (natural && !meta?.best) {
      const count = Math.min(100, Math.max(1, n(meta?.count) || (st.npc ? n(s.quantity) : 1)));
      if (count > 1 && d.attackBonuses.length === 1) setAttacks(d, Array(count).fill(d.attackBonuses[0]));
    }
    if (meta?.best) setAttacks(d, Array(Math.max(1, n(meta.count))).fill(d.attackBonuses[0]));
    if (natural && st.bypass?.length) {
      d.bypass = [...new Set([...(d.bypass || []), ...st.bypass])];
      if (st.bypass.includes("magic")) d.magic = true;
    }
    if (meta) {
      if (meta.extra?.length && !meta.gear) d.extraDamage = [...(d.extraDamage || []), ...meta.extra.map((x) => ({ ...x }))];
      if (meta.auto) { d.autoHit = true; d.attackLabel = "Auto"; }
      if (meta.estimated) d.notes.push("Damage estimated from size");
      d.monster = { routines: meta.routines || [0], count: n(meta.count) || 1, best: Boolean(meta.best), riders: meta.riders || [] };
      if ((meta.legacy || meta.gear) && meta.mode && meta.mode !== s.weaponSubtype && !(meta.gear && meta.mode === "ranged" && s.weaponSubtype === "thrown")) d.monster.mode = meta.mode;
    }
    if (st.specials?.length && (natural || meta)) {
      const hits = specialsForAttack(natural ? st.specials : st.specials.filter((x) => x.triggers?.length), item.name, { melee: !/ranged/i.test(String(meta?.mode || s.weaponSubtype)) });
      if (hits.length) {
        d.onHit = [...(d.onHit || []), ...hits.map((x) => ({ kind: "monster", id: x.id, name: x.name, label: x.name }))];
        d.notes.push(`On hit: ${hits.map((x) => x.name).join(", ")}`);
      }
    }
    if (meta?.riders?.length && !d.onHit?.length) d.notes.push(`Plus ${meta.riders.map((r) => r.text).join(", ")}`);
  },

  afterSpell(actor, system, item) {
    const info = state.get(actor)?.slas?.get(item);
    if (info) item.system.derived = deriveSla(item, system, info);
  },

  afterPrepare(actor, system) {
    const st = state.get(actor);
    for (const g of st?.gear || []) {
      // Printed routines and threat ranges already include this weapon's properties.
      if (g.d.gearSpeed) setAttacks(g.d, g.list);
      if (g.threat < 20) g.d.threat = g.threat;
      const rows = g.d.extraDamage || [];
      for (const x of g.meta.extra || []) {
        if (!rows.some((r) => (x.type && r.type === x.type) || (x.onCrit && r.onCrit) || (!x.type && r.formula === x.formula))) rows.push({ ...x });
      }
      if (rows.length) g.d.extraDamage = rows;
    }
    if (!st?.tpl.keys.includes("pseudonatural")) return;
    let best = -Infinity;
    const extra = [];
    for (const i of st.items) {
      const d = i?.system?.derived;
      if (i?.type !== "weapon" || !d?.attackBonuses) continue;
      if (d.monster?.best) extra.push(d);
      else best = Math.max(best, d.attackBonuses[0]);
    }
    if (best > -Infinity) for (const d of extra) setAttacks(d, d.attackBonuses.map((b) => Math.max(b, best)));
  },
};
