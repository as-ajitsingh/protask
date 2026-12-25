import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '@/lib/defaults';
import { createWorkspaceSession, type WorkspaceSessionDeps } from '@/lib/workspaceSession';
import type { DriveSnapshot, Task } from '@/types/domain';

function makeTask(id: string, completed = false): Task {
  return {
    id,
    title: `Task ${id}`,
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
    completed,
    completedAt: null,
    archivedAt: null,
    order: 1,
    createdAt: '2026-12-20T00:00:00.000Z',
    updatedAt: '2026-12-20T00:00:00.000Z',
    deletedAt: null,
  };
}

function makeDeps(overrides?: Partial<WorkspaceSessionDeps>) {
  const settings = createDefaultSettings();
  const snapshot: DriveSnapshot = {
    schemaVersion: 1,
    exportedAt: '2026-12-23T00:00:00.000Z',
    deviceId: 'dev-1',
    tasks: [makeTask('t1', false)],
    calendars: [],
    tags: [],
    settings,
  };
  let localChangeListener: (() => void) | null = null;
  const setTaskCompleted = vi.fn(async (id: string, completed: boolean) => ({
    task: makeTask(id, completed),
  }));
  const mirrorSnapshot = vi.fn(async () => {});
  const applySnapshot = vi.fn(async () => {});

  const deps: WorkspaceSessionDeps = {
    initializeDatabase: vi.fn(async () => {}),
    ensurePersistentStorage: vi.fn(async () => true),
    getTaskCount: vi.fn(async () => 1),
    getTaskById: vi.fn(async (id: string) => makeTask(id, false)),
    loadBackupSnapshot: vi.fn(async () => null),
    mirrorSnapshot,
    exportSnapshot: vi.fn(async () => snapshot),
    applySnapshot,
    resetLocalData: vi.fn(async () => {}),
    archiveOldCompletedTasks: vi.fn(async () => 0),
    getUserProfile: vi.fn(async () => ({ mode: 'local' as const, name: 'Local' })),
    setUserProfile: vi.fn(async () => {}),
    getSettings: vi.fn(async () => settings),
    updateSettings: vi.fn(async (patch) => ({ ...settings, ...patch })),
    setTaskCompleted,
    onLocalDataChange: (listener) => {
      localChangeListener = listener;
      return () => {
        localChangeListener = null;
      };
    },
    hideSplashScreen: vi.fn(async () => {}),
    syncStatusBarTheme: vi.fn(async () => {}),
    registerBackButtonHandler: vi.fn(async () => () => {}),
    scheduleTaskReminders: vi.fn(async () => {}),
    pushWidgetSnapshot: vi.fn(async () => {}),
    drainPendingWidgetToggles: vi.fn(async () => []),
    drainPendingWidgetSettings: vi.fn(async () => null),
    consumeWidgetLaunchAction: vi.fn(async () => null),
    subscribeWidgetActions: vi.fn(async () => () => {}),
    signInWithGoogle: vi.fn(async () => ({ mode: 'google' as const, email: 'a@b.com' })),
    revokeGoogleToken: vi.fn(),
    sync: {
      getState: () => ({ status: 'idle', lastSyncedAt: null, error: null, driveFileId: null, driveFolderId: null }),
      subscribe: vi.fn(() => () => {}),
      hydrate: vi.fn(async () => {}),
      markDirtyAndSchedule: vi.fn(),
      clearPendingAfterLocalReset: vi.fn(async () => {}),
      resetForLogout: vi.fn(async () => {}),
      startPolling: vi.fn(),
      stopPolling: vi.fn(),
      syncNow: vi.fn(async () => true),
      fetchBackups: vi.fn(async () => []),
      restoreFromBackup: vi.fn(async () => snapshot),
    },
    ...overrides,
  };

  return {
    deps,
    setTaskCompleted,
    mirrorSnapshot,
    applySnapshot,
    emitLocalChange: () => localChangeListener?.(),
  };
}

