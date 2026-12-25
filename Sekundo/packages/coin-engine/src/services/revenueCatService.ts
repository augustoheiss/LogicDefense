/**
 * RevenueCat Service — Sekundo Coin Engine (Disabled — Community Free / Agent-Native Mode)
 */

export async function initRevenueCat(): Promise<void> {
  return;
}

export async function getOfferings(): Promise<any | null> {
  return null;
}

export async function purchasePackage(_pkg: any): Promise<{ customerInfo: null }> {
  return { customerInfo: null };
}

export async function restorePurchases(): Promise<null> {
  return null;
}

export async function getActiveEntitlements(): Promise<Record<string, never>> {
  return {};
}
