export { AppRoot } from './AppRoot';
export { ExerciseFigure } from './components/ExerciseFigure';
export { ExerciseDemo, VideoSurfaceProvider, type VideoSurface, type VideoSurfaceProps } from './components/ExerciseDemo';
export { I18nProvider, useI18n } from './i18n';
export { colors, spacing, type, touch, figurePalette } from './theme';
export { TvScreen } from './screens/TvScreen';
export { AppStateProvider, useAppState, type Clock } from './state';
export { silentPlatform, type SessionPlatform } from './domain/session';
export type { EngineAction, EngineStatus, EngineTexts, EngineTimeline, SessionEngine } from './domain/sessionEngine';
export type { WearBridge } from './domain/watch';
export {
  HEALTH_ACCESS,
  type ExternalWeight,
  type HealthAccess,
  type HealthAvailability,
  type HealthStore,
  type HealthWeight,
  type HealthWorkout,
} from './domain/health';
export { Repository, StorageError } from './storage/repository';
export { MemoryStorage } from './storage/memory';
export { COLLECTIONS, type Collection, type RawRecord, type StorageAdapter } from './storage/types';
export {
  BACKUP_CRYPTO,
  BAD_PASSPHRASE_OR_CORRUPT,
  BackupCryptoError,
  MAX_BACKUP_BYTES,
  isBackupCryptoError,
  toBackupEnvelope,
  type BackupCrypto,
  type ExternalDisplay,
  type FileExchange,
  type MusicControl,
  type MusicKey,
  type PdfExporter,
  type SealedBackup,
} from './ports';
export { BACKUP_EXTENSION, BACKUP_MIME } from './domain/backup';
