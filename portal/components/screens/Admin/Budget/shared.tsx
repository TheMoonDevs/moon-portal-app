'use client';

import type { BudgetView, CategoryView } from '@/lib/budget/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { NativeSelect } from '../shared/AdminUI';

/*
 * Colours for the Budget's charts (checked with the dataviz palette
 * validator against the admin surface, both modes): blue for what was
 * spent, orange for what is still to pay. Text never wears them; a swatch
 * beside the words carries the meaning.
 */
export const SPENT_FILL = 'fill-[#338ced] auto-light:fill-[#257de0]';
export const DUE_FILL = 'fill-[#e76624] auto-light:fill-[#f47230]';
export const SPENT_BG = 'bg-[#338ced] auto-light:bg-[#257de0]';
export const DUE_BG = 'bg-[#e76624] auto-light:bg-[#f47230]';

/** The plan's mark: a neutral tick, so it never reads as a third series. */
export const PLAN_STROKE = 'stroke-neutral-200 auto-light:stroke-neutral-700';
export const PLAN_BG = 'bg-neutral-200 auto-light:bg-neutral-700';

export const Swatch = ({ tone }: { tone: 'spent' | 'due' | 'plan' }) =>
  tone === 'plan' ? (
    <span
      aria-hidden
      className={cn('inline-block h-0.5 w-3 shrink-0 rounded-full', PLAN_BG)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'inline-block size-2.5 shrink-0 rounded-sm',
        tone === 'spent' ? SPENT_BG : DUE_BG,
      )}
    />
  );

export const Legend = ({ planned }: { planned?: boolean }) => (
  <div className="flex items-center gap-4 text-xs text-neutral-400">
    <span className="flex items-center gap-1.5">
      <Swatch tone="spent" />
      Spent
    </span>
    <span className="flex items-center gap-1.5">
      <Swatch tone="due" />
      Still to pay
    </span>
    {planned && (
      <span className="flex items-center gap-1.5">
        <Swatch tone="plan" />
        Planned
      </span>
    )}
  </div>
);

/** The plan's months added over every category, or null with no plan. */
export const plannedMonths = (data: BudgetView) =>
  data.plan?.lines.length
    ? data.plan.lines.reduce(
        (sum, l) => sum.map((n, i) => n + (l.months[i] ?? 0)),
        Array.from({ length: 12 }, () => 0),
      )
    : null;

/** What the screen shows, sent with each change so the answer matches it. */
export const viewOf = (data: BudgetView) => ({
  period: data.range.period,
  at: data.range.from,
});

export const BILL_ACCEPT =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';

const typeOf = (f: File) => {
  if (f.type) return f.type;
  const ext = f.name.split('.').pop()?.toLowerCase();
  return ext === 'heic' || ext === 'heif' ? `image/${ext}` : '';
};

export interface UploadedBill {
  key: string;
  name: string;
  type: string;
  size: number;
}

/** Uploads a bill straight to private storage and says where it went. */
export async function uploadBill(
  companyId: string,
  file: File,
): Promise<UploadedBill> {
  const type = typeOf(file);
  const up = await PortalSdk.postData('/api/budget/upload', {
    companyId,
    fileName: file.name,
    fileType: type,
    size: file.size,
  });
  const put = await fetch(up.data.url, {
    method: 'PUT',
    headers: up.data.headers,
    body: file,
  });
  if (!put.ok) throw new Error('The bill did not upload. Try again.');
  return { key: up.data.key, name: file.name, type, size: file.size };
}

/** Category name with its parent: "Software and tools › Design". */
export function categoryName(
  categories: CategoryView[],
  id: string | null | undefined,
) {
  const c = categories.find((x) => x.id === id);
  if (!c) return 'No category';
  const parent = c.parentId
    ? categories.find((x) => x.id === c.parentId)
    : null;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

/** A category picker: top-level ones, each with its sub-categories under it. */
export const CategorySelect = ({
  categories,
  value,
  onChange,
  keep,
}: {
  categories: CategoryView[];
  value: string;
  onChange: (id: string) => void;
  /** An archived category still shown because the item is in it. */
  keep?: string | null;
}) => {
  const live = categories.filter((c) => !c.archived || c.id === keep);
  const tops = live.filter((c) => !c.parentId);
  return (
    <NativeSelect value={value} onChange={(e) => onChange(e.target.value)}>
      {!value && <option value="">Pick a category</option>}
      {tops.map((top) => {
        const subs = live.filter((c) => c.parentId === top.id);
        return subs.length ? (
          <optgroup key={top.id} label={top.name}>
            <option value={top.id}>{top.name}</option>
            {subs.map((s) => (
              <option key={s.id} value={s.id}>
                {`${top.name} › ${s.name}`}
              </option>
            ))}
          </optgroup>
        ) : (
          <option key={top.id} value={top.id}>
            {top.name}
          </option>
        );
      })}
    </NativeSelect>
  );
};
