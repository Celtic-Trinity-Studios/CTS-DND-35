/**
 * CTS 3.5e SRD — Spellcasting Window
 * Mirrors CombatWindow for spellcasters: displays caster vs. optional target,
 * spell slots/power points, searchable/filterable spells grouped by level,
 * quick preparation +/- controls, range check, touch attack rolls, defensive
 * casting, arcane spell failure, spell resistance checks, and chat logging.
 */

import {
  describeHealthState,
  formatSigned,
  getTargetDefense,
  isCombatantForAttacker,
  tokenDistanceFt,
} from "../helpers/combat-resolution.mjs";
import {
  buildSpellDerived,
  clampPreparedSpellCount,
  formatPreparedLimitMessage,
  getPreparedSpellAllowance,
} from "../helpers/combat-rules.mjs";
import { CTSDND35 } from "../helpers/config.mjs";
import { canManifest, mayInvoke } from "../helpers/subsystems-psionics.mjs";
import { getCompendiumItemDocuments } from "../helpers/compendium-packs.mjs";
import {
  getActorDomains,
  listCastableDomainSpells,
  listDomainSlotRows,
  parseDomainSpellEntryId,
  spellNameKey,
} from "../helpers/domains.mjs";
import { resolveKnowledgeDevotion } from "../helpers/knowledge-devotion.mjs";
import { formatCreatureNameHtml, getVisibleCreatureName } from "../hooks/monster-knowledge.mjs";
import {
  detectSpellTouchAttack,
  spellRangeFor,
  spellSummarySnippet,
} from "../helpers/spell-range.mjs";
import {
  formatRemainingDuration,
  resolveSpellPersistence,
  schoolColorHex,
} from "../helpers/spell-area.mjs";
import {
  addSpellArea,
  buildSpellAreaRecord,
  cancelSpellSquarePicker,
  clearSpellAreas,
  flashSpellArea,
  getActiveSpellAreas,
  paintSpellSquares,
  pickSpellSquare,
  removeSpellArea,
  resolveAreaSquares,
  resolveTokenSquare,
  tokensInSquares,
} from "../hooks/spell-areas.mjs";
import { applySpellAutomation } from "../hooks/spell-automation.mjs";
import { beginCast, castOptions, commitCast, finishCast, spendPreparedPatch } from "../utils/magic-cast.mjs";
import { defensiveCastingBonus, specialistSlotMisused } from "../helpers/magic-casting.mjs";
import { touchAttackBonus } from "../helpers/magic-resolve.mjs";
import { bindWindowTools, consumeOneShot } from "../utils/magic-ui.mjs";
import {
  applyInfusionItemCast,
  infusionCastNeedsGearChoice,
  promptInfusionGearChoice,
} from "../hooks/infusion-cast.mjs";
import { grantArtificerInfusions } from "../helpers/artificer-infusions.mjs";
import { breathWeaponSpellProxy, isBreathWeaponItem } from "../helpers/breath-weapons.mjs";
import { castBreathWeapon } from "../hooks/breath-weapon-cast.mjs";
import { ensureMonsterCasting, monsterCastFallbacks } from "../utils/monster-cast-sync.mjs";
import { resolveWarlockBlastCast } from "../hooks/warlock-combat.mjs";
import {
  buildWarlockCastEntries,
  ELDRITCH_BLAST_ATTACK_ID,
  HEALING_BLAST_ATTACK_ID,
  isWarlockBlastName,
  warlockBlastDisplayName,
  warlockLevelOf,
  warlockSpellCastKind,
} from "../helpers/warlock-blast.mjs";
import {
  resolveDefaultAttacker,
  resolveDefaultTarget,
} from "./combat-window.mjs";

const BaseApplication = globalThis.foundry?.appv1?.api?.Application ?? globalThis.Application;

/** @type {Promise<Map<string, object>> | null} */
let _spellLookupPromise = null;

function _plainSpellSystem(doc) {
  const sys = doc?.system;
  if (!sys) return {};
  if (typeof sys.toObject === "function") return sys.toObject();
  return foundry.utils.deepClone(sys);
}

async function _loadSpellLookup() {
  if (_spellLookupPromise) return _spellLookupPromise;
  _spellLookupPromise = (async () => {
    const map = new Map();
    try {
      const docs = await getCompendiumItemDocuments(game.packs, {
        itemType: "spell",
        preferredIds: ["cts-dnd-35.srd-spells"],
      });
      for (const doc of docs) {
        const key = spellNameKey(doc?.name);
        if (key && !map.has(key)) map.set(key, doc);
      }
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not load spell compendium for domain spells.", err);
    }
    for (const item of game.items ?? []) {
      if (item?.type !== "spell") continue;
      const key = spellNameKey(item.name);
      if (key) map.set(key, item);
    }
    return map;
  })();
  return _spellLookupPromise;
}

if (typeof Hooks !== "undefined") {
  Hooks.on("ctsDnd35CompendiumChanged", () => {
    _spellLookupPromise = null;
  });
}

function _actorSpellByName(caster, name) {
  const key = spellNameKey(name);
  if (!key) return null;
  for (const item of caster?.items ?? []) {
    if (item?.type === "spell" && spellNameKey(item.name) === key) return item;
  }
  return null;
}

function _canSeeExactStats(actor) {
  if (!actor) return false;
  if (game.user?.isGM) return true;
  if (actor.isOwner) return true;
  const observer = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2;
  return Boolean(actor.testUserPermission?.(game.user, observer));
}

function _escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function _rawDescription(item) {
  const desc = item?.system?.description;
  return typeof desc === "object" ? String(desc?.value ?? "") : String(desc ?? "");
}

function _activeMetamagicTags(spellSystem = {}) {
  const mm = spellSystem.metamagic || {};
  const tags = [];
  const heighten = Math.max(0, Math.floor(Number(mm.heighten) || 0));
  if (heighten > 0) tags.push(`Heighten +${heighten}`);
  const flag = (v) => v === true || v === "true";
  if (flag(mm.empower)) tags.push("Empower");
  if (flag(mm.extend)) tags.push("Extend");
  if (flag(mm.still)) tags.push("Still");
  if (flag(mm.silent)) tags.push("Silent");
  if (flag(mm.quicken)) tags.push("Quicken");
  if (flag(mm.maximize)) tags.push("Maximize");
  if (flag(mm.enlarge)) tags.push("Enlarge");
  if (flag(mm.widen)) tags.push("Widen");
  return tags;
}

export class SpellcastingWindow extends BaseApplication {
  /** @type {SpellcastingWindow | null} */
  static _instance = null;

