/**
 * CTS 3.5e SRD — Item Document
 * Extends the base Item class to implement system-specific logic.
 */

import {
  classifyAttackMode,
  isAttackOutOfReach,
  composeDamageFormula,
  resolveActorReachFt,
  resolveIncomingDamage,
  tokenDistanceFt,
} from "../helpers/combat-resolution.mjs";
import { resolveKnowledgeDevotion } from "../helpers/knowledge-devotion.mjs";
import { breathWeaponLabel, isBreathWeaponItem } from "../helpers/breath-weapons.mjs";
import { halfDamage } from "../helpers/open-rules.mjs";
import {
  describeDamageRoll,
  mitigationSteps,
} from "../helpers/damage-breakdown.mjs";
import {
  clampPreparedSpellCount,
  getPreparedSpellAllowance,
  resolveClassCombatProgression,
} from "../helpers/combat-rules.mjs";
import {
  evaluateNat1Sequence,
  evaluateNat20Sequence,
  multiplyDamageFormula,
  resolveTargetDefenseForAttack,
} from "../helpers/crit-fumble.mjs";
import { concealmentNote } from "../helpers/lighting.mjs";
import { resolveItemLightSource } from "../helpers/light-sources.mjs";
import { normalizeTemplateSystem, parseDrString } from "../helpers/creature-templates.mjs";
import { featureIsToggleable } from "../helpers/feature-toggles.mjs";
import { normalizeCustomClassSpells } from "../helpers/spell-list.mjs";
import {
  invocationSpellItemData,
  isInvocationFeature,
} from "../helpers/special-classes.mjs";
import { hydrateClassSystem } from "../helpers/progression-rules.mjs";
import { normalizeWeaponSystem } from "../helpers/weapon-mode.mjs";
import {
  formatRemainingDuration,
  resolveSpellPersistence,
  schoolColorHex,
} from "../helpers/spell-area.mjs";
import { parseSpellRangeFt } from "../helpers/spell-range.mjs";
import {
  addSpellArea,
  buildSpellAreaRecord,
  flashSpellArea,
  paintSpellSquares,
  pickSpellSquare,
  resolveAreaSquares,
  resolveTokenSquare,
  tokensInSquares,
} from "../hooks/spell-areas.mjs";
import { applySpellAutomation } from "../hooks/spell-automation.mjs";
import {
  applyInfusionItemCast,
  infusionCastNeedsGearChoice,
  promptInfusionGearChoice,
} from "../hooks/infusion-cast.mjs";
import {
  armorCheckPenaltyBaseMagnitude,
  armorSpellFailurePercent,
  effectiveItemEnhancement,
  itemCanHaveStatuses,
  itemHasInfusionChoice,
  itemHasStatus,
  normalizeItemStatuses,
} from "../helpers/item-status.mjs";
import { postWarlockBlastChat, resolveWarlockBlastCast } from "../hooks/warlock-combat.mjs";
import { isWarlockBlastName, warlockBlastDisplayName, warlockSpellCastKind } from "../helpers/warlock-blast.mjs";
import { detectFlanking } from "../hooks/token-combat.mjs";
import { getHouseRules } from "../utils/house-rules.mjs";
import { formatLanguageList, racialLanguageProfile, raceKeyFromLabel } from "../helpers/languages.mjs";
import { buildChatCardFlags, parseDamageFromChatHtml } from "../helpers/chat-card-actions.mjs";
import { itemUsesCharges, spendCharge } from "../helpers/item-charges.mjs";
import { attachChatCardFlags } from "../hooks/chat-card-actions.mjs";
import { maybeDeckCast } from "../hooks/missing-features.mjs";
import { parsePoisonText } from "../helpers/poison-track.mjs";
import {
  applyAutoKill,
  applyBuiltinCritFumbleEffect,
  drawCritFumbleEffect,
  endActorTurnIfActive,
  getCritFumbleSettings,
  renderEffectHtml,
} from "../utils/crit-fumble-effects.mjs";

export class CTSDND35Item extends Item {

  /** @override */
  async _preUpdate(changed, options, user) {
    const res = await super._preUpdate(changed, options, user);
    if (res === false) return false;
    if (this.type === "spell" && this.actor && foundry.utils.hasProperty(changed, "system.prepared")) {
      const requested = foundry.utils.getProperty(changed, "system.prepared");
      const allowance = getPreparedSpellAllowance({
        spell: this,
        allSpells: [...this.actor.items],
        summary: this.actor.system?.spellcasting?.summary || [],
      });
      if (allowance.enforced) {
        foundry.utils.setProperty(changed, "system.prepared", clampPreparedSpellCount(requested, allowance));
      }
    }
    if (this.type === "template" && foundry.utils.hasProperty(changed, "system.drText")) {
      const rawDr = String(foundry.utils.getProperty(changed, "system.drText") || "").trim();
      const entries = rawDr
        ? rawDr.split(",").map((part) => parseDrString(part)).filter(Boolean)
        : [];
      foundry.utils.setProperty(changed, "system.dr", entries);
    }
    if (this.type === "equipment" && foundry.utils.hasProperty(changed, "system.service.conditionsText")) {
      const rawConds = String(foundry.utils.getProperty(changed, "system.service.conditionsText") || "").trim();
      const list = rawConds
        ? rawConds.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
        : [];
      foundry.utils.setProperty(changed, "system.service.conditions", list);
    }
    return res;
  }

  /** @override */
  prepareData() {
    super.prepareData();
  }

