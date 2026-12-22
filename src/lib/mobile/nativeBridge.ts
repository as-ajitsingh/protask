import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { format, parseISO } from 'date-fns';
import { PRIORITY_META } from '@/lib/defaults';
import { matchesDateFilter } from '@/lib/filters';
import { detectPlatform } from '@/lib/platform';
import { formatDisplayDate, formatDisplayTime, todayDateString } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  DriveSnapshot,
  Task,
  TaskPriority,
  ThemeMode,
  WidgetFontSize,
  WidgetThemeMode,
  WidgetTransparency,
  WidgetViewMode,
} from '@/types/domain';

export interface WidgetLaunchAction {
  action: 'quick_add' | 'edit_task' | 'open_today' | 'open_week' | 'open_all';
  taskId?: string | null;
}

export interface WidgetPendingToggle {
  id: string;
  completed: boolean;
}

export interface WidgetPendingSettings {
  widgetView?: WidgetViewMode;
  widgetTheme?: WidgetThemeMode;
  widgetTransparency?: WidgetTransparency;
  widgetFontSize?: WidgetFontSize;
}

interface ProtaskWidgetPlugin {
  updateTodayTasks(options: { payload: string }): Promise<void>;
  drainPendingToggles(): Promise<{ toggles: WidgetPendingToggle[] }>;
  drainPendingSettings(): Promise<{ settings: WidgetPendingSettings | null }>;
  consumeLaunchAction(): Promise<{ action: string | null; taskId?: string | null }>;
  addListener(
    eventName: 'widgetAction',
    listenerFunc: (event: { action: string; taskId?: string | null; completed?: boolean }) => void
  ): Promise<PluginListenerHandle>;
}

const ProtaskWidget = registerPlugin<ProtaskWidgetPlugin>('ProtaskWidget');

const PREFS_BACKUP_KEY = 'protask_snapshot_backup_v1';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

export async function syncStatusBarTheme(dark: boolean): Promise<void> {
  if (detectPlatform() !== 'capacitor') return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: dark ? '#0f131a' : '#eef1f6' });
  } catch {
    // ignore on platforms without StatusBar plugin
  }
}

export async function hideSplashScreen(): Promise<void> {
  if (detectPlatform() !== 'capacitor') return;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // ignore
  }
}

export async function registerBackButtonHandler(onBack: () => boolean): Promise<() => void> {
  if (detectPlatform() !== 'capacitor') return () => {};
  try {
    const { App } = await import('@capacitor/app');
    const listener = await App.addListener('backButton', () => {
      const handled = onBack();
      if (!handled) {
        void App.exitApp();
      }
    });
    return () => {
      void listener.remove();
    };
  } catch {
    return () => {};
  }
}

export async function mirrorSnapshotToPreferences(snapshot: DriveSnapshot): Promise<void> {
  if (detectPlatform() !== 'capacitor') return;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key: PREFS_BACKUP_KEY, value: JSON.stringify(snapshot) });
  } catch {
    // ignore quota errors
  }
}

export async function loadSnapshotFromPreferences(): Promise<DriveSnapshot | null> {
  if (detectPlatform() !== 'capacitor') return null;
  try {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key: PREFS_BACKUP_KEY });
    if (!value) return null;
    const parsed = JSON.parse(value) as DriveSnapshot;
    if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.calendars)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface WidgetTaskItem {
  id: string;
  title: string;
  dateLabel: string;
  time: string;
  isOverdue: boolean;
  overdueLabel: string;
  calendarName: string;
  calendarColor: string;
  priorityColor: string;
  subtasksDone: number;
  subtasksTotal: number;
  completed: boolean;
}

export interface WidgetViewBucket {
  totalCount: number;
  remainingCount: number;
  completedCount: number;
  tasks: WidgetTaskItem[];
}

export interface WidgetSnapshotPayload {
  updatedAt: string;
  view: WidgetViewMode;
  totalCount: number;
  remainingCount: number;
  completedCount: number;
  showCompleted: boolean;
  appTheme: ThemeMode;
  widgetTheme: WidgetThemeMode;
  theme: ThemeMode;
  transparency: WidgetTransparency;
  fontSize: WidgetFontSize;
  tasks: WidgetTaskItem[];
  views: Record<WidgetViewMode, WidgetViewBucket>;
}

export function resolveWidgetTheme(settings: AppSettings): ThemeMode {
  if (settings.widgetTheme === 'match-app') return settings.theme;
  return settings.widgetTheme;
}

function formatOverdueDate(dateStr: string): string {
  try {
    return `Overdue · ${format(parseISO(dateStr), 'MMM d')}`;
  } catch {
    return `Overdue · ${dateStr}`;
  }
}

