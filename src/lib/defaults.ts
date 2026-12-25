import type { AppSettings, CalendarBucket, ShortcutAction, ShortcutMap, Tag, Task, TaskSize } from '@/types/domain';
import { nowIso, todayDateString } from '@/lib/utils';

export const REPO_URL = 'https://github.com/as-ajitsingh/protask';
export const WEBSITE_URL = 'https://as-ajitsingh.github.io/protask';
export const GOOGLE_DRIVE_SETUP_URL = `${WEBSITE_URL}/faq.html#google-drive-setup`;

export const SIZE_ORDER: TaskSize[] = ['S', 'M', 'L', 'XL'];

export const SIZE_LABELS: Record<TaskSize, string> = {
  S: 'Small',
  M: 'Medium',
  L: 'Large',
  XL: 'XL',
};

export const PRIORITY_META = {
  none: { label: 'None', color: '#94a3b8' },
  low: { label: 'Low', color: '#64748b' },
  medium: { label: 'Medium', color: '#2563eb' },
  high: { label: 'High', color: '#d97706' },
  urgent: { label: 'Urgent', color: '#dc2626' },
} as const;

export const PALETTE_COLORS = [
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#f59e0b',
  '#ef4444',
  '#06b6d4',
  '#ec4899',
  '#64748b',
];

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
}

export const PROJECT_ICON_OPTIONS = [
  '🛒',
  '✈️',
  '📚',
  '🏠',
  '💼',
  '🎯',
  '🎁',
  '🍳',
  '💪',
  '🛠️',
  '🎵',
  '🌿',
] as const;

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'tpl-shopping',
    name: 'Shopping',
    description: 'Groceries and household items',
    color: '#10b981',
    icon: '🛒',
  },
  {
    id: 'tpl-travel',
    name: 'Travel',
    description: 'Flights, stays, and packing checklist',
    color: '#3b82f6',
    icon: '✈️',
  },
  {
    id: 'tpl-reading',
    name: 'Reading List',
    description: 'Books and articles to read',
    color: '#8b5cf6',
    icon: '📚',
  },
  {
    id: 'tpl-home',
    name: 'Home',
    description: 'Chores, repairs, and upgrades',
    color: '#f59e0b',
    icon: '🏠',
  },
];

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  quickAdd: 'Mod+K',
  search: '/',
  commandPalette: 'Mod+/',
  openSettings: 'Mod+,',
  manageCalendars: 'Mod+Shift+C',
  openProjects: 'p',
  viewList: '1',
  viewGrid: '2',
  viewCalendar: '3',
  syncNow: 'Mod+Shift+S',
  filterToday: 't',
  filterWeek: 'w',
  filterAll: 'a',
};

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  quickAdd: 'Quick add task',
  search: 'Focus search',
  commandPalette: 'Keyboard shortcuts',
  openSettings: 'Open Settings',
  manageCalendars: 'Manage Calendars',
  openProjects: 'Open Projects',
  viewList: 'Switch to List view',
  viewGrid: 'Switch to Grid view',
  viewCalendar: 'Switch to Calendar view',
  syncNow: 'Sync with Google Drive',
  filterToday: 'Filter: Today',
  filterWeek: 'Filter: Week',
  filterAll: 'Filter: All',
};

export function createDefaultSettings(): AppSettings {
  return {
    theme: 'light',
    widgetView: 'today',
    widgetTheme: 'match-app',
    widgetTransparency: 'subtle',
    widgetFontSize: 'medium',
    density: 'comfortable',
    sizeDurations: {
      S: 15,
      M: 30,
      L: 60,
      XL: 120,
    },
    defaultCalendarId: 'cal-office',
    startOfWeek: 1,
    timeFormat: '12h',
    dateFormat: 'MMM d',
    showCompleted: true,
    autoArchiveDays: 30,
    paginationMode: 'paged',
    pageSize: 6,
    notificationsEnabled: false,
    reminderLeadMinutes: 10,
    shortcuts: { ...DEFAULT_SHORTCUTS },
    updatedAt: '1970-01-01T00:00:00.000Z',
  };
}

