// Writes packages/contracts/fixtures/backup-envelope.v1.json with an independent WebCrypto producer (Node).
// The web adapter (vitest) and the Android BackupCipher (JUnit) must both decrypt it to BACKUP_FIXTURE_PLAINTEXT.
import { webcrypto } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const BACKUP_FIXTURE_PASSPHRASE = 'тестова парола 2026!';
const BACKUP_FIXTURE_PLAINTEXT = '{"проба":"FitnessCoach архив","ok":true}';

const ITERATIONS = 600_000;
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

async function main(): Promise<void> {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const material = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(BACKUP_FIXTURE_PASSPHRASE), 'PBKDF2', false, ['deriveKey']);
  const key = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const sealed = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, new TextEncoder().encode(BACKUP_FIXTURE_PLAINTEXT));
  const envelope = {
    format: 'fitnesscoach-backup',
    formatVersion: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, saltB64: b64(salt) },
    cipher: { name: 'AES-256-GCM', ivB64: b64(iv) },
    ciphertextB64: b64(new Uint8Array(sealed)),
  };
  const target = new URL('../packages/contracts/fixtures/backup-envelope.v1.json', import.meta.url);
  writeFileSync(target, `${JSON.stringify(envelope, null, 2)}\n`);
  console.log(`wrote ${target.pathname}`);
}

await main();
