import './story.css';

import Link from 'next/link';
import { type CSSProperties, Fragment } from 'react';

import { pdfHref, policiesBase } from '@/lib/policies/info';
import { longDate } from '@/lib/policies/leave';
import type { Principle } from '@/lib/policies/principles';
import { principlesArt } from '@/lib/policies/principlesArt';
import { PALETTE, paletteVars } from '@/lib/policies/principlesPalette';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { PoliciesHub, readingMinutes } from '../PoliciesHub';
import { PoliciesShell } from '../PoliciesShell';
import { PolicyActions } from '../PolicyActions';
import { storyMono, storySans } from './fonts';
import { StoryLife } from './StoryLife';

/*
 * /policies/principles and /policies/<company>/principles as a scroll story.
 *
 * This file is the whole page as a server-rendered article: real headings in
 * order and every word of the company's principles, readable with no script.
 * The motion is layered on top by ./life.ts (one requestAnimationFrame loop):
 * full-screen chapters whose titles light up word by word, a scene for each
 * principle (./scenes.ts, picked by the principle's id), a night-to-dawn sky,
 * the side rail, and on a phone a tap-through Stories mode. With reduced
 * motion the same page stays still ("calm"), each scene shown as one picture.
 *
 * The words come from data.policies.principles.content (a company's own copy
 * or the default); the few labels a scene needs live here, never in the
 * words file. No company name and no logo appear anywhere on the page.
 */

/** The scene each known principle gets, and what it shows, in words. */
const SCENES: Record<string, { scene: string; alt: string }> = {
  'be-pro-active': {
    scene: 'step',
    alt: 'A row of dots waits in line. One steps forward before anyone asks, and the rest fall in behind it.',
  },
  'begin-with-the-end-in-mind': {
    scene: 'chess',
    alt: 'A chessboard opens on the final checkmate, then plays backwards, move by move, to the first move.',
  },
  'work-when-you-work': {
    scene: 'split',
    alt: 'A screen split in two. Work fills up on one side while play waits. Then play bounces on its side while work rests. Nothing crosses the line.',
  },
  'think-as-a-team': {
    scene: 'stars',
    alt: 'Scattered dots drift together and join, line by line, into a single star.',
  },
  'look-for-a-different-angle': {
    scene: 'angle',
    alt: 'Loose pieces float in space. Turned to one angle, they line up and spell the word ANGLE.',
  },
  'explore-derive-document-systemize': {
    scene: 'system',
    alt: 'Loose scribbles gather into a formula, then into lines on a page, then into an even grid.',
  },
  'curb-your-weaknesses': {
    scene: 'strike',
    alt: 'Each weakness lands, is struck through in red, and breaks into dust.',
  },
  'equivalent-exchange': {
    scene: 'scale',
    alt: 'A balanced scale. What the team gives travels over to the company and growth travels back, round and round, and the scale stays level.',
  },
};
const GENERIC = {
  scene: 'rings',
  alt: 'Rings open out, one after another, around the number of this principle.',
};

const sceneOf = (p: Principle) => {
  const known = SCENES[p.id];
  if (p.strike?.length)
    return known?.scene === 'strike'
      ? known
      : { ...SCENES['curb-your-weaknesses'] };
  return known && known.scene !== 'strike' ? known : GENERIC;
};

/** Which picture a dream gets: the counter, the rewritten word, the line. */
const dreamKinds = (dreams: string[]) => {
  const used = new Set<string>();
  return dreams.map((d) => {
    const kind = /million|rich/i.test(d)
      ? 'odo'
      : /change/i.test(d)
        ? 'rewrite'
        : /grow/i.test(d)
          ? 'rise'
          : 'spark';
    if (kind === 'spark' || used.has(kind)) return 'spark';
    used.add(kind);
    return kind;
  });
};
const DREAM_ALT: Record<string, string> = {
  odo: 'A counter rolls up from zero to 1,000,000 dollars.',
  rewrite: 'The words "the usual" rewrite themselves, letter by letter.',
  rise: 'A line climbs, dips a little, and keeps climbing.',
  spark: '',
};

const two = (n: number) => String(n).padStart(2, '0');

const sentences = (text: string) =>
  text
    .match(/[^.!?]+[.!?]*\s*/g)
    ?.map((s) => s.trim())
    .filter(Boolean) ?? [text];

