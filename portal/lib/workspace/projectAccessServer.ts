import { db } from '@/lib/mongodb/db-client';
import type { CompanyMember } from '@/models/workspace';
import { MEMBER_STATUS } from '@/models/workspace';

import { canSeeProject, type ProjectAccessItem } from './projectAccess';
import type { SharingViewer } from './sharing';
import { sharingViewer } from './sharingServer';

/*
 * Server side of ./projectAccess: which projects of the companies someone
 * belongs to they may see. Load it once per request and use it to filter
 * lists (`visible`), to leave hidden projects' tasks and points out of
 * queries (`hiddenIds`) and to check one project (`canSee`).
 */

const ACCESS_SELECT = {
  id: true,
  companyId: true,
  parentId: true,
  isCore: true,
  leadIds: true,
  memberIds: true,
} as const;

export interface ProjectAccess {
  viewer: SharingViewer;
  /** Whether they can see the project (an id, or a project). */
  canSee: (project: string | { id: string } | null | undefined) => boolean;
  /**
   * The list without the projects they cannot see. A project they see under
   * one they cannot is moved to the top (its parentId cleared), so trees
   * built from the list still show it.
   */
  visible: <T extends { id: string }>(projects: T[]) => T[];
  /**
   * Projects in their companies they cannot see: leave them out of task,
   * point and page queries with `projectId: { notIn: hiddenIds }`.
   */
  hiddenIds: string[];
  /** The ids they can see, in one company or in all of theirs. */
  visibleIds: (companyId?: string) => string[];
}

export async function projectAccessFor(
  user: { id: string; isAdmin?: boolean | null },
  companyIds?: string[],
): Promise<ProjectAccess> {
  const viewer = await sharingViewer(user);
  let ids = companyIds;
  if (!ids) {
    const memberships: Pick<CompanyMember, 'companyId'>[] =
      await db.companyMember.findMany({
        where: { userId: user.id, status: MEMBER_STATUS.ACTIVE },
        select: { companyId: true },
      });
    ids = memberships.map((m) => m.companyId);
  }
  const projects: ProjectAccessItem[] = ids.length
    ? await db.project.findMany({
        where: { companyId: { in: Array.from(new Set(ids)) } },
        select: ACCESS_SELECT,
      })
    : [];
  return projectAccessFrom(viewer, projects);
}

export function projectAccessFrom(
  viewer: SharingViewer,
  projects: ProjectAccessItem[],
): ProjectAccess {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const seen = new Set(
    projects.filter((p) => canSeeProject(p, viewer, byId)).map((p) => p.id),
  );
  const canSee: ProjectAccess['canSee'] = (project) => {
    const id = typeof project === 'string' ? project : project?.id;
    return !!id && seen.has(id);
  };
  return {
    viewer,
    canSee,
    visible: (list) =>
      list
        .filter((p) => seen.has(p.id))
        .map((p) => {
          const parentId = (p as { parentId?: string | null }).parentId;
          return parentId && !seen.has(parentId) ? { ...p, parentId: null } : p;
        }),
    hiddenIds: projects.filter((p) => !seen.has(p.id)).map((p) => p.id),
    visibleIds: (companyId) =>
      projects
        .filter(
          (p) => seen.has(p.id) && (!companyId || p.companyId === companyId),
        )
        .map((p) => p.id),
  };
}

/** Whether the person can see one project (loads its company's projects). */
export async function canSeeProjectById(
  user: { id: string; isAdmin?: boolean | null },
  project: ProjectAccessItem,
): Promise<boolean> {
  if (project.isCore) return true;
  const viewer = await sharingViewer(user);
  if (project.parentId == null) return canSeeProject(project, viewer);
  const all: ProjectAccessItem[] = await db.project.findMany({
    where: { companyId: project.companyId },
    select: ACCESS_SELECT,
  });
  return canSeeProject(project, viewer, all);
}
