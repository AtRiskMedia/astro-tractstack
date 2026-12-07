import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { YouTubeViewVideo } from '@/utils/youtubeViews';

// The shared player every YouTube view plays through.
//
// It shows the video's thumbnail until the visitor clicks it; only then is
// YouTube's embedded player put on the page, from YouTube's privacy-enhanced
// host. The player is loaded without autoplay, so the visitor starts the video
// with YouTube's own play button and YouTube counts the view.
//
// The thumbnail click is what TractStack analytics records as a play: it is
// this site's own click, so nothing depends on YouTube reporting back.
//
// A view that has to follow playback (the playlist view, to move on when a
// video ends) passes onStateChange. Only then is YouTube's IFrame Player API
// loaded, after the thumbnail click, and the player told to report to this
// page. Every other view leaves it out and nothing of that is loaded.
//
// YouTube's rules for embedded players (Required Minimum Functionality) that
// this file keeps: the player is never smaller than 200 by 200 pixels, a
// thumbnail that leads to playback is never smaller than 120 by 70 pixels, and
// nothing is drawn in front of the player.

const PLAYER_HOST = 'https://www.youtube-nocookie.com';
const PLAYER_MIN_SIZE = 200;

const IFRAME_API_URL = 'https://www.youtube.com/iframe_api';

// The states YouTube's player reports that a view acts on.
export const YOUTUBE_PLAYER_ENDED = 0;
export const YOUTUBE_PLAYER_PLAYING = 1;

// What a view that follows playback can ask of YouTube's player.
export interface YouTubePlayerHandle {
  // Loads another video into the player and plays it.
  loadVideoById: (videoId: string, startSeconds: number) => void;
  // Loads another video into the player, ready for the visitor to play.
  cueVideoById: (videoId: string, startSeconds: number) => void;
}

let iframeApi: Promise<any> | null = null;

// Loads YouTube's IFrame Player API once for the page.
function loadIframeApi(): Promise<any> {
  if (!iframeApi) {
    iframeApi = new Promise((resolve) => {
      const w = window as any;
      if (w.YT?.Player) {
        resolve(w.YT);
        return;
      }
      const previous = w.onYouTubeIframeAPIReady;
      w.onYouTubeIframeAPIReady = () => {
        if (typeof previous === 'function') previous();
        resolve(w.YT);
      };
      const script = document.createElement('script');
      script.src = IFRAME_API_URL;
      script.async = true;
      document.head.appendChild(script);
    });
  }
  return iframeApi;
}

// Records one play of a pane's video in TractStack analytics.
export async function reportYouTubePlay(paneId: string): Promise<void> {
  // Restores a lost connection first, so the event is not dropped.
  await (window as any).TractStackApp?.ready();
  const config = window.TRACTSTACK_CONFIG;
  if (!paneId || !config?.sessionId || !config.storyfragmentId) return;
  const backendUrl =
    import.meta.env.PUBLIC_GO_BACKEND || 'http://localhost:8080';
  try {
    await fetch(`${backendUrl}/api/v1/state`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Tenant-ID': config.tenantId,
        'X-TractStack-Session-ID': config.sessionId,
        'X-StoryFragment-ID': config.storyfragmentId,
      },
      body: new URLSearchParams({
        beliefId: paneId,
        beliefType: 'Pane',
        beliefValue: 'WATCHED',
        paneId: '',
        duration: '0',
      }),
    });
  } catch (error) {
    console.error('Failed to record the video play:', error);
  }
}

interface YouTubeEmbedProps {
  video: YouTubeViewVideo;
  // The pane the view is in; plays are recorded against it.
  paneId?: string;
  // Where playback starts, in seconds. Defaults to the video's own start time.
  startSeconds?: number;
  // Show the player straight away instead of the thumbnail.
  initiallyActive?: boolean;
  // Called on a thumbnail click, after the play is recorded, instead of
  // showing the player in place.
  onActivate?: () => void;
  // Called with each state YouTube's player reports. Passing it is what loads
  // YouTube's IFrame Player API; the player is then put on the page for
  // `video` once and later changes of `video` do not reload it.
  onStateChange?: (state: number, player: YouTubePlayerHandle) => void;
}

const playIconStyle: CSSProperties = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  width: '64px',
  height: '64px',
  marginTop: '-32px',
  marginLeft: '-32px',
  borderRadius: '9999px',
  backgroundColor: 'rgba(0, 0, 0, 0.7)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

export default function YouTubeEmbed({
  video,
  paneId = '',
  startSeconds,
  initiallyActive = false,
  onActivate,
  onStateChange,
}: YouTubeEmbedProps) {
  const [active, setActive] = useState(initiallyActive);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;
  const followsPlayback = onStateChange !== undefined;

  // Once the player is on the page, a view that follows playback is told what
  // the player reports.
  useEffect(() => {
    if (!active || !followsPlayback) return;
    let cancelled = false;
    let player: any = null;
    loadIframeApi().then((YT) => {
      if (cancelled || !iframeRef.current) return;
      const handle: YouTubePlayerHandle = {
        loadVideoById: (videoId, startSeconds) =>
          player.loadVideoById({ videoId, startSeconds }),
        cueVideoById: (videoId, startSeconds) =>
          player.cueVideoById({ videoId, startSeconds }),
      };
      player = new YT.Player(iframeRef.current, {
        events: {
          onStateChange: (event: { data: number }) =>
            onStateChangeRef.current?.(event.data, handle),
        },
      });
    });
    return () => {
      cancelled = true;
      if (player) {
        try {
          player.destroy();
        } catch (error) {
          console.error('Failed to release the YouTube player:', error);
        }
      }
    };
  }, [active, followsPlayback]);

  // The player is shown in place, or by the view (a pop-up) when it asks to.
  const handleThumbnailClick = () => {
    reportYouTubePlay(paneId);
    if (onActivate) onActivate();
    else setActive(true);
  };

  const frameStyle: CSSProperties = {
    position: 'relative',
    width: '100%',
    minWidth: `${PLAYER_MIN_SIZE}px`,
    aspectRatio: video.isShort ? '9 / 16' : '16 / 9',
    backgroundColor: '#000',
    borderRadius: '8px',
    overflow: 'hidden',
    ...(active ? { minHeight: `${PLAYER_MIN_SIZE}px` } : {}),
  };

  if (!active) {
    return (
      <div style={frameStyle}>
        <button
          type="button"
          onClick={handleThumbnailClick}
          aria-label={`Play video: ${video.title}`}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            padding: 0,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
          }}
        >
          {video.thumbnailUrl && (
            <img
              src={video.thumbnailUrl}
              alt=""
              loading="lazy"
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                display: 'block',
              }}
            />
          )}
          <span style={playIconStyle} aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="#fff">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </button>
      </div>
    );
  }

  const start = Math.max(
    0,
    Math.floor(
      typeof startSeconds === 'number' && Number.isFinite(startSeconds)
        ? startSeconds
        : video.startSeconds
    )
  );
  const params = new URLSearchParams({
    rel: '0',
    playsinline: '1',
  });
  if (start > 0) params.set('start', String(start));
  if (followsPlayback) {
    params.set('enablejsapi', '1');
    params.set('origin', window.location.origin);
  }

  return (
    <div style={frameStyle}>
      <iframe
        ref={iframeRef}
        src={`${PLAYER_HOST}/embed/${encodeURIComponent(video.videoId)}?${params.toString()}`}
        title={video.title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          border: 'none',
        }}
      />
    </div>
  );
}
