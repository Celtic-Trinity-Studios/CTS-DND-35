/**
 * Parse a core 3.5e SRD-style monster statblock into CTS actor data.
 */

const SIZE_MAP = {
  fine: "fine",
  diminutive: "dim",
  tiny: "tiny",
  small: "sm",
  medium: "med",
  large: "lg",
  huge: "huge",
  gargantuan: "grg",
  colossal: "col",
};

function num(value, fallback = 0) {
  const match = String(value ?? "").replace(/,/g, "").match(/[+-]?\d+(?:\.\d+)?/);
  if (!match) return fallback;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : fallback;
}

function signed(value, fallback = 0) {
  const match = String(value ?? "").match(/[+-]\d+/);
  if (!match) return fallback;
  return Number(match[0]);
}

function abilityMod(score) {
  return Math.floor((Number(score) - 10) / 2);
}

export function parseStatblock(text) {
  const raw = String(text || "").replace(/\r/g, "");
  const lines = raw.split("\n").map((line) => line.trim()).filter(Boolean);
  const name = lines[0] || "Imported Creature";
  const joined = raw.replace(/\s+/g, " ");

  const crMatch = joined.match(/\bCR\s+([0-9]+(?:\/[0-9]+)?)/i);
  const sizeMatch = joined.match(/\b(Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)\b/i);
  const typeMatch = joined.match(/\b(Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)\s+([a-z]+)(?:\s*\(([^)]+)\))?/i);
  const hdMatch = joined.match(/\bHD\s+(\d+d\d+(?:[+-]\d+)?)\s*\((\d+)\s*hp\)/i) || joined.match(/\bHit Dice:\s*(\d+d\d+(?:[+-]\d+)?)\s*\((\d+)\s*hp\)/i);
  const initMatch = joined.match(/\bInit(?:iative)?\s*([+-]\d+)/i);
  const speedMatch = joined.match(/\bSpeed\s+(\d+)\s*ft/i);
  const acMatch = joined.match(/\bAC\s+(\d+)(?:\s*,\s*touch\s+(\d+))?(?:\s*,\s*flat-footed\s+(\d+))?/i);
  const babMatch = joined.match(/\b(?:Base Atk|BAB)\s*([+-]\d+)/i);
  const grpMatch = joined.match(/\bGrp\s*([+-]\d+)/i);
  const savesMatch = joined.match(/\bFort\s*([+-]\d+).{0,12}Ref\s*([+-]\d+).{0,12}Will\s*([+-]\d+)/i);
  const abilMatch = joined.match(/\bStr\s+(\d+|—|-).{0,8}Dex\s+(\d+|—|-).{0,8}Con\s+(\d+|—|-).{0,8}Int\s+(\d+|—|-).{0,8}Wis\s+(\d+|—|-).{0,8}Cha\s+(\d+|—|-)/i);
  const srMatch = joined.match(/\bSR\s+(\d+)/i);
  const spaceMatch = joined.match(/\bSpace\s+(\d+(?:\/\d+)?)\s*ft/i);
  const reachMatch = joined.match(/\bReach\s+(\d+)\s*ft/i);

  const abilities = {};
  const keys = ["str", "dex", "con", "int", "wis", "cha"];
  keys.forEach((key, index) => {
    const rawScore = abilMatch?.[index + 1];
    const score = rawScore && !/[—-]/.test(rawScore) ? Math.max(1, num(rawScore, 10)) : (key === "con" ? 10 : 10);
    abilities[key] = { value: score, mod: abilityMod(score), bonus: 0, damage: 0, drain: 0, aging: 0 };
  });

  const hp = hdMatch ? num(hdMatch[2], 1) : 1;
  const sizeKey = SIZE_MAP[String(sizeMatch?.[1] || "medium").toLowerCase()] || "med";

  return {
    name,
    type: "npc",
    system: {
      abilities,
      attributes: {
        hp: { value: hp, max: hp, temp: 0, nonlethal: 0, formula: hdMatch?.[1] || "" },
        ac: {
          normal: acMatch ? num(acMatch[1], 10) : 10,
          touch: acMatch?.[2] ? num(acMatch[2], 10) : 10,
          flatFooted: acMatch?.[3] ? num(acMatch[3], 10) : 10,
        },
        init: { value: initMatch ? signed(initMatch[1], 0) : abilities.dex.mod, bonus: 0 },
        bab: { value: babMatch ? signed(babMatch[1], 0) : 0 },
        grapple: { value: grpMatch ? signed(grpMatch[1], 0) : 0 },
        sr: { value: srMatch ? num(srMatch[1], 0) : 0 },
        speed: { land: { base: speedMatch ? num(speedMatch[1], 30) : 30, total: speedMatch ? num(speedMatch[1], 30) : 30 } },
        savingThrows: {
          fort: { base: savesMatch ? signed(savesMatch[1], 0) : 0, ability: "con" },
          ref: { base: savesMatch ? signed(savesMatch[2], 0) : 0, ability: "dex" },
          will: { base: savesMatch ? signed(savesMatch[3], 0) : 0, ability: "wis" },
        },
      },
      details: {
        cr: crMatch?.[1] || "",
        creatureType: typeMatch?.[2] || "",
        creatureSubtype: typeMatch?.[3] || "",
        biography: raw,
        space: spaceMatch?.[1] || "",
        reach: reachMatch?.[1] || "",
      },
      traits: { size: sizeKey },
    },
  };
}

export function statblockLooksValid(parsed) {
  return Boolean(parsed?.name && parsed?.system?.attributes?.hp?.max);
}
