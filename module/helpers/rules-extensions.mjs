/**
 * Extension points for actor preparation. Each rules area exports an object with
 * any of these optional functions. All run synchronously during prepareDerivedData
 * and must not touch Foundry globals without guarding them.
 *
 *   changes(actor, system)            -> [{ key, formula|value, bonusType?, condition?, note?, source }]
 *                                        Same shape as item Changes (see item-changes.mjs).
 *                                        Called twice (before and after abilities); keep it cheap.
 *   beforePrepare(actor, system)      -> runs first, before any derived math.
 *   afterAbilities(actor, system)     -> after ability modifiers are known.
 *   beforeCombatStats(actor, system)  -> after bonuses, before speed/AC/saves/BAB totals.
 *   afterCombatStats(actor, system)   -> after AC/saves/BAB/init totals.
 *   afterSkills(actor, system)
 *   afterSpellcasting(actor, system)  -> system.spellcasting.summary exists.
 *   attackContext(actor, system, ctx) -> mutate the shared buildWeaponDerived context.
 *   itemAttackContext(actor, system, ctx) -> per-weapon copy of ctx; ctx.item is the weapon.
 *   afterWeapon(actor, system, item)  -> item.system.derived is built.
 *   afterSpell(actor, system, item)   -> item.system.derived is built.
 *   afterPrepare(actor, system)       -> last.
 *
 * Shared derived state:
 *   system.attributes.changeTotals      totals of all active Changes
 *   system.attributes.situational       Changes with a vs:<tag> condition (read with situationalBonus)
 *   system.attributes.hp.adjustments    { reason: delta } temporary max-HP shifts, set from beforeCombatStats on.
 *                                       Written to stored HP (max and current) and reverted automatically.
 *   system.attributes.fastHealing / regeneration / regenerationBypass
 *   system.attributes.sneakDice
 *   actor.ctsAttackContext              the shared attack context
 * Persistent per-actor state for new features lives under system.rules.<area>.
 */

import monsters from "./ext/monsters-ext.mjs";
import combat from "./ext/combat-ext.mjs";
import classes from "./ext/classes-ext.mjs";
import magic from "./ext/magic-ext.mjs";
import gear from "./ext/gear-ext.mjs";
import progression from "./ext/progression-ext.mjs";
import subsystems from "./ext/subsystems-ext.mjs";
import world from "./ext/world-ext.mjs";

const EXTENSIONS = [
  ["monsters", monsters],
  ["progression", progression],
  ["gear", gear],
  ["classes", classes],
  ["combat", combat],
  ["magic", magic],
  ["subsystems", subsystems],
  ["world", world],
];

const reported = new Set();
function report(name, stage, err) {
  const id = `${name}.${stage}`;
  if (reported.has(id)) return;
  reported.add(id);
  console.error(`CTS 3.5e SRD | ${id} failed`, err);
}

export function runRulesStage(stage, actor, system, extra) {
  for (const [name, ext] of EXTENSIONS) {
    if (typeof ext?.[stage] !== "function") continue;
    try {
      ext[stage](actor, system, extra);
    } catch (err) {
      report(name, stage, err);
    }
  }
}

export function collectRulesChanges(actor, system) {
  const out = [];
  for (const [name, ext] of EXTENSIONS) {
    if (typeof ext?.changes !== "function") continue;
    try {
      const rows = ext.changes(actor, system);
      if (Array.isArray(rows)) out.push(...rows);
    } catch (err) {
      report(name, "changes", err);
    }
  }
  return out;
}
