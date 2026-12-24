import type React from 'react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/Input';
import {
  PALETTE_COLORS,
  PROJECT_ICON_OPTIONS,
  PROJECT_TEMPLATES,
  type ProjectTemplate,
} from '@/lib/defaults';
import { cn } from '@/lib/utils';
import type { Project } from '@/types/domain';

export interface ProjectFormValues {
  name: string;
  description: string;
  color: string;
  icon: string | null;
}

interface ProjectFormModalProps {
  open: boolean;
  project: Project | null;
  initialTemplate?: ProjectTemplate | null;
  onClose: () => void;
  onSave: (values: ProjectFormValues, existingId?: string) => Promise<void>;
}

export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  open,
  project,
  initialTemplate = null,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PALETTE_COLORS[1]);
  const [icon, setIcon] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (project) {
      setName(project.name);
      setDescription(project.description ?? '');
      setColor(project.color);
      setIcon(project.icon ?? null);
    } else if (initialTemplate) {
      setName(initialTemplate.name);
      setDescription(initialTemplate.description);
      setColor(initialTemplate.color);
      setIcon(initialTemplate.icon);
    } else {
      setName('');
      setDescription('');
      setColor(PALETTE_COLORS[1]);
      setIcon(null);
    }
  }, [open, project, initialTemplate]);

  const applyTemplate = (tpl: ProjectTemplate) => {
    setName(tpl.name);
    setDescription(tpl.description);
    setColor(tpl.color);
    setIcon(tpl.icon);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await onSave(
        {
          name: trimmed,
          description: description.trim(),
          color,
          icon,
        },
        project?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const isEditing = Boolean(project);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Project' : 'New Project'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Update your list details, icon, or color.'
              : 'Create a dedicated list for shopping, travel, reading, or anything else.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {!isEditing && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-ink-muted">Quick templates</span>
                <div className="flex flex-wrap gap-1.5">
                  {PROJECT_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface-muted/70 px-2.5 py-1 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-hover"
                    >
                      <span aria-hidden="true">{tpl.icon}</span>
                      <span>{tpl.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Name</span>
              <Input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shopping, Tokyo Travel"
                maxLength={60}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-ink-muted">Description (optional)</span>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Short note about this project…"
                maxLength={160}
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-ink-muted">Icon</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIcon(null)}
                  className={cn(
                    'flex h-8 cursor-pointer items-center justify-center rounded-lg border px-2.5 text-xs font-medium transition-colors',
                    icon === null
                      ? 'border-accent bg-accent text-accent-foreground'
                      : 'border-line bg-surface text-ink-muted hover:bg-surface-hover'
                  )}
                >
                  Dot
                </button>
                {PROJECT_ICON_OPTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setIcon(emoji)}
                    aria-label={`Select icon ${emoji}`}
                    className={cn(
                      'flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border text-sm transition-colors',
                      icon === emoji
                        ? 'border-accent bg-surface-muted ring-1 ring-accent'
                        : 'border-line bg-surface hover:bg-surface-hover'
                    )}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-ink-muted">Color</span>
              <div className="flex flex-wrap items-center gap-2">
                {PALETTE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={`Select color ${c}`}
                    className={cn(
                      'h-6 w-6 cursor-pointer rounded-full transition-transform',
                      color === c &&
                        'scale-110 ring-2 ring-accent ring-offset-2 ring-offset-surface'
                    )}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-muted/40 px-6 py-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!name.trim() || saving}>
              {isEditing ? 'Save changes' : 'Create Project'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
