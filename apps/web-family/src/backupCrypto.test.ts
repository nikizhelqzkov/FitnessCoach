import { describe, expect, it } from 'vitest';
import { BACKUP_CRYPTO, BackupCryptoError } from '@fc/app/src/ports';
import { BackupEnvelope } from '@fc/contracts';
import fixtureJson from '../../../packages/contracts/fixtures/backup-envelope.v1.json';
import { fromBase64, toBase64, WebBackupCrypto } from './backupCrypto';

// Same values as scripts/make-backup-fixture.ts and the Android BackupCipherTest.
const FIXTURE_PASSPHRASE = 'тестова парола 2026!';
const FIXTURE_PLAINTEXT = '{"проба":"FitnessCoach архив","ok":true}';
const fixture = BackupEnvelope.parse(fixtureJson);

const crypto = new WebBackupCrypto(globalThis.crypto);
const PASSPHRASE = 'много дълга парола';
const PLAINTEXT = JSON.stringify({ note: 'Здравей, архив ✓', n: [1, 2, 3] });

function flipLastByte(b64: string): string {
  const bytes = fromBase64(b64);
  bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1;
  return toBase64(bytes);
}

// 600 000 PBKDF2 iterations per call are deliberately slow.
describe('WebBackupCrypto', { timeout: 30_000 }, () => {
  it('round-trips UTF-8 text with fresh salt and IV and the agreed parameters', async () => {
    const a = await crypto.encrypt(PLAINTEXT, PASSPHRASE);
    const b = await crypto.encrypt(PLAINTEXT, PASSPHRASE);
    expect(BackupEnvelope.parse(a)).toEqual(a);
    expect(a.kdf).toMatchObject({ name: 'PBKDF2-SHA256', iterations: 600_000 });
    expect(fromBase64(a.kdf.saltB64)).toHaveLength(BACKUP_CRYPTO.saltBytes);
    expect(fromBase64(a.cipher.ivB64)).toHaveLength(BACKUP_CRYPTO.ivBytes);
    expect(fromBase64(a.ciphertextB64)).toHaveLength(new TextEncoder().encode(PLAINTEXT).length + 16);
    expect(a.kdf.saltB64).not.toBe(b.kdf.saltB64);
    expect(a.cipher.ivB64).not.toBe(b.cipher.ivB64);
    expect(JSON.stringify(a)).not.toContain('архив');
    expect(await crypto.decrypt(a, PASSPHRASE)).toBe(PLAINTEXT);
  });

  it('rejects a wrong passphrase with a typed error', async () => {
    const envelope = await crypto.encrypt(PLAINTEXT, PASSPHRASE);
    await expect(crypto.decrypt(envelope, `${PASSPHRASE}!`)).rejects.toBeInstanceOf(BackupCryptoError);
    await expect(crypto.decrypt(envelope, `${PASSPHRASE}!`)).rejects.toMatchObject({ code: 'bad_passphrase_or_corrupt' });
  });

  it('rejects tampered ciphertext, IV or salt', async () => {
    const envelope = await crypto.encrypt(PLAINTEXT, PASSPHRASE);
    const tampered = [
      { ...envelope, ciphertextB64: flipLastByte(envelope.ciphertextB64) },
      { ...envelope, cipher: { ...envelope.cipher, ivB64: flipLastByte(envelope.cipher.ivB64) } },
      { ...envelope, kdf: { ...envelope.kdf, saltB64: flipLastByte(envelope.kdf.saltB64) } },
      { ...envelope, ciphertextB64: '***' },
    ];
    for (const t of tampered) await expect(crypto.decrypt(t, PASSPHRASE)).rejects.toMatchObject({ code: 'bad_passphrase_or_corrupt' });
  });

  it('decrypts the shared fixture produced by an independent WebCrypto script (same fixture as Kotlin)', async () => {
    expect(fixture.kdf.iterations).toBe(600_000);
    expect(await crypto.decrypt(fixture, FIXTURE_PASSPHRASE)).toBe(FIXTURE_PLAINTEXT);
    await expect(crypto.decrypt(fixture, 'грешна парола')).rejects.toBeInstanceOf(BackupCryptoError);
  });
});
