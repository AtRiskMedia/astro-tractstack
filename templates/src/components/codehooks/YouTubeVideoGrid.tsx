import { useState } from 'react';
import type { CSSProperties } from 'react';
import { Dialog } from '@ark-ui/react/dialog';
import { Portal } from '@ark-ui/react/portal';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { formatYouTubeDate, youtubeDateISO } from '@/constants/youtubeVideo';
import YouTubeEmbed from '@/components/codehooks/YouTubeEmbed';
import {
  parseCodeHookOptionsJSON,
  parseYouTubeGridOptions,
  playableYouTubeVideos,
  selectYouTubeGridVideos,
  type YouTubeViewVideo,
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

const GRID_GAP = 24;

const titleStyle: CSSProperties = {
  margin: '12px 0 4px',
  fontSize: '1rem',
  fontWeight: 700,
  lineHeight: 1.4,
};
const metaStyle: CSSProperties = {
  margin: 0,
  fontSize: '0.875rem',
  opacity: 0.7,
};

export default function YouTubeVideoGrid({
  resources = [],
  paneId = '',
  options,
}: Props) {
  const [modalVideo, setModalVideo] = useState<YouTubeViewVideo | null>(null);
  const settings = parseYouTubeGridOptions(
    parseCodeHookOptionsJSON(options?.params?.options)
  );
  const videos = selectYouTubeGridVideos(
    playableYouTubeVideos(resources),
    settings
  );

  if (videos.length === 0) return null;

  // At most `columns` columns. A column is never narrower than the smallest
  // player YouTube allows, so the grid drops columns on narrow screens.
  const columnShare = `calc((100% - ${(settings.columns - 1) * GRID_GAP}px) / ${settings.columns})`;
  const gridStyle: CSSProperties = {
    display: 'grid',
    gap: `${GRID_GAP}px`,
    gridTemplateColumns: `repeat(auto-fill, minmax(max(200px, ${columnShare}), 1fr))`,
    alignItems: 'start',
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
      <div style={gridStyle}>
        {videos.map((video) => (
          <div key={video.id} style={{ minWidth: 0 }}>
            <YouTubeEmbed
              video={video}
              paneId={paneId}
              onActivate={
                settings.playMode === 'modal'
                  ? () => setModalVideo(video)
                  : undefined
              }
            />
            <h3 style={titleStyle}>{video.title}</h3>
            <p style={metaStyle}>
              <time dateTime={youtubeDateISO(video.publishedAt)}>
                {formatYouTubeDate(video.publishedAt)}
              </time>{' '}
              · {formatVideoLength(video.durationSeconds)}
            </p>
          </div>
        ))}
      </div>

      <Dialog.Root
        open={modalVideo !== null}
        onOpenChange={(details) => {
          if (!details.open) setModalVideo(null);
        }}
        lazyMount
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 9000,
              backgroundColor: 'rgba(0, 0, 0, 0.8)',
            }}
          />
          <Dialog.Positioner
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              zIndex: 9001,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px',
              overflowY: 'auto',
            }}
          >
            <Dialog.Content
              style={{
                width: '100%',
                maxWidth: modalVideo?.isShort ? '24rem' : '64rem',
                maxHeight: '100%',
                overflowY: 'auto',
                boxSizing: 'border-box',
                padding: '12px',
                borderRadius: '12px',
                backgroundColor: '#111',
                color: '#fff',
              }}
            >
              {/* The title and the Close button sit above the player, never
                  in front of it. */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '12px',
                }}
              >
                <Dialog.Title
                  style={{
                    margin: 0,
                    minWidth: 0,
                    fontSize: '1rem',
                    fontWeight: 700,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {modalVideo?.title}
                </Dialog.Title>
                <Dialog.CloseTrigger
                  style={{
                    flexShrink: 0,
                    padding: '6px 14px',
                    border: 'none',
                    borderRadius: '6px',
                    backgroundColor: '#fff',
                    color: '#111',
                    fontSize: '0.875rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Close
                </Dialog.CloseTrigger>
              </div>
              {modalVideo && (
                <YouTubeEmbed
                  key={modalVideo.id}
                  video={modalVideo}
                  paneId={paneId}
                  initiallyActive
                />
              )}
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </section>
  );
}
