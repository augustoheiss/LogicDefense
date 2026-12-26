/**
 * Sekundo — Zero-Backend Google Identity Services (GIS) OAuth Client (Phase D2)
 *
 * Security invariants:
 * - Strictly minimal scope: `https://www.googleapis.com/auth/drive.file openid email profile`
 *   (app can ONLY access files created by Sekundo or explicitly opened by the user —
 *   NEVER requests broad `drive` read-all access and avoids paid CASA Tier 2 audits).
 * - OAuth access token is kept strictly in RAM (never persisted to localStorage or sent to any backend).
 * - Public OAuth Web Client ID is read from `EXPO_PUBLIC_GOOGLE_CLIENT_ID` or local workspace config.
 */

import { Platform } from 'react-native';

export const GOOGLE_DRIVE_MINIMAL_SCOPE =
  'https://www.googleapis.com/auth/drive.file openid email profile';

const LOCAL_CLIENT_ID_STORAGE_KEY = 'sekundo:google_oauth_client_id_v1';
const LOCAL_PICKER_API_KEY_STORAGE_KEY = 'sekundo:google_picker_api_key_v1';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GoogleDriveSession {
  accessToken: string;
  expiresAtMs: number;
  email: string;
  name: string;
  picture?: string;
}

// Strictly in-RAM OAuth session (zero localStorage persistence of tokens)
let activeRamSession: GoogleDriveSession | null = null;
let gisLoadPromise: Promise<void> | null = null;

export function getConfiguredGoogleClientId(): string {
  const envId = String(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || '').trim();
  if (envId) return envId;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return String(window.localStorage.getItem(LOCAL_CLIENT_ID_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function saveLocalGoogleClientId(clientId: string): void {
  const clean = String(clientId || '').trim();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      if (clean) window.localStorage.setItem(LOCAL_CLIENT_ID_STORAGE_KEY, clean);
      else window.localStorage.removeItem(LOCAL_CLIENT_ID_STORAGE_KEY);
    } catch {
      // ignore storage quota
    }
  }
}

/**
 * Optional public Google Picker API Key (restricted to HTTP referrer in Google Cloud).
 * Enables 1-click Google Picker so invited guests can authorize shared spreadsheets under `drive.file`.
 */
export function getConfiguredGooglePickerApiKey(): string {
  const envKey = String(process.env.EXPO_PUBLIC_GOOGLE_PICKER_API_KEY || '').trim();
  if (envKey) return envKey;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      return String(window.localStorage.getItem(LOCAL_PICKER_API_KEY_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export function saveLocalGooglePickerApiKey(apiKey: string): void {
  const clean = String(apiKey || '').trim();
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      if (clean) window.localStorage.setItem(LOCAL_PICKER_API_KEY_STORAGE_KEY, clean);
      else window.localStorage.removeItem(LOCAL_PICKER_API_KEY_STORAGE_KEY);
    } catch {
      // ignore storage quota
    }
  }
}

/**
 * Extracts the numeric Google Cloud Project Number (`appId` required by Google Picker under `drive.file`)
 * directly from the OAuth Web Client ID prefix (`<PROJECT_NUMBER>-<hash>.apps.googleusercontent.com`).
 */
export function extractGoogleCloudProjectNumberFromClientId(clientId: string): string {
  const clean = String(clientId || '').trim();
  const dashIdx = clean.indexOf('-');
  if (dashIdx <= 0) return '';
  const prefix = clean.slice(0, dashIdx);
  return /^\d{6,20}$/.test(prefix) ? prefix : '';
}

export function getActiveGoogleDriveSession(): GoogleDriveSession | null {
  if (!activeRamSession) return null;
  if (Date.now() >= activeRamSession.expiresAtMs - 30_000) {
    activeRamSession = null;
    return null;
  }
  return activeRamSession;
}

export function signOutGoogleDriveSession(): void {
  const token = activeRamSession?.accessToken;
  activeRamSession = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && token) {
    const g = (window as any).google;
    try {
      g?.accounts?.oauth2?.revoke?.(token, () => {});
    } catch {
      // ignore revoke error
    }
  }
}

function loadGoogleIdentityScript(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('Login Google Drive integrado está disponível na versão Web/PWA do Sekundo.')
    );
  }
  if ((window as any).google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Não foi possível carregar o SDK oficial do Google Identity Services.')),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Falha de rede ao carregar o SDK oficial do Google (accounts.google.com).'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchGoogleUserProfile(
  accessToken: string
): Promise<{ email: string; name: string; picture?: string }> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { email: '', name: 'Conta Google' };
  }
  const data = (await res.json()) as Record<string, any>;
  return {
    email: String(data.email || '').trim().toLowerCase(),
    name: String(data.name || data.email || 'Conta Google').trim(),
    picture: typeof data.picture === 'string' ? data.picture : undefined,
  };
}

