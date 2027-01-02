/** Actor preparation hooks for progression. See ../rules-extensions.mjs. */
export default {
  afterCombatStats(actor, system) {
    const epic = Math.trunc(Number(system.attributes?.bab?.epic) || 0);
    if (epic && system.attributes.grapple) system.attributes.grapple.total += epic;
  },
  // The epic attack bonus raises attack rolls without adding iterative attacks.
  attackContext(actor, system, ctx) {
    const epic = Math.trunc(Number(system.attributes?.bab?.epic) || 0);
    if (epic) {
      ctx.attackPenalty = (Number(ctx.attackPenalty) || 0) - epic;
      ctx.epicAttack = epic;
    }
  },
  afterSpellcasting(actor, system) {
    for (const row of system.spellcasting?.summary || []) {
      if (row.isPsionic) row.manifesterLevel = row.casterLevel;
    }
  },
};
