import { DEFAULT_SCOPE } from '@/lib/policies/info';
import { leavePdf, principlesPdf } from '@/lib/policies/pdf';
import {
  companyBySlug,
  isPolicyKind,
  loadPolicies,
} from '@/lib/policies/store';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/**
 * One policy as a PDF, for anyone: `/api/policies/default/leave` or
 * `/api/policies/<company slug>/principles`. `?download=1` saves it.
 */
export async function GET(
  request: Request,
  { params }: { params: { company: string; kind: string } },
) {
  if (!isPolicyKind(params.kind)) return fail(404, 'No such policy.');
  const company =
    params.company === DEFAULT_SCOPE
      ? null
      : await companyBySlug(params.company);
  if (params.company !== DEFAULT_SCOPE && !company)
    return fail(404, 'Company not found.');
  const policies = await loadPolicies(company?.id ?? null);
  const shown = policies[params.kind];
  if (shown.hidden) return fail(404, 'No such policy.');
  const bytes =
    params.kind === 'leave'
      ? await leavePdf(policies.leave.content, shown.updated)
      : await principlesPdf(policies.principles.content, shown.updated);
  const name =
    params.kind === 'leave' ? 'Holiday and leave policy' : 'Core principles';
  const download = new URL(request.url).searchParams.get('download') === '1';
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name}.pdf"`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
