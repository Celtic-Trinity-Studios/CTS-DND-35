/**
 * Trap and object rules plus SRD sample traps and objects.
 *
 * Core fields stay in system.details.trap { kind, searchDc, disableDc, attackBonus, damage, reset }.
 * Everything else lives in system.rules.world.trap.
 */

import { findAffliction } from "./world-afflictions.mjs";

const n = (v, d = 0) => (v === "" || v == null || !Number.isFinite(Number(v)) ? d : Math.trunc(Number(v)));
const on = (v) => v === true || v === "true";

export const TRAP_MODES = [["attack", "Attack roll"], ["save", "Saving throw"], ["auto", "Never misses"]];
export const TRAP_RESETS = [["manual", "Manual"], ["automatic", "Automatic"], ["repair", "Repair"], ["none", "No reset"]];

export function normalizeTrap(system = {}) {
  const t = system.details?.trap || {};
  const x = system.rules?.world?.trap || {};
  const attack = n(t.attackBonus);
  const save = ["fort", "ref", "will"].includes(x.save) ? x.save : "";
  const mode = ["attack", "save", "auto"].includes(x.mode) ? x.mode : save ? "save" : attack ? "attack" : "auto";
  const kind = /magic|spell/i.test(String(t.kind || "")) ? "magic" : "mechanical";
  return {
    cr: String(system.details?.cr ?? ""),
    kind, mode,
    searchDc: n(t.searchDc, 20),
    disableDc: n(t.disableDc, 20),
    attack,
    damage: String(t.damage ?? "").trim(),
    reset: TRAP_RESETS.some(([k]) => k === t.reset) ? t.reset : "manual",
    ranged: on(x.ranged),
    touch: on(x.touch),
    crit: Math.max(2, n(x.crit, 2)),
    threat: Math.min(20, Math.max(15, n(x.threat, 20))),
    attacks: String(x.attacks || "1"),
    save: save || (mode === "save" ? "ref" : ""),
    dc: n(x.dc, 15),
    half: on(x.half),
    type: String(x.type || "").trim().toLowerCase(),
    nonlethal: on(x.nonlethal),
    poison: String(x.poison || "").trim(),
    poisonDc: n(x.poisonDc),
    poisonInitial: String(x.poisonInitial || ""),
    poisonSecondary: String(x.poisonSecondary || ""),
    spikes: String(x.spikes || "").trim(),
    condition: String(x.condition || "").trim(),
    rounds: String(x.rounds || ""),
    effect: String(x.effect || ""),
    savedDamage: String(x.savedDamage || ""),
    note: String(x.note || ""),
    state: ["armed", "sprung", "disabled"].includes(x.state) ? x.state : "armed",
    found: on(x.found),
    autoTrigger: on(x.autoTrigger),
  };
}

/** Poison exposure for a trap, or null. */
export function trapPoison(trap) {
  if (!trap.poison && !trap.poisonInitial) return null;
  const row = findAffliction(trap.poison);
  const spec = { name: trap.poison || "Trap poison", kind: row?.kind || "poison", tags: ["trap"] };
  if (trap.poisonDc) spec.dc = trap.poisonDc;
  if (trap.poisonInitial) { spec.initial = trap.poisonInitial; spec.secondary = trap.poisonSecondary || "0"; }
  return spec;
}

export function stateAfterTrigger(trap) {
  return trap.reset === "automatic" ? "armed" : "sprung";
}

export function hasTrapfinding(actor) {
  if (actor?.system?.attributes?.traits?.trapfinding) return true;
  return [...(actor?.items ?? [])].some((i) => (i.type === "class" && /^(rogue|scout|beguiler|spellthief|factotum)\b/i.test(i.name || ""))
    || (["feat", "feature"].includes(i.type) && /trapfinding|trap finding/i.test(i.name || "")));
}

/** Why a character cannot search for or disable this trap, or "". */
export function trapGate(trap, action, { trapfinding = false, trained = true } = {}) {
  if (action === "search") return trap.searchDc > 20 && !trapfinding ? "Finding a trap with a Search DC above 20 requires trapfinding." : "";
  if (!trained) return "Disable Device requires training.";
  if (trap.kind === "magic" && !trapfinding) return "Disarming a magic trap requires trapfinding.";
  if (trap.disableDc > 20 && !trapfinding) return "Disarming a trap with a DC above 20 requires trapfinding.";
  return "";
}

/** "bypass" | "disabled" | "failed" | "sprung" */
export function disableOutcome(total, dc, trapfinding = false) {
  if (total >= dc + 10 && trapfinding) return "bypass";
  if (total >= dc) return "disabled";
  return total <= dc - 5 ? "sprung" : "failed";
}

