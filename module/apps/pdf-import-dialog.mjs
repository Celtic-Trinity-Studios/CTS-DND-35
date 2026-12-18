/**
 * CTS 3.5e SRD — MythWeaver PDF Character Importer Dialog
 *
 * Parses a MythWeaver 3.5e character sheet PDF (browser Print -> Save as PDF),
 * previews the extracted data and compendium matches, and populates either a
 * brand-new character actor or an existing one.
 */

import { CTSDND35 } from "../helpers/config.mjs";
import { getCompendiumItemIndex } from "../helpers/compendium-packs.mjs";
import {
  buildActorImportPlan,
  computeCombatDeltas,
  extractPdfPagesFromBuffer,
  minXpForLevel,
  parseMythWeaverPdfPages,
} from "../helpers/mythweaver-pdf-parser.mjs";
import { loadPdfJs } from "../helpers/pdfjs-loader.mjs";
import { getSpellcastingProgression } from "../helpers/progression-rules.mjs";
import { actorForPersist } from "../utils/persist-actor.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _normKey(str) {
  return String(str ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

function _textToHtml(str) {
  const cleaned = String(str ?? "").trim();
  if (!cleaned) return "";
  return cleaned
    .split(/\n{2,}/)
    .map((p) => `<p>${_escapeHtml(p.trim())}</p>`)
    .join("");
}

function _formatSigned(n) {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Number(n);
  return v >= 0 ? `+${v}` : `${v}`;
}

function _canCreateActor() {
  try {
    if (typeof Actor?.canUserCreate === "function") return Boolean(Actor.canUserCreate(game.user));
  } catch {
    /* ignore */
  }
  return Boolean(game.user?.isGM);
}

function _slugifyFilename(name) {
  const slug = String(name ?? "character")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return slug || "character";
}

/**
 * Convert an extracted pdf.js portrait image object into a browser Blob (WebP preferred, PNG fallback)
 * and a preview object URL.
 * @param {object|null} portrait
 * @returns {Promise<{ blob: Blob, ext: string, previewUrl: string, width: number, height: number }|null>}
 */
async function _portraitToBlob(portrait) {
  if (!portrait) return null;
  const srcW = Number(portrait.width) || 0;
  const srcH = Number(portrait.height) || 0;
  if (srcW < 1 || srcH < 1) return null;

  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  if (portrait.bitmap) {
    ctx.drawImage(portrait.bitmap, 0, 0, outW, outH);
  } else if (portrait.data) {
    const raw = portrait.data;
    const tmp = document.createElement("canvas");
    tmp.width = srcW;
    tmp.height = srcH;
    const tctx = tmp.getContext("2d");
    if (!tctx) return null;
    const imgData = tctx.createImageData(srcW, srcH);
    const dst = imgData.data;
    const pixels = srcW * srcH;

    if (raw.length >= pixels * 4) {
      // RGBA_32BPP
      dst.set(raw.subarray(0, pixels * 4));
    } else if (raw.length >= pixels * 3) {
      // RGB_24BPP
      for (let s = 0, d = 0; d < pixels * 4; s += 3, d += 4) {
        dst[d] = raw[s];
        dst[d + 1] = raw[s + 1];
        dst[d + 2] = raw[s + 2];
        dst[d + 3] = 255;
      }
    } else {
      // GRAYSCALE_1BPP (packed 8 pixels per byte, MSB first)
      for (let p = 0; p < pixels; p++) {
        const byte = raw[p >> 3] || 0;
        const bit = (byte >> (7 - (p & 7))) & 1;
        const v = bit ? 255 : 0;
        const d = p * 4;
        dst[d] = v;
        dst[d + 1] = v;
        dst[d + 2] = v;
        dst[d + 3] = 255;
      }
    }
    tctx.putImageData(imgData, 0, 0);
    ctx.drawImage(tmp, 0, 0, outW, outH);
  } else {
    return null;
  }

  const toBlob = (type, quality) =>
    new Promise((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), type, quality);
      } catch {
        resolve(null);
      }
    });

  let blob = await toBlob("image/webp", 0.9);
  let ext = "webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await toBlob("image/png");
    ext = "png";
  }
  if (!blob) return null;

  return {
    blob,
    ext,
    previewUrl: URL.createObjectURL(blob),
    width: outW,
    height: outH,
  };
}