function buildViewBucket(
  tasks: Task[],
  calendarMap: Map<string, CalendarBucket>,
  settings: AppSettings,
  view: WidgetViewMode,
  todayStr: string,
  referenceDate: Date
): WidgetViewBucket {
  const allMatching = tasks.filter((t) => {
    if (t.deletedAt || t.archivedAt) return false;
    if (view === 'all') return true;
    const isOverdue = Boolean(t.date && t.date < todayStr && !t.completed);
    return isOverdue || matchesDateFilter(t, view, settings.startOfWeek, referenceDate);
  });

  const visible = allMatching.filter((t) => settings.showCompleted || !t.completed);

  const sorted = [...visible].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const aOverdue = Boolean(a.date && a.date < todayStr && !a.completed);
    const bOverdue = Boolean(b.date && b.date < todayStr && !b.completed);
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
    const pDiff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    if (pDiff !== 0) return pDiff;
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.time && b.time && a.time !== b.time) return a.time.localeCompare(b.time);
    if (a.time && !b.time) return -1;
    if (!a.time && b.time) return 1;
    return a.title.localeCompare(b.title);
  });

  const items: WidgetTaskItem[] = sorted.slice(0, 50).map((t) => {
    const cal = t.calendarIds.map((id) => calendarMap.get(id)).find(Boolean);
    const isOverdue = Boolean(t.date && t.date < todayStr && !t.completed);
    const subtasksTotal = t.subtasks.length;
    const subtasksDone = t.subtasks.filter((s) => s.completed).length;

    let dateLabel = '';
    if (!isOverdue && t.date && t.date !== todayStr) {
      dateLabel = formatDisplayDate(t.date, settings.dateFormat);
    }

    return {
      id: t.id,
      title: t.title,
      dateLabel,
      time: t.time ? formatDisplayTime(t.time, settings.timeFormat) : '',
      isOverdue,
      overdueLabel: isOverdue && t.date ? formatOverdueDate(t.date) : '',
      calendarName: cal?.name ?? '',
      calendarColor: cal?.color ?? '#3b82f6',
      priorityColor: t.priority !== 'none' ? PRIORITY_META[t.priority].color : '',
      subtasksDone,
      subtasksTotal,
      completed: t.completed,
    };
  });

  const completedCount = allMatching.filter((t) => t.completed).length;
  const remainingCount = allMatching.length - completedCount;

  return {
    totalCount: allMatching.length,
    remainingCount,
    completedCount,
    tasks: items,
  };
}

export function buildWidgetSnapshotPayload(
  tasks: Task[],
  calendars: CalendarBucket[],
  settings: AppSettings,
  todayStr: string = todayDateString()
): WidgetSnapshotPayload {
  const calendarMap = new Map(calendars.filter((c) => !c.deletedAt).map((c) => [c.id, c]));
  const referenceDate = parseISO(todayStr);

  const views: Record<WidgetViewMode, WidgetViewBucket> = {
    today: buildViewBucket(tasks, calendarMap, settings, 'today', todayStr, referenceDate),
    week: buildViewBucket(tasks, calendarMap, settings, 'week', todayStr, referenceDate),
    all: buildViewBucket(tasks, calendarMap, settings, 'all', todayStr, referenceDate),
  };

  const activeView: WidgetViewMode = settings.widgetView ?? 'today';
  const activeBucket = views[activeView];

  return {
    updatedAt: new Date().toISOString(),
    view: activeView,
    totalCount: activeBucket.totalCount,
    remainingCount: activeBucket.remainingCount,
    completedCount: activeBucket.completedCount,
    showCompleted: settings.showCompleted,
    appTheme: settings.theme,
    widgetTheme: settings.widgetTheme ?? 'match-app',
    theme: resolveWidgetTheme(settings),
    transparency: settings.widgetTransparency ?? 'subtle',
    fontSize: settings.widgetFontSize ?? 'medium',
    tasks: activeBucket.tasks,
    views,
  };
}

export async function pushWidgetSnapshot(
  tasks: Task[],
  calendars: CalendarBucket[],
  settings: AppSettings
): Promise<void> {
  if (detectPlatform() !== 'capacitor') return;
  try {
    const payload = JSON.stringify(buildWidgetSnapshotPayload(tasks, calendars, settings));
    await ProtaskWidget.updateTodayTasks({ payload });
  } catch {
    // ignore when plugin is unavailable on web/desktop
  }
}

export async function drainPendingWidgetToggles(): Promise<WidgetPendingToggle[]> {
  if (detectPlatform() !== 'capacitor') return [];
  try {
    const res = await ProtaskWidget.drainPendingToggles();
    return Array.isArray(res?.toggles) ? res.toggles : [];
  } catch {
    return [];
  }
}

export async function drainPendingWidgetSettings(): Promise<WidgetPendingSettings | null> {
  if (detectPlatform() !== 'capacitor') return null;
  try {
    const res = await ProtaskWidget.drainPendingSettings();
    return res?.settings ?? null;
  } catch {
    return null;
  }
}

export async function consumeWidgetLaunchAction(): Promise<WidgetLaunchAction | null> {
  if (detectPlatform() !== 'capacitor') return null;
  try {
    const res = await ProtaskWidget.consumeLaunchAction();
    if (!res?.action) return null;
    if (
      res.action === 'quick_add' ||
      res.action === 'edit_task' ||
      res.action === 'open_today' ||
      res.action === 'open_week' ||
      res.action === 'open_all'
    ) {
      return { action: res.action, taskId: res.taskId ?? null };
    }
    return null;
  } catch {
    return null;
  }
}

export async function subscribeWidgetActions(
  onAction: (event: { action: string; taskId?: string | null; completed?: boolean }) => void
): Promise<() => void> {
  if (detectPlatform() !== 'capacitor') return () => {};
  try {
    const handle = await ProtaskWidget.addListener('widgetAction', onAction);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
