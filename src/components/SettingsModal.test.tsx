// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsModal } from '@/components/SettingsModal';
import { createDefaultCalendars, createDefaultSettings } from '@/lib/defaults';

afterEach(cleanup);

describe('SettingsModal', () => {
  it('switches tabs and updates theme selection', async () => {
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
          schemaVersion: 1,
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

    expect(screen.getByText('Settings')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'dark' }));
    expect(onUpdateSettings).toHaveBeenCalledWith({ theme: 'dark' });

    fireEvent.click(screen.getByRole('button', { name: /Sync & Data/i }));
    expect(screen.getByText(/Google Drive Sync/i)).toBeInTheDocument();
  });
});
