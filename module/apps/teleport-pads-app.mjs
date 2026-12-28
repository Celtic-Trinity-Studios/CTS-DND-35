/**
 * GM Manager window and Edit dialog for CTS 3.5e SRD Teleport Pads.
 */

import {
  getPadStatusColor,
  resolvePadDestination,
} from "../helpers/teleport-pads.mjs";
import {
  cancelTeleportPadPlacement,
  deleteTeleportPad,
  getPendingTeleportPair,
  getTeleportPads,
  jumpToTeleportPad,
  startPlaceTeleportPad,
  updateTeleportPad,
} from "../hooks/teleport-pads.mjs";

const TRIGGER_LABELS = Object.freeze({
  auto: "Step-on",
  click: "Click",
  both: "Auto / Click",
});

const STATUS_LABELS = Object.freeze({
  "cross-scene": "Linked to another scene",
  "same-scene": "Linked on this scene",
  unlinked: "Unlinked (no destination)",
  locked: "Locked",
});

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildPadOptionsHtml(targetSceneId, selectedPadId, excludeSceneId, excludePadId) {
  const scene = game.scenes?.get?.(targetSceneId);
  if (!scene) return `<option value="">— Select a scene first —</option>`;
  const pads = getTeleportPads(scene).filter(
    (p) => !(scene.id === excludeSceneId && p.id === excludePadId),
  );
  if (!pads.length) return `<option value="">— No pads on this scene —</option>`;
  return [
    `<option value="">— None (unlinked) —</option>`,
    ...pads.map((p) => {
      const sel = p.id === selectedPadId ? " selected" : "";
      return `<option value="${escapeHtml(p.id)}"${sel}>${escapeHtml(p.name)} (${p.gx}, ${p.gy})</option>`;
    }),
  ].join("");
}

/**
 * Open a DialogV2 form to edit a single teleport pad's settings and destination link.
 */
