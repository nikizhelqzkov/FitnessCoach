package bg.fitnesscoach.family

import java.io.File
import java.security.SecureRandom
import java.util.Base64
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class BackupCipherTest {
  // Gradle runs unit tests from the module directory (apps/mobile/android/app).
  private val fixture = File("../../../../packages/contracts/fixtures/backup-envelope.v1.json")
  private val cipher = BackupCipher(SecureRandom())

  private fun fixtureEnvelope(): SealedBackup {
    val root = Json.parseToJsonElement(fixture.readText()).jsonObject
    val kdf = root.getValue("kdf").jsonObject
    val sealedCipher = root.getValue("cipher").jsonObject
    assertEquals("PBKDF2-SHA256", kdf.getValue("name").jsonPrimitive.content)
    assertEquals("AES-256-GCM", sealedCipher.getValue("name").jsonPrimitive.content)
    return SealedBackup(
      iterations = kdf.getValue("iterations").jsonPrimitive.int,
      saltB64 = kdf.getValue("saltB64").jsonPrimitive.content,
      ivB64 = sealedCipher.getValue("ivB64").jsonPrimitive.content,
      ciphertextB64 = root.getValue("ciphertextB64").jsonPrimitive.content,
    )
  }

  @Test
  fun `decrypts the WebCrypto fixture shared with the PWA`() {
    val envelope = fixtureEnvelope()
    assertEquals(600_000, envelope.iterations)
    assertEquals(FIXTURE_PLAINTEXT, cipher.decrypt(envelope, FIXTURE_PASSPHRASE.toCharArray()))
  }

  @Test
  fun `wrong passphrase on the fixture is reported as bad_passphrase_or_corrupt`() {
    val error = assertThrows(BadPassphraseOrCorruptException::class.java) {
      cipher.decrypt(fixtureEnvelope(), "грешна парола".toCharArray())
    }
    assertEquals("bad_passphrase_or_corrupt", error.message)
  }

  @Test
  fun `round-trips UTF-8 with fresh salt and IV and the WebCrypto layout`() {
    val plaintext = """{"бележка":"Здравей, архив ✓"}"""
    val a = cipher.encrypt(plaintext, PASSPHRASE.toCharArray())
    val b = cipher.encrypt(plaintext, PASSPHRASE.toCharArray())
    val b64 = Base64.getDecoder()
    assertEquals(BackupCipher.ITERATIONS, a.iterations)
    assertEquals(16, b64.decode(a.saltB64).size)
    assertEquals(12, b64.decode(a.ivB64).size)
    assertEquals(plaintext.toByteArray(Charsets.UTF_8).size + 16, b64.decode(a.ciphertextB64).size)
    assertNotEquals(a.saltB64, b.saltB64)
    assertNotEquals(a.ivB64, b.ivB64)
    assertEquals(plaintext, cipher.decrypt(a, PASSPHRASE.toCharArray()))
  }

  @Test
  fun `tampered ciphertext, IV, salt or parameters are rejected`() {
    val sealed = cipher.encrypt("payload", PASSPHRASE.toCharArray())
    val flipped = { b64: String ->
      val bytes = Base64.getDecoder().decode(b64)
      bytes[bytes.size - 1] = (bytes[bytes.size - 1].toInt() xor 1).toByte()
      Base64.getEncoder().encodeToString(bytes)
    }
    listOf(
      sealed.copy(ciphertextB64 = flipped(sealed.ciphertextB64)),
      sealed.copy(ivB64 = flipped(sealed.ivB64)),
      sealed.copy(saltB64 = flipped(sealed.saltB64)),
      sealed.copy(ciphertextB64 = "***"),
      sealed.copy(iterations = 1_000),
      sealed.copy(ivB64 = Base64.getEncoder().encodeToString(ByteArray(16))),
    ).forEach { bad ->
      assertThrows(BadPassphraseOrCorruptException::class.java) { cipher.decrypt(bad, PASSPHRASE.toCharArray()) }
    }
  }

  private companion object {
    // Same values as scripts/make-backup-fixture.ts and apps/web-family/src/backupCrypto.test.ts.
    const val FIXTURE_PASSPHRASE = "тестова парола 2026!"
    const val FIXTURE_PLAINTEXT = """{"проба":"FitnessCoach архив","ok":true}"""
    const val PASSPHRASE = "много дълга парола"
  }
}
