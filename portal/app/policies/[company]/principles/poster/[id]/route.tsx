import { principlePoster } from '@/lib/policies/poster';

export const dynamic = 'force-dynamic';

/** A company's own wording of one principle, as a poster. */
export function GET(
  _req: Request,
  { params }: { params: { company: string; id: string } },
) {
  return principlePoster(params.company, params.id);
}
