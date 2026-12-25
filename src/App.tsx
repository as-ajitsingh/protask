import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Calendar as CalendarIcon,
  CalendarRange,
  CheckCircle2,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { CalendarView } from '@/components/CalendarView';
import { DeleteProjectModal } from '@/components/DeleteProjectModal';
import { DRIVE_SYNC_BANNER_DISMISSED_KEY, DriveSyncBanner } from '@/components/DriveSyncBanner';
import { Header } from '@/components/Header';
import { LoginView } from '@/components/LoginView';
import { ManageCalendarsModal } from '@/components/ManageCalendarsModal';
import { ProjectDetailView } from '@/components/ProjectDetailView';
import { ProjectFormModal, type ProjectFormValues } from '@/components/ProjectFormModal';
import { ProjectsHub } from '@/components/ProjectsHub';
import { SettingsModal } from '@/components/SettingsModal';
import { ShortcutsModal } from '@/components/ShortcutsModal';
import { TaskCard } from '@/components/TaskCard';
import { TaskComposer } from '@/components/TaskComposer';
import { TaskEditModal } from '@/components/TaskEditModal';
import { WorkspaceSectionSwitcher } from '@/components/WorkspaceSectionSwitcher';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import {
  archiveProject,
  clearCompletedProjectTasks,
  createCalendar,
  createProject,
  createTag,
  createTask,
  deleteCalendar,
  deleteProject,
  deleteTag,
  deleteTask,
  getSettings,
  listAllCalendars,
  listAllProjects,
  listAllTags,
  listAllTasks,
  toggleTaskComplete,
  uncheckProjectTasks,
  updateCalendar,
  updateProject,
  updateSettings,
  updateTag,
  updateTask,
  type NewTaskInput,
} from '@/db/repository';
import { isGoogleOAuthConfigured } from '@/lib/auth/googleAuth';
import { createDefaultSettings, GOOGLE_DRIVE_SETUP_URL, PALETTE_COLORS, type ProjectTemplate } from '@/lib/defaults';
import { filterTasks, getActiveProjectTasks, resolveTaskProject, sortTasks } from '@/lib/filters';
import { workspaceSession } from '@/lib/workspaceSession';
import { supportsKeyboardShortcuts } from '@/lib/platform';
import { cn, formatShortcutLabel } from '@/lib/utils';
import type {
  AppSettings,
  DateFilter,
  Project,
  SyncState,
  Task,
  UserProfile,
  ViewMode,
  WorkspaceSection,
} from '@/types/domain';

function matchesCombo(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const parts = combo.toLowerCase().split('+').map((p) => p.trim());
  const key = parts[parts.length - 1];
  const needsMod = parts.includes('mod');
  const needsShift = parts.includes('shift');
  const needsAlt = parts.includes('alt');

  const hasMod = e.metaKey || e.ctrlKey;
  if (needsMod !== hasMod) return false;
  if (needsShift !== e.shiftKey) return false;
  if (needsAlt !== e.altKey) return false;

  const pressed = e.key.toLowerCase();
  if (key === ',') return pressed === ',';
  if (key === '/') return pressed === '/';
  return pressed === key;
}