/**
 * Triggers interactive Google OAuth 2.0 login (mandatory email identity) with `drive.file` scope.
 */
export async function signInWithGoogleDrive(options: {
  clientIdOverride?: string;
  forceSelectAccount?: boolean;
} = {}): Promise<GoogleDriveSession> {
  if (!options.forceSelectAccount) {
    const existing = getActiveGoogleDriveSession();
    if (existing) return existing;
  }

  const clientId = String(options.clientIdOverride || getConfiguredGoogleClientId()).trim();
  if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) {
    throw new Error(
      'Configure primeiro o Google OAuth Client ID (terminado em .apps.googleusercontent.com) no painel de configuração.'
    );
  }

  await loadGoogleIdentityScript();

  const tokenResp = await new Promise<{ access_token: string; expires_in?: number }>(
    (resolve, reject) => {
      const oauth2 = (window as any).google?.accounts?.oauth2;
      if (!oauth2?.initTokenClient) {
        reject(new Error('Google Identity Services não inicializou corretamente neste navegador.'));
        return;
      }
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GOOGLE_DRIVE_MINIMAL_SCOPE,
        callback: (resp: any) => {
          if (resp?.error) {
            reject(
              new Error(
                resp.error === 'access_denied'
                  ? 'Permissão negada pelo usuário no login Google.'
                  : `Erro OAuth Google: ${resp.error_description || resp.error}`
              )
            );
            return;
          }
          if (!resp?.access_token) {
            reject(new Error('Google não retornou token de acesso válido.'));
            return;
          }
          const grantedScopeStr = String(resp?.scope || '');
          const hasDriveFile =
            typeof oauth2.hasGrantedAllScopes === 'function'
              ? Boolean(
                  oauth2.hasGrantedAllScopes(resp, 'https://www.googleapis.com/auth/drive.file')
                )
              : grantedScopeStr.includes('https://www.googleapis.com/auth/drive.file');
          if (!hasDriveFile) {
            reject(
              new Error(
                'Marque a caixinha de permissão do Google Drive ("apenas os arquivos que você usa com este app") na tela do Google antes de clicar em Continuar.'
              )
            );
            return;
          }
          resolve({
            access_token: String(resp.access_token),
            expires_in: Number(resp.expires_in || 3500),
          });
        },
        error_callback: (err: any) => {
          reject(
            new Error(
              err?.type === 'popup_closed'
                ? 'Janela de login Google fechada antes de concluir.'
                : `Falha no popup de autenticação Google (${err?.type || 'desconhecido'}).`
            )
          );
        },
      });
      tokenClient.requestAccessToken({
        prompt: options.forceSelectAccount ? 'select_account consent' : 'consent',
      });
    }
  );

  const profile = await fetchGoogleUserProfile(tokenResp.access_token);
  const session: GoogleDriveSession = {
    accessToken: tokenResp.access_token,
    expiresAtMs: Date.now() + Math.max(300, tokenResp.expires_in || 3500) * 1000,
    email: profile.email,
    name: profile.name,
    picture: profile.picture,
  };
  activeRamSession = session;
  return session;
}