  /**
   * @override
   * Augment the item data with additional dynamic data.
   */
  prepareDerivedData() {
    const itemData = this;
    const systemData = itemData.system;

    systemData.quantity ??= 1;
    systemData.weight ??= 0;

    if (itemData.type === "buff") {
      systemData.active = systemData.active === true || systemData.active === "true";
      systemData.modifiers ??= {};
      systemData.modifierTypes ??= {};
      systemData.bonusType ??= "";
    }

    if (itemData.type === "feature") {
      systemData.toggleable = featureIsToggleable(itemData);
      systemData.active = systemData.active === true || systemData.active === "true";
      const storedConcealment = Number(systemData.concealment ?? systemData.modifiers?.concealment);
      systemData.concealment = Number.isFinite(storedConcealment) ? Math.max(0, Math.min(100, Math.floor(storedConcealment))) : 0;
      if (!systemData.concealment && systemData.toggleable && /^shadow blend$/i.test(String(itemData.name || "").trim())) {
        systemData.concealment = 50;
      }
    }

    if (itemData.type === "template") {
      Object.assign(systemData, normalizeTemplateSystem(systemData));
    }

    if (itemData.type === "race") {
      const profile = racialLanguageProfile(raceKeyFromLabel(itemData.name) || itemData.name);
      systemData.automaticLanguages ??= "";
      systemData.bonusLanguages ??= "";
      if (!String(systemData.automaticLanguages || "").trim()) {
        systemData.automaticLanguages = formatLanguageList(profile.automatic);
      }
      if (!String(systemData.bonusLanguages || "").trim()) {
        systemData.bonusLanguages = (profile.bonus || []).includes("Any")
          ? "Any (except secret languages such as Druidic)"
          : formatLanguageList(profile.bonus);
      }
    }

    if (itemCanHaveStatuses(itemData.type)) {
      systemData.statuses = normalizeItemStatuses(systemData.statuses);
      systemData.effectiveEnhancement = effectiveItemEnhancement(systemData);
      systemData.broken = itemHasStatus(systemData, "broken");
    }

    if (itemData.type === "armor") {
      systemData.equipped = systemData.equipped === true || systemData.equipped === "true";
      systemData.acBonus ??= 0;
      systemData.enhancement ??= 0;
      systemData.armorType ??= "light";
      if (systemData.speedPenalty === undefined) systemData.speedPenalty = null;
      systemData.checkPenalty = armorCheckPenaltyBaseMagnitude(systemData);
      systemData.arcaneSpellFailure = armorSpellFailurePercent(systemData);
    }

    if (["weapon", "equipment", "consumable"].includes(itemData.type)) {
      const source = resolveItemLightSource(itemData);
      systemData.isLightSource = Boolean(source);
      systemData.lightSourceResolved = source;
      if (itemData.type === "equipment") {
        systemData.equipped = systemData.equipped === true || systemData.equipped === "true";
      }
    }

    if (itemData.type === "weapon" || itemData.type === "attack") this._prepareWeaponData(systemData);
    if (itemData.type === "class") this._prepareClassData(systemData);
    if (itemData.type === "spell") this._prepareSpellData(systemData);
  }

  _prepareSpellData(systemData) {
    systemData.spellLevel = Math.max(0, Math.floor(Number(systemData.spellLevel) || 0));
    systemData.school ??= "";
    systemData.components ??= {};
    systemData.classLevels ??= "";
    if (systemData.save && typeof systemData.save === "object") {
      systemData.save.half = systemData.save.half === true || systemData.save.half === "true";
    }
  }

  _prepareWeaponData(systemData) {
    const asBool = (v) => v === true || v === "true";
    systemData.enhancement ??= 0;
    systemData.weaponSubtype ??= systemData.actionType === "rwak" ? "ranged" : "melee";
    normalizeWeaponSystem(this.name, systemData);
    systemData.proficient = systemData.proficient !== false && systemData.proficient !== "false";
    systemData.finesse = asBool(systemData.finesse);
    systemData.twoHanded = asBool(systemData.twoHanded);
    systemData.offHand = asBool(systemData.offHand);
    systemData.thrown = asBool(systemData.thrown);
    systemData.secondary = asBool(systemData.secondary);
    systemData.masterwork = asBool(systemData.masterwork);
    systemData.double = asBool(systemData.double);
    systemData.returning = asBool(systemData.returning);
    systemData.keen = asBool(systemData.keen) || itemHasInfusionChoice(systemData, "Keen");
    systemData.magic = asBool(systemData.magic);
    systemData.nonlethal = asBool(systemData.nonlethal);
    systemData.consumeAmmo = asBool(systemData.consumeAmmo);
  }

  _prepareClassData(systemData) {
    systemData.level ??= 0;
    systemData.hitDie ??= "d8";
    systemData.bab ??= "med";
    systemData.saves ??= { fort: "low", ref: "low", will: "low" };
    systemData.spellcasting ??= {};
    systemData.spellcasting.spellLists ??= "";
    systemData.spellcasting.customSpells = normalizeCustomClassSpells(systemData.spellcasting.customSpells);
    hydrateClassSystem(this.name, systemData);
    systemData.appliedProgression = resolveClassCombatProgression(this.name, systemData);
  }

