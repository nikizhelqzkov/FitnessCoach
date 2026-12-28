package bg.fitnesscoach.family

import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.CodingErrorAction
import java.security.GeneralSecurityException
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Envelope fields produced and consumed by [BackupCipher]; base64 is standard with padding. */
data class SealedBackup(val iterations: Int, val saltB64: String, val ivB64: String, val ciphertextB64: String)

/** Wrong passphrase, tampered data or a malformed envelope – deliberately indistinguishable. */
class BadPassphraseOrCorruptException(cause: Throwable? = null) : GeneralSecurityException(CODE, cause) {
  companion object {
    const val CODE = "bad_passphrase_or_corrupt"
  }
}

/**
 * PBKDF2-HMAC-SHA256 + AES-256-GCM with the WebCrypto layout (128-bit tag appended to the ciphertext),
 * so backups move freely between the Android app and the PWA. Plain JVM code, unit-testable without Android.
 */
class BackupCipher(private val random: SecureRandom = SecureRandom()) {

  fun encrypt(plaintext: String, passphrase: CharArray): SealedBackup {
    val salt = ByteArray(SALT_BYTES).also(random::nextBytes)
    val iv = ByteArray(IV_BYTES).also(random::nextBytes)
    val sealed = cipher(Cipher.ENCRYPT_MODE, passphrase, salt, ITERATIONS, iv).doFinal(plaintext.toByteArray(Charsets.UTF_8))
    val b64 = Base64.getEncoder()
    return SealedBackup(ITERATIONS, b64.encodeToString(salt), b64.encodeToString(iv), b64.encodeToString(sealed))
  }

  fun decrypt(sealed: SealedBackup, passphrase: CharArray): String {
    val b64 = Base64.getDecoder()
    val (salt, iv, data) =
      try {
        Triple(b64.decode(sealed.saltB64), b64.decode(sealed.ivB64), b64.decode(sealed.ciphertextB64))
      } catch (e: IllegalArgumentException) {
        throw BadPassphraseOrCorruptException(e)
      }
    val valid = sealed.iterations in MIN_ITERATIONS..MAX_ITERATIONS &&
      salt.size >= SALT_BYTES && iv.size == IV_BYTES && data.size >= TAG_BITS / 8
    if (!valid) throw BadPassphraseOrCorruptException()
    val plain =
      try {
        cipher(Cipher.DECRYPT_MODE, passphrase, salt, sealed.iterations, iv).doFinal(data)
      } catch (e: AEADBadTagException) {
        throw BadPassphraseOrCorruptException(e)
      }
    return try {
      Charsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT)
        .onUnmappableCharacter(CodingErrorAction.REPORT)
        .decode(ByteBuffer.wrap(plain))
        .toString()
    } catch (e: CharacterCodingException) {
      throw BadPassphraseOrCorruptException(e)
    }
  }

  private fun cipher(mode: Int, passphrase: CharArray, salt: ByteArray, iterations: Int, iv: ByteArray): Cipher {
    val spec = PBEKeySpec(passphrase, salt, iterations, KEY_BITS)
    val keyBytes =
      try {
        SecretKeyFactory.getInstance(KDF).generateSecret(spec).encoded
      } finally {
        spec.clearPassword()
      }
    try {
      return Cipher.getInstance(TRANSFORMATION).apply {
        init(mode, SecretKeySpec(keyBytes, "AES"), GCMParameterSpec(TAG_BITS, iv))
      }
    } finally {
      keyBytes.fill(0)
    }
  }

  companion object {
    const val ITERATIONS = 600_000
    const val MIN_ITERATIONS = 100_000
    const val MAX_ITERATIONS = 5_000_000
    private const val SALT_BYTES = 16
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private const val KEY_BITS = 256
    private const val KDF = "PBKDF2WithHmacSHA256"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
  }
}
