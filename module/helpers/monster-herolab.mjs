/**
 * Read creature data from Hero Lab import flags (bootstraps, tags, and eval scripts).
 */

import { plainText } from "./monster-text.mjs";

const WEAPONS = {
  wBite: ["bite", 1], wClaw: ["claw", 2], wSlam: ["slam", 1], wGore: ["gore", 1], wSting: ["sting", 1], wTail: ["tail slap", 1],
  wTentacle: ["tentacle", 2], wTch: ["touch", 1, "touch"], wHooves: ["hoof", 2], wGiaRock: ["rock", 1, "ranged"], wSwarm: ["swarm", 1],
  wWeb: ["web", 1, "ranged"], wWing: ["wing", 2], wTalon: ["talon", 2], wRay2: ["ray", 1, "rangedTouch"], wTongue: ["tongue", 1],
  wStamp: ["stamp", 1], wSpit: ["spit", 1, "rangedTouch"], wTchIncor: ["incorporeal touch", 1, "touch"], wHeadButt: ["head butt", 1],
  wPincer: ["pincer", 2], wKick: ["kick", 1], wBlade: ["blade", 1], wChain: ["chain", 1],
};
const TYPES = [[/^typAberr/, "aberration"], [/^typAnimal/, "animal"], [/^typConstru/, "construct"], [/^typDragon/, "dragon"], [/^typElement/, "elemental"],
  [/^typFey/, "fey"], [/^type?Giant/, "giant"], [/^typHumanoi/, "humanoid"], [/^typMagBeas/, "magical beast"], [/^typMonsHum/, "monstrous humanoid"],
  [/^typOoze/, "ooze"], [/^typOutside/, "outsider"], [/^typPlant/, "plant"], [/^typUndead/, "undead"], [/^typVermin/, "vermin"]];
const SUBTYPES = { ExtraP: "extraplanar", Chaoti: "chaotic", Aqua: "aquatic", Incorp: "incorporeal", Tanari: "tanar'ri", Baatez: "baatezu", ShapCh: "shapechanger",
  Eladri: "eladrin", Guardi: "guardinal", Yugolo: "yugoloth", Reptil: "reptilian", Goblin: "goblinoid" };
const ENERGY = { Fire: "fire", Cold: "cold", Acid: "acid", Elec: "electricity", Soni: "sonic", Sonic: "sonic" };
const IMMUNE = { Pois: "poison", Paraly: "paralysis", Sleep: "sleep", Flank: "flanking", Stun: "stunning", Crit: "critical hits", Mind: "mind-affecting",
  Petri: "petrification", Magic: "magic", Charm: "charm", Dis: "disease", Fear: "fear", Poly: "polymorph", EnerDr: "energy drain", Compul: "compulsion",
  AbilDr: "ability drain", AbilDa: "ability damage", Weapon: "weapon damage" };
const DR = { "": "-", Mag: "magic", Good: "good", Evil: "evil", B: "bludgeoning", P: "piercing", S: "slashing", Iron: "cold iron", Sil: "silver", Adam: "adamantine",
  GoCI: "good and cold iron", EvCI: "evil and cold iron", GoSi: "good and silver", EvSi: "evil and silver", Cha: "chaotic", Law: "lawful", GoLa: "good and lawful",
  EpGo: "epic and good", Jade: "jade" };
const SPECIALS = { xImpGrab: "Improved Grab", xPoison: "Poison", xConstrict: "Constrict", xBreathWea: "Breath Weapon", xPounce: "Pounce", xFrightPre: "Frightful Presence",
  xTrample: "Trample", xRake: "Rake", xSwallow: "Swallow Whole", xDisease: "Disease", xGaze: "Gaze", xTrip: "Trip", xRend: "Rend", xEnergyDra: "Energy Drain",
  xFastHeal: "Fast Healing", xRegen: "Regeneration", xParalyze: "Paralysis", xDistract: "Distraction", xAbilDam: "Ability Damage" };
const NEEDS_TEXT = new Set(["xPoison", "xBreathWea", "xDisease", "xGaze", "xFastHeal", "xRegen", "xParalyze", "xDistract", "xAbilDam", "xRend", "xTrample", "xRake"]);

export function heroLabData(actor) {
  for (const f of Object.values(actor?.flags || {})) if (f && typeof f === "object" && Array.isArray(f.bootstraps)) return f;
  return null;
}

const clean = (t) => plainText(String(t).replace(/\{br\}/g, " ").replace(/\{\/?[a-z]+[^}]*\}/gi, "").replace(/¡¯/g, "'"))
  .split(/If a creature with this special attack hits with a melee weapon|A creature with this special attack /)[0].trim();

