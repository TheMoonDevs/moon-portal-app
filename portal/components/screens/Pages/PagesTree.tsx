'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { cn } from '@/lib/utils';
import { projectLabelInCompany } from '@/lib/workspace/projectLabel';
import { APP_ROUTES } from '@/utils/constants/appInfo';

import { Icon, Spin } from '../Admin/shared/AdminUI';
import { CompanyMark } from '../Admin/Workspace/shared';
import type { NavProject } from '../Projects/ProjectsNav';
import {
  copyLink,
  openInNewTab,
  type RowAction,
  RowMenu,
} from '../Projects/RowMenu';
import {
  type NavPage,
  navTitle,
  oldestFirst,
  pagesHref,
  type PagesNavData,
  type PagesSelection,
} from './types';

/* -------------------------------------------------------------------------- */
/*                     What is open, kept between visits                      */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY = 'portal:pages-tree:v1';

type TreeState = {
  /** Companies folded shut (they start open). */
  closed: string[];
  /** Projects and pages opened (they start shut). */
  open: string[];
  showEmpty?: boolean;
};

const readState = (): TreeState => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return { closed: [], open: [], ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return { closed: [], open: [] };
};

const flip = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

/* -------------------------------------------------------------------------- */
/*                                   Rows                                     */
/* -------------------------------------------------------------------------- */

const ROW =
  'group/row relative flex min-h-[30px] items-center rounded-lg transition-colors';
const ROW_IDLE = 'hover:bg-white/[0.05] auto-light:hover:bg-black/[0.05]';
const ROW_ACTIVE = 'bg-white/[0.08] auto-light:bg-black/[0.08]';

/** The little arrow that opens a row; a blank of the same size when empty. */
const Chevron = ({
  open,
  show,
  label,
  onClick,
}: {
  open: boolean;
  show: boolean;
  label: string;
  onClick: () => void;
}) =>
  show ? (
    <button
      type="button"
      aria-label={label}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="flex size-6 shrink-0 items-center justify-center rounded text-neutral-500 hover:text-white auto-light:hover:text-neutral-950"
    >
      <Icon
        name="chevron_right"
        className={cn('text-[16px] transition-transform', open && 'rotate-90')}
      />
    </button>
  ) : (
    <span className="size-6 shrink-0" />
  );

