// Icon-Set aus docs/design/haupt-editor.html (Block HEAT2D SHARED), viewBox 0 0 16 16, Linie currentColor.
export const ICONS = {
  select: '<path d="M3.5 2.5 12.5 7l-4.1 1.3-1.8 4.2z"/>',
  rect: '<rect x="2.5" y="4" width="11" height="8" rx=".5"/>',
  ellipse: '<ellipse cx="8" cy="8" rx="5.5" ry="4"/>',
  polygon: '<path d="M3 11.5 4.5 4 10 2.5 13.5 8 9 13z"/>',
  spline:
    '<path d="M2.5 12.5C4 5 7 3 13.5 3.5"/><path d="M2.5 12.5h4M10 3.5h3.5" stroke-width="1"/><rect x="1.5" y="11.5" width="2" height="2" fill="currentColor"/><rect x="12.5" y="2.5" width="2" height="2" fill="currentColor"/>',
  arc: '<path d="M2.5 12.5a5.5 5.5 0 0 1 11 0"/><rect x="1.5" y="11.5" width="2" height="2" fill="currentColor"/><rect x="12.5" y="11.5" width="2" height="2" fill="currentColor"/><circle cx="8" cy="7" r="1" fill="currentColor"/>',
  freehand: '<path d="M2.5 11c1.5-4 3-6 4.5-4.5S6 12 8.5 11.5 11 5 13.5 4"/>',
  airmass:
    '<rect x="2.5" y="3.5" width="11" height="9" rx="1" stroke-dasharray="1.5 2"/><path d="M5 7c1-1 2 1 3 0s2-1 3 0M5 10c1-1 2 1 3 0s2-1 3 0"/>',
  knife: '<path d="M13 2.5 4.5 11 3 13l2-1.5L13.5 3z"/><path d="M8 13.5h5.5" stroke-dasharray="1.6 1.4"/>',
  nodes:
    '<path d="M3.5 12.5 6 4l7 3.5"/><rect x="2.5" y="11.5" width="2" height="2"/><rect x="5" y="3" width="2" height="2" fill="currentColor"/><rect x="12" y="6.5" width="2" height="2"/>',
  union:
    '<rect x="2" y="2" width="8" height="8" rx=".5"/><rect x="6" y="6" width="8" height="8" rx=".5"/><path d="M6 6h4v4H6z" fill="currentColor" stroke="none"/>',
  subtract:
    '<rect x="2" y="2" width="8" height="8" rx=".5"/><rect x="6" y="6" width="8" height="8" rx=".5" stroke-dasharray="1.6 1.4"/>',
  intersect:
    '<rect x="2" y="2" width="8" height="8" rx=".5" stroke-dasharray="1.6 1.4"/><rect x="6" y="6" width="8" height="8" rx=".5" stroke-dasharray="1.6 1.4"/><path d="M6 6h4v4H6z" fill="currentColor" stroke="none"/>',
  split: '<rect x="2" y="4" width="5" height="8" rx=".5"/><rect x="9" y="4" width="5" height="8" rx=".5"/>',
  thermo: '<path d="M6.5 9.3V3.5a1.5 1.5 0 0 1 3 0v5.8a2.8 2.8 0 1 1-3 0z"/><path d="M8 7v4"/>',
  flux: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M5 8h6M9 6l2 2-2 2"/>',
  anemo: '<path d="M2 6h7.5a2 2 0 1 0-2-2M2 10h9.5a2 2 0 1 1-2 2"/>',
  marker:
    '<rect x="2.5" y="3.5" width="11" height="9" rx="1"/><path d="M5 10.5 11 5.5M5 7.5 8 5M8 10.5l3-2.5"/>',
  hygro:
    '<path d="M8 2.2C6 5 4.3 7.2 4.3 9.6a3.7 3.7 0 0 0 7.4 0C11.7 7.2 10 5 8 2.2z"/><path d="M6.4 10.2a1.7 1.7 0 0 0 1.6 1.4"/>',
  vflow: '<path d="M8 2v12M3 5h4M5 3l2 2-2 2M13 11H9M11 9l-2 2 2 2"/>',
  hand: '<path d="M5.5 8.5V4.2a1 1 0 0 1 2 0V7.5M7.5 7V3.2a1 1 0 0 1 2 0V7.5M9.5 7.5V4.5a1 1 0 0 1 2 0v4.8c0 2.6-1.7 4.2-4 4.2-1.5 0-2.5-.7-3.3-2L2.6 9.1a1 1 0 0 1 1.6-1.2l1.3 1.4"/>',
  zoom: '<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4 13.5 13.5"/>',
  play: '<path d="M5 3.3v9.4L12.6 8z" fill="currentColor"/>',
  pause: '<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.2"/>',
  step: '<path d="M4 3.5v9L10 8z" fill="currentColor"/><path d="M12 3.5v9" stroke-width="1.8"/>',
  stepBack: '<path d="M12 3.5v9L6 8z" fill="currentColor"/><path d="M4 3.5v9" stroke-width="1.8"/>',
  unlock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 4.9-.7"/>',
  rotate: '<path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2"/><path d="M11.6 2.2v2.8H8.8"/>',
  flip: '<path d="M8 2v12" stroke-dasharray="1.4 1.4"/><path d="M6 4.5 2.5 12H6zM10 4.5l3.5 7.5H10z"/>',
  reset: '<path d="M3 8a5 5 0 1 0 1.6-3.7"/><path d="M3.2 2.3v2.6h2.6"/>',
  steady: '<path d="M2 13c3.2 0 4-7 8-7h4"/><path d="M2 3.5h12" stroke-dasharray="1.4 2"/>',
  chevDown: '<path d="M4.5 6.2 8 9.8l3.5-3.6"/>',
  chevLeft: '<path d="M9.8 4.5 6.2 8l3.6 3.5"/>',
  chevRight: '<path d="M6.2 4.5 9.8 8l-3.6 3.5"/>',
  chevUp: '<path d="M4.5 9.8 8 6.2l3.5 3.6"/>',
  close: '<path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/>',
  check: '<path d="M3.5 8.5 6.5 11.5 12.5 4.5"/>',
  warn: '<path d="M8 2.5 14 13H2z"/><path d="M8 6.5v3M8 11.2v.3"/>',
  error: '<circle cx="8" cy="8" r="5.5"/><path d="M8 5v3.5M8 10.8v.3"/>',
  info: '<circle cx="8" cy="8" r="5.5"/><path d="M8 7.4V11M8 5.1v.3"/>',
  isotherm:
    '<path d="M2 5c2-1.5 4 1.5 6 0s4-1.5 6 0M2 8.5c2-1.5 4 1.5 6 0s4-1.5 6 0M2 12c2-1.5 4 1.5 6 0s4-1.5 6 0"/>',
  arrows:
    '<path d="M2.5 11h7.5M8 9l2 2-2 2M2.5 5H8M6 3l2 2-2 2"/><path d="M13.5 3v10" stroke-dasharray="1.4 2"/>',
  stream: '<path d="M2 4c4 0 5 3 12 3M2 8.5c4 0 5 2 12 2M2 13c4 0 6-1.2 12-1.2"/>',
  eye: '<path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>',
  gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v2M8 12.2v2M1.8 8h2M12.2 8h2M3.6 3.6 5 5M11 11l1.4 1.4M3.6 12.4 5 11M11 5l1.4-1.4"/>',
  chip: '<rect x="4" y="4" width="8" height="8" rx="1"/><path d="M6.3 1.5V4M9.7 1.5V4M6.3 12v2.5M9.7 12v2.5M1.5 6.3H4M1.5 9.7H4M12 6.3h2.5M12 9.7h2.5"/>',
  cpu: '<rect x="3" y="3" width="10" height="10" rx="1.5"/><rect x="6" y="6" width="4" height="4" rx=".5"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  more: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/>',
  undo: '<path d="M5.5 4 2.5 7l3 3"/><path d="M2.5 7H10a3.5 3.5 0 0 1 0 7H8"/>',
  redo: '<path d="M10.5 4l3 3-3 3"/><path d="M13.5 7H6a3.5 3.5 0 0 0 0 7h2"/>',
  menu: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
  moon: '<path d="M13 9.6A5.5 5.5 0 1 1 6.4 3a4.3 4.3 0 0 0 6.6 6.6z"/>',
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1"/>',
  globe:
    '<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c1.7 1.6 2.5 3.6 2.5 5.8S9.7 12.2 8 13.8C6.3 12.2 5.5 10.2 5.5 8S6.3 3.8 8 2.2z"/>',
  lock: '<rect x="3.5" y="7" width="9" height="6.5" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
  fit: '<path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10"/>',
  flame:
    '<path d="M8 14c-2.5 0-4-1.6-4-3.8 0-2.6 2.4-3.6 2.4-6.7C8.6 4.8 12 7 12 10.2 12 12.4 10.5 14 8 14z"/>',
  pin: '<path d="M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3"/><circle cx="8" cy="8" r="2.5"/>',
  material: '<path d="M2.5 5.2 8 2.5l5.5 2.7L8 8z"/><path d="M2.5 5.2v5.6L8 13.5l5.5-2.7V5.2M8 8v5.5"/>',
  chart: '<path d="M2.5 2.5v11h11"/><path d="M4.5 10.5l3-3.2 2 2 4-4.8"/>',
  balance: '<path d="M8 2.5v11M5 13.5h6M3 4.5h10"/><path d="M3 4.5 1.5 8.5h3zM13 4.5l-1.5 4h3z"/>',
  trash: '<path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 9h6.6l.7-9"/>',
  download: '<path d="M8 2.5v8M4.8 7.5 8 10.7l3.2-3.2M2.5 13.5h11"/>',
  library: '<path d="M3 2.5v11M6 2.5v11M9 3l3.5 10.2"/>',
  drag: '<path d="M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01" stroke-width="2.2"/>',
  panelR: '<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M10 2.5v11"/>',
  panelB: '<rect x="2" y="2.5" width="12" height="11" rx="1"/><path d="M2 10h12"/>',
  sliders:
    '<path d="M3 4h10M3 8h10M3 12h10"/><circle cx="6" cy="4" r="1.4" fill="currentColor"/><circle cx="10.5" cy="8" r="1.4" fill="currentColor"/><circle cx="5" cy="12" r="1.4" fill="currentColor"/>',
  area: '<rect x="2.5" y="3.5" width="11" height="9" rx=".5" stroke-dasharray="2 1.6"/><circle cx="8" cy="8" r="1.4" fill="currentColor"/>',
  text: '<path d="M3 3.5h10M8 3.5v9M6 12.5h4"/>',
  image:
    '<rect x="2.5" y="3" width="11" height="10" rx=".5"/><circle cx="6" cy="6.5" r="1.2"/><path d="m2.5 11.5 3.5-3 2.5 2 2-1.5 3 2.5"/>',
  particle:
    '<circle cx="5" cy="5.5" r="2"/><circle cx="11" cy="7" r="1.5"/><circle cx="7" cy="11.5" r="2.2"/>',
  feeder: '<path d="M3 3h10"/><path d="M5.5 5.5v6M10.5 5.5v6M4 10l1.5 1.8L7 10M9 10l1.5 1.8L12 10"/>',
  cloud: '<path d="M4 12.5h8.5a2.5 2.5 0 0 0 .3-5A3.8 3.8 0 0 0 5.6 6.4 3 3 0 0 0 4 12.5Z"/>',
  tree: '<circle cx="8" cy="6.5" r="4"/><path d="M8 10.5v3.5M6.5 14h3"/>',
  cube: '<path d="M8 2 13.5 5v6L8 14 2.5 11V5z"/><path d="M2.5 5 8 8l5.5-3M8 8v6"/><path d="M1 8.5h14" stroke-dasharray="1.5 1.5"/>',
  magnet:
    '<path d="M3.5 2.5v5.5a4.5 4.5 0 0 0 9 0V2.5"/><path d="M6.5 2.5v5.5a1.5 1.5 0 0 0 3 0V2.5"/><path d="M3.5 5h3M9.5 5h3"/>',
} as const satisfies Record<string, string>;

export type IconName = keyof typeof ICONS;
