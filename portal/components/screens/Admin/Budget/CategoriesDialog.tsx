'use client';

import { useState } from 'react';
import { toast } from 'sonner';

import type { BudgetView, CategoryView } from '@/lib/budget/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import {
  AdminButton,
  AdminModal,
  Icon,
  IconAction,
  Pill,
  TextInput,
} from '../shared/AdminUI';
import { errorText } from '../Workspace/shared';
import { viewOf } from './shared';

/*
 * The company's categories: rename, reorder, add sub-categories (one level
 * deep) and archive. People and Reimbursements are filled from Payments,
 * so they can be renamed but not archived. Archiving keeps what is in a
 * category on the budget.
 */
export const CategoriesDialog = ({
  data,
  onClose,
  onChanged,
}: {
  data: BudgetView;
  onClose: () => void;
  onChanged: (next: BudgetView) => void;
}) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null); // parent id, or '' for top
  const [newName, setNewName] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const cats = data.categories;
  const tops = cats.filter((c) => !c.parentId && (showArchived || !c.archived));
  const archivedCount = cats.filter((c) => c.archived).length;

  const change = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await PortalSdk.postData('/api/budget/categories', {
        companyId: data.companyId,
        view: viewOf(data),
        ...body,
      });
      onChanged(res?.data);
      return true;
    } catch (err) {
      toast.error(errorText(err));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const add = async () => {
    if (!newName.trim() || adding === null) return;
    const ok = await change('add', {
      action: 'add',
      name: newName,
      parentId: adding || null,
    });
    if (ok) {
      setNewName('');
      setAdding(null);
    }
  };

  const addRow = (parentId: string) => (
    <div className={cn('flex items-center gap-2 py-2', parentId && 'pl-8')}>
      <TextInput
        autoFocus
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add();
          if (e.key === 'Escape') setAdding(null);
        }}
        placeholder={parentId ? 'Sub-category name' : 'Category name'}
        className="h-9"
      />
      <AdminButton
        size="sm"
        tone="primary"
        loading={busy === 'add'}
        disabled={!newName.trim()}
        onClick={add}
      >
        Add
      </AdminButton>
      <IconAction icon="close" label="Cancel" onClick={() => setAdding(null)} />
    </div>
  );

  return (
    <AdminModal
      open
      onOpenChange={(open) => !open && onClose()}
      size="md"
      icon="category"
      title="Categories"
      description="Where each rupee goes. Sub-categories add up into their category."
      footer={
        <>
          {archivedCount > 0 && (
            <AdminButton
              tone="ghost"
              size="sm"
              className="mr-auto"
              icon={showArchived ? 'visibility_off' : 'inventory_2'}
              onClick={() => setShowArchived((s) => !s)}
            >
              {showArchived
                ? 'Hide archived'
                : `Show archived (${archivedCount})`}
            </AdminButton>
          )}
          <AdminButton tone="primary" size="sm" onClick={onClose}>
            Done
          </AdminButton>
        </>
      }
    >
      <div className="flex flex-col divide-y divide-white/[0.05] auto-light:divide-black/[0.06]">
        {tops.map((top, i) => {
          const subs = cats.filter(
            (c) => c.parentId === top.id && (showArchived || !c.archived),
          );
          return (
            <div key={top.id} className="py-1">
              <CategoryRow
                cat={top}
                busy={busy}
                first={i === 0}
                last={i === tops.length - 1}
                onChange={change}
                onAddSub={() => {
                  setAdding(top.id);
                  setNewName('');
                }}
              />
              {subs.map((sub, j) => (
                <CategoryRow
                  key={sub.id}
                  cat={sub}
                  busy={busy}
                  first={j === 0}
                  last={j === subs.length - 1}
                  onChange={change}
                />
              ))}
              {adding === top.id && addRow(top.id)}
            </div>
          );
        })}
        {adding === '' ? (
          addRow('')
        ) : (
          <div className="pt-3">
            <AdminButton
              size="sm"
              icon="add"
              onClick={() => {
                setAdding('');
                setNewName('');
              }}
            >
              Add a category
            </AdminButton>
          </div>
        )}
      </div>
    </AdminModal>
  );
};

const CategoryRow = ({
  cat,
  busy,
  first,
  last,
  onChange,
  onAddSub,
}: {
  cat: CategoryView;
  busy: string | null;
  first: boolean;
  last: boolean;
  onChange: (key: string, body: Record<string, unknown>) => Promise<boolean>;
  onAddSub?: () => void;
}) => {
  const [name, setName] = useState(cat.name);
  const rename = () => {
    if (name.trim() && name.trim() !== cat.name)
      onChange(`rename-${cat.id}`, {
        action: 'rename',
        id: cat.id,
        name,
      }).then((ok) => !ok && setName(cat.name));
    else setName(cat.name);
  };
  return (
    <div
      className={cn(
        'group flex items-center gap-1.5 py-1',
        cat.parentId && 'pl-8',
        cat.archived && 'opacity-50',
      )}
    >
      {cat.parentId && (
        <Icon
          name="subdirectory_arrow_right"
          className="text-[16px] text-neutral-600"
        />
      )}
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label="Category name"
        className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm text-neutral-100 hover:border-white/10 focus:border-white/20 focus:outline-none auto-light:text-neutral-900 auto-light:hover:border-black/10"
      />
      {cat.system && cat.system !== 'other' && (
        <Pill icon="payments">From Payments</Pill>
      )}
      {cat.archived && <Pill>Archived</Pill>}
      <div className="flex items-center opacity-60 transition-opacity group-hover:opacity-100">
        <IconAction
          icon="arrow_upward"
          label="Move up"
          disabled={first || !!busy}
          onClick={() =>
            onChange(`move-${cat.id}`, {
              action: 'move',
              id: cat.id,
              direction: -1,
            })
          }
        />
        <IconAction
          icon="arrow_downward"
          label="Move down"
          disabled={last || !!busy}
          onClick={() =>
            onChange(`move-${cat.id}`, {
              action: 'move',
              id: cat.id,
              direction: 1,
            })
          }
        />
        {onAddSub &&
          !cat.archived &&
          cat.system !== 'people' &&
          cat.system !== 'claims' && (
            <IconAction
              icon="add"
              label="Add a sub-category"
              onClick={onAddSub}
            />
          )}
        {cat.archived ? (
          <IconAction
            icon="unarchive"
            label="Bring back"
            loading={busy === `archive-${cat.id}`}
            onClick={() =>
              onChange(`archive-${cat.id}`, { action: 'restore', id: cat.id })
            }
          />
        ) : (
          !cat.system && (
            <IconAction
              icon="archive"
              label="Archive"
              loading={busy === `archive-${cat.id}`}
              onClick={() =>
                onChange(`archive-${cat.id}`, {
                  action: 'archive',
                  id: cat.id,
                })
              }
            />
          )
        )}
      </div>
    </div>
  );
};
