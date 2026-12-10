import { DEFAULT_SCOPE } from '@/lib/policies/info';
import { principlePoster } from '@/lib/policies/poster';

export const dynamic = 'force-dynamic';

/** /policies/principles/poster/<principle id>: one principle as a poster. */
export function GET(_req: Request, { params }: { params: { id: string } }) {
  return principlePoster(DEFAULT_SCOPE, params.id);
}
