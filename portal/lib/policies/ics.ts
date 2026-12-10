import type { Holiday } from './leave';

/**
 * Holidays as an iCalendar file: all-day events that Google, Apple and
 * Outlook calendars import. Each holiday keeps the same UID, so importing
 * the file again updates rather than duplicates.
 */
export function holidaysIcs(holidays: Holiday[], scope: string) {
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`);
  const compact = (day: string) => day.replace(/-/g, '');
  const next = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1))
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, '');
  };
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const events = [...holidays]
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((h) => [
      'BEGIN:VEVENT',
      `UID:${compact(h.date)}-${h.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}@${scope}.policies`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(h.date)}`,
      `DTEND;VALUE=DATE:${next(h.date)}`,
      `SUMMARY:${esc(h.optional ? `${h.name} (optional holiday)` : `${h.name} (holiday)`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT',
    ]);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Portal//Holidays//EN',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Holidays',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
