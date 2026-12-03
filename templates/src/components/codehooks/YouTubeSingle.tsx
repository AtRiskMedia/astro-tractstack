import { formatYouTubeDate } from '@/constants/youtubeVideo';
import YouTubeEmbed from '@/components/codehooks/YouTubeEmbed';
import {
  parseCodeHookOptionsJSON,
  parseYouTubeSingleOptions,
  playableYouTubeVideos,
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

export default function YouTubeSingle({
  resources = [],
  paneId = '',
  options,
}: Props) {
  const settings = parseYouTubeSingleOptions(
    parseCodeHookOptionsJSON(options?.params?.options)
  );
  const video = playableYouTubeVideos(resources).find(
    (candidate) => candidate.slug === settings.slug
  );
  if (!video) return null;

  return (
    <section
      style={{
        width: '100%',
        // A Short is upright, so it is not stretched across the page.
        maxWidth: video.isShort ? '24rem' : '72rem',
        margin: '0 auto',
        padding: '2rem 1.5rem',
        boxSizing: 'border-box',
      }}
    >
      <YouTubeEmbed
        video={video}
        paneId={paneId}
        startSeconds={settings.startSeconds ?? undefined}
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
      <p style={{ margin: 0, fontSize: '0.875rem', opacity: 0.7 }}>
        {formatYouTubeDate(video.publishedAt)}
      </p>
      {settings.showDescription && video.description && (
        <p
          style={{
            margin: '16px 0 0',
            lineHeight: 1.6,
            whiteSpace: 'pre-line',
            overflowWrap: 'anywhere',
          }}
        >
          {video.description}
        </p>
      )}
    </section>
  );
}
