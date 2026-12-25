import { db } from '@/db/database';
import {
  createDefaultCalendars,
  createDefaultSettings,
  createDefaultTags,
  createStarterTasks,
} from '@/lib/defaults';
import { getNextOccurrenceDate } from '@/lib/recurrence';
import { mergeSnapshots } from '@/lib/sync/merge';
import { nowIso, uid } from '@/lib/utils';
import {
  SCHEMA_VERSION,
  type AppSettings,
  type CalendarBucket,
  type DriveSnapshot,
  type Project,
  type Tag,
  type Task,
  type UserProfile,
} from '@/types/domain';

const META_SETTINGS = 'settings';
const META_DEVICE_ID = 'deviceId';
const META_INITIALIZED = 'initialized';
const META_USER = 'user';
const META_DRIVE_FILE_ID = 'driveFileId';
const META_DRIVE_FOLDER_ID = 'driveFolderId';
const META_DRIVE_BACKUPS_FOLDER_ID = 'driveBackupsFolderId';
const META_LAST_REMOTE_MODIFIED_TIME = 'lastRemoteModifiedTime';
const META_LOCAL_DIRTY = 'localDirty';
const META_LAST_SYNCED_AT = 'lastSyncedAt';
const META_LAST_BACKUP_AT = 'lastBackupAt';

type ChangeListener = () => void;
const changeListeners = new Set<ChangeListener>();

export function onLocalDataChange(listener: ChangeListener): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

function notifyLocalChange(): void {
  for (const listener of changeListeners) {
    try {
      listener();
    } catch {
      // ignore subscriber errors
    }
  }
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const row = await db.meta.get(key);
  return row?.value as T | undefined;
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  await db.meta.put({ key, value });
}

export async function getDeviceId(): Promise<string> {
  const existing = await getMeta<string>(META_DEVICE_ID);
  if (existing) return existing;
  const id = `dev-${uid()}`;
  await setMeta(META_DEVICE_ID, id);
  return id;
}

export async function initializeDatabase(): Promise<void> {
  const initialized = await getMeta<boolean>(META_INITIALIZED);
  if (initialized) return;

  await db.transaction('rw', db.tasks, db.calendars, db.tags, db.meta, async () => {
    const already = await db.meta.get(META_INITIALIZED);
    if (already?.value) return;

    const existingSettings = await db.meta.get(META_SETTINGS);
    if (!existingSettings) {
      await db.meta.put({ key: META_SETTINGS, value: createDefaultSettings() });
    }
    const calCount = await db.calendars.count();
    if (calCount === 0) {
      await db.calendars.bulkPut(createDefaultCalendars());
    }
    const tagCount = await db.tags.count();
    if (tagCount === 0) {
      await db.tags.bulkPut(createDefaultTags());
    }
    const taskCount = await db.tasks.count();
    if (taskCount === 0) {
      await db.tasks.bulkPut(createStarterTasks());
    }
    await db.meta.put({ key: META_DEVICE_ID, value: `dev-${uid()}` });
    await db.meta.put({ key: META_INITIALIZED, value: true });
  });
}

export async function getSettings(): Promise<AppSettings> {
  const stored = await getMeta<AppSettings>(META_SETTINGS);
  const defaults = createDefaultSettings();
  if (!stored) return defaults;
  return {
    ...defaults,
    ...stored,
    sizeDurations: { ...defaults.sizeDurations, ...stored.sizeDurations },
    shortcuts: { ...defaults.shortcuts, ...stored.shortcuts },
  };
}

export async function updateSettings(patch: Partial<AppSettings>, fromSync = false): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = {
    ...current,
    ...patch,
    sizeDurations: { ...current.sizeDurations, ...(patch.sizeDurations ?? {}) },
    shortcuts: { ...current.shortcuts, ...(patch.shortcuts ?? {}) },
    updatedAt: fromSync && patch.updatedAt ? patch.updatedAt : nowIso(),
  };
  await setMeta(META_SETTINGS, next);
  if (!fromSync) notifyLocalChange();
  return next;
}

export async function getUserProfile(): Promise<UserProfile | null> {
  return (await getMeta<UserProfile | null>(META_USER)) ?? null;
}

export async function setUserProfile(profile: UserProfile | null): Promise<void> {
  await setMeta(META_USER, profile);
}