/** How big a title can be set, from how long it is. */
const sizeOf = (text: string) =>
  text.length <= 16
    ? 'pst-big--s'
    : text.length <= 30
      ? 'pst-big--m'
      : text.length <= 42
        ? 'pst-big--l'
        : 'pst-big--xl';

/**
 * A title as words that can light up one at a time. Two or three short
 * sentences each take their own line, the last in the spectrum; a single
 * sentence ends on one spectrum word.
 */
const Words = ({ text }: { text: string }) => {
  const parts = sentences(text);
  const multi = parts.length > 1 && parts.length <= 3;
  const rows = multi ? parts : [text.trim()];
  return (
    <>
      {rows.map((row, r) => {
        const words = row.split(/\s+/);
        const lastRow = multi && r === rows.length - 1;
        return (
          <span key={r} className={multi ? 'pst-line' : undefined}>
            {words.map((w, i) => {
              const spec = lastRow || (!multi && i === words.length - 1);
              const n = lastRow ? words.length : 1;
              return (
                <Fragment key={i}>
                  <span
                    className={spec ? 'pst-w pst-w--spec' : 'pst-w'}
                    style={
                      spec
                        ? {
                            backgroundSize: `${n * 100}% 100%`,
                            backgroundPosition: `${n > 1 ? (i / (n - 1)) * 100 : 0}% 0`,
                          }
                        : undefined
                    }
                  >
                    {w}
                  </span>{' '}
                </Fragment>
              );
            })}
          </span>
        );
      })}
    </>
  );
};

/** A fixed scatter of stars for the night sky (the same on every render). */
const STARS = (() => {
  let s = 7;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return Array.from({ length: 64 }, () => {
    const size = r() > 0.8 ? 1.6 : 1;
    return `radial-gradient(${size}px ${size}px at ${(r() * 100).toFixed(1)}% ${(r() * 100).toFixed(1)}%, rgba(255,255,255,${(0.35 + r() * 0.6).toFixed(2)}) 50%, transparent 51%)`;
  }).join(',');
})();

/*
 * Runs before the first paint: says that script is on, whether motion is
 * wanted, and whether this is a phone that gets the tap-through Stories
 * (unless the reader chose to read it as a page).
 */
const BOOT = `(function(){var r=document.getElementById('pst');if(!r)return;var m=window.matchMedia,c=' is-on';if(!m('(prefers-reduced-motion: reduce)').matches){c+=' is-live';var page=false;try{page=sessionStorage.getItem('pst-page')==='1'}catch(e){}if(!page&&m('(max-width: 760px) and (pointer: coarse)').matches)c+=' is-stories'}else{c+=' is-calm'}r.className+=c})()`;

const Art = ({
  name,
  art,
  first = false,
  low = false,
}: {
  name: string;
  art: Set<string>;
  /** The picture on the first screen loads at once; the rest wait. */
  first?: boolean;
  /** Sits lower on the screen, leaving the sky above it for the words. */
  low?: boolean;
}) =>
  art.has(name) ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={cn('pst-art', low && 'pst-art--low')}
      src={`/policies/principles/${name}.webp`}
      alt=""
      loading={first ? 'eager' : 'lazy'}
      decoding="async"
    />
  ) : null;

