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
        className="max-w-44 appearance-none truncate rounded-full border border-black/10 bg-transparent py-1.5 pl-3 pr-7 text-[13px] font-semibold hover:bg-black/[.05] dark:border-white/15 dark:hover:bg-white/[.07]"
      >
        {current ? null : <option value="">Default policies</option>}
        {companies.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
      <span className="material-symbols-outlined pointer-events-none absolute right-2 text-[16px] opacity-60">
        expand_more
      </span>
    </label>
  );
};
