import Dexie, { type Table } from 'dexie';
import type { CalendarBucket, MetaEntry, Project, Tag, Task } from '@/types/domain';

export class ProtaskDatabase extends Dexie {
  tasks!: Table<Task, string>;
  calendars!: Table<CalendarBucket, string>;
  tags!: Table<Tag, string>;
  projects!: Table<Project, string>;
  meta!: Table<MetaEntry, string>;

  constructor() {
    super('protask-db');
    this.version(1).stores({
      tasks: 'id, date, completed, archivedAt, deletedAt, updatedAt, priority',
      calendars: 'id, name, deletedAt, updatedAt',
      tags: 'id, name, deletedAt, updatedAt',
      meta: 'key',
    });
    this.version(2).stores({
      tasks: 'id, date, completed, archivedAt, deletedAt, updatedAt, priority, projectId',
      calendars: 'id, name, deletedAt, updatedAt',
      tags: 'id, name, deletedAt, updatedAt',
      projects: 'id, name, archivedAt, deletedAt, updatedAt, order',
      meta: 'key',
    });
  }
}

export const db = new ProtaskDatabase();

export async function ensurePersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const already = await navigator.storage.persisted();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
