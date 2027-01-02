/**
 * 3.5e SRD trip, disarm, sunder, and bull rush modifiers.
 * Pure functions so the Combat tab rolls and the unit tests share one path.
 */

import { hasPowerfulBuild } from "./phb-rest.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeMods } from "./size-rules.mjs";
import { isLightWeapon } from "./table-combat.mjs";
import { combatFeats } from "./combat-feats.mjs";
import { catalogKeyFor, nameIsLightWeapon } from "./combat-traits.mjs";
import { effectiveItemEnhancement } from "./item-status.mjs";

function n(value) {
  return Math.trunc(Number(value) || 0);
}

function truthy(value) {
  return value === true || value === "true";
}

function signed(value) {
  const amount = n(value);
  return amount >= 0 ? `+${amount}` : `${amount}`;
}

function featName(item) {
  return String(item?.name || "").trim();
}

function hasNamedFeat(items, pattern) {
  return [...(items || [])].some((item) => (item?.type === "feat" || item?.type === "feature") && pattern.test(featName(item)));
}

/**
 * Size used for special size modifiers and disarm size differences.
 * Powerful Build counts as one size larger, which is always advantageous here.
 * @param {string} sizeKey
 * @param {boolean} powerfulBuild
 * @returns {string}
 */
export function maneuverSizeKey(sizeKey = "med", powerfulBuild = false) {
  const index = getSizeIndex(sizeKey || "med");
  if (index < 0) return "med";
  return powerfulBuild ? getSizeKey(index + 1) : getSizeKey(index);
}

/**
 * Special size modifier used by trip, bull rush, overrun, and grapple.
 * Medium is 0, and each size category away from Medium is ±4.
 * @param {string} sizeKey
 * @param {boolean} [powerfulBuild]
 * @returns {number}
 */
export function specialSizeModifier(sizeKey = "med", powerfulBuild = false) {
  return n(getSizeMods(maneuverSizeKey(sizeKey, powerfulBuild)).grapple);
}

/**
 * Disarm size difference: +4 for each category the attacker is larger.
 * @param {string} attackerSize
 * @param {string} defenderSize
 * @param {{ attackerPowerfulBuild?: boolean, defenderPowerfulBuild?: boolean }} [options]
 * @returns {number}
 */
export function disarmSizeDifference(attackerSize = "med", defenderSize = "med", options = {}) {
  const attacker = getSizeIndex(maneuverSizeKey(attackerSize, Boolean(options.attackerPowerfulBuild)));
  const defender = getSizeIndex(maneuverSizeKey(defenderSize || "med", Boolean(options.defenderPowerfulBuild)));
  if (attacker < 0 || defender < 0) return 0;
  return (attacker - defender) * 4;
}

/**
 * Two-handed +4, light or unarmed −4, otherwise 0.
 * @param {object|null} weapon
 * @returns {{ value: number, label: string }}
 */
export function maneuverGripModifier(weapon) {
  if (!weapon) return { value: -4, label: "Unarmed" };
  const system = weapon.system || weapon;
  const name = weapon.name || "";
  if (truthy(system.twoHanded) || truthy(system.double)) return { value: 4, label: "Two-handed" };
  if (system.weaponType === "unarmed" || /unarmed/i.test(name)) return { value: -4, label: "Unarmed" };
  if (isLightWeapon(system, name)) {
    return { value: -4, label: "Light weapon" };
  }
  return { value: 0, label: "" };
}

function weaponIsEquipped(item) {
  if (!item) return false;
  const equipped = item.system?.equipped;
  if (item.type === "weapon") return equipped !== false && equipped !== "false";
  if (item.type === "attack") return equipped !== false && equipped !== "false";
  return false;
}

function isMeleeWeapon(item) {
  const subtype = String(item?.system?.weaponSubtype || item?.system?.attackType || item?.system?.actionType || "melee").toLowerCase();
  return !subtype.includes("ranged") || subtype.includes("melee");
}

/**
 * Best equipped melee weapon for a disarm or sunder, or null for unarmed.
 * Manufactured weapons win over natural attacks when both are present.
 * @param {Iterable<object>} items
 * @returns {object|null}
 */
