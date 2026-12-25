/**
 * RevenueCat Service (Disabled — Community Free / BYOK / Agent-Native Mode)
 * No-op stubs retained strictly for import compatibility.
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
