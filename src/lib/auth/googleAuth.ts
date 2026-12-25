import { detectPlatform } from '@/lib/platform';
import type { UserProfile } from '@/types/domain';

const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

export type GooglePromptMode = 'consent' | 'select_account' | '';

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (err: { type?: string; message?: string }) => void;
  }) => {
    requestAccessToken: (opts?: { prompt?: string }) => void;
  };
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

export function getGoogleClientId(): string {
  const platform = detectPlatform();
  if (platform === 'tauri') {
    return import.meta.env.VITE_GOOGLE_CLIENT_ID_DESKTOP || import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB || '';
  }
  if (platform === 'capacitor') {
    const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
    const os = cap?.getPlatform?.();
    if (os === 'android') {
      return import.meta.env.VITE_GOOGLE_CLIENT_ID_ANDROID || import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB || '';
    }
    if (os === 'ios') {
      return import.meta.env.VITE_GOOGLE_CLIENT_ID_IOS || import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB || '';
    }
    return (
      import.meta.env.VITE_GOOGLE_CLIENT_ID_ANDROID ||
      import.meta.env.VITE_GOOGLE_CLIENT_ID_IOS ||
      import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB ||
      ''
    );
  }
  return import.meta.env.VITE_GOOGLE_CLIENT_ID_WEB || '';
}

export function getGoogleClientIdEnvHint(): string {
  const platform = detectPlatform();
  if (platform === 'tauri') return 'VITE_GOOGLE_CLIENT_ID_DESKTOP';
  if (platform === 'capacitor') {
    const cap = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
    const os = cap?.getPlatform?.();
    if (os === 'ios') return 'VITE_GOOGLE_CLIENT_ID_IOS';
    return 'VITE_GOOGLE_CLIENT_ID_ANDROID';
  }
  return 'VITE_GOOGLE_CLIENT_ID_WEB';
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(getGoogleClientId().trim());
}

let gsiLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiLoadPromise = null;
      reject(new Error('Could not load Google Sign-In script. Check your network connection.'));
    };
    document.head.appendChild(script);
  });

  return gsiLoadPromise;
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomState(): string {
  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  return base64UrlEncode(stateBytes.buffer);
}

/**
 * Generates PKCE code verifier & S256 challenge for zero-backend native OAuth (Tauri / Capacitor).
 */
export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);
  const verifier = base64UrlEncode(random.buffer);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64UrlEncode(digest) };
}

