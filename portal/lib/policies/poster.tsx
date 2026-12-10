import { ImageResponse } from 'next/og';

import { NOTO_SANS_BOLD, NOTO_SANS_REGULAR } from '@/lib/agreements/pdfFonts';

import { DEFAULT_SCOPE } from './info';
import { PALETTE, rgba, spectrum } from './principlesPalette';
import { companyBySlug, loadPolicies } from './store';

/*
 * One principle as a picture to share: 1080 by 1350, the story's night
 * ground and spectrum, the principle's number, title, short line and
 * question. `cover` is the page's own picture (the title and the dreams),
 * used when the page is linked somewhere. Like the page, a poster carries no
 * company name and no logo; a company's poster shows that company's words.
 */

const W = 1080;
const H = 1350;
const C = PALETTE;
const SPECTRUM = spectrum(C);
const two = (n: number) => String(n).padStart(2, '0');
/** A title's size on the poster, from how long it is. */
const titleSize = (text: string) =>
  text.length <= 16
    ? 168
    : text.length <= 30
      ? 132
      : text.length <= 42
        ? 108
        : 92;

export async function principlePoster(scope: string, id: string) {
  const company = scope === DEFAULT_SCOPE ? null : await companyBySlug(scope);
  if (scope !== DEFAULT_SCOPE && !company)
    return new Response('Not found', { status: 404 });
  const shown = (await loadPolicies(company?.id ?? null)).principles;
  const doc = shown.content;
  const at = doc.principles.findIndex((p) => p.id === id);
  if (shown.hidden || (at < 0 && id !== 'cover'))
    return new Response('Not found', { status: 404 });
  const p = doc.principles[at];
  const title = p ? p.title : doc.intro.title;

  return new ImageResponse(
    (
      <div
        style={{
          width: W,
          height: H,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '84px 80px 80px',
          backgroundColor: C.ground,
          backgroundImage: `radial-gradient(circle at 50% 0%, ${C.sky.top} 0%, ${rgba(C.ground, 0)} 46%), radial-gradient(circle at 50% 112%, ${rgba(C.sky.sun2, 0.55)} 0%, ${rgba(C.sky.sun3, 0.32)} 24%, ${rgba(C.ground, 0)} 48%)`,
          color: C.text,
          fontFamily: 'Noto Sans',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 30,
            color: C.text3,
          }}
        >
          <span>Core principles</span>
          {p ? (
            <span style={{ display: 'flex' }}>
              <span style={{ color: C.accent }}>{two(at + 1)}</span>
              <span style={{ marginLeft: 10 }}>
                / {two(doc.principles.length)}
              </span>
            </span>
          ) : null}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              fontSize: titleSize(title),
              fontWeight: 700,
              lineHeight: 0.98,
              letterSpacing: '-0.04em',
            }}
          >
            {title}
          </div>
          <div
            style={{
              width: 220,
              height: 10,
              marginTop: 44,
              borderRadius: 10,
              backgroundImage: SPECTRUM,
            }}
          />
          {p ? (
            <div
              style={{
                marginTop: 44,
                fontSize: 46,
                fontWeight: 700,
                lineHeight: 1.2,
                letterSpacing: '-0.015em',
                color: C.text2,
              }}
            >
              {p.short}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                marginTop: 44,
                fontSize: 44,
                fontWeight: 700,
                lineHeight: 1.22,
                letterSpacing: '-0.015em',
                color: C.text2,
              }}
            >
              {doc.intro.dreams.slice(0, 4).map((d) => (
                <span key={d} style={{ marginBottom: 14 }}>
                  {d}
                </span>
              ))}
            </div>
          )}
        </div>

        {p ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              padding: '36px 40px 40px',
              borderRadius: 32,
              border: `2px solid ${rgba(C.rule, 0.24)}`,
              backgroundColor: rgba(C.panel, 0.72),
            }}
          >
            <span style={{ fontSize: 28, color: C.label }}>Ask yourself</span>
            <span
              style={{
                marginTop: 14,
                fontSize: 50,
                fontWeight: 700,
                lineHeight: 1.12,
                letterSpacing: '-0.02em',
              }}
            >
              {p.ask}
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', fontSize: 30, color: C.text }}>
            {doc.principles.length} principles for how we work
          </div>
        )}
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        {
          name: 'Noto Sans',
          data: Buffer.from(NOTO_SANS_REGULAR, 'base64'),
          weight: 400,
        },
        {
          name: 'Noto Sans',
          data: Buffer.from(NOTO_SANS_BOLD, 'base64'),
          weight: 700,
        },
      ],
      headers: {
        'Cache-Control': company
          ? 'private, max-age=300'
          : 'public, max-age=3600, stale-while-revalidate=86400',
      },
    },
  );
}
