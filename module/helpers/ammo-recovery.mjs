/**
 * After a fight, half of expended arrows, bolts, and sling bullets can be recovered.
 */

export function recoverableAmmo(expended) {
  const used = Math.max(0, Math.floor(Number(expended) || 0));
  return Math.floor(used / 2);
}

export function ammoRecoveryPatch(item, expended) {
  const recover = recoverableAmmo(expended);
  const qty = Math.max(0, Math.floor(Number(item?.system?.quantity) || 0));
  return {
    recover,
    quantity: qty + recover,
  };
}

/** New expended total when a quantity change spends ammunition, or null. */
export function ammoExpendedAfter(before, after, expended = 0) {
  const from = Math.floor(Number(before) || 0);
  const to = Math.floor(Number(after) || 0);
  if (after == null || !Number.isFinite(Number(after)) || to >= from) return null;
  return Math.max(0, Math.floor(Number(expended) || 0)) + (from - Math.max(0, to));
}

export function isAmmoItem(item) {
  const name = String(item?.name || "").toLowerCase();
  const props = String(item?.system?.properties || "").toLowerCase();
  return /\b(arrow|bolt|bullet|sling bullet)s?\b/.test(name) || props.includes("ammunition");
}
