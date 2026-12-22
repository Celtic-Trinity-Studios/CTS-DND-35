/**
 * GM requirement override helpers.
 * Players stay bound by class, feat, and spell requirements.
 * A GM can turn override on to add unmet choices in the wizards and on the sheet.
 */

import { isDomainItem } from "./domains.mjs";
import {
  evaluateClassAvailability,
  evaluateFeatPrerequisites,
  getKnownFeatNames,
} from "./progression-rules.mjs";
import { resolveSpellLevelForClass } from "./spell-list.mjs";
import { CTSDND35 } from "./config.mjs";
import { characterSkillCatalog } from "./imported-skills.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";

export function canGmOverrideRequirements(user = globalThis.game?.user) {
  return Boolean(user?.isGM);
}

export function gmRequirementOverrideActive(state, user = globalThis.game?.user) {
  return canGmOverrideRequirements(user) && state?.gmOverrideRequirements === true;
}

export function allowUnmetRequirement(ok, overrideActive) {
  return Boolean(ok) || Boolean(overrideActive);
}

function actorAbilities(actor) {
  return Object.fromEntries(
    Object.entries(actor?.system?.abilities || {}).map(([key, ability]) => [
      key,
      { value: Number(ability?.effective ?? ability?.value) || 0 },
    ])
  );
}

function actorSpellClassDocs(actor) {
  const items = actor?.items;
  const list = items ? Array.from(items) : [];
  return list.filter((item) => item?.type === "class");
}

/**
 * Check whether an item meets this actor's usual requirements.
 * Gear and most features have no sheet-side requirement gate.
 * @param {Item|object} item
 * @param {Actor|object} actor
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function evaluateActorItemRequirements(item, actor, { allFeatNames } = {}) {
  const type = String(item?.type || "").trim().toLowerCase();
  if (!item || !actor) return { ok: true, reasons: [] };

  if (type === "class") {
    const check = evaluateClassAvailability({
      requirements: item.system?.requirements || {},
      actor,
      knownFeatNames: getKnownFeatNames(actor),
      ignoreAlignmentRestrictions: Boolean(getHouseRules()?.ignoreAlignmentRestrictions),
      skillCatalog: characterSkillCatalog(actor.system?.skills),
      totalLevel: actor.system?.details?.level?.value || 1,
      source: item.system?.source || "",
      classType: item.system?.classType || "",
    });
    return { ok: Boolean(check.ok), reasons: check.reasons || [] };
  }

  if (type === "feat") {
    const check = evaluateFeatPrerequisites({
      prereqText: item.system?.prerequisites || "",
      abilities: actorAbilities(actor),
      bab: actor.system?.attributes?.bab?.total || 0,
      totalLevel: actor.system?.details?.level?.value || 1,
      knownFeatNames: getKnownFeatNames(actor),
      allFeatNames,
      featName: item.name,
      featType: item.system?.featType || "General",
      actor,
      skillCatalog: characterSkillCatalog(actor.system?.skills),
    });
    return { ok: Boolean(check.ok), reasons: check.reasons || [] };
  }

  if (type === "spell") {
    const classDocs = actorSpellClassDocs(actor);
    if (!classDocs.length) {
      return { ok: false, reasons: ["No class on this character"] };
    }
    const listed = classDocs.some((classDoc) => resolveSpellLevelForClass(item, classDoc) !== null);
    if (!listed) return { ok: false, reasons: ["Not on this character's class spell lists"] };
    return { ok: true, reasons: [] };
  }

  if (type === "feature" && isDomainItem(item)) {
    return { ok: true, reasons: [] };
  }

  return { ok: true, reasons: [] };
}