/** The "+" that shows on hover, to add a page in a project or a page. */
const AddButton = ({
  busy,
  label,
  onClick,
}: {
  busy: boolean;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    onClick={(e) => {
      e.stopPropagation();
      onClick();
    }}
    className={cn(
      'mr-1 flex size-5 shrink-0 items-center justify-center rounded text-neutral-500 hover:bg-white/[0.08] hover:text-white auto-light:hover:bg-black/[0.08] auto-light:hover:text-neutral-950',
      busy ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100',
    )}
  >
    {busy ? (
      <Spin className="size-3" />
    ) : (
      <Icon name="add" className="text-[15px]" />
    )}
  </button>
);

const Count = ({ n }: { n: number }) =>
  n > 0 ? (
    <span className="mr-1.5 shrink-0 text-[11px] tabular-nums text-neutral-600 group-hover/row:hidden auto-light:text-neutral-400">
      {n}
    </span>
  ) : null;

type Ctx = {
  pages: NavPage[];
  query: string;
  matchIds: Set<string> | null;
  open: Set<string>;
  toggle: (id: string) => void;
  selection: PagesSelection;
  creating: string | null;
  canEdit: (companyId: string) => boolean;
  onSelect: (projectId: string, pageId: string | null) => void;
  onNewPage: (projectId: string, parentId: string | null) => void;
};

const PageRow = ({
  page,
  depth,
  companyId,
  ctx,
}: {
  page: NavPage;
  depth: number;
  companyId: string;
  ctx: Ctx;
}) => {
  const router = useRouter();
  const inside = ctx.pages
    .filter((p) => p.parentId === page.id)
    .filter((p) => !ctx.matchIds || ctx.matchIds.has(p.id))
    .sort(oldestFirst);
  const expanded = !!ctx.query || ctx.open.has(page.id);
  const active = ctx.selection.pageId === page.id;
  const canEdit = ctx.canEdit(companyId);
  const href = pagesHref(page.projectId, page.id);
  const actions: RowAction[] = [
    {
      label: 'Open',
      icon: 'arrow_forward',
      onSelect: () => ctx.onSelect(page.projectId, page.id),
    },
    {
      label: 'Open in new tab',
      icon: 'open_in_new',
      onSelect: () => openInNewTab(href),
    },
    { label: 'Copy link', icon: 'link', onSelect: () => copyLink(href) },
    {
      label: 'Open in its project',
      icon: 'folder_open',
      onSelect: () =>
        router.push(
          `${APP_ROUTES.projects}/${page.projectId}?view=pages&page=${page.id}`,
        ),
    },
    'separator',
    canEdit && {
      label: 'Add a page inside',
      icon: 'note_add',
      onSelect: () => ctx.onNewPage(page.projectId, page.id),
    },
    inside.length > 0 &&
      !ctx.query && {
        label: expanded ? 'Hide pages inside' : 'Show pages inside',
        icon: expanded ? 'unfold_less' : 'unfold_more',
        onSelect: () => ctx.toggle(page.id),
      },
  ];
  return (
    <li>
      <RowMenu title={navTitle(page)} actions={actions}>
        <div
          className={cn(ROW, active ? ROW_ACTIVE : ROW_IDLE)}
          style={{ paddingLeft: depth * 14 }}
        >
          <Chevron
            open={expanded}
            show={inside.length > 0}
            label={expanded ? 'Hide pages inside' : 'Show pages inside'}
            onClick={() => ctx.toggle(page.id)}
          />
          <button
            type="button"
            onClick={() => ctx.onSelect(page.projectId, page.id)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-w-0 flex-1 items-center gap-2 py-1 pr-1 text-left text-[13px] outline-none',
              active
                ? 'font-medium text-white auto-light:text-neutral-950'
                : 'text-neutral-400 group-hover/row:text-white auto-light:text-neutral-600 auto-light:group-hover/row:text-neutral-950',
            )}
          >
            <span className="shrink-0 text-sm leading-none">
              {page.emoji || '📄'}
            </span>
            <span className="truncate">{navTitle(page)}</span>
            {page.restricted && (
              <span title="Restricted: only the people it is shared with">
                <Icon
                  name="lock"
                  className="text-[12px] text-amber-200/70 auto-light:text-amber-700/70"
                />
              </span>
            )}
          </button>
          {canEdit && (
            <AddButton
              busy={ctx.creating === `g:${page.id}`}
              label="Add a page inside"
              onClick={() => ctx.onNewPage(page.projectId, page.id)}
            />
          )}
        </div>
      </RowMenu>
      {expanded && inside.length > 0 && (
        <ul>
          {inside.map((child) => (
            <PageRow
              key={child.id}
              page={child}
              depth={depth + 1}
              companyId={companyId}
              ctx={ctx}
            />
          ))}
        </ul>
      )}
    </li>
  );
};

