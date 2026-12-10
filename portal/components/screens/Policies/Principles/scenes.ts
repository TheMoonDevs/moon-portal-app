/**
 * The scenes of the Core principles story: one small picture per principle,
 * drawn with plain boxes on a 600 by 600 board (PrinciplesStory.tsx renders
 * the empty board, story.css sizes it). A scene is a pure function of p, from
 * 0 at its start to 1 at its end, so the scroll can scrub it, Stories mode
 * can play it over time, and calm mode can show it as one still picture.
 * Scenes only ever write transform and opacity.
 *
 * What a scene shows is said in words beside it (its figcaption), so the
 * boxes it builds are hidden from screen readers.
 */

export interface Scene {
  /** Draw the scene at p (0 to 1). True when it wants another frame. */
  update(p: number): boolean | void;
  /** The p of the scene's still picture, for calm mode. */
  still: number;
  /** The scene is about to come on screen: time for any lazy loading. */
  near?(): void;
  /** The board changed size. */
  resize?(): void;
  /** Take away everything the scene built. */
  dispose(): void;
}

type Css = Record<string, string>;

export const clamp = (v: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, v));
/** Where p sits between a and b, from 0 to 1. */
export const seg = (p: number, a: number, b: number) =>
  clamp((p - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const out = (t: number) => 1 - (1 - t) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A small repeatable random source, so a scene looks the same every time. */
const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

/** The spectrum's stops as red, green, blue. The engine sets them from the
    page's palette (the --s1 to --s5 variables) before any scene is made. */
let SPECTRUM: number[][] = [
  [166, 168, 174],
  [212, 213, 218],
  [242, 240, 232],
  [241, 220, 160],
  [232, 184, 74],
];
export const setSpectrum = (hexes: string[]) => {
  const stops = hexes
    .map((hex) => hex.trim())
    .filter((hex) => /^#[0-9a-f]{6}$/i.test(hex))
    .map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  if (stops.length >= 2) SPECTRUM = stops;
};
/** The story's spectrum at t (0 to 1), as red, green, blue. */
export const spectrumAt = (t: number): [number, number, number] => {
  const x = clamp(t) * (SPECTRUM.length - 1);
  const i = Math.min(SPECTRUM.length - 2, Math.floor(x));
  const a = SPECTRUM[i];
  const b = SPECTRUM[i + 1];
  return [0, 1, 2].map((c) => Math.round(lerp(a[c], b[c], x - i))) as [
    number,
    number,
    number,
  ];
};
const rgb = (t: number) => `rgb(${spectrumAt(t).join(',')})`;

/** A length on the board, in board units. */
const U = (n: number) => `calc(var(--u) * ${n})`;
const place = (x: number, y: number, w: number, h: number): Css => ({
  left: U(x),
  top: U(y),
  width: U(w),
  height: U(h),
});
const DISC: Css = { borderRadius: '50%' };

/** What every scene draws with: boxes on the board, moved in board units. */
function easel(board: HTMLElement) {
  let u = board.clientWidth / 600 || 1;
  const made: HTMLElement[] = [];
  return {
    /** A new box, on the board or inside another box. */
    add(css: Css, text = '', cls = '', parent: HTMLElement = board) {
      const n = document.createElement('div');
      n.className = `pst-n ${cls}`;
      Object.assign(n.style, css);
      if (text) n.textContent = text;
      if (parent === board) {
        n.setAttribute('aria-hidden', 'true');
        made.push(n);
      }
      parent.appendChild(n);
      return n;
    },
    /** Move a box by x, y board units, then anything else. */
    mv(n: HTMLElement, x: number, y: number, rest = '') {
      n.style.transform = `translate3d(${(x * u).toFixed(2)}px,${(y * u).toFixed(2)}px,0) ${rest}`;
    },
    fade(n: HTMLElement, o: number) {
      n.style.opacity = o.toFixed(3);
    },
    measure() {
      u = board.clientWidth / 600 || u;
    },
    clear() {
      made.forEach((n) => n.remove());
    },
  };
}

type Make = (board: HTMLElement) => Scene;

/* Be pro-active: one steps out of the line before anyone asks. */
const step: Make = (board) => {
  const e = easel(board);
  const N = 7;
  const LEAD = 3;
  const ROW = 190;
  const wait = e.add(
    { left: U(60), top: U(132) },
    'waiting to be asked',
    'pst-t',
  );
  const line = e.add({
    ...place(60, ROW + 34, 480, 2),
    background: 'var(--line-2)',
  });
  const glow = e.add({
    ...place(210, ROW - 90, 180, 180),
    ...DISC,
    background:
      'radial-gradient(closest-side, rgba(var(--accent-2-rgb),.6), rgba(var(--accent-2-rgb),0))',
  });
  const dots = Array.from({ length: N }, (_, i) =>
    e.add({
      ...place(76 + i * 70, ROW - 14, 28, 28),
      ...DISC,
      background: i === LEAD ? 'var(--spectrum)' : 'var(--text)',
    }),
  );
  const go = e.add(
    { ...place(0, 508, 600, 20), textAlign: 'center' },
    'already on it',
    'pst-t on',
  );
  return {
    still: 1,
    update(p) {
      const a = out(seg(p, 0.06, 0.46));
      e.mv(dots[LEAD], 0, a * 250, `scale(${(1 + a * 0.9).toFixed(3)})`);
      e.fade(dots[LEAD], 0.32 + a * 0.68);
      e.mv(glow, 0, a * 250, `scale(${(0.4 + a * 0.9).toFixed(3)})`);
      e.fade(glow, a * 0.9);
      dots.forEach((dot, i) => {
        const d = Math.abs(i - LEAD);
        if (!d) return;
        const b = out(seg(p, 0.42 + d * 0.1, 0.7 + d * 0.1));
        e.mv(dot, 0, b * (250 - d * 62));
        e.fade(dot, 0.32 + b * 0.55);
      });
      const gone = seg(p, 0.5, 0.85);
      e.fade(wait, 1 - gone * 0.8);
      e.fade(line, 1 - gone * 0.6);
      e.fade(go, seg(p, 0.4, 0.55));
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Begin with the end in mind: a game played backwards from checkmate. */
const chess: Make = (board) => {
  const e = easel(board);
  const SQ = 60;
  // where each piece stands after 0, 1, 2 ... 7 moves; the 7th is checkmate
  const GAME = {
    wk: ['e4', 'e5', 'e5', 'e5', 'e5', 'f6', 'f6', 'f6'],
    bk: ['g7', 'g7', 'f7', 'f7', 'f8', 'f8', 'g8', 'g8'],
    wq: ['d1', 'd1', 'd1', 'd7', 'd7', 'd7', 'd7', 'g7'],
  };
  const LAST = GAME.wk.length - 1;
  const at = (square: string) => [
    (square.charCodeAt(0) - 97) * SQ,
    (8 - Number(square[1])) * SQ,
  ];
  e.add({
    ...place(60, 60, 480, 480),
    borderRadius: U(10),
    boxShadow: '0 0 0 1px var(--line-2)',
    background:
      'repeating-conic-gradient(rgba(var(--rule-rgb),.1) 0 25%, rgba(var(--rule-rgb),0) 0 50%) 0 0 / 25% 25%',
  });
  const mate = e.add({
    ...place(60, 60, SQ, SQ),
    background: 'rgba(var(--accent-2-rgb),.34)',
  });
  const piece = (glyph: string, color: string) =>
    e.add(
      {
        ...place(60, 60, SQ, SQ),
        display: 'grid',
        placeItems: 'center',
        font: `400 ${U(46)}/1 "Apple Symbols","Segoe UI Symbol","Noto Sans Symbols 2",serif`,
        color,
      },
      `${glyph}︎`,
    );
  const men = [
    { path: GAME.wk, glyph: '♚', color: 'var(--text)' },
    { path: GAME.wq, glyph: '♛', color: 'var(--text)' },
    { path: GAME.bk, glyph: '♚', color: 'var(--accent-2)' },
  ].map((m) => ({
    path: m.path.map(at),
    ghost: piece(m.glyph, m.color),
    live: piece(m.glyph, m.color),
  }));
  const end = e.add({ left: U(60), top: U(28) }, 'the end: checkmate', 'pst-t');
  const start = e.add(
    { ...place(240, 28, 300, 16), textAlign: 'right' },
    'the first move',
    'pst-t',
  );
  const [mx, my] = at(GAME.bk[LAST]);
  return {
    still: 0.56,
    update(p) {
      const back = smooth(seg(p, 0.14, 0.9));
      const f = LAST * (1 - back);
      const k = Math.min(LAST - 1, Math.floor(f));
      const t = smooth(f - k);
      men.forEach((m) => {
        const [x0, y0] = m.path[k];
        const [x1, y1] = m.path[k + 1];
        e.mv(m.live, lerp(x0, x1, t), lerp(y0, y1, t));
        const [gx, gy] = m.path[LAST];
        e.mv(m.ghost, gx, gy);
        e.fade(m.ghost, 0.2 * seg(p, 0.14, 0.3));
      });
      e.mv(mate, mx, my);
      e.fade(mate, 1 - seg(p, 0.1, 0.3) * 0.75);
      end.classList.toggle('on', p < 0.16);
      start.classList.toggle('on', p > 0.88);
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Work when you work, play when you play: two halves that never mix. */
const split: Make = (board) => {
  const e = easel(board);
  e.add({
    ...place(299, 64, 2, 472),
    background: 'linear-gradient(180deg,var(--s1),var(--s3),var(--s5))',
  });
  const work = e.add(place(0, 0, 290, 600));
  const play = e.add(place(310, 0, 290, 600));
  const big = { fontSize: U(24) };
  const lw = e.add({ left: U(40), top: U(84), ...big }, 'work', 'pst-t', work);
  const lp = e.add({ left: U(40), top: U(84), ...big }, 'play', 'pst-t', play);
  const fills = Array.from({ length: 5 }, (_, i) => {
    const bar = e.add(
      {
        ...place(40, 176 + i * 66, 214, 16),
        borderRadius: U(8),
        background: 'rgba(var(--rule-rgb),.14)',
        overflow: 'hidden',
      },
      '',
      '',
      work,
    );
    return e.add(
      {
        ...place(0, 0, 214, 16),
        background: 'var(--text)',
        transformOrigin: '0 50%',
      },
      '',
      '',
      bar,
    );
  });
  const FLOOR = 500;
  e.add(
    { ...place(30, FLOOR, 230, 2), background: 'var(--line-2)' },
    '',
    '',
    play,
  );
  const balls = [
    { x: 44, d: 54, c: 'var(--s1)' },
    { x: 126, d: 34, c: 'var(--s3)' },
    { x: 186, d: 44, c: 'var(--s5)' },
    { x: 96, d: 26, c: 'var(--text)' },
    { x: 226, d: 38, c: 'var(--s2)' },
  ].map((b) => ({
    ...b,
    el: e.add(
      { ...place(b.x, FLOOR - b.d, b.d, b.d), ...DISC, background: b.c },
      '',
      '',
      play,
    ),
  }));
  return {
    still: 0.8,
    update(p) {
      const w = seg(p, 0.03, 0.44);
      const pl = seg(p, 0.54, 1);
      const turn = smooth(seg(p, 0.44, 0.56));
      e.fade(work, 1 - turn * 0.8);
      e.fade(play, 0.18 + turn * 0.82);
      lw.classList.toggle('on', turn < 0.5);
      lp.classList.toggle('on', turn >= 0.5);
      fills.forEach((fill, i) => {
        fill.style.transform = `scaleX(${out(seg(w, i / 5, (i + 1) / 5)).toFixed(3)})`;
      });
      const lift = smooth(seg(pl, 0, 0.12));
      balls.forEach((b, i) => {
        const hop = Math.abs(Math.sin(pl * Math.PI * (2.5 + i * 0.7) + i));
        // the first ball runs at the line, and bounces back off it
        const x = i
          ? Math.sin(pl * Math.PI * (1 + i * 0.4)) * 16
          : -40 * Math.sin(pl * Math.PI);
        e.mv(b.el, x * lift, -hop * lift * (130 + i * 34));
      });
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Think as a team: loose dots that join into one star. */
const stars: Make = (board) => {
  const e = easel(board);
  const r = rng(11);
  const CX = 300;
  const CY = 310;
  const ends = Array.from({ length: 10 }, (_, k) => {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rad = k % 2 ? 98 : 236;
    return [CX + Math.cos(a) * rad, CY + Math.sin(a) * rad];
  });
  const starts = ends.map(() => [50 + r() * 500, 60 + r() * 480]);
  const glow = e.add({
    ...place(CX - 230, CY - 230, 460, 460),
    ...DISC,
    background:
      'radial-gradient(closest-side, rgba(var(--accent-rgb),.34), rgba(var(--accent-2-rgb),.16) 55%, rgba(var(--accent-2-rgb),0))',
  });
  const lines = ends.map(([x, y], k) => {
    const [x2, y2] = ends[(k + 1) % ends.length];
    const el = e.add({
      ...place(x, y - 1, Math.hypot(x2 - x, y2 - y), 2),
      background: 'var(--text)',
      transformOrigin: '0 50%',
    });
    return { el, turn: `rotate(${Math.atan2(y2 - y, x2 - x).toFixed(4)}rad)` };
  });
  const dots = ends.map((_, k) => {
    const d = k % 2 ? 12 : 18;
    return e.add({
      ...place(-d / 2, -d / 2, d, d),
      ...DISC,
      background: rgb(k / 9),
    });
  });
  return {
    still: 1,
    update(p) {
      dots.forEach((dot, k) => {
        const a = smooth(seg(p, 0.03 + k * 0.025, 0.5 + k * 0.025));
        const drift = (1 - a) * 12;
        e.mv(
          dot,
          lerp(starts[k][0], ends[k][0], a) + Math.sin(p * 22 + k) * drift,
          lerp(starts[k][1], ends[k][1], a) + Math.cos(p * 18 + k * 2) * drift,
        );
        e.fade(dot, 0.45 + a * 0.55);
      });
      lines.forEach(({ el, turn }, k) => {
        const t = out(seg(p, 0.56 + k * 0.03, 0.68 + k * 0.03));
        el.style.transform = `${turn} scaleX(${t.toFixed(3)})`;
        e.fade(el, t ? 0.9 : 0);
      });
      e.fade(glow, smooth(seg(p, 0.84, 1)));
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Explore, derive, document, systemize: scribbles, a formula, a page, a grid. */
const system: Make = (board) => {
  const e = easel(board);
  const r = rng(5);
  const N = 24;
  // a mark is a 40 by 6 stroke; a pose is its centre, turn and stretch
  type Pose = [x: number, y: number, turn: number, sx: number, sy: number];
  const scribble: Pose[] = Array.from({ length: N }, () => [
    80 + r() * 440,
    100 + r() * 370,
    (r() - 0.5) * 170,
    0.5 + r() * 1.3,
    1,
  ]);
  const formula: Pose[] = Array.from({ length: N }, (_, i) => {
    if (i < 5) return [110 + i * 46, 262, 0, 0.9, 1.6];
    if (i === 5) return [202, 300, 0, 6, 1];
    if (i < 10) return [133 + (i - 6) * 46, 338, 0, 0.9, 1.6];
    if (i < 12) return [372, i === 10 ? 291 : 309, 0, 1, 1];
    const k = i - 12;
    return [438 + (k % 4) * 30, 276 + Math.floor(k / 4) * 24, 0, 0.6, 3];
  });
  const WIDTHS = [196, 184, 190, 118];
  const page: Pose[] = Array.from({ length: N }, (_, i) => {
    if (!i) return [255, 114, 0, 2.75, 2];
    const k = i - 1;
    const w = WIDTHS[k % 4];
    return [200 + w / 2, 152 + k * 14 + Math.floor(k / 4) * 10, 0, w / 40, 0.8];
  });
  const grid: Pose[] = Array.from({ length: N }, (_, i) => [
    135 + (i % 6) * 66,
    201 + Math.floor(i / 6) * 66,
    0,
    1.3,
    8.67,
  ]);
  const sheet = e.add({
    ...place(170, 78, 260, 462),
    borderRadius: U(8),
    boxShadow: '0 0 0 1px var(--line-2)',
    background: 'rgba(var(--rule-rgb),.04)',
  });
  const marks = Array.from({ length: N }, (_, i) => {
    const el = e.add({
      ...place(-20, -3, 40, 6),
      borderRadius: U(1.5),
      background: 'var(--text)',
      overflow: 'hidden',
    });
    const tint = e.add(
      { ...place(0, 0, 40, 6), background: rgb(i / (N - 1)) },
      '',
      '',
      el,
    );
    return { el, tint };
  });
  const steps = ['explore', 'derive', 'document', 'systemize'].map((word, i) =>
    e.add({ left: U(58 + i * 132), top: U(566) }, word, 'pst-t'),
  );
  return {
    still: 1,
    update(p) {
      const ab = smooth(seg(p, 0.12, 0.32));
      const bc = smooth(seg(p, 0.42, 0.62));
      const cd = smooth(seg(p, 0.72, 0.92));
      marks.forEach(({ el, tint }, i) => {
        const pose = [0, 1, 2, 3, 4].map((c) =>
          lerp(
            lerp(lerp(scribble[i][c], formula[i][c], ab), page[i][c], bc),
            grid[i][c],
            cd,
          ),
        );
        const wobble = (1 - ab) * Math.sin(p * 40 + i) * 8;
        e.mv(
          el,
          pose[0],
          pose[1],
          `rotate(${(pose[2] + wobble).toFixed(2)}deg) scale(${pose[3].toFixed(3)},${pose[4].toFixed(3)})`,
        );
        e.fade(tint, cd);
      });
      e.fade(sheet, bc * (1 - cd));
      const now = p < 0.22 ? 0 : p < 0.52 ? 1 : p < 0.82 ? 2 : 3;
      steps.forEach((s, i) => s.classList.toggle('on', i === now));
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Curb your weaknesses: each lands, is struck through, and turns to dust.
   The words are the company's own, already on the page as a list. */
const strike: Make = (board) => {
  const r = rng(3);
  const extra: HTMLElement[] = [];
  const bit = (cls: string, li: HTMLElement) => {
    const n = document.createElement('i');
    n.className = cls;
    n.setAttribute('aria-hidden', 'true');
    li.appendChild(n);
    extra.push(n);
    return n;
  };
  const items = Array.from(
    board.querySelectorAll<HTMLElement>('.pst-strike li'),
  ).map((li) => ({
    li,
    word: li.querySelector<HTMLElement>('s')!,
    bar: bit('pst-strike__bar', li),
    dust: Array.from({ length: 12 }, () => ({
      el: bit('pst-strike__dust', li),
      x: r(),
      dx: (r() - 0.5) * 2,
      dy: -(0.3 + r() * 1.3),
      size: 0.7 + r() * 1.6,
    })),
    w: 0,
    h: 0,
  }));
  const measure = () =>
    items.forEach((it) => {
      it.w = it.li.offsetWidth || it.w;
      it.h = it.li.offsetHeight || it.h;
    });
  measure();
  const n = items.length;
  return {
    still: 0.645,
    update(p) {
      items.forEach((it, i) => {
        const o = i / n;
        const land = seg(p, o * 0.34, o * 0.34 + 0.07);
        const cut = out(seg(p, 0.4 + o * 0.2, 0.45 + o * 0.2));
        const blow = seg(p, 0.66 + o * 0.24, 0.76 + o * 0.24);
        it.word.style.opacity = (land * (1 - seg(blow, 0, 0.6))).toFixed(3);
        it.word.style.transform = `scale(${(1 + (1 - out(land)) * 1.3 + blow * 0.06).toFixed(3)})`;
        it.bar.style.transform = `scaleX(${cut.toFixed(3)})`;
        it.bar.style.opacity = (1 - seg(blow, 0, 0.5)).toFixed(3);
        it.dust.forEach((d) => {
          const flying = blow > 0 && blow < 1;
          d.el.style.opacity = flying ? (1 - blow).toFixed(3) : '0';
          if (!flying) return;
          const x = d.x * it.w + d.dx * blow * it.h * 1.7;
          const y = (d.dy * blow + blow * blow * 0.6) * it.h * 1.2;
          d.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) scale(${(d.size * (1 - blow * 0.5)).toFixed(2)})`;
        });
      });
    },
    resize: measure,
    dispose() {
      extra.forEach((n) => n.remove());
      items.forEach((it) => {
        it.word.style.opacity = '';
        it.word.style.transform = '';
      });
    },
  };
};

/* The law of equivalent exchange: what is given goes round and comes back,
   and the scale stays level. */
const scale: Make = (board) => {
  const e = easel(board);
  const CX = 300;
  const BEAM = 190;
  const ARM = 190;
  const HANG = 96;
  const LOOPS = 3;
  e.add({
    ...place(CX - ARM, BEAM + HANG - ARM, ARM * 2, ARM * 2),
    ...DISC,
    boxShadow: '0 0 0 1px var(--line)',
  });
  e.add({ ...place(CX - 2, BEAM, 4, 312), background: 'var(--line-2)' });
  e.add({
    ...place(CX - 70, 500, 140, 6),
    borderRadius: U(3),
    background: 'var(--line-2)',
  });
  const beam = e.add({
    ...place(CX - ARM, BEAM - 3, ARM * 2, 6),
    borderRadius: U(3),
    background: 'var(--text)',
  });
  e.add({
    ...place(CX - 9, BEAM - 9, 18, 18),
    ...DISC,
    background: 'var(--accent-2)',
  });
  const pan = (label: string, color: string) => {
    const el = e.add(place(0, 0, 0, 0));
    e.add(
      { ...place(-1, 0, 2, HANG), background: 'var(--line-2)' },
      '',
      '',
      el,
    );
    e.add(
      {
        ...place(-58, HANG, 116, 6),
        borderRadius: U(3),
        background: 'var(--text)',
      },
      '',
      '',
      el,
    );
    const pile = [-34, 0, 34].map((x) =>
      e.add(
        {
          ...place(x - 12, HANG - 26, 24, 24),
          ...DISC,
          background: color,
          opacity: '0',
          transition: 'opacity .3s',
        },
        '',
        '',
        el,
      ),
    );
    e.add(
      {
        left: '0',
        top: U(HANG + 24),
        width: '0',
        display: 'flex',
        justifyContent: 'center',
      },
      label,
      'pst-t on',
      el,
    );
    return { el, pile };
  };
  const left = pan('the team gives', 'var(--s1)');
  const right = pan('the company gives back', 'var(--s5)');
  const orb = (color: string) =>
    e.add({
      ...place(-11, -11, 22, 22),
      ...DISC,
      background: color,
      boxShadow: `0 0 ${U(18)} ${color}`,
    });
  const give = orb('var(--s1)');
  const back = orb('var(--s5)');
  const edge = (t: number) => seg(t, 0, 0.1) * (1 - seg(t, 0.9, 1));
  return {
    still: 1,
    update(p) {
      const c = seg(p, 0.04, 0.94) * LOOPS;
      const done = c >= LOOPS;
      const k = Math.min(LOOPS - 1, Math.floor(c));
      const f = done ? 1 : c - k;
      const tilt =
        ((7 * Math.PI) / 180) *
        (smooth(seg(f, 0.42, 0.52)) - smooth(seg(f, 0.9, 1)));
      beam.style.transform = `rotate(${tilt.toFixed(4)}rad)`;
      const dx = Math.cos(tilt) * ARM;
      const dy = Math.sin(tilt) * ARM;
      e.mv(left.el, CX - dx, BEAM - dy);
      e.mv(right.el, CX + dx, BEAM + dy);
      const over = seg(f, 0, 0.5);
      const under = seg(f, 0.5, 1);
      const orbitY = BEAM + HANG;
      e.mv(
        give,
        CX + Math.cos(Math.PI * (1 + over)) * ARM,
        orbitY + Math.sin(Math.PI * (1 + over)) * ARM,
      );
      e.fade(give, done ? 0 : edge(over));
      e.mv(
        back,
        CX + Math.cos(Math.PI * under) * ARM,
        orbitY + Math.sin(Math.PI * under) * ARM,
      );
      e.fade(back, done ? 0 : edge(under));
      const given = done ? LOOPS : k + (f >= 0.5 ? 1 : 0);
      const returned = done ? LOOPS : k;
      right.pile.forEach((d, i) => (d.style.opacity = i < given ? '1' : '0'));
      left.pile.forEach((d, i) => (d.style.opacity = i < returned ? '1' : '0'));
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Any other principle: rings opening out around its number. */
const rings: Make = (board) => {
  const e = easel(board);
  const hoops = [300, 420, 540].map((d) =>
    e.add({
      ...place(300 - d / 2, 300 - d / 2, d, d),
      ...DISC,
      boxShadow: '0 0 0 1px var(--line-2)',
    }),
  );
  const num = e.add(
    {
      ...place(0, 200, 600, 200),
      display: 'grid',
      placeItems: 'center',
      font: `800 ${U(190)}/1 var(--sans)`,
      letterSpacing: '-.04em',
      backgroundImage: 'var(--spectrum)',
      webkitBackgroundClip: 'text',
      backgroundClip: 'text',
      color: 'transparent',
    },
    board.dataset.n ?? '',
  );
  const moon = e.add({
    ...place(-9, -9, 18, 18),
    ...DISC,
    background: 'var(--accent-2)',
  });
  return {
    still: 1,
    update(p) {
      hoops.forEach((hoop, i) => {
        const t = out(seg(p, i * 0.16, 0.5 + i * 0.16));
        hoop.style.transform = `scale(${(0.7 + t * 0.3).toFixed(3)})`;
        e.fade(hoop, t);
      });
      e.fade(num, 0.3 + smooth(seg(p, 0, 0.4)) * 0.7);
      const a = -Math.PI / 2 + p * Math.PI * 2.5;
      e.mv(moon, 300 + Math.cos(a) * 210, 300 + Math.sin(a) * 210);
      e.fade(moon, seg(p, 0.18, 0.4));
    },
    resize: e.measure,
    dispose: e.clear,
  };
};

/* Look for a different angle: loose pieces in 3D that only read as a word
   from one side. Three.js is loaded for this scene alone, and only once it
   is close to the screen; until then, and wherever WebGL is missing, the
   plain word stands in. */
const angle: Make = (board) => {
  const e = easel(board);
  const hint = e.add(
    { ...place(0, 556, 600, 16), textAlign: 'center' },
    'turn it until it reads',
    'pst-t',
  );
  let gl: {
    draw(turn: number, lean: number): void;
    resize(): void;
    dispose(): void;
  } | null = null;
  let asked = false;
  let dead = false;
  let last = 0;
  let aim = 0;
  let lean = 0;
  const point = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse') return;
    const box = board.getBoundingClientRect();
    aim = clamp((ev.clientX - box.left) / box.width - 0.5, -0.5, 0.5);
    board.dispatchEvent(new CustomEvent('pst-wake', { bubbles: true }));
  };
  const leave = () => {
    aim = 0;
    board.dispatchEvent(new CustomEvent('pst-wake', { bubbles: true }));
  };
  board.addEventListener('pointermove', point);
  board.addEventListener('pointerleave', leave);
  return {
    still: 1,
    near() {
      if (asked) return;
      asked = true;
      import('./angle')
        .then((m) => m.makeAngle(board))
        .then((made) => {
          if (dead || !made) return made?.dispose();
          gl = made;
          board.classList.add('is-3d');
          gl.draw(1 - out(seg(last, 0, 0.74)), lean);
        })
        .catch(() => undefined);
    },
    update(p) {
      last = p;
      lean += (aim - lean) * 0.12;
      const moving = Math.abs(aim - lean) > 0.002;
      if (!moving) lean = aim;
      gl?.draw(1 - out(seg(p, 0, 0.74)), lean);
      const reads = p > 0.72;
      if (hint.classList.contains('on') !== reads) {
        hint.classList.toggle('on', reads);
        hint.textContent = reads
          ? 'same pieces, a different angle'
          : 'turn it until it reads';
      }
      return moving;
    },
    resize() {
      e.measure();
      gl?.resize();
      gl?.draw(1 - out(seg(last, 0, 0.74)), lean);
    },
    dispose() {
      dead = true;
      board.removeEventListener('pointermove', point);
      board.removeEventListener('pointerleave', leave);
      board.classList.remove('is-3d');
      gl?.dispose();
      e.clear();
    },
  };
};

const SCENES: Record<string, Make> = {
  step,
  chess,
  split,
  stars,
  angle,
  system,
  strike,
  scale,
  rings,
};

/** The scene a board asks for (its data-scene), built and ready to draw. */
export const makeScene = (board: HTMLElement): Scene =>
  (SCENES[board.dataset.scene ?? ''] ?? rings)(board);

/* ------------------------------ the dreams ------------------------------ */

/** A dream's small picture: built into its box, drawn at t (0 to 1). */
export interface Dream {
  draw(t: number): void;
  dispose(): void;
}

const tag = (name: string, cls = '', text = '') => {
  const n = document.createElement(name);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};

/** A column of glyphs that rolls: the strip is moved up by whole glyphs. */
const column = (glyphs: string[]) => {
  const slot = tag('span');
  const strip = tag('i');
  glyphs.forEach((g) => strip.appendChild(tag('b', '', g)));
  slot.appendChild(strip);
  return { slot, strip };
};
const rollTo = (strip: HTMLElement, pos: number) => {
  strip.style.transform = `translate3d(0,${(-pos).toFixed(3)}em,0)`;
};

/* Become rich: a counter that rolls up to 1,000,000. */
const odo = (box: HTMLElement): Dream => {
  const roll = tag('div', 'pst-roll');
  roll.setAttribute('aria-hidden', 'true');
  const still = (g: string) => {
    const slot = tag('span', 'pst-roll__mark');
    slot.appendChild(tag('b', '', g));
    roll.appendChild(slot);
  };
  const DIGITS = '01234567890'.split('');
  still('$');
  // strips[0] is the ones, strips[6] the millions
  const strips: HTMLElement[] = [];
  for (let power = 6; power >= 0; power--) {
    const { slot, strip } = column(DIGITS);
    roll.appendChild(slot);
    strips[power] = strip;
    if (power === 6 || power === 3) still(',');
  }
  box.appendChild(roll);
  return {
    draw(t) {
      const v = 1e6 * (t >= 1 ? 1 : smooth(smooth(t)));
      let below = 0;
      strips.forEach((strip, power) => {
        const x = v / 10 ** power;
        const pos = power
          ? (Math.floor(x) % 10) + Math.max(0, below - 9)
          : x % 10;
        rollTo(strip, v >= 1e6 ? (power === 6 ? 1 : 0) : pos);
        below = pos;
      });
    },
    dispose: () => roll.remove(),
  };
};

/* Inspire change: a few words that rewrite themselves, letter by letter. */
const rewrite = (box: HTMLElement): Dream => {
  const FROM = 'the usual';
  const TO = 'rewritten';
  const r = rng(9);
  const any = () => 'abcdefghijklmnopqrstuvwxyz'[Math.floor(r() * 26)];
  const roll = tag('div', 'pst-roll pst-roll--word');
  roll.setAttribute('aria-hidden', 'true');
  const strips = FROM.split('').map((from, i) => {
    const { slot, strip } = column([
      from === ' ' ? ' ' : from,
      any(),
      any(),
      TO[i],
    ]);
    roll.appendChild(slot);
    return strip;
  });
  roll.appendChild(tag('span', 'pst-roll__caret'));
  box.appendChild(roll);
  return {
    draw(t) {
      strips.forEach((strip, i) =>
        rollTo(strip, smooth(seg(t, 0.1 + i * 0.07, 0.34 + i * 0.07)) * 3),
      );
    },
    dispose: () => roll.remove(),
  };
};

/* Grow, till our last breath: a line that keeps climbing. */
const rise = (box: HTMLElement): Dream => {
  const PTS = [
    [0, 1.25],
    [0.6, 1.02],
    [1.05, 1.12],
    [1.7, 0.74],
    [2.2, 0.86],
    [2.9, 0.46],
    [3.35, 0.56],
    [4.6, 0.04],
  ];
  const chart = tag('div', 'pst-rise');
  chart.setAttribute('aria-hidden', 'true');
  const legs = PTS.slice(0, -1).map(([x, y], k) => {
    const [x2, y2] = PTS[k + 1];
    const el = tag('i');
    el.style.left = `${x}em`;
    el.style.top = `${y}em`;
    el.style.width = `${Math.hypot(x2 - x, y2 - y)}em`;
    chart.appendChild(el);
    return { el, turn: `rotate(${Math.atan2(y2 - y, x2 - x).toFixed(4)}rad)` };
  });
  const head = tag('b');
  chart.appendChild(head);
  box.appendChild(chart);
  const n = legs.length;
  return {
    draw(t) {
      const at = clamp(t) * n;
      legs.forEach(({ el, turn }, k) => {
        el.style.transform = `${turn} scaleX(${clamp(at - k).toFixed(3)})`;
      });
      const k = Math.min(n - 1, Math.floor(at));
      const f = at - k;
      head.style.transform = `translate3d(${lerp(PTS[k][0], PTS[k + 1][0], f).toFixed(3)}em,${lerp(PTS[k][1], PTS[k + 1][1], f).toFixed(3)}em,0)`;
    },
    dispose: () => chart.remove(),
  };
};

/* Any other dream: a line of the spectrum drawn under it. */
const spark = (box: HTMLElement): Dream => {
  const line = tag('div', 'pst-spark');
  line.setAttribute('aria-hidden', 'true');
  box.appendChild(line);
  return {
    draw(t) {
      line.style.transform = `scaleX(${out(clamp(t)).toFixed(3)})`;
    },
    dispose: () => line.remove(),
  };
};

const DREAMS: Record<string, (box: HTMLElement) => Dream> = {
  odo,
  rewrite,
  rise,
  spark,
};

/** The picture for one dream (its li's data-dream), built into its box. */
export const makeDream = (kind: string | undefined, box: HTMLElement): Dream =>
  (DREAMS[kind ?? ''] ?? spark)(box);
