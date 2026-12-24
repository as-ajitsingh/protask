import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { PROJECT_TEMPLATES, type ProjectTemplate } from '@/lib/defaults';
import { computeProjectSummary, filterProjects } from '@/lib/filters';
import { cn, formatDisplayDate } from '@/lib/utils';
import type { AppSettings, Project, Task } from '@/types/domain';

const INITIAL_PROJECT_BATCH = 8;

interface ProjectsHubProps {
  projects: Project[];
  tasks: Task[];
  settings: AppSettings;
  taskCount?: number;
  onSelectSection?: (section: 'tasks' | 'projects') => void;
  onSelectProject: (projectId: string) => void;
  onCreateProject: (template?: ProjectTemplate) => void;
  onToggleTaskComplete: (taskId: string) => void;
}

export const ProjectsHub: React.FC<ProjectsHubProps> = ({
  projects,
  tasks,
  settings,
  taskCount,
  onSelectSection,
  onSelectProject,
  onCreateProject,
  onToggleTaskComplete,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');
  const [visibleCount, setVisibleCount] = useState(INITIAL_PROJECT_BATCH);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const archivedCount = useMemo(
    () => projects.filter((p) => !p.deletedAt && Boolean(p.archivedAt)).length,
    [projects]
  );

  const activeCount = useMemo(
    () => projects.filter((p) => !p.deletedAt && !p.archivedAt).length,
    [projects]
  );

  const filtered = useMemo(
    () => filterProjects(projects, { searchQuery, showArchived }),
    [projects, searchQuery, showArchived]
  );

  useEffect(() => {
    setVisibleCount(INITIAL_PROJECT_BATCH);
  }, [searchQuery, showArchived]);

  const hasMore = visibleCount < filtered.length;

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((prev) => prev + INITIAL_PROJECT_BATCH);
        }
      },
      { rootMargin: '180px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore]);

  const displayedProjects = filtered.slice(0, visibleCount);

  return (
    <section className="card-elevated rounded-xl p-4 sm:p-5">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-line/70 pb-3.5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center justify-between gap-2 md:justify-start">
          {/* Heading switcher (consistent across desktop & mobile) */}
          {onSelectSection ? (
            <nav
              aria-label="Workspace sections"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted p-0.5"
            >
              <button
                type="button"
                onClick={() => onSelectSection('tasks')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
              >
                <span>Tasks</span>
                {taskCount !== undefined && (
                  <span className="rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-subtle">
                    {taskCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelectSection('projects')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 text-xs font-semibold text-ink shadow-xs transition-colors"
              >
                <span>Projects</span>
                <span className="rounded-full bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-subtle">
                  {activeCount}
                </span>
              </button>
            </nav>
          ) : (
            <div className="flex items-center gap-2">
              <h2 className="text-[17px] font-semibold tracking-tight text-ink">Projects</h2>
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-subtle">
                {filtered.length}
              </span>
            </div>
          )}

          <Button
            type="button"
            size="sm"
            onClick={() => onCreateProject()}
            className="md:hidden"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </Button>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="relative w-full md:max-w-[190px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects"
              className="h-9 w-full rounded-lg border border-line bg-surface pl-8 pr-7 text-xs text-ink placeholder:text-ink-subtle focus:border-line-strong focus:outline-none focus:ring-2 focus:ring-accent/15 md:h-8"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear project search"
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer text-ink-subtle hover:text-ink"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {(archivedCount > 0 || showArchived) && (
            <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  !showArchived
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                Active ({activeCount})
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={cn(
                  'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                  showArchived
                    ? 'bg-accent text-accent-foreground shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                Archived ({archivedCount})
              </button>
            </div>
          )}

          <div className="inline-flex rounded-lg border border-line bg-surface-muted p-0.5">
            <button
              type="button"
              aria-label="List view"
              title="List view"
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
              title="Grid view"
              onClick={() => setLayout('grid')}
              className={cn(
                'flex h-7 w-7 cursor-pointer items-center justify-center rounded-md transition-colors',
                layout === 'grid' ? 'bg-surface text-ink shadow-xs' : 'text-ink-subtle hover:text-ink'
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => onCreateProject()}
            className="hidden md:inline-flex"
          >
            <Plus className="h-3.5 w-3.5" /> New Project
          </Button>
        </div>
      </div>

      {/* Content */}
      <div className="pt-4">
        {displayedProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            {showArchived ? (
              <>
                <Archive className="h-9 w-9 text-ink-subtle/60" />
                <p className="mt-3 text-sm font-medium text-ink">No archived projects</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Finished lists like past trips will appear here when archived.
                </p>
              </>
            ) : searchQuery.trim() ? (
              <>
                <FolderKanban className="h-9 w-9 text-ink-subtle/60" />
                <p className="mt-3 text-sm font-medium text-ink">No matching projects</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Try a different search term or create a new project.
                </p>
              </>
            ) : (
              <>
                <FolderKanban className="h-9 w-9 text-ink-subtle/60" />
                <p className="mt-3 text-sm font-medium text-ink">Create your first project</p>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">
                  Keep lists like shopping, travel, or reading neatly organized. Undated items stay
                  inside the project; dated ones also show in Today &amp; Week.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {PROJECT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onCreateProject(tpl)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface-muted/70 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-hover"
                    >
                      <span aria-hidden="true">{tpl.icon}</span>
                      <span>{tpl.name}</span>
                    </button>
                  ))}
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={() => onCreateProject()}
                >
                  <Plus className="h-3.5 w-3.5" /> New Project
                </Button>
              </>
            )}
          </div>
        ) : layout === 'list' ? (
          <>
            <div>
              {displayedProjects.map((project) => {
                const summary = computeProjectSummary(project.id, tasks);
                const progress =
                  summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0;

                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onSelectProject(project.id)}
                    className="group -mx-2 flex w-[calc(100%+1rem)] cursor-pointer items-center justify-between gap-4 rounded-lg border-b border-line/70 px-2 py-3 text-left transition-colors last:border-b-0 hover:bg-surface-muted/50 focus:outline-none focus:ring-2 focus:ring-accent/20"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {project.icon ? (
                        <span className="shrink-0 text-base leading-none" aria-hidden="true">
                          {project.icon}
                        </span>
                      ) : (
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: project.color }}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="truncate text-[14px] font-semibold text-ink group-hover:underline">
                            {project.name}
                          </h3>
                          {summary.datedCount > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                              <Calendar className="h-2.5 w-2.5" />
                              {summary.datedCount} dated
                            </span>
                          )}
                        </div>
                        {project.description && (
                          <p className="mt-0.5 truncate text-xs text-ink-muted">
                            {project.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden text-[11px] font-medium text-ink-subtle sm:inline">
                        {summary.remaining} left · {summary.completed} done
                      </span>
                      <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-surface-hover sm:block">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${progress}%`,
                            backgroundColor: project.color,
                          }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-ink-subtle sm:hidden">
                        {summary.remaining}/{summary.total}
                      </span>
                      <ChevronRight className="h-4 w-4 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
                    </div>
                  </button>
                );
              })}

              {!showArchived && (
                <button
                  type="button"
                  onClick={() => onCreateProject()}
                  className="-mx-2 mt-1 flex w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-lg px-2 py-2.5 text-xs font-medium text-ink-subtle transition-colors hover:bg-surface-muted/50 hover:text-ink"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Project</span>
                </button>
              )}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="mt-5 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((prev) => prev + INITIAL_PROJECT_BATCH)}
                >
                  Load more ({filtered.length - visibleCount} remaining)
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {displayedProjects.map((project) => {
                const summary = computeProjectSummary(project.id, tasks);
                const progress =
                  summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0;

                return (
                  <article
                    key={project.id}
                    className="group flex flex-col justify-between rounded-xl border border-line bg-surface-muted/35 p-4 transition-colors hover:border-line-strong hover:bg-surface"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectProject(project.id)}
                        className="block w-full cursor-pointer text-left focus:outline-none"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {project.icon ? (
                              <span className="shrink-0 text-base leading-none" aria-hidden="true">
                                {project.icon}
                              </span>
                            ) : (
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: project.color }}
                              />
                            )}
                            <h3 className="truncate text-[14.5px] font-semibold text-ink group-hover:underline">
                              {project.name}
                            </h3>
                          </div>

                          <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
                        </div>

                        {project.description && (
                          <p className="mt-1 line-clamp-1 text-xs text-ink-muted">
                            {project.description}
                          </p>
                        )}

                        {/* Progress bar + stats */}
                        <div className="mt-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-ink-subtle">
                            <span>
                              {summary.remaining} left · {summary.completed} done
                            </span>
                            {summary.datedCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
                                <Calendar className="h-2.5 w-2.5" />
                                {summary.datedCount} dated
                              </span>
                            )}
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-hover">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${progress}%`,
                                backgroundColor: project.color,
                              }}
                            />
                          </div>
                        </div>
                      </button>

                      {/* Interactive preview items */}
                      {summary.previewTasks.length > 0 && (
                        <ul className="mt-3 space-y-1.5 border-t border-line/60 pt-2.5">
                          {summary.previewTasks.map((item) => (
                            <li key={item.id} className="flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                aria-label={`Mark "${item.title}" complete`}
                                onClick={() => onToggleTaskComplete(item.id)}
                                className="flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border border-line-strong bg-surface text-transparent transition-colors hover:border-success hover:text-success"
                              >
                                <Check className="h-2.5 w-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectProject(project.id)}
                                className="min-w-0 flex-1 cursor-pointer truncate text-left text-ink-muted hover:text-ink"
                              >
                                {item.title}
                              </button>
                              {item.date && (
                                <span className="shrink-0 text-[10px] text-ink-subtle">
                                  {formatDisplayDate(item.date, settings.dateFormat)}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {summary.total === 0 && (
                      <button
                        type="button"
                        onClick={() => onSelectProject(project.id)}
                        className="mt-3 w-full cursor-pointer border-t border-line/60 pt-2.5 text-left text-[11px] text-ink-subtle hover:text-ink"
                      >
                        No items yet — tap to add.
                      </button>
                    )}
                  </article>
                );
              })}

              {!showArchived && (
                <button
                  type="button"
                  onClick={() => onCreateProject()}
                  className="flex min-h-[120px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong bg-surface-muted/20 p-4 text-xs font-medium text-ink-subtle transition-colors hover:border-ink-subtle hover:bg-surface-muted/50 hover:text-ink"
                >
                  <Plus className="h-4 w-4" />
                  <span>New Project</span>
                </button>
              )}
            </div>

            {hasMore && (
              <div ref={sentinelRef} className="mt-5 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((prev) => prev + INITIAL_PROJECT_BATCH)}
                >
                  Load more ({filtered.length - visibleCount} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
