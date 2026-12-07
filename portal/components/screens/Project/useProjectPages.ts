'use client';

import type { ProjectPage as Page } from '@db/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { PortalSdk } from '@/utils/services/PortalSdk';

import { errorText } from '../Admin/Workspace/shared';
import type { DocLinks } from './DocEditor';
import type { ShareChange } from './ShareDialog';
import { type PagesData, pageTitle } from './types';

/** What changed in a project's pages, for a list kept somewhere else. */
export type PagesChange =
  | { kind: 'saved'; page: Page }
  | { kind: 'removed'; ids: string[] };

/**
 * A project's pages, and what can be done to them: save, add (inside another
 * page or at the top), share and delete. Used by a project's Pages tab and
 * by the Pages area, so both behave the same way.
 */
export const useProjectPages = (
  projectId: string | null,
  {
    open,
    onCreated,
    onChange,
  }: {
    /** Opens a page, from a link in the editor. */
    open: (id: string) => void;
    /** A page was made; `stay` when it should not be opened. */
    onCreated?: (page: Page, parentId: string | null, stay: boolean) => void;
    onChange?: (change: PagesChange) => void;
  },
) => {
  const [pages, setPages] = useState<PagesData | null>(null);
  /** The parent a new page is being made in: null at the top level. */
  const [creatingIn, setCreatingIn] = useState<string | null | undefined>();
  const handlers = useRef({ open, onCreated, onChange });
  handlers.current = { open, onCreated, onChange };

  useEffect(() => {
    setPages(null);
    if (!projectId) return;
    let live = true;
    PortalSdk.getData(`/api/projects/${projectId}/pages`, null)
      .then((res) => {
        if (!live) return;
        setPages({
          objective: res?.data?.objective ?? null,
          pages: res?.data?.pages ?? [],
        });
      })
      .catch(() => live && setPages({ objective: null, pages: [] }));
    return () => {
      live = false;
    };
  }, [projectId]);

  const savePage = useCallback((page: Page) => {
    setPages((p) => {
      if (!p) return p;
      if (page.kind === 'OBJECTIVE') return { ...p, objective: page };
      const exists = p.pages.some((i) => i.id === page.id);
      return {
        ...p,
        pages: exists
          ? p.pages.map((i) => (i.id === page.id ? { ...i, ...page } : i))
          : [page, ...p.pages],
      };
    });
    if (page.kind !== 'OBJECTIVE')
      handlers.current.onChange?.({ kind: 'saved', page });
  }, []);

  /** Takes pages out of the list (deleted, or moved to another project). */
  const dropPages = useCallback((ids: string[]) => {
    const gone = new Set(ids);
    setPages(
      (p) => p && { ...p, pages: p.pages.filter((i) => !gone.has(i.id)) },
    );
    handlers.current.onChange?.({ kind: 'removed', ids });
  }, []);

  /**
   * Makes a page in `parentId` (the top level when null), or with `stay`,
   * only returns it (the "/page" command links it first).
   */
  const newPage = async (
    parentId: string | null,
    { stay = false }: { stay?: boolean } = {},
  ): Promise<Page | null> => {
    if (!projectId) return null;
    setCreatingIn(parentId);
    try {
      const res = await PortalSdk.postData(`/api/projects/${projectId}/pages`, {
        kind: 'IDEA',
        title: '',
        emoji: '📄',
        parentId,
      });
      const page: Page = res?.data?.page;
      savePage(page);
      handlers.current.onCreated?.(page, parentId, stay);
      return page;
    } catch (err) {
      toast.error(errorText(err));
      return null;
    } finally {
      setCreatingIn(undefined);
    }
  };

  /** What a page's editor can link to, and "/page" to make one inside it. */
  const linksFor = (parentId: string | null, canMake: boolean): DocLinks => ({
    pages: (pages?.pages ?? []).map((p) => ({
      id: p.id,
      title: pageTitle(p),
      emoji: p.emoji,
    })),
    currentId: parentId,
    open: (id) => handlers.current.open(id),
    create: canMake
      ? async () => {
          const made = await newPage(parentId, { stay: true });
          return made
            ? { id: made.id, title: pageTitle(made), emoji: made.emoji }
            : null;
        }
      : undefined,
  });

  /** Sets who can open a page (and the pages inside it). */
  const sharePage = async (target: Page, change: ShareChange) => {
    if (!projectId) return false;
    try {
      const res = await PortalSdk.putData(
        `/api/projects/${projectId}/pages/${target.id}/sharing`,
        change,
      );
      const saved: Page | undefined = res?.data?.page;
      if (saved) savePage(saved);
      toast.success(
        change.restricted
          ? 'Only the people you picked can open it now'
          : 'Everyone on the project can open it',
      );
      return true;
    } catch (err) {
      toast.error(errorText(err, 'Could not change who can open it.'));
      return false;
    }
  };

  /** Deletes a page and the pages inside it. True when it went. */
  const removePage = async (target: Page) => {
    if (!projectId) return false;
    try {
      const res = await PortalSdk.deleteData(
        `/api/projects/${projectId}/pages/${target.id}`,
        {},
      );
      dropPages(res?.data?.deleted ?? [target.id]);
      toast.success('Page deleted');
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    }
  };

  return {
    pages,
    creatingIn,
    savePage,
    dropPages,
    newPage,
    linksFor,
    sharePage,
    removePage,
  };
};
