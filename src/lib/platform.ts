export type RuntimePlatform = 'web' | 'capacitor' | 'tauri';

export function detectPlatform(): RuntimePlatform {
  if (typeof window === 'undefined') return 'web';
  const win = window as unknown as Record<string, unknown>;
  if ('__TAURI_INTERNALS__' in win || '__TAURI__' in win) {
    return 'tauri';
  }
  const cap = win.Capacitor as { isNativePlatform?: () => boolean } | undefined;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    return 'capacitor';
  }
  return 'web';
}

export function isNativeApp(): boolean {
  const p = detectPlatform();
  return p === 'capacitor' || p === 'tauri';
}

export function isMobileApp(): boolean {
  return detectPlatform() === 'capacitor';
}

/**
 * Keyboard shortcuts are only exposed on Web and Desktop (Tauri),
 * hidden on native mobile (Capacitor) where touch navigation is primary.
 */
export function supportsKeyboardShortcuts(): boolean {
  return detectPlatform() !== 'capacitor';
}
