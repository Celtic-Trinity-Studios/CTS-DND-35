/**
 * Feats that need a school, skill, or weapon when they are taken.
 * The chosen value is stored on system.selection and in the feat name.
 */

import { CTSDND35 } from "./config.mjs";
import { characterSkillCatalog } from "./imported-skills.mjs";
import { listSkillSpecialties, SPECIALTY_SUGGESTIONS, formatSpecialtyLabel } from "./skill-specialties.mjs";
import { SRD_WEAPON_CATALOG } from "./srd-weapon-catalog.mjs";

const SCHOOLS = Object.freeze(
  Object.values(CTSDND35.spellSchools || {}).filter((label) => String(label).toLowerCase() !== "universal"),
);

const FEAT_CHOICE_SPECS = Object.freeze([
  { match: /^spell focus$/i, kind: "school", repeatable: true, prompt: "Choose a school of magic." },
  { match: /^greater spell focus$/i, kind: "school", repeatable: true, prior: /^spell focus$/i, prompt: "Choose a school you already have Spell Focus in." },
  { match: /^epic spell focus$/i, kind: "school", repeatable: true, prior: /^greater spell focus$/i, prompt: "Choose a school you already have Greater Spell Focus in." },
  { match: /^skill focus$/i, kind: "skill", repeatable: true, prompt: "Choose a skill." },
  { match: /^epic skill focus$/i, kind: "skill", repeatable: true, prompt: "Choose a skill." },
  { match: /^weapon focus$/i, kind: "weapon", repeatable: true, prompt: "Choose a weapon." },
  { match: /^greater weapon focus$/i, kind: "weapon", repeatable: true, prior: /^weapon focus$/i, prompt: "Choose a weapon you already have Weapon Focus in." },
  { match: /^epic weapon focus$/i, kind: "weapon", repeatable: true, prior: /^weapon focus$/i, prompt: "Choose a weapon you already have Weapon Focus in." },
  { match: /^weapon specialization$/i, kind: "weapon", repeatable: true, prior: /^weapon focus$/i, prompt: "Choose a weapon you already have Weapon Focus in." },
  { match: /^greater weapon specialization$/i, kind: "weapon", repeatable: true, prior: /^weapon specialization$/i, prompt: "Choose a weapon you already have Weapon Specialization in." },
  { match: /^epic weapon specialization$/i, kind: "weapon", repeatable: true, prior: /^weapon specialization$/i, prompt: "Choose a weapon you already have Weapon Specialization in." },
  { match: /^improved critical$/i, kind: "weapon", repeatable: true, prompt: "Choose a weapon." },
  { match: /^overwhelming critical$/i, kind: "weapon", repeatable: true, prior: /^improved critical$/i, prompt: "Choose a weapon you already have Improved Critical in." },
  { match: /^devastating critical$/i, kind: "weapon", repeatable: true, prior: /^overwhelming critical$/i, prompt: "Choose a weapon you already have Overwhelming Critical in." },
  { match: /^exotic weapon proficiency$/i, kind: "weapon", repeatable: true, prompt: "Choose an exotic weapon." },
]);

const promptedActors = new Set();
let promptQueue = Promise.resolve();

