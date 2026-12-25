import { SCHEMA_VERSION, type AppSettings, type DriveSnapshot, type SyncMeta } from '@/types/domain';

type SyncedRecord = SyncMeta & { id: string };

function parseTs(iso: string | undefined | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Per-record Last-Write-Wins (LWW) merge with tombstone support.
 * Ties prefer the remote record for deterministic convergence across devices.
 */
export function mergeById<T extends SyncedRecord>(local: T[], remote: T[]): {
  merged: T[];
  localNeedsPush: boolean;
  remoteHadUpdates: boolean;
} {
  const map = new Map<string, T>();
  let localNeedsPush = false;
  let remoteHadUpdates = false;

  for (const item of local) {
    map.set(item.id, item);
  }

  for (const rem of remote) {
    const loc = map.get(rem.id);
    if (!loc) {
      map.set(rem.id, rem);
      remoteHadUpdates = true;
      continue;
    }
    const locTs = parseTs(loc.updatedAt);
    const remTs = parseTs(rem.updatedAt);
    if (remTs > locTs) {
      map.set(rem.id, rem);
      remoteHadUpdates = true;
    } else if (remTs === locTs) {
      map.set(rem.id, rem);
      // Only flag an update if the record actually differs (key-order-independent)
      if (canonicalJson(loc) !== canonicalJson(rem)) {
        remoteHadUpdates = true;
      }
    } else {
      localNeedsPush = true;
    }
  }

  // Push if local has records missing from remote
  const remoteIds = new Set(remote.map((r) => r.id));
  for (const loc of local) {
    if (!remoteIds.has(loc.id)) {
      localNeedsPush = true;
      break;
    }
  }

  return {
    merged: Array.from(map.values()),
    localNeedsPush,
    remoteHadUpdates,
  };
}

export function mergeSettings(local: AppSettings, remote: AppSettings): {
  merged: AppSettings;
  localNeedsPush: boolean;
  remoteHadUpdates: boolean;
} {
  const locTs = parseTs(local.updatedAt);
  const remTs = parseTs(remote.updatedAt);
  if (remTs > locTs) {
    return {
      merged: {
        ...local,
        ...remote,
        sizeDurations: { ...local.sizeDurations, ...remote.sizeDurations },
        shortcuts: { ...local.shortcuts, ...remote.shortcuts },
      },
      localNeedsPush: false,
      remoteHadUpdates: true,
    };
  }
  if (remTs === locTs) {
    const merged: AppSettings = {
      ...local,
      ...remote,
      sizeDurations: { ...local.sizeDurations, ...remote.sizeDurations },
      shortcuts: { ...local.shortcuts, ...remote.shortcuts },
    };
    return {
      merged,
      localNeedsPush: false,
      remoteHadUpdates: canonicalJson(local) !== canonicalJson(merged),
    };
  }
  return { merged: local, localNeedsPush: true, remoteHadUpdates: false };
}

export function mergeSnapshots(
  local: DriveSnapshot,
  remote: DriveSnapshot,
  deviceId: string
): {
  merged: DriveSnapshot;
  localNeedsPush: boolean;
  remoteHadUpdates: boolean;
} {
  const tasksRes = mergeById(local.tasks, remote.tasks);
  const calendarsRes = mergeById(local.calendars, remote.calendars);
  const tagsRes = mergeById(local.tags, remote.tags);
  const projectsRes = mergeById(local.projects ?? [], remote.projects ?? []);
  const settingsRes = mergeSettings(local.settings, remote.settings);

  const localNeedsPush =
    tasksRes.localNeedsPush ||
    calendarsRes.localNeedsPush ||
    tagsRes.localNeedsPush ||
    projectsRes.localNeedsPush ||
    settingsRes.localNeedsPush;

  const remoteHadUpdates =
    tasksRes.remoteHadUpdates ||
    calendarsRes.remoteHadUpdates ||
    tagsRes.remoteHadUpdates ||
    projectsRes.remoteHadUpdates ||
    settingsRes.remoteHadUpdates;

  return {
    merged: {
      schemaVersion: Math.max(SCHEMA_VERSION, local.schemaVersion ?? 1, remote.schemaVersion ?? 1),
      exportedAt: new Date().toISOString(),
      deviceId,
      tasks: tasksRes.merged,
      calendars: calendarsRes.merged,
      tags: tagsRes.merged,
      projects: projectsRes.merged,
      settings: settingsRes.merged,
    },
    localNeedsPush,
    remoteHadUpdates,
  };
}