export function pickManeuverWeapon(items = []) {
  const weapons = [...(items || [])].filter((item) => (
    (item?.type === "weapon" || item?.type === "attack")
    && weaponIsEquipped(item)
    && isMeleeWeapon(item)
  ));
  if (!weapons.length) return null;
  const rank = (item) => {
    if (item.system?.weaponType === "natural" || truthy(item.system?.natural)) return 2;
    if (item.system?.weaponType === "unarmed" || /unarmed/i.test(item.name || "")) return 1;
    return 0;
  };
  weapons.sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    return n(b.system?.derived?.attackBonuses?.[0]) - n(a.system?.derived?.attackBonuses?.[0]);
  });
  return weapons[0];
}

function attackAbility(system, weapon) {
  const str = n(system?.abilities?.str?.mod);
  const dex = n(system?.abilities?.dex?.mod);
  const finesse = Boolean(system?.attributes?.featProfile?.weaponFinesse);
  const weaponSystem = weapon?.system || {};
  const weaponName = weapon?.name || "";
  if (finesse && (truthy(weaponSystem.finesse) || isLightWeapon(weaponSystem, weaponName) || !weapon)) {
    return Math.max(str, dex);
  }
  return str;
}

function baseAttackBonus(system, weapon) {
  const derived = weapon?.system?.derived?.attackBonuses?.[0];
  if (derived != null && Number.isFinite(Number(derived))) return n(derived);
  const bab = n(system?.attributes?.bab?.total);
  const sizeKey = system?.traits?.effectiveSize || system?.traits?.size || "med";
  const sizeAttack = n(getSizeMods(sizeKey).attack);
  const penalty = n(system?.attributes?.attackRollPenalty);
  return bab + attackAbility(system, weapon) + sizeAttack - penalty;
}

function part(label, value) {
  return { label, value: n(value) };
}

function formulaFrom(parts) {
  const bonus = parts.reduce((sum, row) => sum + n(row.value), 0);
  const bits = parts.filter((row) => n(row.value) !== 0).map((row) => `${signed(row.value)} ${row.label}`);
  return {
    bonus,
    formula: `1d20${bonus >= 0 ? ` + ${bonus}` : ` - ${Math.abs(bonus)}`}`,
    breakdown: bits.join(", ") || "no modifiers",
  };
}

/**
 * Build the attacker's maneuver roll.
 * @param {"trip"|"disarm"|"sunder"|"bullrush"} kind
 * @param {object} actor
 * @param {{ targetSize?: string, targetPowerfulBuild?: boolean, targetName?: string }} [target]
 */