const ProjectRow = ({
  project,
  label,
  depth,
  subsOf,
  shown,
  ctx,
}: {
  project: NavProject;
  label: (p: NavProject) => string;
  depth: number;
  /** The sub-projects of a project that are listed. */
  subsOf: (id: string) => NavProject[];
  /** Pages of each project, as listed (search applied). */
  shown: Map<string, NavPage[]>;
  ctx: Ctx;
}) => {
  const router = useRouter();
  const subs = subsOf(project.id);
  const own = shown.get(project.id) ?? [];
  const top = own.filter((p) => !p.parentId).sort(oldestFirst);
  const total = ctx.pages.filter((p) => p.projectId === project.id).length;
  const key = `p:${project.id}`;
  const expanded = !!ctx.query || ctx.open.has(key);
  const active =
    ctx.selection.projectId === project.id && !ctx.selection.pageId;
  const canEdit = ctx.canEdit(project.companyId);
  const href = pagesHref(project.id);
  const actions: RowAction[] = [
    {
      label: 'All its pages',
      icon: 'apps',
      onSelect: () => ctx.onSelect(project.id, null),
    },
    {
      label: 'Open project',
      icon: 'folder_open',
      onSelect: () => router.push(`${APP_ROUTES.projects}/${project.id}`),
    },
    { label: 'Copy link', icon: 'link', onSelect: () => copyLink(href) },
    'separator',
    canEdit && {
      label: 'New page',
      icon: 'note_add',
      onSelect: () => ctx.onNewPage(project.id, null),
    },
    (subs.length > 0 || top.length > 0) &&
      !ctx.query && {
        label: expanded ? 'Collapse' : 'Expand',
        icon: expanded ? 'unfold_less' : 'unfold_more',
        onSelect: () => ctx.toggle(key),
      },
  ];
  return (
    <li>
      <RowMenu title={label(project)} actions={actions}>
        <div
          className={cn(ROW, active ? ROW_ACTIVE : ROW_IDLE)}
          style={{ paddingLeft: depth * 14 }}
        >
          <Chevron
            open={expanded}
            show={subs.length > 0 || top.length > 0}
            label={expanded ? 'Collapse project' : 'Expand project'}
            onClick={() => ctx.toggle(key)}
          />
          <button
            type="button"
            onClick={() => {
              ctx.onSelect(project.id, null);
              if (!expanded) ctx.toggle(key);
            }}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex min-w-0 flex-1 items-center gap-2 py-1 pr-1 text-left text-[13px] outline-none',
              active
                ? 'font-medium text-white auto-light:text-neutral-950'
                : 'text-neutral-300 group-hover/row:text-white auto-light:text-neutral-700 auto-light:group-hover/row:text-neutral-950',
            )}
          >
            <span
              className="size-2 shrink-0 rounded-[3px]"
              style={{ backgroundColor: project.color || '#737373' }}
            />
            <span className="truncate">{label(project)}</span>
          </button>
          <Count n={total} />
          {canEdit && (
            <AddButton
              busy={ctx.creating === key}
              label="New page in this project"
              onClick={() => ctx.onNewPage(project.id, null)}
            />
          )}
        </div>
      </RowMenu>
      {expanded && (subs.length > 0 || top.length > 0) && (
        <ul>
          {subs.map((sub) => (
            <ProjectRow
              key={sub.id}
              project={sub}
              label={label}
              depth={depth + 1}
              subsOf={subsOf}
              shown={shown}
              ctx={ctx}
            />
          ))}
          {top.map((page) => (
            <PageRow
              key={page.id}
              page={page}
              depth={depth + 1}
              companyId={project.companyId}
              ctx={ctx}
            />
          ))}
        </ul>
      )}
    </li>
  );
};

const TreeSkeleton = () => (
  <div className="flex flex-col gap-2 px-2 pt-3">
    {[70, 55, 62, 48, 66, 52].map((w, i) => (
      <div
        key={i}
        className="h-3 animate-pulse rounded bg-white/[0.05] auto-light:bg-black/[0.05]"
        style={{ width: `${w}%`, marginLeft: i % 3 ? 22 : 0 }}
      />
    ))}
  </div>
);

/* -------------------------------------------------------------------------- */
/*                                   Tree                                     */
/* -------------------------------------------------------------------------- */

/**
 * Every page the person can open, as a tree: company, then project (with
 * sub-projects under the project above them), then pages, with pages inside
 * pages as deep as they go. What is open is remembered, and the open page's
 * company, projects and parent pages open by themselves.
 */