export async function openTeleportPadEditDialog(sceneId, padId) {
  if (!game.user?.isGM) return false;
  const scene = game.scenes?.get?.(sceneId);
  const pad = getTeleportPads(scene).find((p) => p.id === padId);
  if (!scene || !pad) return false;

  const DialogV2 = foundry?.applications?.api?.DialogV2;
  if (!DialogV2?.wait) return false;

  const scenes = Array.from(game.scenes ?? []).sort((a, b) => a.name.localeCompare(b.name));
  const sceneOptions = [
    `<option value="">— Unlinked —</option>`,
    ...scenes.map((s) => {
      const sel = s.id === pad.targetSceneId ? " selected" : "";
      const suffix = s.id === scene.id ? " (this scene)" : "";
      return `<option value="${escapeHtml(s.id)}"${sel}>${escapeHtml(s.name)}${suffix}</option>`;
    }),
  ].join("");

  const padOptions = buildPadOptionsHtml(pad.targetSceneId, pad.targetPadId, scene.id, pad.id);

  const content = `
    <div class="cts-tp-edit-form">
      <div class="cts-tp-edit-field">
        <label for="cts-tp-name">Pad Name</label>
        <input id="cts-tp-name" type="text" name="name" value="${escapeHtml(pad.name)}" />
      </div>

      <div class="cts-tp-edit-row">
        <div class="cts-tp-edit-field">
          <label for="cts-tp-dest-scene">Destination Scene</label>
          <select id="cts-tp-dest-scene" name="targetSceneId">${sceneOptions}</select>
        </div>
        <div class="cts-tp-edit-field">
          <label for="cts-tp-dest-pad">Destination Pad</label>
          <select id="cts-tp-dest-pad" name="targetPadId">${padOptions}</select>
        </div>
      </div>

      <div class="cts-tp-edit-row">
        <div class="cts-tp-edit-field">
          <label for="cts-tp-trigger">Activation</label>
          <select id="cts-tp-trigger" name="trigger">
            <option value="auto" ${pad.trigger === "auto" ? "selected" : ""}>Step-on (auto)</option>
            <option value="click" ${pad.trigger === "click" ? "selected" : ""}>Click pad</option>
            <option value="both" ${pad.trigger === "both" ? "selected" : ""}>Both (step-on &amp; click)</option>
          </select>
        </div>
        <div class="cts-tp-edit-field">
          <label for="cts-tp-color">Color (optional)</label>
          <input id="cts-tp-color" type="text" name="color" placeholder="auto" value="${escapeHtml(pad.color)}" />
        </div>
      </div>

      <div class="cts-tp-edit-row">
        <div class="cts-tp-edit-field">
          <label for="cts-tp-gw">Width (squares)</label>
          <input id="cts-tp-gw" type="number" name="gw" min="1" max="20" step="1" value="${pad.gw || pad.size || 1}" title="Linked pads of the same width and height keep the square you enter." />
        </div>
        <div class="cts-tp-edit-field">
          <label for="cts-tp-gh">Height (squares)</label>
          <input id="cts-tp-gh" type="number" name="gh" min="1" max="20" step="1" value="${pad.gh || pad.size || 1}" title="Linked pads of the same width and height keep the square you enter." />
        </div>
      </div>

      <div class="cts-tp-edit-checks">
        <label><input type="checkbox" name="linkBack" ${!pad.oneWay ? "checked" : ""} /> Link destination back</label>
        <label><input type="checkbox" name="oneWay" ${pad.oneWay ? "checked" : ""} /> One-way pad</label>
        <label><input type="checkbox" name="confirm" ${pad.confirm ? "checked" : ""} /> Ask to confirm</label>
        <label><input type="checkbox" name="pullUsers" ${pad.pullUsers ? "checked" : ""} /> Pull player to scene</label>
        <label><input type="checkbox" name="snap" ${pad.snap ? "checked" : ""} /> Snap token to grid</label>
        <label><input type="checkbox" name="locked" ${pad.locked ? "checked" : ""} /> Locked</label>
        <label><input type="checkbox" name="hidden" ${pad.hidden ? "checked" : ""} /> Hidden from players</label>
      </div>
      <p class="cts-tp-edit-hint">Linked pads with the same width and height keep the square you enter. Different sizes arrive at the destination center.</p>
    </div>
  `;

  const result = await DialogV2.wait({
    window: { title: `Edit Teleport Pad — ${scene.name}` },
    position: { width: 460 },
    content,
    render: (_event, dialog) => {
      const root = dialog?.element;
      const sceneSelect = root?.querySelector?.('select[name="targetSceneId"]');
      const padSelect = root?.querySelector?.('select[name="targetPadId"]');
      if (sceneSelect && padSelect) {
        sceneSelect.addEventListener("change", () => {
          padSelect.innerHTML = buildPadOptionsHtml(sceneSelect.value, "", scene.id, pad.id);
        });
      }
    },
    buttons: [
      {
        action: "save",
        label: "Save",
        icon: "fa-solid fa-check",
        default: true,
        callback: (_event, button, dialog) => {
          const root = dialog?.element ?? button?.form;
          const val = (sel) => root?.querySelector?.(sel)?.value ?? "";
          const chk = (sel) => Boolean(root?.querySelector?.(sel)?.checked);
          const oneWay = chk('input[name="oneWay"]');
          return {
            patch: {
              name: val('input[name="name"]'),
              targetSceneId: val('select[name="targetSceneId"]'),
              targetPadId: val('select[name="targetPadId"]'),
              trigger: val('select[name="trigger"]'),
              gw: Number(val('input[name="gw"]')) || 1,
              gh: Number(val('input[name="gh"]')) || 1,
              color: val('input[name="color"]'),
              oneWay,
              confirm: chk('input[name="confirm"]'),
              pullUsers: chk('input[name="pullUsers"]'),
              snap: chk('input[name="snap"]'),
              locked: chk('input[name="locked"]'),
              hidden: chk('input[name="hidden"]'),
            },
            linkBack: !oneWay && chk('input[name="linkBack"]'),
          };
        },
      },
      {
        action: "cancel",
        label: "Cancel",
        icon: "fa-solid fa-xmark",
        callback: () => null,
      },
    ],
    rejectClose: false,
  });

  if (!result?.patch) return false;
  await updateTeleportPad(scene, pad.id, result.patch, { linkBack: result.linkBack });
  return true;
}

const BaseApplication = foundry?.appv1?.api?.Application ?? globalThis.Application;

export class TeleportPadsApp extends BaseApplication {
  static _instance = null;

  constructor(options = {}) {
    super(options);
    this._query = "";
    this._hookId = null;
  }

