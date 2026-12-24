import type React from 'react';
import { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronRight,
  Flag,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { TaskCard } from '@/components/TaskCard';
import { Button } from '@/components/ui/Button';
import { Checkbox, Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Controls';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import type { NewTaskInput } from '@/db/repository';
import { PRIORITY_META, SIZE_LABELS, SIZE_ORDER } from '@/lib/defaults';
import { filterTasks, formatBucketSummary, resolveByIds, sortTasks } from '@/lib/filters';
import { toggleDraftId } from '@/lib/taskDraft';
import { cn, formatDisplayDate, formatDuration, todayDateString } from '@/lib/utils';
import type {
  AppSettings,
  CalendarBucket,
  Project,
  Tag,
  Task,
  TaskPriority,
  TaskSize,
} from '@/types/domain';

type ProjectDateScope = 'all' | 'undated' | 'dated';

interface ProjectDetailViewProps {
  project: Project;
  tasks: Task[];
  calendars: CalendarBucket[];
  tags: Tag[];
  settings: AppSettings;
  onBack: () => void;
  onAddTask: (input: NewTaskInput) => Promise<void>;
  onToggleComplete: (id: string) => void;
  onEditTask: (task: Task) => void;
  onDeleteTask: (id: string) => void;
  onEditProject: (project: Project) => void;
  onArchiveProject: (project: Project, archived: boolean) => void;
  onDeleteProject: (project: Project) => void;
  onUncheckAll: (projectId: string) => void;
  onClearCompleted: (projectId: string) => void;
  showBreadcrumb?: boolean;
}

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  project,
  tasks,
  calendars,
  tags,
  settings,
  onBack,
  onAddTask,
  onToggleComplete,
  onEditTask,
  onDeleteTask,
  onEditProject,
  onArchiveProject,
  onDeleteProject,
  onUncheckAll,
  onClearCompleted,
  showBreadcrumb = true,
}) => {
  const [quickTitle, setQuickTitle] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [calendarIds, setCalendarIds] = useState<string[]>([]);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [size, setSize] = useState<TaskSize>('M');
  const [priority, setPriority] = useState<TaskPriority>('none');
  const [submitting, setSubmitting] = useState(false);

  const [scope, setScope] = useState<ProjectDateScope>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [layout, setLayout] = useState<'list' | 'grid'>('list');
  const [completedOpen, setCompletedOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const projectTasks = useMemo(
    () =>
      sortTasks(
        filterTasks(tasks, {
          dateFilter: 'all',
          searchQuery,
          showCompleted: true,
          selectedCalendarId: null,
          selectedTagId: null,
          selectedProjectId: project.id,
          startOfWeekDay: settings.startOfWeek,
        })
      ),
    [tasks, searchQuery, project.id, settings.startOfWeek]
  );

  const scopedTasks = useMemo(() => {
    if (scope === 'undated') return projectTasks.filter((t) => !t.date);
    if (scope === 'dated') return projectTasks.filter((t) => Boolean(t.date));
    return projectTasks;
  }, [projectTasks, scope]);

  const activeTasks = useMemo(() => scopedTasks.filter((t) => !t.completed), [scopedTasks]);
  const completedTasks = useMemo(() => scopedTasks.filter((t) => t.completed), [scopedTasks]);

  const allCompletedCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.deletedAt &&
          !t.archivedAt &&
          (t.projectId ?? null) === project.id &&
          t.completed
      ).length,
    [tasks, project.id]
  );

  const allCounts = useMemo(() => {
    const items = tasks.filter(
      (t) => !t.deletedAt && !t.archivedAt && (t.projectId ?? null) === project.id
    );
    const done = items.filter((t) => t.completed).length;
    const undated = items.filter((t) => !t.date).length;
    const dated = items.length - undated;
    return { total: items.length, done, undated, dated };
  }, [tasks, project.id]);

  const progress =
    allCounts.total > 0 ? Math.round((allCounts.done / allCounts.total) * 100) : 0;

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title || submitting) return;
    setSubmitting(true);
    try {
      await onAddTask({
        title,
        projectId: project.id,
        date,
        calendarIds,
        tagIds,
        size,
        priority,
      });
      setQuickTitle('');
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const calSummary = formatBucketSummary(resolveByIds(calendarIds, calendars), 'Calendar');
  const tagSummary = formatBucketSummary(resolveByIds(tagIds, tags), 'Tags');
  const hasOptionValues = Boolean(
    date || calendarIds.length > 0 || tagIds.length > 0 || priority !== 'none' || size !== 'M'
  );

  const pillClass =
    'inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-line bg-surface px-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink';

  return (
    <div className="flex flex-col gap-4">
      {showBreadcrumb && (
        <div className="flex items-center gap-1.5 text-xs text-ink-muted">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 font-medium transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Projects</span>
          </button>
          <span className="text-ink-subtle">/</span>
          <span className="truncate font-semibold text-ink">{project.name}</span>
        </div>
      )}

      {/* Streamlined Quick-Add Bar */}
      <form onSubmit={handleQuickAdd} className="card-elevated rounded-xl p-3 sm:p-4">
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder={`Add item to ${project.name}…`}
            className="h-9 flex-1 rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
          <button
            type="button"
            onClick={() => setOptionsOpen((prev) => !prev)}
            aria-label="Toggle task options"
            title="Schedule & details (undated by default)"
            className={cn(
              'flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition-colors',
              optionsOpen || hasOptionValues
                ? 'border-accent/40 bg-surface-muted text-ink'
                : 'border-line bg-surface text-ink-subtle hover:bg-surface-hover hover:text-ink'
            )}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <Button type="submit" size="sm" className="h-9 px-3.5" disabled={!quickTitle.trim() || submitting}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>

        {(optionsOpen || hasOptionValues) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/60 pt-2.5">
            {/* Optional Date (undated by default) */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, date && 'text-ink')}>
                  <CalendarIcon className="h-3 w-3 text-ink-subtle" />
                  <span>{date ? formatDisplayDate(date, settings.dateFormat) : 'Undated'}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-56 space-y-2 p-3">
                <input
                  type="date"
                  value={date ?? ''}
                  onChange={(e) => setDate(e.target.value || null)}
                  className="h-8 w-full rounded-lg border border-line bg-surface px-2 text-xs text-ink focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    onClick={() => setDate(todayDateString())}
                  >
                    Today
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="flex-1"
                    onClick={() => setDate(null)}
                  >
                    Undated
                  </Button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Calendar */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, calendarIds.length > 0 && 'text-ink')}>
                  <span>{calSummary}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-52 space-y-0.5 p-1.5">
                {calendars.map((cal) => (
                  <label
                    key={cal.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    <Checkbox
                      checked={calendarIds.includes(cal.id)}
                      onCheckedChange={() => setCalendarIds((prev) => toggleDraftId(prev, cal.id))}
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: cal.color }}
                    />
                    <span className="truncate text-ink">{cal.name}</span>
                  </label>
                ))}
              </PopoverContent>
            </Popover>

            {/* Tags */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, tagIds.length > 0 && 'text-ink')}>
                  <TagIcon className="h-3 w-3 text-ink-subtle" />
                  <span>{tagSummary}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-52 max-h-48 space-y-0.5 overflow-y-auto p-1.5">
                {tags.map((tag) => (
                  <label
                    key={tag.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-hover"
                  >
                    <Checkbox
                      checked={tagIds.includes(tag.id)}
                      onCheckedChange={() => setTagIds((prev) => toggleDraftId(prev, tag.id))}
                    />
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: tag.color }} />
                    <span className="truncate text-ink">{tag.name}</span>
                  </label>
                ))}
              </PopoverContent>
            </Popover>

            {/* Priority */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, priority !== 'none' && 'text-ink')}>
                  <Flag
                    className="h-3 w-3"
                    style={{
                      color: priority === 'none' ? undefined : PRIORITY_META[priority].color,
                    }}
                  />
                  <span>{priority === 'none' ? 'Priority' : PRIORITY_META[priority].label}</span>
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-40 p-1.5">
                {(['none', 'low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface-hover',
                      priority === p && 'bg-surface-muted font-semibold'
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: PRIORITY_META[p].color }}
                    />
                    <span>{PRIORITY_META[p].label}</span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>

            {/* Size */}
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={cn(pillClass, size !== 'M' && 'text-ink')}>
                  <span>{SIZE_LABELS[size]}</span>
                  <ChevronDown className="h-3 w-3 text-ink-subtle" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-44 p-1.5">
                {SIZE_ORDER.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSize(s)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-surface-hover',
                      size === s && 'bg-surface-muted font-semibold text-ink'
                    )}
                  >
                    <span>{SIZE_LABELS[s]}</span>
                    <span className="text-ink-subtle">
                      {formatDuration(settings.sizeDurations[s])}
                    </span>
                  </button>
                ))}
              </PopoverContent>
            </Popover>

            <span className="ml-auto text-[11px] text-ink-subtle">
              {date ? 'Also shown in Tasks' : 'Stays in project'}
            </span>
          </div>
        )}
      </form>

      {/* Main Project Card */}
      <section className="card-elevated rounded-xl p-4 sm:p-5">
        {/* Project Header */}
        <div className="flex flex-col gap-3 border-b border-line/70 pb-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {project.icon ? (
                  <span className="shrink-0 text-lg leading-none" aria-hidden="true">
                    {project.icon}
                  </span>
                ) : (
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: project.color }}
                  />
                )}
                <h2 className="truncate text-[18px] font-semibold tracking-tight text-ink">
                  {project.name}
                </h2>
                {project.archivedAt && (
                  <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-subtle">
                    Archived
                  </span>
                )}
              </div>
              {project.description && (
                <p className="mt-1 text-xs text-ink-muted">{project.description}</p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="hidden items-center gap-2 sm:flex">
                <span className="text-xs font-medium text-ink-subtle">
                  {allCounts.done}/{allCounts.total} done
                </span>
                <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-hover">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{ width: `${progress}%`, backgroundColor: project.color }}
                  />
                </div>
              </div>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Project options"
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-surface text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-52">
                  <DropdownMenuItem onSelect={() => onEditProject(project)}>
                    <Pencil className="h-4 w-4 text-ink-muted" />
                    <span>Edit project</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={allCompletedCount === 0}
                    onSelect={() => onUncheckAll(project.id)}
                  >
                    <RotateCcw className="h-4 w-4 text-ink-muted" />
                    <span>Uncheck all completed</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={allCompletedCount === 0}
                    onSelect={() => onClearCompleted(project.id)}
                  >
                    <Check className="h-4 w-4 text-ink-muted" />
                    <span>Clear completed</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => onArchiveProject(project, !project.archivedAt)}
                  >
                    {project.archivedAt ? (
                      <>
                        <ArchiveRestore className="h-4 w-4 text-ink-muted" />
                        <span>Unarchive project</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-4 w-4 text-ink-muted" />
                        <span>Archive project</span>
                      </>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => onDeleteProject(project)}
                    className="text-danger focus:text-danger"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete project</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {/* Filter & Search Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
              {(
                [
                  { id: 'all', label: `All (${allCounts.total})` },
                  { id: 'undated', label: `Undated (${allCounts.undated})` },
                  { id: 'dated', label: `Dated (${allCounts.dated})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScope(item.id)}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    scope === item.id
                      ? 'bg-accent text-accent-foreground shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-1 items-center justify-end gap-2">
              <div className="relative w-full max-w-[180px]">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search items"
                  className="h-8 w-full rounded-lg border border-line bg-surface pl-8 pr-7 text-xs text-ink placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear item search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-subtle hover:text-ink"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
                <button
                  type="button"
                  aria-label="List view"
                  onClick={() => setLayout('list')}
                  className={cn(
                    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                    layout === 'list' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Grid view"
                  onClick={() => setLayout('grid')}
                  className={cn(
                    'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                    layout === 'grid' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Active Items */}
        <div className="pt-2">
          {activeTasks.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-ink">
                {allCounts.done > 0 && allCounts.total === allCounts.done
                  ? 'All items completed'
                  : 'No active items'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {searchQuery
                  ? 'Try clearing your search or switching scope.'
                  : 'Type above and press Enter to add items quickly.'}
              </p>
            </div>
          ) : layout === 'grid' ? (
            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
              {activeTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  calendars={calendars}
                  tags={tags}
                  settings={settings}
                  layout="grid"
                  onToggleComplete={onToggleComplete}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                />
              ))}
            </div>
          ) : (
            <div>
              {activeTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  calendars={calendars}
                  tags={tags}
                  settings={settings}
                  layout="list"
                  onToggleComplete={onToggleComplete}
                  onEdit={onEditTask}
                  onDelete={onDeleteTask}
                />
              ))}
            </div>
          )}
        </div>

        {/* Collapsible Completed Section */}
        {completedTasks.length > 0 && (
          <div className="mt-3 border-t border-line/70 pt-3">
            <button
              type="button"
              onClick={() => setCompletedOpen((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                {completedOpen ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                <span>Completed ({completedTasks.length})</span>
              </span>
            </button>

            {completedOpen && (
              <div className={cn('mt-1', layout === 'grid' && 'grid grid-cols-1 gap-3 sm:grid-cols-2')}>
                {completedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    calendars={calendars}
                    tags={tags}
                    settings={settings}
                    layout={layout}
                    onToggleComplete={onToggleComplete}
                    onEdit={onEditTask}
                    onDelete={onDeleteTask}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
