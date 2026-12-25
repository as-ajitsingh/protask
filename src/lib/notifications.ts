import { detectPlatform } from '@/lib/platform';
import type { AppSettings, Task } from '@/types/domain';
import { formatDisplayTime } from '@/lib/utils';

let scheduledTimers: ReturnType<typeof setTimeout>[] = [];
let scheduleSeq = 0;

function getReminderTime(task: Task, leadMinutes: number): Date | null {
  if (!task.date || !task.time || task.completed || task.deletedAt || task.archivedAt) return null;
  const [y, m, d] = task.date.split('-').map(Number);
  const [hh, mm] = task.time.split(':').map(Number);
  if ([y, m, d, hh, mm].some(Number.isNaN)) return null;
  const target = new Date(y, m - 1, d, hh, mm, 0, 0);
  target.setMinutes(target.getMinutes() - leadMinutes);
  return target;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const platform = detectPlatform();
  if (platform === 'capacitor') {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted';
    } catch {
      return false;
    }
  }
  if (platform === 'tauri') {
    try {
      const plugin = await import('@tauri-apps/plugin-notification');
      let granted = await plugin.isPermissionGranted();
      if (!granted) {
        granted = (await plugin.requestPermission()) === 'granted';
      }
      return granted;
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') return false;
  const result = await Notification.requestPermission();
  return result === 'granted';
}

export function clearScheduledReminders(): void {
  scheduleSeq += 1;
  for (const t of scheduledTimers) clearTimeout(t);
  scheduledTimers = [];
}

function stableNumericId(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 2_000_000_000) || 1;
}

export async function scheduleTaskReminders(
  tasks: Task[],
  settings: AppSettings,
  onInAppNotify?: (title: string, body: string) => void
): Promise<void> {
  clearScheduledReminders();
  const seq = scheduleSeq;
  if (!settings.notificationsEnabled) return;

  const platform = detectPlatform();
  const now = Date.now();
  const horizon = now + 7 * 24 * 60 * 60 * 1000;

  const upcoming = tasks
    .map((task) => ({ task, at: getReminderTime(task, settings.reminderLeadMinutes) }))
    .filter((item): item is { task: Task; at: Date } => item.at !== null && item.at.getTime() > now && item.at.getTime() <= horizon)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, 40);

  if (platform === 'capacitor') {
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications');
      if (seq !== scheduleSeq) return;
      const pending = await LocalNotifications.getPending();
      if (seq !== scheduleSeq) return;
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      }
      if (seq !== scheduleSeq) return;
      if (upcoming.length > 0) {
        await LocalNotifications.schedule({
          notifications: upcoming.map(({ task, at }) => ({
            id: stableNumericId(task.id),
            title: task.title,
            body: `Scheduled for ${formatDisplayTime(task.time, settings.timeFormat)}`,
            schedule: { at },
          })),
        });
      }
      return;
    } catch {
      if (seq !== scheduleSeq) return;
      // fall through to timer-based reminders
    }
  }

  for (const { task, at } of upcoming) {
    const delay = at.getTime() - now;
    if (delay > 2_147_483_647) continue; // setTimeout max 32-bit int
    const timer = setTimeout(async () => {
      const body = `Scheduled for ${formatDisplayTime(task.time, settings.timeFormat)}`;
      if (platform === 'tauri') {
        try {
          const plugin = await import('@tauri-apps/plugin-notification');
          plugin.sendNotification({ title: task.title, body });
          return;
        } catch {
          // fallback below
        }
      }
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification(task.title, { body, icon: '/favicon.svg' });
      } else {
        onInAppNotify?.(task.title, body);
      }
    }, delay);
    scheduledTimers.push(timer);
  }
}
