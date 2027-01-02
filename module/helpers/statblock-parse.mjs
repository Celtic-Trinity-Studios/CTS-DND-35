/**
 * Parse a 3.5e monster statblock into CTS actor data.
 * Accepts classic "Hit Dice:" blocks, semicolon-separated blocks, and later "hp 30 (4 HD)" blocks.
 */

import { titleCase } from "./monster-attacks.mjs";
import { creatureTypeKey } from "./monster-defenses.mjs";
import { intIn, modOf, printedStats, sizeKeyIn } from "./monster-profile.mjs";
import { applyPatch, planRebuild, speedsIn, statblockFields } from "./monster-rebuild.mjs";
import { slaItemData } from "./monster-sla.mjs";
import { blockText } from "./monster-text.mjs";
import { gridSizeForSizeKey } from "./size-rules.mjs";

const KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function nameFrom(lines, f) {
  let name = f.name || lines[0] || "Imported Creature";
  name = name.split(";")[0].replace(/\s*[:,-]?\s*\bCR\s+\d.*$/i, "").trim();
  return name || "Imported Creature";
}

export function parseStatblock(text) {
  const raw = String(text || "").replace(/\r/g, "");
  const html = /<(?:p|br|table|div)\b/i.test(raw);
  const lines = blockText(raw).split("\n").filter(Boolean);
  const joined = lines.join(" ");
  const f = statblockFields(raw);
  // Loosely formatted one-paragraph input.
  const grab = (k, re) => { if (!f[k]) { const m = joined.match(re); if (m) f[k] = m[1]; } };
  grab("cr", /\b(?:CR|Challenge Rating):?\s+(\d+(?:\/\d+)?)/i);
  grab("hd", /\b(?:HD|Hit Dice):?\s+(\d+d\d+(?:[+-]\d+)?(?:\s*\([\d,]+\s*hp\))?)/i);
  grab("init", /\bInit(?:iative)?:?\s*([+-]\d+)/i);
  grab("speed", /\b(?:Speed|Spd):?\s+(\d+\s*ft)/i);
  grab("ac", /\bAC:?\s+(\d+(?:\s*,\s*touch\s+\d+)?(?:\s*,\s*flat-footed\s+\d+)?)/i);
  grab("bab", /\b(?:Base Atk|BAB):?\s*([+-]\d+)/i);
  grab("grapple", /\bGrp:?\s*([+-]\d+)/i);
  grab("saves", /(Fort\s*[+-]\d+.{0,12}Ref\s*[+-]\d+.{0,12}Will\s*[+-]\d+)/i);
  grab("abilities", /(Str\s+(?:\d+|-+).{0,8}Dex\s+(?:\d+|-+).{0,8}Con\s+(?:\d+|-+).{0,8}Int\s+(?:\d+|-+).{0,8}Wis\s+(?:\d+|-+).{0,8}Cha\s+(?:\d+|-+))/i);
  grab("reach", /\bReach\s+(\d+)\s*ft/i);
  grab("space", /\bSpace\s+(\d+(?:\/\d+)?)\s*ft/i);
  const sr = intIn(joined.match(/\bSR\s+(\d+)/i)?.[1]) || 0;

  const p = printedStats(f);
  const loose = joined.match(/\b(Fine|Diminutive|Tiny|Small|Medium|Large|Huge|Gargantuan|Colossal)\s+([a-z]+)(?:\s*\(([^)]+)\))?/i);
  const size = p.size || sizeKeyIn(joined) || "med";
  const type = p.type || creatureTypeKey(loose?.[2]) || loose?.[2] || "";

  const abilities = {};
  for (const k of KEYS) {
    const v = Math.max(1, p.scores[k] ?? 10);
    abilities[k] = { value: v, mod: modOf(v), bonus: 0, damage: 0, drain: 0, aging: 0 };
  }
  const speeds = speedsIn(f.speed);
  const speed = {};
  for (const k of ["land", "fly", "swim", "climb", "burrow"]) {
    const v = speeds[k] ?? (k === "land" && !Object.keys(speeds).length ? 30 : 0);
    speed[k] = { base: v, total: v };
  }
  const hp = p.hp || 0;
  const [space, reach] = f.spaceReach ? f.spaceReach.split("/").map((s) => s.match(/\d+(?:\/\d+)?/)?.[0] || "") : [f.space?.match(/\d+(?:\/\d+)?/)?.[0] || "", p.reach != null ? String(p.reach) : ""];

  const data = {
    name: nameFrom(lines, f),
    type: "npc",
    system: {
      abilities,
      attributes: {
        hp: { value: hp, max: hp, temp: 0, nonlethal: 0, formula: p.formula && /^\d+d/.test(p.formula) ? p.formula : "" },
        ac: { normal: 0, touch: 0, flatFooted: 0, naturalArmor: 0 },
        init: { value: p.init ?? abilities.dex.mod, bonus: p.init != null ? p.init - abilities.dex.mod : 0 },
        bab: { value: p.bab ?? 0 },
        grapple: { value: 0 },
        sr: { value: sr },
        speed,
        savingThrows: {
          fort: { base: p.saves.fort != null ? p.saves.fort - abilities.con.mod : 0, ability: "con" },
          ref: { base: p.saves.ref != null ? p.saves.ref - abilities.dex.mod : 0, ability: "dex" },
          will: { base: p.saves.will != null ? p.saves.will - abilities.wis.mod : 0, ability: "wis" },
        },
      },
      details: {
        cr: p.cr,
        creatureType: titleCase(type),
        creatureSubtype: p.subtype || loose?.[3] || "",
        alignment: f.alignment || "",
        environment: f.environment || "",
        organization: f.organization || "",
        treasure: f.treasure || "",
        biography: html ? raw : lines.map((l) => `<p>${esc(l)}</p>`).join(""),
        space: space || "",
        reach: reach || "",
      },
      traits: { size },
      rules: { monsters: { fields: { ...f } } },
    },
    items: [],
  };
  const plan = planRebuild(data, { estimate: false });
  applyPatch(data, plan.patch);
  const at = data.system.attributes;
  if (!at.hp.max) at.hp.max = at.hp.value = 1;
  if (!at.ac.normal) Object.assign(at.ac, { normal: 10, touch: 10, flatFooted: 10 });
  if (p.grapple != null && !at.grapple.value) at.grapple.value = p.grapple;
  data.items = [...plan.items, ...plan.slas.map((s) => slaItemData(s))];
  const grid = gridSizeForSizeKey(size);
  if (grid) data.prototypeToken = { width: grid.width, height: grid.height, bar1: { attribute: "attributes.hp" } };
  return data;
}

export function statblockLooksValid(parsed) {
  return Boolean(parsed?.name && parsed?.system?.attributes?.hp?.max);
}
