/**
 * CTS 3.5e SRD — 6x6 Ability Score Grid Window
 * Rolls 4d6 (reroll 1s and 2s; drop lowest; keep all 4 if three or more 6s appear)
 * into a 6x6 grid in order, lets the player select any row, column, or diagonal,
 * and assigns those 6 scores to STR/DEX/CON/INT/WIS/CHA.
 */

import {
  GRID_CELL_COUNT,
  GRID_LINES,
  GRID_ROLL_FORMULA,
  GRID_SIZE,
  activeGridDice,
  createEmptyGridState,
  dieNeedsAbilityReroll,
  getGridLine,
  getLineBonusTotal,
  getLineSum,
  getLineValues,
  gridHasUnrerolledLowFaces,
  rollGridCellDice,
  scoreGridRoll,
} from "../helpers/ability-grid.mjs";
import { CTSDND35 } from "../helpers/config.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _formatSigned(n) {
  const v = Math.trunc(Number(n) || 0);
  return v >= 0 ? `+${v}` : `${v}`;
}

export class AbilityGridApp extends BaseApplication {
  /**
   * @param {{ gridState?: object, raceAbilities?: object, actor?: Actor, onApply?: (result: { abilities: object, gridState: object }) => void }} opts
   */
  constructor({ gridState = null, raceAbilities = {}, actor = null, onApply = null } = {}, options = {}) {
    super(options);
    this.actor = actor;
    this.raceAbilities = raceAbilities || {};
    this.onApply = onApply;
    this.postToChat = true;
    this.lastRolledIndex = -1;
    this._rolling = false;

    const base = createEmptyGridState();
    if (gridState && Array.isArray(gridState.cells) && gridState.cells.length === GRID_CELL_COUNT) {
      this.gridState = {
        cells: gridState.cells.map((c) => (c ? { ...c, dice: [...(c.dice || [])] } : null)),
        selectedLineId: gridState.selectedLineId || null,
        assignments: { ...base.assignments, ...(gridState.assignments || {}) },
        applied: Boolean(gridState.applied),
      };
    } else {
      this.gridState = base;
    }
    this._staleLowFaces = gridHasUnrerolledLowFaces(this.gridState.cells);
    if (this._staleLowFaces) {
      this.gridState = createEmptyGridState();
      this.lastRolledIndex = -1;
    }
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-ability-grid-app",
      classes: ["cts-dnd-35", "cts-grid-app"],
      template: "systems/cts-dnd-35/templates/apps/ability-grid-app.hbs",
      title: "6×6 Ability Score Grid",
      width: 860,
      height: "auto",
      resizable: true,
    });
  }

  _nextEmptyIndex() {
    return this.gridState.cells.findIndex((c) => c === null);
  }

  _rolledCount() {
    let n = 0;
    for (const c of this.gridState.cells) if (c !== null) n++;
    return n;
  }

  async _rollDieFace() {
    const roll = new foundry.dice.Roll("1d6");
    await roll.evaluate();
    return Math.trunc(Number(roll.total) || 1);
  }

  async _rollOne4d6() {
    const roll = new foundry.dice.Roll(GRID_ROLL_FORMULA);
    await roll.evaluate();
    const term = roll.dice?.[0] ?? roll.terms?.find((t) => Array.isArray(t.results));
    let dice = Array.isArray(term?.values) ? term.values.map((d) => Math.trunc(Number(d) || 1)) : activeGridDice(term?.results);
    if (dice.length !== 4 || dice.some((d) => dieNeedsAbilityReroll(d))) {
      dice = await rollGridCellDice(() => this._rollDieFace());
    }
    return scoreGridRoll(dice);
  }

  async _rollNext() {
    if (this._rolling) return;
    const idx = this._nextEmptyIndex();
    if (idx === -1) return;
    this._rolling = true;
    try {
      this.gridState.cells[idx] = await this._rollOne4d6();
      this.lastRolledIndex = idx;
      this.render(false);
    } finally {
      this._rolling = false;
    }
  }

  async _rollRemaining() {
    if (this._rolling) return;
    if (this._nextEmptyIndex() === -1) return;
    this._rolling = true;
    try {
      for (let i = 0; i < GRID_CELL_COUNT; i++) {
        if (this.gridState.cells[i] === null) {
          this.gridState.cells[i] = await this._rollOne4d6();
          this.lastRolledIndex = i;
        }
      }
      this.render(false);
    } finally {
      this._rolling = false;
    }
  }

  _resetGrid() {
    if (this._rolling) return;
    this.gridState = createEmptyGridState();
    this.lastRolledIndex = -1;
    this.render(false);
  }

  _selectLine(lineId) {
    if (this._rolledCount() < GRID_CELL_COUNT) return;
    const line = getGridLine(lineId);
    if (!line) return;
    if (this.gridState.selectedLineId !== lineId) {
      this.gridState.selectedLineId = lineId;
      this.gridState.assignments = { str: null, dex: null, con: null, int: null, wis: null, cha: null };
    }
    this.render(false);
  }

  _assignSlot(abilityKey, slotIndexRaw) {
    if (!ABILITY_KEYS.includes(abilityKey)) return;
    let slotIndex = slotIndexRaw === "" || slotIndexRaw == null ? null : Number(slotIndexRaw);
    if (slotIndex !== null && (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= GRID_SIZE)) return;

    const prevForAbility = this.gridState.assignments[abilityKey];
    if (slotIndex !== null) {
      const holder = ABILITY_KEYS.find((other) => other !== abilityKey && this.gridState.assignments[other] === slotIndex);
      if (holder && (prevForAbility === null || prevForAbility === undefined) && this.gridState.selectedLineId) {
        // When filling an empty ability with a duplicate score that is already assigned elsewhere,
        // prefer an unused slot with the same total instead of silently clearing the other ability.
        const lineVals = getLineValues(this.gridState.cells, this.gridState.selectedLineId);
        const pickedTotal = lineVals?.[slotIndex]?.total;
        if (pickedTotal !== undefined) {
          const used = new Set(ABILITY_KEYS.map((k) => this.gridState.assignments[k]));
          const freeSameSlot = lineVals.findIndex((c, i) => !used.has(i) && c.total === pickedTotal);
          if (freeSameSlot !== -1) {
            slotIndex = freeSameSlot;
          }
        }
      }
      // Swap if another ability still holds the chosen slot
      for (const other of ABILITY_KEYS) {
        if (other !== abilityKey && this.gridState.assignments[other] === slotIndex) {
          this.gridState.assignments[other] = prevForAbility;
        }
      }
    }
    this.gridState.assignments[abilityKey] = slotIndex;
    this.render(false);
  }

  _assignInOrder() {
    if (!this.gridState.selectedLineId) return;
    for (let i = 0; i < ABILITY_KEYS.length; i++) {
      this.gridState.assignments[ABILITY_KEYS[i]] = i;
    }
    this.render(false);
  }

  _clearAssignments() {
    this.gridState.assignments = { str: null, dex: null, con: null, int: null, wis: null, cha: null };
    this.render(false);
  }

  _missingAbilityKeys() {
    return ABILITY_KEYS.filter((k) => {
      const v = this.gridState.assignments[k];
      return !Number.isInteger(v) || v < 0 || v >= GRID_SIZE;
    });
  }

  _allAssigned() {
    if (!this.gridState.selectedLineId) return false;
    const vals = ABILITY_KEYS.map((k) => this.gridState.assignments[k]);
    if (vals.some((v) => !Number.isInteger(v) || v < 0 || v >= GRID_SIZE)) return false;
    return new Set(vals).size === GRID_SIZE;
  }

  async _apply() {
    if (!this._allAssigned()) {
      if (this._rolledCount() < GRID_CELL_COUNT) {
        ui.notifications?.warn("Roll all 36 squares in the grid before applying.");
      } else if (!this.gridState.selectedLineId) {
        ui.notifications?.warn("Pick a row, column, or diagonal before applying.");
      } else {
        const missing = this._missingAbilityKeys().map((k) => CTSDND35.abilityAbbreviations[k]);
        const detail = missing.length ? ` (still missing: ${missing.join(", ")})` : "";
        ui.notifications?.warn(`Assign all 6 scores from your chosen line before applying${detail}.`);
      }
      return;
    }
    const line = getGridLine(this.gridState.selectedLineId);
    const lineVals = getLineValues(this.gridState.cells, this.gridState.selectedLineId);
    if (!line || !lineVals) return;

    const abilities = {};
    for (const key of ABILITY_KEYS) {
      const slot = this.gridState.assignments[key];
      abilities[key] = lineVals[slot].total;
    }

    if (this.postToChat) {
      try {
        const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
        const speaker = this.actor ? ChatMessageDoc.getSpeaker({ actor: this.actor }) : ChatMessageDoc.getSpeaker();
        const sum = lineVals.reduce((s, c) => s + c.total, 0);
        const bonus = getLineBonusTotal(this.gridState.cells, line.id);
        const rowsHtml = ABILITY_KEYS.map((key) => {
          const slot = this.gridState.assignments[key];
          const cell = lineVals[slot];
          const diceStr = cell.dice
            .map((d, i) => (i === cell.droppedIndex ? `<s>${d}</s>` : `<strong>${d}</strong>`))
            .join(", ");
          const star = cell.keptAll ? " ★" : "";
          return `<li><strong>${CTSDND35.abilityAbbreviations[key]}</strong>: <strong>${cell.total}</strong>${star} <small>[${diceStr}]</small></li>`;
        }).join("");
        const content =
          `<div class="cts-dnd-35 chat-card">` +
          `<h3>6×6 Ability Grid — ${_escapeHtml(line.label)}</h3>` +
          `<p class="notes">Bonus total: <strong>${_formatSigned(bonus)}</strong> · Sum: <strong>${sum}</strong> · 4d6 drop lowest, reroll 1s and 2s (keep all 4 on three 6s)</p>` +
          `<ul style="margin:4px 0 0 16px; padding:0;">${rowsHtml}</ul>` +
          `</div>`;
        await ChatMessageDoc.create({ speaker, flavor: "6×6 Ability Score Grid", content });
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not post 6x6 ability grid to chat.", err);
      }
    }

    this.gridState.applied = true;
    const snapshot = {
      cells: this.gridState.cells.map((c) => (c ? { ...c, dice: [...c.dice] } : null)),
      selectedLineId: this.gridState.selectedLineId,
      assignments: { ...this.gridState.assignments },
      applied: true,
    };
    if (typeof this.onApply === "function") {
      this.onApply({ abilities, gridState: snapshot });
    }
    this.close();
  }

  /** @override */
  getData(options = {}) {
    const context = super.getData(options) ?? {};
    const rolledCount = this._rolledCount();
    const isComplete = rolledCount >= GRID_CELL_COUNT;
    const nextIdx = this._nextEmptyIndex();
    const selectedLine = this.gridState.selectedLineId ? getGridLine(this.gridState.selectedLineId) : null;
    const selectedSet = new Set(selectedLine?.cells || []);
    const selectedOrder = new Map((selectedLine?.cells || []).map((cellIdx, pos) => [cellIdx, pos + 1]));

    const bestBonus = isComplete
      ? Math.max(...GRID_LINES.map((l) => getLineBonusTotal(this.gridState.cells, l.id) ?? -Infinity))
      : null;

    const makeLineBtn = (id, shortLabel, label) => {
      const sum = isComplete ? getLineSum(this.gridState.cells, id) : null;
      const bonus = isComplete ? getLineBonusTotal(this.gridState.cells, id) : null;
      return {
        id,
        shortLabel,
        hasBonus: bonus !== null,
        bonusLabel: bonus !== null ? _formatSigned(bonus) : "",
        isBest: bonus !== null && bonus === bestBonus,
        title: bonus !== null
          ? `${label} — Bonus total: ${_formatSigned(bonus)} (Sum: ${sum})`
          : `${label} — finish rolling all 36 cells first`,
        active: this.gridState.selectedLineId === id,
        disabled: !isComplete,
      };
    };

    const diagMainBtn = makeLineBtn("dMain", "↘", "Diagonal (↘)");
    const diagAntiBtn = makeLineBtn("dAnti", "↙", "Diagonal (↙)");
    const colBtns = [];
    for (let c = 0; c < GRID_SIZE; c++) colBtns.push(makeLineBtn(`c${c}`, `C${c + 1}`, `Column ${c + 1}`));

    const rows = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      const cells = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        const idx = r * GRID_SIZE + c;
        const entry = this.gridState.cells[idx];
        cells.push({
          idx,
          rolled: entry !== null,
          total: entry?.total ?? "",
          keptAll: Boolean(entry?.keptAll),
          isNext: idx === nextIdx,
          isLatest: !isComplete && idx === this.lastRolledIndex,
          isSelected: selectedSet.has(idx),
          slotNum: selectedOrder.get(idx) ?? null,
          dice: entry
            ? entry.dice.map((d, di) => ({ value: d, dropped: di === entry.droppedIndex }))
            : [],
          title: entry
            ? `Cell ${idx + 1}: ${entry.total} [${entry.dice.join(", ")}]${entry.keptAll ? " — Three 6s! Kept all 4 dice" : ""} (1s and 2s rerolled)`
            : `Cell ${idx + 1} (unrolled)`,
        });
      }
      rows.push({
        rowBtn: makeLineBtn(`r${r}`, `R${r + 1}`, `Row ${r + 1}`),
        cells,
      });
    }

    const lineValues = selectedLine ? getLineValues(this.gridState.cells, selectedLine.id) : null;
    const lineSlots = lineValues
      ? lineValues.map((cell, i) => ({
          slot: i,
          num: i + 1,
          total: cell.total,
          keptAll: cell.keptAll,
          assignedTo: ABILITY_KEYS.find((k) => this.gridState.assignments[k] === i) || null,
          assignedAbbr: (() => {
            const k = ABILITY_KEYS.find((ab) => this.gridState.assignments[ab] === i);
            return k ? CTSDND35.abilityAbbreviations[k] : "";
          })(),
        }))
      : [];

    const abilityRows = ABILITY_KEYS.map((key) => {
      const assignedSlot = this.gridState.assignments[key];
      const base = assignedSlot !== null && assignedSlot !== undefined && lineValues ? lineValues[assignedSlot].total : null;
      const raceMod = Math.trunc(Number(this.raceAbilities?.[key]) || 0);
      const total = base !== null ? base + raceMod : null;
      const mod = total !== null ? Math.floor((total - 10) / 2) : null;
      return {
        key,
        abbr: CTSDND35.abilityAbbreviations[key],
        label: CTSDND35.abilities[key],
        assignedSlot,
        isUnassigned: assignedSlot === null || assignedSlot === undefined,
        base,
        raceMod,
        hasRaceMod: raceMod !== 0,
        raceModLabel: _formatSigned(raceMod),
        total,
        hasTotal: total !== null,
        modLabel: mod !== null ? _formatSigned(mod) : "—",
        options: lineSlots.map((s) => ({
          slot: s.slot,
          label: `#${s.num}: ${s.total}${s.keptAll ? " ★" : ""}${s.assignedAbbr && s.assignedTo !== key ? ` (${s.assignedAbbr})` : ""}`,
          selected: assignedSlot === s.slot,
        })),
      };
    });

    const canApply = this._allAssigned();
    const missingAbbrs = selectedLine ? this._missingAbilityKeys().map((k) => CTSDND35.abilityAbbreviations[k]) : [];
    const missingAbilitiesLabel = missingAbbrs.join(", ");
    const assignedCount = selectedLine ? GRID_SIZE - missingAbbrs.length : 0;
    const applyTitle = canApply
      ? "Apply the 6 assigned scores to your character"
      : !isComplete
        ? "Roll all 36 squares first"
        : !selectedLine
          ? "Pick a row, column, or diagonal first"
          : `Assign all 6 scores first (missing: ${missingAbilitiesLabel})`;

    return foundry.utils.mergeObject(context, {
      rolledCount,
      totalCount: GRID_CELL_COUNT,
      remainingCount: GRID_CELL_COUNT - rolledCount,
      hasAnyRolled: rolledCount > 0,
      isComplete,
      diagMainBtn,
      diagAntiBtn,
      colBtns,
      rows,
      hasSelectedLine: Boolean(selectedLine),
      selectedLineLabel: selectedLine?.label || "",
      selectedLineSum: selectedLine ? getLineSum(this.gridState.cells, selectedLine.id) : null,
      selectedLineBonusLabel: selectedLine ? _formatSigned(getLineBonusTotal(this.gridState.cells, selectedLine.id)) : "",
      lineSlots,
      abilityRows,
      assignedCount,
      missingAbilitiesLabel,
      canApply,
      applyTitle,
      postToChat: this.postToChat,
    });
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.on("click", ".cts-ag-roll-next", (ev) => {
      ev.preventDefault();
      this._rollNext();
    });

    html.on("click", ".cts-ag-roll-all", (ev) => {
      ev.preventDefault();
      this._rollRemaining();
    });

    html.on("click", ".cts-ag-reset", (ev) => {
      ev.preventDefault();
      this._resetGrid();
    });

    html.on("click", ".cts-ag-line-btn", (ev) => {
      ev.preventDefault();
      const lineId = ev.currentTarget.dataset.line;
      if (lineId) this._selectLine(lineId);
    });

    html.on("mouseenter", ".cts-ag-line-btn", (ev) => {
      const lineId = ev.currentTarget.dataset.line;
      const line = getGridLine(lineId);
      if (!line || ev.currentTarget.disabled) return;
      for (const idx of line.cells) {
        html.find(`.cts-ag-cell[data-idx="${idx}"]`).addClass("is-preview");
      }
    });

    html.on("mouseleave", ".cts-ag-line-btn", () => {
      html.find(".cts-ag-cell.is-preview").removeClass("is-preview");
    });

    html.on("change", ".cts-ag-assign-select", (ev) => {
      const ability = ev.currentTarget.dataset.ability;
      this._assignSlot(ability, ev.currentTarget.value);
    });

    html.on("click", ".cts-ag-assign-order", (ev) => {
      ev.preventDefault();
      this._assignInOrder();
    });

    html.on("click", ".cts-ag-clear-assign", (ev) => {
      ev.preventDefault();
      this._clearAssignments();
    });

    html.on("change", ".cts-ag-post-chat", (ev) => {
      this.postToChat = Boolean(ev.currentTarget.checked);
    });

    html.on("click", ".cts-ag-apply", (ev) => {
      ev.preventDefault();
      this._apply();
    });

    html.on("click", ".cts-ag-cancel", (ev) => {
      ev.preventDefault();
      this.close();
    });
  }
}