export function buildManeuverRoll(kind, actor, target = {}) {
  const system = actor?.system || {};
  const items = actor?.items || [];
  const sizeKey = system.traits?.effectiveSize || system.traits?.size || "med";
  const powerfulBuild = Boolean(actor?.powerfulBuild)
    || Boolean(system.attributes?.powerfulBuild)
    || hasPowerfulBuild({ race: system.details?.race || "", items });
  const unarmed = [...items].find((item) => (
    (item?.type === "weapon" || item?.type === "attack")
    && (/unarmed/i.test(item.name || "") || item.system?.weaponType === "unarmed")
  )) || null;
  const weapon = kind === "trip" ? unarmed : (pickManeuverWeapon(items) || unarmed);
  const grip = maneuverGripModifier(kind === "trip" ? null : (pickManeuverWeapon(items) || null));
  const improved = {
    disarm: hasNamedFeat(items, /^improved disarm$/i),
    sunder: hasNamedFeat(items, /^improved sunder$/i),
    bullrush: hasNamedFeat(items, /^improved bull rush$/i),
  };
  const charging = String(system.attributes?.combat?.posture || "") === "charge";
  const targetSize = target.targetSize || "med";
  const assumedMedium = !target.targetSize;
  const notes = [];

  if (kind === "bullrush") {
    const parts = [
      part("Str", system.abilities?.str?.mod),
      part(`Size (${getSizeLabel(maneuverSizeKey(sizeKey, powerfulBuild))})`, specialSizeModifier(sizeKey, powerfulBuild)),
    ];
    if (powerfulBuild) notes.push("Powerful Build: treated as one size larger.");
    if (improved.bullrush) parts.push(part("Improved Bull Rush", 4));
    if (charging) parts.push(part("Charge", 2));
    const built = formulaFrom(parts);
    return {
      kind,
      rolls: [{ label: "Bull rush", ...built }],
      notes: [
        "Opposed Strength check. The defender may avoid if you do not enter the square.",
        assumedMedium ? "No target selected." : `Target: ${target.targetName || "selected creature"}.`,
        ...notes,
      ],
    };
  }

  if (kind === "trip") {
    const touchBonus = baseAttackBonus(system, unarmed);
    const opposeParts = [
      part("Str", system.abilities?.str?.mod),
      part(`Size (${getSizeLabel(maneuverSizeKey(sizeKey, powerfulBuild))})`, specialSizeModifier(sizeKey, powerfulBuild)),
    ];
    if (combatFeats(actor).improvedTrip) opposeParts.push(part("Improved Trip", 4));
    if (powerfulBuild) notes.push("Powerful Build: treated as one size larger on the opposed check.");
    const oppose = formulaFrom(opposeParts);
    return {
      kind,
      rolls: [
        {
          label: "Trip touch",
          bonus: touchBonus,
          formula: `1d20${touchBonus >= 0 ? ` + ${touchBonus}` : ` - ${Math.abs(touchBonus)}`}`,
          breakdown: unarmed?.system?.derived?.attackLabel
            ? `Unarmed touch ${unarmed.system.derived.attackLabel}`
            : `BAB, ability, and size ${signed(touchBonus)}`,
        },
        { label: "Opposed Strength", ...oppose },
      ],
      notes: [
        "Trip is an unarmed melee touch attack, then an opposed Strength check.",
        "The defender may use Strength or Dexterity, whichever is higher, and adds their own size modifier.",
        ...notes,
      ],
    };
  }

  if (kind === "overrun") {
    const parts = [part("Str", system.abilities?.str?.mod), part(`Size (${getSizeLabel(maneuverSizeKey(sizeKey, powerfulBuild))})`, specialSizeModifier(sizeKey, powerfulBuild))];
    if (combatFeats(actor).improvedOverrun) parts.push(part("Improved Overrun", 4));
    return { kind, rolls: [{ label: "Overrun", ...formulaFrom(parts) }], notes: ["Opposed Strength check. Success knocks the defender prone."] };
  }
  if (kind === "grapple") {
    const touchBonus = baseAttackBonus(system, unarmed);
    return {
      kind,
      rolls: [
        { label: "Grapple touch", ...formulaFrom([part("Touch attack", touchBonus)]) },
        { label: "Grapple check", ...formulaFrom([part("Grapple", grappleBonus(actor))]) },
      ],
      notes: ["Melee touch attack, then an opposed grapple check."],
    };
  }
  if (kind === "grapple-pin" || kind === "grapple-damage" || kind === "grapple-escape") {
    let bonus = grappleBonus(actor);
    let label = "Grapple";
    const esc = n(system.skills?.esc?.total);
    if (kind === "grapple-escape" && esc > bonus) { bonus = esc; label = "Escape Artist"; }
    return { kind, rolls: [{ label: maneuverTitle(kind), ...formulaFrom([part(label, bonus)]) }], notes: ["Opposed grapple check."] };
  }
  if (kind === "grapple-release") return { kind, rolls: [{ label: "Release", ...formulaFrom([]) }], notes: ["Free action."] };
  if (kind === "feint") {
    const parts = [part("Bluff", system.skills?.blf?.total)];
    const pen = feintPenalty(target);
    if (pen.value) parts.push(part(pen.label, pen.value));
    return {
      kind,
      rolls: [{ label: "Feint", ...formulaFrom(parts) }],
      notes: [`${combatFeats(actor).improvedFeint ? "Move action" : "Standard action"}. Opposed by Sense Motive + base attack bonus.`],
    };
  }

  const attackBonus = baseAttackBonus(system, weapon);
  const parts = [part(weapon ? `${weapon.name} attack` : "Unarmed attack", attackBonus)];
  if (grip.value) parts.push(part(grip.label, grip.value));
  if (kind === "disarm") {
    const sizeDiff = disarmSizeDifference(sizeKey, targetSize, {
      attackerPowerfulBuild: powerfulBuild,
      defenderPowerfulBuild: Boolean(target.targetPowerfulBuild),
    });
    if (sizeDiff) {
      parts.push(part(
        `Size vs ${getSizeLabel(maneuverSizeKey(targetSize, Boolean(target.targetPowerfulBuild)))}`,
        sizeDiff,
      ));
    }
    if (powerfulBuild) notes.push("Powerful Build: treated as one size larger.");
    if (assumedMedium) notes.push("No target selected, so the defender is treated as Medium.");
    else notes.push(`Target: ${target.targetName || "selected creature"} (${getSizeLabel(targetSize)}).`);
    if (improved.disarm) parts.push(part("Improved Disarm", 4));
  } else if (improved.sunder) {
    parts.push(part("Improved Sunder", 4));
  }

  const built = formulaFrom(parts);
  const label = kind === "disarm" ? "Disarm" : "Sunder";
  return {
    kind,
    rolls: [{ label, ...built }],
    notes: [
      `${label} is an opposed attack roll${pickManeuverWeapon(items) ? ` with ${pickManeuverWeapon(items).name}` : " (unarmed)"}.`,
      ...notes,
    ],
  };
}

