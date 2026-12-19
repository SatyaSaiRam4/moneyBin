package com.moneybin.capture

/**
 * Tells real OTP / verification messages apart from transaction alerts that merely carry a
 * security footer ("Never Share OTP/PIN/CVV", "Do not share your OTP", "Not you? Call ...").
 *
 * Rule of thumb: strip the known warning footers first. If what is left still talks about an
 * OTP / code / PIN / password, or a 4-8 digit code sits next to such wording, the message exists to
 * deliver or ask for a secret and is rejected. Otherwise the stripped text is parsed.
 */
object OtpClassifier {
  private val I = RegexOption.IGNORE_CASE

  private const val SECRET = "(?:otp|one[\\s-]*time[\\s-]*pass(?:word|code)?|m?pin|cvv|password|passcode|card\\s+details|credentials|bank\\s+details)"

  /** Known warning footers. Each removes the phrase up to the end of its sentence. */
  val FOOTERS: List<Regex> =
      listOf(
          // "Never Share OTP/PIN/CVV-Union Bank of India", "Never share your OTP with anyone"
          Regex("\\bnever\\s+(?:ever\\s+)?share\\s+(?:your\\s+|ur\\s+)?$SECRET[^.\\n]*", I),
          // "Do not share your OTP/PIN with anyone", "Pls don't share OTP", "Don't share CVV"
          Regex("\\b(?:(?:pls|please|kindly)\\s+)?(?:do\\s+not|don'?t|dont|never)\\s+(?:disclose|share|reveal)\\b[^.\\n]*?$SECRET[^.\\n]*", I),
          // "Bank never asks for OTP", "SBI never calls for PIN"
          Regex("\\b(?:bank|we|sbi|hdfc|icici|axis)\\s+(?:will\\s+)?(?:never|does\\s+not|do\\s+not|doesn'?t)\\s+(?:ask|call|request)[^.\\n]*", I),
          // "Not you? Call 1800...", "If not u? call", "If not done by you, call/SMS BLOCK"
          Regex("\\bnot\\s+(?:you|u)\\s*\\??(?:\\s*\\n\\s*(?:call|sms|report|contact|write)\\b)?[^.\\n]*", I),
          Regex("\\bif\\s+(?:this\\s+(?:was|is)\\s+)?not\\s+(?:done\\s+|initiated\\s+|made\\s+)?(?:by\\s+)?(?:you|u)\\b[^.\\n]*", I),
          Regex("\\bif\\s+not\\s+initiated\\b[^.\\n]*", I),
          Regex("\\b(?:to\\s+)?report\\s+(?:fraud|unauthori[sz]ed)[^.\\n]*", I),
          Regex("\\bbeware\\s+of\\s+fraud[^.\\n]*", I),
          Regex("\\bfor\\s+dispute[^.\\n]*", I),
      )

  private val SECRET_WORDING =
      Regex(
          "\\botp\\b|one[\\s-]*time[\\s-]*pass(?:word|code)?|verification\\s+code|security\\s+code|auth(?:entication)?\\s+code|\\bm?pin\\b|\\bcvv\\b|password|passcode|\\buse\\s+code\\b|\\bcode\\s+is\\b",
          I,
      )

  // A standalone 4-8 digit code (not part of an amount, account mask, date, time or phone number).
  private const val CODE = "(?<![\\d.,:/*Xx-])\\d{4,8}(?![\\d.,:/-]\\d|\\d)"
  private val CODE_NEAR_WORD =
      Regex(
          "(?:\\botp\\b|\\bcode\\b|verification|password|passcode|\\bpin\\b)[^\\n]{0,40}?$CODE|$CODE[^\\n]{0,25}?(?:\\botp\\b|\\bcode\\b|verification|password|passcode)",
          I,
      )

  // "OTP 482913", "OTP: 482913", "code is 4821": a code right next to the word, even inside a footer.
  private val CODE_RIGHT_AFTER_WORD =
      Regex("\\b(?:otp|code|passcode|password)\\b\\s*(?:is\\s*|:\\s*|-\\s*)?$CODE", I)

  fun stripFooters(text: String): String {
    var s = text
    for (f in FOOTERS) s = f.replace(s, " ")
    return s.replace(Regex("[ \\t]+"), " ").trim()
  }

  /** True when the message is an OTP / verification / PIN message (never parsed). */
  fun isOtp(text: String): Boolean {
    if (CODE_RIGHT_AFTER_WORD.containsMatchIn(text)) return true
    val stripped = stripFooters(text)
    if (CODE_NEAR_WORD.containsMatchIn(stripped)) return true
    return SECRET_WORDING.containsMatchIn(stripped)
  }
}
