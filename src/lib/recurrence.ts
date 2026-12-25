import { addDays, addMonths, addWeeks, format, isAfter, parseISO } from 'date-fns';
import type { RecurrenceRule } from '@/types/domain';
import { todayDateString } from '@/lib/utils';

export function getNextOccurrenceDate(baseDate: string | null, rule: RecurrenceRule): string | null {
  if (!rule || rule.frequency === 'none') return null;

  const interval = Math.max(1, Math.floor(rule.interval || 1));
  const start = baseDate ? parseISO(baseDate) : parseISO(todayDateString());
  if (Number.isNaN(start.getTime())) return null;

  let next: Date;
  switch (rule.frequency) {
    case 'daily':
      next = addDays(start, interval);
      break;
    case 'weekly':
      next = addWeeks(start, interval);
      break;
    case 'monthly':
      next = addMonths(start, interval);
      break;
    default:
      return null;
  }

  if (rule.endDate) {
    const end = parseISO(rule.endDate);
    if (!Number.isNaN(end.getTime()) && isAfter(next, end)) return null;
  }

  return format(next, 'yyyy-MM-dd');
}

export function formatRecurrenceLabel(rule: RecurrenceRule): string {
  if (!rule || rule.frequency === 'none') return '';
  const interval = Math.max(1, rule.interval || 1);
  if (interval === 1) {
    return rule.frequency === 'daily' ? 'Daily' : rule.frequency === 'weekly' ? 'Weekly' : 'Monthly';
  }
  const unit = rule.frequency === 'daily' ? 'days' : rule.frequency === 'weekly' ? 'weeks' : 'months';
  return `Every ${interval} ${unit}`;
}
