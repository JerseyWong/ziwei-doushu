export const DATASET_MIN_YEAR = 1950;
export const DATASET_MAX_YEAR = 2050;

const DAY_MS = 86_400_000;
const BASE_UTC = Date.UTC(DATASET_MIN_YEAR, 0, 1);

export function chartKey(b: {
  year: number;
  month: number;
  day: number;
  hour: number;
  gender: 'male' | 'female';
}): number | null {
  const { year, month, day, hour, gender } = b;
  if (![year, month, day, hour].every(Number.isInteger)) return null;
  if (year < DATASET_MIN_YEAR || year > DATASET_MAX_YEAR) return null;
  if (hour < 0 || hour > 11) return null;
  const t = Date.UTC(year, month - 1, day);
  const d = new Date(t);
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  const days = Math.round((t - BASE_UTC) / DAY_MS);
  return (days * 12 + hour) * 2 + (gender === 'female' ? 1 : 0);
}

export function encodeIds(ids: number[]): Uint8Array {
  const out: number[] = [];
  for (const id of ids) {
    let n = id;
    while (n >= 128) {
      out.push((n % 128) | 0x80);
      n = Math.floor(n / 128);
    }
    out.push(n);
  }
  return Uint8Array.from(out);
}

export function decodeIds(buf: Uint8Array): number[] {
  const ids: number[] = [];
  let cur = 0;
  let mul = 1;
  let open = false;
  for (const byte of buf) {
    cur += (byte & 0x7f) * mul;
    if (byte & 0x80) {
      mul *= 128;
      open = true;
    } else {
      ids.push(cur);
      cur = 0;
      mul = 1;
      open = false;
    }
  }
  if (open) throw new Error('decodeIds: truncated buffer');
  return ids;
}

export function splitParagraphs(text: string): string[] {
  return text.split('\n\n');
}

export function joinParagraphs(parts: string[]): string {
  return parts.join('\n\n');
}
