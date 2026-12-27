/**
 * Tome of Battle maneuver and stance helpers.
 * The system does not ship those writeups; pickers read imported features.
 */

import {
  getCompendiumItemChoiceDocs,
} from "./compendium-packs.mjs";
import { mergeChoiceListsWithWorld } from "./spell-list.mjs";
import { specialClassKind } from "./special-classes.mjs";

export const MARTIAL_DISCIPLINES = Object.freeze([
  "Desert Wind",
  "Devoted Spirit",
  "Diamond Mind",
  "Iron Heart",
  "Setting Sun",
  "Shadow Hand",
  "Stone Dragon",
  "Tiger Claw",
  "White Raven",
]);

const DISCIPLINE_ALIASES = Object.freeze({
  "desert wind": "Desert Wind",
  deswnd: "Desert Wind",
  "devoted spirit": "Devoted Spirit",
  devspi: "Devoted Spirit",
  "diamond mind": "Diamond Mind",
  diamnd: "Diamond Mind",
  "iron heart": "Iron Heart",
  irnhrt: "Iron Heart",
  "setting sun": "Setting Sun",
  setsun: "Setting Sun",
  "shadow hand": "Shadow Hand",
  shahnd: "Shadow Hand",
  "stone dragon": "Stone Dragon",
  stodra: "Stone Dragon",
  "tiger claw": "Tiger Claw",
  tgrclw: "Tiger Claw",
  "white raven": "White Raven",
  whtrvn: "White Raven",
});

const CLASS_DISCIPLINES = Object.freeze({
  crusader: Object.freeze(["Devoted Spirit", "Stone Dragon", "White Raven"]),
  swordsage: Object.freeze(["Desert Wind", "Diamond Mind", "Setting Sun", "Shadow Hand", "Stone Dragon", "Tiger Claw"]),
  warblade: Object.freeze(["Diamond Mind", "Iron Heart", "Stone Dragon", "Tiger Claw", "White Raven"]),
});

/** [maneuvers known, maneuvers readied, stances known] by class level. */
const MARTIAL_PROGRESSION = Object.freeze({
  crusader: Object.freeze([
    null,
    [5, 3, 1], [6, 4, 2], [6, 4, 2], [7, 4, 2], [7, 4, 2],
    [8, 5, 3], [8, 5, 3], [9, 5, 3], [9, 5, 3], [10, 6, 4],
    [10, 6, 4], [11, 6, 4], [11, 6, 4], [12, 7, 5], [12, 7, 5],
    [13, 7, 5], [13, 7, 5], [14, 8, 6], [14, 8, 6], [15, 8, 6],
  ]),
  swordsage: Object.freeze([
    null,
    [6, 4, 1], [7, 4, 2], [8, 5, 2], [9, 5, 2], [10, 6, 3],
    [11, 6, 3], [12, 6, 3], [13, 7, 4], [14, 7, 4], [15, 8, 4],
    [16, 8, 5], [17, 8, 5], [18, 9, 5], [19, 9, 6], [20, 10, 6],
    [21, 10, 6], [22, 10, 7], [23, 11, 7], [24, 11, 7], [25, 12, 8],
  ]),
  warblade: Object.freeze([
    null,
    [3, 3, 1], [4, 3, 1], [5, 3, 1], [5, 4, 2], [6, 4, 2],
    [6, 4, 2], [7, 4, 2], [7, 5, 3], [8, 5, 3], [8, 5, 3],
    [9, 5, 3], [9, 6, 4], [10, 6, 4], [10, 6, 4], [11, 6, 4],
    [11, 7, 5], [12, 7, 5], [12, 7, 5], [13, 7, 5], [13, 8, 6],
  ]),
});

export const MARTIAL_FEATURE_INDEX_FIELDS = Object.freeze([
  "system.source",
  "system.classSource",
  "system.featureType",
  "system.description",
]);

