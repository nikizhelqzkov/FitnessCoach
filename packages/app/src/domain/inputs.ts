/** Parses numbers typed with a Bulgarian decimal comma or a dot. Returns undefined for anything else. */
export function parseDecimal(input: string): number | undefined {
  const s = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export type FieldCheck =
  | { status: 'ok'; value: number }
  | { status: 'empty' }
  | { status: 'invalid'; errorKey: string }
  | { status: 'confirm'; value: number; suggestion?: number; messageKey: string };

interface Range {
  min: number;
  max: number;
  invalidKey: string;
}

const AGE: Range = { min: 18, max: 100, invalidKey: 'validation.age' };
const HEIGHT: Range = { min: 120, max: 230, invalidKey: 'validation.height' };
const WEIGHT: Range = { min: 35, max: 250, invalidKey: 'validation.weight' };

function inRange(n: number, r: Range): boolean {
  return n >= r.min && n <= r.max;
}

export function checkAge(input: string): FieldCheck {
  if (input.trim() === '') return { status: 'empty' };
  const n = parseDecimal(input);
  if (n === undefined || !Number.isInteger(n)) return { status: 'invalid', errorKey: AGE.invalidKey };
  if (n < 18) return { status: 'invalid', errorKey: 'safety.minor' };
  return inRange(n, AGE) ? { status: 'ok', value: n } : { status: 'invalid', errorKey: AGE.invalidKey };
}

/** Height in cm; "1,78" is most likely metres → ask to confirm 178 cm. */
export function checkHeight(input: string): FieldCheck {
  if (input.trim() === '') return { status: 'empty' };
  const n = parseDecimal(input);
  if (n === undefined) return { status: 'invalid', errorKey: HEIGHT.invalidKey };
  if (n >= 1.2 && n <= 2.3) return { status: 'confirm', value: n, suggestion: Math.round(n * 100), messageKey: 'validation.heightMetres' };
  return inRange(n, HEIGHT) ? { status: 'ok', value: n } : { status: 'invalid', errorKey: HEIGHT.invalidKey };
}

/** Weight in kg; values that look like pounds are confirmed, never silently converted. */
export function checkWeight(input: string): FieldCheck {
  if (input.trim() === '') return { status: 'empty' };
  const n = parseDecimal(input);
  if (n === undefined || !inRange(n, WEIGHT)) return { status: 'invalid', errorKey: WEIGHT.invalidKey };
  if (n > 160) return { status: 'confirm', value: n, suggestion: Math.round(n * 0.4536 * 10) / 10, messageKey: 'validation.weightPounds' };
  return { status: 'ok', value: n };
}
