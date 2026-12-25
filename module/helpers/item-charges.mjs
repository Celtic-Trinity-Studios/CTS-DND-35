/**
 * Wand, staff, and charged-item uses.
 */

export function normalizeCharges(system = {}) {
  const max = Math.max(0, Math.floor(Number(system.charges?.max ?? system.chargesMax ?? 0) || 0));
  const valueRaw = system.charges?.value ?? system.chargesValue;
  const value = max > 0
    ? Math.min(max, Math.max(0, Math.floor(Number(valueRaw ?? max) || 0)))
    : Math.max(0, Math.floor(Number(valueRaw) || 0));
  return { value, max };
}

export function itemUsesCharges(item) {
  const charges = normalizeCharges(item?.system ?? item ?? {});
  return charges.max > 0;
}

export function spendCharge(system = {}, amount = 1) {
  const charges = normalizeCharges(system);
  const spend = Math.max(1, Math.floor(Number(amount) || 1));
  if (charges.max <= 0) {
    const qty = Math.max(0, Math.floor(Number(system.quantity) || 0));
    return { ok: qty >= spend, charges, quantity: Math.max(0, qty - spend), usedCharges: false };
  }
  if (charges.value < spend) return { ok: false, charges, quantity: system.quantity, usedCharges: true };
  return {
    ok: true,
    charges: { value: charges.value - spend, max: charges.max },
    quantity: system.quantity,
    usedCharges: true,
  };
}

export function restoreCharges(system = {}, amount = null) {
  const charges = normalizeCharges(system);
  if (charges.max <= 0) return charges;
  const next = amount == null ? charges.max : Math.min(charges.max, charges.value + Math.max(0, Math.floor(Number(amount) || 0)));
  return { value: next, max: charges.max };
}

export function defaultChargesForName(name) {
  const text = String(name || "").toLowerCase();
  if (/\bwand\b/.test(text)) return { value: 50, max: 50 };
  if (/\bstaff\b/.test(text)) return { value: 50, max: 50 };
  return { value: 0, max: 0 };
}
