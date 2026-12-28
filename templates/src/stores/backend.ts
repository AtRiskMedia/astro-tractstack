import { atom } from 'nanostores';

interface TenantSetupState {
  needsSetup: boolean;
  lastChecked: number;
  // The first-run form must ask for the code the installer printed.
  setupCodeNeeded?: boolean;
}

// What the last health check said of each tenant. A tenant with no entry has
// not been checked yet.
export const freshInstallStore = atom<Record<string, TenantSetupState>>({});

// Cache duration: 5 minutes (to avoid indefinite caching)
export const FRESH_INSTALL_CACHE_DURATION = 5 * 60 * 1000;

// Whether staging mode is on, by tenant, as the Go server last said it.
export const stagingModeStore = atom<Record<string, boolean>>({});

export function setStagingMode(tenantId: string, on: boolean): void {
  stagingModeStore.set({ ...stagingModeStore.get(), [tenantId]: on });
}

// Off until the Go server has said otherwise: a fault never takes a live site
// out of search engines.
export function stagingMode(tenantId: string): boolean {
  return stagingModeStore.get()[tenantId] === true;
}