const MANEUVER_HEADER = /(?:<strong>)?\s*([A-Za-z][A-Za-z' ]+?)\s+(\d)\s*(?:<\/strong>)?\s*\((Stance|Strike|Boost|Counter)\)/i;
const CLASS_FEATURE_NAME = /\b(recovery|initiator level|discipline focus|weapon aptitude|battle (clarity|ardor|cunning|skill|mastery)|quick to act|steely resolve|furious counterstrike|indomitable soul|zealous surge|uncanny dodge|sense magic|insightful strike|dual boost)\b/i;

function clampLevel(level) {
  const n = Math.floor(Number(level) || 0);
  if (n < 1) return 0;
  return Math.min(20, n);
}

function descriptionText(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return "";
  return String(value.value ?? value.content ?? value.html ?? value.text ?? "");
}

export function normalizeMartialDiscipline(value) {
  const key = String(value || "").trim().toLowerCase().replace(/[_-]+/g, " ");
  return DISCIPLINE_ALIASES[key] || "";
}

export function martialDisciplinesForClass(kindOrName) {
  const kind = CLASS_DISCIPLINES[kindOrName] ? kindOrName : specialClassKind(kindOrName);
  return CLASS_DISCIPLINES[kind] ? [...CLASS_DISCIPLINES[kind]] : [];
}

export function maxMartialManeuverLevel(initiatorLevel) {
  const n = clampLevel(initiatorLevel);
  if (!n) return 0;
  return Math.min(9, Math.ceil(n / 2));
}

export function martialAdeptProgression(kindOrName, level) {
  const kind = MARTIAL_PROGRESSION[kindOrName] ? kindOrName : specialClassKind(kindOrName);
  const row = MARTIAL_PROGRESSION[kind]?.[clampLevel(level)];
  if (!row) return { kind, level: clampLevel(level), known: 0, readied: 0, stances: 0, maxLevel: 0 };
  return {
    kind,
    level: clampLevel(level),
    known: row[0],
    readied: row[1],
    stances: row[2],
    maxLevel: maxMartialManeuverLevel(level),
  };
}

export function looksLikeMartialFeatureIndex(doc) {
  const source = String(doc?.system?.source || doc?.source || "").toLowerCase();
  const classSource = doc?.system?.classSource || doc?.classSource || "";
  const featureType = String(doc?.system?.featureType || doc?.featureType || "").trim().toLowerCase();
  if (featureType === "maneuver" || featureType === "stance") return true;
  if (normalizeMartialDiscipline(classSource)) return true;
  return source.includes("tome of battle") || source.includes("tome of battle:") || /\btob\b/.test(source);
}

export function parseMartialManeuver(doc) {
  if (!doc) return null;
  const name = String(doc.name || "").trim();
  if (!name || CLASS_FEATURE_NAME.test(name)) return null;
  const system = doc.system || {};
  const featureType = String(system.featureType || doc.featureType || "").trim().toLowerCase();
  if (["class", "domain", "racial", "deity", "invocation", "soulmeld"].includes(featureType)) return null;
  const description = descriptionText(system.description ?? doc.description);
  const source = String(system.source || doc.source || "");
  const header = description.match(MANEUVER_HEADER);
  const discipline = normalizeMartialDiscipline(header?.[1])
    || normalizeMartialDiscipline(system.classSource || doc.classSource);
  const type = String(header?.[3] || "").toLowerCase();
  const stance = featureType === "stance" || type === "stance" || /\bstance\b/i.test(name);
  const level = Math.max(0, Math.floor(Number(header?.[2] || system.spellLevel || doc.spellLevel) || 0));
  const initiation = /initiation action/i.test(description);
  const tome = /tome of battle|\btob\b/i.test(source);
  if (!discipline) return null;
  if (!header && !initiation && !tome && featureType !== "maneuver" && featureType !== "stance") return null;
  if (!header && !initiation && featureType !== "maneuver" && featureType !== "stance" && !stance) return null;
  return {
    uuid: doc.uuid || "",
    name,
    discipline,
    level: level || 1,
    stance,
    type: stance ? "stance" : (type || "maneuver"),
    source,
    description,
    img: doc.img || "icons/svg/aura.svg",
  };
}

export function martialManeuverChoiceData(doc) {
  const parsed = parseMartialManeuver(doc);
  if (!parsed) return null;
  return {
    ...parsed,
    uuid: doc.uuid || parsed.uuid,
    available: true,
    unavailableReason: "",
  };
}

export function maneuverAllowedForAdept(choice, kindOrName, classLevel, { allowAnyDiscipline = false } = {}) {
  if (!choice) return { ok: false, reason: "Not a maneuver or stance." };
  const kind = MARTIAL_PROGRESSION[kindOrName] ? kindOrName : specialClassKind(kindOrName);
  const progression = martialAdeptProgression(kind, classLevel);
  if (!progression.kind) return { ok: false, reason: "This class does not learn martial maneuvers." };
  const disciplines = martialDisciplinesForClass(kind);
  if (!allowAnyDiscipline && !disciplines.includes(choice.discipline)) {
    return { ok: false, reason: `${choice.discipline} is not a ${kind} discipline.` };
  }
  if (choice.level > progression.maxLevel) {
    return { ok: false, reason: `Requires initiator level ${choice.level * 2 - 1}.` };
  }
  return { ok: true, reason: "" };
}

export function martialManeuverItemData(doc, parsed = parseMartialManeuver(doc)) {
  const data = typeof doc?.toObject === "function" ? doc.toObject() : {
    name: doc?.name,
    type: "feature",
    img: doc?.img || "icons/svg/aura.svg",
    system: { ...(doc?.system || {}) },
  };
  data.type = "feature";
  data.system = data.system || {};
  data.system.featureType = parsed?.stance ? "stance" : "maneuver";
  if (parsed?.discipline && !data.system.classSource) data.system.classSource = parsed.discipline;
  if (parsed?.level && !data.system.spellLevel) data.system.spellLevel = parsed.level;
  return data;
}

export function splitMartialPicks(choices = []) {
  const maneuvers = [];
  const stances = [];
  for (const choice of choices) {
    if (!choice) continue;
    if (choice.stance) stances.push(choice);
    else maneuvers.push(choice);
  }
  return { maneuvers, stances };
}

export function defaultReadiedManeuverNames(kindOrName, level, knownNames = []) {
  const progression = martialAdeptProgression(kindOrName, level);
  return (knownNames || []).slice(0, Math.max(0, progression.readied));
}

export function storedSpecialClass(actor, kind) {
  const source = actor?._source?.system?.specialClasses?.[kind];
  if (source && typeof source === "object") return source;
  const prepared = actor?.system?.specialClasses?.[kind];
  if (prepared && typeof prepared === "object" && !Array.isArray(prepared)) return prepared;
  return {};
}

export function ownedMartialManeuverNames(actor) {
  const names = [];
  for (const item of actor?.items || []) {
    if (item?.type !== "feature" && item?.type !== "spell") continue;
    const parsed = parseMartialManeuver(item);
    if (parsed) names.push(parsed.name);
  }
  return names;
}

export async function loadMartialManeuverChoices() {
  if (typeof game === "undefined" || !game?.packs) return [];
  const indexDocs = await getCompendiumItemChoiceDocs(game.packs, {
    itemType: "feature",
    fields: [...MARTIAL_FEATURE_INDEX_FIELDS],
  });
  const worldDocs = Array.from(game.items ?? []).filter((doc) => doc?.type === "feature");
  const merged = mergeChoiceListsWithWorld(indexDocs, worldDocs);
  const choices = [];
  const seen = new Set();
  for (const doc of merged) {
    let parsed = martialManeuverChoiceData(doc);
    if (!parsed && looksLikeMartialFeatureIndex(doc) && doc.uuid && typeof fromUuid === "function") {
      try {
        const full = await fromUuid(doc.uuid);
        parsed = martialManeuverChoiceData(full);
      } catch {
        parsed = null;
      }
    }
    if (!parsed?.uuid && doc.uuid) parsed = parsed ? { ...parsed, uuid: doc.uuid } : null;
    if (!parsed) continue;
    const key = parsed.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    choices.push(parsed);
  }
  choices.sort((a, b) => a.level - b.level || a.discipline.localeCompare(b.discipline) || a.name.localeCompare(b.name));
  return choices;
}

export async function addMartialManeuversToActor(actor, choices, { kind, level } = {}) {
  if (!actor || !choices?.length) return [];
  const existing = new Set(
    Array.from(actor.items || [])
      .filter((item) => item.type === "feature" || item.type === "spell")
      .map((item) => String(item.name || "").trim().toLowerCase())
  );
  const created = [];
  const known = [];
  const stances = [];
  for (const choice of choices) {
    const key = String(choice?.name || "").trim().toLowerCase();
    if (!key || existing.has(key)) {
      if (choice?.stance) stances.push(choice.name);
      else if (choice?.name) known.push(choice.name);
      continue;
    }
    let doc = null;
    if (choice.uuid && typeof fromUuid === "function") {
      try { doc = await fromUuid(choice.uuid); } catch { doc = null; }
    }
    const data = martialManeuverItemData(doc || choice, choice);
    created.push(data);
    existing.add(key);
    if (choice.stance) stances.push(choice.name);
    else known.push(choice.name);
  }
  if (created.length) await actor.createEmbeddedDocuments("Item", created);
  if (kind) {
    const stored = storedSpecialClass(actor, kind);
    const maneuversKnown = uniqueNames([...(stored.maneuversKnown || []), ...known]);
    const stancesKnown = uniqueNames([...(stored.stancesKnown || []), ...stances]);
    const maneuversReadied = uniqueNames([
      ...(stored.maneuversReadied || []),
      ...defaultReadiedManeuverNames(kind, level, maneuversKnown),
    ]).slice(0, martialAdeptProgression(kind, level).readied || maneuversKnown.length);
    await actor.update({
      [`system.specialClasses.${kind}.maneuversKnown`]: maneuversKnown,
      [`system.specialClasses.${kind}.stancesKnown`]: stancesKnown,
      [`system.specialClasses.${kind}.maneuversReadied`]: maneuversReadied,
    });
  }
  return created;
}

function uniqueNames(names) {
  const seen = new Set();
  const out = [];
  for (const name of names || []) {
    const key = String(name || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(String(name).trim());
  }
  return out;
}

export function combinedMartialProgression(adeptRows = []) {
  const disciplines = new Set();
  let known = 0;
  let readied = 0;
  let stances = 0;
  let maxLevel = 0;
  for (const row of adeptRows || []) {
    const progression = martialAdeptProgression(row.kind || row.name, row.level);
    known += progression.known;
    readied += progression.readied;
    stances += progression.stances;
    maxLevel = Math.max(maxLevel, progression.maxLevel);
    for (const discipline of martialDisciplinesForClass(progression.kind)) disciplines.add(discipline);
  }
  return {
    known,
    readied,
    stances,
    maxLevel,
    disciplines: [...disciplines],
  };
}

export function annotateManeuverChoices(choices, {
  adeptRows = [],
  ownedNames = [],
  selectedUuids = [],
  search = "",
  disciplineFilter = "all",
  levelFilter = "all",
  gmOverride = false,
} = {}) {
  const progression = combinedMartialProgression(adeptRows);
  const owned = new Set((ownedNames || []).map((name) => String(name || "").trim().toLowerCase()).filter(Boolean));
  const selected = new Set(selectedUuids || []);
  const query = String(search || "").trim().toLowerCase();
  const discipline = String(disciplineFilter || "all");
  const level = String(levelFilter || "all");
  const selectedChoices = (choices || []).filter((choice) => selected.has(choice.uuid));
  const selectedSplit = splitMartialPicks(selectedChoices);
  const ownedManeuvers = (ownedNames || []).filter((name) => {
    const hit = (choices || []).find((choice) => choice.name.toLowerCase() === String(name).toLowerCase());
    return hit ? !hit.stance : !/\bstance\b/i.test(name);
  }).length;
  const ownedStances = (ownedNames || []).length - ownedManeuvers;

  const annotated = (choices || []).map((choice) => {
    let available = true;
    let reason = "";
    if (owned.has(choice.name.toLowerCase())) {
      available = false;
      reason = "Already known.";
    } else {
      const allowed = (adeptRows || []).some((row) => maneuverAllowedForAdept(choice, row.kind || row.name, row.level, {
        allowAnyDiscipline: gmOverride,
      }).ok);
      if (!allowed && !gmOverride) {
        available = false;
        const first = adeptRows[0];
        reason = first
          ? maneuverAllowedForAdept(choice, first.kind || first.name, first.level).reason
          : "No martial adept class is selected.";
      }
    }
    if (available && !selected.has(choice.uuid) && !gmOverride) {
      if (choice.stance && ownedStances + selectedSplit.stances.length >= progression.stances) {
        available = false;
        reason = `This class knows ${progression.stances} stance(s).`;
      } else if (!choice.stance && ownedManeuvers + selectedSplit.maneuvers.length >= progression.known) {
        available = false;
        reason = `This class knows ${progression.known} maneuver(s).`;
      }
    }
    return { ...choice, available, unavailableReason: reason, selected: selected.has(choice.uuid) };
  });

  const visible = annotated.filter((choice) => {
    if (query && !`${choice.name} ${choice.discipline}`.toLowerCase().includes(query)) return false;
    if (discipline !== "all" && choice.discipline !== discipline) return false;
    if (level !== "all" && String(choice.level) !== String(level)) return false;
    return true;
  });

  return {
    progression,
    availableManeuvers: visible,
    selectedManeuvers: selectedChoices,
    maneuverPickCount: selectedSplit.maneuvers.length,
    stancePickCount: selectedSplit.stances.length,
    maneuverPickCap: Math.max(0, progression.known - ownedManeuvers),
    stancePickCap: Math.max(0, progression.stances - ownedStances),
    maneuverMaxLevel: progression.maxLevel,
    maneuverDisciplineOptions: progression.disciplines,
    maneuverLevelOptions: Array.from({ length: progression.maxLevel }, (_, i) => String(i + 1)),
    maneuverEmpty: !(choices || []).length,
  };
}
