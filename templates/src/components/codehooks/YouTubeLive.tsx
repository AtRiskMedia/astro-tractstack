import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import YouTubeEmbed from '@/components/codehooks/YouTubeEmbed';
import {
  YOUTUBE_LIVE_POLL_MS,
  youtubeBroadcastVideo,
  type YouTubeCurrentBroadcast,
  type YouTubeViewVideo,
} from '@/utils/youtubeViews';

interface Props {
  // The channel's current broadcast when the page was rendered.
  broadcast: YouTubeCurrentBroadcast | null;
  paneId?: string;
  // The server's clock when the page was rendered, in milliseconds. The
  // countdown starts from it, so the server's HTML and the browser's first
  // render are the same text.
  renderedAt: number;
}

const labelStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  margin: '0 0 12px',
  fontSize: '0.875rem',
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};

// "Starts in 2 h 05 min" for a broadcast that has a scheduled time.
function formatCountdown(scheduledStart: number, now: number): string {
  const seconds = scheduledStart - Math.floor(now / 1000);
  if (seconds < 60) return 'Starting soon';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `Starts in ${days} d ${hours} h`;
  if (hours > 0) {
    return `Starts in ${hours} h ${String(minutes).padStart(2, '0')} min`;
  }
  return `Starts in ${minutes} min`;
}

// The start time in the visitor's own time zone. Only the browser knows the
// zone, so this is drawn after the view has mounted.
function formatStartTime(scheduledStart: number): string {
  return new Date(scheduledStart * 1000).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// The channel's live stream: the live player while the channel is live, the
// scheduled stream with a countdown before that, and nothing at any other
// time. An open page asks again every 20 seconds, so it changes by itself.
// Once the visitor has started the stream, the view keeps its player.
export default function YouTubeLive({
  broadcast: initialBroadcast = null,
  paneId = '',
  renderedAt,
}: Props) {
  const [broadcast, setBroadcast] = useState<YouTubeCurrentBroadcast | null>(
    initialBroadcast
  );
  const [playing, setPlaying] = useState<YouTubeViewVideo | null>(null);
  const [now, setNow] = useState(renderedAt);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch('/api/youtube/getCurrentBroadcast');
        if (!response.ok) return;
        const current =
          (await response.json()) as YouTubeCurrentBroadcast | null;
        if (!cancelled) setBroadcast(current);
      } catch (error) {
        // The last known answer stays until the next one arrives.
      }
    };
    const timer = window.setInterval(refresh, YOUTUBE_LIVE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  // The countdown is redrawn while a stream is upcoming.
  const isUpcoming = broadcast?.state === 'upcoming';
  useEffect(() => {
    if (!isUpcoming) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 10 * 1000);
    return () => window.clearInterval(timer);
  }, [isUpcoming]);

  const video =
    playing ?? (broadcast ? youtubeBroadcastVideo(broadcast) : null);
  if (!video) return null;

  // What the shown stream is right now. A stream the visitor started keeps its
  // player after it stops being the current broadcast, without a label.
  const state =
    broadcast && broadcast.videoId === video.videoId ? broadcast.state : null;
  const scheduledStart =
    state === 'upcoming' ? broadcast!.scheduledStart : null;

  return (
    <section
      style={{
        width: '100%',
        maxWidth: '72rem',
        margin: '0 auto',
        padding: '2rem 1.5rem',
        boxSizing: 'border-box',
      }}
    >
      {state === 'live' && (
        <p style={labelStyle}>
          <span
            aria-hidden="true"
            style={{
              width: '10px',
              height: '10px',
              borderRadius: '9999px',
              backgroundColor: '#dc2626',
            }}
          />
          Live now
        </p>
      )}
      {state === 'upcoming' && scheduledStart !== null && (
        <p style={labelStyle}>{formatCountdown(scheduledStart, now)}</p>
      )}
      {/* Keyed by the video, so going from upcoming to live keeps the player
          the visitor has open. */}
      <YouTubeEmbed
        key={`${video.videoId}:${playing ? 'playing' : 'idle'}`}
        video={video}
        paneId={paneId}
        initiallyActive={playing !== null}
        onActivate={() => setPlaying(video)}
      />
      <h2
        style={{
          margin: '16px 0 4px',
          fontSize: '1.5rem',
          fontWeight: 700,
          lineHeight: 1.3,
        }}
      >
        {video.title}
      </h2>
      {state === 'upcoming' && scheduledStart !== null && (
        // The line is there from the start, so the time takes no new space.
        <p style={{ margin: 0, fontSize: '0.875rem', opacity: 0.7 }}>
          <time dateTime={new Date(scheduledStart * 1000).toISOString()}>
            {mounted ? formatStartTime(scheduledStart) : '\u00a0'}
          </time>
        </p>
      )}
    </section>
  );
}