export function describeTrap(t) {
  const sv = { fort: "Fortitude", ref: "Reflex", will: "Will" }[t.save];
  const parts = [`CR ${t.cr || "?"}`, t.kind, `${t.reset} reset`];
  if (t.mode === "attack") parts.push(`Atk +${t.attack} ${t.ranged ? "ranged" : "melee"}${t.touch ? " touch" : ""}${t.attacks !== "1" ? ` ×${t.attacks}` : ""}`);
  if (t.mode === "save") parts.push(`${sv} DC ${t.dc} ${t.half ? "half" : t.savedDamage ? `for ${t.savedDamage}` : "negates"}`);
  if (t.mode === "auto") parts.push("never misses");
  if (t.damage) parts.push(`${t.damage}${t.threat < 20 ? `/${t.threat}-20` : ""}${t.crit > 2 ? `/×${t.crit}` : ""} ${t.type}${t.nonlethal ? " nonlethal" : ""}`.trim());
  if (t.spikes) parts.push(`spikes +10, 1d4 × ${t.spikes}`);
  if (t.poison) parts.push(`poison: ${t.poison}${t.poisonDc ? ` DC ${t.poisonDc}` : ""}`);
  if (t.condition) parts.push(t.condition);
  if (t.effect === "death") parts.push("death");
  if (t.effect === "drain") parts.push("2d4 negative levels");
  if (t.effect === "drown") parts.push("flooding");
  parts.push(`Search DC ${t.searchDc}`, `Disable Device DC ${t.disableDc}`);
  return parts.join("; ");
}

/* ---------- SRD samples ---------- */

const T = (name, cr, reset, searchDc, disableDc, o = {}) => ({ name, cr, reset, searchDc, disableDc, kind: "mechanical", damage: "", attack: 0, ...o });
const A = (name, cr, reset, s, d, attack, damage, type, o = {}) => T(name, cr, reset, s, d, { mode: "attack", attack, damage, type, ...o });
const R = (name, cr, reset, s, d, attack, damage, o = {}) => A(name, cr, reset, s, d, attack, damage, "piercing", { ranged: true, ...o });
const P = (name, cr, reset, s, d, dc, feet, o = {}) => T(name, cr, reset, s, d, { mode: "save", save: "ref", dc, damage: `${feet / 10}d6`, type: "fall", condition: "prone", note: `${feet} ft deep.`, ...o });
const M = (name, cr, reset, s, save, dc, damage, type, o = {}) => T(name, cr, reset, s, s, { kind: "magic", mode: "save", save, dc, damage, type, half: Boolean(damage), ...o });
const G = (name, cr, reset, s, d, poison, o = {}) => T(name, cr, reset, s, d, { mode: "auto", poison, ...o });
const C = (name, cr, reset, s, d, damage, o = {}) => T(name, cr, reset, s, d, { mode: "auto", damage, type: "bludgeoning", ...o });

