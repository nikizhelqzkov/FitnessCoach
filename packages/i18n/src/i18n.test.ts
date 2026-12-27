import { describe, expect, it } from 'vitest';
import { bg, createTranslator, en } from './index';

function keys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('i18n', () => {
  it('translates with interpolation and falls back to Bulgarian', () => {
    const tEn = createTranslator('en');
    expect(tEn('session.setOf', { current: 2, total: 3 })).toBe('Set 2 of 3');
    expect(tEn('pdf.title')).toBe(bg.pdf.title);
    expect(tEn('missing.key')).toBe('missing.key');
  });

  it('English never introduces keys that Bulgarian does not have', () => {
    const bgKeys = new Set(keys(bg));
    for (const k of keys(en)) expect(bgKeys.has(k), k).toBe(true);
  });

  it('placeholders in English match the Bulgarian ones', () => {
    const t = { bg: createTranslator('bg'), en: createTranslator('en') };
    const ph = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    for (const k of keys(en)) expect(ph(t.en(k)), k).toEqual(ph(t.bg(k)));
  });
});
