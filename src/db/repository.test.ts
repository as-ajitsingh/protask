import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import { db } from '@/db/database';
import {
  applySnapshot,
  archiveOldCompletedTasks,
  archiveProject,
  clearCompletedProjectTasks,
  createCalendar,
  createProject,
  createTag,
  createTask,
  deleteCalendar,
  deleteProject,
  deleteTag,
  deleteTask,
  exportSnapshot,
  getDeviceId,
  getSettings,
  initializeDatabase,
  mergeAndApplySnapshot,
  onLocalDataChange,
  resetLocalData,
  setTaskCompleted,
  toggleTaskComplete,
  uncheckProjectTasks,
  updateProject,
  updateSettings,
  updateTask,
} from '@/db/repository';

async function clearDatabase(): Promise<void> {
  await Promise.all([
    db.tasks.clear(),
    db.calendars.clear(),
    db.tags.clear(),
    db.projects.clear(),
    db.meta.clear(),
  ]);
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

  it('merges and applies remote snapshots atomically without losing local tasks', async () => {
    const localTask = await createTask({ title: 'Local task' });
    const remoteTask = {
      ...localTask,
      id: 'remote-task-1',
      title: 'Remote task',
      updatedAt: new Date(Date.now() + 10_000).toISOString(),
    };
    const remoteSnap = await exportSnapshot();
    remoteSnap.tasks = [remoteTask];

    const res = await mergeAndApplySnapshot(remoteSnap);
    expect(res.remoteHadUpdates).toBe(true);
    expect(res.localNeedsPush).toBe(true);
    expect((await db.tasks.get(localTask.id))?.title).toBe('Local task');
    expect((await db.tasks.get(remoteTask.id))?.title).toBe('Remote task');
  });

  it('cleans up stale calendar/tag IDs and defaultCalendarId on delete', async () => {
    const cal1 = await createCalendar('Primary', '#2563eb');
    const cal2 = await createCalendar('Backup', '#10b981');
    const tag = await createTag('urgent', '#dc2626');
    const task = await createTask({ title: 'Cleanup test', calendarIds: [cal1.id, cal2.id], tagIds: [tag.id] });
    await updateSettings({ defaultCalendarId: cal1.id });

    await deleteCalendar(cal1.id);
    await deleteTag(tag.id);

    const refreshedTask = await db.tasks.get(task.id);
    expect(refreshedTask?.calendarIds).toEqual([cal2.id]);
    expect(refreshedTask?.tagIds).toEqual([]);
    expect((await getSettings()).defaultCalendarId).not.toBe(cal1.id);
  });

  it('creates, updates, archives, and safely deletes projects (keep-tasks vs delete-tasks)', async () => {
    const shopping = await createProject({
      name: '  Shopping  ',
      description: '  Weekly groceries  ',
      color: '#10b981',
      icon: '🛒',
    });
    expect(shopping.name).toBe('Shopping');
    expect(shopping.description).toBe('Weekly groceries');

    const milk = await createTask({ title: 'Milk', projectId: shopping.id, date: null });
    const eggs = await createTask({ title: 'Eggs', projectId: shopping.id, date: null });

    await updateProject(shopping.id, { name: 'Groceries' });
    expect((await db.projects.get(shopping.id))?.name).toBe('Groceries');

    await archiveProject(shopping.id, true);
    expect((await db.projects.get(shopping.id))?.archivedAt).not.toBeNull();
    await archiveProject(shopping.id, false);
    expect((await db.projects.get(shopping.id))?.archivedAt).toBeNull();

    // Delete keeping tasks unlinks them cleanly
    await deleteProject(shopping.id, 'keep-tasks');
    expect((await db.projects.get(shopping.id))?.deletedAt).not.toBeNull();
    expect((await db.tasks.get(milk.id))?.projectId).toBeNull();
    expect((await db.tasks.get(milk.id))?.deletedAt).toBeNull();
    expect((await db.tasks.get(eggs.id))?.projectId).toBeNull();

    // Delete cascading soft-deletes tasks too
    const trip = await createProject({ name: 'Tokyo Trip', color: '#3b82f6' });
    const flight = await createTask({ title: 'Book flight', projectId: trip.id });
    await deleteProject(trip.id, 'delete-tasks');
    expect((await db.projects.get(trip.id))?.deletedAt).not.toBeNull();
    expect((await db.tasks.get(flight.id))?.deletedAt).not.toBeNull();
  });

  it('supports uncheck all, clear completed, and skips project tasks in auto-archive', async () => {
    const oldDate = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const project = await createProject({ name: 'Shopping', color: '#10b981' });

    const doneItem = await createTask({ title: 'Bread', projectId: project.id });
    await db.tasks.put({ ...doneItem, completed: true, completedAt: oldDate });
    const activeItem = await createTask({ title: 'Coffee', projectId: project.id });

    // Auto-archive skips project tasks
    const archivedCount = await archiveOldCompletedTasks(7);
    expect(archivedCount).toBe(0);
    expect((await db.tasks.get(doneItem.id))?.archivedAt).toBeNull();

    // Uncheck all resets completed items
    const unchecked = await uncheckProjectTasks(project.id);
    expect(unchecked).toBe(1);
    expect((await db.tasks.get(doneItem.id))?.completed).toBe(false);

    // Clear completed soft-deletes only completed items
    await setTaskCompleted(doneItem.id, true);
    const cleared = await clearCompletedProjectTasks(project.id);
    expect(cleared).toBe(1);
    expect((await db.tasks.get(doneItem.id))?.deletedAt).not.toBeNull();
    expect((await db.tasks.get(activeItem.id))?.deletedAt).toBeNull();
  });

  it('handles v1 snapshots missing projects cleanly on applySnapshot', async () => {
    const project = await createProject({ name: 'Existing', color: '#10b981' });
    const snap = await exportSnapshot();
    expect(snap.projects?.map((p) => p.id)).toContain(project.id);

    const v1Snap = { ...snap, schemaVersion: 1 };
    delete v1Snap.projects;
    await applySnapshot(v1Snap, false);
    expect(await db.projects.count()).toBe(0);
  });
});