export const PagesTree = ({
  data,
  selection,
  creating,
  canEdit,
  onSelect,
  onNewPage,
}: {
  data: PagesNavData | null;
  selection: PagesSelection;
  /** The row a page is being made in: `p:<project>` or `g:<page>`. */
  creating: string | null;
  canEdit: (companyId: string) => boolean;
  onSelect: (projectId: string | null, pageId: string | null) => void;
  onNewPage: (projectId: string, parentId: string | null) => void;
}) => {
  const [search, setSearch] = useState('');
  const [state, setState] = useState<TreeState>({ closed: [], open: [] });
  const [ready, setReady] = useState(false);
  const query = search.trim().toLowerCase();

  useEffect(() => {
    setState(readState());
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable */
    }
  }, [state, ready]);

  const projects = useMemo(() => data?.projects ?? [], [data]);
  const companies = useMemo(() => data?.companies ?? [], [data]);
  const pages = useMemo(() => data?.pages ?? [], [data]);
  const companyName = useMemo(
    () => new Map(companies.map((c) => [c.id, c.name])),
    [companies],
  );
  const label = useCallback(
    (p: NavProject) => projectLabelInCompany(p, companyName.get(p.companyId)),
    [companyName],
  );

  // The open page's company, projects and parent pages open by themselves,
  // once for each page opened (so they can still be folded afterwards).
  const opened = useRef<string | null>(null);
  const { projectId: selProject, pageId: selPage } = selection;
  useEffect(() => {
    const projectId = selProject;
    const pageId = selPage;
    const selKey = `${projectId}:${pageId}`;
    if (!projectId || !projects.length || opened.current === selKey) return;
    const byProject = new Map(projects.map((p) => [p.id, p]));
    const byPage = new Map(pages.map((p) => [p.id, p]));
    const project = byProject.get(projectId);
    if (!project || (pageId && !byPage.has(pageId))) return;
    opened.current = selKey;
    const want: string[] = [];
    for (
      let p: NavProject | undefined = project;
      p;
      p = p.parentId ? byProject.get(p.parentId) : undefined
    ) {
      want.push(`p:${p.id}`);
      if (want.length > projects.length) break;
    }
    for (
      let g = pageId ? byPage.get(pageId)?.parentId : null;
      g && byPage.has(g);
      g = byPage.get(g)?.parentId
    ) {
      want.push(g);
      if (want.length > projects.length + pages.length) break;
    }
    setState((s) => {
      const missing = want.filter((id) => !s.open.includes(id));
      const shut = s.closed.includes(project.companyId);
      if (!missing.length && !shut) return s;
      return {
        ...s,
        open: [...s.open, ...missing],
        closed: s.closed.filter((id) => id !== project.companyId),
      };
    });
  }, [selProject, selPage, projects, pages]);

  /** Pages that match the search, with every page above them. */
  const matchIds = useMemo(() => {
    if (!query) return null;
    const byId = new Map(pages.map((p) => [p.id, p]));
    const ids = new Set<string>();
    pages.forEach((p) => {
      if (!navTitle(p).toLowerCase().includes(query)) return;
      for (
        let g: NavPage | undefined = p;
        g && !ids.has(g.id);
        g = g.parentId ? byId.get(g.parentId) : undefined
      )
        ids.add(g.id);
    });
    return ids;
  }, [pages, query]);

  const shown = useMemo(() => {
    const map = new Map<string, NavPage[]>();
    pages.forEach((p) => {
      if (matchIds && !matchIds.has(p.id)) return;
      const list = map.get(p.projectId) ?? [];
      list.push(p);
      map.set(p.projectId, list);
    });
    return map;
  }, [pages, matchIds]);

  /** Whether a project, or one under it, has pages to list. */
  const hasPages = useMemo(() => {
    const memo = new Map<string, boolean>();
    const visit = (id: string, seen: Set<string>): boolean => {
      if (memo.has(id)) return memo.get(id)!;
      if (seen.has(id)) return false;
      seen.add(id);
      const result =
        (shown.get(id)?.length ?? 0) > 0 ||
        projects.some((p) => p.parentId === id && visit(p.id, seen));
      memo.set(id, result);
      return result;
    };
    return (id: string) => visit(id, new Set());
  }, [shown, projects]);

  const showEmpty = !!state.showEmpty && !query;
  const listed = useCallback(
    (p: NavProject) => showEmpty || hasPages(p.id),
    [showEmpty, hasPages],
  );
  const subsOf = useCallback(
    (id: string) =>
      projects
        .filter((p) => p.parentId === id && listed(p))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [projects, listed],
  );

  const tree = useMemo(() => {
    const byId = new Map(projects.map((p) => [p.id, p]));
    return companies
      .map((company) => ({
        company,
        count: pages.filter(
          (pg) => byId.get(pg.projectId)?.companyId === company.id,
        ).length,
        projects: projects
          .filter(
            (p) =>
              p.companyId === company.id &&
              (!p.parentId || !byId.has(p.parentId)) &&
              listed(p),
          )
          .sort(
            (a, b) =>
              Number(!!b.isCore) - Number(!!a.isCore) ||
              a.name.localeCompare(b.name),
          ),
      }))
      .filter((g) => g.projects.length);
  }, [companies, projects, pages, listed]);

  const open = useMemo(() => new Set(state.open), [state.open]);
  const ctx: Ctx = {
    pages,
    query,
    matchIds,
    open,
    toggle: (id) => setState((s) => ({ ...s, open: flip(s.open, id) })),
    selection,
    creating,
    canEdit,
    onSelect,
    onNewPage,
  };
  const atHome = !selection.projectId && !selection.pageId;

  return (
    <nav aria-label="Pages" className="flex h-full min-h-0 flex-col">
      <div className="px-3 pb-2 pt-6 md:pt-8">
        <button
          type="button"
          onClick={() => onSelect(null, null)}
          aria-current={atHome ? 'page' : undefined}
          className={cn(
            'mb-3 flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm font-medium transition-colors',
            atHome
              ? 'bg-white/[0.08] text-white auto-light:bg-black/[0.08] auto-light:text-neutral-950'
              : 'text-neutral-300 hover:bg-white/[0.05] hover:text-white auto-light:text-neutral-700 auto-light:hover:bg-black/[0.05] auto-light:hover:text-neutral-950',
          )}
        >
          <Icon name="menu_book" filled={atHome} className="text-[19px]" />
          <span className="flex-1">All pages</span>
          {pages.length > 0 && (
            <span className="text-[11px] font-normal tabular-nums text-neutral-500">
              {pages.length}
            </span>
          )}
        </button>
        <label className="flex h-8 items-center gap-2 rounded-lg bg-white/[0.04] px-2.5 text-neutral-500 focus-within:bg-white/[0.07] focus-within:text-neutral-300 auto-light:bg-black/[0.04] auto-light:focus-within:bg-black/[0.07] auto-light:focus-within:text-neutral-700">
          <Icon name="search" className="text-[16px]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a page"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-white outline-none placeholder:text-neutral-600 auto-light:text-neutral-950 auto-light:placeholder:text-neutral-400"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch('')}
              className="flex text-neutral-500 hover:text-white auto-light:hover:text-neutral-950"
            >
              <Icon name="close" className="text-[15px]" />
            </button>
          )}
        </label>
      </div>
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {!data ? (
          <TreeSkeleton />
        ) : (
          tree.length === 0 && (
            <p className="px-2 py-3 text-xs text-neutral-500">
              {query ? 'No page by that name.' : 'No pages written yet.'}
            </p>
          )
        )}
        {tree.map(({ company, count, projects: top }) => {
          const shut = !query && state.closed.includes(company.id);
          return (
            <div key={company.id} className="pt-3">
              <RowMenu
                title={company.name}
                actions={[
                  {
                    label: shut ? 'Show its projects' : 'Hide its projects',
                    icon: shut ? 'unfold_more' : 'unfold_less',
                    onSelect: () =>
                      setState((s) => ({
                        ...s,
                        closed: flip(s.closed, company.id),
                      })),
                  },
                  {
                    label: 'Hide other companies',
                    icon: 'filter_list',
                    onSelect: () =>
                      setState((s) => ({
                        ...s,
                        closed: companies
                          .map((c) => c.id)
                          .filter((id) => id !== company.id),
                      })),
                  },
                  state.closed.length > 0 && {
                    label: 'Show every company',
                    icon: 'select_all',
                    onSelect: () => setState((s) => ({ ...s, closed: [] })),
                  },
                ]}
              >
                <button
                  type="button"
                  aria-expanded={!shut}
                  onClick={() =>
                    setState((s) => ({
                      ...s,
                      closed: flip(s.closed, company.id),
                    }))
                  }
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs font-semibold text-neutral-300 hover:bg-white/[0.04] auto-light:text-neutral-700 auto-light:hover:bg-black/[0.04]"
                >
                  <CompanyMark
                    name={company.name}
                    color={company.color}
                    logo={company.logo}
                    size={18}
                  />
                  <span className="flex-1 truncate">{company.name}</span>
                  {company.isPersonal && (
                    <Icon
                      name="lock"
                      className="text-[13px] text-neutral-500"
                    />
                  )}
                  {count > 0 && (
                    <span className="text-[11px] font-normal tabular-nums text-neutral-600 auto-light:text-neutral-400">
                      {count}
                    </span>
                  )}
                  <Icon
                    name="expand_more"
                    className={cn(
                      'text-[16px] text-neutral-500 transition-transform',
                      shut && '-rotate-90',
                    )}
                  />
                </button>
              </RowMenu>
              {!shut && (
                <ul className="mt-0.5">
                  {top.map((p) => (
                    <ProjectRow
                      key={p.id}
                      project={p}
                      label={label}
                      depth={0}
                      subsOf={subsOf}
                      shown={shown}
                      ctx={ctx}
                    />
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        {data && !query && (
          <button
            type="button"
            onClick={() => setState((s) => ({ ...s, showEmpty: !s.showEmpty }))}
            className="mt-4 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-neutral-500 transition-colors hover:bg-white/[0.04] hover:text-neutral-200 auto-light:hover:bg-black/[0.04] auto-light:hover:text-neutral-800"
          >
            <Icon
              name={state.showEmpty ? 'visibility_off' : 'visibility'}
              className="text-[15px]"
            />
            {state.showEmpty
              ? 'Hide projects without pages'
              : 'Show projects without pages'}
          </button>
        )}
      </div>
    </nav>
  );
};
