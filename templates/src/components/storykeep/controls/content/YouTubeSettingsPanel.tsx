import { useEffect, useState } from 'react';
import BooleanToggle from '@/components/form/BooleanToggle';
import {
  getYouTubeSettings,
  saveYouTubeSettings,
  type YouTubeSettings,
} from '@/utils/api/youtubeConfig';

interface YouTubeSettingsPanelProps {
  // The push subscription state (see YouTubePushState), or '' until it is known.
  pushStatus: string;
}

// The YouTube dashboard's Settings tab. Each control saves as it is changed.
export default function YouTubeSettingsPanel({
  pushStatus,
}: YouTubeSettingsPanelProps) {
  const [settings, setSettings] = useState<YouTubeSettings | null>(null);
  const [groupDraft, setGroupDraft] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [autoImportError, setAutoImportError] = useState<string | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);

  const tenantId = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';

  useEffect(() => {
    let cancelled = false;
    getYouTubeSettings(tenantId())
      .then((stored) => {
        if (cancelled) return;
        setSettings(stored);
        setGroupDraft(stored.autoImportGroup);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Failed to load the YouTube settings', error);
        setLoadError(
          error instanceof Error
            ? error.message
            : 'Failed to load the YouTube settings'
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Stores a change; the switches show what the backend stored.
  const save = async (
    next: YouTubeSettings,
    setError: (message: string | null) => void
  ) => {
    setIsSaving(true);
    setAutoImportError(null);
    setTrackError(null);
    try {
      const stored = await saveYouTubeSettings(tenantId(), next);
      setSettings(stored);
      setGroupDraft(stored.autoImportGroup);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : 'Failed to save the YouTube settings'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
        {loadError}
      </div>
    );
  }
  if (!settings) {
    return <p className="text-sm text-gray-500">Loading settings...</p>;
  }

  const saveGroup = () => {
    if (groupDraft.trim() === settings.autoImportGroup) return;
    void save(
      { ...settings, autoImportGroup: groupDraft.trim() },
      setAutoImportError
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-md border border-gray-200 p-4">
        <BooleanToggle
          label="Auto-import new uploads"
          description="Imports each new upload of your channel as soon as YouTube tells this site about it. Private videos are never imported."
          value={settings.autoImport}
          disabled={isSaving}
          onChange={(value) =>
            void save({ ...settings, autoImport: value }, setAutoImportError)
          }
        />
        {settings.autoImport && pushStatus && pushStatus !== 'subscribed' && (
          <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
            YouTube is not sending notifications to this site, so nothing is
            imported automatically yet. See YouTube (Channel) in Advanced, under
            API Integrations.
          </div>
        )}
        {settings.autoImport && (
          <div>
            <label
              htmlFor="youtube-auto-import-group"
              className="block text-sm font-bold text-gray-700"
            >
              Group for auto-imported videos (optional)
            </label>
            <input
              id="youtube-auto-import-group"
              type="text"
              value={groupDraft}
              disabled={isSaving}
              onChange={(event) => setGroupDraft(event.target.value)}
              onBlur={saveGroup}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
              className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-cyan-700 focus:ring-cyan-700"
            />
            <p className="mt-1 text-xs text-gray-500">
              Set on each video this imports. A video's group can be changed
              afterwards in the Imported tab.
            </p>
          </div>
        )}
        {autoImportError && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {autoImportError}
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-md border border-gray-200 p-4">
        <BooleanToggle
          label="Track live broadcasts"
          description="Checks your channel for live and upcoming broadcasts once a minute, imports them, and keeps their Live and Upcoming status current. Private broadcasts are not imported. This uses about 2,900 of your Google Cloud project's 10,000 daily YouTube API units; leave it off if you never stream."
          value={settings.trackBroadcasts}
          disabled={isSaving}
          onChange={(value) =>
            void save({ ...settings, trackBroadcasts: value }, setTrackError)
          }
        />
        {trackError && (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">
            {trackError}
          </div>
        )}
      </div>
    </div>
  );
}
