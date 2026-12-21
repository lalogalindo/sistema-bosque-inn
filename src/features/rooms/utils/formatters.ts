export function formatExactDuration(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes < 0) {
    return '0 minutos';
  }
  const rounded = Math.trunc(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;

  const parts: string[] = [];
  if (hours > 0) {
    parts.push(hours === 1 ? '1 hora' : `${hours} horas`);
  }
  if (minutes > 0 || parts.length === 0) {
    parts.push(minutes === 1 ? '1 minuto' : `${minutes} minutos`);
  }
  return parts.join(' ');
}

export function formatMoneyMxn(amount: number): string {
  return `$${amount.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function roundMoney(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parseStrictMoney(value: unknown, fieldName: string): number {
  if (value === null || value === undefined || value === '') {
    throw new Error(`Información financiera incompleta: falta ${fieldName}.`);
  }
  const num = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(num)) {
    throw new Error(`Valor financiero inválido en ${fieldName}.`);
  }
  return roundMoney(num);
}

export function calculateExtensionPreview(
  baseCost: number,
  addedMinutes: number,
  initialMinutes: number
): number {
  if (
    !Number.isFinite(baseCost) ||
    !Number.isFinite(addedMinutes) ||
    !Number.isFinite(initialMinutes) ||
    initialMinutes <= 0
  ) {
    return 0;
  }
  const baseCents = Math.round((baseCost + Number.EPSILON) * 100);
  return Math.round((baseCents * addedMinutes) / initialMinutes) / 100;
}

export function formatTimeInTimezone(date: Date, timeZone = 'America/Mexico_City'): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDateYmdInTimezone(date: Date, timeZone = 'America/Mexico_City'): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function pickDefaultMinutesByValue(
  options: Array<{ minutes: number }>,
  preferredMinutes: number
): number | null {
  if (!Array.isArray(options) || options.length === 0) return null;
  const exact = options.find((o) => o.minutes === preferredMinutes);
  return exact ? exact.minutes : options[0].minutes;
}

export function isTicketFinanciallyConsistent(ticket: {
  baseCost: number;
  timeExtraCost: number;
  extrasCost: number;
  totalCost: number;
}): boolean {
  const fields = [
    ticket.baseCost,
    ticket.timeExtraCost,
    ticket.extrasCost,
    ticket.totalCost,
  ];
  if (fields.some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
    return false;
  }
  const expectedTotal = roundMoney(
    ticket.baseCost + ticket.timeExtraCost + ticket.extrasCost
  );
  return Math.abs(expectedTotal - roundMoney(ticket.totalCost)) < 0.005;
}