  static open() {
    if (!game.user?.isGM) {
      ui.notifications?.warn("Only the GM can manage teleport pads.");
      return null;
    }
    if (!this._instance) {
      this._instance = new this();
    }
    this._instance.render(true, { focus: true });
    return this._instance;
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-dnd-35-teleport-pads",
      title: "CTS 3.5e SRD — Teleport Pads",
      classes: ["cts-dnd-35", "cts-tp-app"],
      template: "systems/cts-dnd-35/templates/apps/teleport-pads-app.hbs",
      width: 640,
      height: 520,
      resizable: true,
    });
  }

  getData() {
    const currentSceneId = canvas?.scene?.id || "";
    const pendingPair = getPendingTeleportPair();
    const q = this._query.trim().toLowerCase();

    const scenes = Array.from(game.scenes ?? []).sort((a, b) => {
      if (a.id === currentSceneId) return -1;
      if (b.id === currentSceneId) return 1;
      return a.name.localeCompare(b.name);
    });

    const groups = [];
    for (const scene of scenes) {
      const pads = getTeleportPads(scene);
      if (!pads.length) continue;

      const rows = [];
      for (const pad of pads) {
        const dest = resolvePadDestination(pad, game.scenes, getTeleportPads);
        const destLabel = dest
          ? (dest.scene.id === scene.id ? dest.pad.name : `${dest.scene.name}: ${dest.pad.name}`)
          : "";
        if (q) {
          const hay = `${scene.name} ${pad.name} ${destLabel}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        const statusInfo = getPadStatusColor(pad, scene.id);
        rows.push({
          ...pad,
          sizeLabel: `${pad.gw || pad.size || 1}×${pad.gh || pad.size || 1}`,
          triggerLabel: TRIGGER_LABELS[pad.trigger] || "Step-on",
          statusColor: statusInfo.css,
          statusLabel: STATUS_LABELS[statusInfo.status] || "",
          hasDest: Boolean(dest),
          destLabel,
          isPending: Boolean(pendingPair && pendingPair.sceneId === scene.id && pendingPair.padId === pad.id),
        });
      }

      if (rows.length) {
        groups.push({
          sceneId: scene.id,
          sceneName: scene.name,
          isCurrent: scene.id === currentSceneId,
          pads: rows,
        });
      }
    }

    return {
      query: this._query,
      pendingPair,
      groups,
    };
  }

  render(force = false, options = {}) {
    if (this._hookId === null) {
      this._hookId = Hooks.on("ctsTeleportPadsChanged", () => {
        if (this.rendered) this.render(false);
      });
    }
    return super.render(force, options);
  }

  async close(options = {}) {
    if (this._hookId !== null) {
      Hooks.off("ctsTeleportPadsChanged", this._hookId);
      this._hookId = null;
    }
    return super.close(options);
  }

  activateListeners(html) {
    super.activateListeners(html);
    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root) return;

    root.querySelector('[data-action="place-pair"]')?.addEventListener("click", (ev) => {
      ev.preventDefault();
      startPlaceTeleportPad({ mode: "pair" });
    });

    root.querySelector('[data-action="place-single"]')?.addEventListener("click", (ev) => {
      ev.preventDefault();
      startPlaceTeleportPad({ mode: "single" });
    });

    root.querySelector('[data-action="cancel-pair"]')?.addEventListener("click", (ev) => {
      ev.preventDefault();
      cancelTeleportPadPlacement();
    });

    const searchInput = root.querySelector(".cts-tp-search");
    if (searchInput) {
      if (this._restoreSearchFocus) {
        this._restoreSearchFocus = false;
        searchInput.focus();
        const len = searchInput.value.length;
        searchInput.setSelectionRange?.(len, len);
      }
      searchInput.addEventListener("input", (ev) => {
        this._query = ev.target.value;
        this._restoreSearchFocus = true;
        this.render(false);
      });
    }

    root.querySelectorAll(".cts-tp-row").forEach((row) => {
      const sceneId = row.dataset.sceneId;
      const padId = row.dataset.padId;
      if (!sceneId || !padId) return;

      row.querySelector('[data-action="pair-from"]')?.addEventListener("click", (ev) => {
        ev.preventDefault();
        startPlaceTeleportPad({ mode: "pair", fromPad: { sceneId, padId } });
      });

      row.querySelector('[data-action="jump"]')?.addEventListener("click", (ev) => {
        ev.preventDefault();
        jumpToTeleportPad(sceneId, padId);
      });

      row.querySelector('[data-action="edit"]')?.addEventListener("click", (ev) => {
        ev.preventDefault();
        openTeleportPadEditDialog(sceneId, padId);
      });

      row.querySelector('[data-action="toggle-lock"]')?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const scene = game.scenes?.get?.(sceneId);
        const pad = getTeleportPads(scene).find((p) => p.id === padId);
        if (scene && pad) await updateTeleportPad(scene, padId, { locked: !pad.locked });
      });

      row.querySelector('[data-action="toggle-hide"]')?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const scene = game.scenes?.get?.(sceneId);
        const pad = getTeleportPads(scene).find((p) => p.id === padId);
        if (scene && pad) await updateTeleportPad(scene, padId, { hidden: !pad.hidden });
      });

      row.querySelector('[data-action="delete"]')?.addEventListener("click", async (ev) => {
        ev.preventDefault();
        const scene = game.scenes?.get?.(sceneId);
        if (scene) await deleteTeleportPad(scene, padId);
      });
    });
  }
}
