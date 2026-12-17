/** Monochrome toolbar symbols use the active theme's ink. */
export const icons = {
  back: 'M10 5 3 12l7 7M3 12h11q6 0 7 6',
  auto: 'M6 4v16l14-8z',
  skip: 'M5 5v14l11-7zM20 5v14',
  fast: 'M3 5v14l9-7zM12 5v14l9-7z',
  save: 'M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-7h9v7',
  load: 'M3 18V5h7l3 3h8v3M3 20l4-9h15l-4 9z',
  theme: 'M12 2a10 10 0 1 0 0 20q4 0 2-4t4-4q5 0 3-6Q18 2 12 2ZM7 9h.4M12 6h.4M17 9h.4M7 15h.4',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M5 19 19 5',
};

export function icon(parent: HTMLElement, key: keyof typeof icons) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('sw-icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', icons[key]);
  svg.append(path);
  parent.append(svg);
}