export function createDefaultCalendars(): CalendarBucket[] {
  const ts = nowIso();
  return [
    {
      id: 'cal-office',
      name: 'Office',
      color: '#3b82f6',
      isDefault: true,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
    {
      id: 'cal-personal',
      name: 'Personal',
      color: '#10b981',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
    {
      id: 'cal-errands',
      name: 'Errands',
      color: '#f59e0b',
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
  ];
}

export function createDefaultTags(): Tag[] {
  const ts = nowIso();
  return [
    { id: 'tag-finance', name: 'Finance', color: '#8b5cf6', createdAt: ts, updatedAt: ts, deletedAt: null },
    { id: 'tag-focus', name: 'Focus', color: '#06b6d4', createdAt: ts, updatedAt: ts, deletedAt: null },
    { id: 'tag-home', name: 'Home', color: '#10b981', createdAt: ts, updatedAt: ts, deletedAt: null },
    { id: 'tag-quick', name: 'Quick Win', color: '#f59e0b', createdAt: ts, updatedAt: ts, deletedAt: null },
  ];
}

export function createStarterTasks(): Task[] {
  const ts = nowIso();
  const today = todayDateString();
  return [
    {
      id: 'task-seed-1',
      title: 'Radix Primitives',
      description: "Don't forget to grab the tuna one—cat's got standards now.",
      calendarIds: ['cal-office', 'cal-personal'],
      tagIds: ['tag-finance', 'tag-focus', 'tag-home', 'tag-quick'],
      date: today,
      time: '09:30',
      size: 'L',
      durationMinutes: null,
      priority: 'high',
      subtasks: [
        { id: 'sub-1', title: 'Compare accessible dialog patterns', completed: true },
        { id: 'sub-2', title: 'Check keyboard focus trap', completed: false },
      ],
      recurrence: { frequency: 'none', interval: 1, endDate: null },
      completed: false,
      completedAt: null,
      archivedAt: null,
      order: 1,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
    {
      id: 'task-seed-2',
      title: 'Buy cat food',
      description: "Everyone's calendar is chaos, so schedule the sync before Thursday.",
      calendarIds: ['cal-errands', 'cal-personal'],
      tagIds: ['tag-finance', 'tag-home'],
      date: today,
      time: '13:00',
      size: 'M',
      durationMinutes: null,
      priority: 'medium',
      subtasks: [],
      recurrence: { frequency: 'weekly', interval: 2, endDate: null },
      completed: false,
      completedAt: null,
      archivedAt: null,
      order: 2,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
    {
      id: 'task-seed-3',
      title: 'Schedule team sync',
      description: 'The fiddle leaf fig looks thirsty and slightly judgmental—fix that.',
      calendarIds: ['cal-office'],
      tagIds: ['tag-focus'],
      date: today,
      time: '15:00',
      size: 'S',
      durationMinutes: null,
      priority: 'low',
      subtasks: [],
      recurrence: { frequency: 'none', interval: 1, endDate: null },
      completed: false,
      completedAt: null,
      archivedAt: null,
      order: 3,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
    {
      id: 'task-seed-4',
      title: 'Water the plants',
      description: 'Add visuals, fix typos, and pray it looks "professional enough."',
      calendarIds: ['cal-personal'],
      tagIds: ['tag-home', 'tag-quick'],
      date: today,
      time: '18:00',
      size: 'S',
      durationMinutes: null,
      priority: 'none',
      subtasks: [],
      recurrence: { frequency: 'daily', interval: 3, endDate: null },
      completed: false,
      completedAt: null,
      archivedAt: null,
      order: 4,
      createdAt: ts,
      updatedAt: ts,
      deletedAt: null,
    },
  ];
}
