import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { brandConfigStore } from '@/stores/storykeep';
import { getBrandConfig } from '@/utils/api/brandConfig';
import { getYouTubeSettings } from '@/utils/api/youtubeConfig';
import { useImportedYouTubeVideos } from '@/hooks/useImportedYouTubeVideos';
import {
  YOUTUBE_LIVE_POLL_MS,
  currentYouTubeBroadcast,
} from '@/utils/youtubeViews';

// The editor's stand-in for a youtube-live pane. The view has no settings, so
// this only says what the pane is showing visitors right now.
const YouTubeLiveSetup = () => {
  const brandConfig = useStore(brandConfigStore);
  // Live and upcoming streams are only shown while their status is kept fresh:
  // Track live broadcasts is on and YouTube was read in the last few minutes.
  // That changes while the editor is open, so it is read again as the page
  // itself does, not only taken from when the editor was loaded.
  const [tracking, setTracking] = useState(
    brandConfig?.FEATURE_YOUTUBE === true &&
      brandConfig?.HAS_YOUTUBE_LIVE === true
  );
  // Whether the owner has Track live broadcasts on; null until it is known.
  const [switchOn, setSwitchOn] = useState<boolean | null>(null);
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const tenantId = window.TRACTSTACK_CONFIG?.tenantId || 'default';
      try {
        const current = await getBrandConfig(tenantId);
        // The settings are the YouTube feature's; with it off the pane shows
        // nothing and there is no switch to report on.
        const settings =
          current.FEATURE_YOUTUBE === true
            ? await getYouTubeSettings(tenantId)
            : null;
        if (cancelled) return;
        setTracking(
          current.FEATURE_YOUTUBE === true && current.HAS_YOUTUBE_LIVE === true
        );
        setSwitchOn(settings ? settings.trackBroadcasts : null);
      } catch (error) {
        // The last known answer stays until the next one arrives.
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, YOUTUBE_LIVE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);
  const { videos, loaded, error } = useImportedYouTubeVideos(true);

  const broadcast = tracking ? currentYouTubeBroadcast(videos) : null;
  const summary = !loaded
    ? 'Loading imported videos...'
    : error
      ? `Could not load the imported videos: ${error}`
      : broadcast?.state === 'live'
        ? `Live now: "${broadcast.title}"`
        : broadcast?.state === 'upcoming'
          ? `Upcoming: "${broadcast.title}"`
          : 'Nothing is live or scheduled, so this pane shows nothing.';

  return (
    <div className="flex min-h-48 w-full flex-col items-center justify-center space-y-4 rounded-lg bg-slate-50 p-6">
      <h2 className="text-xl font-bold text-gray-900">YouTube Live Stream</h2>
      <p className="text-center text-sm text-gray-500">
        While your channel is live this pane shows the live stream. Before a
        scheduled stream it shows that stream with a countdown. At any other
        time it shows nothing. Visitors do not need to reload the page.
      </p>
      <div className="text-center text-sm text-gray-600">{summary}</div>
      {!tracking && switchOn === false && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-800">
          Track live broadcasts is off, so this pane never shows a live or
          upcoming stream. Turn it on in the YouTube area of StoryKeep, under
          Settings.
        </div>
      )}
      {!tracking && switchOn === true && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm font-bold text-amber-800">
          Track live broadcasts is on, but this site has not been able to read
          your channel's broadcasts from YouTube in the last few minutes. The
          pane shows nothing until it can.
        </div>
      )}
    </div>
  );
};

export default YouTubeLiveSetup;
