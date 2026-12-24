import { describe, expect, it } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import { buildWidgetSnapshotPayload, resolveWidgetTheme } from '@/lib/mobile/nativeBridge';
import type { CalendarBucket, Task } from '@/types/domain';

function makeCalendar(id: string, name: string, color: string): CalendarBucket {
  return {
    id,
    name,
    color,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    deletedAt: null,
  };
}

function makeTask(overrides: Partial<Task> & { id: string; title: string }): Task {
  return {
    description: '',
    calendarIds: ['cal-office'],
    tagIds: [],
    date: '2026-12-22',
    time: null,
    size: 'M',
    durationMinutes: null,
    priority: 'none',
    subtasks: [],
    recurrence: { frequency: 'none', interval: 1, endDate: null },
    completed: false,
    completedAt: null,
    archivedAt: null,
    order: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('widget snapshot builder', () => {
  const calendars = [
    makeCalendar('cal-office', 'Office', '#3b82f6'),
    makeCalendar('cal-errands', 'Errands', '#f59e0b'),
  ];

  it('precomputes today, week, and all view buckets with overdue and date labels', () => {
    const settings = {
      ...createDefaultSettings(),
      showCompleted: true,
      widgetView: 'week' as const,
      widgetTheme: 'dark' as const,
      widgetTransparency: 'frosted' as const,
      widgetFontSize: 'large' as const,
    };
    const tasks: Task[] = [
      makeTask({ id: 'done-today', title: 'Morning standup', date: '2026-12-22', time: '09:00', completed: true }),
      makeTask({ id: 'today-later', title: 'Groceries', date: '2026-12-22', time: '17:30', calendarIds: ['cal-errands'] }),
      makeTask({
        id: 'overdue',
        title: 'Submit Q4 budget',
        date: '2026-12-21',
        priority: 'urgent',
        subtasks: [
          { id: 's1', title: 'Draft', completed: true },
          { id: 's2', title: 'Send', completed: false },
        ],
      }),
      makeTask({ id: 'this-week', title: 'Thursday demo', date: '2026-12-24', time: '14:00' }),
      makeTask({ id: 'next-month', title: 'Undated backlog', date: null }),
    ];

    const payload = buildWidgetSnapshotPayload(tasks, calendars, settings, '2026-12-22');

    expect(payload.widgetView).toBe('week');
    expect(payload.theme).toBe('dark');
    expect(payload.widgetTransparency).toBe('frosted');
    expect(payload.widgetFontSize).toBe('large');
    expect(payload.views.today.tasks.map((t) => t.id)).toEqual(['overdue', 'today-later', 'done-today']);
    expect(payload.views.week.tasks.map((t) => t.id)).toEqual([
      'overdue',
      'today-later',
      'this-week',
      'done-today',
    ]);
    expect(payload.views.all.tasks.map((t) => t.id)).toEqual([
      'overdue',
      'today-later',
      'this-week',
      'next-month',
      'done-today',
    ]);
    expect(payload.views[payload.widgetView].remainingCount).toBe(3);
    expect(payload.views.week.tasks[0]).toMatchObject({
      isOverdue: true,
      overdueLabel: 'Overdue · Dec 21',
      calendarName: 'Office',
      calendarColor: '#3b82f6',
      priorityColor: '#dc2626',
      subtasksDone: 1,
      subtasksTotal: 2,
    });
    expect(payload.views.week.tasks[2]).toMatchObject({
      dateLabel: 'Dec 24',
      time: '2:00 PM',
    });
  });

  it('hides completed tasks when showCompleted is false while keeping accurate counts', () => {
    const settings = { ...createDefaultSettings(), showCompleted: false };
    const tasks: Task[] = [
      makeTask({ id: '1', title: 'Active', date: '2026-12-22' }),
      makeTask({ id: '2', title: 'Finished', date: '2026-12-22', completed: true }),
    ];

    const payload = buildWidgetSnapshotPayload(tasks, calendars, settings, '2026-12-22');
    const active = payload.views[payload.widgetView];
    expect(active.tasks.map((t) => t.id)).toEqual(['1']);
    expect(active.remainingCount).toBe(1);
    expect(active.completedCount).toBe(1);
  });

  it('resolves match-app widget theme from app theme', () => {
    const base = createDefaultSettings();
    expect(resolveWidgetTheme({ ...base, theme: 'dark', widgetTheme: 'match-app' })).toBe('dark');
    expect(resolveWidgetTheme({ ...base, theme: 'system', widgetTheme: 'match-app' })).toBe('system');
    expect(resolveWidgetTheme({ ...base, theme: 'dark', widgetTheme: 'light' })).toBe('light');
  });

  it('excludes undated project tasks from widget payload while keeping dated ones', () => {
    const settings = { ...createDefaultSettings(), showCompleted: true };
    const tasks: Task[] = [
      makeTask({ id: 'grocery', title: 'Milk', date: null, projectId: 'proj-shop' }),
      makeTask({ id: 'flight', title: 'Book flight', date: '2026-12-22', projectId: 'proj-trip' }),
      makeTask({ id: 'regular', title: 'Regular task', date: null, projectId: null }),
    ];

    const payload = buildWidgetSnapshotPayload(tasks, calendars, settings, '2026-12-22');
    expect(payload.views.all.tasks.map((t) => t.id)).toEqual(['flight', 'regular']);
    expect(payload.views.today.tasks.map((t) => t.id)).toEqual(['flight']);
  });
});