export const MANEUVER_ACTIONS = [
  { kind: "trip", label: "Trip", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Unarmed melee touch, then opposed Strength" },
  { kind: "disarm", label: "Disarm", img: "icons/skills/melee/weapons-crossed-swords-yellow.webp", hint: "Opposed attack roll" },
  { kind: "bullrush", label: "Bull rush", img: "icons/skills/melee/shield-bash-blunt-blue.webp", hint: "Opposed Strength check" },
  { kind: "sunder", label: "Sunder", img: "icons/skills/melee/strike-axe-energy-orange.webp", hint: "Opposed attack roll against a held item" },
  { kind: "grapple", label: "Grapple", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Melee touch, then opposed grapple check" },
  { kind: "overrun", label: "Overrun", img: "icons/skills/melee/shield-bash-blunt-blue.webp", hint: "Opposed Strength check to knock prone" },
  { kind: "feint", label: "Feint", img: "icons/skills/melee/weapons-crossed-swords-yellow.webp", hint: "Bluff vs Sense Motive + BAB" },
];

export const GRAPPLE_ACTIONS = [
  { kind: "grapple-damage", label: "Grapple damage", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Opposed grapple check to deal unarmed damage" },
  { kind: "grapple-pin", label: "Pin", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Opposed grapple check to pin" },
  { kind: "grapple-escape", label: "Escape grapple", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Grapple or Escape Artist vs grapple" },
  { kind: "grapple-release", label: "Release grapple", img: "icons/skills/melee/unarmed-punch-fist.webp", hint: "Let go (free action)" },
];

export function isGrappling(actor) {
  const c = actor?.system?.details?.status?.conditions || {};
  return truthy(c.grappled) || truthy(c.pinned);
}

/** Maneuvers offered right now. */
export function maneuverActionsFor(actor) {
  if (!isGrappling(actor)) return MANEUVER_ACTIONS;
  const pinned = truthy(actor.system.details.status.conditions.pinned);
  return GRAPPLE_ACTIONS.filter((a) => !pinned || a.kind === "grapple-escape");
}

export function grappleBonus(actor) {
  const s = actor?.system || {};
  if (s.attributes?.grapple?.total != null) return n(s.attributes.grapple.total);
  const info = maneuverTargetInfo(actor);
  return n(s.attributes?.bab?.total) + n(s.abilities?.str?.mod) + specialSizeModifier(info.targetSize || "med", info.targetPowerfulBuild);
}

export function feintPenalty(target = {}) {
  const intScore = target.targetInt == null ? 10 : n(target.targetInt);
  if (target.targetMindless || intScore <= 0) return { value: 0, label: "", impossible: true };
  if (intScore <= 2) return { value: -8, label: "Animal Intelligence" };
  const type = String(target.targetType || "").toLowerCase();
  if (type && !/humanoid/.test(type.replace(/monstrous humanoid/g, ""))) return { value: -4, label: "Nonhumanoid" };
  return { value: 0, label: "" };
}

function stability(actor) {
  const s = actor?.system || {};
  const named = [...(actor?.items || [])].some((i) => (i?.type === "feature" || i?.type === "feat") && /^stability\b/i.test(featName(i)));
  if (named || /\bdwarf|duergar/i.test(String(s.details?.race || ""))) return 4;
  return truthy(s.details?.mount?.quadruped) || truthy(s.traits?.quadruped) ? 4 : 0;
}

/** Held manufactured weapon a disarm or sunder can target. */
export function heldWeapon(actor) {
  const held = [...(actor?.items || [])].filter((i) => i?.type === "weapon" && weaponIsEquipped(i)
    && i.system?.weaponType !== "natural" && !truthy(i.system?.natural)
    && i.system?.weaponType !== "unarmed" && !/unarmed|gauntlet|spiked armor|armor spikes/i.test(i.name || ""));
  held.sort((a, b) => (isMeleeWeapon(b) - isMeleeWeapon(a)) || n(b.system?.derived?.attackBonuses?.[0]) - n(a.system?.derived?.attackBonuses?.[0]));
  return held[0] || null;
}

/** The defender's side of an opposed maneuver. */
export function buildManeuverDefense(kind, defender) {
  const s = defender?.system || {};
  const info = maneuverTargetInfo(defender);
  const size = info.targetSize || "med";
  const sizePart = part(`Size (${getSizeLabel(maneuverSizeKey(size, info.targetPowerfulBuild))})`, specialSizeModifier(size, info.targetPowerfulBuild));
  const str = n(s.abilities?.str?.mod);
  const dex = n(s.abilities?.dex?.mod);
  const stable = stability(defender);
  if (kind === "trip" || kind === "overrun" || kind === "bullrush") {
    const parts = [kind !== "bullrush" && dex > str ? part("Dex", dex) : part("Str", str), sizePart];
    if (stable) parts.push(part("Stability", stable));
    return { label: "Defense", ...formulaFrom(parts) };
  }
  if (kind.startsWith("grapple")) return { label: "Grapple check", ...formulaFrom([part("Grapple", grappleBonus(defender))]) };
  if (kind === "feint") return { label: "Sense Motive", ...formulaFrom([part("Sense Motive", s.skills?.sen?.total), part("BAB", s.attributes?.bab?.total)]) };
  const weapon = heldWeapon(defender) || pickManeuverWeapon(defender?.items || []);
  const grip = maneuverGripModifier(weapon);
  const parts = [part(weapon ? `${weapon.name} attack` : "Unarmed attack", baseAttackBonus(s, weapon))];
  if (grip.value) parts.push(part(grip.label, grip.value));
  return { label: "Defense", ...formulaFrom(parts) };
}

/** Opposed check: ties go to the higher modifier. */
export function opposedWins(aTotal, aMod, dTotal, dMod) {
  return aTotal > dTotal || (aTotal === dTotal && aMod > dMod);
}

/** Reason a maneuver cannot target this defender, or "". */
export function maneuverBlocked(kind, attacker, defender) {
  const a = maneuverTargetInfo(attacker);
  const d = maneuverTargetInfo(defender);
  const diff = getSizeIndex(d.targetSize || "med") - getSizeIndex(maneuverSizeKey(a.targetSize || "med", a.targetPowerfulBuild));
  if (["trip", "bullrush", "overrun"].includes(kind) && diff > 1) return "The target is more than one size larger.";
  if (kind === "grapple" && diff > 1) return "The target is more than one size larger.";
  const imm = defender?.system?.attributes?.immunities || {};
  if (!kind.startsWith("grapple-") && (imm[kind] || (kind === "bullrush" && (imm["bull rush"] || imm["bull-rush"])))) return "The target is immune to this maneuver.";
  if (kind === "grapple" && defender?.system?.attributes?.traits?.freedomOfMovement) return "Freedom of movement protects the target from grappling.";
  if (kind === "feint" && feintPenalty(d).impossible) return "A creature without Intelligence cannot be feinted.";
  if ((kind === "disarm" || kind === "sunder") && !heldWeapon(defender)) return "The target holds no weapon.";
  return "";
}

const IMPROVED = { trip: "improvedTrip", disarm: "improvedDisarm", sunder: "improvedSunder", bullrush: "improvedBullRush", grapple: "improvedGrapple", overrun: "improvedOverrun" };
export function maneuverProvokes(kind, attacker) {
  return Boolean(IMPROVED[kind]) && !combatFeats(attacker)[IMPROVED[kind]];
}

/** Hardness and hit points of a held weapon. */
export function weaponDurability(item) {
  const s = item?.system || {};
  const key = catalogKeyFor(item?.name) || String(item?.name || "").toLowerCase();
  const enh = effectiveItemEnhancement(s);
  const wood = /club|quarterstaff|staff|bow|sling|sap|nunchaku/.test(key) && !/crossbow/.test(key);
  const hafted = /axe|spear|glaive|guisarme|halberd|ranseur|lance|scythe|pick|hammer|trident|waraxe|urgrosh/.test(key);
  let hardness = wood || hafted ? 5 : 10;
  let hp = nameIsLightWeapon(key) ? 2 : truthy(s.twoHanded) || /great|glaive|guisarme|halberd|ranseur|lance|scythe|falchion|longspear|spear|heavy flail|chain|flail, dire|dire flail/.test(key) ? 10 : 5;
  if (hafted && hp === 2) hp = 5;
  if (/adamantine/i.test(`${s.material || ""} ${item?.name || ""}`)) { hardness = 20; hp = Math.floor((hp * 4) / 3); }
  if (n(s.hardness)) hardness = n(s.hardness);
  return { hardness: hardness + enh * 2, hp: (n(s.objectHp) || hp) + enh * 10 };
}

/**
 * Target size and name used by trip, disarm, sunder, and bull rush.
 * @param {object|null} targetActor
 * @param {object|null} targetToken
 */
export function maneuverTargetInfo(targetActor = null, targetToken = null) {
  const size = targetActor?.system?.traits?.effectiveSize || targetActor?.system?.traits?.size || "";
  const powerfulBuild = Boolean(targetActor?.system?.attributes?.powerfulBuild)
    || hasPowerfulBuild({
      race: targetActor?.system?.details?.race || "",
      items: targetActor?.items || [],
    });
  return {
    targetSize: size,
    targetPowerfulBuild: powerfulBuild,
    targetName: targetToken?.name || targetActor?.name || "",
    targetType: targetActor?.system?.details?.creatureType || "",
    targetMindless: Boolean(targetActor && isMindless(targetActor)),
    targetInt: targetActor ? (targetActor.system?.abilities?.int?.effective ?? targetActor.system?.abilities?.int?.value ?? null) : null,
  };
}

/** Compendium monsters keep Int 10 on the sheet when the stat block prints "Int -". */
const mindlessCache = new Map();
function isMindless(actor) {
  const s = actor.system || {};
  if (s.attributes?.traits?.mindless || s.abilities?.int?.none === true) return true;
  if (actor.type !== "npc" || n(s.abilities?.int?.value) !== 10) return false;
  const bio = String(s.details?.biography || "");
  if (!bio.includes("Int")) return false;
  if (mindlessCache.has(bio)) return mindlessCache.get(bio);
  if (mindlessCache.size > 300) mindlessCache.clear();
  const all = [...bio.replace(/<[^>]+>/g, " ").matchAll(/\bInt\s+(\d+|[-—–]+)/g)];
  const out = all.length > 0 && !/\d/.test(all.at(-1)[1]);
  mindlessCache.set(bio, out);
  return out;
}

export function maneuverTitle(kind) {
  if (kind === "bullrush") return "Bull rush";
  const row = [...MANEUVER_ACTIONS, ...GRAPPLE_ACTIONS].find((entry) => entry.kind === kind);
  return row?.label || String(kind || "Maneuver");
}

/**
 * Roll a combat maneuver and post the chat card used by the Combat tab and Combat Window.
 * @param {string} kind
 * @param {object} actor
 * @param {{ targetActor?: object|null, targetToken?: object|null, speakerToken?: object|null }} [options]
 */
export async function postManeuverChat(kind, actor, options = {}) {
  const targetActor = options.targetActor ?? options.targetToken?.actor ?? null;
  if ((targetActor && targetActor !== actor) || kind.startsWith("grapple-")) {
    const { resolveManeuver } = await import("../utils/combat-maneuver-actions.mjs");
    return resolveManeuver(kind, actor, targetActor, options);
  }
  const built = buildManeuverRoll(kind, actor, maneuverTargetInfo(targetActor, options.targetToken ?? null));
  const ChatMessageDoc = globalThis.foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
  const speaker = ChatMessageDoc.getSpeaker({
    actor,
    token: options.speakerToken?.document ?? options.speakerToken ?? undefined,
  });
  const rolls = [];
  const lines = [];
  const esc = (value) => {
    if (globalThis.foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(String(value ?? ""));
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  };
  for (const row of built.rolls) {
    const RollCls = globalThis.foundry?.dice?.Roll ?? globalThis.Roll;
    const roll = new RollCls(row.formula);
    await roll.evaluate();
    rolls.push(roll);
    const die = roll.dice?.[0]?.total;
    const dieText = Number.isFinite(die) ? `d20: ${die}, ` : "";
    lines.push(`${esc(row.label)}: <strong>${roll.total}</strong> (${dieText}${esc(row.formula)})`);
    lines.push(`<span class="notes">${esc(row.breakdown)}</span>`);
  }
  for (const note of built.notes) lines.push(`<span class="notes">${esc(note)}</span>`);
  const title = maneuverTitle(kind);
  const message = await ChatMessageDoc.create({
    speaker,
    rolls,
    flavor: title,
    content: `<div class="cts-dnd-35 chat-card"><h3>${esc(title)}</h3>${lines.map((line) => `<p>${line}</p>`).join("")}</div>`,
  });
  return { built, rolls, title, message, lines };
}
