package com.moneybin.capture

/**
 * Phase 1B capture ownership: which signed-in profile may upload a queued payment event.
 *
 * - Each queued event is tagged with the profile that owned capture on this phone when it was read
 *   (`owner_id`). Events read before any owner was known are untagged and belong to the first owner
 *   set on this phone ([bound]).
 * - Only the signed-in profile that matches the tag may drain (upload) it. Nobody signed in (null) or
 *   a different profile sees nothing, so a queue is never uploaded under another account.
 */
object CaptureOwnership {
  const val FIELD = "owner_id"

  /** Owner to stamp on a newly read event (null = not yet known; claimed later). */
  fun tagFor(bound: String?): String? = bound?.takeIf { it.isNotBlank() }

  /** The profile an event belongs to: its own tag, else the phone's bound owner. */
  fun ownerOf(eventOwner: String?, bound: String?): String? =
      eventOwner?.takeIf { it.isNotBlank() } ?: tagFor(bound)

  /** May [requester] (the signed-in profile, or null when signed out) upload this event? */
  fun visibleTo(eventOwner: String?, bound: String?, requester: String?): Boolean {
    if (requester.isNullOrBlank()) return false
    return ownerOf(eventOwner, bound) == requester
  }
}
