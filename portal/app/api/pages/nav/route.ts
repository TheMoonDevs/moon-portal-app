import { db } from '@/lib/mongodb/db-client';
import { hasPermission } from '@/lib/permissions/matching';
import {
  type ProjectAccess,
  projectAccessFor,
} from '@/lib/workspace/projectAccessServer';
import {
  fail,
  getWorkspaceForUser,
  ok,
  requireUser,
} from '@/lib/workspace/server';
import { visiblePages } from '@/lib/workspace/sharing';
import type { Project, ProjectPage } from '@/models/workspace';
import { PROJECT_PAGE_KIND, PROJECT_STATUS } from '@/models/workspace';

export const dynamic = 'force-dynamic';

/**
 * Every page the caller can open, across all their companies and projects,
 * for the Pages sidebar: names, emojis, nesting and when they changed. No
 * page bodies, so it stays small. Companies and projects come the same way
 * as the projects sidebar's (/api/projects/nav), and pages follow the same
 * sharing rules as a project's Pages tab.
 */
export async function GET() {
  const { response, user } = await requireUser();
  if (response || !user)
    return response ?? fail(401, 'Authentication required.');

  const workspace = await getWorkspaceForUser(user);
  const readable = workspace.filter((w) =>
    hasPermission(w.permissions, 'projects:read'),
  );
  const companies = readable.map(({ company, permissions }) => ({
    id: company.id,
    name: company.name,
    color: company.color ?? null,
    logo: company.logo ?? null,
    ...(company.isPersonal && { isPersonal: true }),
    ...(hasPermission(permissions, 'projects:edit') && { canEdit: true }),
  }));
  if (!companies.length) return ok({ companies, projects: [], pages: [] });
  const companyIds = companies.map((c) => c.id);

  const [all, pages, access]: [Project[], ProjectPage[], ProjectAccess] =
    await Promise.all([
      db.project.findMany({
        where: {
          companyId: { in: companyIds },
          status: { notIn: [PROJECT_STATUS.ARCHIVED] },
        },
        select: {
          id: true,
          companyId: true,
          name: true,
          color: true,
          logo: true,
          parentId: true,
          isCore: true,
          status: true,
        },
        orderBy: { name: 'asc' },
      }),
      db.projectPage.findMany({
        where: {
          companyId: { in: companyIds },
          kind: PROJECT_PAGE_KIND.IDEA,
        },
        select: {
          id: true,
          companyId: true,
          projectId: true,
          parentId: true,
          title: true,
          emoji: true,
          sharing: true,
          createdById: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      projectAccessFor(user, companyIds),
    ]);
  // Only the projects they are on (and CORE), and only their pages.
  const projects = access.visible(all);

  // Sharing is worked out within each project, where pages nest.
  const { viewer } = access;
  const open = new Set(projects.map((p) => p.id));
  const byProject = new Map<string, ProjectPage[]>();
  pages.forEach((page) => {
    if (!open.has(page.projectId)) return;
    const list = byProject.get(page.projectId) ?? [];
    list.push(page);
    byProject.set(page.projectId, list);
  });
  const visible = Array.from(byProject.values()).flatMap((list) =>
    visiblePages(list, viewer),
  );

  return ok({
    companies,
    projects,
    pages: visible.map((p) => ({
      id: p.id,
      projectId: p.projectId,
      parentId: p.parentId ?? null,
      title: p.title ?? '',
      emoji: p.emoji ?? null,
      restricted: !!p.sharing?.restricted,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  });
}
