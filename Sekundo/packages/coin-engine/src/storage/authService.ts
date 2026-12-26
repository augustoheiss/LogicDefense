/**
 * Local Auth & License Key Service — Assistente Moeda Mobile
 * Local-First storage + SecureStore-backed license key management (Turso/Gateway optional).
 *
 * Security Hardening (Phase 2 — MEDIUM-09):
 * - Native iOS/Android: stores `coin_license_key` inside OS hardware-backed `expo-secure-store`
 *   (migrating and scrubbing any legacy cleartext AsyncStorage entry on read/write).
 * - Web: stores `coin_license_key` in volatile RAM only (never cleartext localStorage/AsyncStorage).
 */

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { assertSafePublicApiBaseUrl } from '../services/publicApiService';

const LICENSE_STORAGE_KEY = 'coin_license_key';

// Volatile RAM store for Web / test environments (never persists license key in cleartext localStorage)
let _volatileLicenseKey: string | null = null;

interface SecureStoreModuleLike {
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
  deleteItemAsync: (key: string) => Promise<void>;
}

let _customSecureStoreAdapter: SecureStoreModuleLike | null = null;

/**
 * Allows injecting a SecureStore adapter (used by tests or native host overrides).
 */
export function setLicenseSecureStoreAdapter(adapter: SecureStoreModuleLike | null): void {
  _customSecureStoreAdapter = adapter;
}

function resolveSecureStore(): SecureStoreModuleLike | null {
  if (_customSecureStoreAdapter) return _customSecureStoreAdapter;
  if (Platform.OS === 'web') return null;
  try {
    // Dynamic require keeps pure-Node test runner & Web bundles decoupled from native SecureStore
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('expo-secure-store');
    if (mod && typeof mod.getItemAsync === 'function' && typeof mod.setItemAsync === 'function') {
      return mod as SecureStoreModuleLike;
    }
  } catch {
    // expo-secure-store unavailable in this runtime
  }
  return null;
}

export type PremiumTier = 'free' | 'premium' | 'godmode_owner' | 'pro' | 'pro_yearly' | string;

export interface UserProfile {
  id: string;
  displayName: string;
  email: string | null;
  licenseKey: string | null;
  premiumTier: PremiumTier;
  tokenBalance: number;
  tokenCap?: number;
  subscriptionType?: 'monthly' | 'yearly' | null;
  subscriptionExpiresAt?: string | null;
}

export async function getStoredLicenseKey(): Promise<string | null> {
  if (_volatileLicenseKey) return _volatileLicenseKey;

  const secureStore = resolveSecureStore();
  if (secureStore) {
    try {
      const secureVal = await secureStore.getItemAsync(LICENSE_STORAGE_KEY);
      if (secureVal) {
        _volatileLicenseKey = secureVal;
        return secureVal;
      }
    } catch {
      // fall through to one-time legacy migration check
    }
  }

  // One-time migration from legacy cleartext AsyncStorage -> SecureStore / volatile RAM
  try {
    const legacy = await AsyncStorage.getItem(LICENSE_STORAGE_KEY);
    if (legacy && legacy.trim()) {
      const clean = legacy.trim();
      _volatileLicenseKey = clean;
      if (secureStore) {
        await secureStore.setItemAsync(LICENSE_STORAGE_KEY, clean).catch(() => undefined);
      }
      await AsyncStorage.removeItem(LICENSE_STORAGE_KEY).catch(() => undefined);
      return clean;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function setStoredLicenseKey(key: string): Promise<void> {
  const clean = (key || '').trim();
  if (!clean) {
    await clearStoredLicenseKey();
    return;
  }
  _volatileLicenseKey = clean;
  const secureStore = resolveSecureStore();
  if (secureStore) {
    await secureStore.setItemAsync(LICENSE_STORAGE_KEY, clean);
  }
  // Always scrub any legacy cleartext copy from AsyncStorage
  await AsyncStorage.removeItem(LICENSE_STORAGE_KEY).catch(() => undefined);
}

export async function clearStoredLicenseKey(): Promise<void> {
  _volatileLicenseKey = null;
  const secureStore = resolveSecureStore();
  if (secureStore) {
    await secureStore.deleteItemAsync(LICENSE_STORAGE_KEY).catch(() => undefined);
  }
  await AsyncStorage.removeItem(LICENSE_STORAGE_KEY).catch(() => undefined);
}

export async function validateMobileLicenseKey(
  key: string,
  apiBaseUrl: string
): Promise<{ valid: boolean; tier: string; balance: number; cap: number; message: string }> {
  try {
    const safeBase = assertSafePublicApiBaseUrl(apiBaseUrl);
    const response = await fetch(`${safeBase}/api/license/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ license_key: key.trim() }),
    });
    const data = await response.json();
    if (data.valid) {
      await setStoredLicenseKey(key);
      const rawCap = data.token_cap !== undefined && data.token_cap !== null ? data.token_cap : data.tokenCap;
      const rawBalance = data.token_balance !== undefined && data.token_balance !== null ? data.token_balance : data.tokenBalance;
      const parsedCap = typeof rawCap === 'number' ? rawCap : (data.tier === 'godmode_owner' || data.tier === 'admin' ? -1 : 0);
      const parsedBalance = typeof rawBalance === 'number' ? rawBalance : 0;
      return {
        valid: true,
        tier: data.tier || 'pro',
        balance: parsedBalance,
        cap: parsedCap,
        message: 'Chave de Licença válida.',
      };
    } else {
      return {
        valid: false,
        tier: 'free',
        balance: 0,
        cap: 0,
        message: data.message || 'Chave inválida.',
      };
    }
  } catch (err) {
    return {
      valid: false,
      tier: 'free',
      balance: 0,
      cap: 0,
      message: 'Erro de conexão com o servidor de licenças.',
    };
  }
}
