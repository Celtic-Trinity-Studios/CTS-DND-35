/**
 * Prompt for a Craft / Perform / Profession specialty name.
 */

import { CTSDND35 } from "./config.mjs";
import {
  SPECIALTY_SUGGESTIONS,
  isSpecialtyParentKey,
  normalizeSpecialtyName,
} from "./skill-specialties.mjs";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * @param {string} parentKey
 * @returns {Promise<string|null>}
 */
export async function promptSkillSpecialty(parentKey) {
  if (!isSpecialtyParentKey(parentKey)) return null;
  const parent = CTSDND35.skills[parentKey];
  const suggestions = SPECIALTY_SUGGESTIONS[parentKey] || [];
  const listId = `cts-skill-specialty-${parentKey}`;
  const options = suggestions.map((name) => `<option value="${escapeHtml(name)}"></option>`).join("");
  const kind = parentKey === "klo" ? "region" : "specialty";
  const content = `
    <div class="cts-skill-specialty-form">
      <p>Add a ${escapeHtml(parent.label)} ${kind}. Each ${kind} is a separate skill with its own ranks.</p>
      <div class="form-group">
        <label for="${listId}-input">${escapeHtml(parent.label)} ${kind}</label>
        <input id="${listId}-input" type="text" name="specialty" list="${listId}" placeholder="e.g. ${escapeHtml(suggestions[0] || "Alchemy")}" autofocus />
        <datalist id="${listId}">${options}</datalist>
      </div>
    </div>
  `;

  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait === "function") {
    const result = await DialogV2.wait({
      window: { title: parentKey === "klo" ? `Add ${parent.label} Region` : `Add ${parent.label} Specialty` },
      position: { width: 420 },
      content,
      buttons: [
        {
          action: "add",
          label: "Add",
          icon: "fa-solid fa-plus",
          default: true,
          callback: (_event, button, dialog) => {
            const root = dialog?.element ?? button?.form;
            return normalizeSpecialtyName(root?.querySelector?.('input[name="specialty"]')?.value);
          },
        },
        { action: "cancel", label: "Cancel" },
      ],
    });
    if (!result || result === "cancel") return null;
    return normalizeSpecialtyName(result) || null;
  }

  const typed = globalThis.prompt?.(`Add ${parent.label} specialty`);
  return normalizeSpecialtyName(typed) || null;
}
