/** Attacks of opportunity provoked by token movement. */

import { sameToken, tokensProvokedByMove } from "../helpers/aoo-provoke.mjs";
import { combatFeats } from "../helpers/combat-feats.mjs";
import { combatState } from "../helpers/combat-traits.mjs";
import { confirmDialog, esc, promptFields } from "./rules-actions.mjs";
import { activeCombat, grid, isDown, takeAoo, threatens, turnKey } from "./combat-actions.mjs";

const seen = new Map();

export async function handleAooMove(tokenDoc, movement, origin, destination, answersFor) {
  const mover = tokenDoc.actor;
  const combat = activeCombat();
  if (!mover || !combat) return;
  const inCombat = new Set([...combat.combatants].map((c) => c.tokenId));
  if (!inCombat.has(tokenDoc.id)) return;
  const st = combatState(mover);
  if (st.moveMode === "step") return;

  const turn = turnKey();
  if (seen.get("turn") !== turn) { seen.clear(); seen.set("turn", turn); }
  const done = seen.get(tokenDoc.id) || new Set();
  seen.set(tokenDoc.id, done);

  const waypoints = (movement?.passed?.waypoints || []).filter((w) => Number.isFinite(w?.x) && Number.isFinite(w?.y));
  const points = [origin, ...waypoints, destination].filter((p, i, all) => i === 0 || p.x !== all[i - 1].x || p.y !== all[i - 1].y);
  if (points.length < 2) return;

  const others = (canvas.tokens?.placeables ?? []).filter((t) => !sameToken(t, tokenDoc) && inCombat.has(t.id) && !done.has(t.id));
  const exemptId = st.springTurn === turn ? st.springExempt : "";
  const provoked = tokensProvokedByMove(tokenDoc, points, others, { ...grid(), withdraw: st.moveMode === "withdraw", exemptId })
    .filter((t) => threatens(t.actor));
  for (const t of provoked) if (!combatFeats(t.actor).improvedCombatReflexes) done.add(t.id);
  const mine = provoked.filter(answersFor);
  if (!mine.length) return;

  let chosen = mine;
  if (mine.length === 1) {
    if (!(await confirmDialog("Attack of opportunity", `<p>${esc(tokenDoc.name)} left a square threatened by ${esc(mine[0].name)}. Make an attack of opportunity?</p>`))) return;
  } else {
    const r = await promptFields("Attack of opportunity", mine.map((t) => ({ name: `t${t.id}`, label: t.name, type: "checkbox", value: true })), {
      intro: `${esc(tokenDoc.name)} left threatened squares. Who attacks?`, okLabel: "Attack",
    });
    if (!r) return;
    chosen = mine.filter((t) => r[`t${t.id}`]);
  }
  for (const t of chosen) {
    if (isDown(mover)) break;
    await takeAoo(t.actor, mover, { kind: "move", attackerToken: t, targetToken: tokenDoc.object });
  }
}
