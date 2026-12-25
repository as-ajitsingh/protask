// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsModal } from '@/components/SettingsModal';
import { createDefaultCalendars, createDefaultSettings } from '@/lib/defaults';

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

function renderSettingsModal() {
  const onUpdateSettings = vi.fn(async () => {});
  const settings = createDefaultSettings();

  render(
    <SettingsModal
      open={true}
      onClose={vi.fn()}
      settings={settings}
      calendars={createDefaultCalendars()}
      user={{ mode: 'local', name: 'Local' }}
      syncState={{
        status: 'idle',
        lastSyncedAt: null,
        error: null,
        driveFileId: null,
        driveFolderId: null,
      }}
      onUpdateSettings={onUpdateSettings}
      onConnectGoogle={vi.fn(async () => {})}
      onSyncNow={vi.fn(async () => {})}
      onExportJson={vi.fn(async () => ({
        schemaVersion: 2,
        exportedAt: '2026-12-24T00:00:00.000Z',
        deviceId: 'dev-1',
        tasks: [],
        calendars: [],
        tags: [],
        settings,
      }))}
      onImportJson={vi.fn(async () => {})}
      onResetLocal={vi.fn(async () => {})}
      onFetchBackups={vi.fn(async () => [])}
      onRestoreBackup={vi.fn(async () => {})}
      onToast={vi.fn()}
    />
  );

  return { onUpdateSettings };
}

describe('SettingsModal', () => {
  it('switches tabs, updates theme, and hides Google Drive sync when unconfigured', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_WEB', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_DESKTOP', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_ANDROID', '');
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_IOS', '');

    const { onUpdateSettings } = renderSettingsModal();

    expect(screen.getByText('Settings')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ theme: 'dark' });

    fireEvent.click(screen.getByRole('button', { name: /Data/i }));
    expect(screen.getByText(/Local-first storage/i)).toBeInTheDocument();
    expect(screen.queryByText(/Google Drive Sync/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export JSON/i })).toBeInTheDocument();
  });

  it('shows Google Drive sync tab when Google OAuth is configured', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID_WEB', 'test-client.apps.googleusercontent.com');

    renderSettingsModal();

    fireEvent.click(screen.getByRole('button', { name: /Sync & Data/i }));
    expect(screen.getByText(/Google Drive Sync/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Connect Google/i })).toBeInTheDocument();
  });
});
