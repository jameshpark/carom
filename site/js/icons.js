// 24 x 24 line icons, drawn with currentColor. `f` marks filled shapes.
const f = 'fill="currentColor" stroke="none"';

const RELIC = {
  stride: '<path d="M3 12h16M14 7l5 5-5 5"/><path d="M3 8v8"/>',
  heavy: '<path d="M4 6h9v12H4zM13 12h7M17 9l3 3-3 3"/>',
  nails: '<path d="M20 3v18M20 6l-6 0M20 12h-9M20 18h-6"/>',
  spare: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10zM12 10.5v5M9.5 13h5"/>',
  shell: '<path d="M4 17a8 8 0 0 1 16 0zM12 9v8M7.5 11l2 6M16.5 11l-2 6"/>',
  burrs: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5M5.3 5.3l3.5 3.5M15.2 15.2l3.5 3.5M18.7 5.3l-3.5 3.5M8.8 15.2l-3.5 3.5"/>',
  coil: '<path d="M6 4h12M6 8l12-1.5M6 12l12-1.5M6 16l12-1.5M6 20h12"/>',
  hands: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V8.5M12 13l3 2M9.5 2.5h5"/>',
  coat: `<circle cx="12" cy="12" r="3" ${f}/><path d="M12 3a9 9 0 0 1 9 9M12 21a9 9 0 0 1-9-9"/>`,
  opening: `<path d="M12 4l7 12H5z"/><circle cx="12" cy="20" r="1.6" ${f}/>`,
  cross: '<path d="M4 8h13M14 5l3 3-3 3M20 16H7M10 13l-3 3 3 3"/>',
  deep: `<path d="M4 7h16"/><path d="M6 7a6 10 0 0 0 12 0" ${f}/>`,
  harvest: '<path d="M12 21V9M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 10c0-4 2-6 6-6 0 4-2 6-6 6z"/>',
  last: `<path d="M12 3v9"/><circle cx="12" cy="18" r="2.5" ${f}/><path d="M5 12h14"/>`,
  rhythm: '<path d="M5 19v-4M10 19v-8M15 19V8M20 19V4"/>',
  brass: `<path d="M4 20L16 8"/><path d="M14 5l5 5 2-7z" ${f}/>`,
  soft: '<rect x="5" y="4" width="14" height="16" rx="1.5"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  inch: `<circle cx="7" cy="12" r="3.5"/><path d="M12.5 7v10"/><path d="M15 8l6 4-6 4z" ${f}/>`,
  head: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
  bank: '<path d="M20 3v18M4 6l16 6L4 18"/><path d="M4 14v4h4"/>',
  cradle: `<path d="M4 4h16M7 4v9M12 4v9M17 4v9"/><circle cx="7" cy="16" r="2.5" ${f}/><circle cx="12" cy="16" r="2.5" ${f}/><circle cx="17" cy="16" r="2.5" ${f}/>`,
  encore: '<path d="M19 12a7 7 0 1 1-2.3-5.2M19 3.5V8h-4.5"/>',
  stagger: '<path d="M3 14l4-6 4 8 4-8 3 5h3"/>',
  shrapnel: `<path d="M12 8l3 4-3 4-3-4z" ${f}/><path d="M12 5V2M12 22v-3M5 12H2M22 12h-3"/>`,
  fifth: `<circle cx="4" cy="12" r="1.7" ${f}/><circle cx="8.5" cy="12" r="1.7" ${f}/><circle cx="13" cy="12" r="1.7" ${f}/><circle cx="19" cy="12" r="3.2"/>`,
  glass: '<path d="M7 3h10l-1.5 12h-7zM12 15v6M8 21h8M10 3l2 5-2 3"/>',
  powder: `<circle cx="11" cy="14.5" r="6" ${f}/><path d="M15 10l3-4M17 3.5l1 2.5 2.5 1"/>`,
  second: '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3"/>',
  master: `<path d="M12 3l2.6 6 6.4.5-4.9 4.2 1.5 6.3L12 16.6 6.4 20l1.5-6.3L3 9.5 9.4 9z" ${f}/>`,
};

const UI = {
  menu: '<path d="M5 8h14M5 16h14"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/>',
  wait: `<circle cx="6" cy="12" r="1.8" ${f}/><circle cx="12" cy="12" r="1.8" ${f}/><circle cx="18" cy="12" r="1.8" ${f}/>`,
  sound: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" ${f}/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/>`,
  mute: `<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" ${f}/><path d="M16 9.5l5 5M21 9.5l-5 5"/>`,
  lock: '<rect x="6" y="11" width="12" height="9" rx="1.5"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M6 12h12M12 6v12"/>',
  heart: `<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" ${f}/>`,
  heartEmpty: '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  cue: '<circle cx="12" cy="12" r="3"/><path d="M12 6V2.5M12 21.5V18M6 12H2.5M21.5 12H18M10 4.5l2-2 2 2M10 19.5l2 2 2-2M4.5 10l-2 2 2 2M19.5 10l2 2-2 2"/>',
  hook: '<path d="M20 12H9M13 8l-4 4 4 4M4 6v12"/>',
  swap: '<path d="M4 8.5h14M14.5 5L18 8.5M20 15.5H6M9.5 19L6 15.5"/>',
  mason: `<path d="M6 6h12v12H6z" ${f}/>`,
};

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const relicIcon = (id) => svg(RELIC[id]);
export const icon = (id) => svg(UI[id]);
