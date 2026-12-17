export type ClockListener = (dtMs: number, nowMs: number) => void;

/**
 * The single source of time. Everything that animates subscribes here, so
 * pausing the clock freezes the whole game and stepping it replays exact frames.
 */
export class Clock {
  #nowMs = 0;
  #paused = false;
  readonly #listeners = new Set<ClockListener>();

  get nowMs(): number {
    return this.#nowMs;
  }

  get paused(): boolean {
    return this.#paused;
  }

  pause(): void {
    this.#paused = true;
  }

  resume(): void {
    this.#paused = false;
  }

  /** Real time passing. Ignored while paused. */
  advance(dtMs: number): void {
    if (!this.#paused) this.#apply(dtMs);
  }

  /** Moves time forward by exactly `dtMs`, paused or not. */
  step(dtMs: number): void {
    this.#apply(dtMs);
  }

  subscribe(listener: ClockListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #apply(dtMs: number): void {
    if (!(dtMs >= 0)) throw new RangeError(`Clock cannot move by ${dtMs} ms`);
    this.#nowMs += dtMs;
    for (const listener of this.#listeners) listener(dtMs, this.#nowMs);
  }
}

/** Longest real-time gap passed on as one tick; a background tab resumes without a jump. */
const MAX_FRAME_MS = 100;

/** Feeds animation frames into a clock. Returns a function that stops it. */
export function driveWithAnimationFrames(clock: Clock): () => void {
  let last: number | null = null;
  let handle = requestAnimationFrame(function frame(timestamp) {
    if (last !== null) clock.advance(Math.min(timestamp - last, MAX_FRAME_MS));
    last = timestamp;
    handle = requestAnimationFrame(frame);
  });
  return () => cancelAnimationFrame(handle);
}
