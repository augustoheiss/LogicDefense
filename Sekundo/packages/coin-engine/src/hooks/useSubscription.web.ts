/**
 * useSubscription Hook — Sekundo Coin Engine (Web Platform — Community Free / Agent-Native)
 *
 * Self-contained implementation (NEVER re-export from './useSubscription', as Metro
 * resolves './useSubscription' back to './useSubscription.web.ts' on Web causing
 * infinite recursion / Maximum call stack size exceeded).
 */

import React, { createContext, useContext, useMemo } from 'react';

export interface SubscriptionPackage {
  identifier: string;
  packageType: string;
  product: {
    priceString: string;
    price: number;
    title: string;
    description: string;
    expirationDate?: string | null;
  };
  _rcOriginalPackage?: any;
}

export interface SubscriptionContextState {
  isPro: boolean;
  subscriptionType: 'monthly' | 'yearly' | null;
  packages: SubscriptionPackage[];
  consumables: SubscriptionPackage[];
  isLoading: boolean;
  isProcessing: boolean;
  purchasePackage: (pkg: any) => Promise<string | null>;
  restorePurchases: () => Promise<boolean>;
  showPaywall: boolean;
  setShowPaywall: (show: boolean) => void;
  toggleProMock: () => void;
  expirationDate: string | null;
  getPackageByIdentifier: (identifier: string) => SubscriptionPackage | undefined;
}

const SubscriptionContext = createContext<SubscriptionContextState | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const value = useMemo<SubscriptionContextState>(
    () => ({
      isPro: true,
      subscriptionType: null,
      packages: [],
      consumables: [],
      isLoading: false,
      isProcessing: false,
      purchasePackage: async () => null,
      restorePurchases: async () => false,
      showPaywall: false,
      setShowPaywall: () => {},
      toggleProMock: () => {},
      expirationDate: null,
      getPackageByIdentifier: () => undefined,
    }),
    [],
  );

  return React.createElement(SubscriptionContext.Provider, { value }, children);
}

export function useSubscription(): SubscriptionContextState {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription must be used within a SubscriptionProvider');
  }
  return ctx;
}
