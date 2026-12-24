import type {
  AppSettings,
  CalendarBucket,
  RecurrenceFrequency,
  Subtask,
  Task,
  TaskPriority,
  TaskSize,
} from '@/types/domain';
import type { NewTaskInput } from '@/db/repository';
import { todayDateString, uid } from '@/lib/utils';

export interface TaskDraft {
  title: string;
  description: string;
  calendarIds: string[];
  tagIds: string[];
  projectId: string | null;
  date: string | null;
  time: string | null;
  size: TaskSize;
  durationOverride: string;
  priority: TaskPriority;
  subtasks: Subtask[];
  recurrenceFreq: RecurrenceFrequency;
  recurrenceInterval: number;
  recurrenceEndDate: string;
}

export function toggleDraftId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export function defaultCalendarIds(settings: AppSettings, calendars: CalendarBucket[]): string[] {
  if (settings.defaultCalendarId && calendars.some((c) => c.id === settings.defaultCalendarId)) {
    return [settings.defaultCalendarId];
  }
  return calendars[0] ? [calendars[0].id] : [];
}

export function createEmptyTaskDraft(
  settings: AppSettings,
  calendars: CalendarBucket[],
  initial?: { date?: string | null; time?: string | null; projectId?: string | null }
): TaskDraft {
  return {
    title: '',
    description: '',
    calendarIds: defaultCalendarIds(settings, calendars),
    tagIds: [],
    projectId: initial?.projectId ?? null,
    date: initial?.date !== undefined ? initial.date : todayDateString(),
    time: initial?.time ?? null,
    size: 'M',
    durationOverride: '',
    priority: 'none',
    subtasks: [],
    recurrenceFreq: 'none',
    recurrenceInterval: 1,
    recurrenceEndDate: '',
  };
}

export function createTaskDraftFromTask(task: Task): TaskDraft {
  return {
    title: task.title,
    description: task.description,
    calendarIds: task.calendarIds,
    tagIds: task.tagIds,
    projectId: task.projectId ?? null,
    date: task.date,
    time: task.time,
    size: task.size,
    durationOverride: task.durationMinutes ? String(task.durationMinutes) : '',
    priority: task.priority,
    subtasks: task.subtasks ?? [],
    recurrenceFreq: task.recurrence?.frequency ?? 'none',
    recurrenceInterval: task.recurrence?.interval ?? 1,
    recurrenceEndDate: task.recurrence?.endDate ?? '',
  };
}

export function appendSubtask(subtasks: Subtask[], rawTitle: string): Subtask[] {
  const trimmed = rawTitle.trim();
  if (!trimmed) return subtasks;
  return [...subtasks, { id: uid(), title: trimmed, completed: false }];
}

export function normalizeTaskDraft(draft: TaskDraft): NewTaskInput | null {
  const title = draft.title.trim();
  if (!title) return null;

  const trimmedOverride = draft.durationOverride.trim();
  const durationMinutes = trimmedOverride ? Math.max(5, Number(trimmedOverride) || 0) : null;
  const interval = Math.max(1, Math.floor(draft.recurrenceInterval || 1));

  return {
    title,
    description: draft.description.trim(),
    calendarIds: draft.calendarIds,
    tagIds: draft.tagIds,
    projectId: draft.projectId ?? null,
    date: draft.date || null,
    time: draft.time || null,
    size: draft.size,
    durationMinutes,
    priority: draft.priority,
    subtasks: draft.subtasks,
    recurrence: {
      frequency: draft.recurrenceFreq,
      interval,
      endDate: draft.recurrenceFreq === 'none' ? null : draft.recurrenceEndDate || null,
    },
  };
}
