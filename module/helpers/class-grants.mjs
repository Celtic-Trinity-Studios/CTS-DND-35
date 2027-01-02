/**
 * Grant class features, touch attacks, and automatically known spells
 * for classes whose imported rules text was not stored as structured data.
 */

import {
  classFeatureAttackItem,
  getClassFeatureGrants,
  hydrateClassSystem,
} from "./progression-rules.mjs";
import {
  getCompendiumItemChoiceDocs,
  WIZARD_SPELL_INDEX_FIELDS,
} from "./compendium-packs.mjs";
import {
  maxSpellLevelForClass,
  mergeChoiceListsWithWorld,
  resolveSpellLevelForClass,
} from "./spell-list.mjs";

import { featureSummaryHtml } from "./classes-feature-text.mjs";

const SYNC_FLAG = "classContentSync";
const syncingActors = new Set();

function classSyncStamp(actor) {
  return actor.items
    .filter((item) => item.type === "class")
    .map((item) => `v3:${item.id}:${Math.max(0, Math.floor(Number(item.system?.level) || 0))}`)
    .sort()
    .join("|");
}

export function classFeatureWriteup(description, name) {
  const html = String(description || "");
  const escaped = String(name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!escaped) return "";
  const match = html.match(new RegExp(`<strong>${escaped}</strong>\\s*[—–-]\\s*([\\s\\S]*?)(?=;\\s*<strong>|<\\/li>|$)`, "i"));
  if (!match) return "";
  return `<p><strong>${name}</strong> — ${match[1].trim()}</p>`;
}

async function loadSpellDocuments() {
  const packs = globalThis.game?.packs;
  const packDocs = packs
    ? await getCompendiumItemChoiceDocs(packs, {
        itemType: "spell",
        preferredIds: ["cts-dnd-35.srd-spells"],
        fields: WIZARD_SPELL_INDEX_FIELDS,
      })
    : [];
  const worldDocs = Array.from(globalThis.game?.items ?? []).filter((doc) => doc.type === "spell");
  return mergeChoiceListsWithWorld(packDocs, worldDocs);
}

/**
 * Add missing class features, special touch attacks, and spells a class knows automatically.
 * Safe to call repeatedly. Existing items with the same name are left in place,
 * and granted attack damage is updated when the class level changes.
 * @param {Actor} actor
 * @returns {Promise<boolean>} true when items were created or updated
 */
export async function syncActorClassGrants(actor) {
  if (!actor?.isOwner && !globalThis.game?.user?.isGM) return false;
  if (syncingActors.has(actor.id)) return false;
  const classes = actor.items.filter((item) => item.type === "class" && (Number(item.system?.level) || 0) > 0);
  if (!classes.length) return false;

  const stamp = classSyncStamp(actor);
  if (actor.getFlag?.("cts-dnd-35", SYNC_FLAG) === stamp) return false;

  syncingActors.add(actor.id);
  try {
    for (const cls of classes) hydrateClassSystem(cls.name, cls.system);

    const creates = [];
    const updates = [];
    const ownedFeatures = new Set(
      actor.items.filter((item) => item.type === "feature").map((item) => String(item.name || "").trim().toLowerCase())
    );
    const ownedAttacks = actor.items.filter((item) => item.type === "attack");

    for (const cls of classes) {
      const level = Math.max(0, Math.floor(Number(cls.system?.level) || 0));
      const grants = getClassFeatureGrants(cls.system, 0, level);
      for (const grant of grants) {
        const key = String(grant.name || "").trim().toLowerCase();
        if (!key) continue;
        const writeup = classFeatureWriteup(cls.system?.description, grant.name)
          || featureSummaryHtml(grant.name, cls.name, grant.level)
          || `<p>Granted by ${cls.name} at class level ${grant.level}.</p>`;
        if (!ownedFeatures.has(key)) {
          ownedFeatures.add(key);
          creates.push({
            name: grant.name,
            type: "feature",
            img: "icons/svg/book.svg",
            system: {
              description: writeup,
              source: cls.name,
              featureType: "class",
              classSource: cls.name,
            },
          });
        } else {
          const existing = actor.items.find((item) => item.type === "feature" && String(item.name || "").trim().toLowerCase() === key);
          const current = String(existing?._source?.system?.description ?? existing?.system?.description ?? "");
          if (existing && /^<p>Granted by /i.test(current) && writeup && writeup !== current) {
            updates.push({ _id: existing.id, "system.description": writeup });
          }
        }
        const attack = classFeatureAttackItem(cls.name, level, grant.name, cls.system);
        if (!attack) continue;
        const existing = ownedAttacks.find((item) => String(item.name || "").trim().toLowerCase() === key);
        if (!existing) {
          creates.push(attack);
          ownedAttacks.push(attack);
        } else if (String(existing.system?.damageFormula || "") !== attack.system.damageFormula) {
          updates.push({ _id: existing.id, "system.damageFormula": attack.system.damageFormula });
        }
      }
    }

    const autoClasses = classes.filter((cls) => cls.system?.spellcasting?.knowsAllSpells === true);
    if (autoClasses.length) {
      const spells = await loadSpellDocuments();
      const ownedSpells = new Set(
        actor.items.filter((item) => item.type === "spell").map((item) => String(item.name || "").trim().toLowerCase())
      );
      for (const cls of autoClasses) {
        const level = Math.max(0, Math.floor(Number(cls.system?.level) || 0));
        const maxLevel = maxSpellLevelForClass(cls.system, level);
        if (maxLevel < 0) continue;
        for (const spell of spells) {
          const spellLevel = resolveSpellLevelForClass(spell, cls);
          if (spellLevel === null || spellLevel > maxLevel) continue;
          const key = String(spell.name || "").trim().toLowerCase();
          if (!key || ownedSpells.has(key)) continue;
          const doc = spell.uuid && typeof fromUuid === "function" ? await fromUuid(spell.uuid) : null;
          const data = doc?.toObject ? doc.toObject() : null;
          if (!data) continue;
          data.system = data.system || {};
          data.system.spellLevel = spellLevel;
          data.system.casterClass = cls.name;
          ownedSpells.add(key);
          creates.push(data);
        }
      }
    }

    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    if (creates.length) await actor.createEmbeddedDocuments("Item", creates);
    await actor.setFlag("cts-dnd-35", SYNC_FLAG, stamp);
    return creates.length > 0 || updates.length > 0;
  } finally {
    syncingActors.delete(actor.id);
  }
}
