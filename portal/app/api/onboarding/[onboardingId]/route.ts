import { originOf } from '@/lib/mcp/tokens';
import { onboardingFailure } from '@/lib/onboarding/http';
import {
  decideTrial,
  endOnboarding,
  onboardingForActor,
  resendStepEmail,
  sendAgreements,
} from '@/lib/onboarding/server';
import { hireView } from '@/lib/onboarding/view';
import { getSessionUser } from '@/lib/permissions/server';
import { fail, ok } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

type Params = { params: { onboardingId: string } };

export async function GET(request: Request, { params }: Params) {
  const actor = await getSessionUser();
  if (!actor) return fail(401, 'Authentication required.');
  try {
    const onboarding = await onboardingForActor(
      actor,
      params.onboardingId,
      'hiring:read',
    );
    return ok({ hire: await hireView(onboarding, actor, originOf(request)) });
  } catch (e) {
    return onboardingFailure(e);
  }
}

/**
 * One step for a hire, by `action`:
 * - `terms`: `{ terms, send? }` saves the agreement terms and sends the
 *   documents picked for them (or keeps them until the details form is back)
 * - `decide`: `{ outcome: ACCEPTED | REJECTED, offer?, note?, notify? }`
 * - `resend`: emails the current step again
 * - `end`: `{ note?, notify? }` stops onboarding
 */
export async function PATCH(request: Request, { params }: Params) {
  const actor = await getSessionUser();
  if (!actor) return fail(401, 'Authentication required.');
  const body = await request.json().catch(() => ({}));
  try {
    const onboarding = await onboardingForActor(
      actor,
      params.onboardingId,
      'hiring:edit',
    );
    const origin = originOf(request);
    let result;
    switch (body.action) {
      case 'terms':
        result = await sendAgreements(
          actor,
          onboarding,
          body.terms ?? {},
          origin,
          {
            send: body.send !== false,
            ...(typeof body.withoutAgreements === 'boolean'
              ? { withoutAgreements: body.withoutAgreements }
              : {}),
            ...(Array.isArray(body.documents)
              ? { documents: body.documents }
              : {}),
          },
        );
        break;
      case 'decide':
        if (body.outcome !== 'ACCEPTED' && body.outcome !== 'REJECTED')
          return fail(400, 'outcome is ACCEPTED or REJECTED.');
        result = await decideTrial(
          actor,
          onboarding,
          {
            outcome: body.outcome,
            offer: body.offer ?? null,
            note: body.note ?? null,
            notify: body.notify !== false,
            daysWorked: daysWorkedOf(body.daysWorked),
          },
          origin,
        );
        break;
      case 'resend':
        result = await resendStepEmail(actor, onboarding, origin);
        break;
      case 'end':
        result = await endOnboarding(
          actor,
          onboarding,
          {
            note: body.note ?? null,
            notify: body.notify !== false,
            daysWorked: daysWorkedOf(body.daysWorked),
          },
          origin,
        );
        break;
      default:
        return fail(400, 'Unknown action.');
    }
    return ok({
      hire: await hireView(result.onboarding, actor, origin),
      emailError: result.emailError ?? null,
    });
  } catch (e) {
    return onboardingFailure(e);
  }
}

/** A days-worked override from the request, or null to count it. */
const daysWorkedOf = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