export async function getSyncMeta(): Promise<{
  driveFileId: string | null;
  driveFolderId: string | null;
  driveBackupsFolderId: string | null;
  lastRemoteModifiedTime: string | null;
  localDirty: boolean;
  lastSyncedAt: string | null;
  lastBackupAt: string | null;
}> {
  return {
    driveFileId: (await getMeta<string | null>(META_DRIVE_FILE_ID)) ?? null,
    driveFolderId: (await getMeta<string | null>(META_DRIVE_FOLDER_ID)) ?? null,
    driveBackupsFolderId: (await getMeta<string | null>(META_DRIVE_BACKUPS_FOLDER_ID)) ?? null,
    lastRemoteModifiedTime: (await getMeta<string | null>(META_LAST_REMOTE_MODIFIED_TIME)) ?? null,
    localDirty: (await getMeta<boolean>(META_LOCAL_DIRTY)) ?? false,
    lastSyncedAt: (await getMeta<string | null>(META_LAST_SYNCED_AT)) ?? null,
    lastBackupAt: (await getMeta<string | null>(META_LAST_BACKUP_AT)) ?? null,
  };
}

export async function setSyncMeta(patch: {
  driveFileId?: string | null;
  driveFolderId?: string | null;
  driveBackupsFolderId?: string | null;
  lastRemoteModifiedTime?: string | null;
  localDirty?: boolean;
  lastSyncedAt?: string | null;
  lastBackupAt?: string | null;
}): Promise<void> {
  if (patch.driveFileId !== undefined) await setMeta(META_DRIVE_FILE_ID, patch.driveFileId);
  if (patch.driveFolderId !== undefined) await setMeta(META_DRIVE_FOLDER_ID, patch.driveFolderId);
  if (patch.driveBackupsFolderId !== undefined) await setMeta(META_DRIVE_BACKUPS_FOLDER_ID, patch.driveBackupsFolderId);
  if (patch.lastRemoteModifiedTime !== undefined) await setMeta(META_LAST_REMOTE_MODIFIED_TIME, patch.lastRemoteModifiedTime);
  if (patch.localDirty !== undefined) await setMeta(META_LOCAL_DIRTY, patch.localDirty);
  if (patch.lastSyncedAt !== undefined) await setMeta(META_LAST_SYNCED_AT, patch.lastSyncedAt);
  if (patch.lastBackupAt !== undefined) await setMeta(META_LAST_BACKUP_AT, patch.lastBackupAt);
}

export type NewTaskInput = Pick<Task, 'title'> &
  Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>>;

