import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Cloud,
  Download,
  History,
  Keyboard,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Controls';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { DEFAULT_SHORTCUTS, SHORTCUT_LABELS, SIZE_LABELS, SIZE_ORDER } from '@/lib/defaults';
import { requestNotificationPermission } from '@/lib/notifications';
import { supportsKeyboardShortcuts } from '@/lib/platform';
import { cn, formatShortcutLabel } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  DateFormat,
  DensityMode,
  DriveBackupItem,
  DriveSnapshot,
  PaginationMode,
  ShortcutAction,
  SyncState,
  ThemeMode,
  TimeFormat,
  UserProfile,
  WidgetFontSize,
  WidgetThemeMode,
  WidgetTransparency,
  WidgetViewMode,
} from '@/types/domain';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  calendars: CalendarBucket[];
  user: UserProfile;
  syncState: SyncState;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onConnectGoogle: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onExportJson: () => Promise<DriveSnapshot>;
  onImportJson: (snapshot: DriveSnapshot) => Promise<void>;
  onResetLocal: (includeSamples: boolean) => Promise<void>;
  onFetchBackups: () => Promise<DriveBackupItem[]>;
  onRestoreBackup: (backupId: string) => Promise<void>;
  onToast: (title: string, opts?: { description?: string; variant?: 'default' | 'success' | 'error' }) => void;
}

type TabKey = 'appearance' | 'tasks' | 'sync' | 'notifications' | 'shortcuts';

