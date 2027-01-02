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
import { parseSpellsKnown } from "../helpers/monster-stats.mjs";
import { deriveLooseSla } from "../helpers/ext/monsters-ext.mjs";
import { monsterProfile } from "../helpers/monster-profile.mjs";
import { isSlaItem, slaItemData, slaKey, slaNameVariants } from "../helpers/monster-sla.mjs";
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
      const key = slaKey(doc?.name);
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

const findSpell = (lookup, name) => slaNameVariants(name).map((v) => lookup.get(slaKey(v))).find(Boolean) || null;
const plainSystem = (doc) => foundry.utils.deepClone(doc?._source?.system || doc?.system || {});

/** Spell items for parsed spell-like abilities, filled in from the compendium. */
export async function buildSlaItems(slas, casterLevel = 0) {
  if (!slas?.length) return [];
  const lookup = await spellLookup();
  return slas.map((sla) => {
    const found = findSpell(lookup, sla.name);
    return slaItemData({ ...sla, casterLevel: sla.casterLevel || casterLevel }, found ? { name: found.name, img: found.img, system: plainSystem(found) } : null);
  });
}

function spellItemData(name, level, lookup, extras = {}) {
  const found = findSpell(lookup, name);
  const system = found?.system ? plainSystem(found) : {};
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

const profileOf = (doc) => monsterProfile({ name: doc.name, items: [...(doc.items || [])], _source: doc._source, system: doc.system || {} });

async function plannedMonsterSpells(actor, srd) {
  const own = profileOf(actor);
  const theirs = srd && srd !== actor ? profileOf(srd) : null;
  const srdSpells = [...(srd?.items || [])].filter((item) => item.type === "spell");
  const casting = own.casting || theirs?.casting || null;
  const slas = own.slas.length ? own.slas : theirs?.slas || [];
  const known = casting ? (parseSpellsKnown(actorText(actor)).length ? parseSpellsKnown(actorText(actor)) : casting.spells || []) : [];
  if (!srdSpells.length && !slas.length && !known.length) return [];
  const lookup = await spellLookup();
  const planned = [];
  const seen = new Set();
  const add = (data) => {
    const key = `${isSlaItem(data) ? "sla:" : ""}${slaKey(data?.name)}`;
    if (seen.has(key)) return;
    seen.add(key);
    planned.push(data);
  };

  for (const item of srdSpells) {
    const system = plainSystem(item);
    delete system.derived;
    if (isSlaItem(item) && !system.rules?.monsters?.sla) {
      // Older bestiary entries carry no level or spell text; rebuild them from the listing.
      const max = Math.max(0, Math.floor(Number(system.uses?.max) || 0));
      const listed = theirs?.slaByKey.get(slaKey(item.name))
        || (theirs?.slas.length ? null : { name: item.name, uses: max ? { value: max, max, per: system.uses.per || "day" } : { value: 0, max: 0, per: "will" }, casterLevel: Number(srd.system?.spellcasting?.classes?.innate?.casterLevel) || 0 });
      if (listed) {
        const found = findSpell(lookup, listed.name);
        add(slaItemData({ ...listed, casterLevel: listed.casterLevel || casting?.casterLevel || 0 }, found ? { name: found.name, img: found.img, system: plainSystem(found) } : null));
        continue;
      }
      continue;
    }
    add({ name: item.name, type: "spell", img: item.img || "icons/svg/book.svg", system });
  }
  for (const k of known) add(spellItemData(k.name, k.level, lookup, { casterClass: "innate" }));
  for (const sla of slas) {
    const found = findSpell(lookup, sla.name);
    add(slaItemData({ ...sla, casterLevel: sla.casterLevel || casting?.casterLevel || 0 }, found ? { name: found.name, img: found.img, system: plainSystem(found) } : null));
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
  const realCaster = innate && (srd.system?.rules?.monsters?.built || profileOf(srd).casting);
  if (realCaster && !actor.system?.spellcasting?.classes?.innate) {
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
      if (isSlaItem(item)) item.system.derived = deriveLooseSla(item, actor.system || {});
      spells.push({
        ...item,
        id: `cts-spell-${index}`,
        _id: `cts-spell-${index}`,
      });
    });
  }
  return { breaths, spells };
}
