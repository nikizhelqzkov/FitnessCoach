package bg.fitnesscoach.family

/** Counts overlapping cues (a beep followed by speech) so music is lowered once and restored after the last one. */
class FocusCounter(private val acquire: () -> Unit, private val release: () -> Unit) {
  private var holders = 0

  @Synchronized
  fun hold() {
    if (holders++ == 0) acquire()
  }

  @Synchronized
  fun drop() {
    if (holders == 0) return
    if (--holders == 0) release()
  }

  @Synchronized
  fun clear() {
    if (holders > 0) release()
    holders = 0
  }
}
