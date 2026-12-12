package com.moneybin.scan

/**
 * Pure scanning rules for Smart Cart (no Android / ML Kit imports, so they are JVM unit-tested):
 * ML Kit format constants -> names, GTIN check digits, UPC-E expansion and a "stable read" filter
 * that only accepts a barcode once the analyzer has seen the same value twice in a short window.
 */
object ScanLogic {
  // Values of com.google.mlkit.vision.barcode.common.Barcode.FORMAT_* (documented, stable API).
  const val FORMAT_CODE_128 = 1
  const val FORMAT_EAN_13 = 32
  const val FORMAT_EAN_8 = 64
  const val FORMAT_QR_CODE = 256
  const val FORMAT_UPC_A = 512
  const val FORMAT_UPC_E = 1024

  /** Formats the scanner accepts (bitwise OR, for BarcodeScannerOptions). */
  const val SUPPORTED_FORMATS =
      FORMAT_EAN_13 or FORMAT_EAN_8 or FORMAT_UPC_A or FORMAT_UPC_E or FORMAT_CODE_128 or FORMAT_QR_CODE

  fun formatName(format: Int): String =
      when (format) {
        FORMAT_EAN_13 -> "ean_13"
        FORMAT_EAN_8 -> "ean_8"
        FORMAT_UPC_A -> "upc_a"
        FORMAT_UPC_E -> "upc_e"
        FORMAT_CODE_128 -> "code_128"
        FORMAT_QR_CODE -> "qr"
        else -> "unknown"
      }

  private fun allDigits(s: String) = s.isNotEmpty() && s.all { it in '0'..'9' }

  /** Mod-10 GTIN check digit for the digits before the check digit. */
  fun gtinCheckDigit(body: String): Int {
    var sum = 0
    for ((i, c) in body.reversed().withIndex()) {
      val d = c - '0'
      sum += if (i % 2 == 0) d * 3 else d
    }
    return (10 - sum % 10) % 10
  }

  /** True for an 8, 12, 13 or 14 digit GTIN whose last digit is the correct check digit. */
  fun isValidGtin(code: String): Boolean {
    if (!allDigits(code) || code.length !in setOf(8, 12, 13, 14)) return false
    return gtinCheckDigit(code.dropLast(1)) == code.last() - '0'
  }

  /**
   * Expand an 8-digit UPC-E (number system 0/1 + 6 digits + check) to its 12-digit UPC-A, keeping
   * the given check digit. Returns null for anything that is not shaped like a UPC-E.
   */
  fun expandUpcE(code: String): String? {
    if (code.length != 8 || !allDigits(code)) return null
    val ns = code[0]
    if (ns != '0' && ns != '1') return null
    val d = code.substring(1, 7)
    val check = code[7]
    val body =
        when (d[5]) {
          '0', '1', '2' -> "${d[0]}${d[1]}${d[5]}0000${d[2]}${d[3]}${d[4]}"
          '3' -> "${d[0]}${d[1]}${d[2]}00000${d[3]}${d[4]}"
          '4' -> "${d[0]}${d[1]}${d[2]}${d[3]}00000${d[4]}"
          else -> "${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}0000${d[5]}"
        }
    return "$ns$body$check"
  }

  /** Check-digit validity for a decoded value of the given format name; true for formats without one. */
  fun checksumValid(value: String, format: String): Boolean =
      when (format) {
        "ean_13" -> value.length == 13 && isValidGtin(value)
        "ean_8" -> value.length == 8 && isValidGtin(value)
        "upc_a" -> value.length == 12 && isValidGtin(value)
        "upc_e" -> {
          // ML Kit may report UPC-E as the 8-digit code or already expanded to 12 digits
          when (value.length) {
            8 -> expandUpcE(value)?.let { isValidGtin(it) } ?: false
            12 -> isValidGtin(value)
            else -> false
          }
        }
        else -> true
      }

  /** Whether a format carries a GTIN check digit that must be valid before accepting a read. */
  fun needsChecksum(format: String): Boolean = format in setOf("ean_13", "ean_8", "upc_a", "upc_e")
}

/**
 * Accepts a value only after [requiredHits] consecutive reads of the same value, each within
 * [windowMs] of the previous one. A different value (or a gap) starts over. After an accept the
 * filter resets, so the caller decides what happens next.
 */
class StableReadFilter(
    private val requiredHits: Int = 2,
    private val windowMs: Long = 1500,
    private val clock: () -> Long = { System.currentTimeMillis() },
) {
  private var last: String? = null
  private var hits = 0
  private var lastAt = 0L

  @Synchronized
  fun offer(value: String): Boolean {
    val now = clock()
    if (value == last && now - lastAt <= windowMs) {
      hits += 1
    } else {
      last = value
      hits = 1
    }
    lastAt = now
    if (hits >= requiredHits) {
      reset()
      return true
    }
    return false
  }

  @Synchronized
  fun reset() {
    last = null
    hits = 0
    lastAt = 0L
  }
}
