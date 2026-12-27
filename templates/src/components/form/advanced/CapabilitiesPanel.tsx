import { useEffect, useState } from 'react';
import BooleanToggle from '../BooleanToggle';
import BookingScheduleDialog from './BookingScheduleDialog';
import {
  getFeatures,
  setFeatureEnabled,
  type FeatureId,
  type FeaturesState,
  type BookingSchedule,
  type FeatureStatus,
  type ModuleId,
} from '@/utils/api/featuresConfig';
import {
  getYouTubeSettings,
  type YouTubeSettings,
} from '@/utils/api/youtubeConfig';
import { announceBrandChange } from '@/stores/navigation';
import type { SchedulingConfig } from '@/types/tractstack';

// The id the page scrolls to when Google returns with a new connection.
export const CAPABILITIES_PANEL_ID = 'capabilities-panel';

interface CapabilitiesPanelProps {
  tenantId: string;
  // The Schedule settings, for the Bookings option shown here read-only.
  scheduling: SchedulingConfig | undefined;
  // A line shown at the top, when Google has just returned with a new connection.
  notice: string;
  // Opens and scrolls to the section where a module is connected.
  onOpenModule: (module: ModuleId) => void;
  // Called once the panel has its content, loaded or failed, and so its height.
  onReady: () => void;
  // How many settings of the Bunny library still need changing before a video
  // can be transcribed (the checklist of the Bunny Stream section); null while
  // Bunny is not connected or the library's status has not been read.
  bunnyLibraryToFix: number | null;
  // Told whether the YouTube feature is on, when loaded and after each change.
  onYouTubeEnabledChange: (enabled: boolean) => void;
  // Called when the YouTube switch has just been turned on here.
  onYouTubeSwitchedOn: () => void;
}

const FEATURE_ORDER: FeatureId[] = ['store', 'bookings', 'video', 'youtube'];

const FEATURE_TEXT: Record<FeatureId, { name: string; description: string }> = {
  store: {
    name: 'Store',
    description:
      'Sell products from your Shopify store: the product grid, the cart and checkout.',
  },
  bookings: {
    name: 'Bookings',
    description:
      'Let visitors book a time for a service. Each booking is added to your Google Calendar and confirmed by email.',
  },
  video: {
    name: 'Video',
    description:
      'Host videos on Bunny Stream: the Transcripts area, uploads and the Bunny video widget.',
  },
  youtube: {
    name: 'YouTube',
    description:
      'Show videos, playlists and live streams from your YouTube channel.',
  },
};

const MODULE_NAMES: Record<ModuleId, string> = {
  shopify: 'Shopify',
  calendar: 'Google Calendar',
  resend: 'Resend',
  bunny: 'Bunny Stream',
  aai: 'AssemblyAI',
  claude: 'Claude',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  youtube: 'YouTube channel',
};

const onOff = (value: boolean) => (value ? 'on' : 'off');

