import { utc } from "@date-fns/utc";
import { endOfDay, endOfQuarter, formatISO, startOfDay, startOfQuarter, subMonths, subQuarters } from "date-fns";

export const RECENT_RANGE = "recent";
const QUARTER_PATTERN = /^\d{4}Q[1-4]$/;
const QUARTER_COUNT = 12;

export type RangeOption = {
  label: string;
  value: string;
};

export const getQuarterValue = (date: Date) => {
  return `${date.getUTCFullYear()}Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
};

export const parseQuarterRange = (value: string) => {
  if (!QUARTER_PATTERN.test(value)) return null;

  const year = Number(value.slice(0, 4));
  const quarter = Number(value.slice(-1));
  const start = startOfQuarter(Date.UTC(year, (quarter - 1) * 3, 1), { in: utc });
  const end = endOfQuarter(start, { in: utc });

  return { start, end };
};

export const getRecentRange = (now: Date = new Date()) => {
  return {
    since: formatISO(subMonths(now, 3, { in: utc }), { in: utc }),
    until: formatISO(now, { in: utc }),
  };
};

export const getQuarterOptions = (now: Date = new Date()): RangeOption[] => {
  const currentQuarter = startOfQuarter(now, { in: utc });

  return Array.from({ length: QUARTER_COUNT }, (_, index): RangeOption => {
    const quarterDate = subQuarters(currentQuarter, index, { in: utc });
    const quarterValue = getQuarterValue(quarterDate);

    return {
      value: quarterValue,
      label: quarterValue,
    };
  });
};

export const getRangeQuery = (range: string, now: Date = new Date()) => {
  if (range === RECENT_RANGE) {
    return getRecentRange(now);
  }

  const quarterRange = parseQuarterRange(range);
  if (quarterRange) {
    return {
      since: formatISO(startOfDay(quarterRange.start, { in: utc }), { in: utc }),
      until: formatISO(endOfDay(quarterRange.end, { in: utc }), { in: utc }),
    };
  }

  return getRecentRange(now);
};
