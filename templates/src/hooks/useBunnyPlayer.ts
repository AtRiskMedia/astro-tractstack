import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atom, type WritableAtom } from 'nanostores';
import { hasPlayerJS } from '@/utils/compositor/typeGuards';
import type { BunnyPlayer } from '@/types/tractstack';

export interface BunnyPlayerControls {
  // True once the player accepts commands.
  ready: boolean;
  // True when the player script is not on the page.
  missing: boolean;
  seek: (seconds: number) => void;
  play: () => void;
  pause: () => void;
  // The playback position in ms. It is a store, not React state: the player
  // reports it several times a second, and only what subscribes re-renders.
  timeMs: WritableAtom<number>;
}

// Drives the Bunny player in the iframe with the given element id, through
// the player.js script the layout loads.
export function useBunnyPlayer(iframeId: string): BunnyPlayerControls {
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const playerRef = useRef<BunnyPlayer | null>(null);
  const timeMs = useMemo(() => atom<number>(0), []);

  useEffect(() => {
    if (!hasPlayerJS(window)) {
      setMissing(true);
      return;
    }

    const player = new window.playerjs.Player(iframeId);
    const handleTimeUpdate = (data: { seconds: number }) => {
      timeMs.set(Math.round(data.seconds * 1000));
    };
    const handleReady = () => {
      playerRef.current = player;
      player.on('timeupdate', handleTimeUpdate);
      setReady(true);
    };
    player.on('ready', handleReady);

    return () => {
      // The iframe may already be gone; its listeners went with it.
      try {
        player.off('timeupdate', handleTimeUpdate);
        player.off('ready', handleReady);
      } catch {
        // Nothing left to remove.
      }
      playerRef.current = null;
      setReady(false);
    };
  }, [iframeId, timeMs]);

  const seek = useCallback((seconds: number) => {
    playerRef.current?.setCurrentTime(seconds);
  }, []);
  const play = useCallback(() => {
    playerRef.current?.play();
  }, []);
  const pause = useCallback(() => {
    playerRef.current?.pause();
  }, []);

  return { ready, missing, seek, play, pause, timeMs };
}