export default function CapabilitiesPanel({
  tenantId,
  scheduling,
  notice,
  onOpenModule,
  onReady,
  bunnyLibraryToFix,
  onYouTubeEnabledChange,
  onYouTubeSwitchedOn,
}: CapabilitiesPanelProps) {
  const [features, setFeatures] = useState<FeaturesState | null>(null);
  const [loadError, setLoadError] = useState('');
  const [savingFeature, setSavingFeature] = useState<FeatureId | null>(null);
  const [saveError, setSaveError] = useState<{
    feature: FeatureId;
    message: string;
  } | null>(null);
  const [youtubeSettings, setYouTubeSettings] =
    useState<YouTubeSettings | null>(null);
  // Open while Bookings is being switched on without a stored schedule.
  const [askSchedule, setAskSchedule] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getFeatures(tenantId)
      .then((loaded) => {
        if (!cancelled) setFeatures(loaded);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(
            error instanceof Error
              ? error.message
              : 'Failed to load the site features'
          );
        }
      })
      .finally(() => {
        if (!cancelled) onReady();
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  // The YouTube options belong to the YouTube feature, so they are read and
  // shown only while it is on.
  const youtubeEnabled =
    features?.features.find((feature) => feature.id === 'youtube')?.enabled ===
    true;
  useEffect(() => {
    onYouTubeEnabledChange(youtubeEnabled);
    if (!youtubeEnabled) return;
    let cancelled = false;
    getYouTubeSettings(tenantId)
      .then((settings) => {
        if (!cancelled) setYouTubeSettings(settings);
      })
      .catch((error) => {
        console.error('Failed to load the YouTube settings:', error);
      });
    return () => {
      cancelled = true;
    };
  }, [tenantId, youtubeEnabled]);

  // What the schedule lacks for a visitor to find a time to book.
  const bookings = features?.features.find((item) => item.id === 'bookings');
  const bookingNeeds = [
    ...(bookings?.missingSettings ?? []),
    ...(bookings?.unusableWithout ?? []),
  ];

  const handleToggle = async (feature: FeatureId, enabled: boolean) => {
    if (feature === 'bookings' && enabled && bookingNeeds.length > 0) {
      setSaveError(null);
      setAskSchedule(true);
      return;
    }
    setSavingFeature(feature);
    setSaveError(null);
    try {
      const saved = await setFeatureEnabled(tenantId, feature, enabled);
      setFeatures(saved);
      announceBrandChange();
      if (
        feature === 'youtube' &&
        saved.features.find((item) => item.id === 'youtube')?.enabled === true
      ) {
        onYouTubeSwitchedOn();
      }
    } catch (error) {
      setSaveError({
        feature,
        message:
          error instanceof Error
            ? error.message
            : 'Failed to save the feature switch',
      });
    } finally {
      setSavingFeature(null);
    }
  };

  // Stores the chosen schedule and switches Bookings on; an error stays in the dialog.
  const handleEnableBookings = async (schedule: BookingSchedule) => {
    const saved = await setFeatureEnabled(tenantId, 'bookings', true, schedule);
    setFeatures(saved);
    announceBrandChange();
    setAskSchedule(false);
  };

  const renderOptions = (id: FeatureId) => {
    if (id === 'bookings') {
      const remote = scheduling?.remoteOnly
        ? 'remote only'
        : scheduling?.allowRemote
          ? 'allowed'
          : 'off';
      return (
        <p className="mt-2 text-xs text-gray-700">
          <span className="font-bold">Remote bookings:</span> {remote}. Set in
          Schedule.
        </p>
      );
    }
    // Video works with Bunny alone. Transcripts also need AssemblyAI, and a
    // Bunny library whose settings let AssemblyAI fetch a video's file. Neither
    // is needed to switch Video on, so they are shown beside what is.
    if (id === 'video' && features) {
      return (
        <p className="mt-2 text-xs text-gray-700">
          <span className="font-bold">Transcripts:</span>{' '}
          {features.modules.aai ? (
            <span className="text-green-700">
              {MODULE_NAMES.aai} (connected)
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onOpenModule('aai')}
              className="font-bold text-blue-700 underline hover:text-violet-700"
            >
              {MODULE_NAMES.aai} (not connected)
            </button>
          )}
          {bunnyLibraryToFix !== null && (
            <>
              ,{' '}
              {bunnyLibraryToFix === 0 ? (
                <span className="text-green-700">
                  Bunny library settings (ready)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenModule('bunny')}
                  className="font-bold text-blue-700 underline hover:text-violet-700"
                >
                  Bunny library settings ({bunnyLibraryToFix} to fix)
                </button>
              )}
            </>
          )}
        </p>
      );
    }
    if (id === 'youtube' && youtubeEnabled && youtubeSettings) {
      return (
        <p className="mt-2 text-xs text-gray-700">
          <span className="font-bold">Auto-import new uploads:</span>{' '}
          {onOff(youtubeSettings.autoImport)}.{' '}
          <span className="font-bold">Track live broadcasts:</span>{' '}
          {onOff(youtubeSettings.trackBroadcasts)}. Set in the YouTube
          dashboard, Settings tab.
        </p>
      );
    }
    return null;
  };

  const renderAlert = (id: FeatureId) => {
    if (
      id === 'bookings' &&
      featureById('bookings')?.enabled &&
      !featureById('store')?.enabled
    ) {
      return (
        <div className="mt-3 rounded-md bg-blue-50 p-3 text-xs text-blue-700">
          To take payment for bookings, enable Store. Store needs Shopify.
        </div>
      );
    }
    return null;
  };

  function featureById(id: FeatureId): FeatureStatus | undefined {
    return features?.features.find((feature) => feature.id === id);
  }

  const renderFeature = (id: FeatureId) => {
    const feature = featureById(id);
    if (!feature) return null;
    const text = FEATURE_TEXT[id];
    const blocked = feature.missing.length > 0;
    const missingNames = feature.missing
      .map((module) => MODULE_NAMES[module])
      .join(' and ');
    return (
      <div key={id} className="border-t border-gray-100 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-gray-900">
              {text.name}
              {feature.enabled ? (
                <span className="ml-2 inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-xs font-bold text-green-700 ring-1 ring-inset ring-green-200">
                  ✓ On
                </span>
              ) : (
                <span className="ml-2 inline-flex items-center rounded-full bg-orange-50 px-2 py-0.5 text-xs font-bold text-orange-700 ring-1 ring-inset ring-orange-200">
                  Off
                </span>
              )}
            </p>
            <p className="mt-1 text-xs text-gray-600">{text.description}</p>
          </div>
          <div className="flex-shrink-0">
            <BooleanToggle
              label="Enable"
              size="sm"
              value={feature.switchOn}
              // A feature that is switched on can always be switched off.
              disabled={
                savingFeature !== null || (blocked && !feature.switchOn)
              }
              onChange={(value) => handleToggle(id, value)}
            />
          </div>
        </div>

        <p className="mt-2 text-xs text-gray-700">
          <span className="font-bold">Needs:</span>{' '}
          {feature.prerequisites.map((module, index) => {
            const connected = !feature.missing.includes(module);
            return (
              <span key={module}>
                {index > 0 && ', '}
                {connected ? (
                  <span className="text-green-700">
                    {MODULE_NAMES[module]} (connected)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenModule(module)}
                    className="font-bold text-blue-700 underline hover:text-violet-700"
                  >
                    {MODULE_NAMES[module]} (not connected)
                  </button>
                )}
              </span>
            );
          })}
          {id === 'bookings' && (
            <span>
              {', '}
              {feature.missingSettings.includes('timezone') ? (
                <span>Time zone (not set)</span>
              ) : (
                <span className="text-green-700">Time zone (set)</span>
              )}
              {', '}
              {feature.unusableWithout.includes('openingHours') ? (
                <span>Opening hours (not set)</span>
              ) : (
                <span className="text-green-700">Opening hours (set)</span>
              )}
            </span>
          )}
        </p>

        {blocked && (
          <p className="mt-2 text-xs font-bold text-orange-700">
            {feature.switchOn
              ? `Switched on, but off until ${missingNames} is connected.`
              : `Connect ${missingNames} to enable ${text.name}.`}
          </p>
        )}

        {!blocked &&
          feature.switchOn &&
          feature.missingSettings.includes('timezone') && (
            <p className="mt-2 text-xs font-bold text-orange-700">
              Switched on, but off until the time zone is set.{' '}
              <button
                type="button"
                onClick={() => {
                  setSaveError(null);
                  setAskSchedule(true);
                }}
                className="font-bold text-blue-700 underline hover:text-violet-700"
              >
                Set the time zone
              </button>
            </p>
          )}

        {feature.enabled &&
          feature.unusableWithout.includes('openingHours') && (
            <p className="mt-2 text-xs font-bold text-orange-700">
              No opening hours: nobody can book.{' '}
              <button
                type="button"
                onClick={() => {
                  setSaveError(null);
                  setAskSchedule(true);
                }}
                className="font-bold text-blue-700 underline hover:text-violet-700"
              >
                Set opening hours
              </button>
            </p>
          )}

        {renderOptions(id)}
        {renderAlert(id)}

        {saveError?.feature === id && (
          <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {saveError.message}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      id={CAPABILITIES_PANEL_ID}
      className="rounded-md border border-gray-200 bg-white p-4"
    >
      <h4 className="text-sm font-bold text-gray-900">Capabilities</h4>
      <p className="mt-1 text-xs text-gray-600">
        What this site can do. A feature can be enabled once everything it needs
        is connected below.
      </p>

      {notice && (
        <div className="mt-3 rounded-md bg-green-50 p-3 text-xs font-bold text-green-700 ring-1 ring-inset ring-green-200">
          {notice}
        </div>
      )}

      {loadError && (
        <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
          {loadError}
        </div>
      )}

      {!features && !loadError && (
        <p className="mt-3 text-xs text-gray-600">Loading...</p>
      )}

      {features && (
        <div className="mt-4 space-y-4">{FEATURE_ORDER.map(renderFeature)}</div>
      )}

      {askSchedule && (
        <BookingScheduleDialog
          needsTimezone={bookingNeeds.includes('timezone')}
          needsHours={bookingNeeds.includes('openingHours')}
          onEnable={handleEnableBookings}
          onCancel={() => setAskSchedule(false)}
        />
      )}
    </div>
  );
}
