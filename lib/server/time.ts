const BEIJING_OFFSET_MS = 8 * 3600_000;

/** 北京时间（UTC+8，无夏令时）日历日，`YYYY-MM-DD`。 */
export function shanghaiDay(now: Date): string {
  return new Date(now.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

/** `now` 之后的下一个北京时间 0 点。 */
export function nextShanghaiMidnight(now: Date): Date {
  const shifted = new Date(now.getTime() + BEIJING_OFFSET_MS);
  const midnightShifted = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate() + 1);
  return new Date(midnightShifted - BEIJING_OFFSET_MS);
}
