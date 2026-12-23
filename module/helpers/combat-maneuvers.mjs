/**
 * 3.5e SRD trip, disarm, sunder, and bull rush modifiers.
 * Pure functions so the Combat tab rolls and the unit tests share one path.
 */

import { hasPowerfulBuild } from "./phb-rest.mjs";
import { getSizeIndex, getSizeKey, getSizeLabel, getSizeMods } from "./size-rules.mjs";
import { isLightWeapon } from "./table-combat.mjs";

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
  return [...(items || [])].some((item) => item?.type === "feat" && pattern.test(featName(item)));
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
    if (charging) parts.push(part("Charge", 4));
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
];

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
  };
}

export function maneuverTitle(kind) {
  if (kind === "bullrush") return "Bull rush";
  const row = MANEUVER_ACTIONS.find((entry) => entry.kind === kind);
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
