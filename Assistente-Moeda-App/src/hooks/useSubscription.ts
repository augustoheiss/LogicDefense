/**
 * useSubscription Hook — Assistente Moeda (Community Free / Agent-Native)
 *
 * Stripe and RevenueCat billing are disabled. All local spreadsheet, analytics,
 * prediction, export, and Agent-Native (API/MCP) features are 100% free.
 * Server-hosted AI keys are disabled; AI integrations operate strictly via client BYOK or MCP.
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
