/** A parsed five-field cron expression. */
export interface Cron {
  matches(date: Date): boolean;
}

const FIELDS = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day", min: 1, max: 31 },
  { name: "month", min: 1, max: 12 },
  { name: "weekday", min: 0, max: 7 },
] as const;

/**
 * Parses `minute hour day month weekday` with `*`, lists, ranges and steps.
 *
 * As in cron, when both day and weekday are restricted, either one matches.
 *
 * @throws `Error` for an invalid expression or time zone.
 */
export function parseCron(expression: string, timezone: string): Cron {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== FIELDS.length) throw new Error(`Cron '${expression}' needs five fields.`);
  const [minutes, hours, days, months, weekdays] = parts.map((part, index) => values(part, FIELDS[index]!));
  const clock = clockIn(timezone);
  const anyDay = parts[2] === "*";
  const anyWeekday = parts[4] === "*";

  return {
    matches(date) {
      const now = clock(date);
      const day = days!.has(now.day);
      const weekday = weekdays!.has(now.weekday) || (now.weekday === 0 && weekdays!.has(7));
      const onThatDay = anyDay || anyWeekday ? day && weekday : day || weekday;
      return onThatDay && minutes!.has(now.minute) && hours!.has(now.hour) && months!.has(now.month);
    },
  };
}

function values(part: string, field: (typeof FIELDS)[number]): Set<number> {
  const found = new Set<number>();
  for (const item of part.split(",")) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(item);
    const from = match?.[2] === undefined ? field.min : Number(match[2]);
    const to = match?.[3] !== undefined ? Number(match[3]) : match?.[2] === undefined || match[4] ? field.max : from;
    const step = Number(match?.[4] ?? 1);
    if (!match || from < field.min || to > field.max || from > to || step < 1) {
      throw new Error(`Invalid ${field.name} '${item}' in a cron expression.`);
    }
    for (let value = from; value <= to; value += step) found.add(value);
  }
  return found;
}

/** Wall-clock parts of an instant in a time zone. */
function clockIn(timezone: string): (date: Date) => Record<"minute" | "hour" | "day" | "month" | "weekday", number> {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    minute: "numeric",
    hour: "numeric",
    day: "numeric",
    month: "numeric",
    weekday: "short",
  });
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (date) => {
    const parts = Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]));
    return {
      minute: Number(parts.minute),
      hour: Number(parts.hour),
      day: Number(parts.day),
      month: Number(parts.month),
      weekday: names.indexOf(parts.weekday!),
    };
  };
}
