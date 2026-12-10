/**
 * Counts active painting time only: the time between interactions, with every gap longer than
 * IDLE_MS counted as IDLE_MS (someone who walks away is not "painting").
 */
export const IDLE_MS = 20_000;

export class ActiveTime {
  private last: number | null = null;
  private ms: number;

  constructor(initialSeconds = 0) {
    this.ms = initialSeconds * 1000;
  }

  /** Call on every interaction (pointer down/move, tool change). */
  touch(now: number) {
    if (this.last !== null) this.ms += Math.min(IDLE_MS, Math.max(0, now - this.last));
    this.last = now;
  }

  /** Call when the page is hidden, so time away is not counted. */
  pause() {
    this.last = null;
  }

  get millis() {
    return Math.floor(this.ms);
  }

  get seconds() {
    return Math.floor(this.ms / 1000);
  }
}
