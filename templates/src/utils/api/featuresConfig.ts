import { TractStackAPI } from '../api';
import type { TimeBlock } from '@/types/tractstack';

// Something the owner connects.
export type ModuleId =
  | 'shopify'
  | 'calendar'
  | 'resend'
  | 'bunny'
  | 'aai'
  | 'claude'
  | 'openai'
  | 'gemini'
  | 'youtube';

// Something the owner enables.
export type FeatureId = 'store' | 'bookings' | 'video' | 'youtube';

// Something the owner sets for a feature to work, besides its modules: Bookings needs
// the booking time zone, and opening hours for there to be a time to book.
export type SettingId = 'timezone' | 'openingHours';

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
  // The settings without which it is on but of no use (Bookings: opening hours).
  unusableWithout: SettingId[];
}

// What Bookings needs besides its modules, asked for when it is switched on.
export interface BookingSchedule {
  timezone?: string;
  businessHours?: Record<string, TimeBlock>;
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
 * Bookings on needs a time zone and an open day: what is not stored yet is sent
 * in schedule and stored with it.
 */
export async function setFeatureEnabled(
  tenantId: string,
  feature: FeatureId,
  enabled: boolean,
  schedule: BookingSchedule = {}
): Promise<FeaturesState> {
  const api = new TractStackAPI(tenantId);
  const response = await api.put<FeaturesState>('/api/v1/config/features', {
    feature,
    enabled,
    ...schedule,
  });
  if (!response.success || !response.data) {
    throw new Error(response.error || 'Failed to save the feature switch');
  }
  return response.data;
}
