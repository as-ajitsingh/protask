import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import {
  createSyncEngine,
  type SyncEnvironment,
  type SyncMetaRecord,
  type SyncRemoteAdapter,
  type SyncStoreAdapter,
} from '@/lib/sync/syncEngine';
import type { DriveBackupItem, DriveSnapshot, Task, UserProfile } from '@/types/domain';

function makeTask(id: string, title: string, updatedAt: string, deletedAt: string | null = null): Task {
  return {
    id,
    title,
    description: '',
    calendarIds: [],
    tagIds: [],
    date: '2026-12-23',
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

function makeSnapshot(tasks: Task[], settingsUpdatedAt = '2026-12-20T10:00:00.000Z'): DriveSnapshot {
  return {
    schemaVersion: 1,
    exportedAt: settingsUpdatedAt,
    deviceId: 'dev-test',
    tasks,
    calendars: [],
    tags: [],
    settings: { ...createDefaultSettings(), updatedAt: settingsUpdatedAt },
  };
}

function createFakeStore(opts?: {
  user?: UserProfile | null;
  snapshot?: DriveSnapshot;
  meta?: Partial<SyncMetaRecord>;
}) {
  let user: UserProfile | null = opts?.user ?? {
    mode: 'google',
    email: 'test@example.com',
    accessToken: 'tok-1',
    expiresAt: Date.parse('2026-12-23T05:00:00.000Z'),
  };
  let snapshot: DriveSnapshot = opts?.snapshot ?? makeSnapshot([]);
  let meta: SyncMetaRecord = {
    driveFileId: null,
    driveFolderId: null,
    driveBackupsFolderId: null,
    lastRemoteModifiedTime: null,
    localDirty: false,
    lastSyncedAt: null,
    lastBackupAt: null,
    ...opts?.meta,
  };
  let applyCount = 0;

  const store: SyncStoreAdapter = {
    exportSnapshot: async () => structuredClone(snapshot),
    applySnapshot: async (next) => {
      applyCount += 1;
      snapshot = structuredClone(next);
    },
    getDeviceId: async () => 'dev-local',
    getSyncMeta: async () => ({ ...meta }),
    setSyncMeta: async (patch) => {
      meta = { ...meta, ...patch };
    },
    getUserProfile: async () => user,
    setUserProfile: async (next) => {
      user = next;
    },
  };

  return {
    store,
    getSnapshot: () => snapshot,
    setSnapshot: (next: DriveSnapshot) => {
      snapshot = next;
    },
    getMeta: () => meta,
    getUser: () => user,
    getApplyCount: () => applyCount,
  };
}

class FakeAuthError extends Error {}

function createFakeRemote(initial?: {
  fileId?: string;
  modifiedTime?: string;
  trashed?: boolean;
  snapshot?: DriveSnapshot;
  backups?: DriveBackupItem[];
}) {
  const files = new Map<string, { snapshot: DriveSnapshot; modifiedTime: string; trashed: boolean }>();
  if (initial?.fileId && initial.snapshot) {
    files.set(initial.fileId, {
      snapshot: structuredClone(initial.snapshot),
      modifiedTime: initial.modifiedTime ?? '2026-12-23T01:00:00.000Z',
      trashed: Boolean(initial.trashed),
    });
  }
  const calls = {
    metadata: 0,
    ensureFolders: 0,
    findDataFile: 0,
    download: 0,
    upload: 0,
    saveBackup: 0,
  };
  let nextModified = '2026-12-23T02:00:00.000Z';
  let onUpload: (() => void) | null = null;
  let throwOnMetadata: unknown = null;

  const remote: SyncRemoteAdapter = {
    getFileMetadata: async (_token, fileId) => {
      calls.metadata += 1;
      if (throwOnMetadata) throw throwOnMetadata;
      const f = files.get(fileId);
      if (!f) return null;
      return { id: fileId, modifiedTime: f.modifiedTime, trashed: f.trashed };
    },
    ensureFolders: async (_token, folderId, backupsFolderId) => {
      calls.ensureFolders += 1;
      return {
        folderId: folderId ?? 'folder-1',
        backupsFolderId: backupsFolderId ?? 'backups-1',
      };
    },
    findDataFile: async () => {
      calls.findDataFile += 1;
      for (const [id, f] of files.entries()) {
        if (!f.trashed) return { id, modifiedTime: f.modifiedTime };
      }
      return null;
    },
    downloadSnapshot: async (_token, fileId) => {
      calls.download += 1;
      const f = files.get(fileId);
      if (!f) throw new Error(`Missing remote file ${fileId}`);
      return structuredClone(f.snapshot);
    },
    uploadSnapshot: async (_token, _folderId, fileId, snapshot) => {
      calls.upload += 1;
      onUpload?.();
      const id = fileId ?? 'file-new';
      files.set(id, { snapshot: structuredClone(snapshot), modifiedTime: nextModified, trashed: false });
      return { id, modifiedTime: nextModified };
    },
    listBackups: async () => initial?.backups ?? [],
    saveRollingBackup: async (_token, _backupsFolderId, snapshot) => {
      calls.saveBackup += 1;
      files.set(`backup-${calls.saveBackup}`, {
        snapshot: structuredClone(snapshot),
        modifiedTime: nextModified,
        trashed: false,
      });
    },
    isAuthError: (err) => err instanceof FakeAuthError,
  };

  return {
    remote,
    calls,
    files,
    setNextModified: (m: string) => {
      nextModified = m;
    },
    setOnUpload: (fn: (() => void) | null) => {
      onUpload = fn;
    },
    setThrowOnMetadata: (err: unknown) => {
      throwOnMetadata = err;
    },
  };
}

function createFakeEnv(overrides?: Partial<SyncEnvironment>): SyncEnvironment {
  let now = Date.parse('2026-12-23T01:30:00.000Z');
  return {
    isOnline: () => true,
    isPageActive: () => true,
    nowMs: () => now,
    nowIso: () => {
      now += 1;
      return new Date(now).toISOString();
    },
    isTokenExpired: (u) => !u.accessToken || (u.expiresAt !== undefined && now >= u.expiresAt - 60_000),
    refreshToken: async () => null,
    ...overrides,
  };
}

describe('SyncEngine (via store and remote seams)', () => {
  it('stays idle for local-mode users', async () => {
    const fakeStore = createFakeStore({ user: { mode: 'local', name: 'Local' } });
    const fakeRemote = createFakeRemote();
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(false);
    expect(engine.getState().status).toBe('idle');
    expect(fakeRemote.calls.metadata).toBe(0);
  });

  it('reports offline without touching remote', async () => {
    const fakeStore = createFakeStore();
    const fakeRemote = createFakeRemote();
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv({ isOnline: () => false }),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(false);
    expect(engine.getState().status).toBe('offline');
    expect(fakeRemote.calls.metadata).toBe(0);
  });

  it('short-circuits in 1 metadata call when remote and local are unchanged', async () => {
    const fakeStore = createFakeStore({
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: false,
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:00:00.000Z',
      snapshot: makeSnapshot([]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(engine.getState().status).toBe('synced');
    expect(fakeRemote.calls.metadata).toBe(1);
    expect(fakeRemote.calls.download).toBe(0);
    expect(fakeRemote.calls.upload).toBe(0);
  });

  it('fast-pushes local changes without downloading when remote is unchanged', async () => {
    const localTask = makeTask('t1', 'Local edit', '2026-12-23T01:15:00.000Z');
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([localTask]),
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: true,
        lastBackupAt: '2026-12-23T01:25:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:00:00.000Z',
      snapshot: makeSnapshot([]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(fakeRemote.calls.download).toBe(0);
    expect(fakeRemote.calls.upload).toBe(1);
    expect(fakeStore.getMeta().localDirty).toBe(false);
    expect(fakeRemote.files.get('file-1')?.snapshot.tasks.map((t) => t.id)).toEqual(['t1']);
  });

  it('merges remote and local divergence and applies remote updates locally', async () => {
    const localTask = makeTask('t-local', 'Local', '2026-12-23T01:10:00.000Z');
    const remoteTask = makeTask('t-remote', 'Remote', '2026-12-23T01:20:00.000Z');
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([localTask]),
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: true,
        lastBackupAt: '2026-12-23T01:25:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:21:00.000Z',
      snapshot: makeSnapshot([remoteTask]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(fakeRemote.calls.download).toBe(1);
    expect(fakeRemote.calls.upload).toBe(1);
    expect(fakeStore.getApplyCount()).toBe(1);
    expect(fakeStore.getSnapshot().tasks.map((t) => t.id).sort()).toEqual(['t-local', 't-remote']);
    expect(fakeRemote.files.get('file-1')?.snapshot.tasks.map((t) => t.id).sort()).toEqual([
      't-local',
      't-remote',
    ]);
  });

  it('recovers by creating a new remote file when cached file was trashed', async () => {
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([makeTask('t1', 'Keep me', '2026-12-23T01:00:00.000Z')]),
      meta: {
        driveFileId: 'file-deleted',
        driveFolderId: 'folder-old',
        lastRemoteModifiedTime: '2026-12-23T00:00:00.000Z',
        lastBackupAt: '2026-12-23T01:25:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-deleted',
      trashed: true,
      snapshot: makeSnapshot([]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(fakeRemote.calls.ensureFolders).toBeGreaterThanOrEqual(1);
    expect(fakeRemote.calls.findDataFile).toBe(1);
    expect(fakeRemote.calls.upload).toBe(1);
    expect(fakeStore.getMeta().driveFileId).toBe('file-new');
  });

  it('keeps localDirty=true and reschedules when edited mid-sync', async () => {
    vi.useFakeTimers();
    try {
      const fakeStore = createFakeStore({
        snapshot: makeSnapshot([makeTask('t1', 'First', '2026-12-23T01:00:00.000Z')]),
        meta: {
          driveFileId: 'file-1',
          driveFolderId: 'folder-1',
          lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
          localDirty: true,
          lastBackupAt: '2026-12-23T01:25:00.000Z',
        },
      });
      const fakeRemote = createFakeRemote({
        fileId: 'file-1',
        modifiedTime: '2026-12-23T01:00:00.000Z',
        snapshot: makeSnapshot([]),
      });
      const engine = createSyncEngine({
        store: fakeStore.store,
        remote: fakeRemote.remote,
        env: createFakeEnv(),
      });
      fakeRemote.setOnUpload(() => {
        fakeRemote.setOnUpload(null);
        engine.markDirtyAndSchedule(800);
      });

      const ok = await engine.syncNow();
      expect(ok).toBe(true);
      expect(fakeStore.getMeta().localDirty).toBe(true);
      engine.stopPolling();
    } finally {
      vi.useRealTimers();
    }
  });

  it('transitions to auth-required when remote throws auth error', async () => {
    const fakeStore = createFakeStore({
      meta: { driveFileId: 'file-1', driveFolderId: 'folder-1' },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      snapshot: makeSnapshot([]),
    });
    fakeRemote.setThrowOnMetadata(new FakeAuthError('Token revoked'));
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(false);
    expect(engine.getState().status).toBe('auth-required');
    expect(engine.getState().error).toBe('Token revoked');
  });

  it('restores from backup and returns the restored snapshot', async () => {
    const backupSnap = makeSnapshot([makeTask('t-backup', 'Restored', '2026-12-22T12:00:00.000Z')]);
    const fakeStore = createFakeStore({
      meta: { driveFileId: 'file-1', driveFolderId: 'folder-1' },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'backup-42',
      snapshot: backupSnap,
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const restored = await engine.restoreFromBackup('backup-42');
    expect(restored.tasks.map((t) => t.id)).toEqual(['t-backup']);
    expect(fakeStore.getSnapshot().tasks.map((t) => t.id)).toEqual(['t-backup']);
    expect(fakeRemote.calls.upload).toBe(1);
    expect(engine.getState().status).toBe('synced');
    expect(fakeStore.getMeta().localDirty).toBe(false);
  });

  it('forces full merge instead of fast-push after clearPendingAfterLocalReset', async () => {
    const remoteTask = makeTask('t-remote', 'Keep on Drive', '2026-12-23T01:00:00.000Z');
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([]),
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: true,
        lastBackupAt: '2026-12-23T01:25:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:00:00.000Z',
      snapshot: makeSnapshot([remoteTask]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    await engine.clearPendingAfterLocalReset();
    expect(fakeStore.getMeta().localDirty).toBe(false);
    expect(fakeStore.getMeta().lastRemoteModifiedTime).toBeNull();

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(fakeRemote.calls.download).toBe(1);
    expect(fakeStore.getSnapshot().tasks.map((t) => t.id)).toEqual(['t-remote']);
  });

  it('preserves local edits made while full-merge download is in flight', async () => {
    const initialLocal = makeTask('t-initial', 'Initial', '2026-12-23T01:00:00.000Z');
    const concurrentLocal = makeTask('t-concurrent', 'Edited mid-download', '2026-12-23T01:25:00.000Z');
    const remoteTask = makeTask('t-remote', 'Remote', '2026-12-23T01:20:00.000Z');
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([initialLocal]),
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: false,
        lastBackupAt: '2026-12-23T01:25:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:21:00.000Z',
      snapshot: makeSnapshot([remoteTask]),
    });
    const origDownload = fakeRemote.remote.downloadSnapshot;
    fakeRemote.remote.downloadSnapshot = async (token, fileId) => {
      const snap = await origDownload(token, fileId);
      // Simulate user adding a task while remote download was in flight
      fakeStore.setSnapshot(makeSnapshot([initialLocal, concurrentLocal]));
      return snap;
    };

    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(true);
    expect(fakeStore.getSnapshot().tasks.map((t) => t.id).sort()).toEqual([
      't-concurrent',
      't-initial',
      't-remote',
    ]);
    expect(fakeRemote.files.get('file-1')?.snapshot.tasks.map((t) => t.id).sort()).toEqual([
      't-concurrent',
      't-initial',
      't-remote',
    ]);
  });

  it('clears Drive metadata and aborts in-flight sync persistence on logout', async () => {
    const fakeStore = createFakeStore({
      snapshot: makeSnapshot([makeTask('t1', 'First', '2026-12-23T01:00:00.000Z')]),
      meta: {
        driveFileId: 'file-1',
        driveFolderId: 'folder-1',
        driveBackupsFolderId: 'backups-1',
        lastRemoteModifiedTime: '2026-12-23T01:00:00.000Z',
        localDirty: true,
        lastSyncedAt: '2026-12-23T01:00:00.000Z',
        lastBackupAt: '2026-12-23T01:00:00.000Z',
      },
    });
    const fakeRemote = createFakeRemote({
      fileId: 'file-1',
      modifiedTime: '2026-12-23T01:20:00.000Z',
      snapshot: makeSnapshot([]),
    });
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv(),
    });

    const origDownload = fakeRemote.remote.downloadSnapshot;
    fakeRemote.remote.downloadSnapshot = async (token, fileId) => {
      const snap = await origDownload(token, fileId);
      await engine.resetForLogout();
      return snap;
    };

    const ok = await engine.syncNow();
    expect(ok).toBe(false);
    expect(fakeStore.getMeta()).toEqual({
      driveFileId: null,
      driveFolderId: null,
      driveBackupsFolderId: null,
      lastRemoteModifiedTime: null,
      localDirty: false,
      lastSyncedAt: null,
      lastBackupAt: null,
    });
    expect(engine.getState().status).toBe('idle');
    expect(engine.getState().driveFileId).toBeNull();
  });

  it('emits retryable error instead of auth-required when token refresh fails transiently', async () => {
    const fakeStore = createFakeStore({
      user: {
        mode: 'google',
        email: 'test@example.com',
        accessToken: 'expired-tok',
        refreshToken: 'ref-1',
        expiresAt: Date.parse('2026-12-23T00:00:00.000Z'),
      },
    });
    const fakeRemote = createFakeRemote();
    const engine = createSyncEngine({
      store: fakeStore.store,
      remote: fakeRemote.remote,
      env: createFakeEnv({
        refreshToken: async () => {
          throw new Error('Token refresh failed transiently (503)');
        },
      }),
    });

    const ok = await engine.syncNow();
    expect(ok).toBe(false);
    expect(engine.getState().status).toBe('error');
    expect(engine.getState().error).toContain('503');
  });
});
