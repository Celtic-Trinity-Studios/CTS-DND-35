/**
 * Psionic powers: cost, augmentation parsing, and effect plans.
 */

import {
  int, num, NUM, clamp, emptyPlan, change as C, readDescription, parseSave, durationRounds, parseEffect, addDice, addToFormula,
  diceCount, metaFormula, sentences, ABILITY_LABELS, ENERGY_TYPES, resistKey, SKILL_OPTIONS, memo, hasEffect, describePlan, spellAlias,
} from "./subsystems-effects.mjs";

const DISCIPLINES = /^(clairsentience|metacreativity|psychokinesis|psychometabolism|psychoportation|telepathy)/i;
export const powerCost = (level) => Math.max(1, 2 * int(level) - 1);

export function isPower(item) {
  if (item?.type !== "spell") return false;
  const s = item.system || {};
  if (s.psionic || s.isPower) return true;
  if (DISCIPLINES.test(String(s.school || "").trim())) return true;
  if (/psionic/i.test(String(s.source || ""))) return true;
  const d = typeof s.description === "string" ? s.description : String(s.description?.value || "");
  return /Power Points|Manifesting Time/i.test(d.slice(0, 2500));
}

export function powerKey(name) {
  return String(name || "").replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’]/g, "'").trim();
}

const cache = memo(600);

/** Static facts read from a power's description. */
export function powerInfo(item) {
  const s = item?.system || {};
  const raw = typeof s.description === "string" ? s.description : String(s.description?.value || "");
  return cache(`${item?.name}|${raw.length}|${s.spellLevel}`, () => {
    const { headers, body, paragraphs } = readDescription(item);
    const cut = body.search(/\bAugment\s*:/i);
    const text = cut >= 0 ? body.slice(0, cut).trim() : body;
    const augText = cut >= 0 ? body.slice(cut).replace(/^Augment\s*:\s*/i, "").trim() : "";
    const head = `${s.school || ""} ${headers.preamble || ""} ${headers.discipline || ""}`;
    const desc = [s.domain, s.descriptors, headers.descriptors, /\[([^\]]+)\]/.exec(head)?.[1], /\(([^)]+)\)/.exec(head)?.[1]].flat().filter(Boolean).join(",").toLowerCase();
    const tags = desc.split(/[,;]/).map((t) => t.trim()).filter((t) => t && !/none|see text/.test(t));
    const levels = {};
    for (const part of String(headers.level || s.classLevels || "").split(",")) {
      const m = /^\s*(.+?)\s+(\d+)\s*$/.exec(part);
      if (m) for (const c of m[1].split("/")) levels[c.trim().toLowerCase()] = int(m[2]);
    }
    const val = (v) => String((v && typeof v === "object" ? v.value : v) ?? "").trim();
    const srText = headers["power resistance"] || headers["spell resistance"] || "";
    const key = powerKey(item?.name);
    const parent = PARENTS[key] || {};
    const range = headers.range || val(s.range) || parent.range || "";
    const duration = headers.duration || val(s.duration) || parent.duration || "";
    const saveText = headers["saving throw"] || s.saveText || "";
    const xp = /XP Cost:\s*([\d,]+)\s*XP\b(?! per)/i.exec(text);
    return {
      key, name: String(item?.name || ""), level: Math.max(1, int(s.spellLevel) || 1), levels, headers, text, augText, paragraphs,
      discipline: (DISCIPLINES.exec(String(s.school || "").trim())?.[1] || "").toLowerCase(),
      tags, range, duration, saveText, save: parseSave(saveText),
      area: (headers.area || "").replace(/\.\s+-/g, ".-"), target: headers.target || headers.targets || "", effect: headers.effect || "",
      sr: srText ? /^yes/i.test(srText) && !/harmless/i.test(srText) : Boolean(s.spellResistance),
      time: headers["manifesting time"] || val(s.castingTime),
      xp: xp ? int(xp[1].replace(/,/g, "")) : int(s.xpCost),
      augments: parseAugments(augText),
    };
  });
}

const PARENTS = {
  "recall death": { range: "Medium (100 ft. + 10 ft./level)" },
  "prevenom weapon": { duration: "1 min./level" }, "truevenom weapon": { duration: "1 min./level" },
  "energy adaptation, specified": { range: "Personal", duration: "10 min./level" },
  "concealing amorpha, greater": { range: "Personal" },
  "cloud mind, mass": { range: "Close", duration: "1 min./level" },
  "sense link, forced": { range: "Medium", duration: "1 min./level" },
};

/* ---------- augmentation ---------- */

const UNIT = { round: 1, minute: 10, hour: 600, day: 14400 };

function readAugEffects(t, fx) {
  let m;
  if ((m = /(?:save )?DC (?:for this power )?increases by (\d+)/i.exec(t))) fx.dc = int(m[1]);
  if ((m = /(?:damage|heal|repairs?|transfer)[^.;]*?(?:increases by|an additional|additional)\s+(\d+d\d+)/i.exec(t)) || (m = /(?:heal|repairs?) an additional (\d+d\d+)/i.exec(t))) fx.dice = m[1];
  else if ((m = /increases by (\w+) dice? \(d(\d+)\)/i.exec(t))) fx.dice = `${num(m[1]) || 1}d${m[2]}`;
  else if ((m = /(?:damage|healing)[^.]*?increases by (\d+) points?/i.exec(t)) || (m = /transfer an additional (\d+) points/i.exec(t))) fx.flat = int(m[1]);
  if ((m = /(?:maximum of|max(?:imum)?)\s+(\d+d\d+|\d+)/i.exec(t))) fx.cap = m[1];
  if ((m = /temporary hit points[^.]*?increases by (\d+)/i.exec(t))) fx.flat = int(m[1]);
  if ((m = /(?:bonus|damage reduction|resistance)[^.;]*?(?:increases|improves)(?:[^.]*?)? by (\d+)/i.exec(t)) || (m = /improves [^.]*?bonus[^.]*? by (\d+)/i.exec(t)) || (m = /grants a \+(\d+) bonus/i.exec(t))) fx.bonus = int(m[1]);
  if ((m = /duration[^.]*?increases by (\d+) (round|minute|hour|day)/i.exec(t))) fx.rounds = int(m[1]) * UNIT[m[2].toLowerCase()];
  if ((m = /(?:radius|range)[^.]*?increases? by (\d+) f/i.exec(t))) fx.range = int(m[1]);
  if (/additional target/i.test(t)) fx.targets = 1;
  if (/manifester level increases by (\d+)/i.test(t)) fx.pen = int(/manifester level increases by (\d+)/i.exec(t)[1]);
  if ((m = /manifest this power as an? (swift|immediate|move) action/i.exec(t))) fx.action = m[1].toLowerCase();
  return fx;
}

