import { holidaysIcs } from '@/lib/policies/ics';
import { DEFAULT_SCOPE } from '@/lib/policies/info';
import { companyBySlug, loadPolicies } from '@/lib/policies/store';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/** The holidays as a calendar file, for anyone (Add to my calendar). */
export async function GET(
  _request: Request,
  { params }: { params: { company: string } },
) {
  const company =
    params.company === DEFAULT_SCOPE
      ? null
      : await companyBySlug(params.company);
  if (params.company !== DEFAULT_SCOPE && !company)
    return fail(404, 'Company not found.');
  const { leave } = await loadPolicies(company?.id ?? null);
  if (leave.hidden) return fail(404, 'No holidays here.');
  return new Response(
    holidaysIcs(leave.content.holidays, company?.slug ?? DEFAULT_SCOPE),
    {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'attachment; filename="holidays.ics"',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
}
