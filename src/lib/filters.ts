import { endOfWeek, format, isWithinInterval, parseISO, startOfWeek } from 'date-fns';
import type { AppSettings, CalendarBucket, DateFilter, Tag, Task, TaskPriority } from '@/types/domain';
import { todayDateString } from '@/lib/utils';

export const DEFAULT_CALENDAR_COLOR = '#3b82f6';

export const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export function getTaskDurationMinutes(task: Task, settings: AppSettings): number {
  if (task.durationMinutes && task.durationMinutes > 0) return task.durationMinutes;
  return settings.sizeDurations[task.size] ?? 30;
}

export function dateKeyFromDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function isTaskOverdue(task: Task, todayStr: string = todayDateString()): boolean {
  return Boolean(task.date && task.date < todayStr && !task.completed);
}

export function matchesDateFilter(
  task: Task,
  filter: DateFilter,
  startOfWeekDay: 0 | 1,
  referenceDate: Date = new Date()
): boolean {
  if (filter === 'all') return true;
  if (!task.date) return false;
  const todayStr =
    referenceDate.toDateString() === new Date().toDateString()
      ? todayDateString()
      : dateKeyFromDate(referenceDate);

  if (filter === 'today') {
    return task.date === todayStr;
  }

  try {
    const taskDate = parseISO(task.date);
    const start = startOfWeek(referenceDate, { weekStartsOn: startOfWeekDay });
    const end = endOfWeek(referenceDate, { weekStartsOn: startOfWeekDay });
    return isWithinInterval(taskDate, { start, end });
  } catch {
    return false;
  }
}

export interface FilterOptions {
  dateFilter: DateFilter;
  searchQuery: string;
  showCompleted: boolean;
  selectedCalendarId: string | null;
  selectedTagId: string | null;
  startOfWeekDay: 0 | 1;
  referenceDate?: Date;
  includeOverdue?: boolean;
}

export function filterTasks(tasks: Task[], options: FilterOptions): Task[] {
  const q = options.searchQuery.trim().toLowerCase();
  const ref = options.referenceDate ?? new Date();
  const todayStr =
    ref.toDateString() === new Date().toDateString() ? todayDateString() : dateKeyFromDate(ref);

  return tasks.filter((task) => {
    if (task.deletedAt || task.archivedAt) return false;
    if (!options.showCompleted && task.completed) return false;
    const matchesDate =
      (options.includeOverdue && isTaskOverdue(task, todayStr)) ||
      matchesDateFilter(task, options.dateFilter, options.startOfWeekDay, ref);
    if (!matchesDate) return false;
    if (options.selectedCalendarId && !task.calendarIds.includes(options.selectedCalendarId)) {
      return false;
    }
    if (options.selectedTagId && !task.tagIds.includes(options.selectedTagId)) {
      return false;
    }
    if (q) {
      const inTitle = task.title.toLowerCase().includes(q);
      const inDesc = task.description.toLowerCase().includes(q);
      const inSubtasks = task.subtasks.some((s) => s.title.toLowerCase().includes(q));
      if (!inTitle && !inDesc && !inSubtasks) return false;
    }
    return true;
  });
}

export interface SortOptions {
  prioritizeOverdue?: boolean;
  todayStr?: string;
  tieBreak?: 'createdAt' | 'title';
}

export function sortTasks(tasks: Task[], options: SortOptions = {}): Task[] {
  const prioritizeOverdue = options.prioritizeOverdue ?? false;
  const todayStr = options.todayStr ?? todayDateString();
  const tieBreak = options.tieBreak ?? 'createdAt';

  return [...tasks].sort((a, b) => {
    // Incomplete tasks first
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    // Optionally bubble overdue incomplete tasks above upcoming ones
    if (prioritizeOverdue) {
      const aOverdue = isTaskOverdue(a, todayStr);
      const bOverdue = isTaskOverdue(b, todayStr);
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
    }
    // Higher priority first
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    // Dated tasks before undated
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
    if (prioritizeOverdue) {
      if (a.time && !b.time) return -1;
      if (!a.time && b.time) return 1;
    }
    return tieBreak === 'title'
      ? a.title.localeCompare(b.title)
      : b.createdAt.localeCompare(a.createdAt);
  });
}

export function resolveByIds<T extends { id: string }>(ids: string[], source: T[] | Map<string, T>): T[] {
  if (source instanceof Map) {
    return ids.map((id) => source.get(id)).filter((item): item is T => Boolean(item));
  }
  const map = new Map(source.map((item) => [item.id, item]));
  return ids.map((id) => map.get(id)).filter((item): item is T => Boolean(item));
}

export function resolveTaskCalendars(
  task: Pick<Task, 'calendarIds'>,
  calendars: CalendarBucket[] | Map<string, CalendarBucket>
): CalendarBucket[] {
  return resolveByIds(task.calendarIds, calendars);
}

export function resolveTaskTags(
  task: Pick<Task, 'tagIds'>,
  tags: Tag[] | Map<string, Tag>
): Tag[] {
  return resolveByIds(task.tagIds, tags);
}

export function getPrimaryCalendarColor(
  task: Pick<Task, 'calendarIds'>,
  calendars: CalendarBucket[] | Map<string, CalendarBucket>,
  fallback: string = DEFAULT_CALENDAR_COLOR
): string {
  return resolveTaskCalendars(task, calendars)[0]?.color ?? fallback;
}

export function formatBucketSummary<T extends { name: string }>(
  items: T[],
  emptyLabel: string | null = null
): string | null {
  if (items.length === 0) return emptyLabel;
  return items.length > 1 ? `${items[0].name} +${items.length - 1}` : items[0].name;
}

export interface TaskBucketCounts {
  totalCount: number;
  remainingCount: number;
  completedCount: number;
}

export function countTaskBucket(tasks: Task[]): TaskBucketCounts {
  const completedCount = tasks.filter((t) => t.completed).length;
  return {
    totalCount: tasks.length,
    remainingCount: tasks.length - completedCount,
    completedCount,
  };
}
