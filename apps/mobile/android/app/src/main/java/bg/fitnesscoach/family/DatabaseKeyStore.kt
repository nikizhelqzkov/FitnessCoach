package bg.fitnesscoach.family

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The SQLCipher key is 32 random bytes, stored only as AES-GCM ciphertext wrapped by a
 * non-exportable Android Keystore key. Uninstalling the app destroys both.
 */
class DatabaseKeyStore(context: Context) {
  private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun getOrCreate(): String {
    val stored = prefs.getString(PREF_BLOB, null)
    if (stored != null) return unwrap(stored).toHex()
    val raw = ByteArray(32).also { SecureRandom().nextBytes(it) }
    if (!prefs.edit().putString(PREF_BLOB, wrap(raw)).commit()) error("Could not persist database key")
    return raw.toHex()
  }

  fun delete() {
    prefs.edit().remove(PREF_BLOB).commit()
    keyStore().deleteEntry(ALIAS)
  }

  private fun keyStore(): KeyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }

  private fun wrappingKey(): SecretKey {
    (keyStore().getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return generator.generateKey()
  }

  private fun wrap(raw: ByteArray): String {
    val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, wrappingKey()) }
    val blob = cipher.iv + cipher.doFinal(raw)
    return Base64.encodeToString(blob, Base64.NO_WRAP)
  }

  private fun unwrap(encoded: String): ByteArray {
    val blob = Base64.decode(encoded, Base64.NO_WRAP)
    val iv = blob.copyOfRange(0, IV_BYTES)
    val cipher = Cipher.getInstance(TRANSFORMATION).apply {
      init(Cipher.DECRYPT_MODE, wrappingKey(), GCMParameterSpec(128, iv))
    }
    return cipher.doFinal(blob, IV_BYTES, blob.size - IV_BYTES)
  }

  private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

  private companion object {
    const val ANDROID_KEYSTORE = "AndroidKeyStore"
    const val ALIAS = "fc_db_wrap_v1"
    const val PREFS = "fc_secure"
    const val PREF_BLOB = "db_key_v1"
    const val TRANSFORMATION = "AES/GCM/NoPadding"
    const val IV_BYTES = 12
  }
}
