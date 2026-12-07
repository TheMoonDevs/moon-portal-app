import type { NavCompany, NavProject } from '../Projects/ProjectsNav';

/** A page in the Pages sidebar: no body, just enough to list it. */
export type NavPage = {
  id: string;
  projectId: string;
  parentId: string | null;
  title: string;
  emoji: string | null;
  restricted?: boolean;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
};

export type PagesNavData = {
  companies: NavCompany[];
  projects: NavProject[];
  pages: NavPage[];
};

/** Where the Pages area is: nothing, a project's pages, or one page. */
export type PagesSelection = {
  projectId: string | null;
  pageId: string | null;
};

export const pagesHref = (projectId: string, pageId?: string | null) => {
  const q = new URLSearchParams({ project: projectId });
  if (pageId) q.set('page', pageId);
  return `/pages?${q.toString()}`;
};

/** Oldest first, so the tree keeps its order as pages are edited. */
export const oldestFirst = (a: NavPage, b: NavPage) =>
  new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime();

export const navTitle = (page: { title?: string | null }) =>
  page.title?.trim() || 'Untitled';
