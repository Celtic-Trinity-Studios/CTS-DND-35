/**
 * Gear price modifiers when `buyer` purchases from `seller`.
 * Factions: embedded Item documents (type `faction`) stack system.gearPct; legacy affiliation rows still count if no items.
 */

import { resolveEffectiveFaction } from "./faction-groups.mjs";
import {
  actorHasRelationFaction,
  computeFactionRelationPct,
  hasFactionRelations,
  isLegacyRelationRow,
} from "./faction-relations.mjs";

export function normalizeRaceLabel(s) {
  return String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function buyerFactionGearPctTotal(buyer) {
  const items = buyer?.items?.filter((i) => i.type === "faction") ?? [];
  if (items.length) {
    return items.reduce((sum, i) => {
      const f = resolveEffectiveFaction(i);
      return hasFactionRelations(f.master ?? i) ? sum : sum + f.gearPct;
    }, 0);
  }
  const legacy = buyer?.system?.details?.factionAffiliations ?? [];
  return legacy.reduce((sum, r) => sum + (Number(r?.gearPct) || 0), 0);
}

/**
 * Total percent adjustment (e.g. −10 and +5 → −5).
 * Counts: buyer faction items (or legacy affiliation rows); buyer race rows vs seller race; seller selling-rows vs buyer race;
 * and the seller's faction relations toward the buyer.
 * With `buyback`, `buyer` is the merchant paying `seller`, so a liked customer is paid more.
 */
export function computeGearPricePercentTotal(buyer, seller, { buyback = false } = {}) {
  let pct = buyerFactionGearPctTotal(buyer);
  const sellerRace = normalizeRaceLabel(seller?.system?.details?.race);
  const buyerRace = normalizeRaceLabel(buyer?.system?.details?.race);
  for (const row of buyer?.system?.details?.raceTradeMods ?? []) {
    if (sellerRace && normalizeRaceLabel(row?.race) === sellerRace) pct += Number(row?.tradePct) || 0;
  }
  const sellingRows = seller?.system?.details?.raceModsSelling ?? [];
  const skipLegacy = sellingRows.some?.(isLegacyRelationRow) && actorHasRelationFaction(seller);
  for (const row of sellingRows) {
    if (skipLegacy && isLegacyRelationRow(row)) continue;
    if (buyerRace && normalizeRaceLabel(row?.race) === buyerRace) pct += Number(row?.tradePct) || 0;
  }
  pct += buyback ? -computeFactionRelationPct(seller, buyer) : computeFactionRelationPct(buyer, seller);
  return pct;
}

/** basePrice in gp (or any currency unit); returns adjusted total in same unit. */
export function adjustedGearPrice(basePriceNumber, buyer, seller, options) {
  const n = Number(basePriceNumber);
  if (!Number.isFinite(n)) return 0;
  const pct = computeGearPricePercentTotal(buyer, seller, options);
  return Math.max(0, Math.round(n * (1 + pct / 100) * 100) / 100);
}