export const SRD_TRAPS = [
  R("Basic Arrow Trap", 1, "manual", 20, 20, 10, "1d6", { crit: 3 }),
  P("Camouflaged Pit Trap (10 ft)", 1, "manual", 24, 20, 20, 10),
  R("Fusillade of Darts (CR 1)", 1, "manual", 14, 20, 10, "1d4+1", { attacks: "1d4" }),
  R("Poison Dart Trap", 1, "manual", 20, 18, 8, "1d4", { poison: "Bloodroot" }),
  R("Poison Needle Trap (CR 1)", 1, "manual", 22, 20, 8, "1", { poison: "Greenblood oil" }),
  A("Razor-Wire across Hallway", 1, "none", 22, 15, 10, "2d6", "slashing"),
  A("Rolling Rock Trap", 1, "manual", 20, 22, 10, "2d6", "bludgeoning"),
  A("Scything Blade Trap", 1, "automatic", 21, 20, 8, "1d8", "slashing", { crit: 3 }),
  R("Spear Trap", 1, "manual", 20, 20, 12, "1d8", { crit: 3 }),
  A("Wall Blade Trap", 1, "automatic", 22, 22, 10, "2d4", "slashing", { crit: 4 }),
  C("Box of Brown Mold", 2, "automatic", 22, 16, "3d6", { type: "cold", nonlethal: true, note: "5-ft cold aura." }),
  A("Bricks from Ceiling", 2, "repair", 20, 20, 12, "2d6", "bludgeoning"),
  M("Burning Hands Trap (CR 2)", 2, "automatic", 26, "ref", 11, "1d4", "fire"),
  M("Inflict Light Wounds Trap", 2, "automatic", 26, "will", 11, "1d8+1", ""),
  R("Javelin Trap", 2, "manual", 20, 18, 16, "1d6+4"),
  T("Large Net Trap", 2, "manual", 20, 25, { mode: "save", save: "ref", dc: 14, condition: "grappled", note: "Grappled by a net (Str 18)." }),
  P("Pit Trap (40 ft)", 2, "manual", 20, 20, 20, 40),
  A("Poison Needle Trap (CR 2)", 2, "repair", 22, 17, 17, "1", "piercing", { poison: "Blue whinnis" }),
  P("Spiked Pit Trap (20 ft)", 2, "automatic", 18, 15, 20, 20, { spikes: "1d4+2" }),
  M("Burning Hands Trap (CR 3)", 3, "automatic", 26, "ref", 11, "5d4", "fire"),
  A("Ceiling Pendulum", 3, "automatic", 15, 27, 15, "1d12+8", "slashing", { crit: 3 }),
  M("Fire Trap (CR 3)", 3, "none", 27, "ref", 13, "1d4+3", "fire"),
  M("Ghoul Touch Trap", 3, "automatic", 27, "fort", 13, "", "", { condition: "paralyzed", rounds: "1d6+2" }),
  R("Hail of Needles", 3, "manual", 22, 22, 20, "2d4"),
  A("Acid Arrow Trap", 3, "automatic", 27, 27, 2, "4d4", "acid", { kind: "magic", ranged: true, touch: true, note: "2d4 acid per round for 2 rounds, applied at once." }),
  R("Poisoned Arrow Trap", 3, "manual", 19, 15, 12, "1d8", { poison: "Large monstrous scorpion venom", poisonDc: 14, poisonInitial: "1d4 Con", poisonSecondary: "1d4 Con" }),
  A("Stone Blocks from Ceiling", 3, "repair", 25, 20, 10, "4d6", "bludgeoning"),
  A("Collapsing Column", 4, "none", 20, 24, 15, "6d6", "bludgeoning"),
  M("Glyph of Warding (Blast, CR 4)", 4, "none", 28, "ref", 14, "2d8", "acid"),
  M("Lightning Bolt Trap (CR 4)", 4, "automatic", 28, "ref", 14, "5d6", "electricity"),
  P("Pit Trap (80 ft)", 4, "manual", 20, 20, 20, 80),
  R("Poisoned Dart Trap", 4, "manual", 21, 22, 15, "1d4+4", { poison: "Small centipede poison", poisonDc: 10 }),
  P("Spiked Pit Trap (60 ft)", 4, "automatic", 20, 20, 20, 60, { spikes: "1d4+5" }),
  A("Wall Scythe Trap", 4, "automatic", 21, 18, 20, "2d4+8", "slashing", { crit: 4 }),
  T("Water-Filled Room Trap", 4, "automatic", 17, 23, { mode: "auto", effect: "drown", note: "Onset delay 5 rounds." }),
  G("Doorknob Smeared with Contact Poison", 5, "manual", 25, 19, "Nitharit"),
  A("Falling Block Trap", 5, "manual", 20, 25, 15, "6d6", "bludgeoning"),
  M("Fireball Trap", 5, "automatic", 28, "ref", 14, "8d6", "fire"),
  R("Fusillade of Darts (CR 5)", 5, "manual", 19, 25, 18, "1d4+1", { attacks: "1d8" }),
  A("Moving Executioner Statue", 5, "automatic", 25, 18, 16, "1d12+8", "slashing", { crit: 3, attacks: "2" }),
  P("Spiked Pit Trap (40 ft)", 5, "manual", 21, 20, 25, 40, { spikes: "1d4+4" }),
  G("Ungol Dust Vapor Trap", 5, "manual", 20, 16, "Ungol dust", { note: "Onset delay 2 rounds." }),
  A("Built-to-Collapse Wall", 6, "none", 14, 16, 20, "8d6", "bludgeoning"),
  C("Compacting Room", 6, "automatic", 20, 22, "12d6", { note: "Onset delay 4 rounds." }),
  M("Flame Strike Trap", 6, "automatic", 30, "ref", 17, "9d6", "fire"),
  R("Fusillade of Spears", 6, "repair", 26, 20, 21, "1d8", { attacks: "1d6" }),
  M("Lightning Bolt Trap (CR 6)", 6, "automatic", 28, "ref", 14, "10d6", "electricity"),
  A("Whirling Poison Blades", 6, "automatic", 20, 20, 10, "1d4+4", "piercing", { threat: 19, poison: "Purple worm poison" }),
  R("Wyvern Arrow Trap", 6, "manual", 20, 16, 14, "1d8", { poison: "Wyvern poison" }),
  M("Blade Barrier Trap", 7, "automatic", 31, "ref", 19, "11d6", "force"),
  G("Burnt Othur Vapor Trap", 7, "repair", 21, 21, "Burnt othur fumes", { note: "Onset delay 3 rounds." }),
  M("Chain Lightning Trap", 7, "automatic", 31, "ref", 19, "11d6", "electricity", { note: "Secondary targets take 5d6." }),
  R("Fusillade of Greenblood Oil Darts", 7, "manual", 25, 25, 18, "1d4+1", { attacks: "1d8", poison: "Greenblood oil" }),
  G("Lock Covered in Dragon Bile", 7, "none", 27, 16, "Dragon bile"),
  A("Deathblade Wall Scythe", 8, "manual", 24, 19, 16, "2d4+8", "slashing", { poison: "Deathblade" }),
  M("Destruction Trap", 8, "automatic", 32, "fort", 20, "", "", { effect: "death", savedDamage: "10d6" }),
  G("Insanity Mist Vapor Trap", 8, "repair", 25, 20, "Insanity mist", { note: "Onset delay 1 round." }),
  T("Power Word Stun Trap", 8, "none", 32, 32, { kind: "magic", mode: "auto", effect: "stun" }),
  P("Well-Camouflaged Pit Trap (100 ft)", 8, "repair", 27, 18, 20, 100),
  G("Drawer Handle Smeared with Contact Poison", 9, "manual", 18, 26, "Black lotus extract"),
  C("Dropping Ceiling", 9, "repair", 20, 16, "12d6", { note: "Onset delay 1 round." }),
  M("Incendiary Cloud Trap", 9, "automatic", 33, "ref", 22, "4d6", "fire", { note: "4d6 per round for 15 rounds. Trigger again each round." }),
  P("Wide-Mouth Spiked Pit with Poisoned Spikes", 9, "manual", 20, 20, 20, 70, { spikes: "1d4+5", poison: "Giant wasp poison", poisonDc: 14 }),
  C("Crushing Room", 10, "automatic", 22, 20, "16d6", { note: "Onset delay 2 rounds." }),
  C("Crushing Wall Trap", 10, "automatic", 20, 25, "18d6"),
  A("Energy Drain Trap", 10, "automatic", 34, 34, 8, "", "", { kind: "magic", ranged: true, touch: true, effect: "drain", note: "2d4 negative levels for 24 hours (Fortitude DC 23 to remove)." }),
  P("Poisoned Spiked Pit Trap", 10, "manual", 16, 25, 20, 50, { spikes: "1d4+5", poison: "Purple worm poison" }),
  M("Wail of the Banshee Trap", 10, "automatic", 34, "fort", 23, "", "", { effect: "death", note: "Up to 17 creatures." }),
];

