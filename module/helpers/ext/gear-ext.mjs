/** Actor preparation hooks for gear. See ../rules-extensions.mjs. */

import { abilityLabel, baneTags, parseExtraDamage } from "../enhancements-materials.mjs";
import { armsFor, gearAbilities, gearSlotLoad } from "../gear-effects.mjs";
import { autoEffectsOn, collectConditional, collectGear, defendingShift, gearMaterial, on, toggleOn, weaponEnhancement } from "../gear-runtime.mjs";
import { weaponProficient } from "../combat-proficiency.mjs";
import { computeThreatRange } from "../house-rules.mjs";
import { registerRestHook } from "../rules-shared.mjs";
import { weaponRangeIncrementFt } from "../weapon-range.mjs";

const n = (v) => Math.trunc(Number(v) || 0);
const cache = new WeakMap();
const gearOf = (actor, system) => cache.get(actor)?.g || collectGear(actor, system);
const eligible = (actor) => actor?.type === "character" || actor?.type === "npc";

const MATERIAL = {
  adamantine: { term: "adamantine", masterwork: true },
  mithral: { term: "silver", masterwork: true },
  darkwood: { term: "", masterwork: true },
  alchemicalSilver: { term: "silver", damage: -1 },
  coldIron: { term: "cold iron" },
};

function setAttacks(d, list) {
  d.attackBonuses = list;
  d.attackLabel = list.map((b) => (b >= 0 ? `+${b}` : `${b}`)).join("/");
}
const isBow = (name) => /bow/i.test(name) && !/crossbow/i.test(name);
const isRanged = (s) => /ranged|rwak|rtouch|thrown/i.test(String(s.weaponSubtype || s.attackType || s.actionType || "")) || on(s.thrown);
const isNatural = (item) => item.system?.weaponType === "natural" || on(item.system?.natural) || item.system?.weaponType === "unarmed" || /unarmed/i.test(String(item.name || ""));

function extraRow([formula, type, vs, onCrit], label, d) {
  const m = /^@x(\d)$/.exec(formula);
  const f = m ? (m[1] === "1" ? d.damageFormulaNoSneak : `(${d.damageFormulaNoSneak})*${m[1]}`) : formula;
  const row = { formula: f, type: type || "", label };
  if (vs) row.vs = baneTags(vs);
  if (onCrit) row.onCrit = true;
  return row;
}

function burstFormula(spec, steps) {
  const m = /^(\d*)d(\d+)$/.exec(spec);
  return `${(Number(m[1]) || 1) * steps}d${m[2]}`;
}

registerRestHook((actor, plan) => {
  if (plan.isDead || !plan.hp || !(plan.hours > 0)) return;
  const g = collectGear(actor, actor.system || {});
  if (!g.hourlyHeal) return;
  const gain = Math.min(plan.hp.max - plan.hp.next, Math.floor(plan.hours) * g.hourlyHeal);
  if (gain <= 0) return;
  plan.hp.next += gain;
  plan.hp.healed = n(plan.hp.healed) + gain;
  plan.actorPatch["system.attributes.hp.value"] = plan.hp.next;
  plan.summaryLines.push(`Regeneration from gear restored ${gain} hp`);
});

