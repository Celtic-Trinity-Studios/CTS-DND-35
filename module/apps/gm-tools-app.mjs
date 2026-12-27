/**
 * GM tools: statblock import, treasure, encounters, crafting, formulas, companions, SRD extras.
 */

import { parseStatblock } from "../helpers/statblock-parse.mjs";
import { generateTreasure } from "../helpers/treasure-generate.mjs";
import { encounterElFromCrs, pickEncounterMonsters } from "../helpers/encounter-generate.mjs";
import { craftQuote } from "../helpers/crafting-rules.mjs";
import { evaluateFormula, formulaContextFromActor } from "../helpers/formula-eval.mjs";
import { SRD_FAMILIARS, companionActorData, familiarHp } from "../helpers/companion-rules.mjs";
import { createSrdMountFor, createSrdVehicle, seedSrdMountsAndVehicles } from "../helpers/mount-vehicle-actions.mjs";
import { SRD_MOUNTS, SRD_VEHICLES } from "../helpers/srd-mounts-vehicles.mjs";
import {
  ARMOR_ENHANCEMENTS,
  SPECIAL_MATERIALS,
  WEAPON_ENHANCEMENTS,
} from "../helpers/enhancements-materials.mjs";
import {
  COMMON_BUFFS,
  CONDITION_JOURNAL,
  RULES_JOURNAL,
  SPELL_SCHOOLS,
  commonBuffData,
  enhancementItemData,
  materialItemData,
  schoolFeatureData,
} from "../helpers/srd-extras.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

async function seedWorldExtras() {
  if (!game.user?.isGM) {
    ui.notifications?.warn("Only a GM can add SRD extras.");
    return;
  }
  const existingItems = new Set((game.items ?? []).map((item) => `${item.type}:${item.name}`));
  const toCreate = [];
  for (const school of SPELL_SCHOOLS) {
    const data = schoolFeatureData(school);
    if (!existingItems.has(`${data.type}:${data.name}`)) toCreate.push(data);
  }
  for (const buff of COMMON_BUFFS) {
    const data = commonBuffData(buff);
    if (!existingItems.has(`${data.type}:${data.name}`)) toCreate.push(data);
  }
  for (const [key, material] of Object.entries(SPECIAL_MATERIALS)) {
    const data = materialItemData(key, material);
    if (!existingItems.has(`${data.type}:${data.name}`)) toCreate.push(data);
  }
  for (const entry of WEAPON_ENHANCEMENTS) {
    const data = enhancementItemData(entry, "weapon");
    if (!existingItems.has(`${data.type}:${data.name}`)) toCreate.push(data);
  }
  for (const entry of ARMOR_ENHANCEMENTS) {
    const data = enhancementItemData(entry, "armor");
    if (!existingItems.has(`${data.type}:${data.name}`)) toCreate.push(data);
  }
  if (toCreate.length) await Item.createDocuments(toCreate);

  const journals = [
    { name: "CTS Conditions", content: CONDITION_JOURNAL },
    { name: "CTS 3.5e Table Reference", content: RULES_JOURNAL },
  ];
  for (const journal of journals) {
    if ([...(game.journal ?? [])].some((entry) => entry.name === journal.name)) continue;
    await JournalEntry.create({
      name: journal.name,
      pages: [{ name: journal.name, type: "text", text: { content: journal.content, format: 1 } }],
    });
  }

  if (![...(game.actors ?? [])].some((actor) => actor.type === "trap" && actor.name === "Basic Arrow Trap")) {
    await Actor.create({
      name: "Basic Arrow Trap",
      type: "trap",
      system: {
        details: { cr: "1", trap: { kind: "mechanical", searchDc: 20, disableDc: 20, attackBonus: 10, damage: "1d6", reset: "manual" } },
        attributes: { hp: { value: 1, max: 1 } },
      },
    });
  }
  if (![...(game.actors ?? [])].some((actor) => actor.type === "object" && actor.name === "Wooden Door")) {
    await Actor.create({
      name: "Wooden Door",
      type: "object",
      system: {
        details: { object: { hardness: 5, breakDc: 18 } },
        attributes: { hp: { value: 10, max: 10 } },
      },
    });
  }
  ui.notifications?.info("SRD extras are in this world.");
}

