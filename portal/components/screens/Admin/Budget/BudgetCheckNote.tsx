'use client';

import { useEffect, useState } from 'react';

import { longMonthName } from '@/lib/budget/periods';
import type { BudgetCheck } from '@/lib/budget/types';
import { formatAmount } from '@/lib/payments/types';
import { cn } from '@/lib/utils';
import { PortalSdk } from '@/utils/services/PortalSdk';

import { Icon } from '../shared/AdminUI';

/*
 * One line under an amount, for owners: what is left of the category's
 * plan for that month after this (Subhakar's plan, #45). Shows nothing for
 * people who can't see the budget, or when the year has no plan for it.
 *   params  the check's query without companyId and amount, e.g.
 *           "kind=claim" or "categoryId=…&on=2026-12-05&except=…"
 */
export const BudgetCheckNote = ({
  companyId,
  params,
  amount,
  className,
}: {
  companyId: string;
  params: string | null;
  amount: number;
  className?: string;
}) => {
  const [check, setCheck] = useState<BudgetCheck | null>(null);

  useEffect(() => {
    if (!params || !(amount > 0)) {
      setCheck(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      PortalSdk.getData(
        `/api/budget/check?companyId=${companyId}&amount=${amount}&${params}`,
        null,
      )
        .then((res) => live && setCheck(res?.data ?? null))
        // Not an owner, or no budget: say nothing.
        .catch(() => live && setCheck(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [companyId, params, amount]);

  if (!check || !check.planned) return null;
  const month = longMonthName(check.month);
  const over = check.left < 0;
  return (
    <p
      className={cn(
        'flex items-start gap-1.5 text-xs',
        over
          ? 'text-amber-300 auto-light:text-amber-700'
          : 'text-neutral-400 auto-light:text-neutral-600',
        className,
      )}
    >
      <Icon name={over ? 'warning' : 'savings'} className="mt-px text-[15px]" />
      <span>
        {over
          ? `This puts ${check.name} ${formatAmount(-check.left)} over its plan for ${month} (${formatAmount(check.planned)} planned).`
          : `${check.name}: ${formatAmount(check.left)} left of ${formatAmount(check.planned)} planned for ${month}, after this.`}
        {over && check.rule === 'ask' && ' Only an owner can approve it.'}
      </span>
    </p>
  );
};