export function trapActorData(def) {
  const { name, cr, reset, searchDc, disableDc, kind, damage, attack, ...extra } = def;
  const system = {
    details: { cr: String(cr), trap: { kind, searchDc, disableDc, attackBonus: attack, damage, reset } },
    attributes: { hp: { value: 1, max: 1 } },
    rules: { world: { trap: { ...extra, state: "armed", found: false } } },
  };
  system.details.biography = `<p>${describeTrap(normalizeTrap(system))}.${extra.note ? ` ${extra.note}` : ""}</p>`;
  return { name, type: "trap", img: "icons/svg/trap.svg", system, prototypeToken: { texture: { src: "icons/svg/trap.svg" }, hidden: true, disposition: -1, actorLink: false } };
}

/* ---------- Objects ---------- */

const O = (name, hardness, hp, breakDc) => ({ name, hardness, hp, breakDc });
export const SRD_OBJECTS = [
  O("Simple Wooden Door", 5, 10, 15), O("Wooden Door", 5, 15, 18), O("Strong Wooden Door", 5, 20, 25), O("Stone Door", 8, 60, 28),
  O("Iron Door", 10, 60, 28), O("Wooden Portcullis", 5, 30, 25), O("Iron Portcullis", 10, 60, 25), O("Lock", 15, 30, 26),
  O("Chest", 5, 15, 17), O("Rope", 0, 2, 23), O("Chain", 10, 5, 26), O("Manacles", 10, 10, 26), O("Iron Bars", 10, 60, 24),
  O("Masonry Wall (1 ft)", 8, 90, 35), O("Wooden Wall (6 in)", 5, 60, 20),
];

export function objectActorData({ name, hardness, hp, breakDc }) {
  return {
    name, type: "object", img: "icons/svg/door-closed-outline.svg",
    system: { details: { object: { hardness, breakDc } }, attributes: { hp: { value: hp, max: hp } } },
    prototypeToken: { texture: { src: "icons/svg/door-closed-outline.svg" }, disposition: 0, actorLink: false },
  };
}

/** Whether two token rectangles overlap. */
export function rectsOverlap(a, b, grid = 100) {
  const w = (t) => (Number(t.width) || 1) * grid;
  const h = (t) => (Number(t.height) || 1) * grid;
  return a.x < b.x + w(b) && b.x < a.x + w(a) && a.y < b.y + h(b) && b.y < a.y + h(a);
}
