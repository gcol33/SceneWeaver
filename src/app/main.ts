import { fontCoverage, story } from 'virtual:sceneweaver/game';
import { Clock, driveWithAnimationFrames } from '../clock/clock.ts';
import { createFontCoverage } from '../font/coverage.ts';
import { SaveSlots } from '../game/save.ts';
import { MODULE_RUNTIMES } from '../modules/runtimes.ts';
import '../render/stage.css';
import '../render/player.css';
import { developer } from '../view/developer.ts';
import { unlock } from '../view/gate.ts';
import '../render/frames.css';
import { Stage } from '../stage/stage.ts';
import { book } from '../theme/fonts.ts';
import { THEMES } from '../theme/themes.ts';
import { AudioManager } from '../view/audio.ts';
import { GameView } from '../view/game-view.ts';

declare global {
  interface Window {
    /** Handles for the console and for browser tests; set once the game is running. */
    sceneweaver?: { clock: Clock; stage: Stage; game: GameView; audio: AudioManager };
  }
}

/** Game assets are served and built under this folder next to the page. */
function assetUrl(asset: string): string {
  return `game/${asset}`;
}

/**
 * URL parameters: `theme` picks the theme, `seed` fixes the random numbers of
 * a new game, `fresh` starts a new game instead of resuming the autosave.
 */
async function main(): Promise<void> {
  const host = document.getElementById('app');
  if (host === null) throw new Error('Missing #app element');
  const params = new URLSearchParams(location.search);

  const scene = params.get('scene');
  const clock = new Clock();
  driveWithAnimationFrames(clock);
  if (story.player?.gate && !scene && !params.has('dev')) await unlock(host, clock, story.player.gate);
  const stage = new Stage(host);
  const audio = new AudioManager(assetUrl);
  const game = await GameView.start(
    {
      stage,
      clock,
      measurer: book.measurer,
      story,
      modules: MODULE_RUNTIMES,
      themes: THEMES,
      coverage: createFontCoverage(THEMES.flatMap((theme) => theme.fonts), fontCoverage),
      saves: new SaveSlots(scene ? sessionStorage : localStorage, story),
      audio,
      assetUrl,
    },
    params.get('theme') ?? localStorage.getItem('theme:' + story.title) ?? story.player?.theme ?? (THEMES[0]?.id as string),
    params.has('seed') ? Number(params.get('seed')) : Date.now() >>> 0,
    !scene && !params.has('fresh'),
  );
  if (scene && Object.hasOwn(story.scenes, scene)) game.load(game.sceneState(scene));
  if (story.player) developer(game, { stage, clock, story, themes: THEMES });
  window.sceneweaver = { clock, stage, game, audio };
}

void main();
