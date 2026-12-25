import { createDefaultSettings } from '@/lib/defaults';
import { SCHEMA_VERSION, type AppSettings, type DriveSnapshot } from '@/types/domain';

const MAX_SNAPSHOT_BYTES = 10 * 1024 * 1024; // 10 MiB safety limit
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenOwnKey(value: Record<string, unknown>): boolean {
  return Object.keys(value).some((key) => FORBIDDEN_KEYS.has(key));
}

function assertRecordArray<T>(value: unknown, field: string): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid Protask snapshot: "${field}" must be an array.`);
  }
  for (let i = 0; i < value.length; i += 1) {
    const item = value[i];
    if (!isPlainObject(item) || hasForbiddenOwnKey(item) || typeof item.id !== 'string' || !item.id) {
      throw new Error(`Invalid Protask snapshot: "${field}[${i}]" is malformed.`);
    }
  }
  return value as T[];
}

function normalizeSettings(raw: unknown): AppSettings {
  const defaults = createDefaultSettings();
  if (raw === undefined || raw === null) return defaults;
  if (!isPlainObject(raw) || hasForbiddenOwnKey(raw)) {
    throw new Error('Invalid Protask snapshot: "settings" must be a plain object.');
  }
  const sizeDurations = isPlainObject(raw.sizeDurations)
    ? { ...defaults.sizeDurations, ...(raw.sizeDurations as Partial<AppSettings['sizeDurations']>) }
    : defaults.sizeDurations;
  const shortcuts = isPlainObject(raw.shortcuts)
    ? { ...defaults.shortcuts, ...(raw.shortcuts as Partial<AppSettings['shortcuts']>) }
    : defaults.shortcuts;
  return {
    ...defaults,
    ...(raw as Partial<AppSettings>),
    sizeDurations,
    shortcuts,
  };
}

export function validateSnapshot(input: unknown): DriveSnapshot {
  if (!isPlainObject(input) || hasForbiddenOwnKey(input)) {
    throw new Error('Invalid Protask JSON structure.');
  }
  const tasks = assertRecordArray<DriveSnapshot['tasks'][number]>(input.tasks, 'tasks');
  const calendars = assertRecordArray<DriveSnapshot['calendars'][number]>(
    input.calendars,
    'calendars'
  );
  const tags = assertRecordArray<DriveSnapshot['tags'][number]>(input.tags, 'tags');
  const projects =
    input.projects === undefined
      ? []
      : assertRecordArray<NonNullable<DriveSnapshot['projects']>[number]>(input.projects, 'projects');
  const settings = normalizeSettings(input.settings);

  return {
    schemaVersion:
      typeof input.schemaVersion === 'number' && Number.isFinite(input.schemaVersion)
        ? input.schemaVersion
        : SCHEMA_VERSION,
    exportedAt: typeof input.exportedAt === 'string' ? input.exportedAt : new Date().toISOString(),
    deviceId: typeof input.deviceId === 'string' ? input.deviceId : 'unknown',
    tasks,
    calendars,
    tags,
    projects,
    settings,
  };
}

export function parseSnapshotJson(rawText: string): DriveSnapshot {
  if (typeof rawText !== 'string' || rawText.length > MAX_SNAPSHOT_BYTES) {
    throw new Error('Invalid Protask JSON structure.');
  }
  const parsed: unknown = JSON.parse(rawText);
  return validateSnapshot(parsed);
}

export function downloadSnapshotFile(snapshot: DriveSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `protask-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
