import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION, type BackupEnvelope } from '@fc/contracts';

/** Prints an HTML document through the platform dialog (Android PrintManager, browser print); A4, offline. */
export interface PdfExporter {
  print(html: string, jobName: string): Promise<void>;
}

/** PBKDF2-HMAC-SHA256 + AES-256-GCM; rejects with `BackupCryptoError` on a wrong passphrase or tampered data. */
export interface BackupCrypto {
  encrypt(plaintext: string, passphrase: string): Promise<BackupEnvelope>;
  decrypt(envelope: BackupEnvelope, passphrase: string): Promise<string>;
}

/** The user picks the location or the file; `false` / `undefined` when they cancel. */
export interface FileExchange {
  save(fileName: string, mime: string, content: string): Promise<boolean>;
  open(mime: string): Promise<string | undefined>;
}

export type MusicKey = 'play_pause' | 'next' | 'previous';

/** Controls whichever music app is playing (local files or streaming); nothing is bundled or streamed by us. */
export interface MusicControl {
  /** Opens the default music app; `false` when the device has none. */
  openPlayer(): Promise<boolean>;
  press(key: MusicKey): void;
}

/** A TV or monitor reached by screen casting, HDMI or USB-C; without `present` the system mirrors the phone. */
export interface ExternalDisplay {
  /** Opens the system screen-casting settings; `false` when the device has none. */
  openCastSettings(): Promise<boolean>;
  isConnected(): Promise<boolean>;
  onChange(listener: (connected: boolean) => void): () => void;
  /** Shows (true) or removes (false) the big workout view on the connected screen. */
  present(on: boolean): void;
}

/** WebCrypto layout: 16-byte salt, 12-byte IV, 128-bit tag appended to the ciphertext, standard base64. */
export const BACKUP_CRYPTO = { iterations: 600_000, saltBytes: 16, ivBytes: 12, tagBits: 128 } as const;

/** Larger files are refused before reading to avoid running out of memory. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

export const BAD_PASSPHRASE_OR_CORRUPT = 'bad_passphrase_or_corrupt';

export class BackupCryptoError extends Error {
  readonly code = BAD_PASSPHRASE_OR_CORRUPT;

  constructor(options?: ErrorOptions) {
    super(BAD_PASSPHRASE_OR_CORRUPT, options);
    this.name = 'BackupCryptoError';
  }
}

export function isBackupCryptoError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === BAD_PASSPHRASE_OR_CORRUPT;
}

export interface SealedBackup {
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

export function toBackupEnvelope(sealed: SealedBackup): BackupEnvelope {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kdf: { name: 'PBKDF2-SHA256', iterations: sealed.iterations, saltB64: sealed.saltB64 },
    cipher: { name: 'AES-256-GCM', ivB64: sealed.ivB64 },
    ciphertextB64: sealed.ciphertextB64,
  };
}
