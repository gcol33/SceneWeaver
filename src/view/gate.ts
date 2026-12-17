import type { Clock } from '../clock/clock.ts';
import type { PlayerOptions } from '../story/types.ts';

export function unlock(host: HTMLElement, clock: Clock, gate: NonNullable<PlayerOptions['gate']>): Promise<void> {
  const panel = document.createElement('div');
  panel.id = 'password-overlay';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', 'Password required to enter');
  const group = document.createElement('div');
  group.id = 'password-inputs';
  group.setAttribute('role', 'group');
  const count = gate.password.length;
  group.setAttribute('aria-label', 'Enter ' + count + '-character password');
  const message = document.createElement('output');
  message.id = 'lockout-message';
  const container = document.createElement('div');
  container.id = 'password-container';
  container.append(group, message);
  panel.append(container);
  host.append(panel);
  const fields = Array.from({ length: count }, (_, i) => {
    const field = document.createElement('input');
    field.className = 'password-char';
    field.maxLength = 1;
    field.autocomplete = 'off';
    field.setAttribute('aria-label', 'Password character ' + (i + 1) + ' of ' + count);
    group.append(field);
    return field;
  });
  return new Promise(resolve => {
    let attempts = 0;
    let mode: 'input' | 'error' | 'locked' | 'success' = 'input';
    let elapsed = 0;
    let template = '';
    function fill(i: number, value: string) {
      if (mode !== 'input') return;
      for (const c of value) {
        if (!/^[a-z0-9]$/i.test(c)) continue;
        const field = fields[i++];
        if (!field) break;
        field.value = c.toUpperCase();
        field.classList.add('filled');
      }
      fields[Math.min(i, count - 1)]?.focus();
      if (fields.some(field => !field.value)) return;
      mode = fields.map(field => field.value).join('') === gate.password.toUpperCase() ? 'success' : 'error';
      group.inert = true;
      elapsed = 0;
    }
    fields.forEach((field, i) => {
      field.onfocus = () => field.select();
      field.oninput = () => {
        const value = field.value;
        field.value = '';
        field.classList.remove('filled');
        fill(i, value);
      };
      field.onpaste = event => {
        event.preventDefault();
        fill(i, event.clipboardData?.getData('text') ?? '');
      };
      field.onkeydown = event => {
        const prev = fields[i - 1];
        if (event.key === 'Backspace' && !field.value && prev) {
          event.preventDefault();
          prev.value = '';
          prev.classList.remove('filled');
          prev.focus();
        }
        if (event.key === 'ArrowLeft') prev?.focus();
        if (event.key === 'ArrowRight') fields[i + 1]?.focus();
      };
    });
    fields[0]?.focus();
    const stop = clock.subscribe(dt => {
      elapsed += dt;
      if (mode === 'input') return;
      if (mode === 'success') {
        panel.style.opacity = String(Math.max(0, 1 - elapsed / 500));
        if (elapsed >= 500) { stop(); panel.remove(); resolve(); }
        return;
      }
      if (mode === 'error') {
        group.style.transform = 'translateX(' + 8 * Math.sin(elapsed * Math.PI / 50) + 'px)';
        if (elapsed < 500) return;
        group.style.transform = '';
        fields.forEach(field => { field.value = ''; field.classList.remove('filled'); });
        if (++attempts >= 3) {
          mode = 'locked';
          template = gate.messages[Math.floor(Math.random() * gate.messages.length)] as string;
          elapsed -= 500;
          fields.forEach(field => { field.disabled = true; });
        }
      }
      if (mode === 'locked') {
        if (elapsed < 5000) {
          message.textContent = template.replace('{s}', String(Math.ceil((5000 - elapsed) / 1000)));
          return;
        }
        message.textContent = '';
        fields.forEach(field => { field.disabled = false; });
        attempts = 0;
      }
      group.inert = false;
      mode = 'input';
      fields[0]?.focus();
    });
  });
}
