import {
  applySnapshot,
  exportSnapshot,
  getDeviceId,
  getSyncMeta,
  getUserProfile,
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
} from '@/lib/sync/driveClient';
import { mergeSnapshots } from '@/lib/sync/merge';
import type { DriveBackupItem, DriveSnapshot, SyncState, UserProfile } from '@/types/domain';

const BACKUP_INTERVAL_MS = 30 * 60 * 1000;
const DEFAULT_DEBOUNCE_MS = 800;
const AUTO_SYNC_COOLDOWN_MS = 3000;
const POLL_INTERVAL_MS = 15_000;

type StateListener = (state: SyncState) => void;

class SyncEngine {
  private listeners = new Set<StateListener>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private mutationSeq = 0;
  private lastCompletedAtMs = 0;
  private state: SyncState = {
    status: 'idle',
    lastSyncedAt: null,
    error: null,
    driveFileId: null,
    driveFolderId: null,
  };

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
    if (!isTokenExpired(user) && user.accessToken) return user;
    if (!user.refreshToken) return null;
    try {
      const refreshed = await refreshGoogleAccessToken(user);
      if (!refreshed) return null;
      await setUserProfile(refreshed);
      return refreshed;
    } catch {
      return null;
    }
  }

  async hydrate(): Promise<void> {
    const meta = await getSyncMeta();
    const user = await getUserProfile();
    this.emit({
      driveFileId: meta.driveFileId,
      driveFolderId: meta.driveFolderId,
      lastSyncedAt: meta.lastSyncedAt,
      status:
        user?.mode === 'google'
          ? isTokenExpired(user) && !user.refreshToken
            ? 'auth-required'
            : navigator.onLine
              ? 'idle'
              : 'offline'
          : 'idle',
    });
  }

  markDirtyAndSchedule(delayMs = DEFAULT_DEBOUNCE_MS): void {
    this.mutationSeq += 1;
    void setSyncMeta({ localDirty: true });
    this.scheduleSync(delayMs);
  }

  scheduleSync(delayMs = DEFAULT_DEBOUNCE_MS): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow(false, true);
    }, delayMs);
  }

  /**
   * Starts a lightweight metadata poll every 15s while the app is open & focused.
   * Works identically across Web, Desktop (Tauri), and Mobile (Capacitor).
   */
  startPolling(intervalMs = POLL_INTERVAL_MS): void {
    this.stopPolling();
    this.pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof document !== 'undefined' && !document.hasFocus()) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void this.syncNow(false, false, true);
    }, intervalMs);
  }

  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private queueBackgroundBackup(
    token: string,
    folderId: string | null,
    backupsFolderId: string | null,
    snapshot: DriveSnapshot,
    syncedAt: string
  ): void {
    void (async () => {
      try {
        const folders = await ensureProtaskFolders(token, folderId, backupsFolderId);
        await saveRollingBackup(token, folders.backupsFolderId, snapshot);
        await setSyncMeta({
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
    if (!manual && !forceBackup && Date.now() - this.lastCompletedAtMs < AUTO_SYNC_COOLDOWN_MS) {
      return false;
    }

    let user = await getUserProfile();
    if (!user || user.mode !== 'google') {
      this.emit({ status: 'idle', error: null });
      return false;
    }
    if (!navigator.onLine) {
      this.emit({ status: 'offline', error: 'You are offline. Changes are saved locally.' });
      return false;
    }
    const freshUser = await this.ensureFreshToken(user);
    if (!freshUser?.accessToken) {
      this.emit({ status: 'auth-required', error: 'Session expired. Reconnect Google to sync.' });
      return false;
    }
    user = freshUser;

    this.running = true;
    const seqAtStart = this.mutationSeq;
    if (!silent) {
      this.emit({ status: 'syncing', error: null });
    }

    try {
      const token = user.accessToken!;
      const meta = await getSyncMeta();
      let folderId = meta.driveFolderId;
      let backupsFolderId = meta.driveBackupsFolderId;
      let fileId = meta.driveFileId;
      let remoteModifiedTime = meta.lastRemoteModifiedTime;
      const localDirty = meta.localDirty;

      let finalSnapshot: DriveSnapshot | null = null;
      let remoteChanged = true;

      // FAST PATH: single tiny metadata check when fileId is cached
      if (fileId) {
        const remoteMeta = await getFileMetadata(token, fileId);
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
            // Nothing changed locally or remotely — done in 1 HTTP call!
            const syncedAt = new Date().toISOString();
            await setSyncMeta({ lastSyncedAt: syncedAt });
            this.lastCompletedAtMs = Date.now();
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
        const folders = await ensureProtaskFolders(token, folderId, backupsFolderId);
        folderId = folders.folderId;
        backupsFolderId = folders.backupsFolderId;
        const found = await findDataFile(token, folderId);
        if (found) {
          fileId = found.id;
          remoteModifiedTime = found.modifiedTime;
          remoteChanged = true;
        }
      }

      // FAST PUSH: local changed, remote unchanged -> skip download & merge!
      if (fileId && !remoteChanged && localDirty) {
        const localSnapshot = await exportSnapshot();
        const uploaded = await uploadSnapshot(token, folderId ?? '', fileId, localSnapshot);
        fileId = uploaded.id;
        remoteModifiedTime = uploaded.modifiedTime ?? remoteModifiedTime;
        finalSnapshot = localSnapshot;
      } else if (fileId && remoteChanged) {
        // FULL MERGE: remote changed on another device (or first sync)
        const [localSnapshot, remoteSnapshot, deviceId] = await Promise.all([
          exportSnapshot(),
          downloadSnapshot(token, fileId),
          getDeviceId(),
        ]);
        const mergedResult = mergeSnapshots(localSnapshot, remoteSnapshot, deviceId);
        finalSnapshot = mergedResult.merged;

        // Only rewrite IndexedDB if remote actually carried newer/missing records
        if (mergedResult.remoteHadUpdates) {
          await applySnapshot(finalSnapshot, false);
        }

        if (mergedResult.localNeedsPush || localDirty) {
          const uploaded = await uploadSnapshot(token, folderId ?? '', fileId, finalSnapshot);
          fileId = uploaded.id;
          remoteModifiedTime = uploaded.modifiedTime ?? remoteModifiedTime;
        }
      } else {
        // Brand-new remote file creation
        const folders = await ensureProtaskFolders(token, folderId, backupsFolderId);
        folderId = folders.folderId;
        backupsFolderId = folders.backupsFolderId;
        const localSnapshot = await exportSnapshot();
        const uploaded = await uploadSnapshot(token, folderId, null, localSnapshot);
        fileId = uploaded.id;
        remoteModifiedTime = uploaded.modifiedTime;
        finalSnapshot = localSnapshot;
      }

      const syncedAt = new Date().toISOString();
      const editedDuringSync = this.mutationSeq !== seqAtStart;

      await setSyncMeta({
        driveFolderId: folderId,
        driveBackupsFolderId: backupsFolderId,
        driveFileId: fileId,
        lastRemoteModifiedTime: remoteModifiedTime,
        localDirty: editedDuringSync,
        lastSyncedAt: syncedAt,
      });

      this.lastCompletedAtMs = Date.now();
      this.emit({
        status: 'synced',
        driveFolderId: folderId,
        driveFileId: fileId,
        lastSyncedAt: syncedAt,
        error: null,
      });

      // Run rolling backup in the background AFTER marking UI synced
      const lastBackupMs = meta.lastBackupAt ? Date.parse(meta.lastBackupAt) : 0;
      if (finalSnapshot && (forceBackup || Date.now() - lastBackupMs > BACKUP_INTERVAL_MS)) {
        this.queueBackgroundBackup(token, folderId, backupsFolderId, finalSnapshot, syncedAt);
      }

      // If the user made another edit while syncing, push it cleanly right after
      if (editedDuringSync) {
        this.scheduleSync(400);
      }

      return true;
    } catch (err) {
      if (err instanceof DriveAuthError) {
        this.emit({ status: 'auth-required', error: err.message });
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
    const rawUser = await getUserProfile();
    const user = rawUser ? await this.ensureFreshToken(rawUser) : null;
    if (!user?.accessToken) {
      throw new DriveAuthError();
    }
    const meta = await getSyncMeta();
    const { folderId, backupsFolderId } = await ensureProtaskFolders(
      user.accessToken,
      meta.driveFolderId,
      meta.driveBackupsFolderId
    );
    await setSyncMeta({ driveFolderId: folderId, driveBackupsFolderId: backupsFolderId });
    return listBackups(user.accessToken, backupsFolderId);
  }

  async restoreFromBackup(backupId: string): Promise<void> {
    const rawUser = await getUserProfile();
    const user = rawUser ? await this.ensureFreshToken(rawUser) : null;
    if (!user?.accessToken) {
      throw new DriveAuthError();
    }
    const snapshot = await downloadSnapshot(user.accessToken, backupId);
    await applySnapshot(snapshot, false);
    const meta = await getSyncMeta();
    const { folderId, backupsFolderId } = await ensureProtaskFolders(
      user.accessToken,
      meta.driveFolderId,
      meta.driveBackupsFolderId
    );
    const uploaded = await uploadSnapshot(user.accessToken, folderId, meta.driveFileId, snapshot);
    const syncedAt = new Date().toISOString();
    await setSyncMeta({
      driveFolderId: folderId,
      driveBackupsFolderId: backupsFolderId,
      driveFileId: uploaded.id,
      lastRemoteModifiedTime: uploaded.modifiedTime,
      localDirty: false,
      lastSyncedAt: syncedAt,
    });
    this.lastCompletedAtMs = Date.now();
    this.emit({
      status: 'synced',
      lastSyncedAt: syncedAt,
      driveFileId: uploaded.id,
      driveFolderId: folderId,
      error: null,
    });
  }
}

export const syncEngine = new SyncEngine();
