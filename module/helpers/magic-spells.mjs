/**
 * Additional curated SRD spell effects. Pure data and functions.
 *
 * Extra spec fields understood by the resolver (see magic-resolve.mjs):
 *   save        override, e.g. "will negates", "ref half", "none"
 *   touch       "melee" | "ranged" | "weapon" | false
 *   rounds      duration override (number or dice formula; 0 = until removed)
 *   condRounds  { condition: rounds } per-condition duration
 *   onSave      effects applied on a successful save
 *   keepDamage  damage applies even on a successful save
 *   changes     item Changes for the buff
 *   fx          special buff behavior read during preparation and resolution
 *   ability     [{ ab, formula, drain }] ability damage
 *   negLevels, kill, cure, dot, repeat, byTarget, choices, special, zone
 */

const cap = (n, max, min = 1) => Math.max(min, Math.min(max, n));
const half = (cl, max) => cap(Math.floor(cl / 2), max);
const C = (key, formula, bonusType = "", extra = {}) => ({ key, formula: String(formula), bonusType, ...extra });
const VS = (tag, key, formula, bonusType = "") => C(key, formula, bonusType, { condition: `vs:${tag}` });
const DR = (n, bypass = "") => C("dr", n, "", { note: bypass });
const saves = (n) => ({ fort: n, ref: n, will: n });
const types = (mods, t) => Object.fromEntries(Object.keys(mods).map((k) => [k, t]));
const typed = (mods, t) => ({ modifiers: mods, modifierTypes: types(mods, t) });

const buff = (o) => ({ harmless: true, ...o });
const foe = (o) => ({ hostile: true, ...o });
const dmg = (formula, damageType = "", o = {}) => foe({ damage: { formula: String(formula), damageType }, ...o });
const halfDmg = (formula, damageType = "", o = {}) => foe({ damage: { formula: String(formula), damageType, halfOnSave: true }, ...o });
const cond = (c, o = {}) => foe({ conditions: [].concat(c), ...o });
const track = (note, o = {}) => buff({ buffOnly: true, notes: [note], ...o });
const ENERGY = ["fire", "cold", "acid", "electricity", "sonic"];
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const energyChoices = (fn) => ENERGY.map((e) => ({ id: e, label: title(e), spec: fn(e) }));
const SLOW = { attack: -1, ac: -1, ref: -1 };
const FEAR = ["shaken", "frightened", "panicked", "cowering"];
const MIN = 10, HOUR = 600, DAY = 14400;

const shakenOnSave = { conditions: ["shaken"], rounds: 1 };

/** Holy smite family. */
function smite(cl, foeAlign, ownAlign, condition, rounds) {
  return foe({
    save: "will half",
    damage: { formula: `${half(cl, 5)}d8`, damageType: "", halfOnSave: true },
    conditions: [condition], condRounds: { [condition]: rounds },
    ...(condition === "slowed" ? { modifiers: SLOW, rounds } : {}),
    byTarget: (t) => {
      if (t.has(ownAlign)) return { skip: `${ownAlign} creatures are unaffected` };
      if (!t.has(foeAlign)) return t.aligned ? { conditions: [], modifiers: null, damageScale: 0.5, note: "neutral: half damage" } : null;
      return t.type === "outsider" ? { damage: { formula: `${cap(cl, 10)}d6`, damageType: "", halfOnSave: true } } : null;
    },
  });
}

/** Holy word family. steps: [equal, -1, -5] each a partial spec. */
function word(cl, ownAlign, steps) {
  return foe({
    save: "none", conditions: Object.keys(steps[0].c || {}),
    byTarget: (t) => {
      if (t.has(ownAlign)) return { skip: `${ownAlign} creatures are unaffected` };
      const gap = cl - t.hd;
      if (gap < 0) return { skip: "more Hit Dice than the caster level" };
      if (gap >= 10) return { kill: true, conditions: [] };
      const out = { conditions: [], condRounds: {} };
      [0, 1, 5].forEach((need, i) => {
        if (gap < need) return;
        const s = steps[i];
        for (const [k, r] of Object.entries(s.c || {})) { out.conditions.push(k); out.condRounds[k] = r; }
        Object.assign(out, s.x || {});
      });
      return out;
    },
  });
}

const aura = (vs) => () => buff({
  modifiers: { deflection: 4, ...saves(4) },
  modifierTypes: { deflection: "deflection", ...types(saves(4), "resistance") },
  fx: { srVs: { tag: vs, value: 25 } },
  notes: [`+4 deflection AC, +4 resistance on saves, SR 25 against ${vs} spells and casters.`],
});

const dispelAlign = (vs) => () => buff({ self: true, changes: [VS(vs, "deflection", 4, "deflection")], notes: [`+4 deflection AC against ${vs} creatures.`] });

const powerWord = (rows, c) => () => foe({
  save: "none", conditions: [c],
  byTarget: (t) => {
    const row = rows.find(([max]) => t.hp <= max);
    return row ? { rounds: row[1] } : { skip: `more than ${rows.at(-1)[0]} hp` };
  },
});

const raise = (hp, note) => (cl) => buff({ cure: { raise: hp === "hd" ? "hd" : hp }, notes: [note] });

const restoreAll = { conditions: ["blinded", "confused", "dazed", "dazzled", "deafened", "exhausted", "fatigued", "nauseated", "sickened", "stunned"], ability: "all", afflictions: ["poison", "disease"], removeBuffs: ["feeblemind", "touch of idiocy"] };

const killer = (onSave) => () => foe({
  save: "fort partial", preSave: "will", kill: true, living: true, tags: ["death", "fear"], onSave,
});

const slay = (formula, o = {}) => foe({ save: "fort partial", kill: true, living: true, tags: ["death"], onSave: { damage: { formula, damageType: "" } }, ...o });

const charm = (o = {}) => () => cond("charmed", o);

const fog = (o = {}) => () => foe({ changes: [C("concealment", 20)], fx: { missChance: 20 }, rounds: 1, hitsAllies: true, zone: { turn: true, enter: true, aura: true }, notes: ["20% concealment inside the fog."], ...o });

const summon = (list, level) => () => ({ harmless: true, special: { kind: "summon", list, level } });
const callFixed = (options, count = "1", o = {}) => () => ({ harmless: true, special: { kind: "summon", options, count, ...o } });
const callAny = (maxHd, o = {}) => () => ({ harmless: true, special: { kind: "summon", any: true, maxHd, ...o } });

const poly = (o = {}) => (cl) => ({ harmless: true, special: { kind: "polymorph", maxHd: Math.min(15, cl), ...o } });

const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"];

const prism = (n) => [
  { save: "ref half", damage: { formula: "20", damageType: "fire", halfOnSave: true }, note: "red" },
  { save: "ref half", damage: { formula: "40", damageType: "acid", halfOnSave: true }, note: "orange" },
  { save: "ref half", damage: { formula: "80", damageType: "electricity", halfOnSave: true }, note: "yellow" },
  { save: "fort partial", kill: true, tags: ["poison"], onSave: { ability: [{ ab: "con", formula: "1d6" }] }, note: "green" },
  { save: "fort negates", conditions: ["petrified"], rounds: 0, note: "blue" },
  { save: "will negates", conditions: ["confused"], rounds: 0, tags: ["mind-affecting"], note: "indigo" },
  { save: "will negates", note: "violet: sent to another plane on a failed save", marker: true },
][n - 1];

