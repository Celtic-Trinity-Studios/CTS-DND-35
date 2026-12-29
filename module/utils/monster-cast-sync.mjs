/**
 * Restore breath weapons and spells on imported monsters that arrived without items.
 * Compendium actors cannot always be updated, so the cast screen can also use
 * the returned fallback entries directly.
 */

import {
  breathWeaponItem,
  isBreathWeaponItem,
  parseActorBreathWeapons,
} from "../helpers/breath-weapons.mjs";
import { monsterMatchKey, spellNameKey } from "../helpers/monster-cast.mjs";
import {
  dragonAgeRank,
  parseSpellLikeAbilities,
  parseSpellsKnown,
} from "../helpers/monster-stats.mjs";
import { getCompendiumItemDocuments } from "../helpers/compendium-packs.mjs";
import { ensureActorBreathWeapons } from "./breath-weapon-sync.mjs";

const SRD_PACK = "cts-dnd-35.srd-monsters";
let srdIndexPromise = null;
let spellLookupPromise = null;

function actorCanReceiveItems(actor) {
  if (!actor || actor.pack) return false;
  return Boolean(actor.isOwner || globalThis.game?.user?.isGM);
}

function actorText(actor) {
  const bio = actor?.system?.details?.biography;
  const notes = actor?.system?.details?.notes;
  const bioText = typeof bio === "object" ? String(bio?.value || "") : String(bio || "");
  const notesText = typeof notes === "object" ? String(notes?.value || "") : String(notes || "");
  return `${bioText}\n${notesText}`;
}

async function srdMonsterIndex() {
  if (srdIndexPromise) return srdIndexPromise;
  srdIndexPromise = (async () => {
    const pack = globalThis.game?.packs?.get?.(SRD_PACK);
    if (!pack || typeof pack.getIndex !== "function") return [];
    const index = await pack.getIndex();
    return [...index].map((row) => ({ id: row._id, name: row.name, key: monsterMatchKey(row.name) }));
  })().catch((err) => {
    srdIndexPromise = null;
    console.warn("CTS 3.5e SRD | Could not index the SRD bestiary.", err);
    return [];
  });
  return srdIndexPromise;
}

export async function loadMatchedSrdMonster(actor) {
  const key = monsterMatchKey(actor?.name);
  if (!key) return null;
  const pack = globalThis.game?.packs?.get?.(SRD_PACK);
  if (!pack || typeof pack.getDocument !== "function") return null;
  const index = await srdMonsterIndex();
  const hit = index.find((row) => row.key === key);
  if (!hit) return null;
  try {
    return await pack.getDocument(hit.id);
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not load the matching SRD monster.", err);
    return null;
  }
}

async function spellLookup() {
  if (spellLookupPromise) return spellLookupPromise;
  spellLookupPromise = (async () => {
    const map = new Map();
    const docs = await getCompendiumItemDocuments(globalThis.game?.packs, {
      itemType: "spell",
      preferredIds: ["cts-dnd-35.srd-spells"],
    });
    for (const doc of docs) {
      const key = spellNameKey(doc?.name);
      if (key && !map.has(key)) map.set(key, doc);
    }
    return map;
  })().catch((err) => {
    spellLookupPromise = null;
    console.warn("CTS 3.5e SRD | Could not load spells for monster casting.", err);
    return new Map();
  });
  return spellLookupPromise;
}

function spellItemData(name, level, lookup, extras = {}) {
  const found = lookup.get(spellNameKey(name));
  const system = found?.system ? foundry.utils.deepClone(found.system) : {};
  system.spellLevel = Math.max(0, Math.floor(Number(level) || 0));
  system.casterClass = extras.casterClass || system.casterClass || "innate";
  system.prepared = false;
  if (extras.description) system.description = extras.description;
  if (extras.uses) system.uses = extras.uses;
  return {
    name: found?.name || name,
    type: "spell",
    img: found?.img || "icons/svg/book.svg",
    system,
  };
}

function ownedSpellNames(actor) {
  return new Set(
    [...(actor?.items || [])]
      .filter((item) => item.type === "spell")
      .map((item) => spellNameKey(item.name)),
  );
}

