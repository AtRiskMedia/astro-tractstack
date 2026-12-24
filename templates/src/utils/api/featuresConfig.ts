import { TractStackAPI } from '../api';

// Something the owner connects.
export type ModuleId =
  | 'shopify'
  | 'calendar'
  | 'resend'
  | 'bunny'
  | 'aai'
  | 'claude'
  | 'youtube';

// Something the owner enables.
export type FeatureId = 'store' | 'bookings' | 'video' | 'youtube';

// Something the owner sets for a feature to work, besides its modules: Bookings needs
// the booking time zone.
export type SettingId = 'timezone';

export interface FeatureStatus {
  id: FeatureId;
  // What the site obeys: the switch is on and nothing is missing.
  enabled: boolean;
  // The stored switch. It stays on when a module is later disconnected.
  switchOn: boolean;
  prerequisites: ModuleId[];
  // The prerequisites that are not connected.
  missing: ModuleId[];
  // The settings that are not set.
  missingSettings: SettingId[];
}

export interface FeaturesState {
  modules: Record<ModuleId, boolean>;
  features: FeatureStatus[];
}

/**
 * Every module and feature of the site, as the backend's registry answers
 */
export async function getFeatures(tenantId: string): Promise<FeaturesState> {
  const api = new TractStackAPI(tenantId);
  const response = await api.get<FeaturesState>('/api/v1/config/features');
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to load the site features');
  }
  return response.data;
}

/**
 * Store one feature's Enable switch; returns the state that is now stored. Switching
 * Bookings on with no stored time zone needs timezone, which is stored with it.
 */
export async function setFeatureEnabled(
  tenantId: string,
  feature: FeatureId,
  enabled: boolean,
  timezone?: string
): Promise<FeaturesState> {
  const api = new TractStackAPI(tenantId);
  const response = await api.put<FeaturesState>('/api/v1/config/features', {
    feature,
    enabled,
    ...(timezone ? { timezone } : {}),
  });
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to save the feature switch');
  }
  return response.data;
}