  /**
   * Trigger a roll for this item (attack, damage, save, etc.)
   * @param {Event} event   The originating click event
   */
  async roll(event) {
    const item = this;
    const actor = this.actor;
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    const rawDesc = typeof item.system.description === "object"
      ? (item.system.description?.value ?? "")
      : (item.system.description || "");

    // If there's no actor, just display the item in chat
    if (!actor) {
      return ChatMessageDoc.create({
        content: `<h2>${esc(item.name)}</h2><p>${rawDesc}</p>`,
      });
    }

    if (isBreathWeaponItem(item)) return this._rollBreathWeapon(actor);
    if (item.type === "weapon" || item.type === "attack") return this._rollAttack(actor);
    if (item.type === "spell") return this._rollSpell(actor);
    if (item.type === "feature" && isInvocationFeature(item)) return this._rollInvocationFeature(actor);
    if (item.type === "consumable") {
      if (itemUsesCharges(item)) {
        const spent = spendCharge(item.system, 1);
        if (!spent.ok) {
          ui.notifications?.warn(`${item.name} has no charges left.`);
          return null;
        }
        await item.update({ "system.charges": spent.charges });
      } else {
        const qty = Math.max(0, Math.floor(Number(item.system?.quantity) || 0));
        if (qty > 0) await item.update({ "system.quantity": qty - 1 });
      }
    }

    const speaker = ChatMessageDoc.getSpeaker({ actor: actor });
    const content = `
      <div class="cts-dnd-35 chat-card">
        <header class="card-header">
          <img src="${esc(item.img)}" width="36" height="36" />
          <h3>${esc(item.name)}</h3>
        </header>
        <div class="card-content">
          <p>${rawDesc}</p>
        </div>
      </div>
    `;

    const messageData = { speaker, content };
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

  async _rollInvocationFeature(actor) {
    const className = String(this.system?.classSource || "").trim() || "Warlock";
    const existing = actor.items.find((item) => item.type === "spell" && item.name.toLowerCase() === this.name.toLowerCase());
    if (existing) return existing.roll();
    const data = invocationSpellItemData(this, className);
    const [spell] = await actor.createEmbeddedDocuments("Item", [data]);
    if (!spell) return null;
    return spell.roll();
  }

  async _rollBreathWeapon(actor) {
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    const speaker = ChatMessageDoc.getSpeaker({ actor });
    const rolls = [];
    const lines = [];
    const saveAbility = String(this.system.save?.ability || "ref").toLowerCase();
    const saveKey = saveAbility.startsWith("fort") ? "fort" : saveAbility.startsWith("will") ? "will" : "ref";
    const saveDc = this.system.save?.dc != null && this.system.save?.dc !== ""
      ? Math.floor(Number(this.system.save.dc))
      : null;
    const saveHalf = this.system.save?.half === true || this.system.save?.half === "true";
    const shape = this.system.breath?.shape || "";
    const size = Math.max(0, Math.floor(Number(this.system.breath?.size || this.system.range) || 0));
    const recharge = String(this.system.breath?.recharge || "");
    const formula = String(this.system.derived?.damageFormula || this.system.damageFormula || "").trim();
    const damageType = String(this.system.damageType || this.system.derived?.damageType || "");

    lines.push(breathWeaponLabel(this));
    if (shape && size) lines.push(`Area: <strong>${size} ft. ${esc(shape)}</strong>.`);
    if (this.system.description) {
      const plain = String(this.system.description).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (plain) lines.push(esc(plain));
    }

    let damageTotal = 0;
    if (formula && formula !== "0") {
      try {
        const damage = new foundry.dice.Roll(formula);
        await damage.evaluate();
        rolls.push(damage);
        damageTotal = Math.max(0, Math.floor(Number(damage.total) || 0));
        const typeNote = damageType ? ` ${esc(damageType)}` : "";
        lines.push(`Damage${typeNote}: <strong>${damageTotal}</strong> <small>(${esc(formula)})</small>`);
        if (saveHalf) lines.push(`Successful save: <strong>${halfDamage(damageTotal, true)}</strong> (half).`);
      } catch (err) {
        lines.push(`Damage formula could not be rolled (${esc(formula)}).`);
        console.warn("CTS 3.5e SRD | Breath weapon damage roll failed", err);
      }
    }

    if (saveDc != null) {
      const saveName = saveKey === "fort" ? "Fortitude" : saveKey === "will" ? "Will" : "Reflex";
      lines.push(`${saveName} DC <strong>${saveDc}</strong>${saveHalf ? " half" : ""}.`);
    }

    const targets = [...(globalThis.game?.user?.targets ?? [])].filter((token) => token?.actor);
    for (const token of targets) {
      const target = token.actor;
      const bonus = Math.floor(Number(target.system?.attributes?.savingThrows?.[saveKey]?.total) || 0);
      const saveRoll = new foundry.dice.Roll(`1d20 + ${bonus}`);
      await saveRoll.evaluate();
      rolls.push(saveRoll);
      const success = saveDc == null ? false : saveRoll.total >= saveDc;
      let taken = damageTotal;
      const energy = target.system?.attributes?.energy ?? {};
      if (damageTotal && damageType) {
        const reduced = resolveIncomingDamage({
          rawAmount: damageTotal,
          damageType,
          derived: this.system.derived || {},
          targetDefense: { dr: target.system?.attributes?.dr ?? [], energy },
        });
        taken = reduced.finalAmount;
        if (reduced.notes?.length) lines.push(`${esc(target.name)}: ${esc(reduced.notes.join(", "))}`);
      }
      if (success && saveHalf) taken = halfDamage(taken, true);
      else if (success && !saveHalf) taken = 0;
      lines.push(
        `${esc(target.name)} ${saveKey.toUpperCase()} <strong>${saveRoll.total}</strong> vs DC ${saveDc ?? "—"}: ${success ? "success" : "failure"}`
        + (damageTotal ? ` — <strong>${taken}</strong> damage` : ""),
      );
    }

    if (recharge) {
      if (/^\d+d\d+/i.test(recharge)) {
        const ready = new foundry.dice.Roll(recharge);
        await ready.evaluate();
        rolls.push(ready);
        lines.push(`Recharge: <strong>${ready.total}</strong> round${ready.total === 1 ? "" : "s"} (${esc(recharge)}).`);
      } else {
        lines.push(`Recharge: ${esc(recharge)}.`);
      }
    }

    const rendered = lines.map((line) => `<p>${line}</p>`).join("");
    const flags = buildChatCardFlags({
      kind: "attack",
      damage: damageTotal,
      saveAbility: saveDc != null ? saveKey : "",
      saveDc,
      saveHalf,
      actorUuid: actor.uuid,
      itemUuid: this.uuid,
    });
    const msg = await ChatMessageDoc.create({
      speaker,
      rolls,
      flavor: esc(this.name),
      content: `<div class="cts-dnd-35 chat-card"><h3>${esc(this.name)}</h3>${rendered}</div>`,
      flags: { "cts-dnd-35": { chatCard: flags } },
    });
    await attachChatCardFlags(msg, flags);
    return msg;
  }

  async _rollAttack(actor) {
    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    const derived = this.system.derived;
    const speaker = ChatMessageDoc.getSpeaker({ actor });
    if (!derived?.attackBonuses?.length) {
      return ChatMessageDoc.create({
        speaker,
        content: `<p>${esc(this.name)} has no derived attack. Open it from a character sheet.</p>`,
      });
    }

    const rolls = [];
    const lines = [];
    const hr = getHouseRules();
    const cfSettings = getCritFumbleSettings();
    const targetToken = game.user?.targets?.size ? Array.from(game.user.targets)[0] : null;
    const targetActor = targetToken?.actor ?? null;
    const targetDefense = targetActor
      ? resolveTargetDefenseForAttack(targetActor.system, this.system, {
          crittingUndeadConstructs: hr.crittingUndeadConstructs,
        })
      : null;
    const targetName = targetToken?.name || targetActor?.name || "";
    const showExactAc = Boolean(game.user?.isGM || targetActor?.isOwner);

    const attackMode = classifyAttackMode(this.system);
    const attackerTokenForReach = actor.getActiveTokens?.()?.[0] ?? null;
    const gridSize = canvas?.grid?.size || 100;
    const gridDist = Number(canvas?.scene?.grid?.distance) || 5;
    const distanceFt =
      attackerTokenForReach && targetToken
        ? tokenDistanceFt(attackerTokenForReach, targetToken, gridSize, gridDist)
        : null;
    const reachFt = resolveActorReachFt(actor);
    if (
      isAttackOutOfReach({
        isRanged: Boolean(attackMode.isRanged),
        distanceFt,
        reachFt,
      })
    ) {
      const warn =
        game.i18n?.format?.("CTSDND35.CombatWindow.OutOfReach", {
          name: this.name,
          distance: distanceFt,
          reach: reachFt,
        }) || `${this.name} is out of reach (${distanceFt} ft away, reach ${reachFt} ft).`;
      ui.notifications?.warn(warn);
      return null;
    }
    const flanked = !attackMode.isRanged && detectFlanking(actor);
    if (targetActor) {
      const acNote = showExactAc ? ` (${targetDefense.acLabel} ${targetDefense.ac})` : "";
      lines.push(`Target: <strong>${foundry.utils.escapeHTML(targetName)}</strong>${acNote}`);
    }
    if (!derived.proficient) lines.push("Not proficient: −4 on attacks.");
    if (derived.cannotAttack) lines.push("A current condition or total defense normally prevents attacks.");
    if (flanked) lines.push("Token positions show flanking.");
    if (actor.system?.details?.mount?.mounted && targetActor) {
      const mountId = actor.system.details.mount.actorId;
      const mount = game.actors?.get(mountId);
      const mountSize = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"].indexOf(mount?.system?.traits?.effectiveSize || mount?.system?.traits?.size || "lg");
      const targetSize = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"].indexOf(targetActor.system?.traits?.effectiveSize || targetActor.system?.traits?.size || "med");
      const targetMounted = Boolean(targetActor.system?.details?.mount?.mounted);
      if (!attackMode.isRanged && mountSize > targetSize && !targetMounted) {
        lines.push("Mounted against a smaller unmounted foe: +1.");
      }
    }
    for (const note of derived.notes || []) lines.push(note);
    const knowledgeDevotion = await resolveKnowledgeDevotion(actor, targetActor, { rolls });
    const knowledgeDevotionBonus = Math.max(0, Math.floor(Number(knowledgeDevotion.bonus) || 0));
    if (knowledgeDevotion.note) lines.push(knowledgeDevotion.note);

    let anyNat20Crit = false;
    let anyAutoKill = false;
    let fumbleEndedTurn = false;
    let attacksRolled = 0;
    let critExtraMult = 0;
    let critIgnoreDr = false;
    let critExtraDamage = 0;
    const critExtraDamageLabels = [];
    const attackerToken = attackerTokenForReach;
    const drawBtnAttrs =
      `data-cts-cf-attacker-uuid="${foundry.utils.escapeHTML(actor.uuid || "")}" ` +
      `data-cts-cf-item-uuid="${foundry.utils.escapeHTML(this.uuid || "")}" ` +
      `data-cts-cf-base-damage="${foundry.utils.escapeHTML(derived.baseDamageFormula || "")}"`;

    for (let i = 0; i < derived.attackBonuses.length; i++) {
      attacksRolled += 1;
      let bonus = derived.attackBonuses[i] + knowledgeDevotionBonus;
      if (flanked && !(derived.notes || []).some((note) => String(note).includes("Flanking"))) bonus += (hr.flankingBonus ?? 2);
      if (actor.system?.details?.mount?.mounted && targetActor && !attackMode.isRanged) {
        const mountId = actor.system.details.mount.actorId;
        const mount = game.actors?.get(mountId);
        const order = ["fine", "dim", "tiny", "sm", "med", "lg", "huge", "grg", "col"];
        const mountSize = order.indexOf(mount?.system?.traits?.effectiveSize || mount?.system?.traits?.size || "lg");
        const targetSize = order.indexOf(targetActor.system?.traits?.effectiveSize || targetActor.system?.traits?.size || "med");
        if (mountSize > targetSize && !targetActor.system?.details?.mount?.mounted) bonus += 1;
      }
      const roll = new foundry.dice.Roll(`1d20 + ${bonus}`);
      await roll.evaluate();
      rolls.push(roll);
      const natural = roll.terms.find((term) => term.faces === 20)?.results?.[0]?.result ?? 0;
      const isNat20 = natural === 20;
      const isNat1 = natural === 1;
      const isExpandedThreat = !isNat20 && !isNat1 && natural >= derived.threat;
      const critImmune = targetDefense ? targetDefense.critImmune : false;
      const fortification = targetDefense ? targetDefense.fortification : 0;

      if ((cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits || cfSettings.critConfirmDrawsTable || cfSettings.triple20AutoKill) && isNat20) {
        lines.push(`Attack ${i + 1}: <strong>${roll.total}</strong> — <span class="cts-cf-tag cts-cf-tag--crit">Natural 20! Critical Hit (×${derived.multiplier})</span>`);
        if (critImmune) {
          lines.push("Critical immune: the attack is a normal hit.");
          continue;
        }
        let stopped = false;
        if (fortification) {
          const fort = new foundry.dice.Roll("1d100");
          await fort.evaluate();
          rolls.push(fort);
          stopped = fort.total <= fortification;
          lines.push(`Fortification ${fortification}%: <strong>${fort.total}</strong> — ${stopped ? "critical negated" : "critical stands"}`);
        }
        if (stopped) continue;

        const confirm = new foundry.dice.Roll(`1d20 + ${bonus}`);
        await confirm.evaluate();
        rolls.push(confirm);
        const confirmNatural = confirm.terms.find((term) => term.faces === 20)?.results?.[0]?.result ?? 0;

        let thirdNatural = null;
        if (cfSettings.triple20AutoKill && confirmNatural === 20) {
          lines.push(`Confirm: <strong>${confirm.total}</strong> (<strong>Natural 20!</strong> Rolling 3rd die for auto-kill…)`);
          const third = new foundry.dice.Roll("1d20");
          await third.evaluate();
          rolls.push(third);
          thirdNatural = third.terms.find((term) => term.faces === 20)?.results?.[0]?.result ?? third.total;
          lines.push(`3rd die: <strong>${thirdNatural}</strong>`);
        }

        const seq = evaluateNat20Sequence({
          confirmNatural: cfSettings.triple20AutoKill ? confirmNatural : (confirmNatural === 20 ? 19 : confirmNatural),
          confirmTotal: confirm.total,
          targetAc: targetDefense ? targetDefense.ac : null,
          thirdNatural,
        });
        const confHit = confirmNatural !== 1 && (confirmNatural === 20 || (targetDefense ? confirm.total >= targetDefense.ac : false));
        anyNat20Crit = anyNat20Crit || Boolean(cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits || confHit);

        if (cfSettings.triple20AutoKill && seq.autoKill) {
          anyAutoKill = true;
          let killNote = "";
          if (targetActor && cfSettings.autoApplyKill) {
            const killRes = await applyAutoKill(targetActor, targetToken);
            killNote = killRes.ok
              ? ` ${foundry.utils.escapeHTML(targetName)} is slain (HP set to −10).`
              : ` (${foundry.utils.escapeHTML(killRes.error || "Apply kill manually.")})`;
          } else if (targetActor) {
            killNote = ` ${foundry.utils.escapeHTML(targetName)} is slain!`;
          }
          lines.push(`<div class="cts-cf-banner cts-cf-banner--kill">TRIPLE NATURAL 20 — AUTO-KILL!${killNote}</div>`);
          break;
        } else if (cfSettings.critConfirmDrawsTable && (confHit || (cfSettings.autoConfirmCrits && confirmNatural !== 1))) {
          if (confirmNatural !== 20) {
            const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
            lines.push(`Confirm: <strong>${confirm.total}</strong>${acStr} — <strong>Hit!</strong> Drawing critical effect.`);
          } else {
            lines.push("3rd die was not a 20 — 2nd natural 20 confirms! Drawing critical effect.");
          }
          const effect = await drawCritFumbleEffect("crit");
          if (effect?.roll) rolls.push(effect.roll);
          if (effect) {
            const autoRes = await applyBuiltinCritFumbleEffect("crit", effect, {
              attacker: actor,
              attackerToken,
              target: targetActor,
              targetToken,
              item: this,
              derived,
              attackBonus: bonus,
              applyExtraDamageNow: false,
            });
            if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
            if (autoRes.extraCritMult) critExtraMult += autoRes.extraCritMult;
            if (autoRes.ignoreDr) critIgnoreDr = true;
            if (autoRes.extraDamage) {
              critExtraDamage += autoRes.extraDamage;
              critExtraDamageLabels.push(`+${autoRes.extraDamage} ${autoRes.extraDamageLabel || "extra"}`);
            }
            lines.push(await renderEffectHtml("crit", effect, autoRes));
          }
        } else if (cfSettings.critConfirmDrawsTable && seq.needsManualConfirm) {
          lines.push(`Confirm: <strong>${confirm.total}</strong> (no target selected — if this hits target AC, draw critical effect)`);
          lines.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="crit" ${drawBtnAttrs}>Draw Critical Effect</button>`);
        } else if (cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits) {
          const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
          lines.push(`Confirm: <strong>${confirm.total}</strong>${acStr} — missed confirmation (still a critical hit ×${derived.multiplier}, no extra effect).`);
        } else if (confHit) {
          const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
          lines.push(`Confirm: <strong>${confirm.total}</strong>${acStr} — <strong>confirmed critical hit (×${derived.multiplier})!</strong>`);
        } else {
          const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
          lines.push(`Confirm: <strong>${confirm.total}</strong>${acStr} — not confirmed (normal hit).`);
        }
        continue;
      }

        if (cfSettings.nat1Fumble && isNat1) {
        lines.push(`Attack ${i + 1}: <strong>${roll.total}</strong> — <span class="cts-cf-tag cts-cf-tag--fumble">Natural 1 — FUMBLE!</span>`);
        if (cfSettings.fumbleConfirmDrawsTable) {
        const confirm = new foundry.dice.Roll(`1d20 + ${bonus}`);
        await confirm.evaluate();
        rolls.push(confirm);
        const seq = evaluateNat1Sequence({
          confirmTotal: confirm.total,
          targetAc: targetDefense ? targetDefense.ac : null,
        });

        if (seq.drawEffect) {
          const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
          lines.push(`Fumble check: <strong>${confirm.total}</strong>${acStr} — <strong>below AC!</strong> Drawing fumble effect.`);
          const effect = await drawCritFumbleEffect("fumble");
          if (effect?.roll) rolls.push(effect.roll);
          if (effect) {
            const autoRes = await applyBuiltinCritFumbleEffect("fumble", effect, {
              attacker: actor,
              attackerToken,
              target: targetActor,
              targetToken,
              item: this,
              derived,
              attackBonus: bonus,
            });
            if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
            lines.push(await renderEffectHtml("fumble", effect, autoRes));
          }
        } else if (seq.needsManualConfirm) {
          lines.push(`Fumble check: <strong>${confirm.total}</strong> (no target selected — if below target AC, draw fumble effect)`);
          lines.push(`<button type="button" class="cts-cf-draw-btn" data-cts-cf-kind="fumble" ${drawBtnAttrs}>Draw Fumble Effect</button>`);
        } else {
          const acStr = showExactAc && targetDefense ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
          lines.push(`Fumble check: <strong>${confirm.total}</strong>${acStr} — met/beat AC (no extra fumble effect).`);
        }
        }

        if (cfSettings.fumbleLosesTurn) {
          const remaining = derived.attackBonuses.length - i - 1;
          const lostNote = remaining > 0 ? ` (${remaining} remaining attack${remaining === 1 ? "" : "s"} lost)` : "";
          lines.push(`<div class="cts-cf-banner cts-cf-banner--fumble">You lose your turn!${lostNote}</div>`);
          fumbleEndedTurn = true;
          break;
        }
        continue;
      }

      const threat = isExpandedThreat || (!(cfSettings.nat20AutoCrit || cfSettings.autoConfirmCrits || cfSettings.critConfirmDrawsTable || cfSettings.triple20AutoKill) && isNat20);
      lines.push(`Attack ${i + 1}: <strong>${roll.total}</strong>${threat ? " — threat" : ""}${isNat1 ? " — natural 1" : ""}`);
      if (threat && critImmune) {
        lines.push("Critical immune: the threat is a normal hit.");
      } else if (threat) {
        let stopped = false;
        if (fortification) {
          const fort = new foundry.dice.Roll("1d100");
          await fort.evaluate();
          rolls.push(fort);
          stopped = fort.total <= fortification;
          lines.push(`Fortification ${fortification}%: <strong>${fort.total}</strong> — ${stopped ? "critical negated" : "critical stands"}`);
        }
        if (!stopped) {
          let threatConfirmed = false;
          if (cfSettings.autoConfirmCrits) {
            threatConfirmed = true;
            anyNat20Crit = true;
            lines.push(`Auto-confirmed critical (×${derived.multiplier}).`);
          } else {
            const confirm = new foundry.dice.Roll(`1d20 + ${bonus}`);
            await confirm.evaluate();
            rolls.push(confirm);
            const cNat = confirm.terms.find((t) => t.faces === 20)?.results?.[0]?.result ?? 0;
            if (targetDefense) {
              threatConfirmed = cNat !== 1 && (cNat === 20 || confirm.total >= targetDefense.ac);
              if (threatConfirmed) anyNat20Crit = true;
              const acStr = showExactAc ? ` vs ${targetDefense.acLabel} ${targetDefense.ac}` : "";
              lines.push(`Confirm: <strong>${confirm.total}</strong>${acStr} — ${threatConfirmed ? `<strong>confirmed (×${derived.multiplier})!</strong>` : "not confirmed"}`);
            } else {
              lines.push(`Confirm: <strong>${confirm.total}</strong> (critical ×${derived.multiplier} if this hits)`);
            }
          }
          if (threatConfirmed && cfSettings.critConfirmDrawsTable && cfSettings.expandedCritDrawsTable) {
            const effect = await drawCritFumbleEffect("crit");
            if (effect?.roll) rolls.push(effect.roll);
            if (effect) {
              const autoRes = await applyBuiltinCritFumbleEffect("crit", effect, {
                attacker: actor,
                attackerToken,
                target: targetActor,
                targetToken,
                item: this,
                derived,
                attackBonus: bonus,
                applyExtraDamageNow: false,
              });
              if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
              if (autoRes.extraCritMult) critExtraMult += autoRes.extraCritMult;
              if (autoRes.ignoreDr) critIgnoreDr = true;
              if (autoRes.extraDamage) {
                critExtraDamage += autoRes.extraDamage;
                critExtraDamageLabels.push(`+${autoRes.extraDamage} ${autoRes.extraDamageLabel || "extra"}`);
              }
              lines.push(await renderEffectHtml("crit", effect, autoRes));
            }
          }
        }
      }
    }

    const scene = actor.getActiveTokens?.()[0]?.document?.parent || canvas?.scene;
    const lightNote = concealmentNote(scene?.getFlag?.("cts-dnd-35", "lighting"), actor.system?.traits?.senses);
    if (lightNote) lines.push(lightNote);

    const skipDamage = anyAutoKill || (fumbleEndedTurn && attacksRolled === 1);
    const damageFormula = knowledgeDevotionBonus
      ? composeDamageFormula(derived.damageFormula, knowledgeDevotionBonus, 1)
      : derived.damageFormula;
    if (!skipDamage && damageFormula && damageFormula !== "0") {
      try {
        const damage = new foundry.dice.Roll(damageFormula);
        await damage.evaluate();
        rolls.push(damage);
        const targetDefense = targetActor
          ? { dr: targetActor.system?.attributes?.dr ?? [], energy: targetActor.system?.attributes?.energy ?? {} }
          : null;
        const reduced = targetDefense
          ? resolveIncomingDamage({
              rawAmount: damage.total,
              damageType: derived.damageType,
              derived,
              targetDefense,
            })
          : { finalAmount: Math.max(0, Math.floor(Number(damage.total) || 0)), notes: [] };
        const typeNote = derived.damageType ? ` ${esc(derived.damageType)}` : "";
        const lethal = derived.nonlethal ? " nonlethal" : "";
        const rollDetail = describeDamageRoll(damage, { formula: damageFormula, total: damage.total });
        const steps = targetDefense ? mitigationSteps(reduced) : [];
        const breakdown = [rollDetail, ...steps, `Total ${reduced.finalAmount}`].filter(Boolean).join(" · ");
        lines.push(`Damage${typeNote}${lethal}: <strong>${reduced.finalAmount}</strong> <small>(${esc(breakdown)})</small>`);

        if (anyNat20Crit && (derived.multiplier ?? 2) > 1) {
          const critMult = Math.max(2, Math.floor(Number(derived.multiplier) || 2)) + critExtraMult;
          const multBase = composeDamageFormula(
            derived.damageFormulaNoSneak || derived.damageFormula,
            knowledgeDevotionBonus,
            1,
          );
          let critFormula = multiplyDamageFormula(multBase, critMult, cfSettings.critDamageMode);
          if (derived.sneakDamageFormula) critFormula = `${critFormula} + ${derived.sneakDamageFormula}`;
          const critDamage = new foundry.dice.Roll(critFormula);
          await critDamage.evaluate();
          rolls.push(critDamage);
          const critRaw = Math.max(0, Math.floor(Number(critDamage.total) || 0)) + critExtraDamage;
          const critReduced = targetDefense
            ? resolveIncomingDamage({
                rawAmount: critRaw,
                damageType: derived.damageType,
                derived: critIgnoreDr ? { ...derived, ignoreDr: true } : derived,
                targetDefense,
              })
            : { finalAmount: critRaw };
          const critRollDetail = describeDamageRoll(critDamage, { formula: critFormula, total: critDamage.total });
          const critSteps = targetDefense ? mitigationSteps(critReduced) : [];
          const critExtraNote = critExtraDamageLabels.length ? critExtraDamageLabels.join(", ") : "";
          const critBreakdown = [critRollDetail, critExtraNote, ...critSteps, critIgnoreDr ? "DR ignored" : "", `Total ${critReduced.finalAmount}`]
            .filter(Boolean)
            .join(" · ");
          lines.push(`Critical Damage (×${critMult})${typeNote}${lethal}: <strong>${critReduced.finalAmount}</strong> <small>(${esc(critBreakdown)})</small>`);
        }
      } catch (err) {
        lines.push(`Damage formula could not be rolled (${esc(derived.damageFormula)}).`);
        console.warn("CTS 3.5e SRD | Damage roll failed", err);
      }
    }

    const concealment = targetActor
      ? Math.max(0, Math.floor(Number(targetActor.system?.attributes?.combat?.concealment) || 0))
      : 0;
    if (concealment) {
      const miss = new foundry.dice.Roll("1d100");
      await miss.evaluate();
      rolls.push(miss);
      lines.push(`Concealment ${concealment}%: rolled <strong>${miss.total}</strong> — ${miss.total <= concealment ? "miss" : "the attack can hit"}`);
    }
    const returning = this.system.returning === true || this.system.returning === "true";
    const consumeAmmo = !returning && (this.system.consumeAmmo === true || this.system.consumeAmmo === "true");
    if (this.system.ammoDamage) lines.push(`Ammunition damage: ${esc(this.system.ammoDamage)}`);
    if (consumeAmmo && Math.floor(Number(this.system.quantity) || 0) > 0) {
      const used = Math.max(1, attacksRolled);
      const left = Math.max(0, Math.floor(Number(this.system.quantity) || 0) - used);
      await this.update({ "system.quantity": left });
      lines.push(`Ammunition left: ${left}`);
    }
    const poison = parsePoisonText(`${this.system.description || ""} ${this.system.properties || ""} ${this.name}`);
    if (poison) {
      lines.push(`Poison: Fortitude DC ${poison.dc}, ${poison.damage} ${poison.ability.toUpperCase()}. A second save is due 1 minute later.`);
    }

    const renderedLines = lines.map((line) => {
      const trimmed = String(line).trim();
      return /^<(div|button)\b/i.test(trimmed) ? trimmed : `<p>${line}</p>`;
    });

    const attackHtml = `<div class="cts-dnd-35 chat-card"><h3>${esc(this.name)}</h3><p>${esc(derived.attackLabel)} · ${esc(derived.damageFormula)}</p>${renderedLines.join("")}</div>`;
    const parsedDamage = parseDamageFromChatHtml(attackHtml);
    const msg = await ChatMessageDoc.create({
      speaker,
      rolls,
      flavor: esc(this.name),
      content: attackHtml,
      flags: {
        "cts-dnd-35": {
          chatCard: buildChatCardFlags({
            kind: "attack",
            damage: parsedDamage.damage,
            critDamage: parsedDamage.critDamage,
            saveAbility: poison ? "fort" : "",
            saveDc: poison ? poison.dc : null,
            actorUuid: actor.uuid,
            itemUuid: this.uuid,
          }),
        },
      },
    });
    await attachChatCardFlags(msg, buildChatCardFlags({
      kind: "attack",
      damage: parsedDamage.damage,
      critDamage: parsedDamage.critDamage,
      saveAbility: poison ? "fort" : "",
      saveDc: poison ? poison.dc : null,
      actorUuid: actor.uuid,
      itemUuid: this.uuid,
    }));

    if (fumbleEndedTurn && cfSettings.autoEndTurn) {
      await endActorTurnIfActive(actor);
    }

    return msg;
  }

  async _rollSpell(actor, { skipDeck = false } = {}) {
    if (!skipDeck) {
      const drawn = await maybeDeckCast(actor, this);
      if (drawn && drawn.id !== this.id) return drawn._rollSpell(actor, { skipDeck: true });
    }
    const blastKind = warlockSpellCastKind(this, actor);
    if (blastKind) {
      const casterToken = actor?.getActiveTokens?.()?.[0] ?? null;
      const targetToken = [...(globalThis.game?.user?.targets ?? [])].find((t) => t?.actor) ?? null;
      const blastName = isWarlockBlastName(this) ? warlockBlastDisplayName(actor) : this.name;
      const result = await resolveWarlockBlastCast({
        caster: actor,
        casterToken,
        targetToken,
        kind: blastKind,
        spellName: blastName,
        asInvocation: true,
        spellLevel: Math.max(1, Math.floor(Number(this.system?.spellLevel) || 1)),
      });
      if (!result.ok && !result.lines.length) return null;
      return postWarlockBlastChat({ caster: actor, casterToken, title: blastName, result });
    }

    const ChatMessageDoc = foundry?.documents?.ChatMessage ?? globalThis.ChatMessage;
    const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
    const derived = this.system.derived || {};
    const speaker = ChatMessageDoc.getSpeaker({ actor });
    const rolls = [];
    const lines = [];
    const level = Math.floor(Number(this.system.spellLevel) || 0);
    const casterLevel = Math.floor(Number(derived.casterLevel) || 0);

    // If this is an area spell (persistent or instantaneous) cast while a scene canvas is active,
    // pick the target square before spending slots/rolling so cancelling aborts cleanly.
    const casterToken = actor?.getActiveTokens?.()?.[0] ?? null;
    const basePersistence = resolveSpellPersistence(this, casterLevel);
    const rangeRaw = String(this.system.range?.value ?? this.system.range ?? basePersistence.headers.range ?? "").trim();
    const parsedRange = parseSpellRangeFt(rangeRaw, casterLevel);
    const persistence = basePersistence.area || !Number.isFinite(parsedRange.feet)
      ? basePersistence
      : resolveSpellPersistence(this, casterLevel, { rangeFt: parsedRange.feet });
    let areaPlacement = null;
    let paintedSquares = null;
    let areaSquares = null;
    let castFailed = false;
    const runWithSheetMinimized = async (fn) => {
      const sheet = actor?.sheet;
      const el = sheet?.element instanceof HTMLElement ? sheet.element : sheet?.element?.[0] ?? null;
      if (el && sheet?.rendered) {
        const prevDisplay = el.style.display;
        el.style.display = "none";
        try {
          return await fn();
        } finally {
          el.style.display = prevDisplay;
        }
      }
      const shouldMinimize = Boolean(sheet?.rendered && !sheet._minimized && typeof sheet.minimize === "function");
      if (shouldMinimize) {
        try { await sheet.minimize(); } catch { /* ignore */ }
      }
      try {
        return await fn();
      } finally {
        if (shouldMinimize && sheet?.rendered && typeof sheet.maximize === "function") {
          try { await sheet.maximize(); } catch { /* ignore */ }
        }
      }
    };
    if (persistence.area?.paintable && globalThis.canvas?.ready && globalThis.canvas?.scene) {
      const painted = await runWithSheetMinimized(() => paintSpellSquares({
        spellName: this.name,
        area: persistence.area,
        color: schoolColorHex(this.system.school),
        casterToken,
        rangeFt: Number.isFinite(parsedRange.feet) ? parsedRange.feet : null,
      }));
      if (!painted?.squares?.length) return null;
      paintedSquares = painted.squares;
      areaSquares = painted.squares;
      areaPlacement = { origin: painted.origin, angleDeg: 0, squares: painted.squares };
    } else if (persistence.area && globalThis.canvas?.ready && globalThis.canvas?.scene) {
      const casterSq = resolveTokenSquare(casterToken);
      const targeted = [...(globalThis.game?.user?.targets ?? [])][0] ?? null;
      const angleBetween = (from, to) => (
        from && to && (from.gx !== to.gx || from.gy !== to.gy)
          ? (Math.atan2(to.gy - from.gy, to.gx - from.gx) * 180) / Math.PI
          : 0
      );
      if (persistence.area.centeredOnCaster && !persistence.area.needsDirection && casterSq) {
        areaPlacement = { origin: casterSq, angleDeg: 0 };
      } else if (targeted) {
        const tgtSq = resolveTokenSquare(targeted);
        if (tgtSq) {
          const origin = persistence.area.fromCaster && casterSq ? casterSq : tgtSq;
          const angleDeg = persistence.area.needsDirection ? angleBetween(casterSq ?? origin, tgtSq) : 0;
          areaPlacement = { origin, angleDeg };
        }
      } else {
        const picked = await runWithSheetMinimized(() => pickSpellSquare({
          spellName: this.name,
          area: persistence.area,
          color: schoolColorHex(this.system.school),
          casterToken,
          rangeFt: Number.isFinite(parsedRange.feet) ? parsedRange.feet : null,
        }));
        if (!picked) return null;
        areaPlacement = { origin: picked.origin, angleDeg: picked.angleDeg, squares: picked.squares ?? null };
      }
      if (areaPlacement) {
        areaSquares = Array.isArray(areaPlacement.squares)
          ? areaPlacement.squares
          : resolveAreaSquares(areaPlacement.origin, persistence.area, { angleDeg: areaPlacement.angleDeg });
        areaPlacement.squares = areaSquares;
      }
    }

    lines.push(`${esc(this.system.school || "Spell")} ${level}${derived.className ? ` · ${esc(derived.className)} CL ${derived.casterLevel}` : ""}`);
    if (derived.dc != null) {
      const save = derived.saveAbility ? ` ${derived.saveAbility}` : "";
      lines.push(`Save DC <strong>${derived.dc}</strong>${save}`);
    } else {
      lines.push("Save DC needs a spellcasting class on this actor.");
    }
    if (derived.slotLevel != null && derived.slotLevel !== level) lines.push(`Slot level ${derived.slotLevel}`);
    if (derived.empower) lines.push("Empowered: multiply damage by 1.5");
    if (derived.halfOnSave) lines.push("A successful save deals half damage.");
    if (derived.forbiddenSchool) lines.push("This school is forbidden for the specialist.");
    if (derived.grappledSomatic) lines.push("Grappled with a somatic component: Concentration DC 20 + spell level, or use Still Spell.");
    let infusionSelections = null;
    if (infusionCastNeedsGearChoice(this)) {
      const gearTargets = [...(globalThis.game?.user?.targets ?? [])]
        .filter((t) => t?.actor)
        .map((t) => ({ actor: t.actor, token: t }));
      infusionSelections = await promptInfusionGearChoice({
        spell: this,
        targets: gearTargets,
        casterLevel: casterLevel || 1,
      });
      if (!infusionSelections) return null;
    }

    if (derived.preparation === "prepared") {
      const count = Math.max(0, Math.floor(Number(derived.prepared) || 0));
      if (count <= 0) lines.push("Not prepared.");
      else {
        await this.update({ "system.prepared": count - 1 });
        lines.push(`Prepared remaining: ${count - 1}`);
      }
    } else if (derived.preparation === "invocation") {
      lines.push("Invocation: usable at will. No spell slot spent.");
    } else if ((derived.preparation === "spontaneous" || derived.preparation === "infusion") && derived.classKey && derived.classKey !== "combined") {
      const slot = String(derived.slotLevel ?? level);
      const summary = (actor.system.spellcasting?.summary || []).find((row) => row.key === derived.classKey);
      const slotRow = (summary?.perDay || []).find((row) => String(row.level) === slot);
      if (derived.preparation === "infusion") {
        const intScore = Math.floor(Number(actor.system.abilities?.int?.effective ?? actor.system.abilities?.int?.value) || 0);
        if (intScore < 10 + Number(slot)) {
          lines.push(`Intelligence ${intScore} is too low to use a level ${slot} infusion (needs ${10 + Number(slot)}).`);
          castFailed = true;
        } else if (slotRow && Number(slotRow.remaining) <= 0) {
          lines.push(`No level ${slot} infusions remaining today.`);
          castFailed = true;
        }
      }
      if (!castFailed) {
        const stored = foundry.utils.deepClone(actor.system.spellcasting?.classes?.[derived.classKey] || {});
        stored.expended = stored.expended || {};
        stored.expended[slot] = Math.max(0, Math.floor(Number(stored.expended[slot]) || 0)) + 1;
        stored.className = stored.className || derived.className;
        await actor.update({ [`system.spellcasting.classes.${derived.classKey}`]: stored });
        lines.push(derived.preparation === "infusion" ? `Infusion use ${slot} spent` : `Spontaneous slot ${slot} spent`);
      }
    }
    if (derived.failureChance > 0) {
      const check = new foundry.dice.Roll("1d100");
      await check.evaluate();
      rolls.push(check);
      const failed = check.total <= derived.failureChance;
      if (failed) castFailed = true;
      lines.push(`Failure chance ${derived.failureChance}%: rolled <strong>${check.total}</strong> — ${failed ? "spell fails" : "spell succeeds"}`);
    }
    const castDefensively = actor.system.attributes?.combat?.castDefensively === true || actor.system.attributes?.combat?.castDefensively === "true";
    if (castDefensively) {
      const skill = Math.floor(Number(actor.system.skills?.con?.total) || 0);
      const dc = Math.floor(Number(derived.concentrationDc) || 15 + level);
      const conc = new foundry.dice.Roll(`1d20 + ${skill}`);
      await conc.evaluate();
      rolls.push(conc);
      if (conc.total < dc) castFailed = true;
      lines.push(`Defensive casting: <strong>${conc.total}</strong> vs DC ${dc} — ${conc.total >= dc ? "maintained" : "spell lost"}`);
    }
    const penetration = Math.floor(Number(derived.spellPenetration) || 0);
    if (casterLevel || penetration) {
      const sr = new foundry.dice.Roll(`1d20 + ${casterLevel + penetration}`);
      await sr.evaluate();
      rolls.push(sr);
      lines.push(`Spell resistance check: <strong>${sr.total}</strong> (1d20 + CL ${casterLevel}${penetration ? ` + ${penetration}` : ""})`);
    }
    if (!castFailed && areaPlacement && persistence.isPersistentArea && globalThis.canvas?.scene) {
      const record = buildSpellAreaRecord({
        spell: this,
        caster: actor,
        casterToken,
        origin: areaPlacement.origin,
        angleDeg: areaPlacement.angleDeg,
        area: persistence.area,
        duration: persistence.duration,
        squares: areaPlacement.squares ?? null,
      });
      if (record.squares.length) {
        const saveRes = await addSpellArea(record, globalThis.canvas.scene);
        if (saveRes?.ok) {
          const durText = formatRemainingDuration(record.roundsRemaining, record.durationLabel);
          const sqWord = record.squares.length === 1 ? "square" : "squares";
          lines.push(
            `Persistent area drawn: <strong>${esc(persistence.area.label)}</strong> ` +
            `(${record.squares.length} ${sqWord}${durText ? ` · ${esc(durText)}` : ""})`,
          );
        }
      }
    } else if (!castFailed && paintedSquares?.length) {
      flashSpellArea(paintedSquares, { color: schoolColorHex(this.system.school), origin: areaPlacement?.origin ?? null });
      const sqWord = paintedSquares.length === 1 ? "square" : "squares";
      lines.push(`Painted coverage: <strong>${paintedSquares.length} ${sqWord}</strong>.`);
    } else if (!castFailed && areaSquares?.length && persistence.area) {
      flashSpellArea(areaSquares, { color: schoolColorHex(this.system.school), origin: areaPlacement?.origin ?? null });
      const sqWord = areaSquares.length === 1 ? "square" : "squares";
      lines.push(`Area: <strong>${esc(persistence.area.label)}</strong> (${areaSquares.length} ${sqWord})`);
    }
    if (!castFailed) {
      const hasAreaCoverage = Boolean(areaSquares?.length);
      const autoTargets = hasAreaCoverage
        ? tokensInSquares(areaSquares, undefined, { casterToken, area: persistence.area }).map((t) => ({ actor: t.actor, token: t }))
        : [...(globalThis.game?.user?.targets ?? [])]
            .filter((t) => t?.actor)
            .map((t) => ({ actor: t.actor, token: t }));
      const autoRes = await applySpellAutomation({
        spell: this,
        caster: actor,
        casterToken,
        targets: autoTargets,
        casterLevel: casterLevel || 1,
        saveDc: derived.dc != null ? Math.floor(Number(derived.dc)) : null,
        rangeKind: parsedRange.kind,
        hasArea: hasAreaCoverage,
      });
      if (autoRes.rolls?.length) rolls.push(...autoRes.rolls);
      if (autoRes.lines?.length) lines.push(...autoRes.lines);
      const infusionRes = await applyInfusionItemCast({
        spell: this,
        caster: actor,
        targets: autoTargets,
        casterLevel: casterLevel || 1,
        selections: infusionSelections,
      });
      if (infusionRes.lines?.length) lines.push(...infusionRes.lines);
    }
    const rendered = lines.map((line) => (/^<(div|ul|button)\b/i.test(String(line).trim()) ? line : `<p>${line}</p>`)).join("");
    const saveAbility = String(this.system.save?.ability || this.system.save || "").toLowerCase();
    const saveDc = derived.dc != null ? Math.floor(Number(derived.dc)) : (this.system.save?.dc != null ? Math.floor(Number(this.system.save.dc)) : null);
    const sr = Math.max(0, ...[...(globalThis.game?.user?.targets ?? [])].map((token) => Math.floor(Number(token.actor?.system?.attributes?.sr?.value) || 0)));
    const spellFlags = buildChatCardFlags({
      kind: "spell",
      saveAbility: ["fort", "ref", "will", "fortitude", "reflex"].includes(saveAbility)
        ? (saveAbility.startsWith("fort") ? "fort" : saveAbility.startsWith("ref") ? "ref" : "will")
        : "",
      saveDc,
      saveHalf: this.system.save?.half === true || this.system.save?.half === "true",
      sr,
      actorUuid: actor.uuid,
      itemUuid: this.uuid,
    });
    const msg = await ChatMessageDoc.create({
      speaker,
      rolls,
      flavor: esc(this.name),
      content: `<div class="cts-dnd-35 chat-card"><h3>${esc(this.name)}</h3>${rendered}</div>`,
      flags: { "cts-dnd-35": { chatCard: spellFlags } },
    });
    await attachChatCardFlags(msg, spellFlags);
    return msg;
  }
}
