import type React from 'react';
import { useEffect, useState } from 'react';
import {
  CalendarDays,
  Cloud,
  CloudOff,
  ExternalLink,
  HardDrive,
  Keyboard,
  LogOut,
  RefreshCw,
  Settings,
  AlertCircle,
} from 'lucide-react';
import { BearMascot } from '@/components/BearMascot';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { isGoogleOAuthConfigured } from '@/lib/auth/googleAuth';
import { REPO_URL } from '@/lib/defaults';
import { supportsKeyboardShortcuts } from '@/lib/platform';
import { formatShortcutLabel } from '@/lib/utils';
import type { AppSettings, SyncState, UserProfile } from '@/types/domain';

interface HeaderProps {
  user: UserProfile;
  settings: AppSettings;
  syncState: SyncState;
  onSyncNow: () => void;
  onOpenCalendars: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onConnectGoogle: () => void;
  onLogout: () => void;
  onResetHome: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  settings,
  syncState,
  onSyncNow,
  onOpenCalendars,
  onOpenSettings,
  onOpenShortcuts,
  onConnectGoogle,
  onLogout,
  onResetHome,
}) => {
  const googleConfigured = isGoogleOAuthConfigured();

  const renderSyncBadge = () => {
    if (user.mode === 'local') {
      if (!googleConfigured) {
        return (
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted sm:inline-flex">
            <HardDrive className="h-3 w-3" />
            <span>Local</span>
          </span>
        );
      }
      return (
        <button
          type="button"
          onClick={onConnectGoogle}
          title="Connect Google Drive for sync"
          className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink sm:inline-flex cursor-pointer"
        >
          <HardDrive className="h-3 w-3" />
          <span>Local</span>
        </button>
      );
    }

    const icon =
      syncState.status === 'syncing' ? (
        <RefreshCw className="h-3 w-3 animate-spin text-ink-muted" />
      ) : syncState.status === 'offline' ? (
        <CloudOff className="h-3 w-3 text-warning" />
      ) : syncState.status === 'error' || syncState.status === 'auth-required' ? (
        <AlertCircle className="h-3 w-3 text-danger" />
      ) : (
        <Cloud className="h-3 w-3 text-success" />
      );

    const label =
      syncState.status === 'syncing'
        ? 'Syncing…'
        : syncState.status === 'offline'
          ? 'Offline'
          : syncState.status === 'auth-required'
            ? 'Reconnect'
            : syncState.status === 'error'
              ? 'Sync error'
              : 'Synced';

    return (
      <button
        type="button"
        onClick={syncState.status === 'auth-required' ? onConnectGoogle : onSyncNow}
        title={syncState.error ?? 'Click to sync with Google Drive'}
        className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink sm:inline-flex cursor-pointer"
      >
        {icon}
        <span>{label}</span>
      </button>
    );
  };

  const showShortcuts = supportsKeyboardShortcuts();
  const [avatarError, setAvatarError] = useState(false);

  // Reset avatar fallback state whenever the account photo URL changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional reset when user.picture changes
  useEffect(() => {
    setAvatarError(false);
  }, [user.picture]);

  const initials = (user.name || user.email || 'P').slice(0, 1).toUpperCase();

  return (
    <header className="sticky top-0 z-30 border-b border-transparent bg-canvas/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
        <button
          type="button"
          onClick={onResetHome}
          className="flex items-center gap-2 justify-self-start rounded-lg p-1.5 transition-colors hover:bg-surface-hover cursor-pointer"
          aria-label="Protask home"
        >
          <BearMascot className="h-7 w-7" />
        </button>

        <button
          type="button"
          onClick={onResetHome}
          className="select-none justify-self-center text-lg font-medium tracking-[0.28em] text-ink pl-[0.28em] sm:text-xl cursor-pointer"
        >
          PROTASK
        </button>

        <div className="flex items-center gap-2.5 justify-self-end">
          {renderSyncBadge()}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-line bg-surface shadow-xs transition-transform hover:scale-[1.03] focus:outline-none focus:ring-2 focus:ring-accent/30 cursor-pointer"
                aria-label="My Account menu"
              >
                {user.picture && !avatarError ? (
                  <img
                    src={user.picture}
                    alt={user.name || 'Account'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1e2530] via-[#3b4a66] to-[#6366f1] text-xs font-semibold text-white">
                    {initials}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>

            <DropdownMenuContent className="w-60">
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <span className="text-[13px] font-semibold text-ink">
                  {user.mode === 'google' ? user.name || 'Google Account' : 'My Account'}
                </span>
                <span className="truncate text-[11px] font-normal text-ink-subtle">
                  {user.mode === 'google' ? user.email : 'Local-first offline mode'}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={onOpenCalendars}>
                <CalendarDays className="h-4 w-4 text-ink-muted" />
                <span>Manage Calendars</span>
                {showShortcuts && (
                  <DropdownMenuShortcut>{formatShortcutLabel(settings.shortcuts.manageCalendars)}</DropdownMenuShortcut>
                )}
              </DropdownMenuItem>

              <DropdownMenuItem onSelect={onOpenSettings}>
                <Settings className="h-4 w-4 text-ink-muted" />
                <span>Settings</span>
                {showShortcuts && (
                  <DropdownMenuShortcut>{formatShortcutLabel(settings.shortcuts.openSettings)}</DropdownMenuShortcut>
                )}
              </DropdownMenuItem>

              {showShortcuts && (
                <DropdownMenuItem onSelect={onOpenShortcuts}>
                  <Keyboard className="h-4 w-4 text-ink-muted" />
                  <span>Keyboard shortcuts</span>
                  <DropdownMenuShortcut>{formatShortcutLabel(settings.shortcuts.commandPalette)}</DropdownMenuShortcut>
                </DropdownMenuItem>
              )}

              {user.mode === 'google' ? (
                <DropdownMenuItem onSelect={onSyncNow}>
                  <RefreshCw className="h-4 w-4 text-ink-muted" />
                  <span>Sync Drive now</span>
                  {showShortcuts && (
                    <DropdownMenuShortcut>{formatShortcutLabel(settings.shortcuts.syncNow)}</DropdownMenuShortcut>
                  )}
                </DropdownMenuItem>
              ) : googleConfigured ? (
                <DropdownMenuItem onSelect={onConnectGoogle}>
                  <Cloud className="h-4 w-4 text-ink-muted" />
                  <span>Connect Google Drive</span>
                </DropdownMenuItem>
              ) : null}

              <DropdownMenuSeparator />

              <DropdownMenuItem asChild>
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex w-full items-center gap-2"
                >
                  <ExternalLink className="h-4 w-4 text-ink-muted" />
                  <span>GitHub</span>
                </a>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={onLogout} className="text-danger focus:text-danger">
                <LogOut className="h-4 w-4" />
                <span>Log out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};
