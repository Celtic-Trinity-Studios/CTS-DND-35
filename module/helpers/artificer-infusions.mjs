/**
 * Artificer infusions: the class knows every infusion of a usable level
 * and spends a daily allotment, similar to a sorcerer's slots.
 */

import { bonusSpellsForScore } from "./combat-rules.mjs";
import { getCompendiumItemDocuments } from "./compendium-packs.mjs";
import { maxSpellLevelForClass, mergeChoiceListsWithWorld, resolveSpellLevelForClass } from "./spell-list.mjs";
import {
  artificerInfusionsPerDay,
  hydrateSpecialClassSystem,
  infusionItemData,
  specialClassKind,
} from "./special-classes.mjs";

/**
 * Daily infusion uses for an artificer, including Intelligence bonus infusions.
 * @param {number} level
 * @param {number} intScore
 * @returns {Array<{ level: number, base: number, bonus: number, total: number }>}
 */
export function artificerInfusionUseSummary(level, intScore) {
  const base = artificerInfusionsPerDay(level);
  return Object.keys(base)
    .map((key) => Number(key))
    .filter((lvl) => Number.isFinite(lvl) && lvl > 0 && Number(base[lvl] ?? base[String(lvl)]) > 0)
    .sort((a, b) => a - b)
    .map((lvl) => {
      const amount = Math.max(0, Math.floor(Number(base[lvl] ?? base[String(lvl)]) || 0));
      const bonus = bonusSpellsForScore(intScore, lvl);
      return { level: lvl, base: amount, bonus, total: amount + bonus };
    });
}

/**
 * Collect the infusions an artificer can use at `maxLevel`.
 * Custom class-list entries and matching spell rows are unioned by name.
 * @param {object} [options]
 * @param {Array<{ name?: string, level?: number, uuid?: string }>} [options.customSpells]
 * @param {Array<{ name?: string, uuid?: string }>} [options.spells]
 * @param {number} [options.maxLevel]
 * @param {(spell: object) => number|null} [options.levelForSpell]
 * @returns {Array<{ name: string, level: number, uuid: string }>}
 */
