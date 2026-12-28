package bg.fitnesscoach.family

import android.os.Build
import bg.fitnesscoach.family.specs.NativeBackupCryptoSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.security.GeneralSecurityException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

class BackupCryptoModule(context: ReactApplicationContext) : NativeBackupCryptoSpec(context) {
  private val cipher = BackupCipher()
  // Key derivation takes a moment; keep it off the JS and UI threads.
  private val worker: ExecutorService = Executors.newSingleThreadExecutor()

  override fun getName(): String = NAME

  override fun encrypt(plaintext: String, passphrase: String, promise: Promise) {
    val secret = passphrase.toCharArray()
    runSecret(secret, promise) {
      val sealed = cipher.encrypt(plaintext, secret)
      Arguments.createMap().apply {
        putInt("iterations", sealed.iterations)
        putString("saltB64", sealed.saltB64)
        putString("ivB64", sealed.ivB64)
        putString("ciphertextB64", sealed.ciphertextB64)
      }
    }
  }

  override fun decrypt(
    saltB64: String,
    ivB64: String,
    ciphertextB64: String,
    iterations: Double,
    passphrase: String,
    promise: Promise,
  ) {
    val secret = passphrase.toCharArray()
    runSecret(secret, promise) { cipher.decrypt(SealedBackup(iterations.toInt(), saltB64, ivB64, ciphertextB64), secret) }
  }

  private fun runSecret(secret: CharArray, promise: Promise, work: () -> Any) {
    // PBKDF2WithHmacSHA256 and java.util.Base64 exist from Android 8.0.
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      secret.fill('\u0000')
      promise.reject(E_UNSUPPORTED, "Encrypted backups need Android 8.0 or newer")
      return
    }
    worker.execute {
      try {
        promise.resolve(work())
      } catch (e: BadPassphraseOrCorruptException) {
        promise.reject(BadPassphraseOrCorruptException.CODE, "Wrong passphrase or damaged backup", e)
      } catch (e: GeneralSecurityException) {
        promise.reject(E_CRYPTO, "Backup encryption failed", e)
      } catch (e: RuntimeException) {
        promise.reject(E_CRYPTO, "Backup encryption failed", e)
      } finally {
        secret.fill('\u0000')
      }
    }
  }

  override fun invalidate() {
    worker.shutdown()
    super.invalidate()
  }

  companion object {
    const val NAME = "FcBackupCrypto"
    private const val E_UNSUPPORTED = "E_UNSUPPORTED"
    private const val E_CRYPTO = "E_BACKUP_CRYPTO"
  }
}
