import type { Locale } from '@fc/contracts';
import { bg } from './bg';
import { en } from './en';

export { bg, en };
export type { Dictionary } from './bg';

export type Params = Record<string, string | number>;
export type Translate = (key: string, params?: Params) => string;

const DICTS: Record<Locale, unknown> = { bg, en };

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

export function interpolate(template: string, params?: Params): string {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

/** i18next-compatible lookup ("a.b.c", {{param}}) with Bulgarian fallback. */
export function createTranslator(locale: Locale): Translate {
  return (key, params) => interpolate(lookup(DICTS[locale], key) ?? lookup(bg, key) ?? key, params);
}