export class GmToolsApp extends BaseApplication {
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-gm-tools",
      classes: ["cts-dnd-35", "gm-tools-app"],
      template: "systems/cts-dnd-35/templates/apps/gm-tools-app.hbs",
      title: "CTS GM Tools",
      width: 640,
      height: 720,
      resizable: true,
    });
  }

  static _instance = null;

  static open() {
    if (!game.user?.isGM) {
      ui.notifications?.warn("GM Tools are for the GM.");
      return null;
    }
    if (!this._instance) this._instance = new GmToolsApp();
    this._instance.render(true);
    return this._instance;
  }

  getData() {
    return { familiars: SRD_FAMILIARS, mounts: SRD_MOUNTS, vehicles: SRD_VEHICLES };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;
    root.querySelectorAll(".cts-gm-tools-tabs button").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.tab;
        root.querySelectorAll(".cts-gm-tools-tabs button").forEach((other) => other.classList.toggle("active", other === btn));
        root.querySelectorAll("[data-pane]").forEach((pane) => {
          pane.hidden = pane.dataset.pane !== tab;
        });
      });
    });
    root.querySelector("[data-action='import-statblock']")?.addEventListener("click", async () => {
      const text = root.querySelector("[name='statblock']")?.value || "";
      const parsed = parseStatblock(text);
      await Actor.create(parsed);
      ui.notifications?.info(`Created ${parsed.name}.`);
    });
    root.querySelector("[data-action='roll-treasure']")?.addEventListener("click", () => {
      const el = root.querySelector("[name='treasureEl']")?.value;
      const result = generateTreasure(el);
      root.querySelector("[data-output='treasure']").textContent = result.summary;
    });
    root.querySelector("[data-action='roll-encounter']")?.addEventListener("click", async () => {
      const el = Number(root.querySelector("[name='encounterEl']")?.value) || 1;
      const pack = game.packs.get("cts-dnd-35.srd-monsters");
      const index = pack ? await pack.getIndex({ fields: ["system.details.cr"] }) : [];
      const monsters = [...index].map((row) => ({ name: row.name, cr: row.system?.details?.cr, id: row._id }));
      const picks = pickEncounterMonsters(monsters, el);
      const encounterEl = encounterElFromCrs(picks.map((row) => row.cr));
      root.querySelector("[data-output='encounter']").textContent = picks.length
        ? `EL ${encounterEl}: ${picks.map((row) => `${row.name} (CR ${row.cr || "?"})`).join(", ")}`
        : "No monsters with CR were found in the bestiary.";
    });
    root.querySelector("[data-action='quote-craft']")?.addEventListener("click", () => {
      const quote = craftQuote({
        kind: root.querySelector("[name='craftKind']")?.value,
        spellLevel: root.querySelector("[name='spellLevel']")?.value,
        casterLevel: root.querySelector("[name='casterLevel']")?.value,
        enhancement: root.querySelector("[name='enhancement']")?.value,
        marketPriceGp: root.querySelector("[name='marketPrice']")?.value,
      });
      root.querySelector("[data-output='craft']").textContent = quote.summary;
    });
    root.querySelector("[data-action='eval-formula']")?.addEventListener("click", () => {
      const formula = root.querySelector("[name='formula']")?.value;
      const actor = canvas.tokens?.controlled?.[0]?.actor || game.user?.character;
      const result = evaluateFormula(formula, formulaContextFromActor(actor));
      root.querySelector("[data-output='formula']").textContent = result.ok
        ? `${formula} = ${result.value}`
        : result.error;
    });
    root.querySelector("[data-action='create-familiar']")?.addEventListener("click", async () => {
      const master = canvas.tokens?.controlled?.[0]?.actor || game.user?.character;
      if (!master) {
        ui.notifications?.warn("Select the master's token first.");
        return;
      }
      const key = root.querySelector("[name='familiar']")?.value;
      const familiar = SRD_FAMILIARS.find((row) => row.key === key) || SRD_FAMILIARS[0];
      const hp = familiarHp(master.system?.attributes?.hp?.max);
      await Actor.create(companionActorData({ name: `${master.name}'s ${familiar.name}`, masterUuid: master.uuid, kind: "familiar", hp }));
      ui.notifications?.info(`${familiar.name} created. ${familiar.benefit}.`);
    });
    root.querySelector("[data-action='create-summon']")?.addEventListener("click", async () => {
      const master = canvas.tokens?.controlled?.[0]?.actor || game.user?.character;
      await Actor.create(companionActorData({
        name: master ? `${master.name}'s summon` : "Summoned creature",
        masterUuid: master?.uuid || "",
        kind: "summon",
        hp: 5,
      }));
    });
    root.querySelector("[data-action='seed-extras']")?.addEventListener("click", () => seedWorldExtras());
    root.querySelector("[data-action='seed-mounts']")?.addEventListener("click", () => seedSrdMountsAndVehicles());
    root.querySelector("[data-action='create-mount']")?.addEventListener("click", async () => {
      const rider = canvas.tokens?.controlled?.[0]?.actor || game.user?.character;
      const name = root.querySelector("[name='srdMount']")?.value;
      const mount = await createSrdMountFor(rider, name);
      ui.notifications?.info(`${mount?.name || "Mount"} created.`);
    });
    root.querySelector("[data-action='create-vehicle']")?.addEventListener("click", async () => {
      const name = root.querySelector("[name='srdVehicle']")?.value;
      const vehicle = await createSrdVehicle(name);
      ui.notifications?.info(`${vehicle?.name || "Vehicle"} created.`);
    });
  }
}

export { seedWorldExtras };