/**
 * Parse an Augment section.
 * Returns { options: [{ id, cost, repeat, text, fx }], perDice: { every, dc, pen }, shared: { every, dc } }.
 */
export function parseAugments(text) {
  const out = { options: [], perDice: null, shared: null };
  if (!text || /^see above/i.test(text)) return out;
  let t = text.replace(/^You can (?:augment|manifest) this power in [^.]*\.\s*/i, "");
  const shared = /In addition,\s*for every (\d+)?\s*additional power points? you spend to (?:achieve|increase)[^,]*,\s*([^.]*\.)/i.exec(t);
  if (shared) {
    out.shared = { every: int(shared[1]) || 1, ...readAugEffects(shared[2], {}) };
    t = t.replace(shared[0], "");
  }
  const per = /For each extra (\w+)(?:d\d+ points| dice) of damage,\s*([^.]*\.)/i.exec(t);
  if (per) {
    out.perDice = { every: num(per[1]) || 2, ...readAugEffects(per[2], {}) };
    t = t.replace(per[0], "");
  }
  t = t.replace(/\s*In addition,\s*for every/i, " For every");
  const parts = /(?:^|\s)1\.\s/.test(t) ? t.split(/(?:^|\s)\d\.\s+/).filter(Boolean) : [t];
  const chunks = [];
  for (const p of parts) {
    // Several "If you spend" clauses in one option become separate options.
    const sub = p.split(/(?=(?:For (?:every|each)|If you spend)\s)/i).map((x) => x.trim()).filter(Boolean);
    if (sub.length > 1 && sub.every((x) => /^If you spend/i.test(x))) chunks.push(...sub);
    else chunks.push(p.trim());
  }
  for (const c of chunks) {
    const rep = new RegExp(`For (?:every|each) (${NUM})?\\s*additional power points?`, "i").exec(c);
    const once = new RegExp(`If you spend (${NUM}) additional power points?`, "i").exec(c);
    const hit = rep || once;
    if (!hit) continue;
    const body = c.slice(hit.index);
    const short = (sentences(body)[0] || body).replace(/^(?:For (?:every|each)|If you spend)[ ,\w]*?power points?(?: you spend)?,?\s*/i, "").replace(/^this power's /i, "");
    out.options.push({ id: `aug${out.options.length}`, cost: num(hit[1]) || 1, repeat: Boolean(rep), text: short.replace(/\.$/, ""), fx: readAugEffects(body, {}) });
  }
  return out;
}

/** Total the effects of chosen augment steps. steps: { aug0: n } or a number of points for the first option. */
export function applyAugments(aug, steps = {}) {
  const total = { spent: 0, dc: 0, dice: "", flat: 0, bonus: 0, rounds: 0, range: 0, targets: 0, pen: 0, action: "", cap: "", n: [], notes: [] };
  if (typeof steps === "number") {
    const first = aug.options[0];
    steps = first ? { [first.id]: Math.floor(steps / first.cost) } : {};
  }
  aug.options.forEach((o, i) => {
    const n = Math.max(0, o.repeat ? int(steps[o.id]) : (steps[o.id] ? 1 : 0));
    total.n[i] = n;
    if (!n) return;
    total.spent += n * o.cost;
    for (const k of ["dc", "flat", "bonus", "rounds", "range", "targets", "pen"]) total[k] += int(o.fx[k]) * n;
    if (o.fx.dice) {
      const [c, s] = o.fx.dice.split("d");
      total.dice = total.dice ? addDice(total.dice, `${int(c) * n}d${s}`) : `${int(c) * n}d${s}`;
    }
    if (o.fx.cap) total.cap = o.fx.cap;
    if (o.fx.action) total.action = o.fx.action;
    if (!Object.keys(o.fx).length) total.notes.push(`Augmented${n > 1 ? ` x${n}` : ""}: ${o.text}.`);
  });
  if (aug.perDice && total.dice) {
    const k = Math.floor(diceCount(total.dice) / aug.perDice.every);
    total.dc += k * int(aug.perDice.dc);
    total.pen += k * int(aug.perDice.pen);
  }
  if (aug.shared && total.spent) total.dc += Math.floor(total.spent / aug.shared.every) * int(aug.shared.dc);
  return total;
}

function augFormula(f, a) {
  let out = String(f);
  if (a.dice) out = addDice(out, a.dice);
  if (a.flat) out = addToFormula(out, a.flat);
  if (a.cap) {
    if (/d/.test(a.cap) && diceCount(out) > diceCount(a.cap)) out = a.cap;
    else if (/^\d+$/.test(a.cap) && /^\d+$/.test(out)) out = String(Math.min(int(out), int(a.cap)));
  }
  return out;
}

/* ---------- curated powers ---------- */

const D = (formula, type = "", more = {}) => ({ formula, type, ...more });
const K = (key, rounds, more = {}) => ({ key, rounds, ...more });
const dr = (n, bypass = "-") => C("dr", n, "", { note: bypass });
const sk = (keys, n, type = "") => keys.split(" ").map((k) => C(`skill:${k}`, n, type));
const H = (o) => ({ hostile: true, ...o });
const dmg = (f, type, more) => H({ damage: D(f, type), ...more });
const cond = (key, more = {}, rounds) => H({ conditions: [K(key, rounds)], ...more });
const buff = (changes, more = {}) => ({ changes, ...more });
const fx = (extra, more = {}) => ({ extra, ...more });
const track = (t, more = {}) => ({ track: t, ...more });
const ABIL_CHOICE = [{ label: "Ability", options: Object.entries(ABILITY_LABELS).map(([value, label]) => ({ value, label })) }];
const PSI_ENERGY = ["fire", "cold", "electricity", "sonic"];
const E_CHOICE = [{ label: "Energy", options: PSI_ENERGY }];
const KNOW_CHOICE = [{ label: "Knowledge", options: SKILL_OPTIONS.filter((o) => o.label.startsWith("Knowledge")) }];

function energy(f, c, more = {}) {
  const type = PSI_ENERGY.includes(c.choice) ? c.choice : "fire";
  const base = augFormula(f, c.a);
  const n = diceCount(base);
  const formula = addToFormula(base, type === "fire" || type === "cold" ? n : type === "sonic" ? -n : 0);
  const p = H({ damage: D(formula, type), choices: E_CHOICE, fixed: true, ...more });
  if (type === "cold" && !more.touch) p.save = { ability: "fort", kind: "half" };
  if (type === "electricity") { p.pen = 2; if (!more.touch) p.dcMod = 2; }
  return p;
}
const adapt = (ml) => (ml >= 13 ? 30 : ml >= 9 ? 20 : 10);
const types = (n) => (n === 1 ? ["humanoid", "animal", "fey", "giant", "magical", "monstrous"] : n >= 2 ? undefined : ["humanoid"]);
const typeAug = (a) => types(a.n[1] ? 2 : a.n[0] ? 1 : 0);
const venom = (c, f, weapon) => fx({ onHit: [{ kind: "sub", label: `${f} Con damage`, once: true, scope: weapon ? "weapon" : "natural", dc: 10 + Math.floor(c.ml / 2) + c.mod, plan: { hostile: true, save: { ability: "fort", kind: "negates" }, tags: ["poison"], ability: [{ ability: "con", formula: f }] } }] }, { self: true, fixed: true });
const CLAWS = [[0, "1d3", "1d4", "1d6"], [2, "1d4", "1d6", "1d8"], [4, "1d6", "1d8", "2d6"], [6, "1d8", "2d6", "3d6"], [10, "2d6", "3d6", "4d6"], [14, "3d6", "4d6", "5d6"], [18, "4d6", "5d6", "6d6"]];
const BITE = { fine: "1d2", dim: "1d3", tiny: "1d4", sm: "1d6", med: "1d8", lg: "2d6", huge: "2d8", grg: "4d6", col: "6d6" };
const sizeCol = (s) => (["fine", "dim", "tiny", "sm"].includes(s) ? 1 : ["lg", "huge", "grg", "col"].includes(s) ? 3 : 2);
const meta = (scope) => (c) => fx({ weapon: { enhancement: 1 + c.a.bonus, scope } }, { fixed: true, self: scope === "natural", rounds: c.a.n[0] ? 600 * c.ml : undefined });
const clawEnergy = (scope) => (c) => {
  const type = ["fire", "cold", "electricity"].includes(c.choice) ? c.choice : "fire";
  return fx({ extraDamage: [{ formula: "1d6", type, scope }, { formula: "1d10", type, scope, onCrit: true }] }, { self: scope === "natural", choices: [{ label: "Energy", options: ["fire", "cold", "electricity"] }] });
};
const grow = (dir, long) => (c) => {
  const n = c.a.n[0] ? 2 : 1;
  return buff([C("str", 2 * n * dir, "size"), C("dex", -2 * n * dir, "size")], { sizeSteps: n * dir, rounds: c.a.n[2] ? long * c.ml : undefined });
};
const link = (mode) => H({ special: "link", linkMode: mode });

const POWERS = {
  "adapt body": () => track("Adapted to hostile environments"),
  "affinity field": (c) => ({ special: "link", linkMode: "affinity", specialOnly: true, hostile: true }),
  "animal affinity": (c) => {
    const keys = Object.keys(ABILITY_LABELS);
    const first = keys.includes(c.choice) ? c.choice : "str";
    const order = [first, ...keys.filter((k) => k !== first)].slice(0, 1 + Math.floor(c.a.spent / 5));
    return buff(order.map((k) => C(k, 4, "enhancement")), { choices: ABIL_CHOICE });
  },
  "assimilate": () => dmg("20d6", "", { touch: "melee", drain: "half" }),
  "astral construct": (c) => ({ special: "construct", specialOnly: true, constructLevel: clamp(1 + Math.floor(c.a.spent / 2), 1, 9), summary: `summons a level ${clamp(1 + Math.floor(c.a.spent / 2), 1, 9)} astral construct` }),
  "attraction": (c) => H({ track: `Attracted (+${4 + c.a.bonus} on interaction checks against it)`, selfBuff: { changes: sk("blf dip int sen", 4 + c.a.bonus).map((x) => ({ ...x, condition: "toggle:Attraction" })) }, fixed: true }),
  "aura alteration": () => ({ cure: { conditions: ["charmed", "confused", "fascinated"] } }),
  "aversion": () => H({ changes: [C("attack", -2, "", { toggle: "Aversion" }), C("allSkills", -2, "", { toggle: "Aversion" })] }),
  "baleful teleport": () => dmg("9d6"),
  "banishment, psionic": () => H({ track: "Banished", only: ["extraplanar", "outsider", "elemental"] }),
  "bestow power": (c) => ({ special: "bestow", amount: 2 + 2 * Math.floor(c.a.spent / 3), summary: `grants ${2 + 2 * Math.floor(c.a.spent / 3)} power points` }),
  "biofeedback": (c) => buff([dr(2 + c.a.bonus)], { fixed: true }),
  "bite of the wolf": (c) => {
    const extra = Math.floor(c.ml / 5);
    return fx({ grant: [{ name: "Bite of the Wolf", damage: BITE[c.size] || "1d8", type: "piercing", extra: extra ? `${extra}d8` : "" }] });
  },
  "body adjustment": () => ({ heal: "1d12" }),
  "body purification": (c) => ({ special: "purify", amount: 2 + c.a.spent, choices: ABIL_CHOICE, summary: `restores ${2 + c.a.spent} ability damage` }),
  "bolt": (c) => fx({ weapon: { enhancement: 1 + c.a.bonus, scope: "ranged" } }, { self: true, fixed: true, notes: ["Creates 2d4 pieces of ammunition."] }),
  "brain lock": (c) => cond("dazed", { only: typeAug(c.a), tags: ["mind-affecting"] }, c.ml),
  "breath of the black dragon": () => dmg("11d6", "acid"),
  "burst": () => buff([C("landSpeed", 10)]),
  "call to mind": () => ({ special: "check", specialOnly: true, bonus: 4, choices: KNOW_CHOICE, summary: "reroll a Knowledge check at +4" }),
  "call weaponry": (c) => ({ special: "callWeapon", specialOnly: true, amount: c.a.bonus, summary: "calls a weapon to hand", choices: [{ label: "Weapon", options: ["Longsword", "Greatsword", "Sword, short", "Rapier", "Battleaxe", "Greataxe", "Warhammer", "Morningstar", "Longspear", "Dagger", "Longbow", "Crossbow, light"] }] }),
  "catapsi": () => fx({ catapsi: 4 }, { hostile: true, save: { ability: "", kind: "" } }),
  "catfall": (c) => track(`Falls count as ${10 + 10 * c.a.spent} ft shorter`),
  "chameleon": () => buff(sk("hid", 10, "enhancement")),
  "charm, psionic": (c) => cond("charmed", { only: typeAug(c.a), tags: ["mind-affecting", "charm"] }, c.a.n[2] ? 14400 * c.ml : undefined),
  "claw of energy": clawEnergy("natural"),
  "weapon of energy": clawEnergy("weapon"),
  "claws of the beast": (c) => {
    const row = [...CLAWS].reverse().find((r) => c.a.spent >= r[0]);
    return fx({ grant: [{ name: "Claws of the Beast", damage: row[sizeCol(c.size)], type: "slashing", count: 2 }] });
  },
  "claws of the vampire": () => fx({ healOnHit: "half", scope: "natural" }),
  "vampiric blade": () => fx({ healOnHit: "half", scope: "weapon" }, { self: true }),
  "cloud mind": () => H({ track: "Unaware of the manifester" }),
  "cloud mind, mass": (c) => H({ track: "Unaware of the manifester", save: { ability: "will", kind: "negates" }, maxTargets: c.ml }),
  "compression": grow(-1, 10),
  "expansion": grow(1, 100),
  "conceal thoughts": () => buff([C("skill:blf", 10, "circumstance"), C("saves", 4, "", { vs: "mind-affecting" })]),
  "concealing amorpha": () => buff([C("concealment", 20)], { self: true }),
  "concealing amorpha, greater": () => buff([C("concealment", 50)], { self: true }),
  "concussion blast": (c) => dmg("1d6", "force", { maxTargets: 1 + c.a.targets }),
  "control body": () => cond("helpless"),
  "control object": (c) => dmg(addToFormula("1d6", c.mod), "bludgeoning", { touch: "ranged", notes: ["The animated object attacks once per round."] }),
  "crisis of breath": (c) => H({ only: typeAug(c.a), save: { ability: "will", kind: "negates" }, special: "breath", maxTargets: c.a.n[2] ? 4 : 1, summary: "suffocates" }),
  "crisis of life": (c) => H({ kill: true, killHd: 11 + c.a.spent, savedDamage: "7d6", tags: ["death"] }),
  "crystal shard": () => dmg("1d6", "piercing", { touch: "ranged" }),
  "crystallize": () => cond("petrified", {}, 0),
  "danger sense": (c) => buff([C("ref", 4, "insight", { vs: "trap" }), C("ac", 4, "insight", { vs: "trap" })], { extra: c.a.n[1] ? { traits: { uncannyDodge: true, improvedUncannyDodge: true } } : c.a.n[0] ? { traits: { uncannyDodge: true } } : {} }),
  "darkvision, psionic": () => buff([C("darkvision", 60)]),
  "daze, psionic": (c) => cond("dazed", { maxHd: 4 + c.a.spent, only: ["humanoid"] }, 1),
  "death urge": (c) => H({ special: "selfHarm", rounds: 1 + c.a.rounds, summary: "subject attacks itself" }),
  "deceleration": () => H({ extra: { halfSpeed: true } }),
  "decerebrate": () => cond("helpless", { notes: ["The subject dies in 1d4 days without extreme measures."] }, 0),
  "deja vu": () => H({ track: "Must repeat its last actions" }),
  "demoralize": () => cond("shaken", { enemiesOnly: true }),
  "destiny dissonance": () => cond("sickened", { touch: "melee" }),
  "detect hostile intent": () => fx({ traits: { uncannyDodge: true } }, { self: true }),
  "dimension door, psionic": () => ({ special: "teleport", specialOnly: true, summary: "teleports" }),
  "dimension slide": () => ({ special: "teleport", specialOnly: true, summary: "teleports" }),
  "dimension swap": () => ({ special: "swap", specialOnly: true, summary: "swaps places" }),
  "dimensional anchor, psionic": () => H({ touch: "ranged", track: "Cannot use extradimensional travel" }),
  "disable": (c) => cond("disabled", { maxHd: 4 + c.a.spent }),
  "disintegrate, psionic": () => dmg("22d6", "", { touch: "ranged", savedDamage: "5d6" }),
  "dismissal, psionic": () => H({ track: "Dismissed to its home plane", only: ["extraplanar", "outsider", "elemental"] }),
  "dispel psionics": (c) => ({ special: "dispel", specialOnly: true, hostile: true, amount: Math.min(10, c.ml) + Math.min(10, 2 * c.a.spent), summary: "dispels effects" }),
  "dispelling buffer": () => fx({ dispelBuffer: 5 }, { track: "+5 to the DC to dispel effects" }),
  "dissipating touch": () => dmg("1d6", "", { touch: "melee" }),
  "dissolving touch": () => dmg("4d6", "acid", { touch: "melee" }),
  "dissolving weapon": (c) => fx({ onHit: [{ kind: "sub", label: `${augFormula("4d6", c.a)} acid`, once: true, scope: "weapon", plan: { hostile: true, damage: D(augFormula("4d6", c.a), "acid") } }] }, { self: true, fixed: true, rounds: 10 }),
  "distract": () => H({ changes: sk("lis spt src sen", -4) }),
  "divination, psionic": (c) => ({ special: "chance", specialOnly: true, amount: Math.min(90, 70 + c.ml), summary: "chance of a useful answer" }),
  "dominate, psionic": (c) => {
    const r = c.a.n[5] ? 14400 * c.ml : c.a.n[4] ? 14400 : c.a.n[3] ? 600 : c.ml;
    return cond("charmed", { only: typeAug(c.a), tags: ["mind-affecting", "compulsion"], maxTargets: 1 + c.a.targets }, r);
  },
  "duodimensional claw": () => fx({ weapon: { keen: true, scope: "natural" } }),
  "keen edge, psionic": () => fx({ weapon: { keen: true, scope: "weapon" } }),
  "ectoplasmic cocoon": () => cond("helpless", { notes: ["Cocoon: hardness 8, 20 hp."] }),
  "ectoplasmic cocoon, mass": () => cond("helpless"),
  "ectoplasmic form": () => buff([dr(10, "magic"), C("flySpeed", 20)], { extra: { immunities: ["poison", "critical"] } }),
  "ectoplasmic shambler": (c) => dmg(String(Math.max(1, Math.floor(c.ml / 2))), "", { extra: { dot: { formula: String(Math.max(1, Math.floor(c.ml / 2))), type: "" } }, area: "30-ft.-radius spread" }),
  "ego whip": () => H({ ability: [{ ability: "cha", formula: "1d4", half: true }], conditions: [K("dazed", 1)] }),
  "elfsight": () => buff(sk("src spt", 2), { extra: { senses: { lowLightVision: true } } }),
  "empathic feedback": (c) => fx({ retaliate: { max: 5 + c.a.spent } }, { fixed: true }),
  "empathic transfer": (c) => ({ special: "transfer", amount: augFormula("2d10", c.a), fixed: true, summary: `transfers ${augFormula("2d10", c.a)} damage to you` }),
  "empathic transfer, hostile": (c) => {
    const amt = Math.max(1, Math.min(50 + Math.min(40, c.a.flat), c.wounds ?? 999));
    return H({ damage: D(String(amt)), drain: "heal", fixed: true, ...(c.a.n[1] ? { area: "20-ft.-radius spread centered on you" } : { touch: "melee" }) });
  },
  "empathy": () => buff(sk("blf dip int sen", 2, "insight"), { self: true }),
  "empty mind": () => buff([C("will", 2)]),
  "energy ball": (c) => energy("7d6", c),
  "energy bolt": (c) => energy("5d6", c),
  "energy burst": (c) => energy("5d6", c),
  "energy cone": (c) => energy("5d6", c),
  "energy wave": (c) => energy("13d6", c),
  "energy missile": (c) => energy("3d6", c, { maxTargets: 5 }),
  "energy push": (c) => energy("2d6", c, { notes: ["Pushed back 5 ft + 5 ft per 5 damage on a failed Strength check."] }),
  "energy ray": (c) => energy("1d6", c, { touch: "ranged" }),
  "energy stun": (c) => energy("1d6", c, { conditions: [K("stunned", 1, { save: "will" })] }),
  "energy current": (c) => {
    const p = energy("9d6", c, { maxTargets: 2 + int(c.a.n[1]) });
    p.extra = { dot: { formula: p.damage.formula, type: p.damage.type, save: p.save?.ability || "ref", dc: c.dc + int(p.dcMod) } };
    return p;
  },
  "energy wall": (c) => energy(addToFormula("2d6", Math.min(20, c.ml)), c, { area: "" }),
  "energy retort": (c) => {
    const p = energy("4d6", c);
    return fx({ retaliate: { formula: p.damage.formula, type: p.damage.type, any: true, save: p.save?.ability || "ref", dc: c.dc + int(p.dcMod) } }, { self: true, choices: E_CHOICE });
  },
  "energy adaptation": (c) => buff(ENERGY_TYPES.map((e) => C(resistKey(e), adapt(c.ml)))),
  "energy conversion": (c) => buff(ENERGY_TYPES.map((e) => C(resistKey(e), adapt(c.ml))), { self: true }),
  "energy adaptation, specified": (c) => buff([C(resistKey(ENERGY_TYPES.includes(c.choice) ? c.choice : "fire"), adapt(c.ml))], { self: true, choices: [{ label: "Energy", options: ENERGY_TYPES }] }),
  "entangling ectoplasm": () => cond("entangled", { touch: "ranged" }),
  "eradicate invisibility": () => H({ cure: { conditions: ["invisible"] }, area: "50-ft.-radius burst centered on you" }),
  "escape detection": (c) => track(`Divinations need a check vs DC ${13 + Math.min(10, c.ml)}`),
  "ethereal jaunt, psionic": () => cond("incorporeal", { hostile: false }),
  "etherealness, psionic": () => cond("incorporeal", { hostile: false }),
  "evade burst": (c) => fx({ traits: c.a.spent >= 4 ? { evasion: true, improvedEvasion: true } : { evasion: true } }, { rounds: 1 }),
  "exhalation of the black dragon": () => dmg("3d6", "acid", { touch: "ranged" }),
  "fate link": () => ({ ...link("fate"), specialOnly: true, maxTargets: 2, summary: "links two creatures' damage" }),
  "fate of one": () => ({ special: "reroll", specialOnly: true, summary: "reroll one d20" }),
  "float": () => buff([C("swimSpeed", 10)]),
  "fly, psionic": () => buff([C("flySpeed", 60)]),
  "overland flight, psionic": () => buff([C("flySpeed", 40)]),
  "force screen": () => buff([C("shield", 4, "shield")]),
  "form of doom": () => buff([C("naturalArmor", 5), dr(5), C("str", 4), C("landSpeed", 10), ...sk("dis clm jmp", 10)], { extra: { grant: [{ name: "Tentacles", damage: "2d8", type: "bludgeoning", count: 4, secondary: true }] }, notes: ["Frightful presence when charging: Will DC 16 + Cha or shaken for 5d6 rounds."] }),
  "freedom of movement, psionic": () => ({ cure: { conditions: ["grappled", "entangled", "paralyzed", "pinned", "slowed", "restrained"] }, extra: { immunities: ["paralysis"] } }),
  "fuse flesh": () => H({ touch: "melee", conditions: [K("helpless"), K("blinded", undefined, { save: "fort" })] }),
  "graft weapon": () => buff([C("meleeAttack", 1, "competence"), C("meleeDamage", 1, "competence")]),
  "grease, psionic": () => cond("prone", { save: { ability: "ref", kind: "negates" }, area: "10-ft.-by-10-ft. area" }, 0),
  "grip of iron": () => buff([C("grapple", 4, "enhancement")]),
  "hail of crystals": () => dmg("9d4", "slashing", { notes: ["A creature struck directly by the ball also takes 5d4 bludgeoning."] }),
  "hustle": () => track("One extra move action this turn", { rounds: 1 }),
  "id insinuation": (c) => cond("confused", { maxTargets: 1 + c.a.targets }, c.ml),
  "immovability": () => buff([dr(15)], { extra: { immobile: true } }),
  "inertial armor": () => buff([C("armor", 4, "armor")]),
  "inertial barrier": () => buff([dr(5)]),
  "inflict pain": (c) => H({ changes: [C("attack", -4), C("allSkills", -4)], savedChanges: [C("attack", -2), C("allSkills", -2)], maxTargets: 1 + c.a.targets }),
  "insanity": (c) => cond("confused", { maxTargets: 1 + c.a.targets }, 0),
  "intellect fortress": () => fx({ halfFrom: ["spell"] }, { track: "Half damage from powers and spells" }),
  "iron body, psionic": () => buff([dr(15, "adamantine"), C("str", 6, "enhancement"), C("dex", -6)], { extra: { immunities: ["poison", "disease", "stun", "critical", "ability-damage"], halfFrom: ["acid", "fire"], halfSpeed: true } }),
  "leech field": () => fx({ leech: true }, { track: "Gain power points when saving against powers" }),
  "matter agitation": () => dmg("1", "fire", { extra: { dot: { formula: "1d6", type: "fire" } } }),
  "mental barrier": () => buff([C("deflection", 4, "deflection")]),
  "mental disruption": () => cond("dazed", { enemiesOnly: true }, 1),
  "metaconcert": (c) => buff([C("spellDc", Math.max(1, c.count)), C("saves", Math.max(1, c.count), "", { vs: "spell" })]),
  "metamorphosis": (c) => ({ heal: String(c.ml), track: `Assumed form (up to ${Math.min(15, c.ml)} HD)` }),
  "metamorphosis, greater": (c) => ({ heal: String(c.ml), track: `Assumed form (up to ${Math.min(25, c.ml)} HD)` }),
  "metaphysical claw": meta("natural"),
  "metaphysical weapon": meta("weapon"),
  "microcosm": (c) => cond("helpless", { maxHp: (c.count > 1 ? 30 : 100) + 10 * c.a.spent, tags: ["mind-affecting"] }, 0),
  "mind blank, personal": () => fx({ immunities: ["mind-affecting"] }),
  "mind blank, psionic": () => fx({ immunities: ["mind-affecting"] }),
  "mind thrust": () => dmg("1d10"),
  "mind trap": () => fx({ mindTrap: "1d6" }, { track: "Telepathy attackers lose 1d6 power points" }),
  "mindwipe": (c) => H({ negativeLevels: String(2 + int(c.a.n[1])) }),
  "moment of prescience, psionic": (c) => buff(["attack", "saves", "allSkills"].map((k) => C(k, Math.min(25, c.ml), "insight", { toggle: "Moment of Prescience" }))),
  "oak body": () => buff([dr(10, "slashing"), C("naturalArmor", 5, "enhancement"), C("str", 4, "enhancement"), C("dex", -2)], { extra: { immunities: ["ability-damage", "disease", "poison", "stun"], halfFrom: ["cold"], vulnerable: ["fire"], halfSpeed: true } }),
  "painful strike": () => fx({ extraDamage: [{ formula: "1d6", type: "", scope: "natural" }] }),
  "power leech": () => H({ special: "leech", amount: "1d6", gain: 1, summary: "drains 1d6 power points" }),
  "power resistance": (c) => buff([C("sr", 12 + c.ml)]),
  "precognition": () => buff(["attack", "damage", "saves", "allSkills"].map((k) => C(k, 2, "insight", { toggle: "Precognition" }))),
  "precognition, greater": () => buff(["attack", "damage", "saves", "allSkills"].map((k) => C(k, 4, "insight", { toggle: "Precognition" }))),
  "precognition, defensive": () => buff([C("ac", 1, "insight"), C("saves", 1, "insight")]),
  "precognition, offensive": () => buff([C("attack", 1, "insight")]),
  "prescience, offensive": () => buff([C("damage", 2, "insight")]),
  "prevenom": (c) => venom(c, String(2 + c.a.flat), false),
  "prevenom weapon": (c) => venom(c, String(2 + 2 * Math.floor(c.a.spent / 6)), true),
  "truevenom": (c) => venom(c, "1d8", false),
  "truevenom weapon": (c) => venom(c, "1d8", true),
  "prowess": () => ({ special: "attack", specialOnly: true, summary: "extra attack of opportunity" }),
  "psionic blast": (c) => cond("stunned", {}, 1 + c.a.rounds),
  "psionic lion's charge": (c) => buff([C("meleeAttack", 2), C("ac", -2), ...(c.a.spent ? [C("meleeDamage", c.a.spent, "circumstance")] : [])], { rounds: 1, fixed: true, notes: ["You may make a full attack after charging this round."] }),
  "psionic repair damage": (c) => ({ heal: augFormula(`3d8 + ${c.ml}`, c.a), only: ["construct"], fixed: true }),
  "psionic revivify": () => ({ special: "revive", summary: "revives a creature that just died" }),
  "psionic scent": () => fx({ senses: { scent: true } }),
  "psychic chirurgery": () => ({ cure: { conditions: ["charmed", "confused", "dazed", "fascinated", "frightened", "panicked", "shaken"], negativeLevels: true } }),
  "psychic crush": (c) => H({ special: "crush", dcMod: -4, savedDamage: augFormula("3d6", c.a), fixed: true, tags: ["mind-affecting"], summary: "drops target to -1 hp" }),
  "psychic vampire": (c) => H({ touch: "melee", special: "leech", amount: String(2 * c.ml), gain: 0, fallback: ["int", "wis", "cha"].includes(c.choice) ? c.choice : "int", choices: [{ label: "Ability (nonpsionic foe)", options: ["int", "wis", "cha"].map((value) => ({ value, label: ABILITY_LABELS[value] })) }], summary: `drains ${2 * c.ml} power points` }),
  "recall agony": () => dmg("2d6"),
  "recall death": () => H({ kill: true, savedDamage: "5d6", tags: ["death"] }),
  "remote view trap": () => dmg("8d6", "electricity", { self: false }),
  "restoration, psionic": () => ({ cure: { conditions: ["fatigued", "exhausted", "confused"], ability: true, drain: true, negativeLevels: true } }),
  "restore extremity": () => ({ heal: "1d8" }),
  "second chance": () => ({ special: "reroll", specialOnly: true, summary: "reroll one d20" }),
  "shadow body": () => buff([dr(10, "magic"), C("darkvision", 60), C("skill:hid", 15, "", { toggle: "In shadow" })], { extra: { immunities: ["critical", "ability-damage", "disease", "poison"], halfFrom: ["acid", "electricity", "fire"] } }),
  "share pain": () => ({ special: "link", linkMode: "share", specialOnly: true, summary: "splits damage with an ally" }),
  "share pain, forced": () => ({ ...link("share"), specialOnly: true, summary: "forces a foe to share your damage" }),
  "shatter mind blank": (c) => H({ special: "dispel", amount: Math.min(20, c.ml), onlyBuff: /mind blank/i.source, summary: "ends mind blank" }),
  "skate": () => buff([C("landSpeed", 15, "enhancement")]),
  "steadfast perception": () => buff(sk("spt src", 6, "enhancement")),
  "stomp": () => H({ damage: D("1d4", "", { nonlethal: true }), conditions: [K("prone", 0)] }),
  "strength of my enemy": (c) => fx({ onHit: [{ kind: "sub", label: "siphon 1 Str", siphon: 8 + 2 * int(c.a.n[0]), plan: { hostile: true, ability: [{ ability: "str", formula: "1" }] } }] }, { fixed: true }),
  "suggestion, psionic": (c) => H({ track: "Following a suggestion", maxTargets: 1 + c.a.targets }),
  "swarm of crystals": () => dmg("3d4", "slashing"),
  "synesthete": () => buff(sk("spt src lis", 4, "circumstance")),
  "telekinetic maneuver": (c) => ({ special: "maneuver", specialOnly: true, hostile: true, amount: c.ml + c.mod + c.a.bonus, summary: "telekinetic maneuver check" }),
  "telekinetic thrust": (c) => dmg("1d6", "bludgeoning", { maxTargets: Math.min(15, c.ml) }),
  "telempathic projection": () => H({ track: "Attitude improved", selfBuff: { changes: sk("blf dip int prf sen", 4).map((x) => ({ ...x, condition: "toggle:Telempathic Projection" })) } }),
  "temporal acceleration": (c) => track(`${1 + c.a.rounds} round(s) of apparent time`, { rounds: 1 + c.a.rounds, fixed: true }),
  "thicken skin": () => buff([C("naturalArmor", 1, "enhancement")]),
  "thought shield": (c) => fx({ mindSr: 13 + c.a.spent }, { fixed: true, rounds: 1 + c.a.spent }),
  "tower of iron will": (c) => fx({ mindSr: 19 + c.a.spent }, { fixed: true, rounds: 1 + c.a.spent }),
  "time hop": () => cond("helpless", { notes: ["The subject is absent until the duration ends or it makes a DC 15 Wisdom check."] }),
  "timeless body": () => fx({ invulnerable: true }),
  "tornado blast": () => dmg("17d6", "", { notes: ["Direct contact (ranged touch) deals an extra 8d6."] }),
  "touchsight": (c) => fx({ senses: { blindsight: 60 + 10 * Math.floor(c.a.spent / 2) } }, { fixed: true }),
  "true metabolism": () => buff([C("fastHealing", 10)]),
  "true seeing, psionic": () => track("Sees through illusions, invisibility, and darkness"),
  "ubiquitous vision": () => buff([...sk("spt src", 4, "enhancement"), C("saves", -4, "", { vs: "gaze" })], { extra: { traits: { improvedUncannyDodge: true } } }),
  "ultrablast": () => dmg("13d6", "", { enemiesOnly: true }),
  "vigor": () => ({ tempHp: "5" }),
  "wall walker": () => buff([C("climbSpeed", 20)]),
};

const CUSTOM_AUG = {
  "claws of the beast": { options: [{ id: "aug0", cost: 2, repeat: true, text: "larger claws (2, 4, 6, 10, 14, 18 extra points)", fx: {} }], perDice: null, shared: null },
  "prevenom weapon": { options: [{ id: "aug0", cost: 6, repeat: true, text: "+2 Constitution damage", fx: { flat: 2 } }], perDice: null, shared: null },
};
export const augmentsFor = (info) => CUSTOM_AUG[info.key] || info.augments;

export function hasCuratedPower(name) {
  return Object.hasOwn(POWERS, powerKey(name));
}

/**
 * Build the effect plan for manifesting a power.
 * opts: { ml, steps, choice, mod, dc, size, count, wounds, empower, maximize, extend }
 */
export function powerPlan(item, opts = {}) {
  const info = powerInfo(item);
  const ml = Math.max(1, int(opts.ml) || 1);
  const a = applyAugments(augmentsFor(info), opts.steps || {});
  const c = { ml, a, choice: opts.choice || "", mod: int(opts.mod), dc: int(opts.dc) + a.dc, size: opts.size || "med", count: int(opts.count) || 1, wounds: opts.wounds };
  let rounds = durationRounds(info.duration, ml);
  if (!rounds && /concentration/i.test(info.duration)) rounds = ml;
  const personal = /^personal/i.test(info.range) && !/\bor\b/i.test(info.range);
  const make = POWERS[info.key];
  let plan;
  if (make) {
    const spec = make(c);
    for (const k of Object.keys(spec)) if (spec[k] === undefined) delete spec[k];
    plan = emptyPlan({ rounds, save: { ability: info.save.ability, kind: info.save.kind }, ...spec });
    plan.curated = true;
    if (personal && !plan.hostile && spec.self === undefined) plan.self = true;
    if (plan.area === undefined) plan.area = plan.self ? "" : info.area;
  } else {
    const custom = item.system?.automation;
    const harmless = info.save.harmless || !info.save.ability || (info.save.object && !/creature/i.test(info.target));
    plan = parseEffect(info.text, { level: ml, mods: opts.mods, landSpeed: opts.landSpeed, save: info.save, rounds, choice: c.choice, hostile: personal || info.save.harmless ? false : undefined, situational: "skip" });
    if (custom && typeof custom === "object" && Object.keys(custom).length) plan.useShared = true;
    if (harmless && plan.hostile && !plan.damage && !plan.touch) plan = emptyPlan({ rounds });
    if (!info.save.ability && plan.hostile && !plan.touch && !info.area && !/creature/i.test(info.target)) plan = emptyPlan({ rounds });
    plan.area = info.area;
    if (plan.hostile && /^ray/i.test(info.effect)) plan.touch = "ranged";
    if (plan.hostile && /^touch/i.test(info.range) && !plan.touch) plan.touch = "melee";
    if (!plan.hostile) {
      plan.self = personal || (Boolean(info.area) && !hasEffect(plan));
      if (personal || !hasEffect(plan)) plan.area = "";
      const alias = spellAlias(info.text);
      if (alias && !hasEffect(plan)) plan.alias = alias;
    }
    if (!hasEffect(plan) && !plan.alias) {
      if (plan.hostile || (!harmless && info.save.ability && rounds > 0 && !info.area)) {
        plan.hostile = true;
        plan.save = { ability: info.save.ability, kind: info.save.kind };
        plan.track = sentences(info.text)[0]?.slice(0, 160) || info.name;
      } else if (rounds > 0 && (personal || /willing/i.test(info.target))) {
        plan.track = sentences(info.text)[0]?.slice(0, 160) || info.name;
        plan.self = personal || plan.self;
      }
    }
  }
  if (!plan.fixed) {
    if (plan.damage) plan.damage = { ...plan.damage, formula: augFormula(plan.damage.formula, a) };
    if (plan.heal) plan.heal = augFormula(plan.heal, a);
    if (plan.tempHp) plan.tempHp = augFormula(plan.tempHp, a);
    if (a.dice && plan.ability[0]) plan.ability = plan.ability.map((x, i) => (i ? x : { ...x, formula: augFormula(x.formula, a) }));
    if (a.bonus && !plan.hostile) plan.changes = plan.changes.map((x) => (int(x.formula) > 0 ? { ...x, formula: String(int(x.formula) + a.bonus) } : x));
    if (a.rounds && plan.rounds) plan.rounds += a.rounds;
  }
  if (a.targets && !plan.maxTargets) plan.maxTargets = 1 + a.targets;
  if (!plan.maxTargets && !plan.area && /^one\b(?!.*(?:\/|per |or more))/i.test(info.target)) plan.maxTargets = 1;
  plan.range = info.range;
  if (a.range) {
    const grow5 = (s) => String(s || "").replace(/(\d+)([- ]?ft)/i, (_m, n, u) => `${int(n) + a.range}${u}`);
    plan.area = grow5(plan.area);
    plan.range = grow5(plan.range);
  }
  if (opts.widen && plan.area) plan.area = plan.area.replace(/(\d+)([- ]?ft)/i, (_m, n, u) => `${int(n) * 2}${u}`);
  if (opts.widen && /cone/i.test(plan.area || "")) plan.range = plan.range.replace(/(\d+)([- ]?ft)/i, (_m, n, u) => `${int(n) * 2}${u}`);
  plan.conditions = plan.conditions.map((k) => ({ ...k, rounds: k.rounds === undefined ? plan.rounds : k.rounds }));
  plan.dcMod = int(plan.dcMod) + a.dc;
  plan.pen = int(plan.pen) + a.pen;
  plan.aug = a;
  plan.tags = [...new Set([...info.tags, ...(plan.tags || [])])];
  if (!make) plan.notes.push(...a.notes);
  if (plan.area) plan.area = plan.area.replace(/(\d+)-ft\.?\s*-radius/i, "$1-ft.-radius");

  if (opts.empower || opts.maximize) {
    const m = (f) => (f ? metaFormula(f, opts) : f);
    if (plan.damage) plan.damage = { ...plan.damage, formula: m(plan.damage.formula) };
    plan.heal = m(plan.heal);
    plan.tempHp = m(plan.tempHp);
    if (plan.savedDamage) plan.savedDamage = m(plan.savedDamage);
    plan.ability = plan.ability.map((x) => ({ ...x, formula: m(x.formula) }));
  }
  if (opts.extend) {
    plan.rounds *= 2;
    plan.conditions = plan.conditions.map((k) => ({ ...k, rounds: k.rounds * 2 }));
  }
  return plan;
}

/* ---------- bridge for the shared spell resolver ---------- */

const MOD_KEYS = { ac: "ac", armor: "armor", shield: "shield", deflection: "deflection", dodge: "dodge", naturalArmor: "naturalArmor", saves: "saves", fort: "fort", ref: "ref", will: "will", init: "init", attack: "attack", meleeAttack: "attack", damage: "damage", meleeDamage: "damage", landSpeed: "landSpeed", allSkills: "allSkills", str: "str", dex: "dex", con: "con", int: "int", wis: "wis", cha: "cha" };

/** Spec in the shared resolver's shape, for powers cast outside the manifesting flow. */
export function powerAutomationSpec(spell, cl) {
  if (!isPower(spell) || spell.system?.subsystemsResolved || !hasCuratedPower(spell.name)) return null;
  const p = powerPlan(spell, { ml: cl });
  const spec = { hostile: p.hostile, harmless: !p.hostile, notes: [...p.notes] };
  if (p.damage) spec.damage = { formula: p.damage.formula, damageType: p.damage.type, nonlethal: Boolean(p.damage.nonlethal), halfOnSave: p.save.kind === "half" };
  if (p.heal) spec.heal = { formula: p.heal };
  if (p.tempHp) spec.tempHp = { formula: p.tempHp };
  if (p.conditions.length) spec.conditions = p.conditions.map((k) => k.key);
  const mods = {};
  const modTypes = {};
  for (const ch of p.changes) {
    if (ch.condition || !MOD_KEYS[ch.key]) continue;
    mods[MOD_KEYS[ch.key]] = int(ch.formula);
    if (ch.bonusType) modTypes[MOD_KEYS[ch.key]] = ch.bonusType;
  }
  if (p.sizeSteps) mods.sizeSteps = p.sizeSteps;
  if (Object.keys(mods).length) { spec.modifiers = mods; spec.modifierTypes = modTypes; }
  if (!spec.damage && !spec.heal && !spec.tempHp && !spec.conditions && !spec.modifiers) return null;
  if (!spec.notes.length) spec.notes.push(describePlan(p));
  return spec;
}