export const PrinciplesStory = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.principles;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const doc = shown.content;
  const base = policiesBase(data.company);
  const art = principlesArt();
  const total = doc.principles.length;
  const kinds = dreamKinds(doc.intro.dreams);
  const hasHow = !!(doc.how.title || doc.how.body);
  const chapters = [
    { id: 'story-dreams', label: 'Our dreams' },
    ...(hasHow ? [{ id: 'story-how', label: 'The how' }] : []),
    ...doc.principles.map((p, i) => ({
      id: p.id,
      label: `${two(i + 1)} ${p.title}`,
    })),
    ...(doc.closing ? [{ id: 'story-go', label: 'Go build' }] : []),
  ];

  return (
    <PoliciesShell
      data={data}
      current="principles"
      title="Core principles"
      night
    >
      <div
        className={cn('pst', storySans.variable, storyMono.variable)}
        id="pst"
        data-scope={data.company?.slug ?? 'default'}
        style={paletteVars(PALETTE) as CSSProperties}
        suppressHydrationWarning
      >
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />

        <div className="pst-sky" aria-hidden="true">
          <i className="pst-sky__night" />
          <i className="pst-sky__stars" style={{ backgroundImage: STARS }} />
          <i className="pst-sky__pre" />
          <i className="pst-sky__dawn" />
          <i className="pst-sky__sun" />
        </div>

        <div className="pst-hud">
          <nav className="pst-rail" aria-label="Chapters">
            <ol>
              {chapters.map((c) => (
                <li key={c.id}>
                  <a href={`#${c.id}`} data-rail={c.id}>
                    <span className="pst-rail__t">{c.label}</span>
                    <i />
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>

        <main className="pst-page">
          {/* ------------------------------ the dreams ------------------------------ */}
          <section className="pst-ch" id="story-dreams" data-ch="Our dreams">
            <div className="pst-hero" data-slide>
              <Art name="dreams" art={art} first low />
              <p className="pst-meta pst-meta--row">
                <b>Core principles</b>
                <span>
                  {readingMinutes('principles', data.policies)} min read
                </span>
                <span>Last updated {longDate(shown.updated)}</span>
              </p>
              <h1
                className={`pst-big ${sizeOf(doc.intro.title)}`}
                data-words="time"
              >
                <Words text={doc.intro.title} />
              </h1>
              {doc.intro.body ? (
                <p className="pst-lead">{doc.intro.body}</p>
              ) : null}
              <div className="pst-actions">
                <PolicyActions
                  pdf={pdfHref(data.company, 'principles')}
                  title="Core principles"
                />
                {data.canEdit && data.company ? (
                  <Link
                    className="pst-btn"
                    href={`${base}/edit?policy=principles`}
                  >
                    Edit
                  </Link>
                ) : null}
                <button
                  type="button"
                  className="pst-btn pst-only-page"
                  data-stories-on
                >
                  Play as Stories
                </button>
              </div>
            </div>

            {doc.intro.dreams.length ? (
              <div className="pst-track" data-track="dreams">
                <div className="pst-stage" data-slide>
                  <Art name="dreams" art={art} low />
                  <ul className="pst-dreams">
                    {doc.intro.dreams.map((d, i) => (
                      <li key={d} className="pst-dream" data-dream={kinds[i]}>
                        <p className="pst-meta">
                          <b>{two(i + 1)}</b> / {two(doc.intro.dreams.length)}{' '}
                          <span>said out loud</span>
                        </p>
                        <p className="pst-dream__t">{d}</p>
                        <div className="pst-dream__v" data-viz>
                          {DREAM_ALT[kinds[i]] ? (
                            <span className="pst-vh">
                              {DREAM_ALT[kinds[i]]}
                            </span>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null}
          </section>

          {/* -------------------------------- the how -------------------------------- */}
          {hasHow ? (
            <section className="pst-ch" id="story-how" data-ch="The how">
              <div className="pst-track pst-track--words" data-track="words">
                <div className="pst-stage" data-slide>
                  <Art name="how" art={art} />
                  <div className="pst-title">
                    <h2 className={`pst-big ${sizeOf(doc.how.title)}`}>
                      <Words text={doc.how.title} />
                    </h2>
                    {doc.how.body ? (
                      <p className="pst-lead" data-after>
                        {doc.how.body}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* ----------------------------- the principles ----------------------------- */}
          {doc.principles.map((p, i) => {
            const scene = sceneOf(p);
            const count = (
              <p className="pst-meta">
                <b>{two(i + 1)}</b> / {two(total)}
              </p>
            );
            return (
              <section
                key={p.id}
                className="pst-ch"
                id={p.id}
                data-ch={p.title}
                data-principle={p.id}
              >
                <div className="pst-track" data-track="principle">
                  <div className="pst-stage" data-slide>
                    <Art name={p.id} art={art} />
                    <div className="pst-title">
                      {count}
                      <h2 className={`pst-big ${sizeOf(p.title)}`}>
                        <Words text={p.title} />
                      </h2>
                      <p className="pst-short" data-after>
                        <span className="pst-label">In short</span>
                        {p.short}
                      </p>
                    </div>
                    <div
                      className={cn(
                        'pst-show',
                        scene.scene === 'strike' && 'pst-show--words',
                      )}
                    >
                      <div className="pst-cap" aria-hidden="true">
                        {count}
                        <p className="pst-cap__t">{p.title}</p>
                        <p className="pst-cap__s">{p.short}</p>
                      </div>
                      <figure className="pst-scene">
                        <figcaption className="pst-vh">{scene.alt}</figcaption>
                        <div
                          className="pst-board"
                          data-scene={scene.scene}
                          data-n={two(i + 1)}
                        >
                          {scene.scene === 'strike' ? (
                            <ul
                              className="pst-strike"
                              style={{
                                fontSize: `calc(var(--u) * ${Math.min(62, Math.floor(430 / (p.strike!.length * 1.16)))})`,
                              }}
                            >
                              {p.strike!.map((w) => (
                                <li key={w}>
                                  <s>{w}</s>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {scene.scene === 'angle' ? (
                            <p className="pst-angle" aria-hidden="true">
                              ANGLE
                            </p>
                          ) : null}
                        </div>
                      </figure>
                    </div>
                  </div>
                </div>

                <div className="pst-read" data-slide>
                  {p.body ? <p className="pst-body">{p.body}</p> : null}
                  <div className="pst-lists">
                    {p.looksLike.length ? (
                      <div className="pst-list pst-list--yes">
                        <h3 className="pst-label">Looks like</h3>
                        <ul>
                          {p.looksLike.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {p.notThis?.length ? (
                      <div className="pst-list pst-list--no">
                        <h3 className="pst-label">Not this</h3>
                        <ul>
                          {p.notThis.map((l) => (
                            <li key={l}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="pst-ask" data-slide>
                  <div className="pst-ask__card">
                    <h3 className="pst-label">Ask yourself</h3>
                    <p className="pst-ask__q">{p.ask}</p>
                    <div className="pst-ask__row">
                      <button
                        type="button"
                        className="pst-tick"
                        data-tick={p.id}
                        aria-pressed="false"
                      >
                        <span className="pst-tick__box" aria-hidden="true">
                          <svg viewBox="0 0 16 16">
                            <path d="M3.5 8.5l3 3 6-7" />
                          </svg>
                        </span>
                        I do this
                      </button>
                      <a
                        className="pst-btn"
                        href={`${base}/principles/poster/${p.id}`}
                        download={`${p.id}.png`}
                        data-poster={p.title}
                      >
                        Share as a poster
                      </a>
                    </div>
                  </div>
                </div>
              </section>
            );
          })}

          {/* ------------------------------- the closing ------------------------------- */}
          {doc.closing ? (
            <section
              className="pst-ch pst-end"
              id="story-go"
              data-ch="Go build"
            >
              <div className="pst-sheet" data-slide>
                <p className="pst-big pst-big--l" data-words="view">
                  <Words text={doc.closing} />
                </p>
                <p className="pst-tally" data-tally={total} hidden />
                <div className="pst-actions">
                  <a
                    className="pst-btn pst-btn--ink"
                    href={pdfHref(data.company, 'principles')}
                  >
                    Download PDF
                  </a>
                  <Link className="pst-btn" href={base}>
                    All policies
                  </Link>
                  <button
                    type="button"
                    className="pst-btn pst-only-stories"
                    data-page
                  >
                    Read as a page
                  </button>
                </div>
              </div>
            </section>
          ) : null}
        </main>

        {/* What Stories mode adds: the progress bar and its buttons. */}
        <div className="pst-chrome">
          <div className="pst-bars" aria-hidden="true">
            {chapters.map((c) => (
              <i key={c.id}>
                <b />
              </i>
            ))}
          </div>
          <button type="button" className="pst-chrome__page" data-page>
            Read as a page
          </button>
          <button
            type="button"
            className="pst-chrome__nav pst-chrome__nav--prev"
            data-prev
            aria-label="Back"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3L5 8l5 5" />
            </svg>
          </button>
          <button
            type="button"
            className="pst-chrome__nav pst-chrome__nav--next"
            data-next
            aria-label="Next"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M6 3l5 5-5 5" />
            </svg>
          </button>
          <p className="pst-vh" aria-live="polite" data-live />
        </div>

        <StoryLife />
      </div>
    </PoliciesShell>
  );
};
