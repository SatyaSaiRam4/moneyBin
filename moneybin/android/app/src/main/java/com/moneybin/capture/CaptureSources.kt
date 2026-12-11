package com.moneybin.capture

/** Single allowlist of apps whose notifications we parse. Everything else is ignored unread. */
object CaptureSources {
  private val PACKAGES: Map<String, String> =
      mapOf(
          "com.phonepe.app" to "phonepe",
          "com.google.android.apps.nbu.paisa.user" to "gpay",
          "net.one97.paytm" to "paytm",
          "com.sbi.lotusintouch" to "bank", // SBI YONO
          "com.sbi.SBIFreedomPlus" to "bank", // SBI YONO Lite
          "com.snapwork.hdfc" to "bank", // HDFC Bank
          "com.csam.icici.bank.imobile" to "bank", // ICICI iMobile
          "com.axis.mobile" to "bank", // Axis Mobile
          "com.msf.kbank.mobile" to "bank", // Kotak
          "com.bankofbaroda.mconnect" to "bank", // BoB World
          "com.fss.pnbpsp" to "bank", // PNB
          "com.infrasoft.uboi" to "bank", // Union Bank
          "com.canarabank.mobility" to "bank", // Canara ai1
          "in.org.npci.upiapp" to "bank", // BHIM
          "in.amazon.mShop.android.shopping" to "other", // Amazon Pay
          "com.dreamplug.androidapp" to "other", // CRED
      )

  fun isAllowed(packageName: String?): Boolean = packageName != null && PACKAGES.containsKey(packageName)

  fun appSource(packageName: String): String = PACKAGES[packageName] ?: "other"
}
