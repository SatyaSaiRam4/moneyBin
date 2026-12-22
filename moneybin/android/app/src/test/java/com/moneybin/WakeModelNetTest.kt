package com.moneybin

import com.moneybin.voice.WakeModel
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files

/** Real download of the wake-word model (runs only with WAKE_NET=1). */
class WakeModelNetTest {
  @Test fun downloadsAndValidates() {
    assumeTrue(System.getenv("WAKE_NET") == "1")
    val root = Files.createTempDirectory("wake").toFile()
    var last = -1
    WakeModel.downloadTo(root) { last = it }
    val dir = File(root, WakeModel.NAME)
    check(WakeModel.looksValid(dir)) { "model not valid" }
    check(last == 100) { "progress ended at $last" }
    root.deleteRecursively()
  }
}