async function _uploadPortraitBlob(portraitAsset, characterName) {
  const FilePickerImpl = foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  if (!FilePickerImpl || typeof FilePickerImpl.upload !== "function") {
    throw new Error("FilePicker upload API is unavailable.");
  }
  const worldId = game.world?.id;
  const folderParts = worldId ? ["worlds", worldId, "assets", "portraits"] : ["assets", "portraits"];
  let current = "";
  for (const part of folderParts) {
    current = current ? `${current}/${part}` : part;
    try {
      await FilePickerImpl.createDirectory("data", current);
    } catch {
      /* directory likely already exists */
    }
  }
  const slug = _slugifyFilename(characterName);
  const stamp = Date.now().toString(36);
  const filename = `${slug}-${stamp}.${portraitAsset.ext}`;
  const mime = portraitAsset.ext === "webp" ? "image/webp" : "image/png";
  const file = new File([portraitAsset.blob], filename, { type: mime });
  const response = await FilePickerImpl.upload("data", current, file, {}, { notify: false });
  return response?.path || `${current}/${filename}`;
}

/**
 * Look up a name in world items first, then in compendium index results.
 * Returns `{ uuid, sourceLabel, worldItem }` or `null`.
 */
function _matchItemByName(name, itemType, indexMap) {
  const key = _normKey(name);
  if (!key) return null;

  // Check world items first
  for (const item of game.items ?? []) {
    if (item.type !== itemType) continue;
    if (_normKey(item.name) === key) {
      return { uuid: item.uuid, sourceLabel: "World", worldItem: item };
    }
  }

  const exact = indexMap.get(key);
  if (exact) {
    return {
      uuid: exact.uuid,
      sourceLabel: exact.pack?.metadata?.label || exact.pack?.collection || "Compendium",
      worldItem: null,
    };
  }

  // Fallback: match without parenthetical suffix (e.g. "Weapon Focus (Longsword)")
  const stripped = key.replace(/\s*\([^)]*\)\s*$/, "").trim();
  if (stripped && stripped !== key) {
    const baseMatch = indexMap.get(stripped);
    if (baseMatch) {
      return {
        uuid: baseMatch.uuid,
        sourceLabel: baseMatch.pack?.metadata?.label || baseMatch.pack?.collection || "Compendium",
        worldItem: null,
        keepParsedName: true,
      };
    }
  }

  return null;
}

async function _buildIndexMap(itemType, preferredIds) {
  const entries = await getCompendiumItemIndex(game.packs, { itemType, preferredIds });
  const map = new Map();
  for (const rec of entries) {
    const k = _normKey(rec.entry?.name);
    if (k && !map.has(k)) map.set(k, rec);
  }
  return map;
}

