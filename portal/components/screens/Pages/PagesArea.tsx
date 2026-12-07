'use client';

import type { ProjectPage as Page, User } from '@db/client';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast, Toaster } from 'sonner';

import { ThemeChoice, useAutoThemeBody } from '@/components/global/ThemeChoice';
import { cn } from '@/lib/utils';
import { projectLabelInCompany } from '@/lib/workspace/projectLabel';
import { ancestorPages, descendantIds } from '@/lib/workspace/projectPages';
import { limitingParent } from '@/lib/workspace/sharing';
import { APP_ROUTES } from '@/utils/constants/appInfo';
import { useUser } from '@/utils/hooks/useUser';
import { useWorkspace } from '@/utils/hooks/useWorkspace';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { ConfirmDialog, EmptyState, Icon, Spin } from '../Admin/shared/AdminUI';
import { CompanyMark, errorText } from '../Admin/Workspace/shared';
import { useResolvedTheme } from '../Meet/useResolvedTheme';
import { MovePageDialog } from '../Project/MovePageDialog';
import { PageDoc, SaveBadge, type SaveState } from '../Project/PageDoc';
import { PagesGallery, PagesInside } from '../Project/sections/PagesSection';
import { ShareButton, ShareDialog } from '../Project/ShareDialog';
import { ago, byCreation, pageTitle } from '../Project/types';
import { type PagesChange, useProjectPages } from '../Project/useProjectPages';
import type { NavProject } from '../Projects/ProjectsNav';
import { PagesTree } from './PagesTree';
import {
  type NavPage,
  navTitle,
  pagesHref,
  type PagesNavData,
  type PagesSelection,
} from './types';

/* -------------------------------------------------------------------------- */
/*                      Sidebar data: small, cached, instant                  */
/* -------------------------------------------------------------------------- */

const STORAGE_KEY = 'portal:pages-nav:v1';
let cached: PagesNavData | null = null;

const readStored = (): PagesNavData | null => {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PagesNavData) : null;
  } catch {
    return null;
  }
};

const store = (data: PagesNavData) => {
  cached = data;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable */
  }
};

