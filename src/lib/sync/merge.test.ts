import { describe, expect, it } from 'vitest';
import { mergeById, mergeSnapshots } from '@/lib/sync/merge';
import { createDefaultSettings } from '@/lib/defaults';
import type { DriveSnapshot, Task } from '@/types/domain';

function makeTask(id: string, title: string, updatedAt: string, deletedAt: string | null = null): Task {
  return {
    id,
    title,
    description: '',
    calendarIds: [],
    tagIds: [],
    date: '2026-12-21',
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
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt,
    deletedAt,
  };
}

describe('mergeById (LWW + tombstones)', () => {
  it('merges disjoint local and remote tasks and flags push', () => {
    const local = [makeTask('1', 'Local', '2026-12-21T10:00:00.000Z')];
    const remote = [makeTask('2', 'Remote', '2026-12-21T10:00:00.000Z')];

    const res = mergeById(local, remote);
    expect(res.merged).toHaveLength(2);
    expect(res.localNeedsPush).toBe(true);
  });

  it('keeps the newer updatedAt record when both sides edited the same id', () => {
    const local = [makeTask('1', 'Newer Local', '2026-12-21T12:00:00.000Z')];
    const remote = [makeTask('1', 'Older Remote', '2026-12-21T11:00:00.000Z')];

    const res = mergeById(local, remote);
    expect(res.merged[0].title).toBe('Newer Local');
    expect(res.localNeedsPush).toBe(true);
    expect(res.remoteHadUpdates).toBe(false);
  });

  it('preserves soft-delete tombstone when deletion is newer', () => {
    const local = [makeTask('1', 'Alive', '2026-12-21T09:00:00.000Z', null)];
    const remote = [makeTask('1', 'Alive', '2026-12-21T10:00:00.000Z', '2026-12-21T10:00:00.000Z')];

    const res = mergeById(local, remote);
    expect(res.merged[0].deletedAt).toBe('2026-12-21T10:00:00.000Z');
    expect(res.localNeedsPush).toBe(false);
    expect(res.remoteHadUpdates).toBe(true);
  });

  it('reports remoteHadUpdates=false when both sides match identically', () => {
    const local = [makeTask('1', 'Same', '2026-12-21T10:00:00.000Z')];
    const remote = [makeTask('1', 'Same', '2026-12-21T10:00:00.000Z')];

    const res = mergeById(local, remote);
    expect(res.localNeedsPush).toBe(false);
    expect(res.remoteHadUpdates).toBe(false);
  });

  it('merges full snapshots and keeps newer settings', () => {
    const localSettings = { ...createDefaultSettings(), theme: 'dark' as const, updatedAt: '2026-12-21T15:00:00.000Z' };
    const remoteSettings = { ...createDefaultSettings(), theme: 'light' as const, updatedAt: '2026-12-21T12:00:00.000Z' };
    const local: DriveSnapshot = {
      schemaVersion: 1,
      exportedAt: '2026-12-21T15:00:00.000Z',
      deviceId: 'dev-a',
      tasks: [makeTask('a', 'A', '2026-12-21T15:00:00.000Z')],
      calendars: [],
      tags: [],
      settings: localSettings,
    };
    const remote: DriveSnapshot = {
      schemaVersion: 1,
      exportedAt: '2026-12-21T12:00:00.000Z',
      deviceId: 'dev-b',
      tasks: [makeTask('b', 'B', '2026-12-21T12:00:00.000Z')],
      calendars: [],
      tags: [],
      settings: remoteSettings,
    };

    const res = mergeSnapshots(local, remote, 'dev-a');
    expect(res.merged.settings.theme).toBe('dark');
    expect(res.merged.tasks.map((t) => t.id).sort()).toEqual(['a', 'b']);
    expect(res.merged.projects).toEqual([]);
    expect(res.localNeedsPush).toBe(true);
  });

  it('merges projects across v1 and v2 snapshots using LWW', () => {
    const baseSettings = { ...createDefaultSettings(), updatedAt: '2026-12-21T10:00:00.000Z' };
    const local: DriveSnapshot = {
      schemaVersion: 2,
      exportedAt: '2026-12-21T12:00:00.000Z',
      deviceId: 'dev-a',
      tasks: [],
      calendars: [],
      tags: [],
      projects: [
        {
          id: 'p1',
          name: 'Shopping',
          description: '',
          color: '#10b981',
          icon: '🛒',
          archivedAt: null,
          order: 1,
          createdAt: '2026-12-20T00:00:00.000Z',
          updatedAt: '2026-12-21T12:00:00.000Z',
          deletedAt: null,
        },
      ],
      settings: baseSettings,
    };
    const remote: DriveSnapshot = {
      schemaVersion: 1,
      exportedAt: '2026-12-21T11:00:00.000Z',
      deviceId: 'dev-b',
      tasks: [],
      calendars: [],
      tags: [],
      settings: baseSettings,
    };

    const res = mergeSnapshots(local, remote, 'dev-a');
    expect(res.merged.schemaVersion).toBe(2);
    expect(res.merged.projects?.map((p) => p.name)).toEqual(['Shopping']);
    expect(res.localNeedsPush).toBe(true);
  });

  it('converges deterministically on equal timestamps ignoring key order', () => {
    const a = { id: '1', title: 'Same', createdAt: '2026-12-20T10:00:00.000Z', updatedAt: '2026-12-21T10:00:00.000Z', deletedAt: null };
    const b = { deletedAt: null, updatedAt: '2026-12-21T10:00:00.000Z', title: 'Same', createdAt: '2026-12-20T10:00:00.000Z', id: '1' };
    const res = mergeById([a], [b]);
    expect(res.remoteHadUpdates).toBe(false);

    const sLocal = { ...createDefaultSettings(), theme: 'light' as const, updatedAt: '2026-12-21T10:00:00.000Z' };
    const sRemote = { ...createDefaultSettings(), theme: 'dark' as const, updatedAt: '2026-12-21T10:00:00.000Z' };
    const snapRes = mergeSnapshots(
      { schemaVersion: 2, exportedAt: '2026-12-21T10:00:00.000Z', deviceId: 'a', tasks: [], calendars: [], tags: [], projects: [], settings: sLocal },
      { schemaVersion: 2, exportedAt: '2026-12-21T10:00:00.000Z', deviceId: 'b', tasks: [], calendars: [], tags: [], projects: [], settings: sRemote },
      'a'
    );
    expect(snapRes.merged.settings.theme).toBe('dark');
    expect(snapRes.remoteHadUpdates).toBe(true);
  });
});
