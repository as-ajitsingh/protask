import { endOfWeek, isWithinInterval, parseISO, startOfWeek } from 'date-fns';
import type { AppSettings, DateFilter, Task, TaskPriority } from '@/types/domain';
import { todayDateString } from '@/lib/utils';

const PRIORITY_RANK: Record<TaskPriority, number> = {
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
      : `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(
          referenceDate.getDate()
        ).padStart(2, '0')}`;

  if (filter === 'today') {
    return task.date === todayStr;
  }

  // 'week'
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
}

export function filterTasks(tasks: Task[], options: FilterOptions): Task[] {
  const q = options.searchQuery.trim().toLowerCase();
  return tasks.filter((task) => {
    if (task.deletedAt || task.archivedAt) return false;
    if (!options.showCompleted && task.completed) return false;
    if (!matchesDateFilter(task, options.dateFilter, options.startOfWeekDay, options.referenceDate)) {
      return false;
    }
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

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    // Incomplete tasks first
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    // Higher priority first
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    // Dated tasks before undated
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
    // Stable creation order
    return b.createdAt.localeCompare(a.createdAt);
  });
}
