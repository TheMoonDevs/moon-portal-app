import {
  clamp,
  type Dream,
  makeDream,
  makeScene,
  type Scene,
  seg,
  setSpectrum,
  smooth,
} from './scenes';

/**
 * What moves in the Core principles story (PrinciplesStory.tsx): the titles
 * lighting up word by word, each chapter's scene, the night-to-dawn sky, the
 * side rail, the "I do this" ticks, and on a phone the tap-through Stories.
 * The page is a complete article without any of it.
 *
 * There is one requestAnimationFrame loop. It only runs while something is
 * changing (the page is being scrolled, a Stories slide is playing) and only
 * writes transform and opacity. With reduced motion nothing plays: every
 * word is lit and each scene is drawn once, as a still picture.
 *
 * Returns the function that stops everything, for the effect's cleanup.
 */

/** Where the "I do this" ticks are kept, per company (or the default). */
const TICKS = 'portal:principles:i-do-this';
/** Set for the browser session once a phone reader chooses "Read as a page". */
const PAGE = 'pst-page';
const PHONE = '(max-width: 760px) and (pointer: coarse)';

interface Track {
  el: HTMLElement;
  stage: HTMLElement;
  kind: string;
  words: HTMLElement[];
  art: HTMLElement | null;
  after: HTMLElement[];
  title: HTMLElement | null;
  show: HTMLElement | null;
  scene: Scene | null;
  dreams: { el: HTMLElement; pic: Dream }[];
  top: number;
  len: number;
  /** How far through the track the stage is showing, 0 to 1. */
  p: number;
  lit: number;
  afterOn: boolean | null;
  near: boolean;
  again: boolean;
}

interface Slide {
  el: HTMLElement;
  ch: number;
  track: Track | null;
  from: number;
  to: number;
  /** How long the slide takes to play, in milliseconds. */
  ms: number;
}

