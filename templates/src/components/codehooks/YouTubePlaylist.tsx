import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { formatVideoLength } from '@/constants/bunnyVideo';
import YouTubeEmbed, {
  YOUTUBE_PLAYER_ENDED,
  YOUTUBE_PLAYER_PLAYING,
  reportYouTubePlay,
  type YouTubePlayerHandle,
} from '@/components/codehooks/YouTubeEmbed';
import {
  parseCodeHookOptionsJSON,
  parseYouTubePlaylistOptions,
  playableYouTubeVideos,
  selectYouTubePlaylistVideos,
  showableYouTubePlaylists,
} from '@/utils/youtubeViews';
import type { ResourceNode } from '@/types/compositorTypes';

interface Props {
  resources: ResourceNode[];
  paneId?: string;
  options?: {
    params?: {
      options?: string;
    };
  };
}

const GAP = 24;
// A thumbnail that leads to playback is never smaller than YouTube allows
// (120 by 70 pixels).
const RAIL_THUMB_WIDTH = 128;
const RAIL_THUMB_HEIGHT = 72;

const metaStyle: CSSProperties = {
  margin: 0,
  fontSize: '0.875rem',
  opacity: 0.7,
};

// Whether more than half of the player is on screen in a tab the visitor is
// looking at. YouTube allows a video to be started for the visitor only then.
function isMostlyVisible(element: HTMLElement | null): boolean {
  if (!element || document.visibilityState !== 'visible') return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const visibleWidth =
    Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
  const visibleHeight =
    Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
  if (visibleWidth <= 0 || visibleHeight <= 0) return false;
  return visibleWidth * visibleHeight > (rect.width * rect.height) / 2;
}

// A player with the list of its playlist beside it. The videos are those of an
// imported playlist, in the playlist's order, or those of a group.
export default function YouTubePlaylist({
  resources = [],
  paneId = '',
  options,
}: Props) {
  const settings = parseYouTubePlaylistOptions(
    parseCodeHookOptionsJSON(options?.params?.options)
  );
  const videos = selectYouTubePlaylistVideos(
    playableYouTubeVideos(resources),
    showableYouTubePlaylists(resources),
    settings
  );

  // The video the visitor is on.
  const [current, setCurrent] = useState(0);
  // The video a player was last put on the page for, and how many times one
  // has been put there by a click in the list. Moving on by itself keeps the
  // same player, so it changes `current` only.
  const [placed, setPlaced] = useState({ index: 0, count: 0 });
  // Set when the view moves on by itself, until the next video plays.
  const awaitingPlay = useRef(false);
  const playerFrame = useRef<HTMLDivElement | null>(null);

  if (videos.length === 0) return null;

  const currentVideo = videos[Math.min(current, videos.length - 1)];
  const placedVideo = videos[Math.min(placed.index, videos.length - 1)];

  // A click in the list is a thumbnail click: it is recorded as a play and
  // shows that video's player, which the visitor starts with YouTube's own
  // play button.
  const handleListClick = (index: number) => {
    reportYouTubePlay(paneId);
    awaitingPlay.current = false;
    setCurrent(index);
    setPlaced((previous) => ({ index, count: previous.count + 1 }));
  };

  // When a video ends the next one is loaded into the same player. It plays by
  // itself while the player is on screen; otherwise it waits for the visitor.
  // The play is recorded when YouTube reports that the video is playing.
  const handlePlayerState = (state: number, player: YouTubePlayerHandle) => {
    if (state === YOUTUBE_PLAYER_PLAYING) {
      if (awaitingPlay.current) {
        awaitingPlay.current = false;
        reportYouTubePlay(paneId);
      }
      return;
    }
    if (state !== YOUTUBE_PLAYER_ENDED) return;
    const nextIndex = current + 1;
    if (nextIndex >= videos.length) return;
    const next = videos[nextIndex];
    if (isMostlyVisible(playerFrame.current)) {
      player.loadVideoById(next.videoId, next.startSeconds);
    } else {
      player.cueVideoById(next.videoId, next.startSeconds);
    }
    awaitingPlay.current = true;
    setCurrent(nextIndex);
  };

  return (
    <section
      style={{
        width: '100%',
        maxWidth: '80rem',
        margin: '0 auto',
        padding: '2rem 1.5rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: `${GAP}px`,
          alignItems: 'flex-start',
        }}
      >
        <div style={{ flex: '999 1 480px', minWidth: 0 }}>
          <div
            ref={playerFrame}
            style={{
              width: '100%',
              // A Short is upright, so it is not stretched across the page.
              maxWidth: currentVideo.isShort ? '24rem' : undefined,
              margin: '0 auto',
            }}
          >
            {/* The player keeps the video it was placed for; what it shows
                after moving on is the current video's shape and title. */}
            <YouTubeEmbed
              key={placed.count}
              video={{
                ...placedVideo,
                isShort: currentVideo.isShort,
                title: currentVideo.title,
              }}
              paneId={paneId}
              initiallyActive={placed.count > 0}
              onStateChange={
                settings.autoAdvance ? handlePlayerState : undefined
              }
            />
          </div>
          <h2
            style={{
              margin: '16px 0 4px',
              fontSize: '1.5rem',
              fontWeight: 700,
              lineHeight: 1.3,
            }}
          >
            {currentVideo.title}
          </h2>
          <p style={metaStyle}>
            {current + 1} of {videos.length}
          </p>
        </div>

        <ol
          style={{
            flex: '1 1 280px',
            minWidth: 0,
            maxHeight: '32rem',
            overflowY: 'auto',
            margin: 0,
            padding: 0,
            listStyle: 'none',
          }}
        >
          {videos.map((video, index) => {
            const isCurrent = index === current;
            const isNext = index === current + 1;
            return (
              <li key={video.id}>
                <button
                  type="button"
                  onClick={() => handleListClick(index)}
                  aria-current={isCurrent ? 'true' : undefined}
                  aria-label={`Play video: ${video.title}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    width: '100%',
                    padding: '8px',
                    border: 'none',
                    borderRadius: '8px',
                    background: isCurrent ? 'rgba(128, 128, 128, 0.2)' : 'none',
                    color: 'inherit',
                    font: 'inherit',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  {settings.showIndex && (
                    <span
                      style={{
                        flex: '0 0 1.5rem',
                        fontSize: '0.875rem',
                        opacity: 0.7,
                        textAlign: 'center',
                      }}
                    >
                      {index + 1}
                    </span>
                  )}
                  <span
                    style={{
                      flex: `0 0 ${RAIL_THUMB_WIDTH}px`,
                      width: `${RAIL_THUMB_WIDTH}px`,
                      height: `${RAIL_THUMB_HEIGHT}px`,
                      borderRadius: '6px',
                      overflow: 'hidden',
                      backgroundColor: '#000',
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
                  </span>
                  <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                    {(isCurrent || isNext) && (
                      <span
                        style={{
                          display: 'block',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          opacity: 0.7,
                        }}
                      >
                        {isCurrent ? 'Now playing' : 'Up next'}
                      </span>
                    )}
                    <span
                      style={{
                        display: 'block',
                        fontSize: '0.9375rem',
                        fontWeight: 700,
                        lineHeight: 1.35,
                        overflowWrap: 'anywhere',
                      }}
                    >
                      {video.title}
                    </span>
                    {video.durationSeconds > 0 && (
                      <span style={{ ...metaStyle, display: 'block' }}>
                        {formatVideoLength(video.durationSeconds)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