const usePagesNav = () => {
  const [data, setData] = useState<PagesNavData | null>(cached);

  const refresh = useCallback(() => {
    PortalSdk.getData('/api/pages/nav', null)
      .then((res) => {
        const next: PagesNavData | null = res?.data ?? null;
        if (!next) return;
        store(next);
        setData(next);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (!cached) {
      const stored = readStored();
      if (stored) setData(stored);
    }
    refresh();
  }, [refresh]);

  /** Keeps the tree in step with edits made on the right. */
  const apply = useCallback((change: PagesChange) => {
    setData((d) => {
      if (!d) return d;
      let pages: NavPage[];
      if (change.kind === 'removed') {
        const gone = new Set(change.ids);
        pages = d.pages.filter((p) => !gone.has(p.id));
      } else {
        const page = change.page;
        const row: NavPage = {
          id: page.id,
          projectId: page.projectId,
          parentId: page.parentId ?? null,
          title: page.title ?? '',
          emoji: page.emoji ?? null,
          restricted: !!page.sharing?.restricted,
          createdAt: page.createdAt,
          updatedAt: page.updatedAt,
        };
        pages = d.pages.some((p) => p.id === page.id)
          ? d.pages.map((p) => (p.id === page.id ? { ...p, ...row } : p))
          : [...d.pages, row];
      }
      const next = { ...d, pages };
      store(next);
      return next;
    });
  }, []);

  return { data, refresh, apply };
};

/* -------------------------------------------------------------------------- */
/*                         Home: the latest pages                             */
/* -------------------------------------------------------------------------- */

const RecentPages = ({
  data,
  label,
  onOpen,
}: {
  data: PagesNavData | null;
  label: (p: NavProject) => string;
  onOpen: (projectId: string, pageId: string) => void;
}) => {
  const projects = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p])),
    [data],
  );
  const recent = useMemo(
    () =>
      [...(data?.pages ?? [])]
        .filter((p) => projects.has(p.projectId))
        .sort(
          (a, b) =>
            new Date(b.updatedAt ?? 0).getTime() -
            new Date(a.updatedAt ?? 0).getTime(),
        )
        .slice(0, 18),
    [data, projects],
  );
  const projectCount = new Set((data?.pages ?? []).map((p) => p.projectId))
    .size;
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10 md:py-12">
      <div className="mb-6 flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/[0.05] text-[22px] text-neutral-300 auto-light:bg-black/[0.05] auto-light:text-neutral-700">
          <Icon name="menu_book" />
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white auto-light:text-neutral-950">
            Pages
          </h1>
          <p className="mt-0.5 text-sm text-neutral-500">
            {data
              ? `${data.pages.length} ${data.pages.length === 1 ? 'page' : 'pages'} across ${projectCount} ${projectCount === 1 ? 'project' : 'projects'}. Pick one on the left, or carry on where you left off.`
              : 'Loading your pages…'}
          </p>
        </div>
      </div>
      <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-neutral-500">
        Recently edited
      </h2>
      {!data ? (
        <div className="flex justify-center py-16">
          <Spin className="size-5" />
        </div>
      ) : recent.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-white/10 px-6 py-12 text-center text-sm text-neutral-500 auto-light:border-black/[0.125]">
          No pages written yet. Open a project on the left and add one.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {recent.map((page, i) => {
            const project = projects.get(page.projectId)!;
            return (
              <motion.button
                key={page.id}
                type="button"
                onClick={() => onOpen(page.projectId, page.id)}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 9) * 0.03 }}
                whileHover={{ y: -2 }}
                className="flex min-h-[132px] flex-col gap-2 rounded-3xl border border-white/[0.07] bg-white/[0.02] p-5 text-left transition-colors hover:border-white/15 hover:bg-white/[0.04] auto-light:border-black/[0.088] auto-light:bg-black/[0.02] auto-light:hover:border-black/[0.188] auto-light:hover:bg-black/[0.04]"
              >
                <span className="text-2xl leading-none">
                  {page.emoji || '📄'}
                </span>
                <span className="line-clamp-2 flex-1 text-base font-semibold text-white auto-light:text-neutral-950">
                  {navTitle(page)}
                </span>
                <span className="flex min-w-0 items-center gap-2 text-[11px] text-neutral-500">
                  <span
                    className="size-2 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: project.color || '#737373' }}
                  />
                  <span className="truncate">{label(project)}</span>
                  <span className="shrink-0 text-neutral-700 auto-light:text-neutral-300">
                    ·
                  </span>
                  <span className="shrink-0">Edited {ago(page.updatedAt)}</span>
                  {page.restricted && (
                    <Icon
                      name="lock"
                      className="shrink-0 text-[12px] text-amber-200/70 auto-light:text-amber-700/70"
                    />
                  )}
                </span>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                                    Area                                    */
/* -------------------------------------------------------------------------- */

const ICON_BUTTON =
  'flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-white/[0.06] hover:text-white auto-light:hover:bg-black/[0.06] auto-light:hover:text-neutral-950';

/**
 * The Pages area: every page the person can open, as a tree on the left
 * (company, project, pages inside pages), and the open page on the right in
 * the same editor a project's Pages tab uses.
 */
export const PagesArea = () => {
  const router = useRouter();
  const params = useSearchParams();
  const { can } = useWorkspace();
  const { user: meUser } = useUser();
  useAutoThemeBody();
  const theme = useResolvedTheme();
  const { data, refresh, apply } = usePagesNav();

  const [drawer, setDrawer] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [deleting, setDeleting] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [moving, setMoving] = useState<Page | null>(null);
  const [companyUsers, setCompanyUsers] = useState<User[]>([]);

  // Where we are: ?project=<id>&page=<id>. A page link alone finds its project.
  const pageId = params?.get('page') ?? null;
  const projectId =
    params?.get('project') ??
    (pageId
      ? (data?.pages.find((p) => p.id === pageId)?.projectId ?? null)
      : null);
  const selection: PagesSelection = { projectId, pageId };

  const select = useCallback(
    (nextProject: string | null, nextPage: string | null) => {
      setSaveState('idle');
      setDrawer(false);
      router.replace(
        nextProject ? pagesHref(nextProject, nextPage) : APP_ROUTES.pages,
        { scroll: false },
      );
    },
    [router],
  );

  const {
    pages,
    creatingIn,
    savePage,
    dropPages,
    newPage,
    linksFor,
    sharePage,
    removePage,
  } = useProjectPages(projectId, {
    open: (id) => projectId && select(projectId, id),
    onCreated: (page, _parentId, stay) => {
      if (!stay) select(page.projectId, page.id);
    },
    onChange: apply,
  });

  const projects = useMemo(
    () => new Map((data?.projects ?? []).map((p) => [p.id, p])),
    [data],
  );
  const companies = useMemo(
    () => new Map((data?.companies ?? []).map((c) => [c.id, c])),
    [data],
  );
  const label = useCallback(
    (p: NavProject) =>
      projectLabelInCompany(p, companies.get(p.companyId)?.name),
    [companies],
  );
  const project = projectId ? (projects.get(projectId) ?? null) : null;
  const company = project ? (companies.get(project.companyId) ?? null) : null;
  const companyId = project?.companyId ?? null;
  const personal = !!company?.isPersonal;
  const canEdit = !!companyId && can(companyId, 'projects:edit');
  const canEditIn = useCallback(
    (id: string) => can(id, 'projects:edit'),
    [can],
  );

  useEffect(() => {
    setCompanyUsers([]);
    if (!companyId || personal) return;
    PortalSdk.getData(`/api/companies/${companyId}/members`, null)
      .then((res) =>
        setCompanyUsers(
          (res?.data?.members ?? [])
            .map((m: { user: User | null }) => m.user)
            .filter(Boolean),
        ),
      )
      .catch(() => setCompanyUsers([]));
  }, [companyId, personal]);

  /** A new page from the tree, in any project. */
  const addPage = async (inProject: string, parentId: string | null) => {
    const key = parentId ? `g:${parentId}` : `p:${inProject}`;
    if (creating) return;
    setCreating(key);
    try {
      // The open project's pages are loaded: add it there, so it shows at once.
      if (inProject === projectId) {
        await newPage(parentId);
        return;
      }
      const res = await PortalSdk.postData(`/api/projects/${inProject}/pages`, {
        kind: 'IDEA',
        title: '',
        emoji: '📄',
        parentId,
      });
      const page: Page = res?.data?.page;
      apply({ kind: 'saved', page });
      select(inProject, page.id);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setCreating(null);
    }
  };

  const all = pages?.pages ?? [];
  const page = pageId ? (all.find((p) => p.id === pageId) ?? null) : null;
  const trail = page ? ancestorPages(all, page.id) : [];
  const nestedCount = deleting ? descendantIds(all, deleting.id).size : 0;
  const loading = !!projectId && (!data || !pages);
  const missing =
    !loading && ((!!projectId && !project) || (!!pageId && !!pages && !page));

  const deletePage = async () => {
    if (!deleting || !projectId) return;
    setBusy(true);
    const gone = await removePage(deleting);
    setBusy(false);
    if (!gone) return;
    setDeleting(null);
    select(projectId, deleting.parentId ?? null);
  };

  const content = (() => {
    if (!projectId)
      return <RecentPages data={data} label={label} onOpen={select} />;
    if (loading)
      return (
        <div className="flex justify-center py-24">
          <Spin className="size-5" />
        </div>
      );
    if (missing || !project)
      return (
        <EmptyState
          icon="description"
          title="Page not found"
          description="It may have been deleted or moved, or it is not shared with you."
          action={
            <button
              type="button"
              onClick={() => select(null, null)}
              className="text-sm text-sky-300 auto-light:text-sky-700"
            >
              All pages
            </button>
          }
          className="py-24"
        />
      );
    return page ? (
      <PageDoc
        key={page.id}
        projectId={project.id}
        page={page}
        kind="IDEA"
        canEdit={canEdit}
        defaultEmoji="📄"
        titlePlaceholder="Untitled"
        bodyPlaceholder="Start writing. Press / for blocks, or /page for a page inside…"
        onSaved={savePage}
        onSaveState={setSaveState}
        links={linksFor(page.id, canEdit)}
      >
        <PagesInside
          parent={page}
          pages={[...all].sort(byCreation)}
          canEdit={canEdit}
          creating={creatingIn === page.id}
          onOpen={(id) => select(project.id, id)}
          onCreate={() => newPage(page.id)}
        />
      </PageDoc>
    ) : (
      <div className="mx-auto w-full max-w-5xl">
        <PagesGallery
          pages={all}
          canEdit={canEdit}
          creating={creatingIn === null}
          onOpen={(id) => select(project.id, id)}
          onCreate={() => newPage(null)}
        />
      </div>
    );
  })();

  const tree = (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        <PagesTree
          data={data}
          selection={selection}
          creating={creating}
          canEdit={canEditIn}
          onSelect={select}
          onNewPage={addPage}
        />
      </div>
      <div className="flex items-center gap-2 border-t border-white/[0.06] px-4 py-2.5 auto-light:border-black/[0.07]">
        <span className="flex-1 text-[11px] text-neutral-500">Theme</span>
        <ThemeChoice />
      </div>
    </div>
  );

  return (
    <>
      <div className="fixed inset-0 flex bg-neutral-950 text-neutral-100 auto-light:bg-neutral-50 auto-light:text-neutral-900 md:left-16">
        <aside className="hidden w-72 shrink-0 border-r border-white/[0.06] bg-neutral-950 auto-light:border-black/[0.075] auto-light:bg-neutral-50 md:block">
          {tree}
        </aside>
        <div className="relative min-w-0 flex-1">
          <div className="custom-scrollbar absolute inset-0 overflow-y-auto pb-[72px] md:pb-0">
            {/* Where you are, and what the open page can do */}
            <div className="sticky top-0 z-20 border-b border-white/[0.07] bg-neutral-950/90 backdrop-blur auto-light:border-black/[0.088] auto-light:bg-neutral-50/90">
              <div className="mx-auto flex h-12 w-full max-w-6xl items-center gap-1 px-2 md:px-6">
                <button
                  type="button"
                  onClick={() => setDrawer(true)}
                  aria-label="Open pages menu"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-white/[0.06] hover:text-white auto-light:text-neutral-600 auto-light:hover:bg-black/[0.06] auto-light:hover:text-neutral-950 md:hidden"
                >
                  <Icon name="menu" className="text-[20px]" />
                </button>
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto text-xs text-neutral-500">
                  <button
                    type="button"
                    onClick={() => select(null, null)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 hover:text-white auto-light:hover:text-neutral-950',
                      !project &&
                        'text-neutral-300 auto-light:text-neutral-700',
                    )}
                  >
                    <Icon name="menu_book" className="text-[15px]" />
                    Pages
                  </button>
                  {project && company && (
                    <>
                      <Icon
                        name="chevron_right"
                        className="shrink-0 text-[14px] text-neutral-700 auto-light:text-neutral-300"
                      />
                      <span className="flex shrink-0 items-center gap-1.5">
                        <CompanyMark
                          name={company.name}
                          color={company.color}
                          logo={company.logo}
                          size={16}
                        />
                        {company.name}
                      </span>
                      <Icon
                        name="chevron_right"
                        className="shrink-0 text-[14px] text-neutral-700 auto-light:text-neutral-300"
                      />
                      <button
                        type="button"
                        onClick={() => select(project.id, null)}
                        className={cn(
                          'shrink-0 hover:text-white auto-light:hover:text-neutral-950',
                          !page &&
                            'text-neutral-300 auto-light:text-neutral-700',
                        )}
                      >
                        {label(project)}
                      </button>
                    </>
                  )}
                  {project &&
                    trail.map((above) => (
                      <span
                        key={above.id}
                        className="flex shrink-0 items-center gap-1.5"
                      >
                        <Icon
                          name="chevron_right"
                          className="text-[14px] text-neutral-700 auto-light:text-neutral-300"
                        />
                        <button
                          type="button"
                          onClick={() => select(project.id, above.id)}
                          className="hover:text-white auto-light:hover:text-neutral-950"
                        >
                          {pageTitle(above)}
                        </button>
                      </span>
                    ))}
                  {page && (
                    <>
                      <Icon
                        name="chevron_right"
                        className="shrink-0 text-[14px] text-neutral-700 auto-light:text-neutral-300"
                      />
                      <span className="truncate text-neutral-300 auto-light:text-neutral-700">
                        {pageTitle(page)}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1 pl-2">
                  {page && canEdit && <SaveBadge state={saveState} />}
                  {page && !personal && (
                    <ShareButton
                      sharing={page.sharing}
                      canShare={canEdit}
                      onClick={() => setSharing(true)}
                    />
                  )}
                  {project && (
                    <Link
                      href={`${APP_ROUTES.projects}/${project.id}${
                        page ? `?view=pages&page=${page.id}` : '?view=pages'
                      }`}
                      aria-label="Open in its project"
                      title="Open in its project"
                      className={ICON_BUTTON}
                    >
                      <Icon name="folder_open" className="text-[18px]" />
                    </Link>
                  )}
                  {page && canEdit && (
                    <button
                      type="button"
                      onClick={() => setMoving(page)}
                      aria-label="Move to another project"
                      title="Move to another project"
                      className={ICON_BUTTON}
                    >
                      <Icon name="drive_file_move" className="text-[18px]" />
                    </button>
                  )}
                  {page && canEdit && (
                    <button
                      type="button"
                      onClick={() => setDeleting(page)}
                      aria-label="Delete page"
                      title="Delete page"
                      className="flex size-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-white/[0.06] hover:text-rose-300 auto-light:hover:bg-black/[0.06] auto-light:hover:text-rose-700"
                    >
                      <Icon name="delete" className="text-[18px]" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <main className="min-w-0">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${projectId ?? ''}:${pageId ?? ''}:${loading}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                >
                  {content}
                </motion.div>
              </AnimatePresence>
            </main>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {drawer && (
          <motion.div
            className="fixed inset-0 z-50 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setDrawer(false)}
              className="absolute inset-0 bg-black/60"
            />
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 420, damping: 40 }}
              className="absolute inset-y-0 left-0 w-[300px] border-r border-white/[0.06] bg-neutral-950 auto-light:border-black/[0.075] auto-light:bg-neutral-50"
            >
              {tree}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting ? pageTitle(deleting) : 'this page'}?`}
        message={
          nestedCount
            ? `It goes away for everyone on the project, with the ${nestedCount} ${
                nestedCount === 1 ? 'page' : 'pages'
              } inside it.`
            : 'It goes away for everyone on the project.'
        }
        confirmLabel="Delete page"
        loading={busy}
        onConfirm={deletePage}
      />
      {page && project && canEdit && (
        <ShareDialog
          open={sharing}
          onOpenChange={setSharing}
          itemLabel="page"
          title={pageTitle(page)}
          everyoneTitle={`Everyone who can open ${label(project)}`}
          everyoneHint="It follows the project: anyone who can open the project can open this page."
          insideNote="Pages inside this one follow it: whoever cannot open it cannot open them either."
          sharing={page.sharing}
          people={companyUsers}
          keepers={
            page.createdById
              ? [{ id: page.createdById, reason: 'Made this page' }]
              : []
          }
          meId={meUser?.id}
          limitedBy={(() => {
            const above = limitingParent(all, page.id);
            return above
              ? {
                  title: pageTitle(above),
                  emoji: above.emoji,
                  onOpen: () => {
                    setSharing(false);
                    select(project.id, above.id);
                  },
                }
              : undefined;
          })()}
          onSave={(change) => sharePage(page, change)}
        />
      )}
      {projectId && (
        <MovePageDialog
          page={moving}
          inside={moving ? descendantIds(all, moving.id).size : 0}
          projectId={projectId}
          onOpenChange={(open) => !open && setMoving(null)}
          onMoved={(ids, to) => {
            dropPages(ids);
            const movedId = moving?.id;
            setMoving(null);
            refresh();
            if (pageId && ids.includes(pageId)) select(projectId, null);
            toast.success(`Moved to ${to.name}`, {
              action: {
                label: 'Open',
                onClick: () => select(to.id, movedId ?? null),
              },
            });
          }}
        />
      )}
      <Toaster theme={theme} position="bottom-right" richColors />
    </>
  );
};
