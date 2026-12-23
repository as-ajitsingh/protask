import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import { db } from '@/db/database';
import {
  applySnapshot,
  archiveOldCompletedTasks,
  createCalendar,
  createTag,
  createTask,
  deleteTask,
  exportSnapshot,
  getDeviceId,
  getSettings,
  initializeDatabase,
  onLocalDataChange,
  resetLocalData,
  setTaskCompleted,
  toggleTaskComplete,
  updateSettings,
  updateTask,
} from '@/db/repository';

async function clearDatabase(): Promise<void> {
  await Promise.all([db.tasks.clear(), db.calendars.clear(), db.tags.clear(), db.meta.clear()]);
}

describe('repository (IndexedDB)', () => {
  beforeEach(async () => {
    await clearDatabase();
  });

  it('initializes defaults once and remains idempotent', async () => {
    await initializeDatabase();

    const firstCalendars = await db.calendars.count();
    const firstTags = await db.tags.count();
    const firstTasks = await db.tasks.count();
    const deviceId = await getDeviceId();

    expect(firstCalendars).toBeGreaterThan(0);
    expect(firstTags).toBeGreaterThan(0);
    expect(firstTasks).toBeGreaterThan(0);
    expect(deviceId.startsWith('dev-')).toBe(true);

    // Second call should not duplicate starter rows
    await initializeDatabase();
    expect(await db.calendars.count()).toBe(firstCalendars);
    expect(await db.tags.count()).toBe(firstTags);
    expect(await db.tasks.count()).toBe(firstTasks);
  });

  it('creates, updates, soft-deletes tasks, and notifies subscribers', async () => {
    const listener = vi.fn();
    const unsubscribe = onLocalDataChange(listener);

    try {
      const created = await createTask({ title: '  Write tests  ', description: '  IndexedDB  ' });
      expect(created.title).toBe('Write tests');
      expect(created.description).toBe('IndexedDB');
      expect(created.deletedAt).toBeNull();

      const updated = await updateTask(created.id, { title: 'Updated title', priority: 'high' });
      expect(updated?.title).toBe('Updated title');
      expect(updated?.priority).toBe('high');

      await deleteTask(created.id);
      const stored = await db.tasks.get(created.id);
      expect(stored?.deletedAt).not.toBeNull();

      expect(listener).toHaveBeenCalledTimes(3);
    } finally {
      unsubscribe();
    }
  });

  it('spawns next occurrence when completing a recurring task', async () => {
    const task = await createTask({
      title: 'Daily standup',
      date: '2026-12-24',
      subtasks: [{ id: 's1', title: 'Prep notes', completed: true }],
      recurrence: { frequency: 'daily', interval: 1, endDate: null },
    });

    const result = await toggleTaskComplete(task.id);
    expect(result?.task.completed).toBe(true);
    expect(result?.task.completedAt).not.toBeNull();
    expect(result?.spawned).toBeDefined();
    expect(result?.spawned?.date).toBe('2026-12-25');
    expect(result?.spawned?.completed).toBe(false);
    expect(result?.spawned?.subtasks[0].completed).toBe(false);

    // Completing again with same state is a no-op
    const idempotent = await setTaskCompleted(task.id, true);
    expect(idempotent?.spawned).toBeUndefined();
  });

  it('archives only completed tasks older than autoArchiveDays', async () => {
    const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const recentDate = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString();

    const oldDone = await createTask({ title: 'Old done' });
    await db.tasks.put({ ...oldDone, completed: true, completedAt: oldDate });

    const recentDone = await createTask({ title: 'Recent done' });
    await db.tasks.put({ ...recentDone, completed: true, completedAt: recentDate });

    const activeTask = await createTask({ title: 'Still active' });

    const archivedCount = await archiveOldCompletedTasks(7);
    expect(archivedCount).toBe(1);
    expect((await db.tasks.get(oldDone.id))?.archivedAt).not.toBeNull();
    expect((await db.tasks.get(recentDone.id))?.archivedAt).toBeNull();
    expect((await db.tasks.get(activeTask.id))?.archivedAt).toBeNull();
  });

  it('round-trips snapshots and resets local data cleanly', async () => {
    const cal = await createCalendar('Engineering', '#2563eb');
    const tag = await createTag('urgent', '#dc2626');
    const task = await createTask({
      title: 'Snapshot task',
      calendarIds: [cal.id],
      tagIds: [tag.id],
    });
    await updateSettings({ theme: 'dark', pageSize: 12 });

    const snapshot = await exportSnapshot();
    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.calendars.map((c) => c.id)).toContain(cal.id);
    expect(snapshot.tags.map((t) => t.id)).toContain(tag.id);
    expect(snapshot.settings.theme).toBe('dark');

    await resetLocalData(false);
    expect(await db.tasks.count()).toBe(0);
    expect((await getSettings()).theme).toBe(createDefaultSettings().theme);

    await applySnapshot(snapshot, false);
    expect((await db.tasks.get(task.id))?.title).toBe('Snapshot task');
    expect((await getSettings()).pageSize).toBe(12);
  });
});
