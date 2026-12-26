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