export function bringToLife(root: HTMLElement): () => void {
  // The page's own script sets these before the first paint; after a
  // client-side navigation that script does not run, so decide here.
  if (!root.classList.contains('is-on')) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let asPage = false;
    try {
      asPage = sessionStorage.getItem(PAGE) === '1';
    } catch {
      /* private mode */
    }
    root.classList.add('is-on', still ? 'is-calm' : 'is-live');
    if (!still && !asPage && matchMedia(PHONE).matches)
      root.classList.add('is-stories');
  }
  // the scenes draw in the page's own spectrum
  const shade = getComputedStyle(root);
  setSpectrum(
    ['--s1', '--s2', '--s3', '--s4', '--s5'].map((name) =>
      shade.getPropertyValue(name),
    ),
  );
  const live = root.classList.contains('is-live');
  let stories = root.classList.contains('is-stories');

  const all = <T extends HTMLElement = HTMLElement>(
    selector: string,
    from: ParentNode = root,
  ) => Array.from(from.querySelectorAll<T>(selector));
  const off = new AbortController();
  const { signal } = off;
  let alive = true;
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (alive) fn();
    }, ms);
    timers.add(id);
  };

  /* ------------------------------ what is on the page ------------------------------ */
  const chapters = all('[data-ch]').map((el) => ({
    el,
    id: el.id,
    label: el.dataset.ch ?? '',
    top: 0,
  }));
  const rail = all<HTMLAnchorElement>('[data-rail]');
  const tracks: Track[] = all('[data-track]').map((el) => {
    const stage = el.querySelector<HTMLElement>('.pst-stage')!;
    const board = stage.querySelector<HTMLElement>('.pst-board');
    return {
      el,
      stage,
      kind: el.dataset.track ?? '',
      words: all('.pst-w', stage),
      art: stage.querySelector<HTMLElement>('.pst-art'),
      after: all('[data-after]', stage),
      title: stage.querySelector<HTMLElement>('.pst-title'),
      show: stage.querySelector<HTMLElement>('.pst-show'),
      scene: board ? makeScene(board) : null,
      dreams: all('.pst-dream', stage).map((li) => ({
        el: li,
        pic: makeDream(
          li.dataset.dream,
          li.querySelector<HTMLElement>('[data-viz]')!,
        ),
      })),
      top: 0,
      len: 0,
      p: 0,
      lit: -1,
      afterOn: null,
      near: false,
      again: false,
    };
  });

  /* ------------------------------ a stage, at p ------------------------------ */
  const light = (t: Track, a: number) => {
    const n = a <= 0 ? 0 : Math.ceil(a * t.words.length);
    if (n === t.lit) return;
    t.words.forEach((w, i) => w.classList.toggle('on', i < n));
    t.lit = n;
  };
  const after = (t: Track, on: boolean) => {
    if (on === t.afterOn) return;
    t.after.forEach((a) => a.classList.toggle('on', on));
    t.afterOn = on;
  };
  const apply = (t: Track, p: number) => {
    t.again = false;
    if (t.kind === 'principle') {
      // the title arrives word by word, then makes way for the scene
      light(t, seg(p, 0.03, 0.22));
      after(t, p > 0.2);
      const away = smooth(seg(p, 0.3, 0.4));
      if (t.title) {
        t.title.style.opacity = (1 - away).toFixed(3);
        t.title.style.transform = `translate3d(0,${(-away * 7).toFixed(2)}vh,0) scale(${(1 - away * 0.06).toFixed(3)})`;
      }
      const here = smooth(seg(p, 0.34, 0.46));
      if (t.show) {
        t.show.style.opacity = here.toFixed(3);
        t.show.style.transform = `translate3d(0,${((1 - here) * 5).toFixed(2)}vh,0)`;
      }
      // the chapter's picture is clear under the title, faint behind the scene
      if (t.art) t.art.style.setProperty('--here', here.toFixed(3));
      if (t.scene) t.again = !!t.scene.update(seg(p, 0.42, 0.96));
    } else if (t.kind === 'words') {
      light(t, seg(p, 0.04, 0.58));
      after(t, p > 0.6);
    } else if (t.kind === 'dreams') {
      // one dream at a time: in, its picture plays, out; the last one stays
      const n = t.dreams.length;
      t.dreams.forEach((d, i) => {
        const q = clamp(p * n - i);
        const into = smooth(seg(q, 0, 0.14));
        const gone = i === n - 1 ? 0 : smooth(seg(q, 0.88, 1));
        d.el.style.opacity = (into * (1 - gone)).toFixed(3);
        d.el.style.transform = `translate3d(0,${((1 - into) * 4 - gone * 4).toFixed(2)}vh,0)`;
        d.pic.draw(seg(q, 0.16, 0.8));
      });
    }
  };
  /** A stage that is far from the screen: every word lit, nothing to play. */
  const rest = (t: Track) => {
    light(t, 1);
    after(t, true);
  };

  /* ------------------------------ titles that play on their own clock ------------------------------ */
  const sayWords = (box: HTMLElement, instant = false) => {
    const run = String(Number(box.dataset.run ?? 0) + 1);
    box.dataset.run = run;
    all('.pst-w', box).forEach((w, i) => {
      if (instant || !live) return w.classList.add('on');
      w.classList.remove('on');
      later(
        () => box.dataset.run === run && w.classList.add('on'),
        160 + i * 110,
      );
    });
  };

  /* ------------------------------ measuring ------------------------------ */
  const header = root.parentElement?.querySelector('header') ?? null;
  const phone = matchMedia(PHONE);
  let vh = window.innerHeight;
  let rootTop = 0;
  let rootH = 1;
  let hdr = -1;
  const measure = () => {
    vh = window.innerHeight;
    const h = Math.round(header?.getBoundingClientRect().height ?? 56);
    if (h !== hdr) {
      hdr = h;
      root.style.setProperty('--hdr', `${h}px`);
    }
    const y = window.scrollY;
    const box = root.getBoundingClientRect();
    rootTop = box.top + y;
    rootH = box.height;
    tracks.forEach((t) => {
      const b = t.el.getBoundingClientRect();
      t.top = b.top + y;
      t.len = b.height;
      t.scene?.resize?.();
      t.near = false;
      if (!live) t.scene?.update(t.scene.still);
    });
    chapters.forEach((c) => {
      c.top = c.el.getBoundingClientRect().top + y;
    });
    root.classList.toggle('can-stories', live && phone.matches);
  };

  /* ------------------------------ the sky and the rail ------------------------------ */
  const layer = (name: string) =>
    root.querySelector<HTMLElement>(`.pst-sky__${name}`);
  const sky = {
    stars: layer('stars'),
    pre: layer('pre'),
    dawn: layer('dawn'),
    sun: layer('sun'),
  };
  let skyAt = -1;
  const paintSky = (g: number) => {
    if (Math.abs(g - skyAt) < 0.002) return;
    skyAt = g;
    const up = smooth(seg(g, 0.7, 1));
    if (sky.stars) {
      sky.stars.style.opacity = (1 - smooth(seg(g, 0.25, 0.8))).toFixed(3);
      sky.stars.style.transform = `translate3d(0,${(-g * 5).toFixed(2)}%,0)`;
    }
    if (sky.pre) sky.pre.style.opacity = smooth(seg(g, 0.12, 0.6)).toFixed(3);
    if (sky.dawn)
      sky.dawn.style.opacity = smooth(seg(g, 0.45, 0.95)).toFixed(3);
    if (sky.sun) {
      sky.sun.style.opacity = up.toFixed(3);
      sky.sun.style.transform = `translate3d(0,${(42 - up * 30).toFixed(2)}%,0)`;
    }
  };
  let chapterNow = -1;
  const setChapter = (i: number) => {
    if (i === chapterNow) return;
    chapterNow = i;
    rail.forEach((a, k) =>
      k === i
        ? a.setAttribute('aria-current', 'true')
        : a.removeAttribute('aria-current'),
    );
  };

  /* ------------------------------ the one loop ------------------------------ */
  let raf = 0;
  let before = 0;
  const request = () => {
    if (!raf && alive) raf = requestAnimationFrame(frame);
  };
  const scrollFrame = (dt: number) => {
    const y = window.scrollY;
    const ease = 1 - Math.exp(-dt / 110);
    let more = false;
    if (live)
      for (const t of tracks) {
        const target = clamp((y - t.top) / Math.max(1, t.len - vh));
        const near = y > t.top - vh * 1.2 && y < t.top + t.len + vh * 0.2;
        if (!near) {
          if (t.near || t.lit < 0) rest(t);
          t.near = false;
          continue;
        }
        if (!t.near) {
          // just came close: no easing in from wherever it was left
          t.near = true;
          t.p = target;
          t.scene?.near?.();
          apply(t, t.p);
        } else {
          const d = target - t.p;
          if (Math.abs(d) > 0.0004) {
            t.p = Math.abs(d) < 0.0012 ? target : t.p + d * ease;
            apply(t, t.p);
            more = true;
          } else if (t.again) apply(t, t.p);
        }
        if (t.again) more = true;
      }
    paintSky(clamp((y - rootTop) / Math.max(1, rootH - vh)));
    let now = 0;
    chapters.forEach((c, i) => {
      if (y + vh * 0.4 >= c.top) now = i;
    });
    setChapter(now);
    return more;
  };
  const frame = (time: number) => {
    raf = 0;
    const dt = Math.min(64, before ? time - before : 16);
    before = time;
    if (stories ? storyFrame(dt) : scrollFrame(dt)) request();
    else before = 0;
  };

  /* ------------------------------ Stories: a phone, tapped through ------------------------------ */
  const slides: Slide[] = [];
  chapters.forEach((c, ch) =>
    all('[data-slide]', c.el).forEach((el) => {
      const track = tracks.find((t) => t.stage === el) ?? null;
      if (track?.kind === 'dreams') {
        const n = track.dreams.length;
        track.dreams.forEach((_, i) =>
          slides.push({
            el,
            ch,
            track,
            from: i / n,
            // hold on the dream, before it would fade for the next
            to: i === n - 1 ? 1 : (i + 0.86) / n,
            ms: 3400,
          }),
        );
      } else
        slides.push({
          el,
          ch,
          track,
          from: 0,
          to: 1,
          ms: track?.kind === 'principle' ? 8600 : 3000,
        });
    }),
  );
  const chrome = root.querySelector<HTMLElement>('.pst-chrome');
  const bars = all('.pst-bars b');
  const say = root.querySelector<HTMLElement>('[data-live]');
  const prevBtn = root.querySelector<HTMLButtonElement>('[data-prev]');
  const nextBtn = root.querySelector<HTMLButtonElement>('[data-next]');
  let slideNow = -1;
  let holding = false;
  const showSlide = (i: number, back = false) => {
    if (i < 0 || i >= slides.length) return;
    const s = slides[i];
    all('[data-slide].is-cur').forEach(
      (el) => el !== s.el && el.classList.remove('is-cur'),
    );
    if (!s.el.classList.contains('is-cur')) {
      s.el.classList.add('is-cur');
      s.el.scrollTop = 0;
      all('[data-words]', s.el).forEach((box) => sayWords(box, back));
    }
    slideNow = i;
    if (s.track) {
      s.track.p = back ? s.to : s.from;
      apply(s.track, s.track.p);
    }
    // have the 3D piece ready a chapter early
    tracks.forEach((t) => {
      const at = chapters.findIndex((c) => c.el.contains(t.el));
      if (Math.abs(at - s.ch) <= 1) t.scene?.near?.();
    });
    const inChapter = slides.filter((x) => x.ch === s.ch);
    bars.forEach((b, ch) => {
      const fill =
        ch < s.ch
          ? 1
          : ch > s.ch
            ? 0
            : (inChapter.indexOf(s) + 1) / inChapter.length;
      b.style.transform = `scaleX(${fill.toFixed(3)})`;
    });
    paintSky(i / Math.max(1, slides.length - 1));
    setChapter(s.ch);
    chrome?.classList.toggle('is-dawn', s.el.classList.contains('pst-sheet'));
    if (prevBtn) prevBtn.disabled = i === 0;
    if (nextBtn) nextBtn.disabled = i === slides.length - 1;
    if (say) say.textContent = chapters[s.ch].label;
    history.replaceState(null, '', `#${chapters[s.ch].id}`);
    request();
  };
  const storyFrame = (dt: number) => {
    const s = slides[slideNow];
    if (!s?.track || holding) return false;
    const t = s.track;
    if (t.p < s.to) {
      t.p = Math.min(s.to, t.p + (dt / s.ms) * (s.to - s.from));
      apply(t, t.p);
      return true;
    }
    if (t.again) apply(t, t.p);
    return t.again;
  };
  const next = () => showSlide(slideNow + 1);
  const prev = () => showSlide(slideNow - 1, true);
  const setStories = (on: boolean) => {
    const ch = Math.max(0, chapterNow);
    stories = on;
    root.classList.toggle('is-stories', on);
    root.classList.add('is-go');
    document.documentElement.style.overflow = on ? 'hidden' : '';
    try {
      if (on) sessionStorage.removeItem(PAGE);
      else sessionStorage.setItem(PAGE, '1');
    } catch {
      /* private mode */
    }
    if (on) {
      slideNow = -1;
      all('[data-slide].is-cur').forEach((el) => el.classList.remove('is-cur'));
      window.scrollTo(0, 0);
      showSlide(
        Math.max(
          0,
          slides.findIndex((s) => s.ch === ch),
        ),
      );
    } else {
      all('[data-slide].is-cur').forEach((el) => el.classList.remove('is-cur'));
      all('[data-words]').forEach((box) => sayWords(box, true));
      skyAt = -1;
      measure();
      window.scrollTo(0, ch ? chapters[ch].top : 0);
      request();
    }
  };

  // a tap on the right goes on, on the left goes back; holding pauses
  let held = 0;
  let wasHeld = false;
  root.addEventListener(
    'pointerdown',
    () => {
      if (!stories) return;
      wasHeld = false;
      held = window.setTimeout(() => {
        holding = true;
        wasHeld = true;
      }, 300);
    },
    { signal },
  );
  const letGo = () => {
    clearTimeout(held);
    if (holding) {
      holding = false;
      request();
    }
  };
  root.addEventListener('pointerup', letGo, { signal });
  root.addEventListener('pointercancel', letGo, { signal });
  root.addEventListener(
    'click',
    (ev) => {
      if (!stories) return;
      const el = ev.target as HTMLElement;
      if (el.closest('a,button,input,select,textarea,label,summary')) return;
      if (wasHeld) return;
      if (ev.clientX < window.innerWidth * 0.3) prev();
      else next();
    },
    { signal },
  );
  prevBtn?.addEventListener('click', prev, { signal });
  nextBtn?.addEventListener('click', next, { signal });
  all('[data-page]').forEach((b) =>
    b.addEventListener('click', () => setStories(false), { signal }),
  );
  all('[data-stories-on]').forEach((b) =>
    b.addEventListener('click', () => setStories(true), { signal }),
  );

  /* ------------------------------ moving between chapters ------------------------------ */
  const goChapter = (i: number) => {
    if (stories) return showSlide(slides.findIndex((s) => s.ch === i));
    window.scrollTo({
      top: i ? chapters[i].top : 0,
      behavior: live ? 'smooth' : 'auto',
    });
  };
  rail.forEach((a, i) =>
    a.addEventListener(
      'click',
      (ev) => {
        ev.preventDefault();
        goChapter(i);
        history.replaceState(null, '', `#${chapters[i].id}`);
      },
      { signal },
    ),
  );
  // Left and right arrows step through the chapters (and the Stories slides);
  // up and down are left to scroll the page, except on the rail itself.
  let aim = -1;
  window.addEventListener(
    'keydown',
    (ev) => {
      if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const el = ev.target as HTMLElement | null;
      if (
        el &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      )
        return;
      const onRail = !!el?.closest?.('.pst-rail');
      const on = ev.key === 'ArrowRight' || (onRail && ev.key === 'ArrowDown');
      const back = ev.key === 'ArrowLeft' || (onRail && ev.key === 'ArrowUp');
      if (!on && !back) return;
      ev.preventDefault();
      if (stories) return on ? next() : prev();
      const from = aim >= 0 ? aim : chapterNow;
      aim = clamp(from + (on ? 1 : -1), 0, chapters.length - 1);
      goChapter(aim);
      if (onRail) rail[aim]?.focus({ preventScroll: true });
      later(() => {
        aim = -1;
      }, 900);
    },
    { signal },
  );

  /* ------------------------------ "I do this" ------------------------------ */
  const key = `${TICKS}:${root.dataset.scope ?? 'default'}`;
  let done: Record<string, boolean> = {};
  try {
    done = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    /* nothing kept yet, or storage is off */
  }
  const ticks = all<HTMLButtonElement>('[data-tick]');
  const tally = root.querySelector<HTMLElement>('[data-tally]');
  const paintTicks = () => {
    let count = 0;
    ticks.forEach((b) => {
      const id = b.dataset.tick ?? '';
      const on = !!done[id];
      if (on) count += 1;
      b.setAttribute('aria-pressed', String(on));
      rail.find((a) => a.dataset.rail === id)?.classList.toggle('is-done', on);
    });
    if (tally) {
      tally.hidden = false;
      tally.textContent = `I do this: ${count} of ${ticks.length}`;
    }
  };
  ticks.forEach((b) =>
    b.addEventListener(
      'click',
      () => {
        const id = b.dataset.tick ?? '';
        if (done[id]) delete done[id];
        else done[id] = true;
        try {
          localStorage.setItem(key, JSON.stringify(done));
        } catch {
          /* kept for this visit only */
        }
        paintTicks();
      },
      { signal },
    ),
  );
  paintTicks();

  /* ------------------------------ posters ------------------------------ */
  // The link downloads the poster. Where the phone can share a picture, hand
  // it to the share sheet instead.
  const canShare = (() => {
    try {
      return !!navigator.canShare?.({
        files: [new File([''], 'poster.png', { type: 'image/png' })],
      });
    } catch {
      return false;
    }
  })();
  all<HTMLAnchorElement>('[data-poster]').forEach((a) =>
    a.addEventListener(
      'click',
      async (ev) => {
        if (!canShare) return;
        ev.preventDefault();
        try {
          const res = await fetch(a.href);
          if (!res.ok) throw new Error('poster');
          const file = new File([await res.blob()], a.download, {
            type: 'image/png',
          });
          await navigator.share({ files: [file], title: a.dataset.poster });
        } catch (err) {
          if ((err as Error)?.name !== 'AbortError')
            window.open(a.href, '_blank', 'noopener');
        }
      },
      { signal },
    ),
  );

  /* ------------------------------ start ------------------------------ */
  measure();
  if (!live) tracks.forEach((t) => t.dreams.forEach((d) => d.pic.draw(1)));
  window.addEventListener('scroll', request, { passive: true, signal });
  window.addEventListener(
    'resize',
    () => {
      measure();
      request();
    },
    { signal },
  );
  // the page grows or shrinks (fonts, art, the header wrapping): measure again
  const sized =
    'ResizeObserver' in window
      ? new ResizeObserver(() => {
          if (Math.abs(root.getBoundingClientRect().height - rootH) < 2) return;
          measure();
          request();
        })
      : null;
  sized?.observe(root);
  document.fonts?.ready.then(() => {
    if (!alive) return;
    measure();
    request();
  });
  // a scene asks for more frames (the pointer turning the 3D piece)
  root.addEventListener(
    'pst-wake',
    (ev) => {
      const t = tracks.find((x) => x.stage.contains(ev.target as Node));
      if (t) t.again = true;
      request();
    },
    { signal },
  );
  // the closing line: dimmed just before it comes on screen, then said
  const timed = all('[data-words="view"]');
  timed.forEach((box) => sayWords(box, true));
  const seen =
    live && 'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) =>
            entries.forEach((entry) => {
              if (stories) return;
              const box = entry.target as HTMLElement;
              if (!entry.isIntersecting) {
                box.dataset.said = '';
                sayWords(box, true);
              } else if (entry.intersectionRatio >= 0.5 && !box.dataset.said) {
                box.dataset.said = '1';
                sayWords(box);
              } else if (!box.dataset.said)
                all('.pst-w', box).forEach((w) => w.classList.remove('on'));
            }),
          { threshold: [0, 0.5] },
        )
      : null;
  timed.forEach((box) => seen?.observe(box));

  if (stories) {
    document.documentElement.style.overflow = 'hidden';
    root.classList.add('is-go');
    const asked = chapters.findIndex(
      (c) => `#${c.id}` === window.location.hash,
    );
    showSlide(
      Math.max(
        0,
        slides.findIndex((s) => s.ch === Math.max(0, asked)),
      ),
    );
  } else {
    all('[data-words="time"]').forEach((box) => sayWords(box));
    request();
  }

  return () => {
    alive = false;
    off.abort();
    cancelAnimationFrame(raf);
    clearTimeout(held);
    timers.forEach((id) => clearTimeout(id));
    sized?.disconnect();
    seen?.disconnect();
    tracks.forEach((t) => {
      t.scene?.dispose();
      t.dreams.forEach((d) => d.pic.dispose());
    });
    document.documentElement.style.overflow = '';
    // leave the article as it was found, for the next time it is brought to life
    all('[data-slide].is-cur').forEach((el) => el.classList.remove('is-cur'));
    all('.pst-w').forEach((w) => w.classList.add('on'));
  };
}
