import { db, ensurePersistentStorage } from '@/db/database';
import {
  applySnapshot,
  archiveOldCompletedTasks,
  exportSnapshot,
  getSettings,
  getUserProfile,
  initializeDatabase,
  onLocalDataChange,
  resetLocalData,
  setTaskCompleted,
  setUserProfile,
  updateSettings,
} from '@/db/repository';
import { revokeGoogleToken, signInWithGoogle } from '@/lib/auth/googleAuth';
import {
  consumeWidgetLaunchAction,
  drainPendingWidgetSettings,
  drainPendingWidgetToggles,
  hideSplashScreen,
  loadSnapshotFromPreferences,
  mirrorSnapshotToPreferences,
  pushWidgetSnapshot,
  registerBackButtonHandler,
  subscribeWidgetActions,
  syncStatusBarTheme,
  type WidgetActionEvent,
  type WidgetLaunchAction,
  type WidgetPendingSettings,
  type WidgetPendingToggle,
} from '@/lib/mobile/nativeBridge';
import { scheduleTaskReminders } from '@/lib/notifications';
import { syncEngine } from '@/lib/sync/syncEngine';
import type {
  AppSettings,
  CalendarBucket,
  DriveBackupItem,
  DriveSnapshot,
  SyncState,
  Task,
  UserProfile,
} from '@/types/domain';

export interface WorkspaceBootResult {
  user: UserProfile | null;
  settings: AppSettings;
  dispose: () => void;
}

export interface WorkspaceSessionDeps {
  initializeDatabase: () => Promise<void>;
  ensurePersistentStorage: () => Promise<boolean>;
  getTaskCount: () => Promise<number>;
  getTaskById: (id: string) => Promise<Task | undefined>;
  loadBackupSnapshot: () => Promise<DriveSnapshot | null>;
  mirrorSnapshot: (snapshot: DriveSnapshot) => Promise<void>;
  exportSnapshot: () => Promise<DriveSnapshot>;
  applySnapshot: (snapshot: DriveSnapshot, notify?: boolean) => Promise<void>;
  resetLocalData: (includeSamples?: boolean, notify?: boolean) => Promise<void>;
  archiveOldCompletedTasks: (days: number) => Promise<number>;
  getUserProfile: () => Promise<UserProfile | null>;
  setUserProfile: (profile: UserProfile | null) => Promise<void>;
  getSettings: () => Promise<AppSettings>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  setTaskCompleted: (id: string, completed: boolean) => Promise<{ task: Task; spawned?: Task } | undefined>;
  onLocalDataChange: (listener: () => void) => () => void;
  hideSplashScreen: () => Promise<void>;
  syncStatusBarTheme: (dark: boolean) => Promise<void>;
  registerBackButtonHandler: (onBack: () => boolean) => Promise<() => void>;
  scheduleTaskReminders: (
    tasks: Task[],
    settings: AppSettings,
    onInAppNotify?: (title: string, body: string) => void
  ) => Promise<void>;
  pushWidgetSnapshot: (tasks: Task[], calendars: CalendarBucket[], settings: AppSettings) => Promise<void>;
  drainPendingWidgetToggles: () => Promise<WidgetPendingToggle[]>;
  drainPendingWidgetSettings: () => Promise<WidgetPendingSettings | null>;
  consumeWidgetLaunchAction: () => Promise<WidgetLaunchAction | null>;
  subscribeWidgetActions: (onAction: (event: WidgetActionEvent) => void) => Promise<() => void>;
  signInWithGoogle: () => Promise<UserProfile>;
  revokeGoogleToken: (accessToken?: string, refreshToken?: string) => void;
  sync: {
    getState: () => SyncState;
    subscribe: (listener: (state: SyncState) => void) => () => void;
    hydrate: () => Promise<void>;
    markDirtyAndSchedule: (delayMs?: number) => void;
    clearPendingAfterLocalReset: () => Promise<void>;
    resetForLogout: () => Promise<void>;
    startPolling: (intervalMs?: number) => void;
    stopPolling: () => void;
    syncNow: (forceBackup?: boolean, manual?: boolean, silent?: boolean) => Promise<boolean>;
    fetchBackups: () => Promise<DriveBackupItem[]>;
    restoreFromBackup: (backupId: string) => Promise<DriveSnapshot>;
  };
}

