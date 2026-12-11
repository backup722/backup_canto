const pacificTimeZone = "America/Los_Angeles";

interface PacificDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const pacificDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: pacificTimeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function getPacificDateParts(date: Date): PacificDateParts {
  const parts = pacificDateFormatter.formatToParts(date);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const second = Number(parts.find((part) => part.type === "second")?.value);

  return { year, month, day, hour, minute, second };
}

function getPacificOffsetMs(date: Date): number {
  const { year, month, day, hour, minute, second } = getPacificDateParts(date);
  return Date.UTC(year, month - 1, day, hour, minute, second, date.getUTCMilliseconds()) - date.getTime();
}

export function getPacificQuotaDay(date = new Date()): string {
  const { year, month, day } = getPacificDateParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getNextPacificMidnight(date = new Date()): Date {
  const { year, month, day } = getPacificDateParts(date);
  const nextPacificDateAsUtc = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0, 0));
  const offsetAtNextMidnight = getPacificOffsetMs(nextPacificDateAsUtc);

  return new Date(nextPacificDateAsUtc.getTime() - offsetAtNextMidnight);
}

export function getMillisecondsUntilNextPacificMidnight(date = new Date()): number {
  return Math.max(0, getNextPacificMidnight(date).getTime() - date.getTime());
}

export { pacificTimeZone };
