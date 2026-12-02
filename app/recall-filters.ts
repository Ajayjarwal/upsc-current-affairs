import type { Article } from './model';

export type RecallDates = 'all' | 'today' | 'yesterday' | 'month' | 'custom';

export function matchingRecallEntries(
  entries: Article[], subjects: string[], dates: RecallDates, date: string,
  issueMonth: string, from: string, to: string,
): Article[] {
  return entries.filter(entry => {
    if (subjects.length && !entry.subjects.some(subject => subjects.includes(subject))) return false;
    if (dates === 'all') return true;
    if (dates === 'month') return !!issueMonth && entry.newsDate.slice(0,7) === issueMonth;
    if (dates === 'today' || dates === 'yesterday') return entry.newsDate === date;
    if (!from || !to || from > to) return false;
    if (entry.newsDate.length === 7) {
      // A month-only issue matches a range only when it covers the whole issue month.
      const [year, month] = entry.newsDate.split('-').map(Number);
      const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
      return from <= entry.newsDate+'-01' && to >= entry.newsDate+'-'+lastDay;
    }
    return entry.newsDate >= from && entry.newsDate <= to;
  });
}
