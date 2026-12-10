/*
 * Every colour of the Core principles story, in one place: the page
 * (PrinciplesStory puts these on its root as CSS variables, which story.css
 * and the scenes read) and the share posters (lib/policies/poster.tsx).
 * To recolour the story, change PALETTE; nothing else holds a colour.
 */

export type Palette = {
  /** The night ground, and a raised card on it. */
  ground: string;
  panel: string;
  /** Text on the night ground: main, secondary, quiet. */
  text: string;
  text2: string;
  text3: string;
  /** Hairlines, drawn from this colour at low strength. */
  rule: string;
  /** The accents: the main one (labels, bullets), and two that sit beside it. */
  accent: string;
  accent2: string;
  accent3: string;
  /** Small labels above a block. */
  label: string;
  /** "Not this" and the strike-through, and its softer tone. */
  no: string;
  noSoft: string;
  /** The five stops of the spectrum that colours the highlighted words. */
  stops: [string, string, string, string, string];
  /** The sky, from night to dawn. */
  sky: {
    top: string;
    corner: string;
    pre1: string;
    pre2: string;
    dawn1: string;
    dawn2: string;
    sun1: string;
    sun2: string;
    sun3: string;
  };
  /** The closing sheet: daylight, with ink on it. */
  sheet: {
    from: string;
    mid: string;
    to: string;
    glow: string;
    ink: string;
    ink2: string;
    stops: [string, string, string];
  };
};

/** Moonlight: the portal's own black and moon white, with one moon gold. */
export const PALETTE: Palette = {
  ground: '#000000',
  panel: '#151517',
  text: '#f2f0e8',
  text2: '#cfcdc6',
  text3: '#a6a8ae',
  rule: '#f2f0e8',
  accent: '#e8b84a',
  accent2: '#f2f0e8',
  accent3: '#a6a8ae',
  label: '#d9c07a',
  no: '#e5484d',
  noSoft: '#f2a3a0',
  stops: ['#a6a8ae', '#d4d5da', '#f2f0e8', '#f1dca0', '#e8b84a'],
  sky: {
    top: '#1b1c22',
    corner: '#2c2d31',
    pre1: '#23242a',
    pre2: '#3a3b42',
    dawn1: '#6b6d78',
    dawn2: '#d8d2c0',
    sun1: '#f2f0e8',
    sun2: '#e9dfc0',
    sun3: '#cfc6a8',
  },
  sheet: {
    from: '#fbfaf5',
    mid: '#f2f0e8',
    to: '#e6e2d3',
    glow: '#e8b84a',
    ink: '#0b0c10',
    ink2: '#5c5e66',
    stops: ['#7a5c0e', '#a8791a', '#3a3b42'],
  },
};

/** "#rrggbb" as "r, g, b", for rgba(var(--x-rgb), a) in the stylesheet. */
export const triplet = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
export const rgba = (hex: string, a: number) => `rgba(${triplet(hex)}, ${a})`;

const along = (stops: string[]) =>
  `linear-gradient(90deg, ${stops
    .map((c, i) => `${c} ${Math.round((i / (stops.length - 1)) * 100)}%`)
    .join(', ')})`;
/** The spectrum as a left-to-right gradient. */
export const spectrum = (p: Palette) => along(p.stops);

/** The palette as the CSS variables story.css is written in. */
export const paletteVars = (p: Palette): Record<string, string> => ({
  '--ground': p.ground,
  '--ground-rgb': triplet(p.ground),
  '--panel-rgb': triplet(p.panel),
  '--text': p.text,
  '--text-2': p.text2,
  '--text-3': p.text3,
  '--rule-rgb': triplet(p.rule),
  '--line': rgba(p.rule, 0.12),
  '--line-2': rgba(p.rule, 0.24),
  '--accent': p.accent,
  '--accent-rgb': triplet(p.accent),
  '--accent-2': p.accent2,
  '--accent-2-rgb': triplet(p.accent2),
  '--accent-3': p.accent3,
  '--label': p.label,
  '--no': p.no,
  '--no-rgb': triplet(p.no),
  '--no-soft': p.noSoft,
  '--s1': p.stops[0],
  '--s2': p.stops[1],
  '--s3': p.stops[2],
  '--s4': p.stops[3],
  '--s5': p.stops[4],
  '--spectrum': spectrum(p),
  '--sky-top': p.sky.top,
  '--sky-corner-rgb': triplet(p.sky.corner),
  '--sky-pre-1-rgb': triplet(p.sky.pre1),
  '--sky-pre-2-rgb': triplet(p.sky.pre2),
  '--sky-dawn-1-rgb': triplet(p.sky.dawn1),
  '--sky-dawn-2-rgb': triplet(p.sky.dawn2),
  '--sun-1-rgb': triplet(p.sky.sun1),
  '--sun-2-rgb': triplet(p.sky.sun2),
  '--sun-3-rgb': triplet(p.sky.sun3),
  '--sheet-1': p.sheet.from,
  '--sheet-2': p.sheet.mid,
  '--sheet-3': p.sheet.to,
  '--sheet-glow-rgb': triplet(p.sheet.glow),
  '--ink': p.sheet.ink,
  '--ink-rgb': triplet(p.sheet.ink),
  '--ink-2': p.sheet.ink2,
  '--sheet-spectrum': along(p.sheet.stops),
});
