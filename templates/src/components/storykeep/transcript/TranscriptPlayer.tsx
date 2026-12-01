import { useEffect } from 'react';
import {
  useBunnyPlayer,
  type BunnyPlayerControls,
} from '@/hooks/useBunnyPlayer';

const BUNNY_EMBED_BASE_URL = 'https://player.mediadelivery.net/embed/';
const PLAYER_IFRAME_ID = 'transcript-bunny-embed';

interface TranscriptPlayerProps {
  libraryId: string;
  guid: string;
  title: string;
  // Hands the player's controls to the workspace once it is ready, and null
  // when the player goes away.
  onControls: (controls: BunnyPlayerControls | null) => void;
}

// The video, shown only while "Listen" is on.
export default function TranscriptPlayer({
  libraryId,
  guid,
  title,
  onControls,
}: TranscriptPlayerProps) {
  const controls = useBunnyPlayer(PLAYER_IFRAME_ID);
  const { ready, missing } = controls;

  useEffect(() => {
    if (!ready) return;
    onControls(controls);
    return () => {
      onControls(null);
    };
    // The controls are stable once the player is ready.
  }, [ready]);

  if (missing) {
    return (
      <p className="m-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
        Video players are turned off for this site, so the video can't be played
        here. Ask whoever installed the site to turn on Bunny video.
      </p>
    );
  }

  return (
    <iframe
      id={PLAYER_IFRAME_ID}
      src={`${BUNNY_EMBED_BASE_URL}${libraryId}/${guid}?autoplay=false`}
      title={title}
      className="mx-auto aspect-video h-36 max-w-full bg-black xl:h-auto xl:w-full"
      allow="autoplay"
    />
  );
}
