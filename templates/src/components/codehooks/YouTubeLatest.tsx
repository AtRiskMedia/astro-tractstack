import type { CSSProperties } from 'react';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { formatYouTubeDate } from '@/constants/youtubeVideo';
import YouTubeEmbed from '@/components/codehooks/YouTubeEmbed';
import {
  parseCodeHookOptionsJSON,
  parseYouTubeLatestOptions,
  playableYouTubeVideos,
  selectYouTubeLatestVideos,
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
const COLUMNS = 3;
// A card in the sideways row; never narrower than the smallest player YouTube
// allows (200 pixels).
const ROW_CARD_WIDTH = 320;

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

// The newest imported videos, newest first. It follows the imported videos, so
// a video that is imported later, by hand or automatically, appears by itself.
export default function YouTubeLatest({
  resources = [],
  paneId = '',
  options,
}: Props) {
  const settings = parseYouTubeLatestOptions(
    parseCodeHookOptionsJSON(options?.params?.options)
  );
  const videos = selectYouTubeLatestVideos(
    playableYouTubeVideos(resources),
    settings
  );

  if (videos.length === 0) return null;

  const columnShare = `calc((100% - ${(COLUMNS - 1) * GAP}px) / ${COLUMNS})`;
  const listStyle: CSSProperties =
    settings.layout === 'row'
      ? {
          display: 'flex',
          gap: `${GAP}px`,
          alignItems: 'flex-start',
          overflowX: 'auto',
          paddingBottom: '12px',
        }
      : {
          display: 'grid',
          gap: `${GAP}px`,
          gridTemplateColumns: `repeat(auto-fill, minmax(max(200px, ${columnShare}), 1fr))`,
          alignItems: 'start',
        };
  // An upright Short takes a narrower card in the row, so the row keeps one height.
  const cardStyle = (isShort: boolean): CSSProperties =>
    settings.layout === 'row'
      ? {
          flex: `0 0 ${isShort ? 200 : ROW_CARD_WIDTH}px`,
          width: `${isShort ? 200 : ROW_CARD_WIDTH}px`,
          maxWidth: '85%',
          minWidth: 0,
        }
      : { minWidth: 0 };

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
      <div style={listStyle}>
        {videos.map((video) => (
          <div key={video.id} style={cardStyle(video.isShort)}>
            <YouTubeEmbed video={video} paneId={paneId} />
            <h3 style={titleStyle}>{video.title}</h3>
            <p style={metaStyle}>
              {formatYouTubeDate(video.publishedAt)}
              {video.durationSeconds > 0 &&
                ` · ${formatVideoLength(video.durationSeconds)}`}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
