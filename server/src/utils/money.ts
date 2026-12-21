/**
 * Decimal-safe monetary utilities operating in integer cents.
 */

export function toCents(amount: number | string): number {
  const num = typeof amount === 'string' ? Number(amount.trim()) : amount;
  if (!Number.isFinite(num)) {
    throw new Error('Invalid monetary amount');
  }
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) {
    throw new Error('Invalid cent value');
  }
  return Math.round(cents) / 100;
}

export function roundMoney(amount: number | string): number {
  return fromCents(toCents(amount));
}

export function addMoney(...amounts: Array<number | string>): number {
  let totalCents = 0;
  for (const a of amounts) {
    totalCents += toCents(a);
  }
  return fromCents(totalCents);
}

/**
 * Parses a required numeric monetary value from DB or API payload.
 * Throws if null, undefined, empty string, or non-finite.
 */
export function parseRequiredMoney(value: unknown, fieldName = 'amount'): number {
  if (value === null || value === undefined || value === '') {
    throw new Error(`Missing required monetary field: ${fieldName}`);
  }
  const num = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value for ${fieldName}`);
  }
  return roundMoney(num);
}

/**
 * Extension cost formula:
 * roundTo2Decimals(originalBaseCost * addedMinutes / originalRentalMinutes)
 * Computed in integer cents to avoid floating-point inaccuracies.
 */
export function calculateExtensionCost(
  originalBaseCost: number | string,
  addedMinutes: number,
  originalRentalMinutes: number
): number {
  if (!Number.isInteger(addedMinutes) || addedMinutes <= 0) {
    throw new Error('addedMinutes must be a positive integer');
  }
  if (!Number.isInteger(originalRentalMinutes) || originalRentalMinutes <= 0) {
    throw new Error('originalRentalMinutes must be a positive integer');
  }
  const baseCents = toCents(originalBaseCost);
  if (baseCents < 0) {
    throw new Error('originalBaseCost cannot be negative');
  }
  const exactCents = Math.round((baseCents * addedMinutes) / originalRentalMinutes);
  return fromCents(exactCents);
}