async function plannedMonsterSpells(actor, srd) {
  const lookup = await spellLookup();
  const planned = [];
  const seen = new Set();
  const add = (data) => {
    const key = spellNameKey(data?.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    planned.push(data);
  };

  for (const item of srd?.items || []) {
    if (item.type !== "spell") continue;
    add({
      name: item.name,
      type: "spell",
      img: item.img || "icons/svg/book.svg",
      system: foundry.utils.deepClone(item.system || {}),
    });
  }

  const texts = [actorText(actor), actorText(srd)].filter((text) => text.trim());
  const ageRank = dragonAgeRank(srd?.name || actor?.name);
  for (const text of texts) {
    for (const known of parseSpellsKnown(text)) {
      add(spellItemData(known.name, known.level, lookup, { casterClass: "innate" }));
    }
    for (const sla of parseSpellLikeAbilities(text, ageRank)) {
      add(spellItemData(sla.name, 0, lookup, {
        casterClass: "innate",
        uses: sla.uses,
        description: sla.note ? `<p>Spell-like ability (${sla.note}).</p>` : "<p>Spell-like ability.</p>",
      }));
    }
  }
  return planned;
}

function plannedBreathItems(actor, srd) {
  const own = parseActorBreathWeapons(actor);
  const specs = own.length ? own : parseActorBreathWeapons(srd);
  if (specs.length) return specs.map((spec) => breathWeaponItem(spec));
  return [...(srd?.items || [])]
    .filter((item) => isBreathWeaponItem(item))
    .map((item) => breathWeaponItem({
      name: item.name,
      damageFormula: item.system?.damageFormula || "",
      damageType: item.system?.damageType || "",
      saveAbility: item.system?.save?.ability || "ref",
      saveDc: item.system?.save?.dc ?? null,
      saveHalf: item.system?.save?.half === true,
      shape: item.system?.breath?.shape || "",
      size: item.system?.breath?.size || item.system?.range || 0,
      recharge: item.system?.breath?.recharge || "1d4",
      effect: item.system?.breath?.effect || "",
      description: item.system?.description || "",
    }));
}

/**
 * Add missing breath weapons and spells when the actor can be updated.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
export async function ensureMonsterCasting(actor) {
  if (!actor || (actor.type !== "npc" && actor.type !== "character")) return false;
  let changed = false;
  try {
    changed = (await ensureActorBreathWeapons(actor)) || changed;
  } catch (err) {
    console.warn("CTS 3.5e SRD | Could not refresh breath weapons.", err);
  }
  if (!actorCanReceiveItems(actor)) return changed;

  const srd = await loadMatchedSrdMonster(actor);
  const creates = [];
  const ownedBreath = [...(actor.items || [])].some((item) => isBreathWeaponItem(item));
  if (!ownedBreath) creates.push(...plannedBreathItems(actor, srd));

  if (![...(actor.items || [])].some((item) => item.type === "spell")) {
    const owned = ownedSpellNames(actor);
    for (const spell of await plannedMonsterSpells(actor, srd)) {
      if (!owned.has(spellNameKey(spell.name))) creates.push(spell);
    }
  }

  if (creates.length) {
    await actor.createEmbeddedDocuments("Item", creates);
    changed = true;
  }

  const innate = srd?.system?.spellcasting?.classes?.innate;
  if (innate && !actor.system?.spellcasting?.classes?.innate) {
    await actor.update({ "system.spellcasting.classes.innate": foundry.utils.deepClone(innate) });
    changed = true;
  }
  return changed;
}

/**
 * Cast-screen entries for a monster whose items could not be written.
 * @param {Actor} actor
 * @returns {Promise<{ breaths: object[], spells: object[] }>}
 */
export async function monsterCastFallbacks(actor) {
  const breaths = [];
  const spells = [];
  if (!actor) return { breaths, spells };
  const srd = await loadMatchedSrdMonster(actor);
  if (![...(actor.items || [])].some((item) => isBreathWeaponItem(item))) {
    plannedBreathItems(actor, srd).forEach((item, index) => {
      breaths.push({
        ...item,
        id: `cts-breath-${index}`,
        _id: `cts-breath-${index}`,
      });
    });
  }
  if (![...(actor.items || [])].some((item) => item.type === "spell")) {
    const planned = await plannedMonsterSpells(actor, srd);
    planned.forEach((item, index) => {
      spells.push({
        ...item,
        id: `cts-spell-${index}`,
        _id: `cts-spell-${index}`,
      });
    });
  }
  return { breaths, spells };
}
