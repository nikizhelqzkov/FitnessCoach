import { describe, expect, it } from 'vitest';
import { checkAge, checkHeight, checkWeight, parseDecimal } from './inputs';

describe('questionnaire inputs', () => {
  it('parses Bulgarian decimal comma', () => {
    expect(parseDecimal('72,5')).toBe(72.5);
    expect(parseDecimal(' 80 ')).toBe(80);
    expect(parseDecimal('7a')).toBeUndefined();
    expect(parseDecimal('-3')).toBeUndefined();
  });

  it('age: adults only, integers', () => {
    expect(checkAge('42')).toEqual({ status: 'ok', value: 42 });
    expect(checkAge('17')).toEqual({ status: 'invalid', errorKey: 'safety.minor' });
    expect(checkAge('42,5').status).toBe('invalid');
    expect(checkAge('').status).toBe('empty');
  });

  it('height in metres asks for confirmation instead of guessing', () => {
    expect(checkHeight('1,78')).toEqual({ status: 'confirm', value: 1.78, suggestion: 178, messageKey: 'validation.heightMetres' });
    expect(checkHeight('178')).toEqual({ status: 'ok', value: 178 });
    expect(checkHeight('30').status).toBe('invalid');
  });

  it('weight that looks like pounds needs confirmation', () => {
    expect(checkWeight('82,4')).toEqual({ status: 'ok', value: 82.4 });
    expect(checkWeight('190').status).toBe('confirm');
    expect(checkWeight('500').status).toBe('invalid');
  });
});