  constructor(options = {}) {
    super(options);
    this.casterActorUuid = null;
    this.casterTokenId = null;
    this.targetTokenId = null;
    /** @type {{ gx: number, gy: number, angleDeg?: number, sceneId: string } | null} */
    this.targetSquare = null;
    this.state = {
      search: "",
      levelFilter: "all",
      onlyCastable: false,
      castDefensively: null, // null = follow actor flag
      spendSlot: true,
      tempCl: 0,
      tempDc: 0,
      expandedSpellId: null,
    };
    /** @type {Array<object>} */
    this.history = [];
    this._hooksBound = false;
    this._boundHooks = [];
    this._casting = false;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      id: "cts-spellcasting-window",
      classes: ["cts-dnd-35", "cts-combat-window", "cts-spell-window"],
      template: "systems/cts-dnd-35/templates/apps/spellcasting-window.hbs",
      title: "Spellcasting",
      width: 680,
      height: "auto",
      resizable: true,
      scrollY: [".cts-cw-body"],
    });
  }

  /** @override */
  get title() {
    const caster = this._getCasterActorSync();
    const target = this._getTargetToken();
    const base = game.i18n.localize("CTSDND35.SpellWindow.Title");
    if (caster && target) {
      const targetLabel = getVisibleCreatureName(target.actor, { token: target.document ?? target }) || target.name;
      return `${base}: ${caster.name} → ${targetLabel}`;
    }
    if (caster) return `${base}: ${caster.name}`;
    return base;
  }

  /**
   * Open or update the Spellcasting Window.
   * @param {{ caster?: Actor, casterToken?: Token, targetToken?: Token | null, focus?: boolean }} [opts]
   * @returns {SpellcastingWindow | null}
   */
  static open({ caster = null, casterToken = null, targetToken = undefined, focus = true } = {}) {
    let resolvedActor = caster;
    let resolvedToken = casterToken;

    if (!resolvedActor && resolvedToken?.actor) {
      resolvedActor = resolvedToken.actor;
    }
    if (!resolvedActor) {
      const def = resolveDefaultAttacker();
      resolvedActor = def.actor;
      resolvedToken = resolvedToken ?? def.token;
    } else if (!resolvedToken) {
      resolvedToken = resolvedActor.getActiveTokens?.()?.[0] ?? null;
    }

    if (!resolvedActor) {
      ui.notifications.warn(game.i18n.localize("CTSDND35.SpellWindow.NoCaster"));
      return null;
    }

    const app = this._instance ?? new SpellcastingWindow();
    this._instance = app;

    const prevCaster = app.casterActorUuid;
    app.casterActorUuid = resolvedActor.uuid;
    app.casterTokenId = resolvedToken?.id ?? null;

    if (targetToken !== undefined) {
      app.targetTokenId = targetToken?.id ?? null;
    } else if (!app.targetTokenId || !canvas?.tokens?.get?.(app.targetTokenId)) {
      app.targetTokenId = resolveDefaultTarget(app.casterTokenId, { allowSelf: true })?.id ?? null;
    }

    if (prevCaster !== app.casterActorUuid) {
      app.state.castDefensively = null;
      app.state.expandedSpellId = null;
      app.state.levelFilter = "all";
    }

    app.render(true, { focus });
    import("../utils/apply-template.mjs").then(async ({ grantAppliedTemplateSpellLikeAbilities }) => {
      const created = await grantAppliedTemplateSpellLikeAbilities(resolvedActor);
      if (created?.length) app.render(true);
    }).catch((err) => {
      console.warn("CTS 3.5e SRD | Could not add template spell-like abilities.", err);
    });
    return app;
  }

  _getCasterToken() {
    if (this.casterTokenId && canvas?.tokens?.get) {
      const tok = canvas.tokens.get(this.casterTokenId);
      if (tok) return tok;
    }
    const actor = this._getCasterActorSync();
    return actor?.getActiveTokens?.()?.[0] ?? null;
  }

  _getCasterActorSync() {
    if (!this.casterActorUuid) return null;
    if (typeof fromUuidSync === "function") {
      try {
        const doc = fromUuidSync(this.casterActorUuid);
        return doc?.documentName === "Token" ? doc.actor : doc;
      } catch {
        /* ignore */
      }
    }
    return game.actors?.get(this.casterActorUuid) ?? null;
  }

  async _getCasterActor() {
    const sync = this._getCasterActorSync();
    if (sync) return sync;
    if (!this.casterActorUuid) return null;
    try {
      const doc = await fromUuid(this.casterActorUuid);
      return doc?.documentName === "Token" ? doc.actor : doc;
    } catch {
      return null;
    }
  }

  _getTargetToken() {
    if (!this.targetTokenId || !canvas?.tokens?.get) return null;
    return canvas.tokens.get(this.targetTokenId) ?? null;
  }

  _getTargetChoices(casterTokenId) {
    const targetedIds = new Set([...(game.user?.targets ?? [])].map((t) => t.id));
    const placeables = [...(canvas?.tokens?.placeables ?? [])].filter(
      (t) => t?.actor && (t.visible || game.user?.isGM || t.id === casterTokenId),
    );
    placeables.sort((a, b) => {
      const aT = targetedIds.has(a.id) ? 0 : a.id === casterTokenId ? 1 : 2;
      const bT = targetedIds.has(b.id) ? 0 : b.id === casterTokenId ? 1 : 2;
      if (aT !== bT) return aT - bT;
      return String(a.name).localeCompare(String(b.name));
    });
    return placeables.map((t) => {
      let name = t.name;
      if (t.id === casterTokenId) name = `${name} (Self)`;
      if (targetedIds.has(t.id)) name = `◎ ${name} (Targeted)`;
      return {
        id: t.id,
        name,
        selected: t.id === this.targetTokenId,
      };
    });
  }

  _isCastDefensively(caster) {
    if (this.state.castDefensively !== null) return Boolean(this.state.castDefensively);
    const raw = caster?.system?.attributes?.combat?.castDefensively;
    return raw === true || raw === "true";
  }

  _getTurnState(caster, casterToken) {
    const combat = game.combat;
    const hasActiveCombat = Boolean(combat?.started && combat.combatant);
    const defaultLabel = game.i18n.localize("CTSDND35.CombatWindow.EndTurn");
    if (!hasActiveCombat) {
      const noCombat = game.i18n.localize("CTSDND35.CombatWindow.NoActiveCombat");
      return {
        hasActiveCombat: false,
        isCastersTurn: false,
        canEndTurn: false,
        statusLabel: noCombat,
        buttonLabel: defaultLabel,
        buttonTitle: noCombat,
      };
    }
    const current = combat.combatant;
    const currentName = current.name || current.actor?.name || "Combatant";
    const isCastersTurn = isCombatantForAttacker(current, {
      actorId: caster?.id ?? null,
      actorUuid: caster?.uuid ?? null,
      tokenId: casterToken?.id ?? null,
    });
    const isGM = Boolean(game.user?.isGM);
    const canEndTurn = Boolean(isGM || (isCastersTurn && (current.isOwner || caster?.isOwner)));
    const statusLabel = game.i18n.format("CTSDND35.CombatWindow.ActiveTurn", {
      round: combat.round || 1,
      name: currentName,
    });
    const buttonLabel =
      isGM && !isCastersTurn
        ? game.i18n.format("CTSDND35.CombatWindow.EndTurnOf", { name: currentName })
        : defaultLabel;
    const buttonTitle = canEndTurn
      ? buttonLabel
      : game.i18n.localize("CTSDND35.CombatWindow.NotYourTurn");
    return { hasActiveCombat: true, isCastersTurn, canEndTurn, statusLabel, buttonLabel, buttonTitle };
  }

  /** @override */
  async getData(options = {}) {
    const context = await super.getData(options);
    const caster = await this._getCasterActor();
    if (caster?.isOwner || game.user?.isGM) {
      try {
        await grantArtificerInfusions(caster);
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not refresh artificer infusions.", err);
      }
      try {
        if (await ensureMonsterCasting(caster)) caster.prepareData?.();
      } catch (err) {
        console.warn("CTS 3.5e SRD | Could not refresh breath weapons.", err);
      }
    }
    const casterToken = this._getCasterToken();
    const targetToken = this._getTargetToken();
    const target = targetToken?.actor ?? null;

    if (!caster) {
      return foundry.utils.mergeObject(context, {
        hasCaster: false,
        history: this.history,
      });
    }

    const cHp = caster.system?.attributes?.hp || {};
    const cNonlethal = Math.max(0, Math.floor(Number(cHp.nonlethal) || 0));
    const cHealth = describeHealthState(cHp.value, cHp.max, cNonlethal);
    const cTemp =
      Math.max(0, Math.floor(Number(cHp.temp) || 0)) +
      Math.max(0, Math.floor(Number(cHp.tempSourcesSum) || 0));
    const reachFt = Math.max(5, Math.floor(Number(caster.system?.traits?.reachFt) || 5));
    const concentration = Math.floor(Number(caster.system?.skills?.con?.total) || 0);
    const asf = Math.max(0, Math.floor(Number(caster.system?.spellcasting?.arcaneSpellFailureTotal) || 0));

    const meleeTouchBonus = touchAttackBonus(caster, "melee");
    const rangedTouchBonus = touchAttackBonus(caster, "ranged");

    const readActiveConditions = (act) => {
      const map = act?.system?.details?.status?.conditions ?? {};
      return CTSDND35.statusConditions
        .filter((c) => map[c.key] === true)
        .map(({ key, label, img, summary }) => ({ key, label, img, summary }));
    };

    const preparedByClassLevel = new Map();
    const preparedByLevelFallback = new Map();
    for (const sp of caster.items) {
      if (sp.type !== "spell") continue;
      const d = sp.system?.derived || {};
      if (d.preparation !== "prepared") continue;
      const cnt = Math.max(0, Math.floor(Number(d.prepared) || 0));
      if (cnt <= 0) continue;
      const sLvl = Math.max(0, Math.floor(Number(d.slotLevel ?? sp.system?.spellLevel) || 0));
      if (d.classKey) {
        const k = `${d.classKey}:${sLvl}`;
        preparedByClassLevel.set(k, (preparedByClassLevel.get(k) || 0) + cnt);
      } else {
        preparedByLevelFallback.set(sLvl, (preparedByLevelFallback.get(sLvl) || 0) + cnt);
      }
    }

    const summary = Array.isArray(caster.system?.spellcasting?.summary)
      ? caster.system.spellcasting.summary
      : [];
    const primaryCl = summary.length ? Math.max(...summary.map((r) => Number(r.casterLevel) || 0)) : 0;
    const actorDomains = getActorDomains(caster);
    const domainSlotRows = listDomainSlotRows({
      summary,
      storedClasses: caster.system?.spellcasting?.classes || {},
      hasDomains: actorDomains.length > 0,
    });
    const domainSlotsByClass = new Map(domainSlotRows.map((row) => [row.classKey, row.slots]));

    const slotClasses = summary.map((row) => {
      const isPrepared = row.preparation === "prepared";
      return {
        key: row.key,
        className: row.className,
        casterLevel: row.casterLevel,
        preparation: row.preparation,
        isPrepared,
        slots: (row.perDay || [])
          .filter((s) => Number(s.total) > 0)
          .map((s) => {
            const preparedCount =
              (preparedByClassLevel.get(`${row.key}:${s.level}`) || 0) +
              (summary.length === 1 ? (preparedByLevelFallback.get(s.level) || 0) : 0);
            const overPrepared = isPrepared && preparedCount > s.total;
            return {
              level: s.level,
              remaining: s.remaining,
              total: s.total,
              preparedCount,
              overPrepared,
              dc: s.dc,
              empty: isPrepared ? preparedCount <= 0 : s.remaining <= 0,
            };
          }),
        domainSlots: domainSlotsByClass.get(row.key) || [],
      };
    }).filter((r) => r.slots.length > 0 || r.domainSlots.length > 0);

    const powerPointsMax = Math.max(0, Math.floor(Number(caster.system?.spellcasting?.powerPoints) || 0));
    const powerPointsCur = Math.max(0, Math.floor(Number(caster.system?.spellcasting?.powerPointsCurrent) || 0));

    const gridSize = canvas?.grid?.size || 100;
    const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
    if (this.targetSquare && canvas?.scene?.id && this.targetSquare.sceneId !== canvas.scene.id) {
      this.targetSquare = null;
    }
    const activeSquare = this.targetSquare && canvas?.scene?.id === this.targetSquare.sceneId
      ? this.targetSquare
      : null;
    const isSelfTarget = Boolean(casterToken && targetToken && casterToken.id === targetToken.id);
    let distanceFt = null;
    if (casterToken && targetToken) {
      distanceFt = isSelfTarget ? 0 : tokenDistanceFt(casterToken, targetToken, gridSize, gridDist);
    } else if (casterToken && activeSquare) {
      distanceFt = tokenDistanceFt(
        casterToken,
        { x: activeSquare.gx * gridSize, y: activeSquare.gy * gridSize, width: 1, height: 1 },
        gridSize,
        gridDist,
      );
    }

    let targetView = null;
    if (target && targetToken) {
      const tHp = target.system?.attributes?.hp || {};
      const tNonlethal = Math.max(0, Math.floor(Number(tHp.nonlethal) || 0));
      const tHealth = describeHealthState(tHp.value, tHp.max, tNonlethal);
      const tTemp =
        Math.max(0, Math.floor(Number(tHp.temp) || 0)) +
        Math.max(0, Math.floor(Number(tHp.tempSourcesSum) || 0));
      const exact = _canSeeExactStats(target);
      const def = getTargetDefense(target.system, { acMode: "touch" });
      const sr = Math.max(0, Math.floor(Number(target.system?.attributes?.sr?.value) || 0));
      const visibleTarget = getVisibleCreatureName(target, { token: targetToken.document ?? targetToken }) || targetToken.name || target.name;
      targetView = {
        tokenId: targetToken.id,
        name: isSelfTarget ? `${visibleTarget} (Self)` : visibleTarget,
        img: targetToken.document?.texture?.src || target.img || "icons/svg/mystery-man.svg",
        hpValue: Math.floor(Number(tHp.value) || 0),
        hpMax: Math.floor(Number(tHp.max) || 0),
        hpTemp: tTemp,
        hpNonlethal: tNonlethal,
        healthPct: tHealth.pct,
        healthLabel: tHealth.label,
        healthClass: tHealth.cssClass,
        showExact: exact,
        acTouch: def.touch,
        acNormal: def.normal,
        sr,
        conditions: readActiveConditions(target),
      };
    }

    const tempCl = Math.floor(Number(this.state.tempCl) || 0);
    const tempDc = Math.floor(Number(this.state.tempDc) || 0);
    const searchQ = String(this.state.search || "").trim().toLowerCase();
    const levelFilter = String(this.state.levelFilter || "all");
    const onlyCastable = Boolean(this.state.onlyCastable);

    const slotLookup = new Map();
    for (const row of summary) {
      for (const s of row.perDay || []) {
        slotLookup.set(`${row.key}:${s.level}`, s);
      }
    }

    const fallbacks = await monsterCastFallbacks(caster);
    this._monsterCastProxies = new Map();
    const ownedSpells = [
      ...caster.items.filter((i) => i.type === "spell"),
      ...fallbacks.spells,
    ];
    for (const spell of fallbacks.spells) this._monsterCastProxies.set(spell.id, spell);
    const domainEntries = listCastableDomainSpells({
      domains: actorDomains,
      summary,
      storedClasses: caster.system?.spellcasting?.classes || {},
    });
    const spellLookup = domainEntries.length ? await _loadSpellLookup() : new Map();
    const domainSpells = domainEntries.map((entry) => this._buildDomainSpellProxy(caster, entry, spellLookup, summary));
    this._domainSpellProxies = new Map(domainSpells.map((spell) => [spell.id, spell]));

    const warlockBlastEntries = buildWarlockCastEntries(caster);
    const hideOwnedBlast = warlockBlastEntries.length > 0 && warlockLevelOf(caster) > 0;
    const blastDisplayName = warlockBlastDisplayName(caster);
    const listedOwned = hideOwnedBlast
      ? ownedSpells.filter((spell) => !isWarlockBlastName(spell))
      : ownedSpells;
    const breathSources = [
      ...[...(caster.items ?? [])].filter((item) => isBreathWeaponItem(item)),
      ...fallbacks.breaths,
    ];
    const breathEntries = breathSources
      .map((item) => {
        const proxy = breathWeaponSpellProxy(item);
        if (proxy) this._monsterCastProxies.set(proxy.id, proxy);
        return proxy;
      })
      .filter(Boolean);
    const allSpells = [...breathEntries, ...listedOwned, ...domainSpells, ...warlockBlastEntries]
      .sort((a, b) => {
        const la = Number(a.system?.spellLevel) || 0;
        const lb = Number(b.system?.spellLevel) || 0;
        if (la !== lb) return la - lb;
        const domainDelta = Number(Boolean(a._domain)) - Number(Boolean(b._domain));
        if (domainDelta) return domainDelta;
        return String(a.name).localeCompare(String(b.name));
      });

    const levelsPresent = new Set();
    const groupsMap = new Map();

    for (const spell of allSpells) {
      const sys = spell.system || {};
      const derived = sys.derived || {};
      const level = Math.max(0, Math.floor(Number(sys.spellLevel) || 0));
      if (!spell._breathWeapon) levelsPresent.add(level);

      const schoolRaw = String(sys.school || "").trim();
      const schoolLabel = CTSDND35.spellSchools[schoolRaw.toLowerCase()] || schoolRaw;
      const effCl = Math.max(0, (Number(derived.casterLevel) || primaryCl || 0) + tempCl);
      const effDc = derived.dc != null ? Math.floor(Number(derived.dc)) + tempDc : null;
      const saveAbbr = derived.saveAbility
        ? CTSDND35.saveAbbreviations[derived.saveAbility] || String(derived.saveAbility).toUpperCase()
        : "";
      const slotLevel = Number(derived.slotLevel ?? level);
      const isDomain = Boolean(spell._domain);
      const isPrepared = !isDomain && derived.preparation === "prepared";
      const isInvocation = !isDomain && derived.preparation === "invocation";
      const isSpontaneous = !isDomain && (derived.preparation === "spontaneous" || derived.preparation === "infusion");
      const preparedCount = Math.max(0, Math.floor(Number(derived.prepared) || 0));
      const prepAllowance = isPrepared
        ? getPreparedSpellAllowance({ spell, allSpells: ownedSpells, summary })
        : null;
      const canPrepareMore = prepAllowance ? prepAllowance.canPrepareMore : true;
      const preparePlusTitle = prepAllowance ? formatPreparedLimitMessage(prepAllowance) : "";
      const spontSlot = isDomain
        ? { remaining: spell._domain.remaining, total: spell._domain.total }
        : isSpontaneous && derived.classKey
          ? slotLookup.get(`${derived.classKey}:${slotLevel}`)
          : null;
      const spontRemaining = spontSlot ? Math.max(0, Number(spontSlot.remaining) || 0) : null;
      const spontTotal = spontSlot ? Math.max(0, Number(spontSlot.total) || 0) : null;

      const isBreath = Boolean(spell._breathWeapon);
      const castable = isBreath
        ? true
        : isPrepared
        ? preparedCount > 0
        : isInvocation
          ? true
          : (isSpontaneous || isDomain) && spontTotal != null && spontTotal > 0
            ? spontRemaining > 0
            : true;

      if (!isBreath && levelFilter !== "all" && String(level) !== levelFilter) continue;
      if (onlyCastable && !castable) continue;
      if (searchQ) {
        const displayName = isWarlockBlastName(spell) || spell.id === ELDRITCH_BLAST_ATTACK_ID || spell.id === HEALING_BLAST_ATTACK_ID
          ? blastDisplayName
          : spell.name;
        const hay = `${displayName} ${spell.name} ${schoolLabel} ${derived.className || ""} ${spell._domain ? `domain ${spell._domain.domainName || ""}` : ""}`.toLowerCase();
        if (!hay.includes(searchQ)) continue;
      }

      const persistence = resolveSpellPersistence(spell, effCl);
      const rangeRaw = String(sys.range?.value ?? sys.range ?? persistence.headers.range ?? "").trim();
      const parsedRange = spellRangeFor(spell, rangeRaw, effCl);
      const areaInfo = persistence.area ?? (
        Number.isFinite(parsedRange.feet)
          ? resolveSpellPersistence(spell, effCl, { rangeFt: parsedRange.feet }).area
          : null
      );
      const isPersistentArea = Boolean(persistence.duration.isPersistent && areaInfo);
      let outOfRange = false;
      if (distanceFt !== null) {
        if (parsedRange.kind === "personal" && !isSelfTarget) outOfRange = true;
        else if (parsedRange.kind === "touch" && distanceFt > reachFt) outOfRange = true;
        else if (Number.isFinite(parsedRange.feet) && parsedRange.feet !== null && distanceFt > parsedRange.feet) outOfRange = true;
      }

      const rawDesc = _rawDescription(spell);
      const touchType = detectSpellTouchAttack(rawDesc);

      const entry = {
        id: spell.id,
        name: isWarlockBlastName(spell) || spell.id === ELDRITCH_BLAST_ATTACK_ID || spell.id === HEALING_BLAST_ATTACK_ID
          ? blastDisplayName
          : spell.name,
        img: spell.img || "icons/svg/daze.svg",
        level,
        slotLevel,
        school: schoolLabel,
        className: isBreath ? "Breath Weapon" : isDomain ? `${spell._domain.domainName} Domain` : (derived.className || ""),
        showClass: isBreath || isDomain || (summary.length > 1 && Boolean(derived.className)),
        isBreathWeapon: isBreath,
        castLabel: isBreath ? "Breathe" : "Cast",
        isDomain,
        castingTime: String(sys.castingTime || persistence.headers["casting time"] || "").trim(),
        rangeLabel: parsedRange.label || rangeRaw,
        areaLabel: areaInfo?.label || "",
        durationLabel: isPersistentArea ? formatRemainingDuration(persistence.duration.rounds, persistence.duration.label) : "",
        isPersistentArea,
        isPaintable: Boolean(areaInfo?.paintable),
        outOfRange,
        dc: effDc,
        hasDcShift: tempDc !== 0 && effDc !== null,
        saveAbbr,
        halfOnSave: Boolean(derived.halfOnSave),
        failureChance: Math.max(0, Math.floor(Number(derived.failureChance) || 0)),
        forbiddenSchool: Boolean(derived.forbiddenSchool),
        grappledSomatic: Boolean(derived.grappledSomatic),
        isPrepared,
        isSpontaneous,
        preparedCount,
        canPrepareMore,
        preparePlusTitle,
        spontRemaining,
        spontTotal,
        hasSpontSlots: spontTotal != null && spontTotal > 0,
        castable,
        metamagic: _activeMetamagicTags(sys),
        touchType,
        touchLabel: touchType === "ranged" ? `Ranged Touch ${formatSigned(rangedTouchBonus)}` : touchType === "melee" ? `Melee Touch ${formatSigned(meleeTouchBonus)}` : "",
        expanded: this.state.expandedSpellId === spell.id,
        descriptionHtml: rawDesc || "<p><em>No description.</em></p>",
      };

      if (!groupsMap.has(level)) groupsMap.set(level, []);
      groupsMap.get(level).push(entry);
    }

    const spellGroups = [...groupsMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, spells]) => ({
        level,
        label: level === 0 ? "Cantrips / Orisons (0)" : `Level ${level}`,
        spells,
      }));
    const breathGroupSpells = (groupsMap.get(0) || []).filter((spell) => spell.isBreathWeapon);
    if (breathGroupSpells.length) {
      const zeroGroup = spellGroups.find((group) => group.level === 0);
      if (zeroGroup) zeroGroup.spells = zeroGroup.spells.filter((spell) => !spell.isBreathWeapon);
      spellGroups.unshift({
        level: "breath",
        label: "Breath Weapons",
        spells: breathGroupSpells,
      });
      if (zeroGroup && !zeroGroup.spells.length) {
        const idx = spellGroups.indexOf(zeroGroup);
        if (idx >= 0) spellGroups.splice(idx, 1);
      }
    }

    const levelTabs = [
      { key: "all", label: "All", active: levelFilter === "all" },
      ...[...levelsPresent].sort((a, b) => a - b).map((lvl) => ({
        key: String(lvl),
        label: String(lvl),
        active: levelFilter === String(lvl),
      })),
    ];

    const castDefensively = this._isCastDefensively(caster);
    const cannotCast = Boolean(caster.system?.details?.status?.conditions?.nauseated);

    const isGM = Boolean(game.user?.isGM);
    const activeSpellAreas = getActiveSpellAreas(canvas?.scene).map((rec) => {
      const hex = `#${(Number(rec.color) || 0x3a86ff).toString(16).padStart(6, "0")}`;
      return {
        id: rec.id,
        spellName: rec.spellName,
        casterName: rec.casterName,
        areaLabel: rec.area?.label || "",
        squareCount: Array.isArray(rec.squares) ? rec.squares.length : 0,
        durationText: formatRemainingDuration(rec.roundsRemaining, rec.durationLabel),
        colorHex: hex,
        canRemove: Boolean(isGM || (rec.userId && rec.userId === game.user?.id)),
      };
    });

    const targetSquareView = activeSquare
      ? {
          gx: activeSquare.gx,
          gy: activeSquare.gy,
          label: `Square (${activeSquare.gx}, ${activeSquare.gy})`,
        }
      : null;

    return foundry.utils.mergeObject(context, {
      hasCaster: true,
      canCast: Boolean(caster.isOwner || isGM),
      isGM,
      hasCanvas: Boolean(canvas?.ready && canvas?.scene),
      caster: {
        id: caster.id,
        name: casterToken?.name || caster.name,
        img: casterToken?.document?.texture?.src || caster.img || "icons/svg/mystery-man.svg",
        hpValue: Math.floor(Number(cHp.value) || 0),
        hpMax: Math.floor(Number(cHp.max) || 0),
        hpTemp: cTemp,
        hpNonlethal: cNonlethal,
        healthPct: cHealth.pct,
        healthClass: cHealth.cssClass,
        primaryCl: primaryCl + tempCl,
        hasCl: primaryCl > 0 || tempCl !== 0,
        concentrationLabel: formatSigned(concentration),
        asf,
        cannotCast,
        meleeTouchLabel: formatSigned(meleeTouchBonus),
        rangedTouchLabel: formatSigned(rangedTouchBonus),
        conditions: readActiveConditions(caster),
      },
      slotClasses,
      hasPowerPoints: powerPointsMax > 0,
      powerPointsCur,
      powerPointsMax,
      target: targetView,
      hasTarget: Boolean(targetView),
      targetSquare: targetSquareView,
      hasTargetSquare: Boolean(targetSquareView),
      distanceFt,
      hasDistance: distanceFt !== null,
      targetChoices: this._getTargetChoices(casterToken?.id ?? null),
      levelTabs,
      spellGroups,
      hasAnySpells: allSpells.length > 0,
      hasFilteredSpells: spellGroups.length > 0,
      activeSpellAreas,
      hasActiveSpellAreas: activeSpellAreas.length > 0,
      state: {
        ...this.state,
        castDefensively,
        tempCl,
        tempDc,
      },
      history: this.history,
      hasHistory: this.history.length > 0,
      turn: this._getTurnState(caster, casterToken),
    });
  }

  /** @override */
  render(force = false, options = {}) {
    if (force || this.rendered) this._bindHooks();
    return super.render(force, options);
  }

  _bindHooks() {
    if (this._hooksBound) return;
    this._hooksBound = true;

    const register = (hook, fn) => {
      Hooks.on(hook, fn);
      this._boundHooks.push([hook, fn]);
    };
    const softRender = () => {
      if (this.rendered) this.render(false);
    };

    register("updateActor", (doc) => {
      const target = this._getTargetToken()?.actor;
      if (doc.uuid === this.casterActorUuid || (target && doc.uuid === target.uuid)) softRender();
    });
    register("updateItem", (item) => {
      if (item?.actor?.uuid === this.casterActorUuid) softRender();
    });
    register("createItem", (item) => {
      if (item?.actor?.uuid === this.casterActorUuid) softRender();
    });
    register("deleteItem", (item) => {
      if (item?.actor?.uuid === this.casterActorUuid) softRender();
    });
    register("updateToken", (doc) => {
      if (doc.id === this.casterTokenId || doc.id === this.targetTokenId) softRender();
    });
    register("deleteToken", (doc) => {
      if (doc.id === this.targetTokenId) {
        this.targetTokenId = resolveDefaultTarget(this.casterTokenId, { allowSelf: true })?.id ?? null;
        softRender();
      } else if (doc.id === this.casterTokenId) {
        this.casterTokenId = null;
        softRender();
      }
    });
    register("targetToken", (user, token, targeted) => {
      if (user?.id !== game.user?.id) return;
      if (targeted && token?.id) {
        this.targetTokenId = token.id;
        this.targetSquare = null;
      } else if (!targeted && token?.id === this.targetTokenId) {
        this.targetTokenId = resolveDefaultTarget(this.casterTokenId, { allowSelf: true })?.id ?? null;
      }
      softRender();
    });
    register("controlToken", (token, controlled) => {
      if (!controlled || !token?.actor) return;
      if (!token.actor.isOwner && !game.user?.isGM) return;
      this.casterActorUuid = token.actor.uuid;
      this.casterTokenId = token.id;
      this.state.castDefensively = null;
      this.state.expandedSpellId = null;
      softRender();
    });
    register("updateCombat", softRender);
    register("createCombat", softRender);
    register("deleteCombat", softRender);
    register("updateCombatant", softRender);
    register("deleteCombatant", softRender);
    register("ctsSpellAreasChanged", softRender);
  }

  /** @override */
  close(options = {}) {
    cancelSpellSquarePicker();
    for (const [hook, fn] of this._boundHooks) {
      Hooks.off(hook, fn);
    }
    this._boundHooks = [];
    this._hooksBound = false;
    if (SpellcastingWindow._instance === this) SpellcastingWindow._instance = null;
    return super.close(options);
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);
    bindWindowTools(html?.[0] ?? html, this._getCasterActorSync(), {
      cast: async (proxy) => { this._magicProxy = proxy; await this._castSpell(proxy.id); },
      refresh: () => { if (this.rendered) this.render(false); },
    });

    html.on("change", ".cts-sw-target-select", (ev) => {
      this.targetTokenId = String(ev.currentTarget.value || "") || null;
      if (this.targetTokenId) this.targetSquare = null;
      this.render(false);
    });

    html.on("click", ".cts-sw-pick-square", async (ev) => {
      ev.preventDefault();
      if (this._casting || !canvas?.ready || !canvas?.scene) return;
      await this._pickTargetSquare();
    });

    html.on("click", ".cts-sw-clear-square", (ev) => {
      ev.preventDefault();
      this.targetSquare = null;
      this.render(false);
    });

    html.on("click", ".cts-sw-remove-area", async (ev) => {
      ev.preventDefault();
      const areaId = ev.currentTarget.dataset.areaId;
      if (areaId) await removeSpellArea(areaId);
    });

    html.on("click", ".cts-sw-clear-areas", async (ev) => {
      ev.preventDefault();
      await clearSpellAreas();
    });

    html.on("input", ".cts-sw-search", (ev) => {
      this.state.search = String(ev.currentTarget.value ?? "");
      this._searchCaret = ev.currentTarget.selectionStart ?? this.state.search.length;
      this.render(false);
    });

    if (this._searchCaret != null) {
      const input = html.find(".cts-sw-search")[0];
      if (input) {
        input.focus();
        try {
          input.setSelectionRange(this._searchCaret, this._searchCaret);
        } catch {
          /* ignore */
        }
      }
      this._searchCaret = null;
    }

    html.on("click", ".cts-sw-level-tab", (ev) => {
      ev.preventDefault();
      this.state.levelFilter = String(ev.currentTarget.dataset.level || "all");
      this.render(false);
    });

    html.on("change", ".cts-sw-temp-cl", (ev) => {
      this.state.tempCl = Math.floor(Number(ev.currentTarget.value) || 0);
      this.render(false);
    });

    html.on("change", ".cts-sw-temp-dc", (ev) => {
      this.state.tempDc = Math.floor(Number(ev.currentTarget.value) || 0);
      this.render(false);
    });

    html.on("change", ".cts-sw-defensive", (ev) => {
      this.state.castDefensively = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.on("change", ".cts-sw-spend-slot", (ev) => {
      this.state.spendSlot = Boolean(ev.currentTarget.checked);
    });

    html.on("change", ".cts-sw-only-castable", (ev) => {
      this.state.onlyCastable = Boolean(ev.currentTarget.checked);
      this.render(false);
    });

    html.on("click", ".cts-sw-toggle-desc", (ev) => {
      ev.preventDefault();
      const id = ev.currentTarget.dataset.spellId;
      this.state.expandedSpellId = this.state.expandedSpellId === id ? null : id;
      this.render(false);
    });

    html.on("click", ".cts-sw-open-sheet", async (ev) => {
      ev.preventDefault();
      const id = ev.currentTarget.dataset.spellId;
      const caster = await this._getCasterActor();
      const owned = caster?.items?.get(id);
      if (owned?.sheet) {
        owned.sheet.render(true);
        return;
      }
      const proxy = this._domainSpellProxies?.get(id);
      proxy?.sourceDoc?.sheet?.render(true);
    });

    html.on("click", ".cts-sw-prep-adj", async (ev) => {
      ev.preventDefault();
      const id = ev.currentTarget.dataset.spellId;
      const delta = Number(ev.currentTarget.dataset.delta) || 0;
      const caster = await this._getCasterActor();
      const spell = caster?.items?.get(id);
      if (!spell || (!caster.isOwner && !game.user?.isGM)) return;
      const cur = Math.max(0, Math.floor(Number(spell.system?.derived?.prepared ?? spell.system?.prepared) || 0));
      const requested = Math.max(0, cur + delta);
      const allowance = getPreparedSpellAllowance({
        spell,
        allSpells: [...caster.items],
        summary: caster.system?.spellcasting?.summary || [],
      });
      const next = clampPreparedSpellCount(requested, allowance);
      if (delta > 0 && next === cur && allowance.enforced) {
        ui.notifications?.warn(formatPreparedLimitMessage(allowance));
        return;
      }
      if (next > cur && specialistSlotMisused(caster, spell, next)) {
        ui.notifications?.warn("The remaining slot at this level is reserved for your specialist school.");
        if (!game.user?.isGM) return;
      }
      if (next !== cur) await spell.update({ "system.prepared": next });
    });

    html.on("click", ".cts-sw-cast", async (ev) => {
      ev.preventDefault();
      if (this._casting) return;
      const id = ev.currentTarget.dataset.spellId;
      await this._castSpell(id);
    });

    html.on("click", ".cts-sw-touch-roll", async (ev) => {
      ev.preventDefault();
      if (this._casting) return;
      const mode = ev.currentTarget.dataset.mode === "ranged" ? "ranged" : "melee";
      const spellName = ev.currentTarget.dataset.spellName || "";
      await this._rollTouchAttack(mode, spellName);
    });

    html.on("click", ".cts-sw-clear-log", (ev) => {
      ev.preventDefault();
      this.history = [];
      this.render(false);
    });

    html.on("click", ".cts-sw-end-turn", async (ev) => {
      ev.preventDefault();
      await this._endTurn();
    });
  }

  async _postChat(caster, casterToken, { flavor, content, rolls = [] }) {
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const speaker = ChatMessageDoc.getSpeaker({ actor: caster, token: casterToken?.document ?? casterToken });
    const messageData = { speaker, rolls, flavor, content };
    let messageMode;
    try {
      messageMode = game.settings.get("core", "messageMode");
    } catch {
      try {
        messageMode = game.settings.get("core", "rollMode");
      } catch {
        messageMode = undefined;
      }
    }
    if (typeof ChatMessageDoc.applyMode === "function") {
      ChatMessageDoc.applyMode(messageData, messageMode);
    } else if (typeof ChatMessageDoc.applyRollMode === "function" && messageMode) {
      ChatMessageDoc.applyRollMode(messageData, messageMode);
    }
    return ChatMessageDoc.create(messageData, messageMode ? { messageMode } : undefined);
  }

  async _rollTouchAttack(mode, spellName = "") {
    this._casting = true;
    try {
      const caster = await this._getCasterActor();
      if (!caster || (!caster.isOwner && !game.user?.isGM)) return;
      const casterToken = this._getCasterToken();
      const targetToken = this._getTargetToken();
      const target = targetToken?.actor ?? null;

      const knowledgeDevotion = await resolveKnowledgeDevotion(caster, target);
      const knowledgeDevotionBonus = Math.max(0, Math.floor(Number(knowledgeDevotion.bonus) || 0));
      const bonus = touchAttackBonus(caster, mode, { bonus: knowledgeDevotionBonus });
      await consumeOneShot(caster);

      const roll = new foundry.dice.Roll(`1d20 ${bonus >= 0 ? "+" : "-"} ${Math.abs(bonus)}`);
      await roll.evaluate();
      const natural = roll.terms?.find((t) => t.faces === 20)?.results?.[0]?.result ?? roll.total;

      const label = mode === "ranged" ? "Ranged Touch Attack" : "Melee Touch Attack";
      const title = spellName ? `${spellName} — ${label}` : label;
      let outcomeClass = "cast";
      let outcomeLabel = "ROLLED";
      let vsNote = "";

      if (target) {
        const def = getTargetDefense(target.system, { isRanged: mode === "ranged", isTouch: true, acMode: "touch" });
        const hit = natural !== 1 && (natural === 20 || roll.total >= def.touch);
        outcomeClass = hit ? "hit" : "miss";
        outcomeLabel = natural === 20 ? "NAT 20 HIT" : natural === 1 ? "NAT 1 MISS" : hit ? "HIT" : "MISS";
        vsNote = _canSeeExactStats(target) ? ` vs Touch AC ${def.touch}` : " vs Touch AC";
      }

      const rawTouchTarget = targetToken?.name || target?.name || "";
      const visibleTouchTarget = target ? (getVisibleCreatureName(target, { token: targetToken?.document ?? targetToken }) || rawTouchTarget) : rawTouchTarget;
      const touchTargetHtml = targetToken ? formatCreatureNameHtml(targetToken.name, { actor: target, token: targetToken }) : "";

      this._pushHistory({
        id: foundry.utils.randomID(),
        title,
        targetName: visibleTouchTarget || "No target",
        outcomeClass,
        outcomeLabel,
        summary: `<strong>${roll.total}</strong> <small>(d20: ${natural}, ${formatSigned(bonus)})${_escapeHtml(vsNote)}</small>`,
        notesText: knowledgeDevotion.note || "",
      });

      const devotionNote = knowledgeDevotion.note ? `<p>${_escapeHtml(knowledgeDevotion.note)}</p>` : "";
      const content = `<div class="cts-dnd-35 chat-card"><h3>${_escapeHtml(title)}</h3>` +
        (targetToken ? `<p>Target: <strong>${touchTargetHtml}</strong></p>` : "") +
        `<p><strong>${outcomeLabel}</strong> — <strong>${roll.total}</strong> (d20: ${natural}, ${formatSigned(bonus)})${_escapeHtml(vsNote)}</p>` +
        devotionNote +
        `</div>`;

      await this._postChat(caster, casterToken, {
        flavor: `${_escapeHtml(casterToken?.name || caster.name)}: ${_escapeHtml(title)}`,
        content,
        rolls: [roll],
      });
    } finally {
      this._casting = false;
      if (this.rendered) this.render(false);
    }
  }

  async _pickWithMinimize(opts, pickerFn = pickSpellSquare) {
    const el = this.element instanceof HTMLElement ? this.element : this.element?.[0] ?? null;
    if (el) {
      const prevDisplay = el.style.display;
      el.style.display = "none";
      try {
        return await pickerFn(opts);
      } finally {
        el.style.display = prevDisplay;
      }
    }
    const wasMinimized = Boolean(this._minimized);
    try {
      if (!wasMinimized && typeof this.minimize === "function") await this.minimize();
    } catch {
      /* ignore */
    }
    try {
      return await pickerFn(opts);
    } finally {
      try {
        if (!wasMinimized && this.rendered && typeof this.maximize === "function") await this.maximize();
      } catch {
        /* ignore */
      }
    }
  }

  async _pickTargetSquare() {
    const casterToken = this._getCasterToken();
    const picked = await this._pickWithMinimize({ casterToken });
    if (!picked) return;
    this.targetTokenId = null;
    this.targetSquare = {
      gx: picked.gx,
      gy: picked.gy,
      angleDeg: picked.angleDeg,
      sceneId: picked.sceneId,
    };
    if (this.rendered) this.render(false);
  }

  async _castSpell(spellId) {
    this._casting = true;
    try {
      const caster = await this._getCasterActor();
      if (!caster) return;
      if (!caster.isOwner && !game.user?.isGM) {
        ui.notifications.warn("You do not have permission to cast spells for this actor.");
        return;
      }
      const spell = await this._resolveCastSpell(caster, spellId);
      if (!spell) return;
      if (spell._breathWeapon || isBreathWeaponItem(spell)) {
        await this._castBreathWeapon(caster, spell._breathWeapon ? spell.sourceItem || spell : spell);
        return;
      }
      const blastKind = warlockSpellCastKind(spell, caster);
      if (blastKind) {
        await this._castWarlockBlast(caster, spell, blastKind);
        return;
      }
      const subUse = canManifest(caster, spell) ? (await import("../utils/subsystems-psionics.mjs")).manifestPower
        : mayInvoke(caster, spell) ? (await import("../utils/subsystems-warlock.mjs")).windowInvocation(caster, spell) : null;
      if (subUse) {
        const tok = this._getTargetToken();
        const sq = this.targetSquare && canvas?.scene?.id === this.targetSquare.sceneId ? this.targetSquare : null;
        await subUse(caster, spell, {
          free: !this.state.spendSlot, mlBonus: Number(this.state.tempCl) || 0, dcBonus: Number(this.state.tempDc) || 0,
          targets: tok?.actor ? [{ actor: tok.actor, token: tok }] : null, square: sq, wrap: (fn) => this._pickWithMinimize({}, fn),
        });
        return;
      }
      if (this.state.spendSlot && spell._domain && Math.max(0, Math.floor(Number(spell._domain.remaining) || 0)) <= 0) {
        ui.notifications.warn(`${spell.name} has already been cast today. Domain spells renew after rest.`);
        return;
      }

      const casterToken = this._getCasterToken();
      const targetToken = this._getTargetToken();
      const target = targetToken?.actor ?? null;
      const casterName = casterToken?.name || caster.name;
      const activeSquare = this.targetSquare && canvas?.scene?.id === this.targetSquare.sceneId
        ? this.targetSquare
        : null;

      const sys = spell.system || {};
      const derived = sys.derived || {};
      const level = Math.max(0, Math.floor(Number(sys.spellLevel) || 0));
      const slotLevel = Number(derived.slotLevel ?? level);
      const tempCl = Math.floor(Number(this.state.tempCl) || 0);
      const tempDc = Math.floor(Number(this.state.tempDc) || 0);
      const effCl = Math.max(0, Math.floor(Number(derived.casterLevel) || 0) + tempCl);
      const effDc = derived.dc != null ? Math.floor(Number(derived.dc)) + tempDc : null;
      const schoolRaw = String(sys.school || "").trim();

      const spendThis = this.state.spendSlot || Boolean(spell._converted);
      const magicCast = await beginCast(caster, spell, { spend: spendThis, cl: effCl || 1 });
      if (!magicCast) return;
      const basePersistence = resolveSpellPersistence(spell, effCl);
      const rangeRaw = String(sys.range?.value ?? sys.range ?? basePersistence.headers.range ?? "").trim();
      const parsedRange = spellRangeFor(spell, rangeRaw, effCl);
      let persistence = basePersistence.area || !Number.isFinite(parsedRange.feet)
        ? basePersistence
        : resolveSpellPersistence(spell, effCl, { rangeFt: parsedRange.feet });
      if (magicCast.skipArea) persistence = { ...persistence, area: null };

      // Resolve placement square(s) BEFORE spending slots/rolling so cancelling aborts cleanly.
      // Works for both persistent areas (e.g. Web, Grease) and instantaneous areas (e.g. Fireball, Burning Hands).
      let areaPlacement = null;
      let paintedSquares = null;
      let areaSquares = null;
      if (persistence.area?.paintable && canvas?.ready && canvas?.scene) {
        const painted = await this._pickWithMinimize(
          {
            spellName: spell.name,
            area: persistence.area,
            color: schoolColorHex(schoolRaw),
            casterToken,
            rangeFt: Number.isFinite(parsedRange.feet) ? parsedRange.feet : null,
          },
          paintSpellSquares,
        );
        if (!painted?.squares?.length) return;
        paintedSquares = painted.squares;
        areaSquares = painted.squares;
        areaPlacement = { origin: painted.origin, angleDeg: 0, targetSq: painted.origin, squares: painted.squares };
      } else if (persistence.area && canvas?.ready && canvas?.scene) {
        const casterSq = resolveTokenSquare(casterToken);
        const angleBetween = (from, to) => (
          from && to && (from.gx !== to.gx || from.gy !== to.gy)
            ? (Math.atan2(to.gy - from.gy, to.gx - from.gx) * 180) / Math.PI
            : 0
        );
        if (activeSquare) {
          const origin = persistence.area.fromCaster && casterSq ? casterSq : { gx: activeSquare.gx, gy: activeSquare.gy };
          const angleDeg = persistence.area.fromCaster && casterSq
            ? angleBetween(casterSq, activeSquare)
            : (Number(activeSquare.angleDeg) || 0);
          areaPlacement = { origin, angleDeg, targetSq: activeSquare };
        } else if (persistence.area.centeredOnCaster && !persistence.area.needsDirection && casterSq) {
          areaPlacement = { origin: casterSq, angleDeg: 0, targetSq: casterSq };
        } else if (targetToken) {
          const tgtSq = resolveTokenSquare(targetToken);
          if (tgtSq) {
            const origin = persistence.area.fromCaster && casterSq ? casterSq : tgtSq;
            const angleDeg = persistence.area.needsDirection ? angleBetween(casterSq ?? origin, tgtSq) : 0;
            areaPlacement = { origin, angleDeg, targetSq: tgtSq };
          }
        } else {
          const picked = await this._pickWithMinimize({
            spellName: spell.name,
            area: persistence.area,
            color: schoolColorHex(schoolRaw),
            casterToken,
            rangeFt: Number.isFinite(parsedRange.feet) ? parsedRange.feet : null,
          });
          if (!picked) return;
          areaPlacement = {
            origin: picked.origin,
            angleDeg: picked.angleDeg,
            targetSq: picked,
            squares: picked.squares ?? null,
          };
        }
        if (areaPlacement) {
          areaSquares = Array.isArray(areaPlacement.squares)
            ? areaPlacement.squares
            : resolveAreaSquares(areaPlacement.origin, persistence.area, { angleDeg: areaPlacement.angleDeg });
          areaPlacement.squares = areaSquares;
        }
      }

      const targetName = targetToken?.name
        || target?.name
        || (activeSquare ? `Square (${activeSquare.gx}, ${activeSquare.gy})` : "")
        || (areaPlacement?.targetSq ? `Square (${areaPlacement.targetSq.gx}, ${areaPlacement.targetSq.gy})` : "");
      const hasCreatureTarget = Boolean(targetToken || target);
      const visibleSpellTarget = hasCreatureTarget
        ? (getVisibleCreatureName(target, { token: targetToken?.document ?? targetToken }) || targetName)
        : targetName;
      const spellTargetHtml = targetName
        ? (hasCreatureTarget ? formatCreatureNameHtml(targetName, { actor: target, token: targetToken }) : _escapeHtml(targetName))
        : "";

      const rolls = [];
      const lines = [];
      const notes = [];
      let failed = false;

      const schoolLabel = CTSDND35.spellSchools[schoolRaw.toLowerCase()] || schoolRaw || "Spell";
      lines.push(
        `${_escapeHtml(schoolLabel)} ${level}` +
        `${derived.className ? ` · ${_escapeHtml(derived.className)}` : ""}` +
        `${effCl ? ` · CL ${effCl}` : ""}`,
      );
      if (targetName) lines.push(`Target: <strong>${spellTargetHtml}</strong>`);
      if (effDc != null) {
        const save = derived.saveAbility ? ` ${CTSDND35.saveAbbreviations[derived.saveAbility] || derived.saveAbility}` : "";
        const half = derived.halfOnSave ? " (half)" : "";
        lines.push(`Save DC <strong>${effDc}</strong>${_escapeHtml(save)}${half}`);
        notes.push(`DC ${effDc}${save}${half}`);
      }
      if (slotLevel !== level) lines.push(`Slot level ${slotLevel}`);
      if (derived.empower) lines.push("Empowered: multiply damage by 1.5");
      if (derived.forbiddenSchool) {
        lines.push("This school is forbidden for the specialist.");
        notes.push("Forbidden school");
      }
      if (derived.grappledSomatic) {
        lines.push("Grappled with somatic component: Concentration DC 20 + spell level, or use Still Spell.");
        notes.push("Grappled somatic");
      }

      let infusionSelections = null;
      if (infusionCastNeedsGearChoice(spell)) {
        const userTargets = [...(game.user?.targets ?? [])].filter((t) => t?.actor);
        let gearTargets = [];
        if (targetToken && target) {
          gearTargets = userTargets.length > 1 && userTargets.some((t) => t.id === targetToken.id)
            ? userTargets.map((t) => ({ actor: t.actor, token: t }))
            : [{ actor: target, token: targetToken }];
        } else if (userTargets.length) {
          gearTargets = userTargets.map((t) => ({ actor: t.actor, token: t }));
        }
        infusionSelections = await promptInfusionGearChoice({
          spell,
          targets: gearTargets,
          casterLevel: effCl || 1,
        });
        if (!infusionSelections) return;
      }

      if (spendThis) {
        if (derived.preparation === "domain" && derived.classKey) {
          const remaining = Math.max(0, Math.floor(Number(spell._domain?.remaining) || 0));
          if (remaining <= 0) {
            ui.notifications.warn(`${spell.name} has already been cast today. Domain spells renew after rest.`);
            return;
          }
          await this._spendDomainSlot(caster, derived.classKey, derived.className, slotLevel);
          lines.push(`Domain slot ${slotLevel} spent`);
          notes.push(`Spent L${slotLevel} domain slot`);
        } else if (derived.preparation === "prepared") {
          const count = Math.max(0, Math.floor(Number(derived.prepared) || 0));
          if (count <= 0) {
            lines.push("Not prepared.");
            notes.push("Not prepared");
          } else {
            if (typeof spell.update === "function") await spell.update(spendPreparedPatch(spell, count));
            lines.push(`Prepared remaining: ${count - 1}`);
            notes.push(`${count - 1} prep left`);
          }
        } else if (derived.preparation === "invocation") {
          lines.push("Invocation: usable at will. No spell slot spent.");
          notes.push("At will");
        } else if ((derived.preparation === "spontaneous" || derived.preparation === "infusion") && derived.classKey && derived.classKey !== "combined") {
          const slot = String(slotLevel);
          if (derived.preparation === "infusion") {
            const intScore = Math.floor(Number(caster.system.abilities?.int?.effective ?? caster.system.abilities?.int?.value) || 0);
            const summary = (caster.system.spellcasting?.summary || []).find((row) => row.key === derived.classKey);
            const slotRow = (summary?.perDay || []).find((row) => String(row.level) === slot);
            if (intScore < 10 + Number(slot)) {
              ui.notifications.warn(`Intelligence ${intScore} is too low for a level ${slot} infusion.`);
              return;
            }
            if (slotRow && Number(slotRow.remaining) <= 0) {
              ui.notifications.warn(`No level ${slot} infusions remaining today.`);
              return;
            }
          }
          const stored = foundry.utils.deepClone(caster.system.spellcasting?.classes?.[derived.classKey] || {});
          stored.expended = stored.expended || {};
          stored.expended[slot] = Math.max(0, Math.floor(Number(stored.expended[slot]) || 0)) + 1;
          stored.className = stored.className || derived.className;
          await caster.update({ [`system.spellcasting.classes.${derived.classKey}`]: stored });
          lines.push(derived.preparation === "infusion" ? `Infusion use ${slot} spent` : `Spontaneous slot ${slot} spent`);
          notes.push(derived.preparation === "infusion" ? `Spent L${slot} infusion` : `Spent L${slot} slot`);
        }
      } else {
        notes.push("No slot spent");
      }

      if (derived.failureChance > 0) {
        const check = new foundry.dice.Roll("1d100");
        await check.evaluate();
        rolls.push(check);
        const asfFail = check.total <= derived.failureChance;
        if (asfFail) failed = true;
        lines.push(`Failure chance ${derived.failureChance}%: rolled <strong>${check.total}</strong> — ${asfFail ? "spell fails" : "spell succeeds"}`);
        notes.push(`ASF ${check.total}/${derived.failureChance}% ${asfFail ? "FAIL" : "ok"}`);
      }

      if (this._isCastDefensively(caster)) {
        const skill = Math.floor(Number(caster.system.skills?.con?.total) || 0) + defensiveCastingBonus(caster);
        const dc = Math.floor(Number(derived.concentrationDc) || 15 + slotLevel);
        const conc = new foundry.dice.Roll(`1d20 ${skill >= 0 ? "+" : "-"} ${Math.abs(skill)}`);
        await conc.evaluate();
        rolls.push(conc);
        const ok = conc.total >= dc;
        if (!ok) failed = true;
        lines.push(`Defensive casting: <strong>${conc.total}</strong> vs DC ${dc} — ${ok ? "maintained" : "spell lost"}`);
        notes.push(`Conc ${conc.total} vs ${dc} ${ok ? "ok" : "FAIL"}`);
      }

      if (await commitCast(magicCast, lines, rolls, failed)) { failed = true; notes.push("Countered"); }
      const penetration = Math.floor(Number(derived.spellPenetration) || 0);
      const hasAreaCoverage = Boolean(areaSquares?.length);
      const targetSr = !hasAreaCoverage && target ? Math.max(0, Math.floor(Number(target.system?.attributes?.sr?.value) || 0)) : 0;
      let srResisted = false;
      if (!magicCast.auto && (effCl || penetration) && (hasAreaCoverage || !target || targetSr > 0)) {
        const srBonus = effCl + penetration;
        const srRoll = new foundry.dice.Roll(`1d20 ${srBonus >= 0 ? "+" : "-"} ${Math.abs(srBonus)}`);
        await srRoll.evaluate();
        rolls.push(srRoll);
        if (targetSr > 0) {
          const beat = srRoll.total >= targetSr;
          if (!beat && sys.spellResistance !== false) srResisted = true;
          const srText = _canSeeExactStats(target) ? ` vs SR ${targetSr}` : " vs SR";
          lines.push(`Spell resistance check: <strong>${srRoll.total}</strong>${srText} — ${beat ? "penetrated" : "resisted"}`);
          notes.push(`SR ${srRoll.total}${srText} ${beat ? "OK" : "RESIST"}`);
        } else {
          lines.push(`Spell resistance check: <strong>${srRoll.total}</strong> (1d20 + CL ${effCl}${penetration ? ` + ${penetration}` : ""})`);
          notes.push(`SR check ${srRoll.total}`);
        }
      }

      if (!failed && areaPlacement && persistence.isPersistentArea && canvas?.scene) {
        const record = buildSpellAreaRecord({
          spell,
          caster,
          casterToken,
          origin: areaPlacement.origin,
          angleDeg: areaPlacement.angleDeg,
          area: persistence.area,
          duration: persistence.duration,
          squares: areaPlacement.squares ?? null,
        });
        if (record.squares.length) {
          Object.assign(record, { casterLevel: effCl, saveDc: effDc });
          magicCast.magic.areaId = record.id;
          const saveRes = await addSpellArea(record, canvas.scene);
          if (saveRes?.ok) {
            const durText = formatRemainingDuration(record.roundsRemaining, record.durationLabel);
            const sqWord = record.squares.length === 1 ? "square" : "squares";
            lines.push(
              `Persistent area drawn: <strong>${_escapeHtml(persistence.area.label)}</strong> ` +
              `(${record.squares.length} ${sqWord}${durText ? ` · ${_escapeHtml(durText)}` : ""})`,
            );
            notes.push(`Area: ${record.squares.length} ${sqWord} (${durText})`);
          }
        }
      } else if (!failed && paintedSquares?.length) {
        flashSpellArea(paintedSquares, { color: schoolColorHex(schoolRaw), origin: areaPlacement?.origin ?? null });
        const sqWord = paintedSquares.length === 1 ? "square" : "squares";
        lines.push(`Painted coverage: <strong>${paintedSquares.length} ${sqWord}</strong>.`);
        notes.push(`Painted ${paintedSquares.length} sq`);
      } else if (!failed && hasAreaCoverage && persistence.area) {
        flashSpellArea(areaSquares, { color: schoolColorHex(schoolRaw), origin: areaPlacement?.origin ?? null });
        const sqWord = areaSquares.length === 1 ? "square" : "squares";
        lines.push(`Area: <strong>${_escapeHtml(persistence.area.label)}</strong> (${areaSquares.length} ${sqWord})`);
        notes.push(`Area: ${areaSquares.length} ${sqWord}`);
      }

      if (!failed && !srResisted) {
        const userTargets = [...(game.user?.targets ?? [])].filter((t) => t?.actor);
        let autoTargets = [];
        if (hasAreaCoverage) {
          const areaHits = tokensInSquares(areaSquares, undefined, { casterToken, area: persistence.area });
          autoTargets = areaHits.map((t) => ({ actor: t.actor, token: t }));
        } else if (targetToken && target) {
          autoTargets = userTargets.length > 1 && userTargets.some((t) => t.id === targetToken.id)
            ? userTargets.map((t) => ({ actor: t.actor, token: t }))
            : [{ actor: target, token: targetToken }];
        } else if (userTargets.length) {
          autoTargets = userTargets.map((t) => ({ actor: t.actor, token: t }));
        }
        const autoRes = await applySpellAutomation({
          spell,
          caster,
          casterToken,
          targets: autoTargets,
          casterLevel: effCl || 1,
          saveDc: effDc,
          rangeKind: parsedRange.kind,
          hasArea: hasAreaCoverage,
          magic: castOptions(magicCast, areaSquares),
        });
        await finishCast(magicCast, { targets: autoTargets, res: autoRes, defensive: this._isCastDefensively(caster) });
        if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
        if (autoRes.lines?.length) lines.push(...autoRes.lines);
        if (autoRes.notes?.length) notes.push(...autoRes.notes);
        const infusionRes = await applyInfusionItemCast({
          spell,
          caster,
          targets: autoTargets,
          casterLevel: effCl || 1,
          selections: infusionSelections,
        });
        if (infusionRes.lines?.length) lines.push(...infusionRes.lines);
        if (infusionRes.notes?.length) notes.push(...infusionRes.notes);
      }

      const snippet = spellSummarySnippet(_rawDescription(spell), 220);
      if (snippet) {
        lines.push(`<span class="notes">${_escapeHtml(snippet)}</span>`);
      }

      this._pushHistory({
        id: foundry.utils.randomID(),
        title: spell.name,
        targetName: visibleSpellTarget || "Area / Self",
        outcomeClass: failed ? "fumble" : "hit",
        outcomeLabel: failed ? "FAILED" : "CAST",
        summary: `<span>L${level} ${_escapeHtml(schoolLabel)}</span>`,
        notesText: notes.join(" · "),
      });

      const flavor = targetName
        ? `${_escapeHtml(casterName)} casts ${_escapeHtml(spell.name)} at ${spellTargetHtml}`
        : `${_escapeHtml(casterName)} casts ${_escapeHtml(spell.name)}`;
      const rendered = lines.map((l) => (/^<(div|ul|button)\b/i.test(String(l).trim()) ? l : `<p>${l}</p>`)).join("");
      const content = `<div class="cts-dnd-35 chat-card"><h3>${_escapeHtml(spell.name)}</h3>${rendered}</div>`;

      await this._postChat(caster, casterToken, { flavor, content, rolls });
    } finally {
      this._casting = false;
      if (this.rendered) this.render(false);
    }
  }

  _buildDomainSpellProxy(caster, entry, spellLookup, summary) {
    const owned = _actorSpellByName(caster, entry.name);
    const sourceDoc = owned || spellLookup.get(spellNameKey(entry.name)) || null;
    const sys = _plainSpellSystem(sourceDoc);
    sys.spellLevel = entry.level;
    sys.casterClass = entry.className || sys.casterClass || "";
    const derived = buildSpellDerived(sys, summary, caster.system || {});
    derived.preparation = "domain";
    derived.classKey = entry.classKey;
    derived.className = entry.className || derived.className;
    derived.slotLevel = entry.level;
    derived.casterLevel = entry.casterLevel || derived.casterLevel;
    if (derived.dc == null && entry.dc != null) derived.dc = entry.dc;
    sys.derived = derived;
    return {
      id: entry.id,
      name: entry.name,
      img: sourceDoc?.img || "icons/svg/daze.svg",
      type: "spell",
      system: sys,
      sourceDoc,
      _domain: entry,
    };
  }

  async _castBreathWeapon(caster, item) {
    const casterToken = this._getCasterToken();
    const targetToken = this._getTargetToken();
    const activeSquare = this.targetSquare && canvas?.scene?.id === this.targetSquare.sceneId
      ? this.targetSquare
      : null;
    const result = await castBreathWeapon({
      caster,
      casterToken,
      item,
      targetToken,
      targetSquare: activeSquare,
      pickArea: (opts) => this._pickWithMinimize(opts),
    });
    if (!result.ok) return;
    const casterName = casterToken?.name || caster.name;
    this._pushHistory({
      id: foundry.utils.randomID(),
      title: item.name,
      targetName: result.areaLabel || "Area",
      outcomeClass: "hit",
      outcomeLabel: "BREATH",
      summary: `<span>${_escapeHtml(result.areaLabel || item.name)}</span>`,
      notesText: (result.notes || []).join(" · "),
    });
    const rendered = (result.lines || []).map((line) => (/^<(div|ul|button)\b/i.test(String(line).trim()) ? line : `<p>${line}</p>`)).join("");
    await this._postChat(caster, casterToken, {
      flavor: `${_escapeHtml(casterName)} uses ${_escapeHtml(item.name)}`,
      content: `<div class="cts-dnd-35 chat-card"><h3>${_escapeHtml(item.name)}</h3>${rendered}</div>`,
      rolls: result.rolls || [],
    });
  }

  async _castWarlockBlast(caster, spell, kind) {
    const casterToken = this._getCasterToken();
    const targetToken = this._getTargetToken();
    const blastName = isWarlockBlastName(spell) || spell?.id === ELDRITCH_BLAST_ATTACK_ID || spell?.id === HEALING_BLAST_ATTACK_ID
      ? warlockBlastDisplayName(caster)
      : (spell?.name || warlockBlastDisplayName(caster));
    const result = await resolveWarlockBlastCast({
      caster,
      casterToken,
      targetToken,
      kind,
      spellName: blastName,
      asInvocation: Boolean(spell && !spell._warlockBlast),
      spellLevel: Math.max(1, Math.floor(Number(spell?.system?.spellLevel) || 1)),
    });
    if (!result.ok && !result.lines.length) return;

    const targetName = targetToken?.name || targetToken?.actor?.name || "";
    this._pushHistory({
      id: foundry.utils.randomID(),
      title: blastName,
      targetName: targetName || "No target",
      outcomeClass: result.hit ? "hit" : "miss",
      outcomeLabel: result.hit ? "HIT" : "MISS",
      summary: `<span>${result.hit ? `${/\bHeal \d+/.test(result.breakdown || "") ? "Heal" : "Dmg"} ${Math.max(0, Math.floor(Number(result.amount) || 0))}` : _escapeHtml((result.notes || []).join(" · ") || blastName)}</span>`,
      notesText: result.breakdown || (result.notes || []).join(" · "),
    });

    const flavor = targetName
      ? `${_escapeHtml(casterToken?.name || caster.name)} uses ${_escapeHtml(blastName)} on ${_escapeHtml(targetName)}`
      : `${_escapeHtml(casterToken?.name || caster.name)} uses ${_escapeHtml(blastName)}`;
    const rendered = (result.lines || []).map((line) => `<p>${line}</p>`).join("");
    await this._postChat(caster, casterToken, {
      flavor,
      content: `<div class="cts-dnd-35 chat-card"><h3>${_escapeHtml(blastName)}</h3>${rendered}</div>`,
      rolls: result.rolls || [],
    });
  }

  async _resolveCastSpell(caster, spellId) {
    if (this._magicProxy && this._magicProxy.id === spellId) return this._magicProxy;
    if (spellId === ELDRITCH_BLAST_ATTACK_ID || spellId === HEALING_BLAST_ATTACK_ID) {
      return buildWarlockCastEntries(caster).find((entry) => entry.id === spellId) || null;
    }
    const owned = caster?.items?.get(spellId);
    if (owned && isBreathWeaponItem(owned)) return breathWeaponSpellProxy(owned);
    if (owned) return owned;
    const monsterProxy = this._monsterCastProxies?.get(spellId);
    if (monsterProxy) return monsterProxy;
    const parsed = parseDomainSpellEntryId(spellId);
    if (!parsed || !caster) return null;
    const cached = this._domainSpellProxies?.get(spellId);
    if (cached) {
      const fresh = listCastableDomainSpells({
        domains: getActorDomains(caster),
        summary: caster.system?.spellcasting?.summary || [],
        storedClasses: caster.system?.spellcasting?.classes || {},
      }).find((row) => row.id === spellId);
      if (fresh) cached._domain = fresh;
      return cached;
    }
    const entry = listCastableDomainSpells({
      domains: getActorDomains(caster),
      summary: caster.system?.spellcasting?.summary || [],
      storedClasses: caster.system?.spellcasting?.classes || {},
    }).find((row) => row.id === spellId);
    if (!entry) return null;
    const lookup = await _loadSpellLookup();
    return this._buildDomainSpellProxy(caster, entry, lookup, caster.system?.spellcasting?.summary || []);
  }

  async _spendDomainSlot(caster, classKey, className, slotLevel) {
    const slot = String(slotLevel);
    const stored = foundry.utils.deepClone(caster.system.spellcasting?.classes?.[classKey] || {});
    stored.domainExpended = stored.domainExpended || {};
    stored.domainExpended[slot] = Math.max(0, Math.floor(Number(stored.domainExpended[slot]) || 0)) + 1;
    stored.className = stored.className || className;
    await caster.update({ [`system.spellcasting.classes.${classKey}`]: stored });
  }

  async _endTurn() {
    const combat = game.combat;
    if (!combat?.started || !combat.combatant) return;
    const caster = await this._getCasterActor();
    const turn = this._getTurnState(caster, this._getCasterToken());
    if (!turn.canEndTurn) {
      ui.notifications?.warn(turn.buttonTitle);
      return;
    }
    try {
      await combat.nextTurn();
    } catch (err) {
      console.warn("CTS 3.5e SRD | Could not end turn from Spellcasting Window.", err);
      ui.notifications?.warn("Could not advance the combat turn.");
    }
  }

  _pushHistory(entry) {
    this.history.unshift(entry);
    if (this.history.length > 12) this.history.length = 12;
  }
}

/**
 * Register Token HUD button for the Spellcasting Window.
 */
export function registerSpellcastingWindowHooks() {
  Hooks.on("renderTokenHUD", (hud, html) => {
    const token = hud?.object;
    if (!token?.actor) return;
    if (!token.actor.isOwner && !game.user?.isGM) return;

    const root = html instanceof HTMLElement ? html : html?.[0];
    if (!root || root.querySelector(".cts-hud-spell-window")) return;

    const col = root.querySelector(".col.right") ?? root.querySelector(".col.left") ?? root;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "control-icon cts-hud-spell-window";
    btn.title = game.i18n.localize("CTSDND35.SpellWindow.OpenHud");
    btn.setAttribute("data-tooltip", btn.title);
    btn.innerHTML = `<i class="fas fa-hat-wizard"></i>`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      SpellcastingWindow.open({ casterToken: token, caster: token.actor });
    });
    col.appendChild(btn);
  });
}
