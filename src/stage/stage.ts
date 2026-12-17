import { fitStage, STAGE_SIZE, type Orientation, type StageFit } from './geometry.ts';

/**
 * Only the stage reads the viewport. Text metrics stay fixed in virtual pixels.
 */
export class Stage {
  readonly element: HTMLElement;
  readonly #host: HTMLElement;
  readonly #listeners = new Set<(turned: boolean) => void>();
  #height = 0;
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
      const height = this.#height;
      this.#fit = this.#measure();
      this.#apply();
      const turned = this.#fit.orientation !== previous;
      if (turned || this.#height !== height) {
        for (const listener of this.#listeners) listener(turned);
      }
    });
  }

  get orientation(): Orientation {
    return this.#fit.orientation;
  }

  get fit(): StageFit {
    return this.#fit;
  }

  get height(): number {
    return this.#height;
  }

  onLayoutChange(listener: (turned: boolean) => void): void {
    this.#listeners.add(listener);
  }

  #measure(): StageFit {
    return fitStage({ width: this.#host.clientWidth, height: this.#host.clientHeight });
  }

  #apply(): void {
    const { orientation, scale, offsetX, offsetY } = this.#fit;
    const size = STAGE_SIZE[orientation];
    this.element.dataset.orientation = orientation;
    this.element.style.width = `${size.width}px`;
    this.#height = orientation === 'portrait' && scale > 0 ? this.#host.clientHeight / scale : size.height;
    this.element.style.height = `${this.#height}px`;
    this.element.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
  }
}
