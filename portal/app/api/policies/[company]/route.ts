import { NextResponse } from 'next/server';

import { getSessionUser } from '@/lib/permissions/server';
import { DEFAULT_LEAVE } from '@/lib/policies/leave';
import { DEFAULT_PRINCIPLES } from '@/lib/policies/principles';
import {
  canEditPolicies,
  companyBySlug,
  isPolicyKind,
  loadPolicies,
  PolicyError,
  resetPolicy,
  savePolicy,
} from '@/lib/policies/store';
import { fail } from '@/lib/workspace/server';

export const dynamic = 'force-dynamic';

/*
 * A company's policies, for its admins (and portal admins) to edit:
 *   GET     its policies as shown, and the defaults (to compare or reset)
 *   PUT     { kind, content?, hidden? }  save its own copy / hide or show
 *   DELETE  ?kind=leave                  back to the default wording
 */

async function editorOf(slug: string) {
  const user = await getSessionUser();
  if (!user) return { response: fail(401, 'Authentication required.') };
  const company = await companyBySlug(slug);
  if (!company) return { response: fail(404, 'Company not found.') };
  if (!(await canEditPolicies(user, company.id)))
    return {
      response: fail(403, 'Only the company’s admins can edit its policies.'),
    };
  return {
    response: null,
    company,
    by: { id: user.id, name: user.name || user.username || 'An admin' },
  };
}

export async function GET(
  _request: Request,
  { params }: { params: { company: string } },
) {
  const editor = await editorOf(params.company);
  if (editor.response) return editor.response;
  return NextResponse.json({
    company: editor.company,
    policies: await loadPolicies(editor.company.id),
    defaults: { leave: DEFAULT_LEAVE, principles: DEFAULT_PRINCIPLES },
  });
}

export async function PUT(
  request: Request,
  { params }: { params: { company: string } },
) {
  const editor = await editorOf(params.company);
  if (editor.response) return editor.response;
  const body = (await request.json().catch(() => null)) as {
    kind?: unknown;
    content?: unknown;
    hidden?: unknown;
  } | null;
  if (!body || !isPolicyKind(body.kind)) return fail(400, 'Which policy?');
  try {
    await savePolicy({
      companyId: editor.company.id,
      kind: body.kind,
      content: body.content,
      hidden: typeof body.hidden === 'boolean' ? body.hidden : undefined,
      by: editor.by,
    });
  } catch (e) {
    if (e instanceof PolicyError) return fail(e.status, e.message);
    console.error('Policies', e);
    return fail(500, 'Could not save the policy.');
  }
  return NextResponse.json({
    policies: await loadPolicies(editor.company.id),
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: { company: string } },
) {
  const editor = await editorOf(params.company);
  if (editor.response) return editor.response;
  const kind = new URL(request.url).searchParams.get('kind');
  if (!isPolicyKind(kind)) return fail(400, 'Which policy?');
  await resetPolicy({ companyId: editor.company.id, kind, by: editor.by });
  return NextResponse.json({
    policies: await loadPolicies(editor.company.id),
  });
}
