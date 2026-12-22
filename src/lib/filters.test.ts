import { describe, expect, it } from 'vitest';
import {
  countTaskBucket,
  filterTasks,
  formatBucketSummary,
  getPrimaryCalendarColor,
  getTaskDurationMinutes,
  sortTasks,
} from '@/lib/filters';
import { createDefaultSettings } from '@/lib/defaults';
import type { CalendarBucket, Task } from '@/types/domain';

function makeTask(overrides: Partial<Task> & { id: string; title: string }): Task {
  return {
    description: '',
    calendarIds: ['cal-office'],
    tagIds: [],
    date: '2026-12-21',
    time: '09:00',
    size: 'M',
    durationMinutes: null,
    priority: 'none',
    subtasks: [],
    recurrence: { frequency: 'none', interval: 1, endDate: null },
    completed: false,
    completedAt: null,
    archivedAt: null,
    order: 1,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('filters and duration math', () => {
  it('excludes deleted, archived, and hidden completed tasks', () => {
    const tasks = [
      makeTask({ id: '1', title: 'Active' }),
      makeTask({ id: '2', title: 'Deleted', deletedAt: '2026-12-21T01:00:00.000Z' }),
      makeTask({ id: '3', title: 'Archived', archivedAt: '2026-12-21T01:00:00.000Z' }),
      makeTask({ id: '4', title: 'Done', completed: true }),
    ];

    const res = filterTasks(tasks, {
      dateFilter: 'all',
      searchQuery: '',
      showCompleted: false,
      selectedCalendarId: null,
      selectedTagId: null,
      startOfWeekDay: 1,
    });
    expect(res.map((t) => t.id)).toEqual(['1']);
  });

  it('matches search across title, description, and subtasks', () => {
    const tasks = [
      makeTask({ id: '1', title: 'Groceries', description: 'Get milk' }),
      makeTask({
        id: '2',
        title: 'Launch',
        subtasks: [{ id: 's1', title: 'Verify favicon', completed: false }],
      }),
    ];

    const res = filterTasks(tasks, {
      dateFilter: 'all',
      searchQuery: 'favicon',
      showCompleted: true,
      selectedCalendarId: null,
      selectedTagId: null,
      startOfWeekDay: 1,
    });
    expect(res.map((t) => t.id)).toEqual(['2']);
  });

  it('sorts incomplete before completed and urgent before low', () => {
    const sorted = sortTasks([
      makeTask({ id: '1', title: 'Completed Urgent', completed: true, priority: 'urgent' }),
      makeTask({ id: '2', title: 'Low', priority: 'low' }),
      makeTask({ id: '3', title: 'Urgent', priority: 'urgent' }),
    ]);
    expect(sorted.map((t) => t.id)).toEqual(['3', '2', '1']);
  });

  it('uses task duration override before size mapping', () => {
    const settings = createDefaultSettings();
    expect(getTaskDurationMinutes(makeTask({ id: '1', title: 'A', size: 'L' }), settings)).toBe(60);
    expect(
      getTaskDurationMinutes(makeTask({ id: '2', title: 'B', size: 'L', durationMinutes: 95 }), settings)
    ).toBe(95);
  });

  it('includes overdue incomplete tasks when includeOverdue is enabled', () => {
    const tasks = [
      makeTask({ id: 'overdue', title: 'Overdue', date: '2026-12-20', completed: false }),
      makeTask({ id: 'overdue-done', title: 'Old done', date: '2026-12-20', completed: true }),
      makeTask({ id: 'today', title: 'Today', date: '2026-12-22', completed: false }),
    ];

    const res = filterTasks(tasks, {
      dateFilter: 'today',
      searchQuery: '',
      showCompleted: true,
      selectedCalendarId: null,
      selectedTagId: null,
      startOfWeekDay: 1,
      referenceDate: new Date(2026, 11, 22),
      includeOverdue: true,
    });
    expect(res.map((t) => t.id)).toEqual(['overdue', 'today']);
  });

  it('prioritizes overdue incomplete tasks and breaks ties by title in widget sort mode', () => {
    const sorted = sortTasks(
      [
        makeTask({ id: 'today-urgent', title: 'Urgent today', date: '2026-12-22', priority: 'urgent' }),
        makeTask({ id: 'overdue-b', title: 'Beta', date: '2026-12-21', time: null }),
        makeTask({ id: 'overdue-a', title: 'Alpha', date: '2026-12-21', time: null }),
      ],
      { prioritizeOverdue: true, todayStr: '2026-12-22', tieBreak: 'title' }
    );
    expect(sorted.map((t) => t.id)).toEqual(['overdue-a', 'overdue-b', 'today-urgent']);
  });

  it('formats bucket summaries, resolves primary calendar color, and counts buckets', () => {
    const calendars: CalendarBucket[] = [
      { id: 'c1', name: 'Office', color: '#111111', createdAt: '', updatedAt: '', deletedAt: null },
      { id: 'c2', name: 'Home', color: '#222222', createdAt: '', updatedAt: '', deletedAt: null },
    ];
    expect(formatBucketSummary([], 'None')).toBe('None');
    expect(formatBucketSummary([calendars[0]])).toBe('Office');
    expect(formatBucketSummary(calendars)).toBe('Office +1');
    expect(getPrimaryCalendarColor({ calendarIds: ['c2'] }, calendars)).toBe('#222222');
    expect(getPrimaryCalendarColor({ calendarIds: [] }, calendars, '#abcdef')).toBe('#abcdef');
    expect(
      countTaskBucket([
        makeTask({ id: '1', title: 'A', completed: false }),
        makeTask({ id: '2', title: 'B', completed: true }),
      ])
    ).toEqual({ totalCount: 2, remainingCount: 1, completedCount: 1 });
  });
});
