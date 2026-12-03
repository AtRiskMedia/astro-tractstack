import { useState } from 'react';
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
// YouTube's rules for embedded players (Required Minimum Functionality) that
// this file keeps: the player is never smaller than 200 by 200 pixels, a
// thumbnail that leads to playback is never smaller than 120 by 70 pixels, and
// nothing is drawn in front of the player.

const PLAYER_HOST = 'https://www.youtube-nocookie.com';
const PLAYER_MIN_SIZE = 200;

// Records one play of a pane's video in TractStack analytics.
async function reportPlay(paneId: string): Promise<void> {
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
}: YouTubeEmbedProps) {
  const [active, setActive] = useState(initiallyActive);

  // The player is shown in place, or by the view (a pop-up) when it asks to.
  const handleThumbnailClick = () => {
    reportPlay(paneId);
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

  return (
    <div style={frameStyle}>
      <iframe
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
