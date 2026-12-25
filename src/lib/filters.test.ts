import { describe, expect, it } from 'vitest';
import {
  computeProjectSummary,
  countTaskBucket,
  filterProjects,
  filterTasks,
  formatBucketSummary,
  getPrimaryCalendarColor,
  getTaskDurationMinutes,
  sortTasks,
} from '@/lib/filters';
import { createDefaultSettings } from '@/lib/defaults';
import type { CalendarBucket, Project, Task } from '@/types/domain';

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

  it('excludes undated project tasks from main views while keeping dated ones visible', () => {
    const tasks = [
      makeTask({ id: 'general-undated', title: 'General', projectId: null, date: null }),
      makeTask({ id: 'proj-undated', title: 'Milk', projectId: 'p-shop', date: null }),
      makeTask({ id: 'proj-dated', title: 'Book flights', projectId: 'p-trip', date: '2026-12-22' }),
    ];

    const mainAll = filterTasks(tasks, {
      dateFilter: 'all',
      searchQuery: '',
      showCompleted: true,
      selectedCalendarId: null,
      selectedTagId: null,
      startOfWeekDay: 1,
    });
    expect(mainAll.map((t) => t.id)).toEqual(['general-undated', 'proj-dated']);

    const insideShop = filterTasks(tasks, {
      dateFilter: 'all',
      searchQuery: '',
      showCompleted: true,
      selectedCalendarId: null,
      selectedTagId: null,
      selectedProjectId: 'p-shop',
      startOfWeekDay: 1,
    });
    expect(insideShop.map((t) => t.id)).toEqual(['proj-undated']);
  });

  it('computes project summary and filters active/archived projects', () => {
    const tasks = [
      makeTask({ id: '1', title: 'Milk', projectId: 'p1', date: null }),
      makeTask({ id: '2', title: 'Call butcher', projectId: 'p1', date: '2026-12-22' }),
      makeTask({ id: '3', title: 'Bread', projectId: 'p1', date: null, completed: true }),
      makeTask({ id: '4', title: 'Deleted item', projectId: 'p1', deletedAt: '2026-12-21T00:00:00Z' }),
    ];
    const summary = computeProjectSummary('p1', tasks);
    expect(summary.total).toBe(3);
    expect(summary.remaining).toBe(2);
    expect(summary.completed).toBe(1);
    expect(summary.datedCount).toBe(1);
    expect(summary.previewTasks).toHaveLength(2);

    const projects: Project[] = [
      { id: 'p1', name: 'Shopping', description: 'Groceries', color: '#10b981', icon: '🛒', archivedAt: null, order: 2, createdAt: '', updatedAt: '2026-12-21', deletedAt: null },
      { id: 'p2', name: 'Travel', description: 'Tokyo trip', color: '#3b82f6', icon: '✈️', archivedAt: null, order: 1, createdAt: '', updatedAt: '2026-12-20', deletedAt: null },
      { id: 'p3', name: 'Old Move', description: 'Done', color: '#64748b', icon: null, archivedAt: '2026-12-19', order: 3, createdAt: '', updatedAt: '2026-12-19', deletedAt: null },
    ];
    expect(filterProjects(projects, { searchQuery: '', showArchived: false }).map((p) => p.id)).toEqual(['p2', 'p1']);
    expect(filterProjects(projects, { searchQuery: 'tokyo', showArchived: false }).map((p) => p.id)).toEqual(['p2']);
    expect(filterProjects(projects, { searchQuery: '', showArchived: true }).map((p) => p.id)).toEqual(['p3']);
  });

  it('keeps undated tasks visible if their project was deleted (orphan recovery)', () => {
    const tasks = [
      makeTask({ id: 'live', title: 'Live project item', projectId: 'p-live', date: null }),
      makeTask({ id: 'orphan', title: 'Orphan item', projectId: 'p-deleted', date: null }),
    ];
    const res = filterTasks(tasks, {
      dateFilter: 'all',
      searchQuery: '',
      showCompleted: true,
      selectedCalendarId: null,
      selectedTagId: null,
      liveProjectIds: new Set(['p-live']),
      startOfWeekDay: 1,
    });
    expect(res.map((t) => t.id)).toEqual(['orphan']);
  });

  it('orders timed tasks before untimed tasks even when prioritizeOverdue is false', () => {
    const tasks = [
      makeTask({ id: 'untimed', title: 'Untimed', date: '2026-12-22', time: null, createdAt: '2026-12-20T12:00:00Z' }),
      makeTask({ id: 'timed-late', title: '10am', date: '2026-12-22', time: '10:00', createdAt: '2026-12-20T10:00:00Z' }),
      makeTask({ id: 'timed-early', title: '9am', date: '2026-12-22', time: '09:00', createdAt: '2026-12-20T11:00:00Z' }),
    ];
    expect(sortTasks(tasks).map((t) => t.id)).toEqual(['timed-early', 'timed-late', 'untimed']);
  });
});
