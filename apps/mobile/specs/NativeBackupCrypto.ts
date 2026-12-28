import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type SealedBackup = {
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
};

export interface Spec extends TurboModule {
  /** PBKDF2-HMAC-SHA256 (600 000) + AES-256-GCM on a background thread; WebCrypto-compatible layout. */
  encrypt(plaintext: string, passphrase: string): Promise<SealedBackup>;
  /** Rejects with code `bad_passphrase_or_corrupt` on a wrong passphrase or tampered data. */
  decrypt(saltB64: string, ivB64: string, ciphertextB64: string, iterations: number, passphrase: string): Promise<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FcBackupCrypto');
