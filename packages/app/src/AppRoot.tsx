import type { Locale } from '@fc/contracts';
import React, { useMemo } from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nProvider } from './i18n';
import { RootNavigator } from './navigation';
import { AppStateProvider, type Clock } from './state';
import { VideoSurfaceProvider, type VideoSurface } from './components/ExerciseDemo';
import { DocumentPortsProvider } from './documentPorts';
import type { HealthStore } from './domain/health';
import type { SessionPlatform } from './domain/session';
import type { SessionEngine } from './domain/sessionEngine';
import type { WearBridge } from './domain/watch';
import type { BackupCrypto, ExternalDisplay, FileExchange, MusicControl, PdfExporter } from './ports';
import type { Repository } from './storage/repository';

export function AppRoot({
  appVersion,
  repository,
  clock,
  platform,
  engine,
  wear,
  health,
  video,
  pdfExporter,
  backupCrypto,
  fileExchange,
  music,
  display,
  locale = 'bg',
}: Readonly<{
  appVersion: string;
  repository: Repository;
  clock: Clock;
  platform?: SessionPlatform;
  engine?: SessionEngine;
  wear?: WearBridge;
  health?: HealthStore;
  video?: VideoSurface;
  pdfExporter?: PdfExporter;
  backupCrypto?: BackupCrypto;
  fileExchange?: FileExchange;
  music?: MusicControl;
  display?: ExternalDisplay;
  locale?: Locale;
}>) {
  const documents = useMemo(
    () => ({ pdfExporter, backupCrypto, fileExchange, music, display }),
    [pdfExporter, backupCrypto, fileExchange, music, display],
  );
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <I18nProvider locale={locale}>
        <AppStateProvider
          repository={repository}
          clock={clock}
          {...(platform ? { platform } : {})}
          {...(engine ? { engine } : {})}
          {...(wear ? { wear } : {})}
          {...(health ? { health } : {})}
        >
          <VideoSurfaceProvider value={video}>
            <DocumentPortsProvider value={documents}>
              <RootNavigator appVersion={appVersion} />
            </DocumentPortsProvider>
          </VideoSurfaceProvider>
        </AppStateProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}