export const MAGIC_SPELLS = {
  /* ---------- Adjustments to existing entries ---------- */
  "righteous might": (cl) => ({ changes: [DR(cl >= 15 ? 9 : cl >= 12 ? 6 : 3, "evil")], notes: [`Size +1, +4 Str, +2 Con, +2 natural armor, DR ${cl >= 15 ? 9 : cl >= 12 ? 6 : 3}/evil.`] }),
  shield: () => ({ fx: { blockSpells: ["magic missile"] } }),
  blur: () => ({ changes: [C("concealment", 20)] }),
  displacement: () => ({ changes: [C("concealment", 50)] }),
  "mirror image": (cl) => ({ fx: { images: `1d4 + ${Math.min(8, Math.floor(cl / 3))}` } }),
  stoneskin: (cl) => ({ changes: [DR(10, "adamantine")], fx: { absorb: Math.min(150, cl * 10) } }),
  "shield other": () => ({ fx: { shareDamage: true } }),
  bless: () => ({ changes: [VS("fear", "saves", 1, "morale")] }),
  aid: () => ({ changes: [VS("fear", "saves", 1, "morale")] }),
  bane: () => ({ changes: [VS("fear", "saves", -1)] }),
  prayer: () => ({ foeSpec: { modifiers: { attack: -1, damage: -1, ...saves(-1), allSkills: -1 } } }),
  "heroism, greater": () => ({ fx: { immune: ["fear"] } }),
  "divine power": () => ({ fx: { fullBab: true }, notes: ["+6 enhancement Str, temporary hp, base attack bonus equals character level."] }),
  "true strike": () => ({ fx: { oneShot: true, ignoreConcealment: true }, rounds: 2 }),
  guidance: () => ({
    fx: { oneShot: true },
    choices: [
      { id: "attack", label: "Attack roll", spec: {} },
      { id: "save", label: "Saving throw", spec: { modifiers: saves(1), modifierTypes: types(saves(1), "competence"), fx: { oneShotSave: true } } },
      { id: "skill", label: "Skill check", spec: { modifiers: { allSkills: 1 }, modifierTypes: { allSkills: "competence" }, fx: {} } },
    ],
  }),
  foresight: () => ({ fx: { traits: { uncannyDodge: true } } }),
  rage: (cl) => ({ rounds: cl + 3, maxTargets: Math.max(1, Math.floor(cl / 3)) }),
  "bestow curse": () => ({
    touch: "melee", rounds: 0,
    choices: [
      { id: "all", label: "−4 on attacks, saves, and checks", spec: {} },
      ...["str", "dex", "con", "int", "wis", "cha"].map((ab) => ({ id: ab, label: `−6 ${ab.toUpperCase()}`, spec: { modifiers: { [ab]: -6 }, notes: [`−6 ${ab.toUpperCase()}.`] } })),
    ],
  }),
  "blindness/deafness": () => ({
    living: true, rounds: 0,
    choices: [{ id: "blind", label: "Blindness", spec: { notes: [] } }, { id: "deaf", label: "Deafness", spec: { conditions: ["deafened"], notes: [] } }],
  }),
  glitterdust: () => ({
    rounds: null,
    always: { modifiers: { skills: { hid: -40 } }, fx: { outlined: true } },
    notes: ["Blinded on a failed save. Every target is outlined: −40 Hide and no concealment from invisibility, blur, or displacement."],
  }),
  "power word blind": powerWord([[50, 0], [100, `(1d4 + 1) * ${MIN}`], [200, "1d4 + 1"]], "blinded"),
  "power word stun": powerWord([[50, "4d4"], [100, "2d4"], [150, "1d4"]], "stunned"),
  daze: () => ({ only: ["humanoid"], maxHd: 4 }),
  "daze monster": () => ({ living: true, maxHd: 6, only: null }),
  "hold person": () => ({ only: ["humanoid"], living: true, resave: true }),
  "hold person, mass": () => ({ only: ["humanoid"], living: true, resave: true }),
  "hold animal": () => ({ only: ["animal"], resave: true }),
  "hold monster": () => ({ only: null, living: true, resave: true }),
  "hold monster, mass": () => ({ only: null, living: true, resave: true }),
  "charm person": () => ({ only: ["humanoid"] }),
  "charm animal": () => ({ only: ["animal"] }),
  "charm monster": () => ({ only: null, living: true }),
  sleep: () => ({ hdPool: 4, living: true, tags: ["sleep"], wakeOnDamage: true }),
  "deep slumber": () => ({ hdPool: 10, notes: ["Affects up to 10 HD of creatures (lowest HD first)."] }),
  entangle: () => ({ zone: { turn: true, enter: true }, rounds: null }),
  doom: () => ({ living: true }),
  scare: () => ({ conditions: ["frightened"], maxHd: 5, living: true, onSave: shakenOnSave }),
  "cause fear": () => ({ maxHd: 5, living: true, rounds: "1d4", onSave: shakenOnSave }),
  fear: () => ({ living: true, onSave: shakenOnSave }),
  "touch of fatigue": () => ({ touch: "melee", living: true }),
  "waves of fatigue": () => ({ touch: false, save: "none" }),
  "ray of exhaustion": () => ({ touch: "ranged", living: true, onSave: { conditions: ["fatigued"] } }),
  "waves of exhaustion": () => ({ touch: false, save: "none", onSave: null, rounds: 0 }),
  "ray of enfeeblement": () => ({ touch: "ranged", save: "none" }),
  "stinking cloud": () => ({ living: true, tags: ["poison"], rounds: "1d4 + 1", zone: { turn: true } }),
  "ghoul touch": () => ({ touch: "melee", only: ["humanoid"], living: true, rounds: "1d6 + 2" }),
  "flesh to stone": () => ({ rounds: 0 }),
  invisibility: () => ({ breaksOnAttack: true }),
  "invisibility, greater": () => ({ breaksOnAttack: false }),

  "sound burst": () => ({ keepDamage: true, condRounds: { stunned: 1 } }),
  "flaming sphere": () => ({ repeat: true }),
  "searing light": (cl) => ({
    touch: "ranged",
    byTarget: (t) => (t.type === "undead" ? { damage: { formula: `${cap(cl, 10)}d6`, damageType: "radiant" } }
      : t.type === "construct" ? { damage: { formula: `${half(cl, 5)}d6`, damageType: "radiant" } } : null),
  }),
  "ice storm": () => ({ damage: { formula: "3d6 + 2d6", damageType: "cold", parts: [{ formula: "3d6", damageType: "bludgeoning" }, { formula: "2d6", damageType: "cold" }] } }),
  "flame strike": (cl) => ({ damage: { formula: `${cap(cl, 15)}d6`, damageType: "fire", halfOnSave: true, split: ["fire", "divine"] } }),
  "chain lightning": (cl) => ({ maxTargets: cl + 1, byTarget: (t) => (t.index > 0 ? { damageScale: 0.5, note: "secondary bolt" } : null) }),
  "blade barrier": (cl) => ({ damage: { formula: `${cap(cl, 15)}d6`, damageType: "force", halfOnSave: true }, zone: { enter: true } }),
  "call lightning": () => ({ repeat: true }),
  "call lightning storm": () => ({ repeat: true }),
  "chill touch": () => ({
    touch: "melee", keepDamage: true, ability: [{ ab: "str", formula: "1" }], repeat: true, notes: [],
    byTarget: (t) => (t.type === "undead" ? { save: "will negates", damage: null, ability: null, conditions: ["panicked"], rounds: "1d4", ignoreImmune: ["fear"] } : null),
  }),
  "produce flame": () => ({ touch: "ranged", repeat: true }),
  "vampiric touch": () => ({ touch: "melee", living: true, drainToTemp: true, notes: [] }),
  disintegrate: (cl) => ({ touch: "ranged", save: "fort partial", damage: { formula: `${cap(cl * 2, 40)}d6`, damageType: "" }, onSave: { damage: { formula: "5d6", damageType: "" } } }),
  "horrid wilting": (cl) => ({
    living: true, damage: { formula: `${cap(cl, 20)}d6`, damageType: "", halfOnSave: true },
    byTarget: (t) => (t.type === "plant" || (t.type === "elemental" && t.has("water")) ? { damage: { formula: `${cap(cl, 20)}d8`, damageType: "", halfOnSave: true } } : null),
  }),
  sunburst: (cl) => ({ condRounds: { blinded: 0 }, byTarget: (t) => (["undead", "ooze"].includes(t.type) ? { damage: { formula: `${cap(cl, 25)}d6`, damageType: "radiant", halfOnSave: true } } : null) }),
  "scorching ray": (cl) => ({ touch: "ranged", rays: cl >= 11 ? 3 : cl >= 7 ? 2 : 1, rayFormula: "4d6" }),
  "acid arrow": (cl) => ({ touch: "ranged", dot: Math.floor(cl / 3) ? { formula: "2d4", damageType: "acid", rounds: Math.floor(cl / 3) } : null, notes: [] }),
  "acid splash": () => ({ touch: "ranged" }),
  "ray of frost": () => ({ touch: "ranged" }),
  "polar ray": () => ({ touch: "ranged" }),
  "shocking grasp": () => ({ touch: "melee" }),
  "disrupt undead": () => ({ touch: "ranged", only: ["undead"] }),
  harm: () => ({ touch: "melee", energy: "negative", minHp: 1, notes: ["Cannot reduce the target below 1 hp."] }),
  heal: () => ({ energy: "positive", cure: restoreAll }),
  "heal, mass": () => ({ energy: "positive", cure: restoreAll }),

  /* ---------- Control and conditions ---------- */
  "color spray": () => cond("stunned", {
    living: true,
    byTarget: (t) => (t.hd <= 2 ? { conditions: ["unconscious", "blinded", "stunned"], condRounds: { unconscious: "2d4", blinded: "+1d4", stunned: "+1" } }
      : t.hd <= 4 ? { conditions: ["blinded", "stunned"], condRounds: { blinded: "1d4", stunned: "+1" } }
        : { conditions: ["stunned"], condRounds: { stunned: 1 } }),
  }),
  grease: () => cond("prone", { save: "ref negates", rounds: 0, zone: { move: true }, notes: ["A failed Reflex save knocks the creature prone."] }),
  web: () => cond("entangled", { zone: { move: true }, notes: ["Entangled. Escape with a DC 20 Strength or DC 25 Escape Artist check."] }),
  "hideous laughter": () => cond("prone", { condRounds: { prone: 0 }, fx: { noAct: true, noCasting: true }, byTarget: (t) => (t.casterType && t.type && t.type !== t.casterType ? { saveMod: 4 } : null) }),
  "irresistible dance": () => foe({ save: "none", touch: "melee", living: true, modifiers: { ac: -4, ref: -10 }, fx: { noAct: true, noCasting: true }, rounds: "1d4 + 1", notes: ["−4 AC, −10 Reflex, cannot act."] }),
  "maddening scream": () => foe({ save: "none", touch: "melee", modifiers: { ac: -4, ref: -20 }, fx: { noAct: true, noCasting: true }, rounds: "1d4 + 1" }),
  command: () => cond("dazed", {
    living: true, rounds: 1,
    choices: [
      { id: "halt", label: "Halt", spec: {} },
      { id: "fall", label: "Fall", spec: { conditions: ["prone"], rounds: 0 } },
      { id: "flee", label: "Flee", spec: {} },
      { id: "approach", label: "Approach", spec: {} },
      { id: "drop", label: "Drop", spec: {} },
    ],
  }),
  "command, greater": () => cond("dazed", { living: true }),
  "hypnotic pattern": (cl) => cond("fascinated", { hdPool: `2d4 + ${Math.min(10, cl)}`, rounds: cl + 2 }),
  hypnotism: () => cond("fascinated", { hdPool: "2d4", rounds: "2d4" }),
  "rainbow pattern": (cl) => cond("fascinated", { rounds: cl + 1, hdPool: Math.min(24, cl) }),
  "animal trance": (cl) => cond("fascinated", { rounds: cl, hdPool: "2d6", only: ["animal", "magical beast"] }),
  enthrall: () => cond("fascinated", { living: true }),
  "calm animals": (cl) => cond("fascinated", { hdPool: `2d4 + ${cl}`, only: ["animal"] }),
  "calm emotions": (cl) => foe({ cure: { conditions: [...FEAR, "confused"], removeBuffs: ["bless", "rage", "good hope", "heroism", "aid", "crushing despair", "bane"] }, rounds: cl, notes: ["Suppresses morale bonuses and fear effects."] }),
  "scintillating pattern": (cl) => cond("confused", {
    save: "none", hdPool: Math.min(20, cl), rounds: "1d4",
    byTarget: (t) => (t.hd <= 6 ? { conditions: [t.living ? "unconscious" : "stunned", "stunned", "confused"].filter((v, i, a) => a.indexOf(v) === i), condRounds: { unconscious: "1d4", stunned: t.living ? "+1d4" : "2d4", confused: "+1d4" } }
      : t.hd <= 12 ? { conditions: ["stunned", "confused"], condRounds: { stunned: "1d4", confused: "+1d4" } } : null),
  }),
  insanity: () => cond("confused", { rounds: 0 }),
  "song of discord": () => foe({ buffOnly: true, fx: { discord: true }, notes: ["50% chance each round to attack the nearest target."] }),
  "charm monster, mass": (cl) => cond("charmed", { living: true, hdPool: cl * 2 }),
  "dominate person": charm({ only: ["humanoid"], resave: true }),
  "dominate animal": charm({ only: ["animal"] }),
  "dominate monster": charm({ living: true, resave: true }),
  "enslave": charm({ rounds: 0 }),
  suggestion: charm({ notes: ["Follows the suggested course of action."] }),
  "suggestion, mass": charm({ notes: ["Follows the suggested course of action."] }),
  demand: charm({ rounds: DAY, onSave: {} }),
  "geas, lesser": charm({ maxHd: 7, living: true }),
  "geas/quest": charm({ save: "none", living: true }),
  "command undead": charm({ only: ["undead"], ignoreImmune: ["mind-affecting", "charm"] }),
  "control undead": (cl) => cond("charmed", { only: ["undead"], hdPool: cl * 2, ignoreImmune: ["mind-affecting", "charm"] }),
  "command plants": (cl) => cond("charmed", { only: ["plant"], hdPool: cl * 2, ignoreImmune: ["mind-affecting", "charm"] }),
  "control plants": (cl) => cond("charmed", { only: ["plant"], hdPool: cl * 2, ignoreImmune: ["mind-affecting", "charm"] }),
  "halt undead": () => cond("paralyzed", { only: ["undead"], maxTargets: 3, ignoreImmune: ["paralysis"] }),
  "touch of madness": () => cond("dazed", { touch: "melee", living: true }),
  "bolts of bedevilment": () => cond("dazed", { touch: "ranged", living: true, rounds: "1d3", repeat: true }),
  "resilient sphere": () => cond("restrained", { notes: ["Trapped inside a globe of force."] }),
  "telekinetic sphere": () => cond("restrained", { save: "ref negates" }),
  forcecage: () => cond("restrained", { save: "none", notes: ["Trapped inside the forcecage."] }),
  maze: () => cond("helpless", { save: "none", rounds: 10 * MIN, notes: ["Lost in a maze. A DC 20 Intelligence check escapes."] }),
  "temporal stasis": () => cond("paralyzed", { touch: "melee", rounds: 0, ignoreImmune: ["paralysis"] }),
  imprisonment: () => cond("paralyzed", { touch: "melee", rounds: 0, ignoreImmune: ["paralysis"] }),
  "sepia snake sigil": (cl) => cond("paralyzed", { rounds: `(1d4 + ${cl}) * ${DAY}`, ignoreImmune: ["paralysis"] }),
  "trap the soul": () => cond("helpless", { save: "none", rounds: 0 }),
  binding: () => cond("helpless", { rounds: 0 }),
  "faerie fire": () => foe({ save: "none", buffOnly: true, fx: { outlined: true }, notes: ["Outlined: no concealment from darkness, blur, displacement, or invisibility."] }),
  "invisibility purge": () => foe({ save: "none", zone: { turn: true, enter: true }, cure: { conditions: ["invisible"] }, hitsAllies: true }),
  "dimensional anchor": () => foe({ save: "none", touch: "ranged", buffOnly: true, fx: { anchored: true }, notes: ["Cannot use teleportation or extradimensional travel."] }),
  silence: () => foe({ save: "will negates", buffOnly: true, fx: { silenced: true }, notes: ["Silenced: spells with verbal components fail."] }),
  "gust of wind": () => cond("prone", {
    rounds: 0,
    byTarget: (t) => (t.size <= 2 ? { damage: { formula: "2d4", damageType: "", nonlethal: true } } : t.size === 3 ? null : { skip: "too large to be knocked down" }),
  }),
  pyrotechnics: () => cond("blinded", {
    save: "will negates", rounds: "1d4 + 1",
    choices: [{ id: "fire", label: "Fireworks", spec: {} }, { id: "smoke", label: "Smoke cloud", spec: { save: "fort negates", conditions: [], modifiers: { str: -4, dex: -4 }, rounds: "1d4 + 1", living: true } }],
  }),
  glossolalia: () => cond("dazed", {
    save: "fort partial", rounds: 1, always: { modifiers: { skills: { con: -4 } } },
    byTarget: (t) => (t.int < 3 ? { skip: "Intelligence below 3" } : { conditions: [t.int >= 20 ? "stunned" : t.int >= 10 ? "dazed" : "shaken"] }),
  }),
  "black tentacles": (cl) => foe({ save: "none", grapple: cl + 8, conditions: ["grappled"], damage: { formula: "1d6 + 4", damageType: "bludgeoning" }, zone: { turn: true, enter: true, repeatHeld: true } }),
  "mind fog": () => foe({ modifiers: { will: -10 }, rounds: 300, zone: { enter: true } }),
  lullaby: (cl) => foe({ modifiers: { skills: { spt: -5, lis: -5 } }, changes: [VS("sleep", "will", -2)], living: true, rounds: cl + 2 }),
  feeblemind: () => foe({ rounds: 0, modifiers: { int: -1, cha: -1 }, byTarget: (t) => ({ modifiers: { int: -Math.max(1, t.int - 1), cha: -Math.max(1, t.cha - 1) }, saveMod: t.arcane ? -4 : 0 }), notes: ["Intelligence and Charisma drop to 1."] }),
  "touch of idiocy": () => foe({ save: "none", touch: "melee", dynamicModifiers: { int: { formula: "1d6", sign: -1 }, wis: { formula: "1d6", sign: -1 }, cha: { formula: "1d6", sign: -1 } } }),
  "symbol of pain": () => foe({ modifiers: { attack: -4, allSkills: -4 }, rounds: HOUR }),
  "symbol of fear": (cl) => cond("panicked", { rounds: cl }),
  "symbol of insanity": () => cond("confused", { rounds: 0, hpPool: 150 }),
  "symbol of persuasion": (cl) => cond("charmed", { rounds: cl * HOUR, hpPool: 150 }),
  "symbol of sleep": () => cond("unconscious", { maxHd: 10, rounds: `3d6 * ${10 * MIN}`, tags: ["sleep"] }),
  "symbol of stunning": () => cond("stunned", { rounds: "1d6", hpPool: 150 }),
  "symbol of weakness": () => foe({ ability: [{ ab: "str", formula: "3d6" }] }),
  "symbol of death": () => foe({ kill: true, hpPool: 150, living: true }),

  /* ---------- Ability damage, drain, death ---------- */
  poison: () => foe({ save: "none", touch: "melee", living: true, affliction: { name: "Poison (spell)", kind: "poison", initial: "1d10 Con", secondary: "1d10 Con" } }),
  contagion: () => foe({
    save: "none", touch: "melee", living: true,
    choices: ["Blinding sickness", "Cackle fever", "Filth fever", "Mindfire", "Red ache", "The shakes", "Slimy doom"].map((n) => ({ id: n, label: n, spec: { affliction: { name: n, kind: "disease", incubation: "0", tags: ["magical"] } } })),
    affliction: { name: "Filth fever", kind: "disease", incubation: "0", tags: ["magical"] },
  }),
  pestilence: () => foe({ save: "none", living: true, affliction: { name: "Slimy doom", kind: "disease", tags: ["magical"] } }),
  cloudkill: () => foe({
    save: "fort partial", living: true, tags: ["poison"], ability: [{ ab: "con", formula: "1d4" }], zone: { turn: true, enter: true },
    byTarget: (t) => (t.hd <= 3 ? { save: "none", kill: true, ability: null }
      : t.hd <= 6 ? { kill: true, ability: null, onSave: { ability: [{ ab: "con", formula: "1d4" }] } }
        : { ability: [{ ab: "con", formula: "1d4", half: true }], onSave: { ability: [{ ab: "con", formula: "1d4", halved: true }] } }),
  }),
  enervation: () => foe({ save: "none", touch: "ranged", negLevels: "1d4", tags: ["energy-drain"], byTarget: (t) => (t.type === "undead" ? { negLevels: null, tempHp: { formula: "1d4 * 5" }, rounds: HOUR, harmless: true, hostile: false } : null) }),
  "energy drain": () => foe({ save: "none", touch: "ranged", negLevels: "2d4", tags: ["energy-drain"], byTarget: (t) => (t.type === "undead" ? { negLevels: null, tempHp: { formula: "2d4 * 5" }, rounds: HOUR, harmless: true, hostile: false } : null) }),
  "power word kill": () => foe({ save: "none", kill: true, maxHp: 100, living: true }),
  "finger of death": (cl) => slay(`3d6 + ${Math.min(25, cl)}`),
  "slay living": (cl) => slay(`3d6 + ${cl}`, { touch: "melee" }),
  destruction: () => slay("10d6"),
  "momento mori": () => slay("3d6 + 20", { maxHd: 160 }),
  "phantasmal killer": killer({ damage: { formula: "3d6", damageType: "" } }),
  weird: killer({ damage: { formula: "3d6", damageType: "" }, conditions: ["stunned"], rounds: 1, ability: [{ ab: "str", formula: "1d4" }] }),
  "wail of the banshee": (cl) => foe({ kill: true, living: true, maxTargets: cl }),
  implosion: () => foe({ kill: true, repeat: true }),
  "demise unseen": () => foe({ kill: true, living: true }),
  "circle of death": (cl) => foe({ kill: true, living: true, maxHd: 8, hdPool: `${cap(cl, 20)}d4` }),
  "undeath to death": (cl) => foe({ kill: true, only: ["undead"], maxHd: 8, hdPool: `${cap(cl, 20)}d4`, ignoreImmune: ["death"] }),
  "death knell": () => foe({ kill: true, living: true, touch: "melee", maxHp: -1, casterGain: { tempHp: "1d8", modifiers: { str: 2 }, changes: [C("casterLevel", 1)], roundsPerHd: 10 * MIN } }),
  nightmare: () => dmg("1d10", "", { conditions: ["fatigued"], rounds: 0, living: true }),

  /* ---------- Damage ---------- */
  "holy smite": (cl) => smite(cl, "evil", "good", "blinded", 1),
  "unholy blight": (cl) => smite(cl, "good", "evil", "sickened", "1d4"),
  "chaos hammer": (cl) => smite(cl, "lawful", "chaotic", "slowed", "1d6"),
  "order's wrath": (cl) => smite(cl, "chaotic", "lawful", "dazed", 1),
  "holy word": (cl) => word(cl, "good", [{ c: { deafened: "1d4" } }, { c: { blinded: "2d4" } }, { c: { paralyzed: `1d10 * ${MIN}` } }]),
  blasphemy: (cl) => word(cl, "evil", [{ c: { dazed: 1 } }, { x: { dynamicModifiers: { str: { formula: "2d6", sign: -1 } }, rounds: "2d4" } }, { c: { paralyzed: `1d10 * ${MIN}` } }]),
  dictum: (cl) => word(cl, "lawful", [{ c: { deafened: "1d4" } }, { c: { slowed: "2d4" }, x: { modifiers: SLOW, rounds: "2d4" } }, { c: { paralyzed: `1d10 * ${MIN}` } }]),
  "word of chaos": (cl) => word(cl, "chaotic", [{ c: { deafened: "1d4" } }, { c: { stunned: 1 } }, { c: { confused: `1d10 * ${MIN}` } }]),
  "freezing sphere": (cl) => halfDmg(`${cap(cl, 15)}d6`, "cold", { byTarget: (t) => (t.type === "elemental" && t.has("water") ? { damage: { formula: `${cap(cl, 15)}d8`, damageType: "cold", halfOnSave: true } } : null) }),
  shout: () => halfDmg("5d6", "sonic", { save: "fort half", conditions: ["deafened"], condRounds: { deafened: "2d6" } }),
  "shout, greater": () => halfDmg("10d6", "sonic", { save: "fort half", conditions: ["stunned", "deafened"], condRounds: { stunned: 1, deafened: "4d6" } }),
  sunbeam: (cl) => halfDmg("4d6", "radiant", { save: "ref half", conditions: ["blinded"], condRounds: { blinded: 0 }, repeat: true, byTarget: (t) => (["undead", "ooze"].includes(t.type) ? { damage: { formula: `${cap(cl, 20)}d6`, damageType: "radiant", halfOnSave: true } } : null) }),
  blight: (cl) => halfDmg(`${cap(cl, 15)}d6`, "", { only: ["plant"] }),
  quench: (cl) => dmg(`${cap(cl, 15)}d6`, "", { save: "none", byTarget: (t) => (t.type === "elemental" && t.has("fire") ? null : { skip: "only fire elementals take damage" }) }),
  shatter: (cl) => halfDmg(`${cap(cl, 10)}d6`, "sonic", { save: "fort half", manual: true, notes: ["Damages crystalline creatures."] }),
  "bolt of glory": (cl) => dmg(`${half(cl, 7)}d6`, "positive", {
    touch: "ranged",
    byTarget: (t) => (t.type === "outsider" && t.has("good") ? { skip: "good outsiders are unaffected" }
      : t.type === "undead" || (t.type === "outsider" && t.has("evil")) ? { damage: { formula: `${cap(cl, 15)}d6`, damageType: "positive" } } : null),
  }),
  "fire trap": (cl) => halfDmg(`1d4 + ${Math.min(20, cl)}`, "fire"),
  "glyph of warding": (cl) => halfDmg(`${half(cl, 5)}d8`, "fire", { save: "ref half", choices: energyChoices((e) => ({ damage: { formula: `${half(cl, 5)}d8`, damageType: e, halfOnSave: true } })) }),
  "glyph of warding, greater": (cl) => halfDmg(`${half(cl, 10)}d8`, "fire", { save: "ref half", choices: energyChoices((e) => ({ damage: { formula: `${half(cl, 10)}d8`, damageType: e, halfOnSave: true } })) }),
  "fire seeds": (cl) => dmg(`${cap(cl, 20)}d6`, "fire", {
    save: "none", touch: "ranged",
    choices: [{ id: "acorn", label: "Acorn grenades (all dice)", spec: {} }, { id: "holly", label: "Holly berry bomb", spec: { save: "ref half", touch: false, damage: { formula: `1d8 + ${Math.min(20, cl)}`, damageType: "fire", halfOnSave: true } } }],
  }),
  "acid fog": () => dmg("2d6", "acid", { changes: [C("concealment", 20), C("meleeAttack", -2), C("meleeDamage", -2)], fx: { missChance: 20, speedCap: 5 }, rounds: 1, zone: { turn: true, enter: true, aura: true } }),
  "incendiary cloud": () => halfDmg("4d6", "fire", { zone: { turn: true } }),
  "wall of fire": (cl) => dmg(`2d6 + ${Math.min(20, cl)}`, "fire", { zone: { enter: true }, byTarget: (t) => (t.type === "undead" ? { damageScale: 2 } : null), notes: ["Damage for passing through the wall."] }),
  "wall of thorns": () => dmg("25", "slashing", { zone: { move: true }, byTarget: (t) => { const n = 25 - t.acNoDex; return n > 0 ? { damage: { formula: String(n), damageType: "slashing" } } : { skip: "armor stops the thorns" }; } }),
  "wall of ice": (cl) => dmg(`1d6 + ${cl}`, "cold", { manual: true, save: "none", notes: ["Damage for stepping through a breach."] }),
  "wall of iron": () => dmg("10d6", "bludgeoning", { manual: true, save: "ref negates", notes: ["Damage when the wall is toppled onto creatures."] }),
  "spike growth": () => dmg("1d4", "piercing", { save: "ref partial", keepDamage: true, conditions: ["slowed"], condRounds: { slowed: DAY }, zone: { move: true, perSquare: true } }),
  "spike stones": () => dmg("1d8", "piercing", { save: "ref partial", keepDamage: true, conditions: ["slowed"], condRounds: { slowed: DAY }, zone: { move: true, perSquare: true } }),
  "heat metal": () => dmg("2d4", "fire", { save: "none", repeat: true, notes: ["Full heat damage. Use 1d4 on rounds 2 and 6."] }),
  "chill metal": () => dmg("2d4", "cold", { save: "none", repeat: true, notes: ["Full cold damage. Use 1d4 on rounds 2 and 6."] }),
  whirlwind: () => dmg("3d6", "", { byTarget: (t) => (t.size > 5 ? { skip: "too large" } : null), repeat: true }),
  earthquake: () => cond("prone", { save: "ref negates", fixedDc: 15, rounds: 0, choices: [{ id: "open", label: "Open ground", spec: {} }, { id: "cave", label: "Cave-in or landslide", spec: { save: "ref half", damage: { formula: "8d6", damageType: "bludgeoning", halfOnSave: true } } }] }),
  "storm of vengeance": () => cond("deafened", { save: "fort negates", rounds: `1d4 * ${10 * MIN}`, notes: ["First round only. Later rounds bring acid, lightning, and hail."] }),
  forbiddance: () => halfDmg("6d6", "", { manual: true, save: "will half", notes: ["12d6 when alignment differs on both axes."] }),
  "rusting grasp": (cl) => dmg(`3d6 + ${Math.min(15, cl)}`, "", { touch: "melee", only: ["construct"], repeat: true, notes: ["Damages ferrous creatures."] }),
  "prismatic spray": () => dmg("20", "fire", { save: "ref half", byTarget: (t) => { const r = prism(t.roll8 === 8 ? 1 + Math.floor(Math.random() * 7) : t.roll8); return { damage: null, ...r, ...(t.hd <= 8 ? { always: { conditions: ["blinded"], condRounds: { blinded: "2d4" } } } : {}) }; } }),
  "spiritual weapon": (cl) => dmg(`1d8 + ${Math.min(5, Math.floor(cl / 3))}`, "force", { touch: "weapon", repeat: true }),
  "mage's sword": (cl) => dmg("4d6 + 3", "force", { touch: "weapon", attackBase: cl + 3, repeat: true }),
  "clenched fist": (cl) => dmg("1d8 + 11", "force", { save: "fort negates", keepDamage: true, touch: "weapon", attackBase: cl + 10, conditions: ["stunned"], condRounds: { stunned: 1 }, repeat: true }),
  "crushing hand": (cl) => dmg("2d6 + 12", "force", { grapple: cl + 16, grappleAbility: true, conditions: ["grappled"], rounds: 1, repeat: true }),
  "grasping hand": (cl) => cond("grappled", { grapple: cl + 14, grappleAbility: true, rounds: 1, repeat: true }),
  "interposing hand": () => buff({ self: true, modifiers: { ac: 4 }, notes: ["+4 cover bonus to AC against the chosen opponent."] }),
  "flame blade": (cl) => dmg(`1d8 + ${Math.min(10, Math.floor(cl / 2))}`, "fire", { touch: "melee", repeat: true }),
  "magic stone": () => dmg("1d6 + 1", "bludgeoning", { save: "none", touch: "weapon", rangedWeapon: true, attackBonus: 1, rays: 3, rayFormula: "1d6 + 1", byTarget: (t) => (t.type === "undead" ? { damage: { formula: "2d6 + 2", damageType: "bludgeoning" }, rayFormula: "2d6 + 2" } : null) }),
  hellball: () => foe({ damage: { formula: "40d6", damageType: "fire", halfOnSave: true, parts: ["acid", "fire", "electricity", "sonic"].map((e) => ({ formula: "10d6", damageType: e })) }, casterDamage: "10d6" }),
  ruin: () => halfDmg("20d6"),
  "ruin, greater": () => halfDmg("35d6"),
  "let go of me": () => halfDmg("20d6"),
  verdigris: () => halfDmg("10d6"),
  "verdigris tsunami": () => halfDmg("40d6"),
  "living lightning": () => halfDmg("10d6", "electricity"),
  "animus blast": () => halfDmg("10d6", "cold"),
  "animus blizzard": () => halfDmg("30d6", "cold"),
  "vengeful gaze of god": () => halfDmg("305d6", "", { casterDamage: "200d6" }),
  "rain of fire": () => dmg("1", "fire", { repeat: true }),
  "dire winter": () => dmg("2d6", "cold", { repeat: true }),

  /* ---------- Healing and restoration ---------- */
  regenerate: (cl) => buff({ heal: { formula: `4d8 + ${Math.min(35, cl)}` }, cure: { conditions: ["exhausted", "fatigued"] } }),
  goodberry: () => buff({ heal: { formula: "2d4" }, notes: ["Each berry cures 1 hp, up to 8 hp per day."] }),
  "heal mount": (cl) => buff({ heal: { formula: String(Math.min(150, cl * 10)) }, cure: restoreAll }),
  "restoration, lesser": () => buff({ cure: { ability: "1d4", oneAbility: true, conditions: ["fatigued"], downgrade: { exhausted: "fatigued" }, removeBuffs: ["ray of enfeeblement", "touch of idiocy"] } }),
  restoration: () => buff({ cure: { ability: "all", drain: "one", negLevels: "all", conditions: ["fatigued", "exhausted"], removeBuffs: ["ray of enfeeblement", "touch of idiocy"] } }),
  "restoration, greater": () => buff({ cure: { ...restoreAll, drain: "all", negLevels: "all", conditions: [...restoreAll.conditions, ...FEAR], removeBuffs: ["ray of enfeeblement", "touch of idiocy", "feeblemind"] } }),
  "remove fear": () => buff({ changes: [VS("fear", "saves", 4, "morale")], cure: { conditions: FEAR } }),
  "remove paralysis": () => buff({ cure: { conditions: ["paralyzed", "slowed"], removeBuffs: ["slow"] } }),
  "remove blindness/deafness": () => buff({ cure: { conditions: ["blinded", "deafened"] } }),
  "remove curse": () => buff({ cure: { removeBuffs: ["bestow curse"] } }),
  "remove disease": () => buff({ cure: { afflictions: ["disease"] } }),
  "neutralize poison": () => buff({ buffOnly: true, fx: { immune: ["poison"] }, cure: { afflictions: ["poison"] }, notes: ["Immune to poison."] }),
  "delay poison": () => track("Poison effects are delayed."),
  "stone to flesh": () => buff({ cure: { conditions: ["petrified"] } }),
  "break enchantment": (cl) => buff({ cure: { conditions: ["petrified", "charmed", "confused", "paralyzed"], breakEnchantment: Math.min(15, cl) } }),
  freedom: () => buff({ cure: { conditions: ["paralyzed", "petrified", "helpless", "entangled", "grappled", "restrained", "pinned", "slowed", "unconscious"] } }),
  "raise dead": raise("hd", "Returns with 1 hp per Hit Die. The subject loses one level."),
  reincarnate: raise("hd", "Returns in a new body with 1 hp per Hit Die."),
  resurrection: raise("full", "Returns at full hit points. The subject loses one level."),
  "true resurrection": raise("full", "Returns at full hit points with no level loss."),

  /* ---------- Buffs ---------- */
  "resist energy": (cl) => { const n = cl >= 11 ? 30 : cl >= 7 ? 20 : 10; return buff({ changes: [C("resistFire", n)], choices: energyChoices((e) => ({ changes: [C(`resist${title(e)}`, n)], notes: [`Resist ${e} ${n}.`] })) }); },
  "protection from energy": (cl) => { const n = Math.min(120, cl * 12); return buff({ buffOnly: true, fx: { ward: { type: "fire", amount: n } }, choices: energyChoices((e) => ({ fx: { ward: { type: e, amount: n } }, notes: [`Absorbs ${n} points of ${e} damage.`] })) }); },
  "fire shield": (cl) => buff({
    buffOnly: true, fx: { retaliate: { formula: `1d6 + ${Math.min(15, cl)}`, type: "fire" }, halfEnergy: ["cold"] },
    choices: [
      { id: "warm", label: "Warm shield (fire retaliation, half cold)", spec: { notes: ["Melee attackers take fire damage. Half damage from cold."] } },
      { id: "chill", label: "Chill shield (cold retaliation, half fire)", spec: { fx: { retaliate: { formula: `1d6 + ${Math.min(15, cl)}`, type: "cold" }, halfEnergy: ["fire"] }, notes: ["Melee attackers take cold damage. Half damage from fire."] } },
    ],
  }),
  "spell resistance": (cl) => buff({ changes: [C("sr", 12 + cl)] }),
  "spell resistance, greater": () => buff({ changes: [C("sr", 35)] }),
  "protection from spells": () => buff({ changes: [VS("spell", "saves", 8, "resistance")] }),
  "protection from arrows": (cl) => buff({ buffOnly: true, fx: { absorb: Math.min(100, cl * 10), rangedOnly: true }, notes: [`DR 10/magic against ranged weapons, up to ${Math.min(100, cl * 10)} points.`] }),
  "entropic shield": () => track("Ranged attacks have a 20% miss chance.", { fx: { rangedConcealment: 20 } }),
  "death ward": () => track("Immune to death effects, energy drain, and negative energy.", { fx: { immune: ["death", "energy-drain", "negative-energy"] } }),
  "mind blank": () => track("Immune to mind-affecting effects.", { fx: { immune: ["mind-affecting", "charm", "compulsion", "fear"] } }),
  "freedom of movement": () => track("Immune to paralysis, slowing, entanglement, and grapples.", { fx: { immune: ["paralysis", "slow", "entangle", "grapple"] }, cure: { conditions: ["paralyzed", "slowed", "entangled", "grappled", "pinned", "restrained"] } }),
  "globe of invulnerability, lesser": () => track("Blocks spells of 3rd level and lower.", { self: true, fx: { globe: 3 } }),
  "globe of invulnerability": () => track("Blocks spells of 4th level and lower.", { self: true, fx: { globe: 4 } }),
  "antimagic field": () => track("Spells fail inside the field.", { self: true, fx: { globe: 99 } }),
  "spell turning": () => track("Reflects targeted spells back at their caster.", { fx: { turning: "1d4 + 6" } }),
  sanctuary: () => track("Attackers must make a Will save to attack.", { fx: { sanctuary: true, breaksOnAttack: true } }),
  blink: () => buff({ changes: [C("concealment", 50)], fx: { missChance: 20 }, notes: ["50% miss chance against you, 20% on your own attacks."] }),
  "holy aura": aura("evil"),
  "unholy aura": aura("good"),
  "cloak of chaos": aura("lawful"),
  "shield of law": aura("chaotic"),
  "dispel evil": dispelAlign("evil"),
  "dispel good": dispelAlign("good"),
  "dispel law": dispelAlign("lawful"),
  "dispel chaos": dispelAlign("chaotic"),
  "armor of darkness": (cl) => buff({ modifiers: { deflection: Math.min(8, 3 + Math.floor(cl / 4)) }, changes: [C("darkvision", 60), VS("good,light", "saves", 2)] }),
  "epic mage armor": () => buff({ modifiers: { armor: 20 }, modifierTypes: { armor: "armor" } }),
  "iron body": () => buff({
    modifiers: { str: 6, dex: -6 }, modifierTypes: { str: "enhancement" }, changes: [DR(15, "adamantine")],
    fx: { immune: ["blindness", "critical", "sneak", "ability-damage", "deafness", "disease", "poison", "stun"], energyImmune: ["electricity"], halfEnergy: ["acid", "fire"], halfSpeed: true, asf: 50 },
  }),
  transformation: () => buff({
    modifiers: { str: 4, dex: 4, con: 4, naturalArmor: 4, fort: 5 },
    modifierTypes: { str: "enhancement", dex: "enhancement", con: "enhancement", fort: "competence" },
    fx: { fullBab: true, noCasting: true },
  }),
  "animal growth": () => buff({
    only: ["animal"], modifiers: { sizeSteps: 1, str: 8, con: 4, dex: -2, naturalArmor: 2, ...saves(4) },
    modifierTypes: { str: "size", con: "size", dex: "size", ...types(saves(4), "resistance") }, changes: [DR(10, "magic")],
  }),
  "reduce animal": () => buff({ only: ["animal"], modifiers: { sizeSteps: -1, dex: 2, str: -2 }, modifierTypes: { dex: "size", str: "size" } }),
  "heroes' feast": (cl) => buff({ ...typed({ attack: 1, will: 1 }, "morale"), tempHp: { formula: `1d8 + ${Math.min(10, Math.floor(cl / 2))}` }, rounds: 12 * HOUR, fx: { immune: ["fear", "poison"] }, cure: { conditions: ["sickened", "nauseated", ...FEAR], afflictions: ["disease"] } }),
  "crown of glory": () => buff({ self: true, ...typed({ cha: 4 }, "enhancement") }),
  "mental pinnacle": () => buff({ ...typed({ int: 4, wis: 4 }, "enhancement") }),
  "moment of prescience": (cl) => {
    const n = Math.min(25, cl);
    return buff({
      ...typed({ attack: n }, "insight"), fx: { oneShot: true },
      choices: [
        { id: "attack", label: "Attack roll", spec: {} },
        { id: "save", label: "Saving throw", spec: { ...typed(saves(n), "insight"), fx: { oneShotSave: true } } },
        { id: "skill", label: "Skill check", spec: { ...typed({ allSkills: n }, "insight"), fx: {} } },
        { id: "ac", label: "Armor Class", spec: { ...typed({ insight: n }, "insight"), fx: { oneShotDefend: true } } },
      ],
    });
  },
  "tree shape": () => buff({ modifiers: { naturalArmor: 10 }, fx: { speedCap: 0 } }),
  mislead: (cl) => buff({ self: true, rounds: cl, conditions: ["invisible"], breaksOnAttack: true }),
  "gaseous form": () => buff({ changes: [DR(10, "magic"), C("flySpeed", 10)], fx: { immune: ["poison", "critical"], noCasting: true, noAct: true, speedCap: 10, noArmor: true } }),
  fly: () => buff({ changes: [C("flySpeed", 60)] }),
  "overland flight": () => buff({ changes: [C("flySpeed", 40)] }),
  "air walk": () => buff({ changes: [C("flySpeed", "@speed")] }),
  "wind walk": () => buff({ changes: [C("flySpeed", 600)] }),
  "spider climb": () => buff({ changes: [C("climbSpeed", 20)] }),
  darkvision: () => buff({ changes: [C("darkvision", 60)] }),
  "see invisibility": () => track("Sees invisible creatures.", { fx: { traits: { seeInvisible: true } } }),
  "true seeing": () => track("Sees through illusions and invisibility.", { fx: { traits: { seeInvisible: true, trueSeeing: true } } }),
  "feather fall": () => track("Falls slowly and takes no falling damage."),
  "endure elements": () => track("Protected from hot and cold environments."),
  "disguise self": () => buff({ modifiers: { skills: { dis: 10 } } }),
  veil: (cl) => buff({ rounds: cl * HOUR, modifiers: { skills: { dis: 10 } } }),
  seeming: () => buff({ modifiers: { skills: { dis: 10 } } }),
  glibness: () => buff({ modifiers: { skills: { blf: 30 } } }),
  "find traps": (cl) => buff({ modifiers: { skills: { src: Math.max(1, half(cl, 10)) } }, modifierTypes: { skills: { src: "insight" } } }),
  "spectral hand": () => track("+2 on melee touch attacks delivered through the hand.", { self: true, fx: { touchBonus: 2 } }),
  "ethereal jaunt": () => track("Ethereal: only force effects can harm you.", { fx: { traits: { ethereal: true } } }),
  etherealness: () => track("Ethereal: only force effects can harm you.", { fx: { traits: { ethereal: true } } }),
  "deeper darkness": fog({ notes: ["20% concealment inside the darkness."] }),
  "time stop": () => ({ harmless: true, special: { kind: "roll", formula: "1d4 + 1", label: "rounds of apparent time" } }),

  /* ---------- Gear ---------- */
  "magic weapon": () => buff({ special: { kind: "gear", need: "weapon", enhancement: 1 } }),
  "magic weapon, greater": (cl) => buff({ special: { kind: "gear", need: "weapon", enhancement: cap(Math.floor(cl / 4), 5) } }),
  "magic vestment": (cl) => buff({ special: { kind: "gear", need: "armorOrShield", enhancement: cap(Math.floor(cl / 4), 5) } }),
  "magic fang": () => buff({ special: { kind: "gear", need: "natural", enhancement: 1 } }),
  "magic fang, greater": (cl) => buff({ special: { kind: "gear", need: "natural", enhancement: cap(Math.floor(cl / 4), 5) } }),
  "keen edge": () => buff({ special: { kind: "gear", need: "weapon", choice: "Keen" } }),
  "holy sword": () => buff({ special: { kind: "gear", need: "weapon", enhancement: 5, choice: "holy" } }),
  "flame arrow": () => buff({ special: { kind: "gear", need: "ranged", choice: "flaming" } }),
  "bless weapon": () => buff({ special: { kind: "gear", need: "weapon", choice: "blessed" } }),
  "corrupt weapon": () => buff({ special: { kind: "gear", need: "weapon", choice: "corrupted" } }),
  "align weapon": () => buff({ special: { kind: "gear", need: "weapon", choice: "good", choices: ["good", "evil", "lawful", "chaotic"] } }),
  "disrupting weapon": () => buff({ special: { kind: "gear", need: "weapon", choice: "disruption" } }),
  shillelagh: () => buff({ special: { kind: "gear", need: "weapon", enhancement: 1, choice: "shillelagh", prefer: /club|quarterstaff|cudgel/i } }),

  /* ---------- Zones ---------- */
  "fog cloud": fog(),
  "obscuring mist": fog(),
  "solid fog": fog({ changes: [C("concealment", 20), C("meleeAttack", -2), C("meleeDamage", -2)], fx: { missChance: 20, speedCap: 5 } }),
  darkness: fog({ notes: ["20% concealment inside the darkness."] }),
  "sleet storm": fog({ notes: ["20% concealment inside the sleet."] }),
  consecrate: () => foe({ only: ["undead"], modifiers: { attack: -1, damage: -1, ...saves(-1) }, rounds: 1, hitsAllies: true, zone: { turn: true, enter: true, aura: true } }),
  desecrate: () => buff({ only: ["undead"], ...typed({ attack: 1, damage: 1, ...saves(1) }, "profane"), rounds: 1, zone: { turn: true, enter: true, aura: true } }),

  /* ---------- Dispel ---------- */
  "dispel magic": (cl) => ({ harmless: true, special: { kind: "dispel", bonus: Math.min(10, cl) } }),
  "dispel magic, greater": (cl) => ({ harmless: true, special: { kind: "dispel", bonus: Math.min(20, cl), curses: true } }),
  "superb dispelling": (cl) => ({ harmless: true, special: { kind: "dispel", bonus: Math.min(40, cl), curses: true, backlash: "10d6" } }),
  "mage's disjunction": (cl) => ({ harmless: true, special: { kind: "dispel", bonus: 100, curses: true, all: true, areaOnly: true } }),

  /* ---------- Polymorph ---------- */
  polymorph: poly(),
  "polymorph any object": poly(),
  "animal shapes": poly({ only: "animal" }),
  shapechange: poly({ maxHd: 25, self: true }),
  "alter self": (cl) => ({ harmless: true, special: { kind: "polymorph", maxHd: Math.min(5, cl), self: true, keepAbilities: true, sameType: true } }),
  "baleful polymorph": () => foe({ touch: false, tags: ["polymorph"], special: { kind: "polymorph", maxHd: 1, hostile: true } }),
  "mass frog": () => foe({ byTarget: (t) => (t.size > 4 ? { skip: "larger than Medium" } : null), tags: ["polymorph"], special: { kind: "polymorph", form: "Toad", hostile: true } }),

  /* ---------- Summons ---------- */
  ...Object.fromEntries(ROMAN.flatMap((r, i) => [[`summon monster ${r}`, summon("monster", i + 1)], [`summon nature's ally ${r}`, summon("nature", i + 1)]])),
  "summon swarm": callFixed(["Bat Swarm", "Rat Swarm", "Spider Swarm"], "1", { rounds: 12 }),
  "insect plague": (cl) => ({ harmless: true, special: { kind: "summon", options: ["Locust Swarm"], count: String(cap(Math.floor(cl / 3), 6)) } }),
  "creeping doom": (cl) => ({ harmless: true, special: { kind: "summon", options: ["Centipede Swarm"], count: String(half(cl, 10)) } }),
  shambler: callFixed(["Shambling Mound"], "1d4 + 2", { rounds: 7 * DAY }),
  mount: callFixed(["Horse, Light", "Pony"]),
  "phantom steed": callFixed(["Horse, Light"], "1", { rename: "Phantom Steed" }),
  changestaff: callFixed(["Treant"]),
  "elemental swarm": callFixed(["Air Elemental, Large", "Earth Elemental, Large", "Fire Elemental, Large", "Water Elemental, Large"], "2d4"),
  "giant vermin": (cl) => { const z = cl >= 20 ? "Colossal" : cl >= 18 ? "Gargantuan" : cl >= 14 ? "Huge" : cl >= 10 ? "Large" : "Medium"; return { harmless: true, special: { kind: "summon", options: [`Monstrous Centipede, ${z}`, `Monstrous Spider, ${z}`, `Monstrous Scorpion, ${z}`], counts: ["3", "2", "1"] } }; },
  "create undead": (cl) => ({ harmless: true, special: { kind: "summon", options: ["Ghoul", ...(cl >= 12 ? ["Ghast"] : []), ...(cl >= 15 ? ["Mummy"] : []), ...(cl >= 18 ? ["Mohrg"] : [])], count: "1", rounds: 0 } }),
  "create greater undead": (cl) => ({ harmless: true, special: { kind: "summon", options: ["Shadow", ...(cl >= 16 ? ["Wraith"] : []), ...(cl >= 18 ? ["Spectre"] : []), ...(cl >= 20 ? ["Devourer"] : [])], count: "1", rounds: 0 } }),
  "animate dead": (cl) => ({ harmless: true, special: { kind: "summon", any: true, filter: "skeleton|zombie", maxHd: cl * 2, rounds: 0 } }),
  "animate objects": callFixed(["Animated Object, Tiny", "Animated Object, Small", "Animated Object, Medium", "Animated Object, Large", "Animated Object, Huge"]),
  "planar ally, lesser": callAny(6, { filterType: "outsider" }),
  "planar ally": callAny(12, { filterType: "outsider" }),
  "planar ally, greater": callAny(18, { filterType: "outsider" }),
  "planar binding, lesser": callAny(6, { filterType: "outsider" }),
  "planar binding": callAny(12, { filterType: "outsider" }),
  "planar binding, greater": callAny(18, { filterType: "outsider" }),
  gate: (cl) => ({ harmless: true, special: { kind: "summon", any: true, maxHd: cl, filterType: "outsider", rounds: cl } }),
  dismissal: () => foe({ special: { kind: "banish" } }),
  banishment: (cl) => foe({ special: { kind: "banish", maxHd: cl * 2 } }),

  /* ---------- More ---------- */
  flare: () => ({ rounds: MIN }),
  confusion: (cl) => ({ maxTargets: cl }),
  slow: (cl) => ({ maxTargets: cl }),
  haste: (cl) => ({ fx: { haste: true }, maxTargets: cl }),
  "magic missile": (cl) => { const n = cap(1 + Math.floor((cl - 1) / 2), 5); return { rays: n, rayFormula: "1d4 + 1" }; },
  "explosive runes": () => halfDmg("6d6", "force", { save: "ref half", manual: true, choices: [{ id: "near", label: "Within 10 feet (Reflex half)", spec: {} }, { id: "reader", label: "Reader (no save)", spec: { save: "none" } }] }),
  eyebite: (cl) => cond("sickened", {
    living: true, repeat: true,
    byTarget: (t) => ({ conditions: ["sickened", ...(t.hd <= 9 ? ["panicked"] : []), ...(t.hd <= 4 ? ["unconscious"] : [])], condRounds: { sickened: cl * 100, panicked: "1d4", unconscious: cl * 100 } }),
  }),
  telekinesis: (cl) => cond("grappled", {
    save: "none", grapple: cl, grappleAbility: true, rounds: 1, repeat: true,
    choices: [
      { id: "grapple", label: "Combat maneuver: grapple", spec: {} },
      { id: "trip", label: "Combat maneuver: trip", spec: { conditions: ["prone"], rounds: 0 } },
      { id: "thrust", label: "Violent thrust", spec: { save: "will negates", grapple: null, conditions: [], damage: { formula: `${cap(cl, 15)}d6`, damageType: "bludgeoning" }, repeat: false } },
    ],
  }),
  "zone of truth": () => foe({ buffOnly: true, notes: ["Cannot speak deliberate lies."] }),
  repulsion: () => foe({ buffOnly: true, notes: ["Cannot move toward the caster."] }),
  "nailed to the sky": () => cond("helpless", { rounds: 0, notes: ["Hurled into space."] }),
  damnation: () => cond("helpless", { rounds: 20 * HOUR }),
  "epic spell reflection": () => track("Reflects targeted spells back at their caster.", { rounds: 0, fx: { turning: 9999 } }),
  "eternal freedom": () => track("Immune to paralysis, petrification, sleep, slowing, stunning, and entanglement.", { rounds: 0, fx: { immune: ["paralysis", "petrification", "sleep", "slow", "stun", "entangle"], blockSpells: ["entangle", "imprisonment", "temporal stasis", "web"] } }),
  "kinetic control": () => buff({ changes: [DR(20)], fx: { absorb: 150 }, notes: ["Absorbs 20 points of each physical attack, up to 150."] }),
  statue: () => buff({ changes: [DR(8)], notes: ["Hardness 8 while in statue form."] }),
  "crown of vermin": () => dmg("10d10", "", { save: "none", repeat: true, manual: true, notes: ["Damage when all one thousand vermin bite one creature."] }),
  "seed: afflict": () => foe({ modifiers: { attack: -2, ...saves(-2), allSkills: -2 } }),
  "seed: armor": () => buff({ modifiers: { armor: 4 }, modifierTypes: { armor: "armor" } }),
  "seed: banish": () => foe({ special: { kind: "banish" } }),
  "seed: compel": charm(),
  "seed: destroy": () => halfDmg("20d6"),
  "seed: dispel": (cl) => ({ harmless: true, special: { kind: "dispel", bonus: Math.min(10, cl) } }),
  "seed: energy": () => halfDmg("10d6", "fire", { choices: energyChoices((e) => ({ damage: { formula: "10d6", damageType: e, halfOnSave: true } })) }),
  "seed: heal": () => buff({ energy: "positive", heal: { formula: "9999" }, cure: restoreAll }),
  "seed: slay": () => slay("3d6 + 20", { maxHd: 80 }),
  snare: () => cond("entangled", { save: "none", rounds: 0, manual: true, notes: ["Entangled. DC 23 Escape Artist or Strength check to escape."] }),
  "transmute rock to mud": () => foe({ save: "none", modifiers: { attack: -2, ac: -2 }, fx: { speedCap: 5 }, rounds: 0, notes: ["Speed 5 ft., −2 on attacks and AC while in the mud."] }),
  "forceful hand": (cl) => foe({ save: "none", grapple: 14, repeat: true, notes: ["Bull rush against the target."] }),
  "hide from animals": (cl) => track("Hidden from animals.", { fx: { hiddenFrom: "animal" }, breaksOnAttack: true, maxTargets: cl }),
  "hide from undead": (cl) => track("Hidden from undead. Intelligent undead get a Will save.", { fx: { hiddenFrom: "undead" }, breaksOnAttack: true, maxTargets: cl }),
  "spell immunity": (cl) => buff({ buffOnly: true, special: { kind: "spellImmunity", count: Math.max(1, Math.floor(cl / 4)), max: 4 } }),
  "spell immunity, greater": (cl) => buff({ buffOnly: true, special: { kind: "spellImmunity", count: Math.max(1, Math.floor(cl / 4)), max: 8 } }),
  "prismatic wall": () => cond("blinded", { save: "none", maxHd: 7, rounds: "2d4", manual: true, notes: ["Creatures under 8 HD within 20 feet are blinded."] }),
  "prismatic sphere": () => cond("blinded", { save: "none", maxHd: 7, rounds: "2d4", manual: true, notes: ["Creatures under 8 HD within 20 feet are blinded."] }),
  "epic counterspell": () => ({ harmless: true, special: { kind: "dispel", bonus: 100 } }),
  "dragon knight": callFixed(["Red Dragon, Adult"]),
  "dragon strike": callFixed(["Red Dragon, Adult"], "10"),
  "summon behemoth": callFixed(["Behemoth Eagle", "Behemoth Gorilla"]),
  "seed: summon": callAny(0, { filterType: "outsider" }),
  "seed: animate dead": callAny(20, { filterType: "undead", rounds: 0 }),
  "seed: life": raise("full", "Returns at full hit points."),
  "seed: transform": poly({ maxHd: 25 }),
  "seed: ward": () => buff({ changes: [DR(5, "magic")], choices: [{ id: "dr", label: "DR 5/magic", spec: {} }, { id: "sr", label: "Spell resistance 25", spec: { changes: [C("sr", 25)] } }, ...energyChoices((e) => ({ changes: [C(`resist${title(e)}`, 5)] }))] }),
  "contingent resurrection": () => track("Returns to life one minute after death.", { rounds: 0, fx: { contingent: true } }),
  "spell worm": () => foe({ buffOnly: true, fx: { spellWorm: true }, notes: ["Loses its highest-level spell each round."] }),
  "soul dominion": charm(),
  "reverse gravity": () => foe({ save: "ref negates", buffOnly: true, fx: { speedCap: 0 }, notes: ["Falls upward."] }),
};
