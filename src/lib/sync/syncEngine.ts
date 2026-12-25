import {
  applySnapshot,
  exportSnapshot,
  getDeviceId,
  getSyncMeta,
  getUserProfile,
  mergeAndApplySnapshot,
  setSyncMeta,
  setUserProfile,
} from '@/db/repository';
import { isTokenExpired, refreshGoogleAccessToken } from '@/lib/auth/googleAuth';
import {
  DriveAuthError,
  downloadSnapshot,
  ensureProtaskFolders,
  findDataFile,
  getFileMetadata,
  listBackups,
  saveRollingBackup,
  uploadSnapshot,
  type DriveFileMeta,
  type UploadResult,
} from '@/lib/sync/driveClient';
import { mergeSnapshots } from '@/lib/sync/merge';
import type { DriveBackupItem, DriveSnapshot, SyncState, UserProfile } from '@/types/domain';

const BACKUP_INTERVAL_MS = 30 * 60 * 1000;
const DEFAULT_DEBOUNCE_MS = 800;
const AUTO_SYNC_COOLDOWN_MS = 3000;
const POLL_INTERVAL_MS = 15_000;

export interface SyncMetaRecord {
  driveFileId: string | null;
  driveFolderId: string | null;
  driveBackupsFolderId: string | null;
  lastRemoteModifiedTime: string | null;
  localDirty: boolean;
  lastSyncedAt: string | null;
  lastBackupAt: string | null;
}

export interface SyncStoreAdapter {
  exportSnapshot(): Promise<DriveSnapshot>;
  applySnapshot(snapshot: DriveSnapshot, notify?: boolean): Promise<void>;
  mergeAndApplySnapshot?(remoteSnapshot: DriveSnapshot): Promise<{
    merged: DriveSnapshot;
    localNeedsPush: boolean;
    remoteHadUpdates: boolean;
  }>;
  getDeviceId(): Promise<string>;
  getSyncMeta(): Promise<SyncMetaRecord>;
  setSyncMeta(patch: Partial<SyncMetaRecord>): Promise<void>;
  getUserProfile(): Promise<UserProfile | null>;
  setUserProfile(profile: UserProfile | null): Promise<void>;
}

export interface SyncRemoteAdapter {
  getFileMetadata(token: string, fileId: string): Promise<DriveFileMeta | null>;
  ensureFolders(
    token: string,
    cachedFolderId?: string | null,
    cachedBackupsFolderId?: string | null
  ): Promise<{ folderId: string; backupsFolderId: string }>;
  findDataFile(token: string, folderId: string): Promise<{ id: string; modifiedTime: string | null } | null>;
  downloadSnapshot(token: string, fileId: string): Promise<DriveSnapshot>;
  uploadSnapshot(
    token: string,
    folderId: string | null,
    fileId: string | null,
    snapshot: DriveSnapshot
  ): Promise<UploadResult>;
  listBackups(token: string, backupsFolderId: string): Promise<DriveBackupItem[]>;
  saveRollingBackup(token: string, backupsFolderId: string, snapshot: DriveSnapshot): Promise<void>;
  isAuthError(err: unknown): boolean;
}

export interface SyncEnvironment {
  isOnline(): boolean;
  isPageActive(): boolean;
  nowMs(): number;
  nowIso(): string;
  isTokenExpired(user: UserProfile): boolean;
  refreshToken(user: UserProfile): Promise<UserProfile | null>;
}

export interface SyncEngineDeps {
  store: SyncStoreAdapter;
  remote: SyncRemoteAdapter;
  env: SyncEnvironment;
}

type StateListener = (state: SyncState) => void;

export interface SyncEngineInstance {
  getState(): SyncState;
  subscribe(listener: StateListener): () => void;
  hydrate(): Promise<void>;
  markDirtyAndSchedule(delayMs?: number): void;
  scheduleSync(delayMs?: number): void;
  clearPendingAfterLocalReset(): Promise<void>;
  resetForLogout(): Promise<void>;
  startPolling(intervalMs?: number): void;
  stopPolling(): void;
  syncNow(forceBackup?: boolean, manual?: boolean, silent?: boolean): Promise<boolean>;
  fetchBackups(): Promise<DriveBackupItem[]>;
  restoreFromBackup(backupId: string): Promise<DriveSnapshot>;
}

export const defaultStoreAdapter: SyncStoreAdapter = {
  exportSnapshot,
  applySnapshot,
  mergeAndApplySnapshot,
  getDeviceId,
  getSyncMeta,
  setSyncMeta,
  getUserProfile,
  setUserProfile,
};

export const defaultRemoteAdapter: SyncRemoteAdapter = {
  getFileMetadata,
  ensureFolders: ensureProtaskFolders,
  findDataFile,
  downloadSnapshot,
  uploadSnapshot,
  listBackups,
  saveRollingBackup,
  isAuthError: (err) => err instanceof DriveAuthError,
};

