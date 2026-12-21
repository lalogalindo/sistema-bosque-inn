export type ZonedDateParts = {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
};

export type UserScheduleRow = {
  day_of_week: number;
  is_working: boolean;
  start_time: string;
  end_time: string;
};

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getZonedParts(date: Date, timeZone: string): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  const hourRaw = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    dayOfWeek: WEEKDAY_MAP[get('weekday')] ?? 0,
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(get('minute')),
    second: Number(get('second')),
  };
}

export function parseTimeToMinutes(timeStr: string): number {
  const parts = timeStr.trim().split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1] ?? 0);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    throw new Error(`Invalid time format: ${timeStr}`);
  }
  return h * 60 + m;
}

/**
 * Evaluates whether `now` falls within any active shift in `schedules`,
 * using the configured hotel timezone and properly handling overnight shifts
 * (e.g., Sunday 22:00 -> Monday 06:00).
 */
export function isWithinSchedule(
  now: Date,
  schedules: UserScheduleRow[],
  timeZone: string
): boolean {
  const zoned = getZonedParts(now, timeZone);
  const currentMinutes = zoned.hour * 60 + zoned.minute;
  const today = zoned.dayOfWeek;
  const yesterday = (today + 6) % 7;

  // 1. Check today's schedule
  const todaySched = schedules.find((s) => s.day_of_week === today);
  if (todaySched && todaySched.is_working) {
    const start = parseTimeToMinutes(todaySched.start_time);
    const end = parseTimeToMinutes(todaySched.end_time);

    if (start === end) {
      // 24-hour shift
      return true;
    }
    if (end > start) {
      // Standard same-day shift
      if (currentMinutes >= start && currentMinutes <= end) {
        return true;
      }
    } else {
      // Overnight shift starting today (e.g., 22:00 -> 06:00 next day)
      if (currentMinutes >= start) {
        return true;
      }
    }
  }

  // 2. Check yesterday's overnight shift spilling into today's early hours
  const yesterdaySched = schedules.find((s) => s.day_of_week === yesterday);
  if (yesterdaySched && yesterdaySched.is_working) {
    const prevStart = parseTimeToMinutes(yesterdaySched.start_time);
    const prevEnd = parseTimeToMinutes(yesterdaySched.end_time);

    if (prevEnd < prevStart && currentMinutes <= prevEnd) {
      return true;
    }
  }

  return false;
}

/**
 * Converts a local wall-clock date/time in `timeZone` to a UTC Date.
 */
export function zonedWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): Date {
  // Initial guess in UTC
  const utcGuessMs = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  const guessDate = new Date(utcGuessMs);
  const zonedAtGuess = getZonedParts(guessDate, timeZone);
  const zonedAsUtcMs = Date.UTC(
    zonedAtGuess.year,
    zonedAtGuess.month - 1,
    zonedAtGuess.day,
    zonedAtGuess.hour,
    zonedAtGuess.minute,
    zonedAtGuess.second,
    0
  );
  const offsetMs = zonedAsUtcMs - utcGuessMs;
  const adjustedMs = utcGuessMs - offsetMs;

  // Second pass handles DST boundaries accurately
  const secondDate = new Date(adjustedMs);
  const zonedSecond = getZonedParts(secondDate, timeZone);
  const secondAsUtcMs = Date.UTC(
    zonedSecond.year,
    zonedSecond.month - 1,
    zonedSecond.day,
    zonedSecond.hour,
    zonedSecond.minute,
    zonedSecond.second,
    0
  );
  const secondOffsetMs = secondAsUtcMs - adjustedMs;
  return new Date(utcGuessMs - secondOffsetMs);
}

/**
 * Parses YYYY-MM-DD and returns inclusive start UTC ISO and exclusive next-day end UTC ISO
 * in the hotel's timezone.
 */
export function getDateRangeUtc(
  fromDate: string,
  toDate: string,
  timeZone: string
): { fromUtcIso: string; toExclusiveUtcIso: string } {
  const dateRegex = /^(\d{4})-(\d{2})-(\d{2})$/;
  const fromMatch = dateRegex.exec(fromDate.trim());
  const toMatch = dateRegex.exec(toDate.trim());

  if (!fromMatch || !toMatch) {
    throw new Error('Dates must use YYYY-MM-DD format');
  }

  const [, fy, fm, fd] = fromMatch.map(Number);
  const [, ty, tm, td] = toMatch.map(Number);

  const fromUtc = zonedWallClockToUtc(fy, fm, fd, 0, 0, 0, timeZone);

  // Next day exclusive boundary
  const nextDayRef = new Date(Date.UTC(ty, tm - 1, td + 1, 0, 0, 0));
  const toExclusiveUtc = zonedWallClockToUtc(
    nextDayRef.getUTCFullYear(),
    nextDayRef.getUTCMonth() + 1,
    nextDayRef.getUTCDate(),
    0,
    0,
    0,
    timeZone
  );

  if (toExclusiveUtc.getTime() <= fromUtc.getTime()) {
    throw new Error('End date must be on or after start date');
  }

  return {
    fromUtcIso: fromUtc.toISOString(),
    toExclusiveUtcIso: toExclusiveUtc.toISOString(),
  };
}

export function formatZonedDateYmd(date: Date, timeZone: string): string {
  const p = getZonedParts(date, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}
