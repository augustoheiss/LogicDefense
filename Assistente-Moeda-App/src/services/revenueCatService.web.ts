/**
 * RevenueCat / Stripe Web Service (Disabled — Community Free / BYOK / Agent-Native Mode)
 * No-op stubs retained strictly for import compatibility.
 */

export async function initRevenueCat(): Promise<void> {
  return;
}

export async function purchasePackage(_pkg: any, _userId?: string): Promise<boolean> {
  return false;
}

export async function restorePurchases(): Promise<boolean> {
  return false;
}
