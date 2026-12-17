import type { TextBox } from '../text/index.ts';

export type Orientation = 'landscape' | 'portrait';

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The virtual resolution of the stage. All layout is in these pixels. */
export const STAGE_SIZE: Readonly<Record<Orientation, Size>> = {
  landscape: { width: 1920, height: 1080 },
  portrait: { width: 1080, height: 1920 },
};

export interface StageFit {
  readonly orientation: Orientation;
  /** Screen pixels per virtual pixel. */
  readonly scale: number;
  /** Screen position of the stage's top-left corner. */
  readonly offsetX: number;
  readonly offsetY: number;
}

/** Largest centred stage that fits a viewport; portrait when the viewport is taller than wide. */
export function fitStage(viewport: Size): StageFit {
  const orientation: Orientation = viewport.height > viewport.width ? 'portrait' : 'landscape';
  const stage = STAGE_SIZE[orientation];
  const scale = Math.min(viewport.width / stage.width, viewport.height / stage.height);
  return {
    orientation,
    scale,
    offsetX: (viewport.width - stage.width * scale) / 2,
    offsetY: (viewport.height - stage.height * scale) / 2,
  };
}

/** A rectangle on the stage that holds text, in virtual pixels. Themes cannot change it. */
export interface TextSlot {
  readonly typeScale?: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly paddingX: number;
  readonly paddingY: number;
  /** Number of text lines the slot shows. */
  readonly lines: number;
  readonly align: 'start' | 'center';
}

/** The text area inside a slot's padding. */
export function slotTextBox(slot: TextSlot): TextBox {
  return {
    align: slot.align,
    width: slot.width - 2 * slot.paddingX,
    lineHeight: (slot.height - 2 * slot.paddingY) / slot.lines,
    maxLines: slot.lines,
  };
}