export function baseFeatName(name) {
  return String(name || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

export function featSearchKey(text) {
  return String(text || "").toLowerCase().replace(/[\s\p{Dash_Punctuation}]+/gu, " ").trim();
}

export function parenFeatChoice(name) {
  const match = String(name || "").match(/\(([^)]+)\)\s*$/);
  return match ? match[1].trim() : "";
}

export function featChoiceValue(feat) {
  const selected = String(feat?.system?.selection || feat?.selection || "").trim();
  return selected || parenFeatChoice(feat?.name);
}

export function featChoiceSpec(name) {
  const base = baseFeatName(name);
  return FEAT_CHOICE_SPECS.find((spec) => spec.match.test(base)) || null;
}

export function isRepeatableChoiceFeat(name) {
  return featChoiceSpec(name)?.repeatable === true;
}

function isFeatChoiceItem(item) {
  if (!item) return false;
  if (!item.type || item.type === "feat") return true;
  return item.type === "feature" && Boolean(featChoiceSpec(item.name));
}

export function featNeedsChoice(feat) {
  if (!isFeatChoiceItem(feat)) return false;
  if (!featChoiceSpec(feat.name)) return false;
  return !featChoiceValue(feat);
}

export function featDisplayName(name, choice) {
  const base = baseFeatName(name) || String(name || "").trim();
  const picked = String(choice || "").trim();
  return picked ? `${base} (${picked})` : base;
}

function normalizeChoice(value) {
  return String(value || "").trim().toLowerCase();
}

function titleCaseWeapon(key) {
  return String(key || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function spellSchoolChoices() {
  return [...SCHOOLS];
}

export function skillFocusChoices(actorSkills = {}) {
  const labels = [];
  const seen = new Set();
  const add = (label) => {
    const text = String(label || "").trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key) || key === "speak language") return;
    seen.add(key);
    labels.push(text);
  };
  for (const def of Object.values(characterSkillCatalog(actorSkills))) add(def?.label);
  for (const spec of listSkillSpecialties(actorSkills)) add(spec.label);
  for (const [parent, suggestions] of Object.entries(SPECIALTY_SUGGESTIONS)) {
    const parentLabel = CTSDND35.skills?.[parent]?.label;
    for (const specialty of suggestions || []) add(formatSpecialtyLabel(parentLabel, specialty));
  }
  return labels.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function weaponFocusChoices(actorItems = []) {
  const labels = [];
  const seen = new Set();
  const add = (label) => {
    const text = String(label || "").trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) return;
    seen.add(key);
    labels.push(text);
  };
  add("Unarmed Strike");
  add("Grapple");
  add("Ray");
  for (const key of Object.keys(SRD_WEAPON_CATALOG)) add(titleCaseWeapon(key));
  for (const item of actorItems || []) {
    if (item?.type === "weapon" || item?.type === "attack") add(item.name);
  }
  return labels.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function itemsOf(source) {
  if (!source) return [];
  if (Array.isArray(source)) return source;
  if (source.items) return [...source.items];
  return [];
}

export function recordedFeatChoices(items, featPattern) {
  const out = [];
  const seen = new Set();
  for (const item of itemsOf(items)) {
    if (!isFeatChoiceItem(item)) continue;
    if (!featPattern.test(baseFeatName(item?.name))) continue;
    const choice = featChoiceValue(item);
    const key = normalizeChoice(choice);
    if (!choice || seen.has(key)) continue;
    seen.add(key);
    out.push(choice);
  }
  return out;
}

function choiceMatches(option, taken) {
  const left = normalizeChoice(option);
  const right = normalizeChoice(taken);
  return Boolean(left && right && (left === right || left.includes(right) || right.includes(left)));
}

export function featChoiceOptions({ feat, actor = null, items = null, pending = [] } = {}) {
  const spec = featChoiceSpec(feat?.name || feat);
  if (!spec) return [];
  const owned = [...itemsOf(items || actor), ...itemsOf(pending)];
  let options = [];
  if (spec.kind === "school") options = spellSchoolChoices();
  else if (spec.kind === "skill") options = skillFocusChoices(actor?.system?.skills || {});
  else options = weaponFocusChoices(owned);

  if (/^exotic weapon proficiency$/i.test(baseFeatName(feat?.name || feat))) {
    options = options.filter((option) => {
      const key = String(option || "").trim().toLowerCase();
      if (SRD_WEAPON_CATALOG[key]?.weaponType === "exotic") return true;
      return owned.some((item) => (item?.type === "weapon" || item?.type === "attack")
        && String(item.name || "").trim().toLowerCase() === key
        && String(item.system?.weaponType || "").toLowerCase() === "exotic");
    });
  }

  if (spec.prior) {
    const prior = recordedFeatChoices(owned, spec.prior);
    const priorItems = owned.filter((item) => spec.prior.test(baseFeatName(item?.name)));
    if (prior.length) options = options.filter((option) => prior.some((choice) => choiceMatches(option, choice)));
    else if (!priorItems.length) return [];
  }

  const already = recordedFeatChoices(
    owned.filter((item) => item !== feat && (!feat?.id || item?.id !== feat.id)),
    new RegExp(`^${baseFeatName(feat?.name || feat).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
  );
  return options.filter((option) => !already.some((choice) => choiceMatches(option, choice)));
}

export function applyFeatChoiceToData(data, choice) {
  if (!data || typeof data !== "object") return data;
  const picked = String(choice || "").trim();
  if (!picked) return data;
  data.system = data.system && typeof data.system === "object" ? data.system : {};
  data.system.selection = picked;
  data.name = featDisplayName(data.name, picked);
  return data;
}

export function actorHasFeatChoice(actor, featName, choice = "") {
  const base = baseFeatName(featName).toLowerCase();
  const wanted = normalizeChoice(choice);
  return itemsOf(actor).some((item) => {
    if (!isFeatChoiceItem(item)) return false;
    if (baseFeatName(item.name).toLowerCase() !== base) return false;
    if (!wanted) return true;
    return choiceMatches(featChoiceValue(item) || item.name, wanted);
  });
}

function escapeHtml(value) {
  const text = String(value ?? "");
  if (globalThis.foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(text);
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function promptFeatChoice({ featName, options = [], current = "" } = {}) {
  const spec = featChoiceSpec(featName);
  const title = baseFeatName(featName) || "Feat";
  if (!options.length) {
    globalThis.ui?.notifications?.warn(`${title} has no remaining choices.`);
    return "";
  }
  const selected = options.includes(current) ? current : options[0];
  const optionHtml = options
    .map((option) => `<option value="${escapeHtml(option)}" ${option === selected ? "selected" : ""}>${escapeHtml(option)}</option>`)
    .join("");
  const content = `<p>${escapeHtml(spec?.prompt || "Choose an option.")}</p>
    <div class="form-group"><label>${escapeHtml(title)}</label>
    <select name="featChoice" style="width:100%;">${optionHtml}</select></div>`;

  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (DialogV2?.prompt) {
    return DialogV2.prompt({
      window: { title },
      content,
      ok: {
        label: "Choose",
        callback: (_event, button) => String(button.form?.elements?.featChoice?.value || "").trim(),
      },
      rejectClose: false,
    }).then((value) => String(value || "").trim()).catch(() => "");
  }

  const DialogCls = globalThis.foundry?.appv1?.api?.Dialog ?? globalThis.Dialog;
  if (!DialogCls) return selected;
  return new Promise((resolve) => {
    new DialogCls({
      title,
      content,
      buttons: {
        ok: {
          label: "Choose",
          callback: (html) => resolve(String(html.find("[name=featChoice]").val() || "").trim()),
        },
        cancel: { label: "Cancel", callback: () => resolve("") },
      },
      default: "ok",
      close: () => resolve(""),
    }).render(true);
  });
}

export async function chooseFeatOption({ feat, actor = null, items = null, pending = [] } = {}) {
  const options = featChoiceOptions({ feat, actor, items, pending });
  if (!options.length) {
    const title = baseFeatName(feat?.name || feat) || "Feat";
    globalThis.ui?.notifications?.warn(`${title} has no remaining choices.`);
    return "";
  }
  return promptFeatChoice({
    featName: feat?.name || feat,
    options,
    current: featChoiceValue(feat),
  });
}

async function writeFeatChoice(item, choice) {
  if (!item || !choice) return;
  const patch = {
    name: featDisplayName(item.name, choice),
    "system.selection": choice,
  };
  await item.update(patch);
}

async function promptOwnedFeatChoice(item) {
  if (!item?.isEmbedded || !featNeedsChoice(item)) return;
  const actor = item.actor;
  if (!actor?.isOwner) return;
  const choice = await chooseFeatOption({ feat: item, actor });
  if (choice) await writeFeatChoice(item, choice);
  else globalThis.ui?.notifications?.warn(`${baseFeatName(item.name)} still needs a choice. Open the feat and fill in Choice.`);
}

function enqueuePrompt(task) {
  promptQueue = promptQueue.then(task, task);
  return promptQueue;
}

export async function promptMissingFeatChoices(actor) {
  if (!actor?.isOwner) return;
  const missing = [...(actor.items || [])].filter((item) => featNeedsChoice(item));
  for (const item of missing) await promptOwnedFeatChoice(item);
}

export function registerFeatChoiceHooks() {
  const HooksRef = globalThis.Hooks;
  if (!HooksRef?.on) return;

  HooksRef.on("createItem", (item, _options, userId) => {
    if (globalThis.game?.user?.id !== userId) return;
    if (!item?.isEmbedded || !featNeedsChoice(item)) return;
    enqueuePrompt(() => promptOwnedFeatChoice(item));
  });

  HooksRef.on("renderActorSheet", (app) => {
    const actor = app?.actor;
    if (!actor?.isOwner || app?.isEditable === false) return;
    if (![...actor.items || []].some((item) => featNeedsChoice(item))) return;
    const key = actor.uuid || actor.id;
    if (!key || promptedActors.has(key)) return;
    promptedActors.add(key);
    enqueuePrompt(() => promptMissingFeatChoices(actor));
  });
}