/** Returns { type, subtype, weapons, qualities, abilities, feats, noScores, reach, speed } or null. */
export function readHeroLab(actor) {
  const f = heroLabData(actor);
  if (!f || !f.bootstraps.length) return null;
  const fields = f.fields || {};
  const tags = (f.tags || []).map((t) => (typeof t === "string" ? { g: t.split(".")[0], t: t.split(".")[1] } : t));
  const ids = [...new Set(f.bootstraps.map(String))];
  const code = (f.evals || []).join("\n").replace(/~[^\n]*/g, "");
  const hd = Number(fields.rHitDice) || 0;

  const type = TYPES.find(([re]) => ids.some((i) => re.test(i)))?.[1] || String(fields.rInfHit || "").match(/levels? of\s+([a-z ]+)/i)?.[1].trim().toLowerCase() || "";
  const subtype = ids.filter((i) => i.startsWith("styp")).map((i) => SUBTYPES[i.slice(4)] || i.slice(4).toLowerCase()).join(", ");
  const value = (id) => Number(code.match(new RegExp(`\\[${id}\\]\\.field\\[Value\\]\\.value\\s*\\+?=\\s*(\\d+)\\s*(?:\\n|$)`))?.[1] || 0);
  const desc = {};
  for (const m of code.matchAll(/\[(\w+)\]\.field\[(?:CustDesc|descript)\]\.text\s*=\s*"([^"]*)"/g)) desc[m[1]] ??= clean(m[2]);

  const q = [];
  const dr = new Map();
  for (const m of code.matchAll(/#applydr\[\s*xDamRd(\w*)\s*,\s*(\d+)\s*\]/g)) {
    if (DR[m[1]] === undefined) continue;
    const list = dr.get(m[2]) || [];
    if (!list.includes(DR[m[1]])) list.push(DR[m[1]]);
    dr.set(m[2], list);
  }
  for (const [amt, list] of dr) q.push(`damage reduction ${amt}/${list.join(" or ")}`);
  for (const m of code.matchAll(/#applyresist\[\s*xDamRs(\w+)\s*,\s*(\d+)\s*\]/g)) if (ENERGY[m[1]]) q.push(`${ENERGY[m[1]]} resistance ${m[2]}`);
  const sr = code.match(/#applysr\[\s*([^\]]+)\]/)?.[1]?.trim();
  if (sr) {
    let v = /^\d+$/.test(sr) ? Number(sr) : 0;
    if (!v && hd) {
      const def = code.match(new RegExp(`\\b${sr.replace(/\W/g, "")}\\s*=\\s*[^\\n]*(?:tHitDice|HitDice)[^\\n]*?\\+\\s*(\\d+)`));
      if (def) v = hd + Number(def[1]);
      const cap = code.match(new RegExp(`minimum\\(\\s*${sr.replace(/\W/g, "")}\\s*,\\s*(\\d+)`));
      if (cap && v) v = Math.min(v, Number(cap[1]));
    }
    if (v) q.push(`spell resistance ${v}`);
  }
  for (const id of ids) {
    let m;
    if ((m = id.match(/^xImm(\w+)$/))) {
      if (ENERGY[m[1]] || IMMUNE[m[1]]) q.push(`immunity to ${ENERGY[m[1]] || IMMUNE[m[1]]}`);
    } else if ((m = id.match(/^xVul(\w+)$/)) && ENERGY[m[1]]) q.push(`vulnerability to ${ENERGY[m[1]]}`);
  }
  const has = (re) => ids.find((i) => re.test(i));
  if (has(/^xScent/)) q.push("scent");
  if (has(/LowLi/)) q.push("low-light vision");
  if (has(/^xAll?AroVis/)) q.push("all-around vision");
  if (has(/Evasion/)) q.push("evasion");
  if (has(/^xUncanny/)) q.push("uncanny dodge");
  for (const [re, label, dflt] of [[/DarkVis/, "darkvision", 60], [/BlindSi/, "blindsight", 0], [/Blindsen/i, "blindsense", 0], [/Tremorsen/, "tremorsense", 0]]) {
    const id = has(re);
    const v = id && (value(id) || Number(desc[id]?.match(/(\d+)[- ]f/)?.[1] || 0) || dflt);
    if (v) q.push(`${label} ${v} ft.`);
  }
  if (value("xFastHeal")) q.push(`fast healing ${value("xFastHeal")}`);
  if (value("xRegen")) q.push(`regeneration ${value("xRegen")}`);

  const abilities = [];
  for (const [id, name] of Object.entries(SPECIALS)) {
    if (!ids.includes(id) && !(id === "xRake" && ids.includes("wRake"))) continue;
    const text = desc[id] || "";
    if (!text && NEEDS_TEXT.has(id)) continue;
    abilities.push({ name, kind: "", text });
  }
  const feats = [];
  if (has(/^fWepFin/)) feats.push("Weapon Finesse");
  if (has(/^fMultiAtt/)) feats.push("Multiattack");
  if (has(/^fImpInit/)) feats.push("Improved Initiative");
  const speed = {};
  for (const [k, re] of [["fly", /^xFly/], ["swim", /^xSwim/], ["climb", /^xClimb/], ["burrow", /^xBurrow/]]) {
    const id = has(re);
    if (id && value(id)) speed[k] = value(id);
  }
  return {
    type, subtype, abilities, feats, speed,
    qualities: [...new Set(q)].join(", "),
    weapons: [...ids, ...(ids.includes("stypSwarm") && !ids.some((i) => WEAPONS[i]) ? ["wSwarm"] : [])].filter((i) => WEAPONS[i]).map((i) => ({ name: WEAPONS[i][0], quantity: WEAPONS[i][1], mode: WEAPONS[i][2] || "melee" })),
    noScores: tags.filter((t) => t.g === "NoScore").map((t) => String(t.t).slice(1).toLowerCase()),
    reach: Number(fields.rReach) || 0,
    hpStart: Number(fields.rHPStart) || 0,
    hd,
  };
}
