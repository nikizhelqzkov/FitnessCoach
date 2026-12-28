import { BACKUP_CRYPTO, BackupCryptoError, toBackupEnvelope, type BackupCrypto } from '@fc/app/src/ports';
import type { BackupEnvelope } from '@fc/contracts';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(
  subtle: SubtleCrypto,
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: KeyUsage,
): Promise<CryptoKey> {
  const material = await subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

/** WebCrypto PBKDF2-HMAC-SHA256 + AES-256-GCM, byte-compatible with the Android `BackupCipher`. */
export class WebBackupCrypto implements BackupCrypto {
  constructor(private readonly crypto: Crypto) {}

  async encrypt(plaintext: string, passphrase: string): Promise<BackupEnvelope> {
    const salt = this.crypto.getRandomValues(new Uint8Array(BACKUP_CRYPTO.saltBytes));
    const iv = this.crypto.getRandomValues(new Uint8Array(BACKUP_CRYPTO.ivBytes));
    const key = await deriveKey(this.crypto.subtle, passphrase, salt, BACKUP_CRYPTO.iterations, 'encrypt');
    const sealed = await this.crypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: BACKUP_CRYPTO.tagBits }, key, encoder.encode(plaintext));
    return toBackupEnvelope({
      iterations: BACKUP_CRYPTO.iterations,
      saltB64: toBase64(salt),
      ivB64: toBase64(iv),
      ciphertextB64: toBase64(new Uint8Array(sealed)),
    });
  }

  async decrypt(envelope: BackupEnvelope, passphrase: string): Promise<string> {
    try {
      const iv = fromBase64(envelope.cipher.ivB64);
      if (iv.length !== BACKUP_CRYPTO.ivBytes) throw new RangeError('iv length');
      const key = await deriveKey(this.crypto.subtle, passphrase, fromBase64(envelope.kdf.saltB64), envelope.kdf.iterations, 'decrypt');
      const plain = await this.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, tagLength: BACKUP_CRYPTO.tagBits },
        key,
        fromBase64(envelope.ciphertextB64),
      );
      return decoder.decode(plain);
    } catch (cause) {
      throw new BackupCryptoError({ cause });
    }
  }
}
