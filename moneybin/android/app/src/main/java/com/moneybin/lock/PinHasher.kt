package com.moneybin.lock

import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * Salted PBKDF2 hashing for the app PIN. Stored form: `v1$<iterations>$<saltHex>$<hashHex>`.
 * The PIN itself is never stored.
 */
object PinHasher {
  private const val ITERATIONS = 120_000
  private const val KEY_BITS = 256
  private const val SALT_BYTES = 16
  private val PIN_RE = Regex("^[0-9]{4,6}$")

  fun isValidPin(pin: String): Boolean = PIN_RE.matches(pin)

  fun hash(pin: String, salt: ByteArray = newSalt(), iterations: Int = ITERATIONS): String {
    require(isValidPin(pin)) { "PIN must be 4 to 6 digits" }
    return "v1$$iterations$${salt.toHex()}$${derive(pin, salt, iterations).toHex()}"
  }

  fun verify(pin: String, stored: String): Boolean {
    val parts = stored.split('$')
    if (parts.size != 4 || parts[0] != "v1") return false
    val iterations = parts[1].toIntOrNull() ?: return false
    val salt = parts[2].fromHex() ?: return false
    val expected = parts[3].fromHex() ?: return false
    if (!isValidPin(pin)) return false
    return MessageDigest.isEqual(derive(pin, salt, iterations), expected)
  }

  /** Lockout after repeated failures: none for the first 4, then 30s doubling up to 15 min. */
  fun lockoutMs(failures: Int): Long {
    if (failures < 5) return 0
    val steps = (failures - 5).coerceAtMost(5)
    return (30_000L shl steps).coerceAtMost(15 * 60_000L)
  }

  private fun newSalt(): ByteArray = ByteArray(SALT_BYTES).also { SecureRandom().nextBytes(it) }

  private fun derive(pin: String, salt: ByteArray, iterations: Int): ByteArray {
    val spec = PBEKeySpec(pin.toCharArray(), salt, iterations, KEY_BITS)
    try {
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    } finally {
      spec.clearPassword()
    }
  }

  private fun ByteArray.toHex(): String = joinToString("") { "%02x".format(it) }

  private fun String.fromHex(): ByteArray? {
    if (length % 2 != 0) return null
    return try {
      ByteArray(length / 2) { i -> substring(i * 2, i * 2 + 2).toInt(16).toByte() }
    } catch (_: NumberFormatException) {
      null
    }
  }
}
