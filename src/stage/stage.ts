import { fitStage, STAGE_SIZE, type Orientation, type StageFit } from './geometry.ts';

/**
 * The fixed-resolution surface the game is drawn on. It is the only code that
 * reads the window size: it turns it into one scale transform and an
 * orientation. Everything placed inside `element` uses virtual pixels.
 */
export class Stage {
  readonly element: HTMLElement;
  readonly #host: HTMLElement;
  readonly #orientationListeners = new Set<(orientation: Orientation) => void>();
  #fit: StageFit;

  constructor(host: HTMLElement) {
    this.#host = host;
    this.element = document.createElement('div');
    this.element.className = 'sw-stage';
    host.append(this.element);
    this.#fit = this.#measure();
    this.#apply();
    window.addEventListener('resize', () => {
      const previous = this.#fit.orientation;
      this.#fit = this.#measure();
      this.#apply();
      if (this.#fit.orientation !== previous) {
        for (const listener of this.#orientationListeners) listener(this.#fit.orientation);
      }
    });
  }

  get orientation(): Orientation {
    return this.#fit.orientation;
  }

  get fit(): StageFit {
    return this.#fit;
  }

  onOrientationChange(listener: (orientation: Orientation) => void): void {
    this.#orientationListeners.add(listener);
  }

  #measure(): StageFit {
    return fitStage({ width: this.#host.clientWidth, height: this.#host.clientHeight });
  }

  #apply(): void {
    const { orientation, scale, offsetX, offsetY } = this.#fit;
    const size = STAGE_SIZE[orientation];
    this.element.dataset.orientation = orientation;
    this.element.style.width = `${size.width}px`;
    this.element.style.height = `${size.height}px`;
    this.element.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
  }
}