const TABS: {
  key: TabKey;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'appearance', label: 'Appearance', shortLabel: 'Theme', icon: Palette },
  { key: 'tasks', label: 'Task Defaults', shortLabel: 'Tasks', icon: SlidersHorizontal },
  { key: 'sync', label: 'Sync & Data', shortLabel: 'Sync', icon: Cloud },
  { key: 'notifications', label: 'Reminders', shortLabel: 'Alerts', icon: Bell },
  { key: 'shortcuts', label: 'Shortcuts', shortLabel: 'Keys', icon: Keyboard },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  settings,
  calendars,
  user,
  syncState,
  onUpdateSettings,
  onConnectGoogle,
  onSyncNow,
  onExportJson,
  onImportJson,
  onResetLocal,
  onFetchBackups,
  onRestoreBackup,
  onToast,
}) => {
  const showShortcuts = supportsKeyboardShortcuts();
  const visibleTabs = showShortcuts ? TABS : TABS.filter((t) => t.key !== 'shortcuts');
  const [tab, setTab] = useState<TabKey>('appearance');
  const [backups, setBackups] = useState<DriveBackupItem[]>([]);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open || tab !== 'sync' || user.mode !== 'google') return;
    setLoadingBackups(true);
    onFetchBackups()
      .then(setBackups)
      .catch(() => setBackups([]))
      .finally(() => setLoadingBackups(false));
  }, [open, tab, user.mode, syncState.lastSyncedAt, onFetchBackups]);

  const handleExport = async () => {
    const snap = await onExportJson();
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `protask-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Export complete', { variant: 'success' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as DriveSnapshot;
      if (!Array.isArray(parsed.tasks) || !Array.isArray(parsed.calendars)) {
        throw new Error('Invalid Protask JSON structure.');
      }
      await onImportJson(parsed);
      onToast('Import complete', { description: `Loaded ${parsed.tasks.length} tasks.`, variant: 'success' });
    } catch (err) {
      onToast('Import failed', {
        description: err instanceof Error ? err.message : 'Invalid JSON file.',
        variant: 'error',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleNotifications = async (checked: boolean) => {
    if (checked) {
      const granted = await requestNotificationPermission();
      if (!granted) {
        onToast('Permission not granted', {
          description: 'Reminders will fall back to in-app alerts while Protask is open.',
        });
      }
    }
    await onUpdateSettings({ notificationsEnabled: checked });
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[82vh] max-w-3xl sm:h-[600px]">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Sidebar / Mobile tabs */}
          <nav
            className={cn(
              'no-scrollbar shrink-0 border-b border-line bg-surface-muted/40 p-2 sm:flex sm:w-48 sm:flex-col sm:gap-1 sm:border-b-0 sm:border-r sm:p-3',
              visibleTabs.length <= 4 ? 'grid grid-cols-4 gap-1' : 'flex gap-1 overflow-x-auto'
            )}
          >
            {visibleTabs.map(({ key, label, shortLabel, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors cursor-pointer sm:justify-start sm:gap-2 sm:px-3',
                  tab === key
                    ? 'bg-surface text-ink shadow-xs border border-line/70'
                    : 'text-ink-muted hover:bg-surface-hover hover:text-ink border border-transparent'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate sm:hidden">{shortLabel}</span>
                <span className="hidden truncate sm:inline">{label}</span>
              </button>
            ))}
          </nav>

          {/* Content pane */}
          <div className="flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
            {tab === 'appearance' && (
              <div className="space-y-6">
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-ink">Theme</h3>
                  <div className="grid grid-cols-3 gap-2">
                    {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
                      <button
                        key={mode}
                        onClick={() => void onUpdateSettings({ theme: mode })}
                        className={cn(
                          'rounded-xl border px-3 py-3 text-xs font-medium capitalize transition-colors cursor-pointer',
                          settings.theme === mode
                            ? 'border-accent bg-accent text-accent-foreground'
                            : 'border-line bg-surface text-ink hover:bg-surface-hover'
                        )}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-ink">List Density</h3>
                  <div className="grid grid-cols-2 gap-2">
                    {(['comfortable', 'compact'] as DensityMode[]).map((d) => (
                      <button
                        key={d}
                        onClick={() => void onUpdateSettings({ density: d })}
                        className={cn(
                          'rounded-xl border px-3 py-3 text-left text-xs transition-colors cursor-pointer',
                          settings.density === d
                            ? 'border-accent bg-accent text-accent-foreground'
                            : 'border-line bg-surface text-ink hover:bg-surface-hover'
                        )}
                      >
                        <div className="font-semibold capitalize">{d}</div>
                        <div className="mt-0.5 text-[11px] opacity-80">
                          {d === 'comfortable' ? 'Relaxed, roomy spacing' : 'Fit more tasks on screen'}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-4 border-t border-line/70 pt-5">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Home Widget</h3>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      Customize how Protask Today looks on your home screen.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-ink-muted">Widget View</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: 'today', label: 'Today' },
                          { value: 'week', label: 'Week' },
                          { value: 'all', label: 'All' },
                        ] as { value: WidgetViewMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => void onUpdateSettings({ widgetView: opt.value })}
                          className={cn(
                            'rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer',
                            settings.widgetView === opt.value
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-line bg-surface text-ink hover:bg-surface-hover'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-ink-muted">Widget Theme</span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { value: 'match-app', label: 'Match App' },
                          { value: 'light', label: 'Light' },
                          { value: 'dark', label: 'Dark' },
                          { value: 'system', label: 'System' },
                        ] as { value: WidgetThemeMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => void onUpdateSettings({ widgetTheme: opt.value })}
                          className={cn(
                            'rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer',
                            settings.widgetTheme === opt.value
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-line bg-surface text-ink hover:bg-surface-hover'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-ink-muted">Transparency</span>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {(
                        [
                          { value: 'solid', label: 'Solid 100%' },
                          { value: 'subtle', label: 'Subtle 94%' },
                          { value: 'frosted', label: 'Frosted 80%' },
                          { value: 'clear', label: 'Clear 65%' },
                        ] as { value: WidgetTransparency; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => void onUpdateSettings({ widgetTransparency: opt.value })}
                          className={cn(
                            'rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer',
                            settings.widgetTransparency === opt.value
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-line bg-surface text-ink hover:bg-surface-hover'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-medium text-ink-muted">Font Size</span>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { value: 'small', label: 'Small' },
                          { value: 'medium', label: 'Default' },
                          { value: 'large', label: 'Large' },
                        ] as { value: WidgetFontSize; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          onClick={() => void onUpdateSettings({ widgetFontSize: opt.value })}
                          className={cn(
                            'rounded-xl border px-2.5 py-2.5 text-xs font-medium transition-colors cursor-pointer',
                            settings.widgetFontSize === opt.value
                              ? 'border-accent bg-accent text-accent-foreground'
                              : 'border-line bg-surface text-ink hover:bg-surface-hover'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            )}

            {tab === 'tasks' && (
              <div className="space-y-6">
                <section className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-ink">Task Size Durations (minutes)</h3>
                  <p className="text-xs text-ink-muted">
                    Used when blocking time on the Day/Week calendar view.
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {SIZE_ORDER.map((s) => (
                      <label key={s} className="space-y-1">
                        <span className="text-xs font-medium text-ink-muted">{SIZE_LABELS[s]}</span>
                        <Input
                          type="number"
                          min={5}
                          max={480}
                          step={5}
                          value={settings.sizeDurations[s]}
                          onChange={(e) =>
                            void onUpdateSettings({
                              sizeDurations: {
                                ...settings.sizeDurations,
                                [s]: Math.max(5, Number(e.target.value) || 15),
                              },
                            })
                          }
                          className="h-8 text-xs"
                        />
                      </label>
                    ))}
                  </div>
                </section>

                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Default Calendar</span>
                    <select
                      value={settings.defaultCalendarId ?? ''}
                      onChange={(e) => void onUpdateSettings({ defaultCalendarId: e.target.value || null })}
                      className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="">None</option>
                      {calendars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Start of Week</span>
                    <select
                      value={settings.startOfWeek}
                      onChange={(e) => void onUpdateSettings({ startOfWeek: Number(e.target.value) as 0 | 1 })}
                      className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value={1}>Monday</option>
                      <option value={0}>Sunday</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Time Format</span>
                    <select
                      value={settings.timeFormat}
                      onChange={(e) => void onUpdateSettings({ timeFormat: e.target.value as TimeFormat })}
                      className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="12h">12-hour (2:30 PM)</option>
                      <option value="24h">24-hour (14:30)</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-medium text-ink-muted">Date Format</span>
                    <select
                      value={settings.dateFormat}
                      onChange={(e) => void onUpdateSettings({ dateFormat: e.target.value as DateFormat })}
                      className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="MMM d">Dec 21</option>
                      <option value="dd/MM/yyyy">21/12/2026</option>
                      <option value="MM/dd/yyyy">12/21/2026</option>
                      <option value="yyyy-MM-dd">2026-12-21</option>
                    </select>
                  </label>
                </section>

                <section className="space-y-3 border-t border-line pt-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-ink">Show completed tasks</p>
                      <p className="text-[11px] text-ink-muted">Display checked-off tasks with strikethrough</p>
                    </div>
                    <Switch
                      checked={settings.showCompleted}
                      onCheckedChange={(v) => void onUpdateSettings({ showCompleted: v })}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <label className="space-y-1">
                      <span className="text-xs font-medium text-ink-muted">Auto-archive (days)</span>
                      <Input
                        type="number"
                        min={0}
                        max={365}
                        value={settings.autoArchiveDays}
                        onChange={(e) => void onUpdateSettings({ autoArchiveDays: Math.max(0, Number(e.target.value) || 0) })}
                        className="h-8 text-xs"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-xs font-medium text-ink-muted">Pagination</span>
                      <select
                        value={settings.paginationMode}
                        onChange={(e) => void onUpdateSettings({ paginationMode: e.target.value as PaginationMode })}
                        className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink"
                      >
                        <option value="paged">Pages (1 2 3)</option>
                        <option value="infinite">Load more</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-xs font-medium text-ink-muted">Tasks per page</span>
                      <Input
                        type="number"
                        min={3}
                        max={50}
                        value={settings.pageSize}
                        onChange={(e) =>
                          void onUpdateSettings({ pageSize: Math.max(3, Math.min(50, Number(e.target.value) || 6)) })
                        }
                        className="h-8 text-xs"
                      />
                    </label>
                  </div>
                </section>
              </div>
            )}

            {tab === 'sync' && (
              <div className="space-y-6">
                <section className="rounded-xl border border-line bg-surface-muted/40 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">Google Drive Sync</h3>
                      <p className="text-xs text-ink-muted">
                        {user.mode === 'google'
                          ? `Connected as ${user.email} · Folder: Protask/protask-data.json`
                          : 'Running in offline Local-First mode (zero backend)'}
                      </p>
                    </div>
                    {user.mode === 'google' ? (
                      <Button size="sm" variant="secondary" onClick={onSyncNow} disabled={syncState.status === 'syncing'}>
                        <RefreshCw className={cn('h-3.5 w-3.5', syncState.status === 'syncing' && 'animate-spin')} />
                        Sync Now
                      </Button>
                    ) : (
                      <Button size="sm" onClick={onConnectGoogle}>
                        Connect Google
                      </Button>
                    )}
                  </div>

                  {syncState.lastSyncedAt && (
                    <p className="text-[11px] text-ink-subtle">
                      Last synced: {new Date(syncState.lastSyncedAt).toLocaleString()}
                    </p>
                  )}
                  {syncState.error && (
                    <p className="rounded-lg border border-danger/25 bg-danger/5 px-3 py-1.5 text-xs text-danger">
                      {syncState.error}
                    </p>
                  )}
                </section>

                {user.mode === 'google' && (
                  <section className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <History className="h-3.5 w-3.5" />
                      Rolling Drive Backups
                    </div>
                    {loadingBackups ? (
                      <p className="text-xs text-ink-subtle">Loading backups…</p>
                    ) : backups.length === 0 ? (
                      <p className="text-xs text-ink-subtle">No Drive backup snapshots yet.</p>
                    ) : (
                      <div className="max-h-40 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                        {backups.map((b) => (
                          <div key={b.id} className="flex items-center justify-between px-3 py-2 text-xs">
                            <span className="truncate text-ink">{new Date(b.createdTime).toLocaleString()}</span>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={async () => {
                                await onRestoreBackup(b.id);
                                onToast('Backup restored', { variant: 'success' });
                              }}
                            >
                              Restore
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}

                <section className="space-y-2.5 border-t border-line pt-4">
                  <h3 className="text-sm font-semibold text-ink">Export &amp; Import</h3>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={handleExport}>
                      <Download className="h-3.5 w-3.5" /> Export JSON
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                      <Upload className="h-3.5 w-3.5" /> Import JSON
                    </Button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={handleImportFile}
                    />
                  </div>
                </section>

                <section className="space-y-2.5 border-t border-line pt-4">
                  <h3 className="text-sm font-semibold text-danger">Reset Local Data</h3>
                  {!confirmReset ? (
                    <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)}>
                      <Trash2 className="h-3.5 w-3.5 text-danger" /> Reset local database…
                    </Button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3">
                      <p className="w-full text-xs text-ink">
                        Clear all local tasks on this device? (Remote Drive data stays safe until next sync.)
                      </p>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={async () => {
                          await onResetLocal(false);
                          setConfirmReset(false);
                          onToast('Local data cleared');
                        }}
                      >
                        Clear everything
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await onResetLocal(true);
                          setConfirmReset(false);
                          onToast('Sample tasks restored');
                        }}
                      >
                        Reset with samples
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                        Cancel
                      </Button>
                    </div>
                  )}
                </section>
              </div>
            )}

            {tab === 'notifications' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Task Reminders</h3>
                    <p className="text-xs text-ink-muted">
                      Local scheduled alerts on iOS, Android &amp; Desktop; in-tab alerts on Web (zero backend).
                    </p>
                  </div>
                  <Switch
                    checked={settings.notificationsEnabled}
                    onCheckedChange={(v) => void handleToggleNotifications(v)}
                  />
                </div>

                <label className="block max-w-xs space-y-1">
                  <span className="text-xs font-medium text-ink-muted">Default lead time</span>
                  <select
                    value={settings.reminderLeadMinutes}
                    disabled={!settings.notificationsEnabled}
                    onChange={(e) => void onUpdateSettings({ reminderLeadMinutes: Number(e.target.value) })}
                    className="h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-xs text-ink disabled:opacity-50"
                  >
                    <option value={0}>At start time</option>
                    <option value={5}>5 minutes before</option>
                    <option value={10}>10 minutes before</option>
                    <option value={15}>15 minutes before</option>
                    <option value={30}>30 minutes before</option>
                    <option value={60}>1 hour before</option>
                  </select>
                </label>
              </div>
            )}

            {showShortcuts && tab === 'shortcuts' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-ink-muted">
                    Use <code className="rounded bg-surface-muted px-1">Mod</code> for ⌘ / Ctrl.
                  </p>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void onUpdateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } })}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reset defaults
                  </Button>
                </div>

                <div className="space-y-2">
                  {(Object.keys(SHORTCUT_LABELS) as ShortcutAction[]).map((action) => (
                    <div key={action} className="flex items-center justify-between gap-3">
                      <span className="text-xs text-ink-muted">{SHORTCUT_LABELS[action]}</span>
                      <div className="flex items-center gap-2">
                        <Input
                          value={settings.shortcuts[action]}
                          onChange={(e) =>
                            void onUpdateSettings({
                              shortcuts: { ...settings.shortcuts, [action]: e.target.value },
                            })
                          }
                          className="h-7 w-32 font-mono text-[11px]"
                        />
                        <span className="hidden w-16 text-right font-mono text-[10px] text-ink-subtle sm:inline">
                          {formatShortcutLabel(settings.shortcuts[action])}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
