import type React from 'react';
import { CalendarPlus, Cloud, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { GOOGLE_DRIVE_SETUP_URL } from '@/lib/defaults';

export const DRIVE_SYNC_BANNER_DISMISSED_KEY = 'protask.driveSyncBannerDismissed';

interface DriveSyncBannerProps {
  onAddTaskForLater: () => Promise<void>;
  onDismiss: () => void;
}

export const DriveSyncBanner: React.FC<DriveSyncBannerProps> = ({
  onAddTaskForLater,
  onDismiss,
}) => {
  return (
    <section
      aria-label="Google Drive sync tip"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-muted">
          <Cloud className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-[13px] font-medium text-ink">
            Sync across your devices with Google Drive
          </p>
          <p className="text-xs leading-relaxed text-ink-muted">
            Your tasks are saved locally right now. Connect your own Google Drive for automatic
            multi-device sync and private rolling backups.{' '}
            <a
              href={GOOGLE_DRIVE_SETUP_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-ink underline decoration-line-strong underline-offset-2 transition-colors hover:decoration-ink"
            >
              Read the setup guide
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
        <Button type="button" variant="outline" size="sm" onClick={() => void onAddTaskForLater()}>
          <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Add task for later
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </section>
  );
};