export default {
  beforePrepare(actor, system) {
    if (eligible(actor)) cache.set(actor, { pass: 0, g: null, cond: collectConditional(actor, system), ctx: new Map() });
  },

  changes(actor, system) {
    if (!eligible(actor)) return [];
    const c = cache.get(actor) || { cond: collectConditional(actor, system), ctx: new Map() };
    c.g = collectGear(actor, system);
    cache.set(actor, c);
    const inherent = Object.entries(system.rules?.gear?.inherent || {}).filter(([, v]) => n(v) > 0)
      .map(([key, v]) => ({ key, formula: String(n(v)), bonusType: "inherent", source: "Inherent bonus" }));
    return [...c.g.changes, ...c.cond, ...inherent];
  },

  beforeCombatStats(actor, system) {
    if (!eligible(actor)) return;
    const g = gearOf(actor, system);
    const at = system.attributes;
    for (const t of g.traits) at.traits[t] = true;
    if (g.traits.has("improvedUncannyDodge")) at.traits.uncannyDodgeLevel = Math.max(n(at.traits.uncannyDodgeLevel), 99);
    for (const t of g.immune) at.immunities[t] = true;
    if (at.energy) {
      at.energy.immune ??= {};
      for (const e of g.energyImmune) at.energy.immune[e] = true;
    }
    if (g.asf) {
      const enc = at.encumbrance || {};
      enc.arcaneSpellFailure = Math.min(100, n(enc.arcaneSpellFailure) + g.asf);
      system.spellcasting.arcaneSpellFailureTotal = enc.arcaneSpellFailure;
    }
    if (g.toggles.length) {
      at.changeToggles = [...(at.changeToggles || [])];
      for (const t of g.toggles) if (!at.changeToggles.some((x) => x.key === t.key)) at.changeToggles.push(t);
    }
    if (g.doubleSpeed && n(at.speed.land.base) > 0) at.speed.land.effectBonus = Math.max(n(at.speed.land.effectBonus), n(at.speed.land.base));
  },

  afterCombatStats(actor, system) {
    if (!eligible(actor)) return;
    const g = gearOf(actor, system);
    const at = system.attributes;
    if (at.combatFeats) {
      if (g.traits.has("arrowDeflection")) at.combatFeats.deflectArrows = true;
      if (g.traits.has("snatchArrows")) at.combatFeats.snatchArrows = at.combatFeats.deflectArrows = true;
    }
    at.gear = { baked: g.baked, sources: g.sources, hourlyHeal: g.hourlyHeal };
  },

  afterSkills(actor, system) {
    if (!eligible(actor)) return;
    const g = gearOf(actor, system);
    const s = system.skills?.swm;
    if (g.swimUnarmored && s && n(s.armorCheckPenalty)) {
      s.total += n(s.armorCheckPenalty);
      s.armorCheckPenalty = 0;
      if (s.take10 != null) s.take10 = 10 + s.total;
      if (s.take20 != null) s.take20 = 20 + s.total;
    }
  },

  afterSpellcasting(actor, system) {
    if (!eligible(actor)) return;
    const g = gearOf(actor, system);
    for (const level of g.wizardry) {
      for (const row of system.spellcasting?.summary || []) {
        if (!/arcane/i.test(String(row.type || "")) && !/wizard|sorcerer|bard/i.test(String(row.className || ""))) continue;
        const slot = (row.perDay || []).find((p) => p.level === level);
        if (!slot || !n(slot.base)) continue;
        slot.total += n(slot.base);
        slot.remaining = Math.max(0, slot.total - n(slot.expended));
        break;
      }
    }
  },

  itemAttackContext(actor, system, ctx) {
    if (!eligible(actor) || !ctx.item) return;
    const g = gearOf(actor, system);
    const item = ctx.item;
    const s = item.system || {};
    const c = cache.get(actor);
    if (c) c.ctx.set(item, ctx);
    if (isNatural(item)) {
      if (g.fists) {
        const gain = Math.max(0, g.fists - weaponEnhancement(item));
        ctx.attackPenalty = n(ctx.attackPenalty) - gain;
        ctx.damagePenalty = n(ctx.damagePenalty) - gain;
      }
      if (g.monk && (s.weaponType === "unarmed" || /unarmed/i.test(item.name))) {
        ctx.monkLevel = n(ctx.monkLevel) + g.monk;
        if (ctx.flurry && g.ctx.cls("monk")) ctx.attackPenalty = n(ctx.attackPenalty) + (g.monk - Math.floor((g.monk * 3) / 4));
      }
      return;
    }
    if (item.type !== "weapon" || !autoEffectsOn(item)) return;
    const arms = armsFor(item, g.ctx);
    const abs = gearAbilities(item, g.ctx);
    const mat = MATERIAL[gearMaterial(item)] || {};
    const stored = weaponEnhancement(item);
    let enh = stored;
    if (arms?.kind === "weapon") {
      if (arms.enh > stored && (stored > 0 || !n(s.attackMisc))) enh = arms.enh;
      else if (arms.alt && arms.enh < stored && stored === 3 && /thrower/i.test(item.name)) enh = arms.enh;
      if (arms.toggle?.enh && toggleOn(system, arms.toggle.key)) enh += arms.toggle.enh;
      if (arms.sneak && ctx.sneakAttack) { ctx.attackPenalty = n(ctx.attackPenalty) - arms.sneak; ctx.damagePenalty = n(ctx.damagePenalty) - arms.sneak; }
      if (arms.sneakDice && n(ctx.sneakDice)) ctx.sneakDice = n(ctx.sneakDice) + arms.sneakDice;
      if (arms.str) ctx.rangedDamageBonus = n(ctx.rangedDamageBonus) + Math.min(arms.str, n(ctx.strMod));
      // Weapon Focus and similar feats name the base weapon.
      ctx.itemName = `${item.name} (${arms.base})`;
    }
    enh -= defendingShift(item, abs);
    let atk = enh - stored;
    const dmg = enh - stored + (mat.damage || 0);
    if (mat.masterwork && !on(s.masterwork) && enh <= 0) atk += 1;
    if (on(s.masterwork) && stored > 0 && enh <= 0) atk += 1;
    if (g.archery && isBow(arms?.base || item.name)) {
      atk += g.archery[0];
      ctx.rangedDamageBonus = n(ctx.rangedDamageBonus) + g.archery[1];
    }
    ctx.attackPenalty = n(ctx.attackPenalty) - atk;
    ctx.damagePenalty = n(ctx.damagePenalty) - dmg;
    ctx.gearEnh = enh;
  },

  afterWeapon(actor, system, item) {
    if (!eligible(actor)) return;
    const s = item?.system;
    const d = s?.derived;
    if (!d?.attackBonuses) return;
    const g = gearOf(actor, system);
    const ctx = cache.get(actor)?.ctx.get(item) || {};
    const rows = Array.isArray(d.extraDamage) ? [...d.extraDamage] : [];
    const bypass = new Set(d.bypass || []);
    const riders = Array.isArray(d.onHit) ? [...d.onHit] : [];
    if (g.chargeDamage && !isRanged(s) && (system.attributes.combat?.posture === "charge" || ctx.mountCharging)) rows.push({ formula: g.chargeDamage, type: "", label: "Charge" });

    if (isNatural(item)) {
      if (g.fists) { d.magic = true; d.notes.push(`Mighty fists +${g.fists}`); }
      if (rows.length) d.extraDamage = rows;
      return;
    }
    if (item.type !== "weapon" || !autoEffectsOn(item)) {
      if (rows.length) d.extraDamage = rows;
      return;
    }
    const arms = armsFor(item, g.ctx);
    const abs = gearAbilities(item, g.ctx);
    const matKey = gearMaterial(item);
    const mat = MATERIAL[matKey];
    const enh = ctx.gearEnh ?? weaponEnhancement(item);
    if (enh > 0 || abs.length) d.magic = true;
    if (arms?.kind === "weapon" && !s.alignment && !s.weaponAlignment && !s.properties) d.alignment = "";
    if (enh >= 6) bypass.add("epic");
    if (mat) {
      if (mat.term) { d.material = mat.term; bypass.add(mat.term); }
      if (mat.damage) d.notes.push("Alchemical silver −1 damage");
      if (matKey === "adamantine") d.ignoreHardness = 20;
    }
    if (arms?.kind === "weapon") {
      if (arms.ignoreDr) d.ignoreDr = true;
      if (arms.range) { d.gearRange = arms.range; d.gearThrown = true; }
      if (arms.toggle && toggleOn(system, arms.toggle.key)) {
        if (arms.toggle.mult) d.multiplier = arms.toggle.mult;
        for (const r of arms.toggle.extra || []) rows.push(extraRow(r, item.name, d));
      }
      for (const r of arms.extra || []) rows.push(extraRow(r, item.name, d));
      for (const [tags, v] of arms.vs || []) rows.push(extraRow([String(v), "", tags], item.name, d));
      for (const r of arms.riders || []) riders.push({ ...r, gear: true, label: item.name });
      d.gearBase = arms.base;
    }

    const steps = Math.max(1, n(d.multiplier) - Math.max(0, n(d.chargeMultiplier) - 1) - 1);
    const keys = new Set(abs.map((a) => a.key));
    for (const a of abs) {
      const def = a.def;
      const label = abilityLabel(a);
      if (def.dmg) {
        const [f, type, vs] = def.dmg;
        const twin = !def.burst && type && abs.some((o) => o.def.burst && o.def.dmg?.[1] === type);
        if (!twin) rows.push(extraRow([f, type, vs], label, d));
      }
      if (def.burst) rows.push(extraRow([burstFormula(def.burst, steps), def.burstType ?? def.dmg?.[1] ?? "", def.burstVs, true], `${label} (crit)`, d));
      if (def.align) { bypass.add(def.align); if (!d.alignment) d.alignment = def.align; }
      if (def.rider) riders.push({ ...def.rider, gear: true, label, steps });
      if (def.custom && a.extraDamage && !rows.some((r) => r.label === label)) {
        const r = parseExtraDamage(a.extraDamage, label);
        if (r) rows.push(r);
      }
      switch (a.key) {
        case "keen": {
          const raw = Math.min(20, Math.max(1, n(s.critRange != null && s.critRange !== "" ? s.critRange : s.critical?.range) || 20));
          const had = on(s.keen) || String(ctx.itemName || item.name).toLowerCase().includes("keen");
          if (!had) {
            const improved = d.threat < raw;
            d.threat = computeThreatRange(raw, { keen: true, improvedCritical: improved, stack: Boolean(ctx.stackKeenAndImprovedCrit) });
            if (!improved) d.notes.push(`Threat ${d.threat}–20`);
          }
          break;
        }
        case "speed":
          if (!on(s.offHand)) { setAttacks(d, [d.attackBonuses[0], ...d.attackBonuses]); d.gearSpeed = true; d.notes.push("Speed: extra attack"); }
          break;
        case "bane":
        case "dread":
          if (!a.choice) { d.notes.push(`${def.label}: choose a creature type on the item sheet`); break; }
          rows.push(extraRow([a.key === "dread" ? "4d6+4" : "2d6+2", "", a.choice], label, d));
          if (a.key === "dread") riders.push({ kind: "slay", onCrit: true, vs: baneTags(a.choice), save: "fort", dc: 27, gear: true, label });
          break;
        case "ghostTouch": d.ghostTouch = true; break;
        case "merciful": d.nonlethal = true; break;
        case "returning": d.returning = true; break;
        case "seeking": case "unerringAccuracy": d.ignoreConcealment = true; break;
        case "brilliantEnergy": d.brilliantEnergy = true; break;
        case "mightyCleaving": d.mightyCleaving = true; break;
        case "kiFocus": d.kiFocus = true; break;
        case "defending": { const k = defendingShift(item, abs); if (k) d.notes.push(`Defending: ${k} moved to AC`); break; }
        case "distance": { const r = d.gearRange || weaponRangeIncrementFt(item); if (r) d.gearRange = r * 2; break; }
        case "distantShot": d.gearRange = 100000; break;
        case "throwing": if (!isRanged(s)) { d.gearRange = Math.max(10, d.gearRange || weaponRangeIncrementFt(item) || 0); d.gearThrown = true; } break;
        case "spellStoring": if (s.storedSpell) riders.push({ kind: "spell", spell: s.storedSpell, cl: n(s.storedSpellCl) || 5, gear: true, label }); break;
        default: break;
      }
    }
    if (s.ammoDamage && isRanged(s)) {
      const r = parseExtraDamage(s.ammoDamage, "Ammunition");
      if (r) rows.push(r);
    }
    if (abs.length) {
      d.gearAbilities = abs.map(abilityLabel);
      d.notes.push(d.gearAbilities.join(", "));
    }
    // An empty list tells later stages that this weapon's properties were already read.
    if (rows.length || abs.length || arms || (Array.isArray(s.gearIgnored) && s.gearIgnored.length)) d.extraDamage = rows;
    if (bypass.size) d.bypass = [...bypass];
    if (riders.length) d.onHit = riders;
    if (keys.size) d.gearKeys = [...keys];
  },

  afterPrepare(actor, system) {
    if (!eligible(actor)) return;
    const g = gearOf(actor, system);
    const at = system.attributes;
    at.slots = gearSlotLoad(actor.items);
    if (g.turnLevels && n(at.turning?.level)) at.turning.level = n(at.turning.level) + g.turnLevels;
    const ki = at.classRules?.kiStrike || [];
    for (const item of actor.items ?? []) {
      const d = item?.type === "weapon" ? item.system?.derived : null;
      if (!d?.attackBonuses) continue;
      if (d.kiFocus && ki.length) d.bypass = [...new Set([...(d.bypass || []), ...ki])];
      if (g.archery && d.proficient === false && isBow(d.gearBase || item.name) && !weaponProficient(at.proficiency, item) && item.system.proficient !== false && item.system.proficient !== "false") {
        setAttacks(d, d.attackBonuses.map((b) => b + 4));
        d.proficient = true;
        d.notes = d.notes.filter((t) => !/^Not proficient/.test(t));
        if (at.proficiency?.missing) at.proficiency.missing = at.proficiency.missing.filter((x) => x !== item.name);
      }
    }
    if (g.archery && at.proficiency?.list) {
      at.proficiency.list = [...new Set([...at.proficiency.list, "longbow", "shortbow", "composite longbow", "composite shortbow"])];
    }
    const c = cache.get(actor);
    if (c) c.ctx.clear();
  },
};
