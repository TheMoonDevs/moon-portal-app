'use client';

import { useEffect, useRef, useState } from 'react';

import { longMonthName, monthName } from '@/lib/budget/periods';
import { type BudgetView, shortRupees } from '@/lib/budget/types';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';

import { IconAction, Panel, PanelHeader } from '../shared/AdminUI';
import {
  DUE_FILL,
  Legend,
  PLAN_STROKE,
  plannedMonths,
  SPENT_FILL,
  Swatch,
} from './shared';

/*
 * The financial year month by month: one column per month, spent (blue)
 * with what is still to pay stacked on top (orange), and the plan as a
 * neutral tick across each column. The months of the period on screen
 * stand out; a click on a month opens that month. Hover or focus shows the
 * numbers, and the table view lists them all.
 */

const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 28, left: 52 };
const GAP = 2;

/** 0, then three or four round steps up to the top. */
function ticksFor(max: number) {
  if (max <= 0) return [0, 1000];
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.001; v += step) out.push(v);
  if (out[out.length - 1] < max) out.push(out[out.length - 1] + step);
  return out;
}

/** A column segment: square at the bottom, 4px round corners on top. */
const topRounded = (x: number, y: number, w: number, h: number, r = 4) => {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setWidth(Math.floor(entry.contentRect.width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

export const MonthChart = ({
  data,
  onPickMonth,
}: {
  data: BudgetView;
  onPickMonth: (month: string) => void;
}) => {
  const { ref, width } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const months = data.months;
  const planned = plannedMonths(data);
  const ticks = ticksFor(
    Math.max(...months.map((m) => m.spent + m.committed), ...(planned ?? [])),
  );
  const top = ticks[ticks.length - 1];
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotW / months.length;
  const barW = Math.min(24, slot * 0.56);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const thisMonth = data.today.slice(0, 7);
  const inView = (m: string) =>
    m >= data.range.from.slice(0, 7) && m <= data.range.to.slice(0, 7);
  const hovered = hover === null ? null : months[hover];

  return (
    <Panel>
      <PanelHeader
        title={`${data.fy.label}, month by month`}
        description="Click a month to open it."
        actions={
          <>
            <Legend planned={!!planned} />
            <IconAction
              icon={table ? 'bar_chart' : 'table_rows'}
              label={table ? 'Show the chart' : 'Show as a table'}
              onClick={() => setTable((t) => !t)}
            />
          </>
        }
      />
      {table ? (
        <MonthTable data={data} planned={planned} onPickMonth={onPickMonth} />
      ) : (
        <div ref={ref} className="relative px-3 pb-3 pt-2">
          {width > 0 && (
            <svg
              width={width}
              height={HEIGHT}
              role="img"
              aria-label={`Spent and still to pay each month of ${data.fy.label}`}
              className="block overflow-visible"
            >
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={y(t)}
                    y2={y(t)}
                    className={
                      t === 0
                        ? 'stroke-[#474747] auto-light:stroke-[#c2c2c2]'
                        : 'stroke-[#303030] auto-light:stroke-[#e7e7e7]'
                    }
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <text
                    x={PAD.left - 8}
                    y={y(t)}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-neutral-500 text-[11px] tabular-nums"
                  >
                    {t === 0 ? '0' : shortRupees(t)}
                  </text>
                </g>
              ))}
              {months.map((m, i) => {
                const cx = PAD.left + slot * i + slot / 2;
                const x = cx - barW / 2;
                const spentH = (m.spent / top) * plotH;
                const dueH = (m.committed / top) * plotH;
                const base = PAD.top + plotH;
                const both = spentH > 0 && dueH > 0;
                const dueY = base - spentH - (both ? GAP : 0) - dueH;
                const key = m.month.slice(0, 7);
                const faded = !inView(key);
                return (
                  <g
                    key={m.month}
                    role="button"
                    tabIndex={0}
                    aria-label={`${longMonthName(m.month)}: spent ${formatAmount(m.spent)}, still to pay ${formatAmount(m.committed)}${planned ? `, planned ${formatAmount(planned[i])}` : ''}`}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    onClick={() => onPickMonth(m.month)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPickMonth(m.month);
                      }
                    }}
                    className="cursor-pointer outline-none"
                  >
                    {/* The whole slot is the target, not just the paint. */}
                    <rect
                      x={PAD.left + slot * i}
                      y={PAD.top}
                      width={slot}
                      height={plotH + PAD.bottom}
                      className={cn(
                        'fill-transparent',
                        hover === i &&
                          'fill-white/[0.04] auto-light:fill-black/[0.04]',
                      )}
                    />
                    <g
                      className={cn(
                        'transition-opacity',
                        faded && hover !== i && 'opacity-40',
                      )}
                    >
                      {spentH > 0 && (
                        <path
                          d={
                            dueH > 0
                              ? `M${x},${base}V${base - spentH}H${x + barW}V${base}Z`
                              : topRounded(x, base - spentH, barW, spentH)
                          }
                          className={SPENT_FILL}
                        />
                      )}
                      {dueH > 0 && (
                        <path
                          d={topRounded(x, dueY, barW, dueH)}
                          className={DUE_FILL}
                        />
                      )}
                      {planned && planned[i] > 0 && (
                        <>
                          {/* A ring of the surface keeps the tick clear of the column. */}
                          <line
                            x1={x - 5}
                            x2={x + barW + 5}
                            y1={y(planned[i])}
                            y2={y(planned[i])}
                            strokeWidth={6}
                            strokeLinecap="round"
                            className="stroke-[#141414] auto-light:stroke-white"
                          />
                          <line
                            x1={x - 4}
                            x2={x + barW + 4}
                            y1={y(planned[i])}
                            y2={y(planned[i])}
                            strokeWidth={2}
                            strokeLinecap="round"
                            className={PLAN_STROKE}
                          />
                        </>
                      )}
                    </g>
                    <text
                      x={cx}
                      y={HEIGHT - 8}
                      textAnchor="middle"
                      className={cn(
                        'text-[11px]',
                        key === thisMonth
                          ? 'fill-neutral-200 font-semibold auto-light:fill-neutral-800'
                          : 'fill-neutral-500',
                      )}
                    >
                      {monthName(m.month)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
          {hovered && hover !== null && (
            <div
              className="pointer-events-none absolute z-10 w-[200px] rounded-lg border border-white/10 bg-neutral-950/95 px-3 py-2 text-xs shadow-xl auto-light:border-black/10 auto-light:bg-white"
              style={{
                // Beside the column, never over it: right of it, or left
                // when there is no room.
                left: (() => {
                  const cx = 12 + PAD.left + slot * hover + slot / 2;
                  const right = cx + barW / 2 + 10;
                  return right + 200 <= width ? right : cx - barW / 2 - 210;
                })(),
                top: 8,
              }}
            >
              <p className="mb-1.5 font-medium text-neutral-300 auto-light:text-neutral-700">
                {longMonthName(hovered.month)}
                {hovered.month.slice(0, 7) === thisMonth && ' · this month'}
              </p>
              <TipRow tone="spent" label="Spent" value={hovered.spent} />
              <TipRow
                tone="due"
                label="Still to pay"
                value={hovered.committed}
              />
              {planned && (
                <TipRow tone="plan" label="Planned" value={planned[hover]} />
              )}
            </div>
          )}
        </div>
      )}
    </Panel>
  );
};

const TipRow = ({
  tone,
  label,
  value,
}: {
  tone: 'spent' | 'due' | 'plan';
  label: string;
  value: number;
}) => (
  <p className="flex items-center justify-between gap-4 py-0.5">
    <span className="flex items-center gap-1.5 text-neutral-500">
      <span
        aria-hidden
        className={cn(
          'h-0.5 w-3 rounded-full',
          tone === 'spent'
            ? 'bg-[#338ced] auto-light:bg-[#257de0]'
            : tone === 'due'
              ? 'bg-[#e76624] auto-light:bg-[#f47230]'
              : 'bg-neutral-200 auto-light:bg-neutral-700',
        )}
      />
      {label}
    </span>
    <span className="font-semibold tabular-nums text-neutral-100 auto-light:text-neutral-900">
      {formatAmount(value)}
    </span>
  </p>
);

const MonthTable = ({
  data,
  planned,
  onPickMonth,
}: {
  data: BudgetView;
  planned: number[] | null;
  onPickMonth: (month: string) => void;
}) => {
  const total = data.months.reduce(
    (s, m) => ({
      spent: s.spent + m.spent,
      committed: s.committed + m.committed,
    }),
    { spent: 0, committed: 0 },
  );
  return (
    <div className="overflow-x-auto px-2 pb-2">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-neutral-500">
            <th className="px-3 py-2 font-medium">Month</th>
            <th className="px-3 py-2 text-right font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Swatch tone="spent" />
                Spent
              </span>
            </th>
            <th className="px-3 py-2 text-right font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Swatch tone="due" />
                Still to pay
              </span>
            </th>
            <th className="px-3 py-2 text-right font-medium">Together</th>
            {planned && (
              <th className="px-3 py-2 text-right font-medium">
                <span className="inline-flex items-center gap-1.5">
                  <Swatch tone="plan" />
                  Planned
                </span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
          {data.months.map((m, i) => (
            <tr
              key={m.month}
              onClick={() => onPickMonth(m.month)}
              className="cursor-pointer text-neutral-300 hover:bg-white/[0.03] auto-light:text-neutral-700 auto-light:hover:bg-black/[0.03]"
            >
              <td className="px-3 py-2">{longMonthName(m.month)}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {m.spent ? formatAmount(m.spent) : '–'}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {m.committed ? formatAmount(m.committed) : '–'}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {m.spent + m.committed
                  ? formatAmount(m.spent + m.committed)
                  : '–'}
              </td>
              {planned && (
                <td className="px-3 py-2 text-right tabular-nums">
                  {planned[i] ? formatAmount(planned[i]) : '–'}
                </td>
              )}
            </tr>
          ))}
          <tr className="font-semibold text-neutral-100 auto-light:text-neutral-900">
            <td className="px-3 py-2">{data.fy.label}</td>
            <td className="px-3 py-2 text-right tabular-nums">
              {formatAmount(total.spent)}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {formatAmount(total.committed)}
            </td>
            <td className="px-3 py-2 text-right tabular-nums">
              {formatAmount(total.spent + total.committed)}
            </td>
            {planned && (
              <td className="px-3 py-2 text-right tabular-nums">
                {formatAmount(planned.reduce((s, n) => s + n, 0))}
              </td>
            )}
          </tr>
        </tbody>
      </table>
    </div>
  );
};
