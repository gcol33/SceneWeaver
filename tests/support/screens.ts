export const screens = ['title', 'dialogue', 'choices', 'dnd', 'pokemon', 'exp33', 'dice', 'quiz', 'tarot', 'memory', 'ending', 'files'] as const;
export type Screen = typeof screens[number];
export const windows = [{ width: 1280, height: 720 }, { width: 390, height: 844 }];

/** Present real compiled scenes in a paused browser. */
export function present(screen: Screen) {
  const { game, clock, stage } = window.sceneweaver as NonNullable<typeof window.sceneweaver>;
  clock.pause();
  const click = (name: string) => {
    const button = stage.element.querySelector<HTMLElement>('[data-slot="' + name + '"][data-shown="true"]');
    if (!button) throw new Error('No button ' + name);
    button.click();
  };
  if (stage.element.hasAttribute('data-menu')) click('close');
  game.setBattleStyle(screen === 'pokemon' || screen === 'exp33' ? screen : 'dnd');
  const scenes = {
    title: 'start', dialogue: 'ANNA', choices: 'ANNA', dnd: 'AGNES_battle', pokemon: 'ANNA_battle',
    exp33: 'STEFAN_battle', dice: 'AGNES_battle', quiz: 'quiz_excursion', tarot: 'FRANZ_tarot',
    memory: 'memory_start', ending: 'GIS_ending', files: 'ANNA',
  };
  const base = game.sceneState('start');
  game.load({ ...base, run: { ...base.run, rngSeed: 1, modules: game.context.modules.initialSlices(),
    inventory: { ...base.run.inventory, keyItems: screen === 'memory' ? ['Lighter'] : [] } } });
  game.load(game.sceneState(scenes[screen]));
  if (['title', 'dialogue', 'files'].includes(screen)) {
    clock.step(10000);
    if (screen === 'files') {
      game.saveTo('1');
      click('hud-menu');
    }
    return;
  }
  while (game.state.run.phase === 'text') game.dispatch({ type: 'advance' });
  if (screen === 'dice' || screen === 'tarot' || screen === 'memory') click('control-0');
  if (screen === 'tarot') click('control-0');
  if (screen === 'dice') clock.step(224);
}
