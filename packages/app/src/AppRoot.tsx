import type { Locale } from '@fc/contracts';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider } from './i18n';
import { RootNavigator } from './navigation';
import { AppStateProvider, type Clock } from './state';
import type { Repository } from './storage/repository';

export function AppRoot({
  appVersion,
  repository,
  clock,
  locale = 'bg',
}: {
  appVersion: string;
  repository: Repository;
  clock: Clock;
  locale?: Locale;
}) {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <I18nProvider locale={locale}>
        <AppStateProvider repository={repository} clock={clock}>
          <RootNavigator appVersion={appVersion} />
        </AppStateProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
