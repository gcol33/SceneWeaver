import type { SoundCue } from '../game/state.ts';

/**
 * The one place sound is played. It is told what the state asks for (a music
 * track and the latest sound cue) and makes the audio elements match.
 */
export class AudioManager {
  readonly #music = new Audio();
  readonly #urlOf: (asset: string) => string;
  #track: string | null = null;
  #lastCue = 0;
  #blocked = false;

  constructor(urlOf: (asset: string) => string) {
    this.#urlOf = urlOf;
    this.#music.loop = true;
  }

  /** The music track that is playing or waiting for the browser's permission to play. */
  get track(): string | null {
    return this.#track;
  }

  /** Serial of the last sound cue that was played. */
  get lastCue(): number {
    return this.#lastCue;
  }

  /**
   * Makes the sound match the state. A sound cue plays once, when its serial
   * is new; `silent` adopts the cue without playing it (after loading a save).
   */
  sync(track: string | null, cue: SoundCue | null, silent = false): void {
    if (track !== this.#track) {
      this.#track = track;
      this.#music.pause();
      if (track !== null) {
        this.#music.src = this.#urlOf(track);
        this.#play();
      }
    }
    const serial = cue?.serial ?? 0;
    if (cue !== null && serial !== this.#lastCue && !silent) {
      void new Audio(this.#urlOf(cue.file)).play().catch(() => undefined);
    }
    this.#lastCue = serial;
  }

  /** Call on a player input: browsers refuse to start music before the first one. */
  unlock(): void {
    if (this.#blocked) this.#play();
  }

  #play(): void {
    this.#blocked = false;
    void this.#music.play().catch(() => {
      this.#blocked = true;
    });
  }
}
