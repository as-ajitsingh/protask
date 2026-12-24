import type React from 'react';
import { Archive, FolderMinus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import type { Project } from '@/types/domain';

interface DeleteProjectModalProps {
  project: Project | null;
  taskCount: number;
  onClose: () => void;
  onDelete: (projectId: string, mode: 'keep-tasks' | 'delete-tasks') => Promise<void>;
  onArchive: (projectId: string) => Promise<void>;
}

export const DeleteProjectModal: React.FC<DeleteProjectModalProps> = ({
  project,
  taskCount,
  onClose,
  onDelete,
  onArchive,
}) => {
  if (!project) return null;

  return (
    <Dialog open={Boolean(project)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{project.name}”?</DialogTitle>
          <DialogDescription>
            {taskCount > 0
              ? `This project contains ${taskCount} ${taskCount === 1 ? 'task' : 'tasks'}. Choose what should happen to them.`
              : 'This project has no tasks and can be safely removed.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 px-6 py-4">
          {taskCount > 0 ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  await onDelete(project.id, 'keep-tasks');
                  onClose();
                }}
                className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-3 text-left transition-colors hover:border-line-strong hover:bg-surface-hover"
              >
                <FolderMinus className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                <div>
                  <p className="text-xs font-semibold text-ink">Keep tasks (recommended)</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Remove the project and move its {taskCount} {taskCount === 1 ? 'task' : 'tasks'}{' '}
                    back to your general Tasks list.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onDelete(project.id, 'delete-tasks');
                  onClose();
                }}
                className="flex w-full cursor-pointer items-start gap-3 rounded-xl border border-danger/25 bg-danger/5 p-3 text-left transition-colors hover:border-danger/50 hover:bg-danger/10"
              >
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <div>
                  <p className="text-xs font-semibold text-danger">Delete project &amp; all tasks</p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Soft-delete the project and all {taskCount} {taskCount === 1 ? 'task' : 'tasks'}{' '}
                    inside it.
                  </p>
                </div>
              </button>
            </>
          ) : (
            <p className="text-xs text-ink-muted">
              You can always create a new project later, or archive this one to keep it in history.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line bg-surface-muted/40 px-6 py-3">
          {!project.archivedAt ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={async () => {
                await onArchive(project.id);
                onClose();
              }}
            >
              <Archive className="h-3.5 w-3.5" /> Archive instead
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            {taskCount === 0 && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={async () => {
                  await onDelete(project.id, 'keep-tasks');
                  onClose();
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
