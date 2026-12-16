import { seesAll, type SharingViewer } from './sharing';

/*
 * Who can see and open a project. A project is only for the people on it:
 *
 *   - its leads and team (leadIds / memberIds),
 *   - the leads and team of any project above it (a parent's team sees its
 *     sub-projects),
 *   - everyone in the company for its CORE project: every member is on CORE
 *     without being listed, new hires included,
 *   - portal admins and the company's owners, who see every project
 *     (the same people who see every page and plan, see ./sharing).
 *
 * Everyone else gets "Project not found", and the project, its tasks,
 * pages, goals and worklogs are left out of every list.
 *
 * Shared by the server (which enforces it) and the browser.
 */

export type ProjectAccessItem = {
  id: string;
  companyId: string;
  parentId?: string | null;
  isCore?: boolean | null;
  leadIds?: string[] | null;
  memberIds?: string[] | null;
};

/** Whether the person is listed on the project itself (lead or team). */
export const isListedOnProject = (
  project: Pick<ProjectAccessItem, 'leadIds' | 'memberIds'>,
  userId: string,
) =>
  (project.leadIds ?? []).includes(userId) ||
  (project.memberIds ?? []).includes(userId);

/**
 * Whether the viewer can see `project`. `all` holds the company's projects
 * (at least the ones above it), to find its parents.
 */
export function canSeeProject(
  project: ProjectAccessItem,
  viewer: SharingViewer,
  all: ReadonlyMap<string, ProjectAccessItem> | ProjectAccessItem[] = [],
): boolean {
  if (project.isCore) return true;
  if (seesAll(viewer, project.companyId)) return true;
  const byId =
    all instanceof Map
      ? (all as ReadonlyMap<string, ProjectAccessItem>)
      : new Map((all as ProjectAccessItem[]).map((p) => [p.id, p]));
  let at: ProjectAccessItem | undefined = project;
  for (let i = 0; at && i < 50; i++) {
    if (isListedOnProject(at, viewer.id)) return true;
    at = at.parentId ? byId.get(at.parentId) : undefined;
  }
  return false;
}

/** The projects the viewer can see, in the order given. */
export const visibleProjects = <T extends ProjectAccessItem>(
  projects: T[],
  viewer: SharingViewer,
  all: ProjectAccessItem[] = projects,
): T[] => {
  const byId = new Map(all.map((p) => [p.id, p]));
  return projects.filter((p) => canSeeProject(p, viewer, byId));
};
