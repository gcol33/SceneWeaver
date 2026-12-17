import { applyEffects } from '../game/rules.ts';
import type { Fight, Rules } from '../modules/battle/rules.ts';
import type { Effect } from '../story/types.ts';
import type { GameView, GameViewOptions } from './game-view.ts';
import { button, node, picker } from './player-menu.ts';

export function developer(game: GameView, options: Pick<GameViewOptions, 'stage' | 'story' | 'themes' | 'clock'>) {
  const panel = node(document.body, 'aside');
  panel.className = 'sw-dev';
  panel.hidden = !new URLSearchParams(location.search).has('dev');
  const held = new Set<string>();
  const header = node(panel, 'header', 'DEV MODE · Dev Tools');
  const body = node(panel, 'div');
  const fold = button(header, '−', () => { body.hidden = !body.hidden; fold.textContent = body.hidden ? '+' : '−'; });
  header.onpointerdown = e => {
    if (e.target !== header) return;
    header.setPointerCapture(e.pointerId);
    const x = e.clientX - panel.offsetLeft, y = e.clientY - panel.offsetTop;
    header.onpointermove = move => {
      panel.style.left = Math.max(0, Math.min(innerWidth - panel.offsetWidth, move.clientX - x)) + 'px';
      panel.style.top = Math.max(0, Math.min(innerHeight - 48, move.clientY - y)) + 'px';
    };
    header.onlostpointercapture = () => { header.onpointermove = null; };
  };
  window.addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.repeat) return;
    held.add(e.key.toLowerCase());
    if ([...'qwert'].every(k => held.has(k))) {
      held.clear();
      panel.hidden = !panel.hidden;
      if (panel.hidden) {
        Object.assign(game.modifiers, { roll: undefined, damage: undefined, status: false, terrain: undefined });
      } else refresh();
    }
    if (!panel.hidden && e.ctrlKey && e.key === 'z') { e.preventDefault(); game.dispatch({ type: 'back' }); }
  });
  window.addEventListener('keyup', e => held.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => held.clear());
  const { story } = options;
  const rules = story.content as unknown as Rules;
  const scenes = Object.values(story.scenes);
  const search = node(body, 'input');
  search.placeholder = 'Search scenes';
  const list = node(body, 'datalist');
  list.id = 'sw-scenes';
  search.setAttribute('list', list.id);
  for (const scene of scenes) node(list, 'option').value = scene.id;
  const jump = () => { if (Object.hasOwn(story.scenes, search.value)) game.visit(search.value); };
  search.onkeydown = e => { if (e.key === 'Enter') jump(); };
  button(body, 'Go', jump);
  picker(body, 'Theme', options.themes.map(t => [t.id, t.name]), game.themeId, id => { void game.setTheme(id); });
  const toggle = (label: string, initial: boolean, update: (v: boolean) => void) => {
    const field = node(node(body, 'label', label), 'input');
    field.type = 'checkbox';
    field.checked = initial;
    field.onchange = () => update(field.checked);
  };
  toggle('Ken Burns zoom', localStorage.getItem('zoom:' + story.title) === 'true', value => game.setZoom(value));
  for (const [label, key] of [['Hit Roll', 'roll'], ['Damage Roll', 'damage']] as const) {
    const field = node(node(body, 'label', label), 'input');
    field.type = 'number';
    field.min = '1';
    field.max = key === 'roll' ? '20' : '999';
    field.oninput = () => { game.modifiers[key] = field.value && field.validity.valid ? field.valueAsNumber : undefined; };
  }
  toggle('Guarantee status', false, value => { game.modifiers.status = value; });
  picker(body, 'Terrain', [['', 'Default'], ...Object.keys(rules?.terrainTypes ?? {}).map(id => [id])], '', id => { game.modifiers.terrain = id || undefined; });
  const controls = node(body, 'section');
  function change(update: (fight: Fight) => void) {
    const state = structuredClone(game.state);
    const fight = state.run.modules.battle as Fight | null;
    if (fight) { update(fight); game.load(state); }
  }
  button(controls, 'Heal', () => change(f => { f.player.hp = f.player.max; }));
  button(controls, 'Kill', () => change(f => { f.enemy.hp = 0; f.outcome = 'win'; }));
  button(controls, 'Mana', () => change(f => { f.mana = rules.playerConfig.mana; }));
  function grant(effects: Effect[]) { game.load({ ...game.state, run: applyEffects(game.state.run, effects) }); }
  button(controls, 'Items', () => grant(scenes.flatMap(s => s.effects.filter(e => e.kind === 'addItem' && e.itemKind === 'key'))));
  button(controls, 'Skills', () => grant(scenes.flatMap(s => s.actions.flatMap(a => a.type === 'grant_skill' ? [{ kind: 'addSkill', skill: String(a.data.skill) } as const] : []))));
  button(controls, 'Respawn', () => game.dispatch({ type: 'restart', full: false }));
  const intents = node(body, 'section');
  const log = node(body, 'details');
  node(log, 'summary', 'Event Log');
  const events = node(log, 'pre');
  let paused = false;
  button(log, 'Pause', () => { paused = !paused; });
  button(log, 'Clear', () => { events.textContent = ''; });
  const viewer = node(body, 'details');
  node(viewer, 'summary', 'State Viewer');
  const state = node(viewer, 'pre');
  let last = '';
  function refresh() {
    if (panel.hidden) return;
    const { run } = game.state;
    const id = run.scene + ' ' + run.phase + ' ' + run.block + ' ' + ((run.modules.battle as Fight | null)?.turn ?? '');
    if (viewer.open) state.textContent = JSON.stringify(run, null, 2);
    if (id === last) return;
    last = id;
    if (!paused) events.textContent = (id + '\n' + events.textContent).slice(0, 4000);
    intents.replaceChildren();
    const enemy = story.scenes[run.scene]?.actions.find(a => a.type === 'start_battle')?.data.enemy_id;
    if (typeof enemy === 'string') for (const move of rules.enemies[enemy]?.intents ?? []) {
      button(intents, move.skill.name, () => change(f => { f.intent = { move, remaining: move.prepTurns }; }));
      button(intents, '▶', () => change(f => { f.intent = { move, remaining: 1 }; }));
    }
  }
  options.clock.subscribe(refresh);
  viewer.ontoggle = refresh;
  refresh();
}
