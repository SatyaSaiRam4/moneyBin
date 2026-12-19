package com.moneybin.voice

/**
 * Battery saver for the always-on wake-word listener (pure, unit-tested). The recogniser is only fed
 * audio while there is sound above the room's noise floor, plus a short pre-roll before it and a
 * hang-over after it. In a quiet room it is almost always idle (no CPU for speech recognition).
 *
 * Feed it one frame RMS (0..1) at a time with the frame length in ms.
 */
class EnergyGate(
    private val frameMs: Int = 30,
    private val prerollMs: Int = 450,
    private val hangoverMs: Int = 900,
    private val minLevel: Double = 0.012,
    private val ratio: Double = 3.0,
) {
  private var floor = 0.01
  private var hang = 0
  val prerollFrames: Int get() = (prerollMs / frameMs).coerceAtLeast(1)
  private val hangFrames: Int get() = (hangoverMs / frameMs).coerceAtLeast(1)

  /** True when this frame (and the buffered pre-roll, on the opening frame) should go to the recogniser. */
  fun feed(rms: Double): Boolean {
    val loud = rms >= minLevel && rms >= floor * ratio
    // learn the noise floor: quickly down, slowly up, never from clearly loud speech
    if (rms < floor) floor = (floor + (rms - floor) * 0.1).coerceAtLeast(0.002)
    else if (rms < floor * ratio * 2) floor = (floor + (rms - floor) * 0.01).coerceAtMost(0.08)
    if (loud) {
      hang = hangFrames
      return true
    }
    if (hang > 0) {
      hang--
      return true
    }
    return false
  }

  val open: Boolean get() = hang > 0
}
