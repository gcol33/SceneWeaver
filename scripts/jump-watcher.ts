/** One typewriter step after which characters already on screen had moved. */
export interface Jump {
  /** Text on screen after the step. */
  typed: string;
  /** Number of characters whose line changed. */
  moved: number;
  /** Index of the first character that moved. */
  firstMoved: number;
  /** Vertical distance the first moved character travelled. */
  dy: number;
  /** Milliseconds since navigation. */
  at: number;
}

/**
 * Runs inside the old game's page. After every change to the story text it
 * reads the top of every character and records the steps on which characters
 * that were already on screen ended up at a different height.
 * Self-contained: it is serialised into the page.
 */
export function installJumpWatcher(): void {
  const jumps: Jump[] = [];
  (window as unknown as { __jumps: Jump[] }).__jumps = jumps;
  let previous: number[] = [];

  const readTops = (root: Element): { tops: number[]; text: string } => {
    const tops: number[] = [];
    let text = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const content = node.textContent ?? '';
      for (let i = 0; i < content.length; i++) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        tops.push(rect === undefined ? Number.NaN : rect.top);
      }
      text += content;
    }
    return { tops, text };
  };

  const check = (root: Element): void => {
    const { tops, text } = readTops(root);
    if (tops.length < previous.length) {
      previous = tops;
      return;
    }
    let moved = 0;
    let firstMoved = -1;
    let dy = 0;
    for (let i = 0; i < previous.length; i++) {
      const delta = (tops[i] as number) - (previous[i] as number);
      if (Math.abs(delta) > 2) {
        if (firstMoved === -1) {
          firstMoved = i;
          dy = delta;
        }
        moved++;
      }
    }
    if (moved > 0) jumps.push({ typed: text, moved, firstMoved, dy, at: performance.now() });
    previous = tops;
  };

  document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('story-output');
    if (root === null) return;
    new MutationObserver(() => check(root)).observe(root, { childList: true, subtree: true, characterData: true });
  });
}