describe('WorkspaceSession', () => {
  it('recovers empty database from Preferences backup during boot', async () => {
    const backup: DriveSnapshot = {
      schemaVersion: 1,
      exportedAt: '2026-12-23T00:00:00.000Z',
      deviceId: 'dev-1',
      tasks: [makeTask('recovered-1')],
      calendars: [],
      tags: [],
      settings: createDefaultSettings(),
    };
    const { deps, applySnapshot } = makeDeps({
      getTaskCount: async () => 0,
      loadBackupSnapshot: async () => backup,
    });
    const session = createWorkspaceSession(deps);
    const res = await session.boot(() => {});

    expect(applySnapshot).toHaveBeenCalledWith(backup, false);
    res.dispose();
  });

  it('reconciles pending widget toggles using target completed state rather than flipping', async () => {
    const { deps, setTaskCompleted } = makeDeps({
      drainPendingWidgetToggles: async () => [
        { id: 't1', completed: true },
        { id: 't2', completed: false },
      ],
      getTaskById: async (id) => makeTask(id, id === 't2' ? false : false),
    });
    const session = createWorkspaceSession(deps);
    await session.reconcilePendingWidgetChanges(() => {});

    expect(setTaskCompleted).toHaveBeenCalledTimes(1);
    expect(setTaskCompleted).toHaveBeenCalledWith('t1', true);
  });

  it('mirrors snapshot and returns refreshed settings on backup restore', async () => {
    const restoredSettings = { ...createDefaultSettings(), theme: 'dark' as const };
    const { deps, mirrorSnapshot } = makeDeps({
      getSettings: async () => restoredSettings,
    });
    const session = createWorkspaceSession(deps);
    const next = await session.restoreBackup('backup-1');

    expect(deps.sync.restoreFromBackup).toHaveBeenCalledWith('backup-1');
    expect(mirrorSnapshot).toHaveBeenCalledTimes(1);
    expect(next.theme).toBe('dark');
  });

  it('debounces local data change mirroring into a single write', async () => {
    vi.useFakeTimers();
    try {
      const { deps, mirrorSnapshot, emitLocalChange } = makeDeps();
      const session = createWorkspaceSession(deps);
      const res = await session.boot(() => {});

      emitLocalChange();
      emitLocalChange();
      emitLocalChange();
      await vi.advanceTimersByTimeAsync(400);

      expect(mirrorSnapshot).toHaveBeenCalledTimes(1);
      res.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('resets local data without triggering dirty sync and mirrors immediately', async () => {
    const emptySnapshot: DriveSnapshot = {
      schemaVersion: 2,
      exportedAt: '2026-12-23T00:00:00.000Z',
      deviceId: 'dev-1',
      tasks: [],
      calendars: [],
      tags: [],
      projects: [],
      settings: createDefaultSettings(),
    };
    const { deps, mirrorSnapshot } = makeDeps({
      exportSnapshot: vi.fn(async () => emptySnapshot),
    });
    const session = createWorkspaceSession(deps);
    await session.resetData(false);

    expect(deps.resetLocalData).toHaveBeenCalledWith(false, false);
    expect(deps.sync.clearPendingAfterLocalReset).toHaveBeenCalledTimes(1);
    expect(deps.sync.markDirtyAndSchedule).not.toHaveBeenCalled();
    expect(mirrorSnapshot).toHaveBeenCalledWith(emptySnapshot);
  });

  it('revokes access and refresh tokens and resets sync state on logout', async () => {
    const { deps } = makeDeps();
    const session = createWorkspaceSession(deps);
    await session.logout({
      mode: 'google',
      email: 'user@example.com',
      accessToken: 'acc-1',
      refreshToken: 'ref-1',
    });

    expect(deps.revokeGoogleToken).toHaveBeenCalledWith('acc-1', 'ref-1');
    expect(deps.sync.resetForLogout).toHaveBeenCalledTimes(1);
    expect(deps.setUserProfile).toHaveBeenCalledWith(null);
  });
});
