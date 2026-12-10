import { HOLIDAYS_PAGE, icsHref, pdfHref } from '@/lib/policies/info';
import type { PoliciesPageData } from '@/lib/policies/server';
import { cn } from '@/lib/utils';

import { HolidaysList } from './HolidaysList';
import { LeaveTryIt } from './LeaveTryIt';
import { PoliciesHub } from './PoliciesHub';
import { PoliciesShell } from './PoliciesShell';
import { PolicyActions } from './PolicyActions';
import { card, h2, muted } from './ui';

/**
 * /policies/holidays and /policies/<company>/holidays: the days off for
 * everyone, and a month planner for the leave rule. Both come from the
 * company's leave policy, so hiding that policy hides this page too.
 */
export const HolidaysPage = ({ data }: { data: PoliciesPageData }) => {
  const shown = data.policies.leave;
  if (shown.hidden) return <PoliciesHub data={data} />;
  const { holidays } = shown.content;
  return (
    <PoliciesShell
      data={data}
      current="holidays"
      title={HOLIDAYS_PAGE.title}
      sub="Holidays are not cut from pay. The list can change during the year; this page always shows the latest."
      actions={
        <PolicyActions
          title="Holidays"
          extra={[
            {
              label: 'Add to my calendar',
              icon: 'calendar_add_on',
              href: icsHref(data.company),
            },
            {
              label: 'Leave policy PDF',
              icon: 'download',
              href: pdfHref(data.company, 'leave'),
            },
          ]}
        />
      }
    >
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section
          id="holidays"
          className={cn(card, 'scroll-mt-6 p-5 md:p-6')}
          aria-labelledby="holidays-title"
        >
          <h2 id="holidays-title" className={h2}>
            Days off for everyone
          </h2>
          <p className={cn('mb-4 mt-1 text-[13px]', muted)}>
            The next one is marked; past ones are faded.
          </p>
          <HolidaysList holidays={holidays} />
        </section>
        <section
          id="plan"
          className={cn(card, 'scroll-mt-6 p-5 md:p-6')}
          aria-labelledby="plan-title"
        >
          <h2 id="plan-title" className={h2}>
            Plan a month
          </h2>
          <p className={cn('mb-4 mt-1 text-[13px]', muted)}>
            Tap the weekdays you would take off (tap again for a half day) and
            the weekend days you would work. Only a calculator: nothing is
            saved.
          </p>
          <LeaveTryIt holidays={holidays} />
        </section>
      </div>
    </PoliciesShell>
  );
};
