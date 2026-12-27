import { z } from 'zod';

export const SCHEMA_VERSION = 1 as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export const Uuid = z.string().regex(UUID_RE);
export const LocalDate = z.string().regex(LOCAL_DATE_RE);
export const IsoUtc = z.string().regex(ISO_UTC_RE);
export const HourMinute = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const LOCALES = ['bg', 'en'] as const;
export const Locale = z.enum(LOCALES);
export type Locale = z.infer<typeof Locale>;

/** Bulgarian is mandatory; English is prepared and falls back to Bulgarian when missing. */
export const LocalizedText = z.object({
  bg: z.string().min(1).max(600),
  en: z.string().min(1).max(600).optional(),
});
export type LocalizedText = z.infer<typeof LocalizedText>;

export function localize(text: LocalizedText, locale: Locale): string {
  return (locale === 'en' ? text.en : undefined) ?? text.bg;
}

export type LocalDateString = z.infer<typeof LocalDate>;
