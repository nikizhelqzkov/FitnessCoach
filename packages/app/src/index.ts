export { AppRoot } from './AppRoot';
export { ExerciseFigure } from './components/ExerciseFigure';
export { I18nProvider, useI18n } from './i18n';
export { colors, spacing, type, touch, figurePalette } from './theme';
export { AppStateProvider, useAppState, type Clock } from './state';
export { silentPlatform, type SessionPlatform } from './domain/session';
export { Repository, StorageError } from './storage/repository';
export { MemoryStorage } from './storage/memory';
export { COLLECTIONS, type Collection, type RawRecord, type StorageAdapter } from './storage/types';
