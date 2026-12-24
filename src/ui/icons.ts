const icon = (d: string, extra = '') =>
  `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${extra}><path d="${d}"/></svg>`;

export const ICONS = {
  close: icon('M6 6l12 12M18 6L6 18'),
  back: icon('M15 18l-6-6 6-6'),
  bug: icon('M8 10a4 4 0 0 1 8 0v4a4 4 0 0 1-8 0zM12 10v8M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2M10 6L9 4M14 6l1-2'),
  feature: icon('M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'),
  general: icon('M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'),
  star: icon('M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z'),
  photo: icon('M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01'),
  camera: icon('M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'),
  check: icon('M5 12l5 5L20 7', ' stroke-width="2.6"'),
  offline: icon('M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5.2-2.8M19 13a10 10 0 0 0-2-1.5M2 8.8a15 15 0 0 1 4.2-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01'),
  send: icon('M4 12l16-8-6 16-2.5-6.5z M11.5 13.5L20 4'),
  attach: icon('M20 11.5l-8.1 8.1a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8'),
  file: icon('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5'),
  up: icon('M6 15l6-6 6 6'),
  comment: icon('M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'),
  search: icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4'),
  plus: icon('M12 5v14M5 12h14'),
  chat: icon('M4 5h16v11H9l-5 4z'),
  roadmap: icon('M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15'),
  next: icon('M9 6l6 6-6 6'),
  mark: '<svg viewBox="200 200 624 624" width="28" height="28"><path d="M360 236H664A128 128 0 0 1 792 364V572A128 128 0 0 1 664 700H470L344 800C330 811 310 801 312 783L320 696C268 680 232 630 232 572V364A128 128 0 0 1 360 236Z" fill="currentColor"/><g fill="var(--fd-brand)"><rect x="344" y="344" width="72" height="264" rx="36"/><rect x="344" y="344" width="320" height="72" rx="36"/><rect x="344" y="460" width="216" height="72" rx="36"/></g><circle cx="648" cy="588" r="46" fill="#FF6B4A"/></svg>',
};

export type IconName = keyof typeof ICONS;
