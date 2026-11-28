/**
 * Returns YYYY-MM-DD formatted date in Europe/Sofia timezone.
 */
export function getSofiaDateString(date: Date = new Date()): string {
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Sofia",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Returns the 4-digit calendar year in Europe/Sofia timezone.
 */
export function getSofiaYear(date: Date = new Date()): number {
  if (Number.isNaN(date.getTime())) {
    return Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Europe/Sofia",
        year: "numeric",
      }).format(new Date())
    );
  }
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Sofia",
      year: "numeric",
    }).format(date)
  );
}