export async function createTask(input: NewTaskInput): Promise<Task> {
  const ts = nowIso();
  const count = await db.tasks.count();
  const task: Task = {
    id: uid(),
    title: input.title.trim(),
    description: input.description?.trim() ?? '',
    calendarIds: input.calendarIds ?? [],
    tagIds: input.tagIds ?? [],
    projectId: input.projectId ?? null,
    date: input.date ?? null,
    time: input.time ?? null,
    size: input.size ?? 'M',
    durationMinutes: input.durationMinutes ?? null,
    priority: input.priority ?? 'none',
    subtasks: input.subtasks ?? [],
    recurrence: input.recurrence ?? { frequency: 'none', interval: 1, endDate: null },
    completed: input.completed ?? false,
    completedAt: input.completed ? ts : null,
    archivedAt: null,
    order: input.order ?? count + 1,
    externalCalendarId: input.externalCalendarId ?? null,
    externalEventId: input.externalEventId ?? null,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.tasks.put(task);
  notifyLocalChange();
  return task;
}

export async function updateTask(id: string, patch: Partial<Task>): Promise<Task | undefined> {
  const existing = await db.tasks.get(id);
  if (!existing) return undefined;
  const updated: Task = {
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: nowIso(),
  };
  await db.tasks.put(updated);
  notifyLocalChange();
  return updated;
}

export async function setTaskCompleted(
  id: string,
  completed: boolean
): Promise<{ task: Task; spawned?: Task } | undefined> {
  let didChange = false;
  const result = await db.transaction('rw', db.tasks, async () => {
    const existing = await db.tasks.get(id);
    if (!existing) return undefined;
    if (existing.completed === completed) {
      return { task: existing };
    }
    const ts = nowIso();
    const updated: Task = {
      ...existing,
      completed,
      completedAt: completed ? ts : null,
      updatedAt: ts,
    };
    await db.tasks.put(updated);
    didChange = true;

    let spawned: Task | undefined;
    if (completed && existing.recurrence && existing.recurrence.frequency !== 'none') {
      const nextDate = getNextOccurrenceDate(existing.date, existing.recurrence);
      if (nextDate) {
        spawned = {
          ...existing,
          id: uid(),
          date: nextDate,
          completed: false,
          completedAt: null,
          archivedAt: null,
          subtasks: existing.subtasks.map((s) => ({ ...s, id: uid(), completed: false })),
          externalEventId: null,
          createdAt: ts,
          updatedAt: ts,
          deletedAt: null,
        };
        await db.tasks.put(spawned);
      }
    }

    return { task: updated, spawned };
  });

  if (didChange) notifyLocalChange();
  return result;
}

export async function toggleTaskComplete(id: string): Promise<{ task: Task; spawned?: Task } | undefined> {
  const existing = await db.tasks.get(id);
  if (!existing) return undefined;
  return setTaskCompleted(id, !existing.completed);
}

export async function deleteTask(id: string): Promise<void> {
  const existing = await db.tasks.get(id);
  if (!existing) return;
  const ts = nowIso();
  await db.tasks.put({ ...existing, deletedAt: ts, updatedAt: ts });
  notifyLocalChange();
}

export async function archiveOldCompletedTasks(autoArchiveDays: number): Promise<number> {
  if (autoArchiveDays <= 0) return 0;
  const cutoff = Date.now() - autoArchiveDays * 24 * 60 * 60 * 1000;
  const tasks = await db.tasks.toArray();
  const ts = nowIso();
  const toArchive: Task[] = [];

  for (const t of tasks) {
    if (!t.deletedAt && !t.archivedAt && !t.projectId && t.completed && t.completedAt) {
      const doneMs = Date.parse(t.completedAt);
      if (!Number.isNaN(doneMs) && doneMs < cutoff) {
        toArchive.push({ ...t, archivedAt: ts, updatedAt: ts });
      }
    }
  }

  if (toArchive.length > 0) {
    await db.tasks.bulkPut(toArchive);
    notifyLocalChange();
  }
  return toArchive.length;
}

export async function listAllTasks(): Promise<Task[]> {
  return db.tasks.toArray();
}

export async function listAllCalendars(): Promise<CalendarBucket[]> {
  return db.calendars.toArray();
}

export async function listAllTags(): Promise<Tag[]> {
  return db.tags.toArray();
}

export async function listAllProjects(): Promise<Project[]> {
  return db.projects.toArray();
}

export async function createCalendar(name: string, color: string): Promise<CalendarBucket> {
  const ts = nowIso();
  const cal: CalendarBucket = {
    id: uid(),
    name: name.trim(),
    color,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.calendars.put(cal);
  notifyLocalChange();
  return cal;
}

export async function updateCalendar(id: string, patch: Partial<CalendarBucket>): Promise<void> {
  const existing = await db.calendars.get(id);
  if (!existing) return;
  await db.calendars.put({ ...existing, ...patch, id, updatedAt: nowIso() });
  notifyLocalChange();
}

export async function deleteCalendar(id: string): Promise<void> {
  let deleted = false;
  await db.transaction('rw', db.calendars, db.tasks, db.meta, async () => {
    const existing = await db.calendars.get(id);
    if (!existing) return;
    const ts = nowIso();
    await db.calendars.put({ ...existing, deletedAt: ts, updatedAt: ts });
    deleted = true;

    const allTasks = await db.tasks.toArray();
    const affected = allTasks
      .filter((t) => t.calendarIds.includes(id))
      .map((t) => ({ ...t, calendarIds: t.calendarIds.filter((cid) => cid !== id), updatedAt: ts }));
    if (affected.length > 0) await db.tasks.bulkPut(affected);

    const settingsRow = await db.meta.get(META_SETTINGS);
    const settings = settingsRow?.value as AppSettings | undefined;
    if (settings?.defaultCalendarId === id) {
      const remaining = (await db.calendars.toArray()).find((c) => !c.deletedAt && c.id !== id);
      await db.meta.put({
        key: META_SETTINGS,
        value: { ...settings, defaultCalendarId: remaining?.id ?? '', updatedAt: ts },
      });
    }
  });
  if (deleted) notifyLocalChange();
}

export async function createTag(name: string, color: string): Promise<Tag> {
  const ts = nowIso();
  const tag: Tag = {
    id: uid(),
    name: name.trim(),
    color,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.tags.put(tag);
  notifyLocalChange();
  return tag;
}

export async function updateTag(id: string, patch: Partial<Tag>): Promise<void> {
  const existing = await db.tags.get(id);
  if (!existing) return;
  await db.tags.put({ ...existing, ...patch, id, updatedAt: nowIso() });
  notifyLocalChange();
}

export async function deleteTag(id: string): Promise<void> {
  let deleted = false;
  await db.transaction('rw', db.tags, db.tasks, async () => {
    const existing = await db.tags.get(id);
    if (!existing) return;
    const ts = nowIso();
    await db.tags.put({ ...existing, deletedAt: ts, updatedAt: ts });
    deleted = true;

    const allTasks = await db.tasks.toArray();
    const affected = allTasks
      .filter((t) => t.tagIds.includes(id))
      .map((t) => ({ ...t, tagIds: t.tagIds.filter((tid) => tid !== id), updatedAt: ts }));
    if (affected.length > 0) await db.tasks.bulkPut(affected);
  });
  if (deleted) notifyLocalChange();
}

export type NewProjectInput = Pick<Project, 'name' | 'color'> &
  Partial<Omit<Project, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>>;

export async function createProject(input: NewProjectInput): Promise<Project> {
  const ts = nowIso();
  const count = await db.projects.count();
  const project: Project = {
    id: uid(),
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    color: input.color,
    icon: input.icon ?? null,
    archivedAt: null,
    order: input.order ?? count + 1,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
  };
  await db.projects.put(project);
  notifyLocalChange();
  return project;
}

export async function updateProject(id: string, patch: Partial<Project>): Promise<Project | undefined> {
  const existing = await db.projects.get(id);
  if (!existing) return undefined;
  const updated: Project = {
    ...existing,
    ...patch,
    id,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    description: patch.description !== undefined ? patch.description.trim() : existing.description,
    updatedAt: nowIso(),
  };
  await db.projects.put(updated);
  notifyLocalChange();
  return updated;
}

export async function archiveProject(id: string, archived: boolean): Promise<Project | undefined> {
  const existing = await db.projects.get(id);
  if (!existing) return undefined;
  const ts = nowIso();
  const updated: Project = {
    ...existing,
    archivedAt: archived ? ts : null,
    updatedAt: ts,
  };
  await db.projects.put(updated);
  notifyLocalChange();
  return updated;
}

export async function deleteProject(
  id: string,
  mode: 'keep-tasks' | 'delete-tasks' = 'keep-tasks'
): Promise<void> {
  const ts = nowIso();
  let changed = false;

  await db.transaction('rw', db.projects, db.tasks, async () => {
    const existing = await db.projects.get(id);
    if (!existing) return;

    await db.projects.put({ ...existing, deletedAt: ts, updatedAt: ts });
    const projectTasks = await db.tasks.where('projectId').equals(id).toArray();
    const updates: Task[] = [];

    for (const task of projectTasks) {
      if (task.deletedAt) continue;
      if (mode === 'delete-tasks') {
        updates.push({ ...task, deletedAt: ts, updatedAt: ts });
      } else {
        updates.push({ ...task, projectId: null, updatedAt: ts });
      }
    }

    if (updates.length > 0) {
      await db.tasks.bulkPut(updates);
    }
    changed = true;
  });

  if (changed) notifyLocalChange();
}

export async function uncheckProjectTasks(projectId: string): Promise<number> {
  const ts = nowIso();
  const tasks = await db.tasks.where('projectId').equals(projectId).toArray();
  const updates: Task[] = [];

  for (const task of tasks) {
    if (!task.deletedAt && !task.archivedAt && task.completed) {
      updates.push({ ...task, completed: false, completedAt: null, updatedAt: ts });
    }
  }

  if (updates.length > 0) {
    await db.tasks.bulkPut(updates);
    notifyLocalChange();
  }
  return updates.length;
}

export async function clearCompletedProjectTasks(projectId: string): Promise<number> {
  const ts = nowIso();
  const tasks = await db.tasks.where('projectId').equals(projectId).toArray();
  const updates: Task[] = [];

  for (const task of tasks) {
    if (!task.deletedAt && !task.archivedAt && task.completed) {
      updates.push({ ...task, deletedAt: ts, updatedAt: ts });
    }
  }

  if (updates.length > 0) {
    await db.tasks.bulkPut(updates);
    notifyLocalChange();
  }
  return updates.length;
}

export async function exportSnapshot(): Promise<DriveSnapshot> {
  const [tasks, calendars, tags, projects, settings, deviceId] = await Promise.all([
    db.tasks.toArray(),
    db.calendars.toArray(),
    db.tags.toArray(),
    db.projects.toArray(),
    getSettings(),
    getDeviceId(),
  ]);
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    deviceId,
    tasks,
    calendars,
    tags,
    projects,
    settings,
  };
}

export async function applySnapshot(snapshot: DriveSnapshot, notify = false): Promise<void> {
  await db.transaction('rw', db.tasks, db.calendars, db.tags, db.projects, db.meta, async () => {
    await db.tasks.clear();
    await db.calendars.clear();
    await db.tags.clear();
    await db.projects.clear();
    if (snapshot.tasks?.length) await db.tasks.bulkPut(snapshot.tasks);
    if (snapshot.calendars?.length) await db.calendars.bulkPut(snapshot.calendars);
    if (snapshot.tags?.length) await db.tags.bulkPut(snapshot.tags);
    if (snapshot.projects?.length) await db.projects.bulkPut(snapshot.projects);
    if (snapshot.settings) {
      await db.meta.put({ key: META_SETTINGS, value: snapshot.settings });
    }
  });
  if (notify) notifyLocalChange();
}

/**
 * Atomically reads the latest local database state inside a single read-write
 * transaction, merges it with `remoteSnapshot`, and writes back only when the
 * remote snapshot introduced updates. Prevents concurrent local edits made
 * while a remote download was in flight from being overwritten.
 */
export async function mergeAndApplySnapshot(remoteSnapshot: DriveSnapshot): Promise<{
  merged: DriveSnapshot;
  localNeedsPush: boolean;
  remoteHadUpdates: boolean;
}> {
  return db.transaction('rw', db.tasks, db.calendars, db.tags, db.projects, db.meta, async () => {
    const [tasks, calendars, tags, projects, settingsRow, deviceRow] = await Promise.all([
      db.tasks.toArray(),
      db.calendars.toArray(),
      db.tags.toArray(),
      db.projects.toArray(),
      db.meta.get(META_SETTINGS),
      db.meta.get(META_DEVICE_ID),
    ]);
    const defaults = createDefaultSettings();
    const rawSettings = settingsRow?.value as Partial<AppSettings> | undefined;
    const settings: AppSettings = rawSettings
      ? {
          ...defaults,
          ...rawSettings,
          sizeDurations: { ...defaults.sizeDurations, ...(rawSettings.sizeDurations ?? {}) },
          shortcuts: { ...defaults.shortcuts, ...(rawSettings.shortcuts ?? {}) },
        }
      : defaults;
    const deviceId = (deviceRow?.value as string | undefined) ?? `dev-${uid()}`;
    if (!deviceRow?.value) {
      await db.meta.put({ key: META_DEVICE_ID, value: deviceId });
    }
    const localSnapshot: DriveSnapshot = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso(),
      deviceId,
      tasks,
      calendars,
      tags,
      projects,
      settings,
    };
    const result = mergeSnapshots(localSnapshot, remoteSnapshot, deviceId);
    if (result.remoteHadUpdates) {
      await db.tasks.clear();
      await db.calendars.clear();
      await db.tags.clear();
      await db.projects.clear();
      if (result.merged.tasks?.length) await db.tasks.bulkPut(result.merged.tasks);
      if (result.merged.calendars?.length) await db.calendars.bulkPut(result.merged.calendars);
      if (result.merged.tags?.length) await db.tags.bulkPut(result.merged.tags);
      if (result.merged.projects?.length) await db.projects.bulkPut(result.merged.projects);
      if (result.merged.settings) {
        await db.meta.put({ key: META_SETTINGS, value: result.merged.settings });
      }
    }
    return result;
  });
}

export async function resetLocalData(includeSamples = false, notify = true): Promise<void> {
  await db.transaction('rw', db.tasks, db.calendars, db.tags, db.projects, db.meta, async () => {
    await db.tasks.clear();
    await db.calendars.clear();
    await db.tags.clear();
    await db.projects.clear();
    await db.calendars.bulkPut(createDefaultCalendars());
    await db.tags.bulkPut(createDefaultTags());
    if (includeSamples) {
      await db.tasks.bulkPut(createStarterTasks());
    }
    await db.meta.put({ key: META_SETTINGS, value: { ...createDefaultSettings(), updatedAt: nowIso() } });
  });
  if (notify) notifyLocalChange();
}