export async function buildNativeAuthUrl(
  redirectUri: string,
  clientId: string,
  prompt: GooglePromptMode = 'consent'
): Promise<{
  url: string;
  verifier: string;
  challenge: string;
  state: string;
}> {
  const { verifier, challenge } = await createPkcePair();
  const state = randomState();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    state,
  });
  if (prompt) {
    params.set('prompt', prompt);
  }
  return {
    url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    verifier,
    challenge,
    state,
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Single canonical OAuth callback validator shared across native platforms.
 * Order: error -> state mismatch -> missing code.
 */
export function validateOAuthCallbackUrl(url: string, expectedState: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Malformed OAuth redirect URL.');
  }
  const err = parsed.searchParams.get('error');
  if (err) {
    throw new Error(parsed.searchParams.get('error_description') || err);
  }
  const returnedState = parsed.searchParams.get('state') ?? '';
  if (!constantTimeEqual(returnedState, expectedState)) {
    throw new Error('OAuth state mismatch. Please retry signing in.');
  }
  const authCode = parsed.searchParams.get('code');
  if (!authCode) {
    throw new Error('No authorization code returned by Google.');
  }
  return authCode;
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<{
  email: string;
  name: string;
  picture?: string;
}> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Google profile (${res.status})`);
  }
  const data = (await res.json()) as { email?: string; name?: string; picture?: string };
  return {
    email: data.email ?? '',
    name: data.name ?? data.email ?? 'Google User',
    picture: data.picture,
  };
}

async function buildGoogleProfileFromTokens(tokens: {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}): Promise<UserProfile> {
  const info = await fetchGoogleUserInfo(tokens.access_token);
  return {
    mode: 'google',
    email: info.email,
    name: info.name,
    picture: info.picture,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  };
}

async function exchangeOAuthCode(params: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientSecret?: string;
}): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
  });
  if (params.clientSecret) {
    body.set('client_secret', params.clientSecret);
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = (await res.json()) as GoogleTokenResponse;
  if (!res.ok || !data.access_token) {
    const desc = data.error_description || data.error || `Token exchange failed (${res.status})`;
    if (desc.toLowerCase().includes('client_secret is missing')) {
      throw new Error(
        'Google requires the Desktop client secret for this OAuth client. Add VITE_GOOGLE_CLIENT_SECRET_DESKTOP to your .env file (from Google Cloud Console → Protask Desktop) and rebuild.'
      );
    }
    throw new Error(desc);
  }

  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_in: data.expires_in,
  };
}

export async function refreshGoogleAccessToken(profile: UserProfile): Promise<UserProfile | null> {
  if (!profile.refreshToken) return null;
  const clientId = getGoogleClientId();
  if (!clientId) return null;

  const body = new URLSearchParams({
    client_id: clientId,
    refresh_token: profile.refreshToken,
    grant_type: 'refresh_token',
  });
  const desktopSecret = import.meta.env.VITE_GOOGLE_CLIENT_SECRET_DESKTOP?.trim();
  if (detectPlatform() === 'tauri' && desktopSecret) {
    body.set('client_secret', desktopSecret);
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    if (res.status === 400 || res.status === 401) {
      return null;
    }
    throw new Error(`Token refresh failed transiently (${res.status})`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) return null;

  return {
    ...profile,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? profile.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
}

interface PkceTransport {
  authorize(params: {
    clientId: string;
    scope: string;
    challenge: string;
    state: string;
    authUrl: string;
  }): Promise<{ code: string; redirectUri: string }>;
  clientSecret?: string;
}

async function signInWithPkceTransport(
  clientId: string,
  redirectUri: string,
  transport: PkceTransport,
  prompt: GooglePromptMode = 'consent'
): Promise<UserProfile> {
  const { url, verifier, challenge, state } = await buildNativeAuthUrl(redirectUri, clientId, prompt);
  const callback = await transport.authorize({
    clientId,
    scope: GOOGLE_SCOPES,
    challenge,
    state,
    authUrl: url,
  });

  const tokens = await exchangeOAuthCode({
    clientId,
    code: callback.code,
    codeVerifier: verifier,
    redirectUri: callback.redirectUri,
    clientSecret: transport.clientSecret,
  });

  return buildGoogleProfileFromTokens(tokens);
}

const tauriTransport: PkceTransport = {
  clientSecret: import.meta.env.VITE_GOOGLE_CLIENT_SECRET_DESKTOP?.trim() || undefined,
  async authorize({ clientId, scope, challenge, state }) {
    const { invoke } = await import('@tauri-apps/api/core');
    const callback = await invoke<{ code: string; redirect_uri: string }>('google_oauth_loopback', {
      clientId,
      scope,
      codeChallenge: challenge,
      state,
    });
    return { code: callback.code, redirectUri: callback.redirect_uri };
  },
};

function createCapacitorTransport(clientPrefix: string, redirectUri: string): PkceTransport {
  return {
    async authorize({ authUrl, state }) {
      const { App } = await import('@capacitor/app');
      const { Browser } = await import('@capacitor/browser');

      const code = await new Promise<string>((resolve, reject) => {
        let settled = false;
        let handle: { remove: () => Promise<void> } | null = null;

        const cleanup = () => {
          clearTimeout(timeout);
          if (handle) void handle.remove();
          void Browser.close().catch(() => {});
        };

        const timeout = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('Google sign-in timed out. Please try again.'));
        }, 180_000);

        void App.addListener('appUrlOpen', ({ url }) => {
          if (settled) return;
          let isMatchingCallback = false;
          try {
            const parsed = new URL(url);
            isMatchingCallback =
              parsed.protocol === `com.googleusercontent.apps.${clientPrefix}:` &&
              parsed.pathname === '/oauth2redirect';
          } catch {
            return;
          }
          if (!isMatchingCallback) return;
          settled = true;
          cleanup();
          try {
            resolve(validateOAuthCallbackUrl(url, state));
          } catch (err) {
            reject(err instanceof Error ? err : new Error('Malformed OAuth redirect URL.'));
          }
        })
          .then((l) => {
            if (settled) {
              void l.remove();
              return;
            }
            handle = l;
            void Browser.open({ url: authUrl }).catch((err) => {
              if (settled) return;
              settled = true;
              cleanup();
              reject(err instanceof Error ? err : new Error('Could not open browser for sign-in.'));
            });
          })
          .catch((err) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(err instanceof Error ? err : new Error('Could not register OAuth redirect listener.'));
          });
      });

      return { code, redirectUri };
    },
  };
}

async function signInWithWebGis(clientId: string, promptMode: GooglePromptMode): Promise<UserProfile> {
  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services unavailable.');
  }

  const tokenResp = await new Promise<GoogleTokenResponse>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: GOOGLE_SCOPES,
      prompt: promptMode,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || resp.error));
        } else {
          resolve(resp);
        }
      },
      error_callback: (err) => {
        reject(new Error(err.message || err.type || 'Google sign-in cancelled.'));
      },
    });
    client.requestAccessToken({ prompt: promptMode });
  });

  if (!tokenResp.access_token) {
    throw new Error('Google did not return an access token.');
  }

  return buildGoogleProfileFromTokens({
    access_token: tokenResp.access_token,
    expires_in: tokenResp.expires_in,
  });
}

export async function signInWithGoogle(promptMode: GooglePromptMode = 'select_account'): Promise<UserProfile> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error(
      `Google OAuth Client ID is not configured yet. Add ${getGoogleClientIdEnvHint()} to your .env file.`
    );
  }

  const platform = detectPlatform();
  if (platform === 'tauri') {
    // Placeholder; the Rust loopback listener binds an ephemeral port and builds the final auth URL.
    return signInWithPkceTransport(clientId, 'http://127.0.0.1', tauriTransport, 'consent');
  }
  if (platform === 'capacitor') {
    const clientPrefix = clientId.replace(/\.apps\.googleusercontent\.com$/i, '');
    const redirectUri = `com.googleusercontent.apps.${clientPrefix}:/oauth2redirect`;
    return signInWithPkceTransport(
      clientId,
      redirectUri,
      createCapacitorTransport(clientPrefix, redirectUri),
      'consent'
    );
  }
  return signInWithWebGis(clientId, promptMode);
}

function postRevokeToken(token: string): void {
  if (typeof fetch !== 'function') return;
  void fetch('https://oauth2.googleapis.com/revoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
  }).catch(() => {
    // Best-effort revocation on sign out
  });
}

export function revokeGoogleToken(accessToken?: string, refreshToken?: string): void {
  if (accessToken) {
    try {
      if (window.google?.accounts?.oauth2?.revoke) {
        window.google.accounts.oauth2.revoke(accessToken);
      } else {
        postRevokeToken(accessToken);
      }
    } catch {
      postRevokeToken(accessToken);
    }
  }
  if (refreshToken) {
    postRevokeToken(refreshToken);
  }
}

export function isTokenExpired(profile: UserProfile | null): boolean {
  if (!profile || profile.mode !== 'google') return true;
  if (!profile.accessToken) return true;
  if (!profile.expiresAt) return false;
  return Date.now() >= profile.expiresAt - 60_000;
}