export function artificerInfusionEntries({
  customSpells = [],
  spells = [],
  maxLevel = 0,
  levelForSpell = null,
} = {}) {
  const cap = Math.floor(Number(maxLevel) || 0);
  if (cap < 1) return [];
  const byName = new Map();

  const add = (name, level, uuid) => {
    const clean = String(name || "").replace(/\s+/g, " ").trim();
    const lvl = Math.floor(Number(level) || 0);
    if (!clean || lvl < 1 || lvl > cap) return;
    const key = clean.toLowerCase();
    const prev = byName.get(key);
    const nextUuid = String(uuid || "").trim();
    if (!prev) {
      byName.set(key, { name: clean, level: lvl, uuid: nextUuid });
      return;
    }
    if (!prev.uuid && nextUuid) prev.uuid = nextUuid;
    if (lvl < prev.level) prev.level = lvl;
  };

  for (const entry of Array.isArray(customSpells) ? customSpells : []) {
    add(entry?.name, entry?.level, entry?.uuid);
  }

  if (typeof levelForSpell === "function") {
    for (const spell of Array.isArray(spells) ? spells : []) {
      const level = levelForSpell(spell);
      if (level === null || level === undefined) continue;
      add(spell?.name, level, spell?.uuid);
    }
  }

  return Array.from(byName.values()).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

async function spellRowsFromWorld() {
  const packs = globalThis.game?.packs;
  const packDocs = packs
    ? await getCompendiumItemDocuments(packs, {
        itemType: "spell",
        preferredIds: ["cts-dnd-35.srd-spells"],
      })
    : [];
  const worldDocs = Array.from(globalThis.game?.items ?? []).filter((doc) => doc.type === "spell");
  return mergeChoiceListsWithWorld(packDocs, worldDocs).map((doc) => ({
    uuid: doc.uuid,
    name: doc.name,
    spellLevel: Number(doc.system?.spellLevel) || 0,
    classLevels: String(doc.system?.classLevels || ""),
    description: typeof doc.system?.description === "string" ? doc.system.description : "",
    system: doc.system,
  }));
}

async function infusionItemFromEntry(entry) {
  const level = Math.max(1, Math.floor(Number(entry?.level) || 1));
  const name = String(entry?.name || "").trim();
  const uuid = String(entry?.uuid || "").trim();
  if (uuid && typeof fromUuid === "function") {
    try {
      const doc = await fromUuid(uuid);
      if (doc) {
        const data = doc.toObject();
        data.system = data.system || {};
        data.system.spellLevel = level;
        data.system.casterClass = "Artificer";
        data.system.school = data.system.school || "infusion";
        return data;
      }
    } catch {
      // Fall through to a stub infusion when the source document is unavailable.
    }
  }
  return infusionItemData({ name, level, uuid });
}

function infusionNameKey(name) {
  return String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function isArtificerInfusionItem(item) {
  const caster = String(item?.system?.casterClass || "").trim().toLowerCase();
  const school = String(item?.system?.school || "").trim().toLowerCase();
  return caster === "artificer" || school === "infusion";
}

/**
 * Remove extra copies of the same artificer infusion, keeping one item per name.
 * @param {Actor} actor
 * @returns {Promise<number>}
 */
export async function dedupeArtificerInfusions(actor) {
  if (!actor?.items || typeof actor.deleteEmbeddedDocuments !== "function") return 0;
  const groups = new Map();
  for (const item of actor.items) {
    if (item?.type !== "spell" || !isArtificerInfusionItem(item)) continue;
    const key = infusionNameKey(item.name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const remove = [];
  for (const copies of groups.values()) {
    if (copies.length < 2) continue;
    copies.sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));
    for (const extra of copies.slice(1)) remove.push(extra.id);
  }
  if (remove.length) await actor.deleteEmbeddedDocuments("Item", remove);
  return remove.length;
}

const infusionGrants = new Map();

/**
 * Add every infusion the actor's artificer can currently use and does not already own.
 * Concurrent calls for the same actor share one grant, and leftover duplicates are removed.
 * @param {Actor} actor
 * @param {{ spells?: object[] }} [options]
 * @returns {Promise<number>} Number of infusion items created.
 */
export async function grantArtificerInfusions(actor, { spells = [] } = {}) {
  const key = String(actor?.id || actor?.uuid || "");
  if (key && infusionGrants.has(key)) return infusionGrants.get(key);
  const pending = grantArtificerInfusionsUnlocked(actor, { spells }).finally(() => {
    if (key) infusionGrants.delete(key);
  });
  if (key) infusionGrants.set(key, pending);
  return pending;
}

async function grantArtificerInfusionsUnlocked(actor, { spells = [] } = {}) {
  if (!actor?.items) return 0;
  const artificer = actor.items.find((item) => item.type === "class" && specialClassKind(item.name) === "artificer");
  if (!artificer) return 0;
  hydrateSpecialClassSystem(artificer.name, artificer.system);
  const classLevel = Math.max(0, Math.floor(Number(artificer.system?.level) || 0));
  const maxLevel = maxSpellLevelForClass(artificer.system, classLevel);
  const customSpells = Array.isArray(artificer.system?.spellcasting?.customSpells)
    ? artificer.system.spellcasting.customSpells
    : [];
  let spellRows = Array.isArray(spells) ? spells : [];
  if (!spellRows.length && !customSpells.length) spellRows = await spellRowsFromWorld();
  const entries = artificerInfusionEntries({
    customSpells,
    spells: spellRows,
    maxLevel,
    levelForSpell: (spell) => resolveSpellLevelForClass(spell, artificer),
  });
  const ownedNames = () => new Set(
    actor.items.filter((item) => item.type === "spell").map((item) => infusionNameKey(item.name))
  );
  const missing = [];
  const pendingNames = ownedNames();
  for (const entry of entries) {
    const key = infusionNameKey(entry.name);
    if (!key || pendingNames.has(key)) continue;
    missing.push(await infusionItemFromEntry(entry));
    pendingNames.add(key);
  }
  const existing = ownedNames();
  const creates = missing.filter((data) => {
    const key = infusionNameKey(data?.name);
    if (!key || existing.has(key)) return false;
    existing.add(key);
    return true;
  });
  if (creates.length) await actor.createEmbeddedDocuments("Item", creates);
  await dedupeArtificerInfusions(actor);
  return creates.length;
}
