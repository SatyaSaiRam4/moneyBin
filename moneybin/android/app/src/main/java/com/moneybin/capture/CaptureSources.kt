package com.moneybin.capture

/**
 * Single allowlist of apps whose notifications we look at. Everything else is ignored unread.
 *
 * Two separate facts per package:
 *  - [sourceKind]: where the notification came from ("sms" app, "upi_app", "bank_app", "other")
 *  - [appSource]: the payment platform sent to the backend ("phonepe", "gpay", "paytm", "bank", "other")
 *
 * SMS apps are allowlisted so bank SMS alerts are seen, but their notifications only get past the
 * sender gate ([SmsSenders]) when the sender is a bank / commercial header; personal chats are
 * dropped before the message text is read.
 */
object CaptureSources {
  const val KIND_SMS = "sms"
  const val KIND_UPI_APP = "upi_app"
  const val KIND_BANK_APP = "bank_app"
  const val KIND_OTHER = "other"
  /** A mail app (Gmail, Outlook...): only looked at when the user turned "Email alerts" on, and only for bank senders. */
  const val KIND_EMAIL = "email"

  private data class Src(val kind: String, val platform: String)

  private val PACKAGES: Map<String, Src> =
      mapOf(
          // UPI apps
          "com.phonepe.app" to Src(KIND_UPI_APP, "phonepe"),
          "com.google.android.apps.nbu.paisa.user" to Src(KIND_UPI_APP, "gpay"),
          "net.one97.paytm" to Src(KIND_UPI_APP, "paytm"),
          "in.org.npci.upiapp" to Src(KIND_UPI_APP, "bank"), // BHIM
          // Bank apps
          "com.sbi.lotusintouch" to Src(KIND_BANK_APP, "bank"), // SBI YONO
          "com.sbi.SBIFreedomPlus" to Src(KIND_BANK_APP, "bank"), // SBI YONO Lite
          "com.snapwork.hdfc" to Src(KIND_BANK_APP, "bank"), // HDFC Bank
          "com.csam.icici.bank.imobile" to Src(KIND_BANK_APP, "bank"), // ICICI iMobile
          "com.axis.mobile" to Src(KIND_BANK_APP, "bank"), // Axis Mobile
          "com.msf.kbank.mobile" to Src(KIND_BANK_APP, "bank"), // Kotak
          "com.bankofbaroda.mconnect" to Src(KIND_BANK_APP, "bank"), // BoB World
          "com.fss.pnbpsp" to Src(KIND_BANK_APP, "bank"), // PNB
          "com.infrasoft.uboi" to Src(KIND_BANK_APP, "bank"), // Union Bank
          "com.canarabank.mobility" to Src(KIND_BANK_APP, "bank"), // Canara ai1
          "com.idfcfirstbank.optimus" to Src(KIND_BANK_APP, "bank"), // IDFC FIRST Bank
          "com.fedmobile" to Src(KIND_BANK_APP, "bank"), // Federal Bank FedMobile
          // Wallet / other payment apps
          "com.mobikwik_new" to Src(KIND_OTHER, "other"), // MobiKwik
          "com.freecharge.android" to Src(KIND_OTHER, "other"), // Freecharge
          "in.amazon.mShop.android.shopping" to Src(KIND_OTHER, "other"), // Amazon Pay
          "com.dreamplug.androidapp" to Src(KIND_OTHER, "other"), // CRED
          // SMS apps (bank SMS alerts). Payment platform is "bank": the SMS comes from the bank.
          "com.google.android.apps.messaging" to Src(KIND_SMS, "bank"), // Google Messages
          "android.sms.direct" to Src(KIND_SMS, "bank"), // SmsReceiver (RECEIVE_SMS)
          "com.samsung.android.messaging" to Src(KIND_SMS, "bank"), // Samsung Messages
          "com.android.messaging" to Src(KIND_SMS, "bank"), // AOSP Messaging
          "com.android.mms" to Src(KIND_SMS, "bank"), // Xiaomi / OnePlus / older OEM Messaging
          "com.motorola.messaging" to Src(KIND_SMS, "bank"), // Motorola Messaging
          "com.oneplus.mms" to Src(KIND_SMS, "bank"), // OnePlus Messages
          "com.miui.smsextra" to Src(KIND_SMS, "bank"), // Xiaomi SMS helper
          "com.truecaller" to Src(KIND_SMS, "bank"), // Truecaller SMS
          // Mail apps (bank transaction e-mails shown as notifications; see EmailAlerts for the sender gate)
          "com.google.android.gm" to Src(KIND_EMAIL, "bank"), // Gmail
          "com.google.android.gm.lite" to Src(KIND_EMAIL, "bank"), // Gmail Go
          "com.microsoft.office.outlook" to Src(KIND_EMAIL, "bank"), // Outlook
          "com.yahoo.mobile.client.android.mail" to Src(KIND_EMAIL, "bank"), // Yahoo Mail
          "com.samsung.android.email.provider" to Src(KIND_EMAIL, "bank"), // Samsung Email
          "com.android.email" to Src(KIND_EMAIL, "bank"), // AOSP / Mi Mail
          "com.miui.mail" to Src(KIND_EMAIL, "bank"), // Xiaomi Mail
          "ch.protonmail.android" to Src(KIND_EMAIL, "bank"), // Proton Mail
          "com.fsck.k9" to Src(KIND_EMAIL, "bank"), // K-9 / Thunderbird
          "net.thunderbird.android" to Src(KIND_EMAIL, "bank"), // Thunderbird
      )

  fun isAllowed(packageName: String?): Boolean = packageName != null && PACKAGES.containsKey(packageName)

  fun isMailApp(packageName: String?): Boolean = packageName != null && PACKAGES[packageName]?.kind == KIND_EMAIL

  fun isSmsApp(packageName: String?): Boolean = packageName != null && PACKAGES[packageName]?.kind == KIND_SMS

  /** Where the notification came from: "sms" | "upi_app" | "bank_app" | "email" | "other". */
  fun sourceKind(packageName: String): String = PACKAGES[packageName]?.kind ?: KIND_OTHER

  /** Payment platform for the backend's app_source. */
  fun appSource(packageName: String): String = PACKAGES[packageName]?.platform ?: "other"
}