const defaultDeps: WorkspaceSessionDeps = {
  initializeDatabase,
  ensurePersistentStorage,
  getTaskCount: () => db.tasks.count(),
  getTaskById: (id) => db.tasks.get(id),
  loadBackupSnapshot: loadSnapshotFromPreferences,
  mirrorSnapshot: mirrorSnapshotToPreferences,
  exportSnapshot,
  applySnapshot,
  resetLocalData,
  archiveOldCompletedTasks,
  getUserProfile,
  setUserProfile,
  getSettings,
  updateSettings,
  setTaskCompleted,
  onLocalDataChange,
  hideSplashScreen,
  syncStatusBarTheme,
  registerBackButtonHandler,
  scheduleTaskReminders,
  pushWidgetSnapshot,
  drainPendingWidgetToggles,
  drainPendingWidgetSettings,
  consumeWidgetLaunchAction,
  subscribeWidgetActions,
  signInWithGoogle: () => signInWithGoogle('select_account'),
  revokeGoogleToken,
  sync: syncEngine,
};

export interface WorkspaceWidgetCallbacks {
  onSettingsChanged: (settings: AppSettings) => void;
  onLaunchAction: (action: WidgetLaunchAction) => void;
}

export class WorkspaceSession {
  private readonly deps: WorkspaceSessionDeps;
  private mirrorTimer: ReturnType<typeof setTimeout> | null = null;
  private widgetPushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: WorkspaceSessionDeps = defaultDeps) {
    this.deps = deps;
  }

  getSyncState(): SyncState {
    return this.deps.sync.getState();
  }

  async boot(onSyncState: (state: SyncState) => void): Promise<WorkspaceBootResult> {
    await this.deps.initializeDatabase();
    void this.deps.ensurePersistentStorage();

    // Recover from Preferences mirror if Android WebView evicted IndexedDB
    const currentTaskCount = await this.deps.getTaskCount();
    if (currentTaskCount === 0) {
      const backup = await this.deps.loadBackupSnapshot();
      if (backup && backup.tasks.length > 0) {
        await this.deps.applySnapshot(backup, false);
      }
    }

    const [user, settings] = await Promise.all([
      this.deps.getUserProfile(),
      this.deps.getSettings(),
    ]);
    await this.deps.archiveOldCompletedTasks(settings.autoArchiveDays);
    await this.deps.sync.hydrate();

    const unsubSync = this.deps.sync.subscribe(onSyncState);
    const unsubLocal = this.deps.onLocalDataChange(() => {
      this.deps.sync.markDirtyAndSchedule(800);
      this.scheduleMirrorSnapshot();
    });

    void this.deps.hideSplashScreen();
    this.deps.sync.startPolling(15_000);
    if (user?.mode === 'google') {
      void this.deps.sync.syncNow(false, false);
    }

    const onOnline = () => void this.deps.sync.syncNow(false, false);
    const onFocus = () => void this.deps.sync.syncNow(false, false, true);
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void this.deps.sync.syncNow(false, false, true);
      }
    };

    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      window.addEventListener('online', onOnline);
      window.addEventListener('focus', onFocus);
      document.addEventListener('visibilitychange', onVis);
    }

    const dispose = () => {
      unsubLocal();
      unsubSync();
      this.deps.sync.stopPolling();
      if (this.mirrorTimer) {
        clearTimeout(this.mirrorTimer);
        this.mirrorTimer = null;
      }
      if (this.widgetPushTimer) {
        clearTimeout(this.widgetPushTimer);
        this.widgetPushTimer = null;
      }
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('focus', onFocus);
        document.removeEventListener('visibilitychange', onVis);
      }
    };

    return { user, settings, dispose };
  }

  scheduleMirrorSnapshot(delayMs = 350): void {
    if (this.mirrorTimer) clearTimeout(this.mirrorTimer);
    this.mirrorTimer = setTimeout(() => {
      this.mirrorTimer = null;
      void this.deps.exportSnapshot().then((snap) => this.deps.mirrorSnapshot(snap));
    }, delayMs);
  }

  scheduleWidgetPush(tasks: Task[], calendars: CalendarBucket[], settings: AppSettings, delayMs = 350): void {
    if (this.widgetPushTimer) clearTimeout(this.widgetPushTimer);
    this.widgetPushTimer = setTimeout(() => {
      this.widgetPushTimer = null;
      void this.deps.pushWidgetSnapshot(tasks, calendars, settings);
    }, delayMs);
  }

  async reconcilePendingWidgetChanges(
    onSettingsChanged: (settings: AppSettings) => void
  ): Promise<void> {
    const [toggles, pendingSettings] = await Promise.all([
      this.deps.drainPendingWidgetToggles(),
      this.deps.drainPendingWidgetSettings(),
    ]);

    for (const toggle of toggles) {
      const existing = await this.deps.getTaskById(toggle.id);
      if (existing && !existing.deletedAt && existing.completed !== toggle.completed) {
        await this.deps.setTaskCompleted(toggle.id, toggle.completed);
      }
    }

    if (pendingSettings && Object.keys(pendingSettings).length > 0) {
      const updated = await this.deps.updateSettings(pendingSettings);
      onSettingsChanged(updated);
    }
  }

  async attachWidgetBridge(callbacks: WorkspaceWidgetCallbacks): Promise<() => void> {
    await this.reconcilePendingWidgetChanges(callbacks.onSettingsChanged);
    const launch = await this.deps.consumeWidgetLaunchAction();
    if (launch) {
      callbacks.onLaunchAction(launch);
    }

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void this.reconcilePendingWidgetChanges(callbacks.onSettingsChanged);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }

    const unsubWidget = await this.deps.subscribeWidgetActions((event) => {
      if (event.action === 'toggle_task') {
        void this.reconcilePendingWidgetChanges(callbacks.onSettingsChanged);
      } else {
        callbacks.onLaunchAction({ action: event.action, taskId: event.taskId ?? null });
      }
    });

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
      unsubWidget();
    };
  }

  async syncTheme(dark: boolean): Promise<void> {
    await this.deps.syncStatusBarTheme(dark);
  }

  async attachBackButton(onBack: () => boolean): Promise<() => void> {
    return this.deps.registerBackButtonHandler(onBack);
  }

  async syncReminders(
    tasks: Task[],
    settings: AppSettings,
    onInAppNotify?: (title: string, body: string) => void
  ): Promise<void> {
    await this.deps.scheduleTaskReminders(tasks, settings, onInAppNotify);
  }

  async getTaskForEdit(taskId: string): Promise<Task | null> {
    const target = await this.deps.getTaskById(taskId);
    return target && !target.deletedAt ? target : null;
  }

  async loginWithGoogle(): Promise<UserProfile> {
    const profile = await this.deps.signInWithGoogle();
    await this.deps.setUserProfile(profile);
    this.deps.sync.startPolling(15_000);
    void this.deps.sync.syncNow(true);
    return profile;
  }

  async continueLocally(): Promise<UserProfile> {
    const profile: UserProfile = { mode: 'local', name: 'Local User' };
    await this.deps.setUserProfile(profile);
    return profile;
  }

  async logout(currentUser: UserProfile | null): Promise<void> {
    if (currentUser?.mode === 'google') {
      this.deps.revokeGoogleToken(currentUser.accessToken, currentUser.refreshToken);
    }
    await this.deps.sync.resetForLogout();
    await this.deps.setUserProfile(null);
  }

  async syncNow(forceBackup = false): Promise<{ ok: boolean; error: string | null }> {
    const ok = await this.deps.sync.syncNow(forceBackup);
    return { ok, error: this.deps.sync.getState().error };
  }

  async fetchBackups(): Promise<DriveBackupItem[]> {
    return this.deps.sync.fetchBackups();
  }

  async restoreBackup(backupId: string): Promise<AppSettings> {
    const snapshot = await this.deps.sync.restoreFromBackup(backupId);
    await this.deps.mirrorSnapshot(snapshot);
    return this.deps.getSettings();
  }

  async exportData(): Promise<DriveSnapshot> {
    return this.deps.exportSnapshot();
  }

  async importData(snapshot: DriveSnapshot): Promise<AppSettings> {
    await this.deps.applySnapshot(snapshot, true);
    return this.deps.getSettings();
  }

  async resetData(includeSamples = false): Promise<AppSettings> {
    if (this.mirrorTimer) {
      clearTimeout(this.mirrorTimer);
      this.mirrorTimer = null;
    }
    await this.deps.resetLocalData(includeSamples, false);
    await this.deps.sync.clearPendingAfterLocalReset();
    const snapshot = await this.deps.exportSnapshot();
    await this.deps.mirrorSnapshot(snapshot);
    return this.deps.getSettings();
  }
}

export function createWorkspaceSession(deps?: WorkspaceSessionDeps): WorkspaceSession {
  return new WorkspaceSession(deps);
}

export const workspaceSession = createWorkspaceSession();
