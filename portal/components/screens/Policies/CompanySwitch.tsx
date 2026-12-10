'use client';

import { useRouter } from 'next/navigation';

/**
 * For signed-in people: which of their companies' policies to read. Only
 * they see it (their own companies), so the pages stay free of names.
 */
export const CompanySwitch = ({
  companies,
  current,
  page,
}: {
  companies: { slug: string; name: string }[];
  current: string | null;
  page: string;
}) => {
  const router = useRouter();
  return (
    <label className="relative flex items-center">
      <span className="sr-only">Company</span>
      <select
        value={current ?? ''}
        onChange={(e) => {
          const slug = e.target.value;
          const base = slug ? `/policies/${slug}` : '/policies';
          router.push(page ? `${base}/${page}` : base);
        }}
        className="h-9 max-w-48 appearance-none truncate rounded-full bg-transparent pl-4 pr-8 text-[13px] font-medium text-neutral-300 ring-1 ring-inset ring-white/10 transition-colors hover:bg-white/[0.06] auto-light:text-neutral-700 auto-light:ring-black/10 auto-light:hover:bg-black/[0.04] [&>option]:text-neutral-900"
      >
        {current ? null : <option value="">Default policies</option>}
        {companies.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
      <span className="material-symbols-outlined pointer-events-none absolute right-2.5 text-[16px] text-neutral-500">
        expand_more
      </span>
    </label>
  );
};
