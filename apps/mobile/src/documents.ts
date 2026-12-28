import { BackupCryptoError, isBackupCryptoError, toBackupEnvelope, type BackupCrypto, type FileExchange, type PdfExporter } from '@fc/app';
import NativeBackupCrypto from '../specs/NativeBackupCrypto';
import NativeFiles from '../specs/NativeFiles';
import NativePdf from '../specs/NativePdf';

export const androidPdfExporter: PdfExporter = {
  print: (html, jobName) => NativePdf.print(html, jobName),
};

export const androidBackupCrypto: BackupCrypto = {
  encrypt: async (plaintext, passphrase) => toBackupEnvelope(await NativeBackupCrypto.encrypt(plaintext, passphrase)),
  decrypt: async (envelope, passphrase) => {
    try {
      return await NativeBackupCrypto.decrypt(envelope.kdf.saltB64, envelope.cipher.ivB64, envelope.ciphertextB64, envelope.kdf.iterations, passphrase);
    } catch (error) {
      if (isBackupCryptoError(error)) throw new BackupCryptoError({ cause: error });
      throw error;
    }
  },
};

export const androidFileExchange: FileExchange = {
  save: (fileName, mime, content) => NativeFiles.save(fileName, mime, content),
  open: async (mime) => (await NativeFiles.open(mime)) ?? undefined,
};