const ProtaskWorkspace: React.FC = () => {
  const { toast } = useToast();

  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<AppSettings>(createDefaultSettings);
  const [syncState, setSyncState] = useState<SyncState>(workspaceSession.getSyncState());

  const [activeSection, setActiveSection] = useState<WorkspaceSection>('tasks');
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(null);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [visibleCount, setVisibleCount] = useState(6);

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [projectForm, setProjectForm] = useState<{
    open: boolean;
    project: Project | null;
    template: ProjectTemplate | null;
  }>({ open: false, project: null, template: null });
  const [deletingProject, setDeletingProject] = useState<Project | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calendarsOpen, setCalendarsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [driveBannerDismissed, setDriveBannerDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(DRIVE_SYNC_BANNER_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [slotSeed, setSlotSeed] = useState<{ date: string | null; time: string | null }>({
    date: null,
    time: null,
  });

  const composerTitleRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const tasksRaw = useLiveQuery(() => listAllTasks(), [], []);
  const calendarsRaw = useLiveQuery(() => listAllCalendars(), [], []);
  const tagsRaw = useLiveQuery(() => listAllTags(), [], []);
  const projectsRaw = useLiveQuery(() => listAllProjects(), [], []);
  const storedSettings = useLiveQuery(() => getSettings(), [], null);

  const openTasksView = useCallback(() => {
    setActiveSection('tasks');
    setActiveProjectId(null);
  }, []);

  const calendars = useMemo(() => calendarsRaw.filter((c) => !c.deletedAt), [calendarsRaw]);
  const tags = useMemo(() => tagsRaw.filter((t) => !t.deletedAt), [tagsRaw]);
  const projects = useMemo(() => projectsRaw.filter((p) => !p.deletedAt), [projectsRaw]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const activeProject = useMemo(
    () => (activeProjectId ? projectMap.get(activeProjectId) ?? null : null),
    [activeProjectId, projectMap]
  );

  useEffect(() => {
    if (!storedSettings) return;
    setSettings((prev) => {
      if (prev.updatedAt === storedSettings.updatedAt && JSON.stringify(prev) === JSON.stringify(storedSettings)) {
        return prev;
      }
      return storedSettings;
    });
  }, [storedSettings]);

  // Boot workspace lifecycle via WorkspaceSession
  useEffect(() => {
    let active = true;
    let dispose = () => {};
    void workspaceSession.boot(setSyncState).then((res) => {
      if (!active) {
        res.dispose();
        return;
      }
      dispose = res.dispose;
      setUser(res.user);
      setSettings(res.settings);
      setVisibleCount(res.settings.pageSize);
      setReady(true);
    });
    return () => {
      active = false;
      dispose();
    };
  }, []);

  // Theme application + native status bar sync
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', dark);
      void workspaceSession.syncTheme(dark);
    };
    apply();
    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings.theme]);

  // Push live snapshot to Android Home Screen Widget
  useEffect(() => {
    if (!ready) return;
    workspaceSession.scheduleWidgetPush(tasksRaw, calendars, settings);
  }, [ready, tasksRaw, calendars, settings]);

  // Reconcile pending widget toggles & handle widget deep-link actions
  useEffect(() => {
    if (!ready) return;
    let active = true;
    let detach = () => {};

    void workspaceSession
      .attachWidgetBridge({
        onSettingsChanged: setSettings,
        onLaunchAction: (launch) => {
          if (launch.action === 'quick_add') {
            setSlotSeed({ date: null, time: null });
            setQuickAddOpen(true);
          } else if (launch.action === 'edit_task' && launch.taskId) {
            void workspaceSession.getTaskForEdit(launch.taskId).then((target) => {
              if (target) setEditingTask(target);
            });
          } else if (launch.action === 'open_today') {
            setActiveSection('tasks');
            setActiveProjectId(null);
            setViewMode('list');
            setDateFilter('today');
          } else if (launch.action === 'open_week') {
            setActiveSection('tasks');
            setActiveProjectId(null);
            setViewMode('list');
            setDateFilter('week');
          } else if (launch.action === 'open_all') {
            setActiveSection('tasks');
            setActiveProjectId(null);
            setViewMode('list');
            setDateFilter('all');
          }
        },
      })
      .then((fn) => {
        if (!active) {
          fn();
          return;
        }
        detach = fn;
      });

    return () => {
      active = false;
      detach();
    };
  }, [ready]);

  // Android hardware back button handling
  useEffect(() => {
    let cleanup = () => {};
    void workspaceSession.attachBackButton(() => {
      if (quickAddOpen) {
        setQuickAddOpen(false);
        return true;
      }
      if (editingTask) {
        setEditingTask(null);
        return true;
      }
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (calendarsOpen) {
        setCalendarsOpen(false);
        return true;
      }
      if (deletingProject) {
        setDeletingProject(null);
        return true;
      }
      if (projectForm.open) {
        setProjectForm({ open: false, project: null, template: null });
        return true;
      }
      if (shortcutsOpen) {
        setShortcutsOpen(false);
        return true;
      }
      if (activeSection === 'projects') {
        if (activeProjectId) {
          setActiveProjectId(null);
        } else {
          setActiveSection('tasks');
        }
        return true;
      }
      if (viewMode !== 'list') {
        setViewMode('list');
        return true;
      }
      return false;
    }).then((fn) => {
      cleanup = fn;
    });
    return () => cleanup();
  }, [
    quickAddOpen,
    editingTask,
    settingsOpen,
    calendarsOpen,
    deletingProject,
    projectForm.open,
    shortcutsOpen,
    activeSection,
    activeProjectId,
    viewMode,
  ]);

  // Local reminder scheduling
  useEffect(() => {
    if (!ready) return;
    void workspaceSession.syncReminders(tasksRaw, settings, (title, body) => {
      toast(title, { description: body });
    });
  }, [ready, tasksRaw, settings, toast]);

  const handleGoogleLogin = useCallback(async () => {
    const profile = await workspaceSession.loginWithGoogle();
    setUser(profile);
    toast('Connected to Google Drive', { description: profile.email, variant: 'success' });
  }, [toast]);

  const handleLocalContinue = useCallback(async () => {
    const profile = await workspaceSession.continueLocally();
    setUser(profile);
  }, []);

  const handleLogout = useCallback(async () => {
    await workspaceSession.logout(user);
    setUser(null);
  }, [user]);

  const handleSyncNow = useCallback(async () => {
    const { ok, error } = await workspaceSession.syncNow(false);
    if (ok) {
      toast('Synced with Google Drive', { variant: 'success' });
    } else if (error) {
      toast('Sync issue', { description: error, variant: 'error' });
    }
  }, [toast]);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await updateSettings(patch);
    setSettings(next);
  }, []);

  const handleAddTask = useCallback(
    async (input: NewTaskInput) => {
      await createTask(input);
      toast('Task added', { variant: 'success' });
    },
    [toast]
  );

  const handleDismissDriveBanner = useCallback(() => {
    setDriveBannerDismissed(true);
    try {
      window.localStorage.setItem(DRIVE_SYNC_BANNER_DISMISSED_KEY, 'true');
    } catch {
      // Ignore storage errors (e.g., private browsing restrictions)
    }
  }, []);

  const handleAddDriveSetupTask = useCallback(async () => {
    const defaultCalId = settings.defaultCalendarId ?? calendars[0]?.id ?? null;
    await createTask({
      title: 'Set up Google Drive sync for Protask',
      description: `Follow the setup guide to connect your own Google Drive for multi-device sync: ${GOOGLE_DRIVE_SETUP_URL}`,
      calendarIds: defaultCalId ? [defaultCalId] : [],
      date: null,
      priority: 'low',
    });
    handleDismissDriveBanner();
    toast('Added to your tasks', {
      description: 'You can find it anytime in All tasks.',
      variant: 'success',
    });
  }, [settings.defaultCalendarId, calendars, handleDismissDriveBanner, toast]);

  const handleToggleComplete = useCallback(
    async (id: string) => {
      const res = await toggleTaskComplete(id);
      if (res?.spawned) {
        toast('Completed · next occurrence scheduled', {
          description: `Scheduled for ${res.spawned.date}`,
          variant: 'success',
        });
      }
    },
    [toast]
  );

  const handleDeleteTask = useCallback(
    async (id: string) => {
      await deleteTask(id);
      toast('Task deleted');
    },
    [toast]
  );

  const handleQuickCreateTag = useCallback(async (name: string) => {
    const color = PALETTE_COLORS[Math.floor(Math.random() * PALETTE_COLORS.length)];
    return createTag(name, color);
  }, []);

  const handleSaveProject = useCallback(
    async (values: ProjectFormValues, existingId?: string) => {
      if (existingId) {
        await updateProject(existingId, values);
        toast('Project updated', { variant: 'success' });
      } else {
        const created = await createProject(values);
        toast('Project created', { variant: 'success' });
        setActiveSection('projects');
        setActiveProjectId(created.id);
      }
    },
    [toast]
  );

  const handleArchiveProject = useCallback(
    async (project: Project, archived: boolean) => {
      await archiveProject(project.id, archived);
      toast(archived ? 'Project archived' : 'Project restored', { variant: 'success' });
      if (archived && activeProjectId === project.id) {
        setActiveProjectId(null);
      }
    },
    [toast, activeProjectId]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string, mode: 'keep-tasks' | 'delete-tasks') => {
      await deleteProject(projectId, mode);
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
      }
      toast(
        mode === 'delete-tasks' ? 'Project and tasks deleted' : 'Project deleted · tasks kept',
        { variant: 'success' }
      );
    },
    [toast, activeProjectId]
  );

  const handleUncheckProjectTasks = useCallback(
    async (projectId: string) => {
      const count = await uncheckProjectTasks(projectId);
      if (count > 0) {
        toast(`Unchecked ${count} ${count === 1 ? 'item' : 'items'}`, { variant: 'success' });
      }
    },
    [toast]
  );

  const handleClearCompletedProjectTasks = useCallback(
    async (projectId: string) => {
      const count = await clearCompletedProjectTasks(projectId);
      if (count > 0) {
        toast(`Cleared ${count} completed ${count === 1 ? 'item' : 'items'}`);
      }
    },
    [toast]
  );

  const handleFetchBackups = useCallback(() => workspaceSession.fetchBackups(), []);

  const showShortcuts = supportsKeyboardShortcuts();

  // Keyboard shortcuts (Web & Desktop only)
  useEffect(() => {
    if (!user || !showShortcuts) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      const modalOpen = Boolean(document.querySelector('[role="dialog"]'));

      const s = settings.shortcuts;
      if (matchesCombo(e, s.openSettings)) {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (matchesCombo(e, s.commandPalette)) {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (matchesCombo(e, s.manageCalendars)) {
        e.preventDefault();
        setCalendarsOpen(true);
      } else if (matchesCombo(e, s.syncNow) && user.mode === 'google') {
        e.preventDefault();
        void handleSyncNow();
      } else if (matchesCombo(e, s.quickAdd)) {
        e.preventDefault();
        if (window.innerWidth < 768 || (activeSection === 'projects' && activeProject)) {
          setSlotSeed({ date: null, time: null });
          setQuickAddOpen(true);
        } else {
          composerTitleRef.current?.focus();
          composerTitleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      } else if (!inInput && !modalOpen) {
        if (matchesCombo(e, s.search)) {
          e.preventDefault();
          searchInputRef.current?.focus();
        } else if (matchesCombo(e, s.openProjects)) {
          setActiveSection('projects');
          setActiveProjectId(null);
        } else if (matchesCombo(e, s.viewList)) {
          openTasksView();
          setViewMode('list');
        } else if (matchesCombo(e, s.viewGrid)) {
          openTasksView();
          setViewMode('grid');
        } else if (matchesCombo(e, s.viewCalendar)) {
          openTasksView();
          setViewMode('calendar');
        } else if (matchesCombo(e, s.filterToday)) {
          openTasksView();
          setDateFilter('today');
        } else if (matchesCombo(e, s.filterWeek)) {
          openTasksView();
          setDateFilter('week');
        } else if (matchesCombo(e, s.filterAll)) {
          openTasksView();
          setDateFilter('all');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user, showShortcuts, settings.shortcuts, handleSyncNow, activeSection, activeProject, openTasksView]);

  const liveProjectIds = useMemo(
    () => new Set(projectsRaw.filter((p) => !p.deletedAt).map((p) => p.id)),
    [projectsRaw]
  );

  const filteredTasks = useMemo(() => {
    const filtered = filterTasks(tasksRaw, {
      dateFilter,
      searchQuery,
      showCompleted: settings.showCompleted,
      selectedCalendarId,
      selectedTagId,
      liveProjectIds,
      startOfWeekDay: settings.startOfWeek,
    });
    return sortTasks(filtered);
  }, [tasksRaw, dateFilter, searchQuery, settings.showCompleted, settings.startOfWeek, selectedCalendarId, selectedTagId, liveProjectIds]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset pagination when active filters change
  useEffect(() => {
    setPage(1);
    setVisibleCount(settings.pageSize);
  }, [dateFilter, searchQuery, selectedCalendarId, selectedTagId, settings.pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / settings.pageSize));
  const safePage = Math.min(page, totalPages);

  const displayedTasks = useMemo(() => {
    if (viewMode === 'calendar') return filteredTasks;
    if (settings.paginationMode === 'infinite') {
      return filteredTasks.slice(0, visibleCount);
    }
    const start = (safePage - 1) * settings.pageSize;
    return filteredTasks.slice(start, start + settings.pageSize);
  }, [filteredTasks, viewMode, settings.paginationMode, settings.pageSize, safePage, visibleCount]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-ink-subtle">
        Loading Protask…
      </div>
    );
  }

  if (!user) {
    return <LoginView onGoogleLogin={handleGoogleLogin} onLocalContinue={handleLocalContinue} />;
  }

  const activeCalFilter = calendars.find((c) => c.id === selectedCalendarId);
  const activeTagFilter = tags.find((t) => t.id === selectedTagId);
  const activeProjectsCount = projects.filter((p) => !p.archivedAt).length;

  return (
    <div className="flex min-h-screen flex-col bg-canvas pb-20 md:pb-8">
      <Header
        user={user}
        settings={settings}
        syncState={syncState}
        onSyncNow={handleSyncNow}
        onOpenCalendars={() => setCalendarsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onConnectGoogle={async () => {
          try {
            await handleGoogleLogin();
          } catch (err) {
            toast('Google sign-in unavailable', {
              description: err instanceof Error ? err.message : undefined,
              variant: 'error',
            });
          }
        }}
        onLogout={handleLogout}
        onResetHome={() => {
          setActiveSection('tasks');
          setActiveProjectId(null);
          setDateFilter('all');
          setSearchQuery('');
          setSelectedCalendarId(null);
          setSelectedTagId(null);
          setViewMode('list');
        }}
      />

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col gap-5 px-4 pt-2 sm:px-6">
        {/* Composer card (kept visible on Tasks & Projects Hub so toggling never jumps) */}
        {!(activeSection === 'projects' && activeProject) && (
          <div className="hidden md:block">
            <TaskComposer
              calendars={calendars}
              tags={tags}
              projects={projects}
              settings={settings}
              onAddTask={handleAddTask}
              onCreateTag={handleQuickCreateTag}
              titleInputRef={composerTitleRef}
            />
          </div>
        )}

        {activeSection === 'projects' ? (
          activeProject ? (
            <ProjectDetailView
              key={activeProject.id}
              project={activeProject}
              tasks={tasksRaw}
              calendars={calendars}
              tags={tags}
              settings={settings}
              onBack={() => setActiveProjectId(null)}
              onAddTask={handleAddTask}
              onToggleComplete={handleToggleComplete}
              onEditTask={setEditingTask}
              onDeleteTask={handleDeleteTask}
              onEditProject={(proj) =>
                setProjectForm({ open: true, project: proj, template: null })
              }
              onArchiveProject={handleArchiveProject}
              onDeleteProject={setDeletingProject}
              onUncheckAll={handleUncheckProjectTasks}
              onClearCompleted={handleClearCompletedProjectTasks}
            />
          ) : (
            <ProjectsHub
              projects={projectsRaw}
              tasks={tasksRaw}
              settings={settings}
              taskCount={filteredTasks.length}
              onSelectSection={(sec) => {
                setActiveSection(sec);
                if (sec === 'tasks') setActiveProjectId(null);
              }}
              onSelectProject={(id) => setActiveProjectId(id)}
              onCreateProject={(template) =>
                setProjectForm({ open: true, project: null, template: template ?? null })
              }
              onToggleTaskComplete={handleToggleComplete}
            />
          )
        ) : (
        <>
        {!isGoogleOAuthConfigured() && !driveBannerDismissed && (
          <DriveSyncBanner
            onAddTaskForLater={handleAddDriveSetupTask}
            onDismiss={handleDismissDriveBanner}
          />
        )}

        {/* Main Tasks card */}
        <section className="card-elevated rounded-xl p-4 sm:p-5">
          {/* Card Header */}
          <div className="flex flex-col gap-3 border-b border-line/70 pb-3.5 md:flex-row md:flex-wrap md:items-center md:justify-between">
            <div className="flex items-center justify-between gap-2 md:justify-start">
              <WorkspaceSectionSwitcher
                activeSection="tasks"
                taskCount={filteredTasks.length}
                projectCount={activeProjectsCount}
                onSelect={(sec) => {
                  setActiveSection(sec);
                  setActiveProjectId(null);
                }}
              />

              {/* Mobile View Mode Switcher (aligned cleanly with Tasks heading) */}
              <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5 md:hidden">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="List view"
                  className={cn(
                    'flex h-7 w-8 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'list' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Grid view"
                  className={cn(
                    'flex h-7 w-8 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'grid' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('calendar')}
                  aria-label="Calendar view"
                  className={cn(
                    'flex h-7 w-8 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'calendar' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-end gap-2">
              <div className="relative w-full md:max-w-[190px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Task"
                  className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-7 text-xs text-ink placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15 md:h-8"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Date Filter Tabs (Desktop only — mobile uses Bottom Navigation bar) */}
              <div className="hidden rounded-lg border border-line bg-surface-muted p-0.5 md:inline-flex">
                {(['today', 'week', 'all'] as DateFilter[]).map((f) => (
                  <button
                    type="button"
                    key={f}
                    onClick={() => setDateFilter(f)}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors cursor-pointer',
                      dateFilter === f
                        ? 'bg-accent text-accent-foreground shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    )}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {/* Desktop View Mode Switcher (List / Grid / Calendar) */}
              <div className="hidden rounded-lg border border-line bg-surface-muted p-0.5 md:inline-flex">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  title={showShortcuts ? 'List view (1)' : 'List view'}
                  aria-label="List view"
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'list' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  title={showShortcuts ? 'Grid view (2)' : 'Grid view'}
                  aria-label="Grid view"
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'grid' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('calendar')}
                  title={showShortcuts ? 'Calendar time-block view (3)' : 'Calendar view'}
                  aria-label="Calendar view"
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer',
                    viewMode === 'calendar' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <CalendarIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Subtle quick filter pills for Calendars & Tags */}
          {(calendars.length > 0 || activeCalFilter || activeTagFilter) && viewMode !== 'calendar' && (
            <div className="no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-line/50 py-2.5 md:flex-wrap">
              {calendars.map((cal) => {
                const active = selectedCalendarId === cal.id;
                return (
                  <button
                    type="button"
                    key={cal.id}
                    onClick={() => setSelectedCalendarId(active ? null : cal.id)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer md:py-0.5',
                      active
                        ? 'border-accent bg-accent text-accent-foreground'
                        : 'border-line bg-surface-muted/60 text-ink-muted hover:text-ink'
                    )}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: cal.color }} />
                    {cal.name}
                  </button>
                );
              })}
              {activeTagFilter && (
                <button
                  type="button"
                  onClick={() => setSelectedTagId(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-medium text-accent-foreground cursor-pointer"
                >
                  #{activeTagFilter.name} <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          {/* Content area */}
          <div className="pt-2">
            {viewMode === 'calendar' ? (
              <CalendarView
                tasks={filteredTasks}
                calendars={calendars}
                settings={settings}
                onEditTask={setEditingTask}
                onQuickAddAtSlot={(date, time) => {
                  setSlotSeed({ date, time });
                  setQuickAddOpen(true);
                }}
              />
            ) : displayedTasks.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <CheckCircle2 className="h-9 w-9 text-ink-subtle/60" />
                <p className="mt-3 text-sm font-medium text-ink">Nothing here yet</p>
                <p className="mt-1 text-xs text-ink-muted">
                  {searchQuery
                    ? 'Try a different search term or clear your filters.'
                    : showShortcuts
                      ? `Press ${formatShortcutLabel(settings.shortcuts.quickAdd)} to add your next task.`
                      : 'Tap + to add your next task.'}
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                {displayedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    calendars={calendars}
                    tags={tags}
                    project={resolveTaskProject(task, projectMap) ?? null}
                    settings={settings}
                    layout="grid"
                    onToggleComplete={handleToggleComplete}
                    onEdit={setEditingTask}
                    onDelete={handleDeleteTask}
                    onOpenProject={(projId) => {
                      setActiveSection('projects');
                      setActiveProjectId(projId);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div>
                {displayedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    calendars={calendars}
                    tags={tags}
                    project={resolveTaskProject(task, projectMap) ?? null}
                    settings={settings}
                    layout="list"
                    onToggleComplete={handleToggleComplete}
                    onEdit={setEditingTask}
                    onDelete={handleDeleteTask}
                    onOpenProject={(projId) => {
                      setActiveSection('projects');
                      setActiveProjectId(projId);
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Pagination */}
          {viewMode !== 'calendar' && filteredTasks.length > settings.pageSize && (
            <div className="mt-4 flex items-center justify-center gap-1.5 border-t border-line/60 pt-4">
              {settings.paginationMode === 'infinite' ? (
                visibleCount < filteredTasks.length && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setVisibleCount((prev) => prev + settings.pageSize)}
                  >
                    Load more ({filteredTasks.length - visibleCount} remaining)
                  </Button>
                )
              ) : (
                Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
                  <button
                    type="button"
                    key={p}
                    onClick={() => setPage(p)}
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-md text-xs font-medium transition-colors cursor-pointer',
                      safePage === p
                        ? 'bg-surface-muted font-semibold text-ink ring-1 ring-line-strong'
                        : 'text-ink-subtle hover:bg-surface-hover hover:text-ink'
                    )}
                  >
                    {p}
                  </button>
                ))
              )}
            </div>
          )}
        </section>
        </>
        )}
      </main>

      <footer className="mt-10 hidden text-center text-[11px] font-medium tracking-wide text-ink-subtle md:block">
        PROTASK ©2026 | MIT License
      </footer>

      {/* Mobile Floating Quick-Add Button */}
      <button
        type="button"
        onClick={() => {
          setSlotSeed({ date: null, time: null });
          setQuickAddOpen(true);
        }}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-13 w-13 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg transition-transform active:scale-95 md:hidden cursor-pointer"
        aria-label="Add task"
      >
        <Plus className="h-5 w-5" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex min-h-16 items-center justify-around border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
        {(
          [
            { label: 'Today', active: activeSection === 'tasks' && viewMode !== 'calendar' && dateFilter === 'today', icon: CheckCircle2, onClick: () => { setActiveSection('tasks'); setActiveProjectId(null); setViewMode('list'); setDateFilter('today'); } },
            { label: 'Week', active: activeSection === 'tasks' && viewMode !== 'calendar' && dateFilter === 'week', icon: CalendarRange, onClick: () => { setActiveSection('tasks'); setActiveProjectId(null); setViewMode('list'); setDateFilter('week'); } },
            { label: 'All', active: activeSection === 'tasks' && viewMode !== 'calendar' && dateFilter === 'all', icon: List, onClick: () => { setActiveSection('tasks'); setActiveProjectId(null); setViewMode('list'); setDateFilter('all'); } },
            { label: 'Calendar', active: activeSection === 'tasks' && viewMode === 'calendar', icon: CalendarIcon, onClick: () => { setActiveSection('tasks'); setActiveProjectId(null); setViewMode('calendar'); } },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.label}
              onClick={item.onClick}
              className={cn(
                'flex flex-col items-center gap-0.5 px-2.5 py-1 text-[10px] font-medium cursor-pointer',
                item.active ? 'text-ink' : 'text-ink-subtle'
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quick-Add Sheet / Modal */}
      <Dialog open={quickAddOpen} onOpenChange={setQuickAddOpen}>
        <DialogContent className="max-w-lg p-5">
          <DialogHeader className="border-0 px-0 pb-3 pt-0">
            <DialogTitle>
              {activeSection === 'projects' && activeProject
                ? `New item in ${activeProject.name}`
                : 'New Task'}
            </DialogTitle>
          </DialogHeader>
          <TaskComposer
            key={`${activeSection}-${activeProjectId ?? 'none'}-${slotSeed.date ?? 'd'}-${slotSeed.time ?? 't'}`}
            compact
            calendars={calendars}
            tags={tags}
            projects={projects}
            settings={settings}
            initialDate={slotSeed.date}
            initialTime={slotSeed.time}
            initialProjectId={activeSection === 'projects' ? activeProjectId : null}
            onAddTask={handleAddTask}
            onCreateTag={handleQuickCreateTag}
            onSubmitted={() => setQuickAddOpen(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Task Edit Modal */}
      <TaskEditModal
        task={editingTask}
        calendars={calendars}
        tags={tags}
        projects={projects}
        settings={settings}
        onClose={() => setEditingTask(null)}
        onSave={async (id, patch) => {
          await updateTask(id, patch);
          toast('Task updated', { variant: 'success' });
        }}
        onDelete={handleDeleteTask}
        onCreateTag={handleQuickCreateTag}
      />

      {/* Project Create / Edit Modal */}
      <ProjectFormModal
        open={projectForm.open}
        project={projectForm.project}
        initialTemplate={projectForm.template}
        onClose={() => setProjectForm({ open: false, project: null, template: null })}
        onSave={handleSaveProject}
      />

      {/* Project Delete Confirmation Modal */}
      <DeleteProjectModal
        project={deletingProject}
        taskCount={deletingProject ? getActiveProjectTasks(deletingProject.id, tasksRaw).length : 0}
        onClose={() => setDeletingProject(null)}
        onDelete={handleDeleteProject}
        onArchive={(id) => {
          const target = projectMap.get(id);
          if (target) return handleArchiveProject(target, true);
          return Promise.resolve();
        }}
      />

      {/* Manage Calendars & Tags */}
      <ManageCalendarsModal
        open={calendarsOpen}
        onClose={() => setCalendarsOpen(false)}
        calendars={calendars}
        tags={tags}
        settings={settings}
        onCreateCalendar={async (name, color) => {
          await createCalendar(name, color);
        }}
        onUpdateCalendar={updateCalendar}
        onDeleteCalendar={deleteCalendar}
        onSetDefaultCalendar={async (id) => {
          await handleUpdateSettings({ defaultCalendarId: id });
        }}
        onCreateTag={async (name, color) => {
          await createTag(name, color);
        }}
        onUpdateTag={updateTag}
        onDeleteTag={deleteTag}
      />

      {/* Keyboard Shortcuts (Web & Desktop only) */}
      {showShortcuts && (
        <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} settings={settings} />
      )}

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        calendars={calendars}
        user={user}
        syncState={syncState}
        onUpdateSettings={handleUpdateSettings}
        onConnectGoogle={handleGoogleLogin}
        onSyncNow={handleSyncNow}
        onExportJson={() => workspaceSession.exportData()}
        onImportJson={async (snap) => {
          const nextSettings = await workspaceSession.importData(snap);
          setSettings(nextSettings);
        }}
        onResetLocal={async (includeSamples) => {
          const nextSettings = await workspaceSession.resetData(includeSamples);
          setSettings(nextSettings);
        }}
        onFetchBackups={handleFetchBackups}
        onRestoreBackup={async (backupId) => {
          const nextSettings = await workspaceSession.restoreBackup(backupId);
          setSettings(nextSettings);
        }}
        onToast={toast}
      />
    </div>
  );
};

export const App: React.FC = () => (
  <ToastProvider>
    <ProtaskWorkspace />
  </ToastProvider>
);

export default App;
