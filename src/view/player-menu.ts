import type { GameView, GameViewOptions } from './game-view.ts';
import { actions, type Rules, type Fight } from '../modules/battle/rules.ts';

export function node<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, text = '') {
  const child = document.createElement(tag);
  child.textContent = text;
  parent.append(child);
  return child;
}

export function button(parent: HTMLElement, name: string, press: () => void) {
  const b = node(parent, 'button', name);
  b.onclick = press;
  return b;
}

export function picker(parent: HTMLElement, name: string, values: string[][], value: string, select: (v: string) => void) {
  const field = node(node(parent, 'label', name), 'select');
  for (const [id, label] of values) field.add(new Option(label ?? id, id));
  field.value = value;
  field.onchange = () => select(field.value);
  return field;
}

export function playerMenu(game: GameView, options: GameViewOptions, files: () => void) {
  const { audio, themes, story, saves } = options;
  const dialog = node(document.body, 'dialog');
  dialog.className = 'sw-browser';
  dialog.setAttribute('aria-label', 'Game menu');
  const top = node(dialog, 'header', 'MENU');
  button(top, '×', () => dialog.close()).ariaLabel = 'Close menu';
  const tabs = node(dialog, 'nav');
  const page = node(dialog, 'section');
  const close = () => dialog.close();
  const profile = story.content as unknown as Rules;
  const modes = ['Items', 'Skills', 'Stats', 'Journal', 'Settings', 'Saves'];
  const storage = 'player:' + story.title;
  let volume = Number(localStorage.getItem(storage + ':volume') ?? 40);
  let muted = localStorage.getItem(storage + ':muted') === 'true';
  const mix = () => {
    audio.level(volume / 100, muted);
    localStorage.setItem(storage + ':volume', String(volume));
    localStorage.setItem(storage + ':muted', String(muted));
  };
  mix();
  function reset() {
    if (!confirm('Reset all progress? This will clear your saved game.')) return;
    close();
    for (const key of ['1', '2', '3', 'auto']) saves.clear(key);
    game.dispatch({ type: 'restart', full: true });
  }
  function audioControls(parent: HTMLElement) {
    const mute = button(parent, '', () => { muted = !muted; mix(); refresh(); });
    mute.ariaLabel = 'Toggle mute';
    const slider = node(parent, 'input');
    slider.type = 'range';
    slider.title = 'Volume';
    slider.ariaLabel = 'Volume level';
    slider.oninput = () => { volume = slider.valueAsNumber; mix(); refresh(); };
    function refresh() {
      mute.textContent = muted ? 'Unmute' : 'Mute';
      mute.setAttribute('aria-pressed', String(muted));
      slider.value = String(volume);
    }
    refresh();
    return refresh;
  }
  const toolbar = node(options.stage.element, 'div');
  toolbar.className = 'sw-reading-tools';
  toolbar.onclick = event => event.stopPropagation();
  const sync = audioControls(toolbar);
  dialog.onclose = sync;
  const clear = button(toolbar, '↺', reset);
  clear.ariaLabel = clear.title = 'Reset Progress';
  const advance = button(toolbar, 'Continue', () => game.dispatch({ type: 'advance' }));
  advance.className = 'sw-continue';
  advance.ariaLabel = 'Continue to next text';
  function show(tab: string) {
    const { run, read } = game.state;
    const { inventory } = run;
    const { keyItems, consumables, skills } = inventory;
    const fight = run.modules.battle as Fight | null;
    const hero = profile?.playerConfig;
    page.replaceChildren();
    for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.textContent === tab));
    const section = (name: string, items: readonly string[], empty: string) => {
      node(page, 'h3', name);
      for (const entry of items.length ? items : [empty]) {
        const row = node(page, 'div', entry);
        const icon = story.player?.icons?.[entry];
        if (icon) {
          const image = node(row, 'img');
          image.src = options.assetUrl(icon);
          row.prepend(image);
        }
      }
    };
    switch (tab) {
      case 'Items':
        section('Key Items', keyItems, 'No key items');
        section('Consumables', Object.entries(consumables).map(([k, n]) => k + ' x' + n), 'No consumables');
        break;
      case 'Skills':
        section('Knowledge', skills, 'No discoveries yet');
        if (hero) {
          const known = actions(profile, run).skills;
          node(page, 'h3', 'Abilities');
          for (const skill of hero.skills.filter(s => !s.consumesItem)) {
            const row = node(page, 'div', skill.name + (skill.manaCost ? '   ' + skill.manaCost + ' MP' : ''));
            if (skill.description) node(row, 'div', skill.description);
            if (!known.includes(skill)) {
              node(row, 'div', 'Requires: ' + (skill.requiresItem ?? skill.requiresSkill ?? skill.requiresFlag));
              row.setAttribute('aria-disabled', 'true');
            }
          }
        }
        break;
      case 'Stats':
        if (hero) {
          for (const [label, current, max] of [['HP', fight?.player.hp ?? hero.hp, hero.hp], ['Mana', fight?.mana ?? hero.mana, hero.mana]] as const) {
            const bar = node(node(page, 'div', label + '    ' + current + ' / ' + max), 'progress');
            bar.max = max;
            bar.value = current;
          }
          section('Combat Stats', ['Armor Class   ' + hero.ac, 'Attack Bonus   +' + hero.attack_bonus], '');
        }
        break;
      case 'Journal':
        node(page, 'div', '(' + [...new Set([...Object.keys(read).map(k => k.split(':')[0]), ...game.state.history.map(r => r.scene), run.scene])].join(', ') + ')');
        break;
      case 'Settings': {
        picker(page, 'Theme', themes.map(t => [t.id, t.name]), game.themeId, id => { void game.setTheme(id); });
        picker(page, 'Text display', [['fixed', 'Fixed'], ['expanding', 'Expanding']], game.getTextDisplayMode(), mode => game.setTextDisplayMode(mode));
        picker(page, 'Lines', Array.from({ length: 10 }, (_, i) => [String(i + 1)]), String(game.getFixedLines()), n => game.setFixedLines(Number(n)));
        audioControls(page);
        button(page, 'Reset Progress', reset);
        break;
      }
      case 'Saves':
        button(page, 'Save, load and battle style', () => { close(); files(); });
        for (const key of ['1', '2', '3']) {
          if (saves.has(key)) button(page, 'Delete Slot ' + key, () => {
            if (confirm('Delete save in slot ' + key + '?')) { saves.clear(key); show(tab); }
          });
        }
    }
  }
  for (const name of modes) button(tabs, name, () => show(name));
  return { dialog, toolbar, open() { show('Items'); dialog.showModal(); } };
}
