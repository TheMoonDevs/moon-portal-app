import { useQuery } from '@tanstack/react-query';
import { File } from 'expo-file-system';
import { FileSystemUploadType, uploadAsync } from 'expo-file-system/legacy';

import { api, withQuery } from './api';
import type { Workspace } from './types';

/*
 * Snapping a bill for the company budget, as Budget > Add an expense does on
 * the website (portal/lib/budget): the photo goes straight to storage
 * through a signed link, Claude reads it and fills in the fields, then the
 * expense is saved with the bill. Company owners only, like the Budget tab.
 */

export type BudgetCategory = {
  id: string;
  name: string;
  parentId: string | null;
  archived: boolean;
};

export type BillReading = {
  title: string | null;
  vendor: string | null;
  amount: number | null;
  currency: string | null;
  spentOn: string | null;
  categoryId: string | null;
};

export type StoredBill = { key: string; name: string; type: string; size: number };

export type BudgetCheck = {
  name: string;
  month: string;
  planned: number;
  used: number;
  left: number;
};

/** The companies the person owns, from the workspace the app already loads. */
export function useOwnedCompanies() {
  return useQuery({
    queryKey: ['workspace'],
    queryFn: () => api<Workspace>('/api/workspace'),
    select: (w) =>
      w.companies
        .filter((c) => !c.company.isPersonal && !!c.member?.roleKeys?.includes('owner'))
        .map((c) => c.company),
  });
}

/** A company's budget categories, top-level first with their sub-categories. */
export function useBudgetCategories(companyId: string | null) {
  return useQuery({
    queryKey: ['budget-categories', companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const view = await api<{ categories: BudgetCategory[]; canReadBills: boolean }>(
        withQuery('/api/budget', { companyId }),
      );
      const live = view.categories.filter((c) => !c.archived);
      const tops = live.filter((c) => !c.parentId);
      return {
        canReadBills: view.canReadBills,
        categories: tops.flatMap((t) => [t, ...live.filter((c) => c.parentId === t.id)]),
      };
    },
  });
}

/** Sends the photo to storage and answers the bill to save with the expense. */
export async function uploadBill(
  companyId: string,
  file: { uri: string; name: string; type: string },
): Promise<StoredBill> {
  const size = new File(file.uri).size;
  if (!size) throw new Error('The photo is empty.');
  const upload = await api<{ key: string; url: string; headers: Record<string, string> }>(
    '/api/budget/upload',
    { method: 'POST', body: { companyId, fileName: file.name, fileType: file.type, size } },
  );
  const put = await uploadAsync(upload.url, file.uri, {
    httpMethod: 'PUT',
    headers: upload.headers,
    uploadType: FileSystemUploadType.BINARY_CONTENT,
  });
  if (put.status < 200 || put.status >= 300)
    throw new Error(`The upload didn’t go through (${put.status}).`);
  return { key: upload.key, name: file.name, type: file.type, size };
}

export const readBill = (companyId: string, bill: StoredBill) =>
  api<BillReading | null>('/api/budget/read-bill', {
    method: 'POST',
    body: { companyId, key: bill.key, type: bill.type },
  });

export const saveExpense = (
  companyId: string,
  expense: {
    title: string;
    amount: number;
    spentOn: string;
    categoryId: string;
    vendor: string;
    bill: StoredBill | null;
    readFromBill: boolean;
  },
) =>
  api<unknown>('/api/budget/expenses', {
    method: 'POST',
    body: { companyId, ...expense, view: { period: 'month', at: expense.spentOn } },
  });

/** What is left of the category's plan that month, after this. */
export const budgetCheck = (companyId: string, categoryId: string, on: string, amount: number) =>
  api<BudgetCheck | null>(withQuery('/api/budget/check', { companyId, categoryId, on, amount }));