export class PdfImportDialog extends BaseApplication {
  static _instance = null;

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-pdf-import-dialog",
      classes: ["cts-dnd-35", "cts-pdf-import-app"],
      template: "systems/cts-dnd-35/templates/apps/pdf-import-dialog.hbs",
      title: game.i18n?.localize?.("CTSDND35.PdfImport.Title") || "Import Character from PDF",
      width: 600,
      height: "auto",
      resizable: true,
    });
  }

  /**
   * Open (or focus) the PDF import dialog.
   * @param {object} [options]
   * @param {Actor|null} [options.actor]  Optional existing character actor to update.
   */
  static open({ actor = null } = {}) {
    const canCreate = _canCreateActor();
    const targetActor = actor && actor.type === "character" && (actor.isOwner || game.user?.isGM)
      ? actor
      : null;

    if (!targetActor && !canCreate) {
      const owned = (game.actors ?? []).some((a) => a.type === "character" && a.isOwner);
      if (!owned) {
        ui.notifications?.warn(
          game.i18n?.localize?.("CTSDND35.PdfImport.NoPermission") ||
            "You do not have permission to create or edit a character actor."
        );
        return null;
      }
    }

    if (PdfImportDialog._instance) {
      const inst = PdfImportDialog._instance;
      if (targetActor) {
        inst.state.targetActorId = targetActor.id;
      }
      inst.render(true, { focus: true });
      return inst;
    }

    const inst = new PdfImportDialog({ actor: targetActor });
    PdfImportDialog._instance = inst;
    inst.render(true);
    return inst;
  }

  constructor({ actor = null } = {}, options = {}) {
    super(options);
    const defaultTarget = actor ? actor.id : (_canCreateActor() ? "__new__" : "");
    this.state = {
      targetActorId: defaultTarget,
      fileName: "",
      loading: false,
      importing: false,
      error: "",
      parsed: null,
      portrait: null,
      matches: {
        classes: new Map(),
        feats: new Map(),
        flaws: new Map(),
        spells: new Map(),
        equipment: new Map(),
      },
      opts: {
        importStats: true,
        importPortrait: true,
        importSkills: true,
        importClasses: true,
        importFeats: true,
        importFeatures: true,
        importSpells: true,
        importEquipment: true,
        setMinXp: true,
        syncCombatDeltas: true,
        replaceExisting: true,
      },
    };
  }

  _clearPortrait() {
    if (this.state.portrait?.previewUrl) {
      try {
        URL.revokeObjectURL(this.state.portrait.previewUrl);
      } catch {
        /* ignore */
      }
    }
    this.state.portrait = null;
  }

  async close(options) {
    this._clearPortrait();
    if (PdfImportDialog._instance === this) {
      PdfImportDialog._instance = null;
    }
    return super.close(options);
  }

  getData() {
    const canCreate = _canCreateActor();
    const editableActors = (game.actors ?? [])
      .filter((a) => a.type === "character" && (a.isOwner || game.user?.isGM))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
      .map((a) => ({
        id: a.id,
        name: a.name,
        level: Number(a.system?.details?.level?.value) || 0,
        selected: a.id === this.state.targetActorId,
      }));

    if (!this.state.targetActorId && !canCreate && editableActors.length) {
      this.state.targetActorId = editableActors[0].id;
      editableActors[0].selected = true;
    }

    const isNewTarget = this.state.targetActorId === "__new__";
    const parsed = this.state.parsed;
    let preview = null;

    if (parsed) {
      const sizeLabel = CTSDND35.sizes[parsed.size] || parsed.size || "Medium";
      const classes = (parsed.classes || []).map((c) => {
        const m = this.state.matches.classes.get(_normKey(c.name));
        return {
          name: c.name,
          level: c.level ?? "?",
          matched: Boolean(m),
          sourceLabel: m?.sourceLabel || "Custom",
        };
      });
      const abilities = Object.keys(CTSDND35.abilities).map((key) => ({
        key,
        abbr: CTSDND35.abilityAbbreviations[key],
        value: parsed.abilities?.[key]?.value ?? 10,
        mod: _formatSigned(parsed.abilities?.[key]?.mod ?? 0),
      }));
      const trainedSkills = (parsed.skills || [])
        .filter((s) => s.ranks > 0)
        .map((s) => ({
          name: s.name,
          ranks: s.ranks,
          total: _formatSigned(s.total),
          classSkill: s.classSkill,
          mapped: Boolean(s.key),
        }));
      const feats = (parsed.feats || []).map((f) => {
        const m = this.state.matches.feats.get(_normKey(f.name));
        return {
          name: f.name,
          matched: Boolean(m),
          sourceLabel: m?.sourceLabel || "Custom",
        };
      });
      const classFeatures = (parsed.classFeatures || []).map((f) => ({
        name: f.name,
        count: f.count > 1 ? f.count : 0,
      }));
      const racialFeatures = (parsed.racialFeatures || []).map((f) => ({
        name: f.name,
      }));
      const sensesList = [];
      if (parsed.senses?.darkvision) sensesList.push(`Darkvision ${parsed.senses.darkvision} ft.`);
      if (parsed.senses?.lowLightVision) sensesList.push("Low-Light Vision");
      if (parsed.senses?.blindsense) sensesList.push(`Blindsense ${parsed.senses.blindsense} ft.`);
      if (parsed.senses?.blindsight) sensesList.push(`Blindsight ${parsed.senses.blindsight} ft.`);
      if (parsed.senses?.tremorsense) sensesList.push(`Tremorsense ${parsed.senses.tremorsense} ft.`);
      if (parsed.senses?.scent) sensesList.push("Scent");

      preview = {
        name: parsed.name,
        portraitUrl: this.state.portrait?.previewUrl || "",
        hasPortrait: Boolean(this.state.portrait),
        race: parsed.race || "—",
        sizeLabel,
        totalLevel: parsed.totalLevel,
        minXp: minXpForLevel(parsed.totalLevel).toLocaleString(),
        classes,
        speedLand: parsed.speed?.land ?? 30,
        hpText: parsed.hp?.max != null ? `${parsed.hp.value ?? parsed.hp.max} / ${parsed.hp.max}` : "—",
        acNormal: parsed.ac?.normal ?? "—",
        acTouch: parsed.ac?.touch ?? "—",
        acFlat: parsed.ac?.flatFooted ?? "—",
        initiative: _formatSigned(parsed.initiative),
        fort: _formatSigned(parsed.saves?.fort),
        ref: _formatSigned(parsed.saves?.ref),
        will: _formatSigned(parsed.saves?.will),
        bab: parsed.attackRoutine?.babText || _formatSigned(parsed.attackRoutine?.bab),
        grapple: _formatSigned(parsed.grapple),
        abilities,
        trainedSkills,
        classSkillCount: (parsed.skills || []).filter((s) => s.classSkill).length,
        totalSkillCount: (parsed.skills || []).length,
        feats,
        flawsCount: (parsed.flaws || []).length,
        classFeatures,
        racialFeatures,
        spellsCount: (parsed.spells || []).length,
        equipmentCount: (parsed.equipment || []).length,
        sensesText: sensesList.join(", "),
        languages: parsed.languages || "",
        favoredClass: parsed.favoredClass || "",
        warnings: parsed.warnings || [],
      };
    }

    return {
      canCreate,
      editableActors,
      isNewTarget,
      targetActorId: this.state.targetActorId,
      fileName: this.state.fileName,
      loading: this.state.loading,
      importing: this.state.importing,
      error: this.state.error,
      preview,
      opts: this.state.opts,
      canImport: Boolean(parsed && !this.state.loading && !this.state.importing && this.state.targetActorId),
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html[0] ?? html;

    const fileInput = root.querySelector('input[type="file"].cts-pdf-file-input');
    const dropzone = root.querySelector(".cts-pdf-dropzone");

    if (fileInput) {
      fileInput.addEventListener("change", (ev) => {
        const file = ev.target?.files?.[0];
        if (file) this._handleFile(file);
      });
    }

    if (dropzone) {
      dropzone.addEventListener("click", (ev) => {
        if (ev.target === fileInput) return;
        fileInput?.click();
      });
      dropzone.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        dropzone.classList.add("is-dragover");
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.classList.remove("is-dragover");
      });
      dropzone.addEventListener("drop", (ev) => {
        ev.preventDefault();
        dropzone.classList.remove("is-dragover");
        const file = ev.dataTransfer?.files?.[0];
        if (file) this._handleFile(file);
      });
    }

    const targetSelect = root.querySelector('select[name="targetActorId"]');
    if (targetSelect) {
      targetSelect.addEventListener("change", (ev) => {
        this.state.targetActorId = ev.target.value;
        this.render(false);
      });
    }

    for (const cb of root.querySelectorAll('input[type="checkbox"][data-opt]')) {
      cb.addEventListener("change", (ev) => {
        const key = ev.target.dataset.opt;
        if (key && Object.hasOwn(this.state.opts, key)) {
          this.state.opts[key] = Boolean(ev.target.checked);
        }
      });
    }

    const importBtn = root.querySelector(".cts-pdf-import-submit");
    if (importBtn) {
      importBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        this._executeImport();
      });
    }

    const cancelBtn = root.querySelector(".cts-pdf-import-cancel");
    if (cancelBtn) {
      cancelBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        this.close();
      });
    }
  }

  async _handleFile(file) {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      this.state.error = "Please select a valid PDF file (.pdf).";
      this.state.parsed = null;
      this.render(false);
      return;
    }

    this.state.fileName = file.name;
    this.state.loading = true;
    this.state.error = "";
    this.state.parsed = null;
    this._clearPortrait();
    this.render(false);

    try {
      const buffer = await file.arrayBuffer();
      const pdfjsLib = await loadPdfJs();
      const { pages, metadata, portrait } = await extractPdfPagesFromBuffer(buffer, pdfjsLib, {
        includePortrait: true,
      });
      const parsed = parseMythWeaverPdfPages(pages, metadata);
      if (portrait) {
        try {
          this.state.portrait = await _portraitToBlob(portrait);
        } catch (err) {
          console.warn("CTS 3.5e SRD | Could not decode PDF portrait image:", err);
        }
      }

      // Resolve compendium matches in parallel so the preview shows what matched
      const [classIdx, featIdx, spellIdx, equipIdx, weaponIdx, armorIdx] = await Promise.all([
        parsed.classes.length ? _buildIndexMap("class", ["cts-dnd-35.srd-classes"]) : new Map(),
        parsed.feats.length || parsed.flaws.length ? _buildIndexMap("feat", ["cts-dnd-35.srd-feats"]) : new Map(),
        parsed.spells.length ? _buildIndexMap("spell", ["cts-dnd-35.srd-spells", "cts-dnd-35.srd-powers"]) : new Map(),
        parsed.equipment.length ? _buildIndexMap("equipment", ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"]) : new Map(),
        parsed.equipment.length ? _buildIndexMap("weapon", ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"]) : new Map(),
        parsed.equipment.length ? _buildIndexMap("armor", ["cts-dnd-35.srd-equipment", "cts-dnd-35.srd-items"]) : new Map(),
      ]);

      const matches = {
        classes: new Map(),
        feats: new Map(),
        flaws: new Map(),
        spells: new Map(),
        equipment: new Map(),
      };

      for (const c of parsed.classes) {
        const m = _matchItemByName(c.name, "class", classIdx);
        if (m) matches.classes.set(_normKey(c.name), m);
      }
      for (const f of parsed.feats) {
        const m = _matchItemByName(f.name, "feat", featIdx);
        if (m) matches.feats.set(_normKey(f.name), m);
      }
      for (const f of parsed.flaws) {
        const m = _matchItemByName(f.name, "feat", featIdx);
        if (m) matches.flaws.set(_normKey(f.name), m);
      }
      for (const sp of parsed.spells) {
        const m = _matchItemByName(sp.name, "spell", spellIdx);
        if (m) matches.spells.set(_normKey(sp.name), m);
      }
      for (const eq of parsed.equipment) {
        const m =
          _matchItemByName(eq.name, "weapon", weaponIdx) ||
          _matchItemByName(eq.name, "armor", armorIdx) ||
          _matchItemByName(eq.name, "equipment", equipIdx);
        if (m) matches.equipment.set(_normKey(eq.name), m);
      }

      this.state.parsed = parsed;
      this.state.matches = matches;
    } catch (err) {
      console.error("CTS 3.5e SRD | PDF import parse error:", err);
      this.state.error = err?.message || "Failed to read the PDF file.";
      this.state.parsed = null;
    } finally {
      this.state.loading = false;
      this.render(false);
    }
  }

  async _executeImport() {
    const parsed = this.state.parsed;
    if (!parsed || this.state.importing) return;

    this.state.importing = true;
    this.state.error = "";
    this.render(false);

    try {
      const opts = this.state.opts;
      const isNew = this.state.targetActorId === "__new__";
      let actor = null;

      if (isNew) {
        if (!_canCreateActor()) {
          throw new Error("You do not have permission to create a new actor.");
        }
        actor = await Actor.create({
          name: parsed.name || "Imported Character",
          type: "character",
        });
      } else {
        const found = game.actors?.get(this.state.targetActorId);
        if (!found) throw new Error("Selected target actor no longer exists.");
        actor = actorForPersist(found) ?? found;
        if (!actor.isOwner && !game.user?.isGM) {
          throw new Error("You do not have permission to edit the selected actor.");
        }
      }

      // Optionally clear existing classes / feats / features when overwriting an existing actor
      if (!isNew && opts.replaceExisting) {
        const typesToRemove = new Set();
        if (opts.importClasses) typesToRemove.add("class");
        if (opts.importFeats) typesToRemove.add("feat");
        if (opts.importFeatures) typesToRemove.add("feature");
        const idsToDelete = actor.items
          .filter((i) => typesToRemove.has(i.type))
          .map((i) => i.id);
        if (idsToDelete.length) {
          await actor.deleteEmbeddedDocuments("Item", idsToDelete);
        }
      }

      // 1. Apply core actor fields & skills
      const { actorPatch } = buildActorImportPlan(parsed, {
        existingActor: actor,
        importStats: opts.importStats,
        importSkills: opts.importSkills,
        setMinXp: opts.setMinXp,
      });

      // 1b. Upload portrait image (if found and enabled)
      if (opts.importPortrait && this.state.portrait) {
        try {
          const uploadedPath = await _uploadPortraitBlob(this.state.portrait, parsed.name);
          if (uploadedPath) {
            actorPatch.img = uploadedPath;
            actorPatch["prototypeToken.texture.src"] = uploadedPath;
          }
        } catch (err) {
          console.warn("CTS 3.5e SRD | Failed to upload imported portrait:", err);
          ui.notifications?.warn(
            game.i18n?.localize?.("CTSDND35.PdfImport.PortraitUploadFailed") ||
              "Character imported, but uploading the portrait image failed (check file upload permissions)."
          );
        }
      }

      if (Object.keys(actorPatch).length) {
        await actor.update(actorPatch);
      }

      const itemsToCreate = [];
      const spellcastingClasses = foundry.utils.deepClone(actor.system?.spellcasting?.classes || {});
      let updatedSpellcasting = false;
      const summaryCounts = { classes: 0, feats: 0, features: 0, spells: 0, equipment: 0 };

      // 2. Classes
      if (opts.importClasses && parsed.classes.length) {
        const existingClasses = new Map(
          actor.items.filter((i) => i.type === "class").map((i) => [_normKey(i.name), i])
        );
        for (const cls of parsed.classes) {
          const level = Math.max(1, Math.floor(Number(cls.level) || 1));
          const existing = existingClasses.get(_normKey(cls.name));
          if (existing) {
            await existing.update({ "system.level": level });
            summaryCounts.classes += 1;
            continue;
          }
          const match = this.state.matches.classes.get(_normKey(cls.name));
          const doc = match ? (match.worldItem ?? (await fromUuid(match.uuid))) : null;
          let classData;
          if (doc) {
            classData = doc.toObject();
            delete classData._id;
            classData.system = classData.system || {};
            classData.system.level = level;
          } else {
            classData = {
              name: cls.name,
              type: "class",
              img: "icons/svg/mystery-man.svg",
              system: {
                level,
                hitDie: "d8",
                bab: "med",
                saves: { fort: "low", ref: "low", will: "low" },
                skillRanksPerLevel: 2,
                source: "MythWeaver Import",
              },
            };
          }
          itemsToCreate.push(classData);
          summaryCounts.classes += 1;

          if (classData.system?.spellcasting) {
            const gain = getSpellcastingProgression(classData.system, classData.name, level, actor.system?.spellcasting);
            if (gain) {
              spellcastingClasses[gain.key] = gain.data;
              updatedSpellcasting = true;
            }
          }
        }
      }

      // 3. Feats & Flaws
      if (opts.importFeats && (parsed.feats.length || parsed.flaws.length)) {
        const existingFeats = new Set(
          actor.items.filter((i) => i.type === "feat").map((i) => _normKey(i.name))
        );
        for (const feat of parsed.feats) {
          const k = _normKey(feat.name);
          if (existingFeats.has(k)) continue;
          existingFeats.add(k);
          const match = this.state.matches.feats.get(k);
          const doc = match ? (match.worldItem ?? (await fromUuid(match.uuid))) : null;
          if (doc) {
            const data = doc.toObject();
            delete data._id;
            if (match.keepParsedName) data.name = feat.name;
            itemsToCreate.push(data);
          } else {
            itemsToCreate.push({
              name: feat.name,
              type: "feat",
              img: "icons/svg/upgrade.svg",
              system: {
                featType: "general",
                description: _textToHtml(feat.description),
                source: "MythWeaver Import",
              },
            });
          }
          summaryCounts.feats += 1;
        }
        for (const flaw of parsed.flaws) {
          const k = _normKey(flaw.name);
          if (existingFeats.has(k)) continue;
          existingFeats.add(k);
          const match = this.state.matches.flaws.get(k);
          const doc = match ? (match.worldItem ?? (await fromUuid(match.uuid))) : null;
          if (doc) {
            const data = doc.toObject();
            delete data._id;
            itemsToCreate.push(data);
          } else {
            itemsToCreate.push({
              name: flaw.name,
              type: "feat",
              img: "icons/svg/downgrade.svg",
              system: {
                featType: "flaw",
                description: _textToHtml(flaw.description),
                source: "MythWeaver Import",
              },
            });
          }
          summaryCounts.feats += 1;
        }
      }

      // 4. Class Features & Racial Traits
      if (opts.importFeatures) {
        const existingFeatures = new Set(
          actor.items.filter((i) => i.type === "feature").map((i) => _normKey(i.name))
        );
        const primaryClass = parsed.classes[0]?.name || "Class";
        for (const cf of parsed.classFeatures || []) {
          const k = _normKey(cf.name);
          if (existingFeatures.has(k)) continue;
          existingFeatures.add(k);
          const countNote = cf.count > 1 ? `<p><em>Listed ${cf.count}× on imported sheet.</em></p>` : "";
          itemsToCreate.push({
            name: cf.name,
            type: "feature",
            img: "icons/svg/book.svg",
            system: {
              featureType: "class",
              classSource: primaryClass,
              source: primaryClass,
              description: `${countNote}${_textToHtml(cf.description)}`,
            },
          });
          summaryCounts.features += 1;
        }
        const raceSource = parsed.race || "Racial";
        for (const rf of parsed.racialFeatures || []) {
          const k = _normKey(rf.name);
          if (existingFeatures.has(k)) continue;
          existingFeatures.add(k);
          itemsToCreate.push({
            name: rf.name,
            type: "feature",
            img: "icons/svg/daze.svg",
            system: {
              featureType: "racial",
              classSource: raceSource,
              source: raceSource,
              description: _textToHtml(rf.description),
            },
          });
          summaryCounts.features += 1;
        }
      }

      // 5. Optional Spells
      if (opts.importSpells && parsed.spells.length) {
        const existingSpells = new Set(
          actor.items.filter((i) => i.type === "spell").map((i) => _normKey(i.name))
        );
        for (const sp of parsed.spells) {
          const k = _normKey(sp.name);
          if (existingSpells.has(k)) continue;
          existingSpells.add(k);
          const match = this.state.matches.spells.get(k);
          const doc = match ? (match.worldItem ?? (await fromUuid(match.uuid))) : null;
          if (doc) {
            const data = doc.toObject();
            delete data._id;
            itemsToCreate.push(data);
            summaryCounts.spells += 1;
          }
        }
      }

      // 6. Optional Equipment
      if (opts.importEquipment && parsed.equipment.length) {
        for (const eq of parsed.equipment) {
          const k = _normKey(eq.name);
          const match = this.state.matches.equipment.get(k);
          const doc = match ? (match.worldItem ?? (await fromUuid(match.uuid))) : null;
          if (doc) {
            const data = doc.toObject();
            delete data._id;
            itemsToCreate.push(data);
          } else {
            itemsToCreate.push({
              name: eq.name,
              type: "equipment",
              img: "icons/svg/item-bag.svg",
              system: {
                description: _textToHtml(eq.description),
                source: "MythWeaver Import",
              },
            });
          }
          summaryCounts.equipment += 1;
        }
      }

      if (itemsToCreate.length) {
        await actor.createEmbeddedDocuments("Item", itemsToCreate);
      }

      // 7. Post-item updates: spellcasting progression, HP re-assert (in case hooks touched it), optional combat deltas
      const postPatch = {};
      if (updatedSpellcasting) {
        postPatch["system.spellcasting.classes"] = spellcastingClasses;
      }
      if (opts.importStats && parsed.hp?.max != null) {
        postPatch["system.attributes.hp.max"] = parsed.hp.max;
        postPatch["system.attributes.hp.value"] = parsed.hp.value ?? parsed.hp.max;
      }
      if (opts.importStats && opts.syncCombatDeltas) {
        actor.prepareData?.();
        const deltas = computeCombatDeltas(parsed, actor.system);
        Object.assign(postPatch, deltas);
      }
      if (Object.keys(postPatch).length) {
        await actor.update(postPatch);
      }

      actor.sheet?.render(true);

      const parts = [];
      if (summaryCounts.classes) parts.push(`${summaryCounts.classes} class${summaryCounts.classes === 1 ? "" : "es"}`);
      if (summaryCounts.feats) parts.push(`${summaryCounts.feats} feat${summaryCounts.feats === 1 ? "" : "s"}`);
      if (summaryCounts.features) parts.push(`${summaryCounts.features} feature${summaryCounts.features === 1 ? "" : "s"}`);
      if (summaryCounts.spells) parts.push(`${summaryCounts.spells} spell${summaryCounts.spells === 1 ? "" : "s"}`);
      if (summaryCounts.equipment) parts.push(`${summaryCounts.equipment} item${summaryCounts.equipment === 1 ? "" : "s"}`);
      const detail = parts.length ? ` (${parts.join(", ")})` : "";
      ui.notifications?.info(`Imported ${actor.name} from PDF${detail}.`);

      this.close();
    } catch (err) {
      console.error("CTS 3.5e SRD | PDF import apply error:", err);
      this.state.error = err?.message || "Failed to import character.";
      this.state.importing = false;
      this.render(false);
    }
  }
}
