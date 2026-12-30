import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bg, createTranslator, en } from './index';

function keys(obj: unknown, prefix = ''): string[] {
  if (typeof obj !== 'object' || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('i18n', () => {
  it('every literal key the screens translate exists in Bulgarian', () => {
    const known = new Set(keys(bg));
    const used = sources(new URL('../../app/src', import.meta.url).pathname).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\bt\(\s*'([a-z][\w]*(?:\.[\w]+)+)'/g)].map((m) => `${file.split('/src/')[1]}: ${m[1]}`),
    );
    expect(used.length).toBeGreaterThan(200);
    expect(used.filter((u) => !known.has(u.split(': ')[1] ?? ''))).toEqual([]);
  });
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
