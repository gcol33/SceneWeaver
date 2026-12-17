import fixture from '../../fixtures/andi-blocks.json';
import { Clock, driveWithAnimationFrames } from '../clock/clock.ts';
import '../render/stage.css';
import { Stage } from '../stage/stage.ts';
import { createCanvasMeasurer } from '../text/index.ts';
import { THEMES } from '../theme/themes.ts';
import { Demo } from './demo.ts';

declare global {
  interface Window {
    /** Handles for the console and for browser tests; set once the demo is running. */
    sceneweaver?: { clock: Clock; stage: Stage; demo: Demo };
  }
}

async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (host === null) throw new Error('Missing #app element');

  const clock = new Clock();
  const stage = new Stage(host);
  const initialTheme = new URLSearchParams(location.search).get('theme') ?? (THEMES[0]?.id as string);
  const demo = await Demo.start(stage, clock, createCanvasMeasurer(), fixture.scenes, THEMES, initialTheme);
  driveWithAnimationFrames(clock);
  window.sceneweaver = { clock, stage, demo };
}

void main();
