import type { Locale } from '@fc/contracts';
import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider } from './i18n';
import { RootNavigator } from './navigation';
import { AppStateProvider, type Clock } from './state';
import { VideoSurfaceProvider, type VideoSurface } from './components/ExerciseDemo';
import type { SessionPlatform } from './domain/session';
import type { Repository } from './storage/repository';

export function AppRoot({
  appVersion,
  repository,
  clock,
  platform,
  video,
  locale = 'bg',
}: Readonly<{
  appVersion: string;
  repository: Repository;
  clock: Clock;
  platform?: SessionPlatform;
  video?: VideoSurface;
  locale?: Locale;
}>) {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <I18nProvider locale={locale}>
        <AppStateProvider repository={repository} clock={clock} {...(platform ? { platform } : {})}>
          <VideoSurfaceProvider value={video}>
            <RootNavigator appVersion={appVersion} />
          </VideoSurfaceProvider>
        </AppStateProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
