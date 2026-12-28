import type { Locale } from '@fc/contracts';
import { createTranslator, type Translate } from '@fc/i18n';
import React, { createContext, useContext, useMemo } from 'react';

interface I18nValue {
  locale: Locale;
  t: Translate;
}

const I18nContext = createContext<I18nValue>({ locale: 'bg', t: createTranslator('bg') });

export function I18nProvider({ locale, children }: Readonly<{ locale: Locale; children: React.ReactNode }>) {
  const value = useMemo(() => ({ locale, t: createTranslator(locale) }), [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  return useContext(I18nContext);
}
