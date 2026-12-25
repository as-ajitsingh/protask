import type React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { SHORTCUT_LABELS } from '@/lib/defaults';
import { formatShortcutLabel } from '@/lib/utils';
import type { AppSettings, ShortcutAction } from '@/types/domain';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose, settings }) => {
  const entries = Object.keys(SHORTCUT_LABELS) as ShortcutAction[];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Navigate Protask without lifting your hands. Customize these inside Settings.</DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-line/70 overflow-y-auto px-6 py-3">
          {entries.map((action) => (
            <div key={action} className="flex items-center justify-between py-2.5 text-sm">
              <span className="text-ink-muted">{SHORTCUT_LABELS[action]}</span>
              <kbd className="rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
                {formatShortcutLabel(settings.shortcuts[action])}
              </kbd>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
};
