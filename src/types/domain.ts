export const SCHEMA_VERSION = 2;

export type WorkspaceSection = 'tasks' | 'projects';

export type TaskSize = 'S' | 'M' | 'L' | 'XL';
export type TaskPriority = 'none' | 'low' | 'medium' | 'high' | 'urgent';
export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'monthly';
export type ViewMode = 'list' | 'grid' | 'calendar';
export type DateFilter = 'today' | 'week' | 'all';
export type ThemeMode = 'light' | 'dark' | 'system';
export type WidgetThemeMode = 'match-app' | 'light' | 'dark' | 'system';
export type WidgetTransparency = 'solid' | 'subtle' | 'frosted' | 'clear';
export type WidgetFontSize = 'small' | 'medium' | 'large';
export type WidgetViewMode = DateFilter;
export type DensityMode = 'comfortable' | 'compact';
export type TimeFormat = '12h' | '24h';
export type DateFormat = 'MMM d' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'yyyy-MM-dd';
export type PaginationMode = 'paged' | 'infinite';

export interface SyncMeta {
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface RecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  endDate: string | null;
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task extends SyncMeta {
  id: string;
  title: string;
  description: string;
  calendarIds: string[];
  tagIds: string[];
  projectId?: string | null; // null/undefined = general task (not in a project)
  date: string | null; // YYYY-MM-DD
  time: string | null; // HH:mm
  size: TaskSize;
  durationMinutes: number | null; // Optional override; defaults to settings.sizeDurations[size]
  priority: TaskPriority;
  subtasks: Subtask[];
  recurrence: RecurrenceRule;
  completed: boolean;
  completedAt: string | null;
  archivedAt: string | null;
  order: number;
  // Reserved for optional future Google Calendar sync
  externalCalendarId?: string | null;
  externalEventId?: string | null;
}

export interface CalendarBucket extends SyncMeta {
  id: string;
  name: string;
  color: string;
  isDefault?: boolean;
  // Reserved for optional future Google Calendar sync
  externalCalendarId?: string | null;
}

export interface Tag extends SyncMeta {
  id: string;
  name: string;
  color: string;
}

export interface Project extends SyncMeta {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string | null; // Optional emoji (e.g. "🛒", "✈️")
  archivedAt: string | null;
  order: number;
}

export type ShortcutAction =
  | 'quickAdd'
  | 'search'
  | 'commandPalette'
  | 'openSettings'
  | 'manageCalendars'
  | 'openProjects'
  | 'viewList'
  | 'viewGrid'
  | 'viewCalendar'
  | 'syncNow'
  | 'filterToday'
  | 'filterWeek'
  | 'filterAll';

export type ShortcutMap = Record<ShortcutAction, string>;

export interface AppSettings {
  theme: ThemeMode;
  widgetView: WidgetViewMode;
  widgetTheme: WidgetThemeMode;
  widgetTransparency: WidgetTransparency;
  widgetFontSize: WidgetFontSize;
  density: DensityMode;
  sizeDurations: Record<TaskSize, number>;
  defaultCalendarId: string | null;
  startOfWeek: 0 | 1; // 0 = Sunday, 1 = Monday
  timeFormat: TimeFormat;
  dateFormat: DateFormat;
  showCompleted: boolean;
  autoArchiveDays: number; // 0 = disabled
  paginationMode: PaginationMode;
  pageSize: number;
  notificationsEnabled: boolean;
  reminderLeadMinutes: number;
  shortcuts: ShortcutMap;
  updatedAt: string;
}

export interface DriveSnapshot {
  schemaVersion: number;
  exportedAt: string;
  deviceId: string;
  tasks: Task[];
  calendars: CalendarBucket[];
  tags: Tag[];
  projects?: Project[];
  settings: AppSettings;
}

export interface DriveBackupItem {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
}

export interface UserProfile {
  mode: 'local' | 'google';
  email?: string;
  name?: string;
  picture?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'auth-required';

export interface SyncState {
  status: SyncStatus;
  lastSyncedAt: string | null;
  error: string | null;
  driveFileId: string | null;
  driveFolderId: string | null;
}

export interface MetaEntry {
  key: string;
  value: unknown;
}