export const defaultSyncEnvironment: SyncEnvironment = {
  isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  isPageActive: () => {
    if (typeof document === 'undefined') return true;
    return document.visibilityState === 'visible' && document.hasFocus();
  },
  nowMs: () => Date.now(),
  nowIso: () => new Date().toISOString(),
  isTokenExpired,
  refreshToken: refreshGoogleAccessToken,
};

export class SyncEngine implements SyncEngineInstance {
  private readonly store: SyncStoreAdapter;
  private readonly remote: SyncRemoteAdapter;
  private readonly env: SyncEnvironment;

  private listeners = new Set<StateListener>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private mutationSeq = 0;
  private sessionGen = 0;
  private lastCompletedAtMs = 0;
  private state: SyncState = {
    status: 'idle',
    lastSyncedAt: null,
    error: null,
    driveFileId: null,
    driveFolderId: null,
  };

  constructor(deps: SyncEngineDeps) {
    this.store = deps.store;
    this.remote = deps.remote;
    this.env = deps.env;
  }

  getState(): SyncState {
    return this.state;
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<SyncState>): void {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  private async ensureFreshToken(user: UserProfile): Promise<UserProfile | null> {
    if (!this.env.isTokenExpired(user) && user.accessToken) return user;
    if (!user.refreshToken) return null;
    const refreshed = await this.env.refreshToken(user);
    if (!refreshed) return null;
    await this.store.setUserProfile(refreshed);
    return refreshed;
  }

  async hydrate(): Promise<void> {
    const meta = await this.store.getSyncMeta();
    const user = await this.store.getUserProfile();
    this.emit({
      driveFileId: meta.driveFileId,
      driveFolderId: meta.driveFolderId,
      lastSyncedAt: meta.lastSyncedAt,
      status:
        user?.mode === 'google'
          ? this.env.isTokenExpired(user) && !user.refreshToken
            ? 'auth-required'
            : this.env.isOnline()
              ? 'idle'
              : 'offline'
          : 'idle',
    });
  }

  markDirtyAndSchedule(delayMs = DEFAULT_DEBOUNCE_MS): void {
    this.mutationSeq += 1;
    void this.store.setSyncMeta({ localDirty: true });
    this.scheduleSync(delayMs);
  }

  scheduleSync(delayMs = DEFAULT_DEBOUNCE_MS): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow(false, true);
    }, delayMs);
  }

  async clearPendingAfterLocalReset(): Promise<void> {
    this.mutationSeq += 1;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    await this.store.setSyncMeta({
      localDirty: false,
      lastRemoteModifiedTime: null,
    });
  }

  async resetForLogout(): Promise<void> {
    this.sessionGen += 1;
    this.mutationSeq += 1;
    this.stopPolling();
    this.lastCompletedAtMs = 0;
    await this.store.setSyncMeta({
      driveFileId: null,
      driveFolderId: null,
      driveBackupsFolderId: null,
      lastRemoteModifiedTime: null,
      localDirty: false,
      lastSyncedAt: null,
      lastBackupAt: null,
    });
    this.emit({
      status: 'idle',
      lastSyncedAt: null,
      error: null,
      driveFileId: null,
      driveFolderId: null,
    });
  }

  startPolling(intervalMs = POLL_INTERVAL_MS): void {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      if (!this.env.isPageActive() || !this.env.isOnline()) return;
      void this.syncNow(false, false, true);
    }, intervalMs);
  }

  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  private queueBackgroundBackup(
    token: string,
    folderId: string | null,
    backupsFolderId: string | null,
    snapshot: DriveSnapshot,
    syncedAt: string,
    genAtStart: number
  ): void {
    void (async () => {
      try {
        const folders = await this.remote.ensureFolders(token, folderId, backupsFolderId);
        if (this.sessionGen !== genAtStart) return;
        await this.remote.saveRollingBackup(token, folders.backupsFolderId, snapshot);
        if (this.sessionGen !== genAtStart) return;
        await this.store.setSyncMeta({
          driveFolderId: folders.folderId,
          driveBackupsFolderId: folders.backupsFolderId,
          lastBackupAt: syncedAt,
        });
      } catch {
        // Backup is best-effort and must never break primary sync state
      }
    })();
  }

  async syncNow(forceBackup = false, manual = true, silent = false): Promise<boolean> {
    if (this.running) return false;
    if (!manual && !forceBackup && this.env.nowMs() - this.lastCompletedAtMs < AUTO_SYNC_COOLDOWN_MS) {
      return false;
    }

    let user = await this.store.getUserProfile();
    if (user?.mode !== 'google') {
      this.emit({ status: 'idle', error: null });
      return false;
    }
    if (!this.env.isOnline()) {
      this.emit({ status: 'offline', error: 'You are offline. Changes are saved locally.' });
      return false;
    }
    let freshUser: UserProfile | null;
    try {
      freshUser = await this.ensureFreshToken(user);
    } catch (err) {
      this.emit({
        status: 'error',
        error: err instanceof Error ? err.message : 'Token refresh failed. Will retry automatically.',
      });
      return false;
    }
    if (!freshUser?.accessToken) {
      this.emit({ status: 'auth-required', error: 'Session expired. Reconnect Google to sync.' });
      return false;
    }
    user = freshUser;

    this.running = true;
    const seqAtStart = this.mutationSeq;
    const genAtStart = this.sessionGen;
    const isStaleSession = () => this.sessionGen !== genAtStart;
    if (!silent) {
      this.emit({ status: 'syncing', error: null });
    }

    try {
      const token = freshUser.accessToken;
      if (!token) {
        this.emit({ status: 'auth-required', error: 'Session expired. Reconnect Google to sync.' });
        return false;
      }
      const meta = await this.store.getSyncMeta();
      let folderId = meta.driveFolderId;
      let backupsFolderId = meta.driveBackupsFolderId;
      let fileId = meta.driveFileId;
      let remoteModifiedTime = meta.lastRemoteModifiedTime;
      const localDirty = meta.localDirty;

      let finalSnapshot: DriveSnapshot | null = null;
      let remoteChanged = true;

      // FAST PATH: single tiny metadata check when fileId is cached
      if (fileId) {
        const remoteMeta = await this.remote.getFileMetadata(token, fileId);
        if (isStaleSession()) return false;
        if (!remoteMeta || remoteMeta.trashed) {
          // File was deleted/trashed in Drive — fall back to folder recovery
          fileId = null;
          folderId = null;
          backupsFolderId = null;
          remoteModifiedTime = null;
        } else {
          remoteChanged =
            !remoteModifiedTime || remoteMeta.modifiedTime !== remoteModifiedTime;
          if (!remoteChanged && !localDirty && !forceBackup) {
            const syncedAt = this.env.nowIso();
            await this.store.setSyncMeta({ lastSyncedAt: syncedAt });
            this.lastCompletedAtMs = this.env.nowMs();
            this.emit({ status: 'synced', lastSyncedAt: syncedAt, error: null });
            return true;
          }
          if (silent) {
            this.emit({ status: 'syncing', error: null });
          }
          remoteModifiedTime = remoteMeta.modifiedTime;
        }
      }

      // First-time setup or recovery: discover/create Drive folder & data file
      if (!fileId) {
        const folders = await this.remote.ensureFolders(token, folderId, backupsFolderId);
        if (isStaleSession()) return false;
        folderId = folders.folderId;
        backupsFolderId = folders.backupsFolderId;
        const found = await this.remote.findDataFile(token, folderId);
        if (isStaleSession()) return false;
        if (found) {
          fileId = found.id;
          remoteModifiedTime = found.modifiedTime;
          remoteChanged = true;
        }
      }

      // FAST PUSH: local changed, remote unchanged -> skip download & merge
      if (fileId && !remoteChanged && localDirty) {
        const localSnapshot = await this.store.exportSnapshot();
        if (isStaleSession()) return false;
        const uploaded = await this.remote.uploadSnapshot(token, folderId, fileId, localSnapshot);
        if (isStaleSession()) return false;
        fileId = uploaded.id;
        remoteModifiedTime = uploaded.modifiedTime ?? remoteModifiedTime;
        finalSnapshot = localSnapshot;
      } else if (fileId && remoteChanged) {
        // FULL MERGE: remote changed on another device (or first sync)
        // Download first so local edits made during the network call are always included.
        const remoteSnapshot = await this.remote.downloadSnapshot(token, fileId);
        if (isStaleSession()) return false;
        let mergedResult: {
          merged: DriveSnapshot;
          localNeedsPush: boolean;
          remoteHadUpdates: boolean;
        };

        if (this.store.mergeAndApplySnapshot) {
          mergedResult = await this.store.mergeAndApplySnapshot(remoteSnapshot);
        } else {
          const [localSnapshot, deviceId] = await Promise.all([
            this.store.exportSnapshot(),
            this.store.getDeviceId(),
          ]);
          mergedResult = mergeSnapshots(localSnapshot, remoteSnapshot, deviceId);
          if (mergedResult.remoteHadUpdates) {
            await this.store.applySnapshot(mergedResult.merged, false);
          }
        }
        finalSnapshot = mergedResult.merged;
        if (isStaleSession()) return false;

        if (mergedResult.localNeedsPush || localDirty) {
          const uploaded = await this.remote.uploadSnapshot(token, folderId, fileId, finalSnapshot);
          if (isStaleSession()) return false;
          fileId = uploaded.id;
          remoteModifiedTime = uploaded.modifiedTime ?? remoteModifiedTime;
        }
      } else {
        // Brand-new remote file creation
        const folders = await this.remote.ensureFolders(token, folderId, backupsFolderId);
        if (isStaleSession()) return false;
        folderId = folders.folderId;
        backupsFolderId = folders.backupsFolderId;
        const localSnapshot = await this.store.exportSnapshot();
        if (isStaleSession()) return false;
        const uploaded = await this.remote.uploadSnapshot(token, folderId, null, localSnapshot);
        if (isStaleSession()) return false;
        fileId = uploaded.id;
        remoteModifiedTime = uploaded.modifiedTime;
        finalSnapshot = localSnapshot;
      }

      if (isStaleSession()) return false;
      const syncedAt = this.env.nowIso();
      const editedDuringSync = this.mutationSeq !== seqAtStart;

      await this.store.setSyncMeta({
        driveFolderId: folderId,
        driveBackupsFolderId: backupsFolderId,
        driveFileId: fileId,
        lastRemoteModifiedTime: remoteModifiedTime,
        localDirty: editedDuringSync,
        lastSyncedAt: syncedAt,
      });

      this.lastCompletedAtMs = this.env.nowMs();
      this.emit({
        status: 'synced',
        driveFolderId: folderId,
        driveFileId: fileId,
        lastSyncedAt: syncedAt,
        error: null,
      });

      const lastBackupMs = meta.lastBackupAt ? Date.parse(meta.lastBackupAt) : 0;
      if (finalSnapshot && (forceBackup || this.env.nowMs() - lastBackupMs > BACKUP_INTERVAL_MS)) {
        this.queueBackgroundBackup(
          token,
          folderId,
          backupsFolderId,
          finalSnapshot,
          syncedAt,
          genAtStart
        );
      }

      if (editedDuringSync) {
        this.scheduleSync(400);
      }

      return true;
    } catch (err) {
      if (isStaleSession()) return false;
      if (this.remote.isAuthError(err)) {
        this.emit({
          status: 'auth-required',
          error: err instanceof Error ? err.message : 'Session expired. Reconnect Google to sync.',
        });
      } else {
        this.emit({
          status: 'error',
          error: err instanceof Error ? err.message : 'Sync failed. Will retry automatically.',
        });
      }
      return false;
    } finally {
      this.running = false;
    }
  }

  async fetchBackups(): Promise<DriveBackupItem[]> {
    const rawUser = await this.store.getUserProfile();
    const user = rawUser ? await this.ensureFreshToken(rawUser) : null;
    if (!user?.accessToken) {
      throw new DriveAuthError();
    }
    const meta = await this.store.getSyncMeta();
    const { folderId, backupsFolderId } = await this.remote.ensureFolders(
      user.accessToken,
      meta.driveFolderId,
      meta.driveBackupsFolderId
    );
    await this.store.setSyncMeta({ driveFolderId: folderId, driveBackupsFolderId: backupsFolderId });
    return this.remote.listBackups(user.accessToken, backupsFolderId);
  }

  async restoreFromBackup(backupId: string): Promise<DriveSnapshot> {
    const rawUser = await this.store.getUserProfile();
    const user = rawUser ? await this.ensureFreshToken(rawUser) : null;
    if (!user?.accessToken) {
      throw new DriveAuthError();
    }
    const snapshot = await this.remote.downloadSnapshot(user.accessToken, backupId);
    await this.store.applySnapshot(snapshot, false);
    const meta = await this.store.getSyncMeta();
    const { folderId, backupsFolderId } = await this.remote.ensureFolders(
      user.accessToken,
      meta.driveFolderId,
      meta.driveBackupsFolderId
    );
    const uploaded = await this.remote.uploadSnapshot(user.accessToken, folderId, meta.driveFileId, snapshot);
    const syncedAt = this.env.nowIso();
    await this.store.setSyncMeta({
      driveFolderId: folderId,
      driveBackupsFolderId: backupsFolderId,
      driveFileId: uploaded.id,
      lastRemoteModifiedTime: uploaded.modifiedTime,
      localDirty: false,
      lastSyncedAt: syncedAt,
    });
    this.lastCompletedAtMs = this.env.nowMs();
    this.emit({
      status: 'synced',
      lastSyncedAt: syncedAt,
      driveFileId: uploaded.id,
      driveFolderId: folderId,
      error: null,
    });
    return snapshot;
  }
}

export function createSyncEngine(deps?: Partial<SyncEngineDeps>): SyncEngine {
  return new SyncEngine({
    store: deps?.store ?? defaultStoreAdapter,
    remote: deps?.remote ?? defaultRemoteAdapter,
    env: deps?.env ?? defaultSyncEnvironment,
  });
}

export const syncEngine = createSyncEngine();
