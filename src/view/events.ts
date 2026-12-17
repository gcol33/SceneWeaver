import { COUNTDOWN, gradeAt, markerPosition, RESULT_DELAY, START_DELAY, timingMessage, ZONES } from '../modules/battle/timing.ts';
import type { GameState } from '../game/state.ts';
import type { GameAction } from '../game/reducer.ts';
import type { Fight, Rules } from '../modules/battle/rules.ts';
import type { GameViewOptions } from './game-view.ts';
import { button, node } from './player-menu.ts';

interface Prompt {
  title: string;
  body?: string;
  duration?: number;
  acquire?: boolean;
  sound?: string;
  choices?: Record<string, () => void>;
}

export function playerEvents(options: GameViewOptions, skip: (id: string) => void) {
  const { audio, story, stage } = options;
  const panel = node(document.body, 'div');
  panel.className = 'sw-prompt';
  panel.hidden = true;
  const sounds = story.player?.sounds ?? {};
  const wins = new Set<string>();
  const queue: Prompt[] = [];
  const notices = node(document.body, 'div');
  notices.className = 'sw-notices';
  notices.setAttribute('role', 'status');
  const lifetimes = new Map<HTMLElement, number>();
  function notify(message: string, kind: string) {
    const element = node(notices, 'div', message);
    element.className = kind;
    lifetimes.set(element, 0);
  }
  let elapsed = 0;
  let paused = false;
  let pausePanel: HTMLElement | null = null;
  let marker: HTMLElement | null = null;
  let target = 50;
  let zone = 1;
  let countdown: HTMLElement | null = null;
  let timing: ((grade: number) => void) | null = null;
  const show = () => {
    elapsed = 0;
    panel.replaceChildren();
    const current = queue[0];
    panel.hidden = !current;
    stage.element.inert = !!current;
    if (!current) return;
    panel.classList.toggle('sw-obtain', !!current.acquire);
    panel.classList.toggle('sw-correct', current.sound === 'success' && !current.title);
    if (current.sound) audio.effect(sounds[current.sound], current.acquire);
    const icon = current.body && story.player?.icons?.[current.body];
    if (icon) node(panel, 'img').src = options.assetUrl(icon);
    node(panel, 'strong', current.title);
    if (current.body) node(panel, 'div', current.body);
    if (current.acquire) node(panel, 'small', 'Click to continue');
    if (current.choices) for (const [label, select] of Object.entries(current.choices)) {
      button(panel, label, () => { pop(); select(); });
    }
  };
  function pop() {
    if (queue.shift()?.acquire) audio.resume();
    show();
  }
  function push(event: Prompt) {
    if (queue.push(event) === 1) show();
  }
  function reset() {
    paused = false;
    pausePanel?.remove();
    pausePanel = null;
    timing = marker = null;
    queue.length = 0;
    notices.replaceChildren();
    lifetimes.clear();
    stage.element.removeAttribute('data-intro');
    stage.element.removeAttribute('data-result');
    audio.resume();
    show();
  }
  function confirm() {
    if (paused) return;
    if (timing) {
      if (elapsed < START_DELAY) return;
      const grade = gradeAt(elapsed, target, zone);
      const done = timing;
      timing = marker = null;
      pop();
      done(grade);
      push({ title: timingMessage(grade, zone < 1), duration: RESULT_DELAY });
    } else if (queue[0]?.acquire && elapsed >= 2000) pop();
  }
  panel.onclick = event => { if (!(event.target instanceof HTMLButtonElement)) confirm(); };
  function tick(dt: number) {
    if (paused) return true;
    for (const [element, age] of lifetimes) {
      const ms = age + dt;
      if (ms >= 2500) {
        element.remove();
        lifetimes.delete(element);
      } else {
        lifetimes.set(element, ms);
        if (ms > 2000) element.style.opacity = String(Math.max(0, 1 - (ms - 2000) / 300));
      }
    }
    if (!queue.length) return false;
    elapsed += dt;
    if (marker) {
      marker.style.left = markerPosition(elapsed) + '%';
      if (countdown) countdown.textContent = String(Math.ceil((COUNTDOWN - Math.max(0, elapsed - START_DELAY)) / 1000));
      if (elapsed >= COUNTDOWN + START_DELAY) confirm();
    } else if (elapsed >= (queue[0]?.duration ?? Infinity)) pop();
    return true;
  }
  function changes(before: GameState, state: GameState, action: GameAction) {
    const { run } = state;
    const prev = before.run;
    if (action.type === 'restart' && action.full) { wins.clear(); reset(); return; }
    if (action.type === 'playAgain') wins.clear();
    if (action.type === 'back') return;
    const encounter = (id: string) => story.scenes[id]?.actions.find(a => a.type === 'start_battle' || a.type === 'start_quiz');
    const module = prev.pending?.module;
    const left = prev.scene !== run.scene;
    if (module === 'quiz' || module === 'battle') {
      const won = left && encounter(prev.scene)?.data.win_target === run.scene;
      if (won) wins.add(prev.scene);
      if (module === 'quiz') {
        if (left) push({ title: won ? 'Quiz Complete!' : 'Quiz Failed', body: won ? 'All answers correct!' : action.type === 'tick' ? "Time's up!" : 'Wrong answer!', duration: 2000, sound: won ? 'victory' : 'failure' });
        else if (action.type === 'module') push({ title: '', duration: 500, sound: 'success' });
      } else if (!left && action.type === 'module') {
        const fight = run.modules.battle as Fight;
        const old = prev.modules.battle as Fight;
        if (fight.turn !== old.turn) {
          const rules = story.content as unknown as Rules;
          if (fight.limit !== old.limit && fight.limit === rules.combat.limitChargeMax) audio.effect(sounds.ready);
          if (!fight.summon && old.summon) audio.effect(sounds.expire);
          for (const actor of ['enemy', 'player'] as const) {
            for (const effect of Object.keys(fight[actor].effects)) if (!old[actor].effects[effect]) audio.effect(sounds[effect]);
          }
          const cue = old.menu === 'summon' ? 'summon' : action.input === 'limit' ? 'limit' : action.input === 'defend' ? 'defend' : old.menu === 'item' ? 'item' :
            fight.log[0].includes('missed') ? 'miss' : action.input === 'attack' ? 'attack' : 'skill';
          if (fight.rolls[0]) audio.effect(sounds.dice);
          audio.effect(sounds[cue]);
          if (fight.outcome) {
            const id = encounter(run.scene)?.data.enemy_id;
            const enemy = rules.enemies[String(id)]?.name ?? 'Enemy';
            const result = {
              win: ['Victory!', enemy + ' was defeated!', 'victory'],
              lose: ['Defeated', 'You were overwhelmed...', 'failure'],
              flee: ['Escaped!', 'Got away safely...', 'flee'],
            } as const;
            const [title, body, sound] = result[fight.outcome];
            audio.effect(sounds[sound]);
            stage.element.setAttribute('data-result', title + '\n' + body);
          }
        }
      }
    }
    const next = run.pending?.module;
    if (next && next !== module && wins.has(run.scene)) {
      const id = encounter(run.scene)?.data.win_target;
      if (typeof id === 'string') push({ title: '', choices: {
        [next === 'quiz' ? 'Skip Quiz' : 'Skip Battle']: () => skip(id),
        [next === 'quiz' ? 'Try Again' : 'Fight!!']: () => {},
      } });
    }
    if (next === 'battle' && next !== module && !wins.has(run.scene)) {
      audio.effect(sounds.start);
      stage.element.setAttribute('data-intro', 'BATTLE START!');
      let remaining = 900;
      const cancel = options.clock.subscribe(dt => {
        remaining -= dt;
        if (remaining <= 0 || !stage.element.hasAttribute('data-intro')) {
          stage.element.removeAttribute('data-intro');
          cancel();
        }
      });
    }
    if (prev.inventory === run.inventory || action.type === 'playAgain' || action.type === 'restart') return;
    for (const kind of ['keyItems', 'skills'] as const) {
      for (const name of run.inventory[kind]) if (!prev.inventory[kind].includes(name))
        push({ title: kind === 'skills' ? 'Skill Learned' : 'Key Item Obtained', body: name, acquire: true, sound: 'obtain' });
    }
    for (const name of prev.inventory.keyItems) {
      if (!run.inventory.keyItems.includes(name)) notify('− 🔑 ' + name, 'key');
    }
    const beforeItems = prev.inventory.consumables;
    const afterItems = run.inventory.consumables;
    for (const name of new Set([...Object.keys(beforeItems), ...Object.keys(afterItems)])) {
      const delta = (afterItems[name] ?? 0) - (beforeItems[name] ?? 0);
      if (delta > 0) notify('+ ' + name + ' x' + delta, 'added');
      if (delta < 0) notify('− ' + name, 'used');
    }
  }
  return {
    changes, reset, tick, confirm,
    get active() { return paused || queue.length > 0; },
    pause() {
      paused = !paused;
      stage.element.inert = paused || queue.length > 0;
      if (paused) {
        pausePanel = node(document.body, 'div', 'PAUSED');
        pausePanel.className = 'sw-prompt';
        node(pausePanel, 'div', 'Press P to resume');
      } else {
        pausePanel?.remove();
        pausePanel = null;
      }
    },
    timed(state: GameState, input: string, resolve: (grade: number) => void) {
      const rules = story.content as unknown as Rules;
      const skill = rules.playerConfig.skills.find(s => s.id === input && !s.consumesItem);
      if (!skill && input !== 'defend') return false;
      target = 10 + (state.run.rngSeed % 81);
      timing = resolve;
      zone = skill ? 1 : 0.7;
      push({ title: skill ? skill.name.toUpperCase() + '!' : 'DEFEND!', body: 'SPACE' });
      countdown = node(panel, 'output', String(COUNTDOWN / 1000));
      const bar = node(panel, 'div');
      bar.className = 'sw-timing';
      bar.style.setProperty('--target', target + '%');
      for (const [name, width] of Object.entries(ZONES)) bar.style.setProperty('--' + name, width * zone + '%');
      marker = node(bar, 'i');
      marker.dataset.target = String(target);
      marker.dataset.zone = String(zone);
      return true;
    },
  };
}
