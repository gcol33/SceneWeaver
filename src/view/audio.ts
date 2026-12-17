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
  readonly #effects = new Set<HTMLAudioElement>();
  #volume = 1;
  #muted = false;
  #jingle?: HTMLAudioElement;

  level(volume: number, muted: boolean) {
    this.#volume = volume;
    this.#muted = muted;
    this.#mix();
  }

  #mix() {
    this.#music.muted = this.#muted;
    this.#music.volume = this.#volume * (this.#effects.size ? 0.2 : 1);
    for (const effect of this.#effects) {
      effect.muted = this.#muted;
      effect.volume = effect === this.#jingle ? 0.7 : this.#volume;
    }
  }

  effect(file?: string, jingle = false) {
    if (!file) return;
    const sound = new Audio(this.#urlOf(file));
    this.#effects.add(sound);
    if (jingle) {
      this.#music.pause();
      this.#jingle = sound;
    }
    const finish = () => { this.#effects.delete(sound); this.#mix(); };
    this.#mix();
    sound.onended = sound.onerror = finish;
    void sound.play().catch(finish);
  }

  resume() {
    if (!this.#jingle) return;
    this.#jingle.pause();
    this.#effects.delete(this.#jingle);
    this.#jingle = undefined;
    this.#mix();
    if (this.#track) this.#play();
  }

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
      this.effect(cue.file);
    }
    this.#lastCue = serial;
  }

  /** Call on a player input: browsers refuse to start music before the first one. */
  unlock(): void {
    if (this.#blocked && this.#track && !this.#jingle) this.#play();
  }

  #play(): void {
    this.#blocked = false;
    void this.#music.play().catch(() => {
      this.#blocked = true;
    });
  }
}
