import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atom } from 'nanostores';
import { SPAN_TYPES } from '@/constants/spanTypes';
import { debounce } from '@/utils/helpers';
import { useUnsavedGuard } from '@/hooks/useUnsavedGuard';
import {
  transcriptHelpers,
  TRANSCRIPT_MAX_CHUNKS_PER_READ,
  type ResolvedMoment,
  type ResolvedMomentSpan,
  type Transcript,
  type TranscriptEditsData,
  type TranscriptWord,
  type WordRange,
} from '@/utils/api/transcriptHelpers';
import type { BunnyPlayerControls } from '@/hooks/useBunnyPlayer';
import TranscriptView, {
  type ScrollRequest,
  type TranscriptTool,
} from './TranscriptView';
import TranscriptToolbar, { type SearchResultGroup } from './TranscriptToolbar';
import MomentList from './MomentList';
import TranscriptPlayer from './TranscriptPlayer';
import {
  addSpanOp,
  applyEditOp,
  boundRangeFor,
  createSerialQueue,
  displayText,
  editsStorageKey,
  freeRangeAround,
  momentAtWord,
  moveBoundOp,
  moveMomentOrder,
  normalizeForSearch,
  parseStoredEditOps,
  parseTimecode,
  removeSpanOp,
  renameOp,
  runMomentUpdate,
  searchTranscript,
  segmentIndexForWord,
  serializeStoredEditOps,
  wordIndexAtMs,
  type EditOp,
  type MomentOp,
} from './transcriptUtils';

interface TranscriptWorkspaceProps {
  // The bunny-video resource whose transcript is opened.
  resourceId: string;
  // A moment to open on: it is made the active moment and brought into view
  // once its words are loaded. A moment the transcript no longer has is
  // ignored.
  initialMomentId?: string;
  onClose?: () => void;
}

// What the next click on a word completes.
type Pick =
  | { kind: 'new'; startWord: number | null }
  | { kind: 'bound'; momentId: string; bound: 'start' | 'stop' }
  | { kind: 'select'; startWord: number }
  | { kind: 'exclude'; startWord: number | null };

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

// How long after the last correction it is saved.
const EDITS_SAVE_DELAY_MS = 500;
// Two clicks on one word within this time select its sentence.
const DOUBLE_CLICK_MS = 300;
const SEARCH_MIN_LENGTH = 2;
const SNIPPET_WORDS_BEFORE = 4;
const SNIPPET_WORDS_AFTER = 8;

// Keeps a callback's identity stable while it always runs the latest version,
// so the transcript's paragraphs don't re-render for a new function.
function useStableCallback<T extends (...args: any[]) => void>(callback: T): T {
  const ref = useRef(callback);
  ref.current = callback;
  return useCallback(((...args: any[]) => ref.current(...args)) as T, []);
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

// The unsaved corrections of a transcript, kept in sessionStorage so a reload
// in the same tab does not lose them. A failed read or write (storage full or
// turned off) is ignored: the corrections then just don't survive a reload.
function readStoredOps(transcriptId: string): EditOp[] {
  try {
    return parseStoredEditOps(
      window.sessionStorage.getItem(editsStorageKey(transcriptId)),
      transcriptId
    );
  } catch {
    return [];
  }
}

function writeStoredOps(transcriptId: string, ops: EditOp[]): void {
  try {
    if (ops.length === 0) {
      window.sessionStorage.removeItem(editsStorageKey(transcriptId));
    } else {
      window.sessionStorage.setItem(
        editsStorageKey(transcriptId),
        serializeStoredEditOps(transcriptId, ops)
      );
    }
  } catch {
    // Ignored on purpose.
  }
}

// The transcript workspace of one video: mark moments, make selections inside
// them, correct words, and search or jump by time.
export default function TranscriptWorkspace({
  resourceId,
  initialMomentId,
  onClose,
}: TranscriptWorkspaceProps) {
  const [title, setTitle] = useState('');
  const [video, setVideo] = useState<{ guid: string; libraryId: string }>({
    guid: '',
    libraryId: '',
  });
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [words, setWords] = useState<TranscriptWord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [edits, setEdits] = useState<TranscriptEditsData>({
    wordOverrides: {},
    excluded: [],
  });
  const [saveState, setSaveState] = useState<SaveState>('idle');
  // How many corrections left unsaved by a reload were applied again.
  const [reappliedCount, setReappliedCount] = useState(0);
  const editsRef = useRef(edits);
  const versionRef = useRef(0);
  const unsavedOpsRef = useRef<EditOp[]>([]);
  const savingRef = useRef(false);

  // Every moment as the server last confirmed it, in position order. The ref
  // is what queued writes are built from; the state is what is shown.
  const [moments, setMomentsState] = useState<ResolvedMoment[]>([]);
  const momentsRef = useRef<ResolvedMoment[]>([]);
  const setMoments = (next: ResolvedMoment[]) => {
    momentsRef.current = next;
    setMomentsState(next);
  };
  const [activeMomentId, setActiveMomentId] = useState<string | null>(null);
  // Moment writes queued or running. They run one at a time.
  const [queueLength, setQueueLength] = useState(0);
  const momentQueue = useMemo(() => createSerialQueue(setQueueLength), []);
  const busy = queueLength > 0;
  const [actionError, setActionError] = useState<string | null>(null);

  const [tool, setTool] = useState<TranscriptTool>('moments');
  const [spanType, setSpanType] = useState<string | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const [editingWord, setEditingWord] = useState<number | null>(null);

  const [query, setQuery] = useState('');
  const [focusWord, setFocusWord] = useState<number | null>(null);
  const [scrollRequest, setScrollRequest] = useState<ScrollRequest | null>(
    null
  );

  const [listening, setListening] = useState(false);
  const [follow, setFollow] = useState(true);
  const [showMoments, setShowMoments] = useState(false);

  const playerRef = useRef<BunnyPlayerControls | null>(null);
  const [playerReady, setPlayerReady] = useState(false);
  // The index of the word being spoken, or -1. A store, so playback re-renders
  // only what subscribes to it.
  const currentWord = useMemo(() => atom<number>(-1), []);
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const lastClickRef = useRef<{ index: number; at: number }>({
    index: -1,
    at: 0,
  });

  const transcriptId = transcript?.id || '';
  const spanTypeIds = useMemo(() => SPAN_TYPES.map((type) => type.id), []);

  // The workspace covers the page, so the page behind it must not scroll:
  // only the transcript does.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Load the video, its transcript and moments, then the words chunk by
  // chunk, showing each batch as it arrives.
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const resource = await transcriptHelpers.getVideoResource(resourceId);
        const payload = resource.optionsPayload || {};
        const loadedTranscriptId =
          typeof payload.transcriptId === 'string' ? payload.transcriptId : '';
        if (!loadedTranscriptId) {
          throw new Error('This video has no transcript yet.');
        }
        if (cancelled) return;
        setTitle(resource.title || '');
        setVideo({
          guid: typeof payload.guid === 'string' ? payload.guid : '',
          libraryId:
            typeof payload.libraryId === 'string' ? payload.libraryId : '',
        });

        const [loadedTranscript, loadedMoments] = await Promise.all([
          transcriptHelpers.getTranscript(loadedTranscriptId),
          transcriptHelpers.getMoments(loadedTranscriptId),
        ]);
        if (cancelled) return;
        // Corrections a reload left unsaved are applied again over the loaded
        // ones, and saved once the transcript is set (the effect below).
        const storedOps = readStoredOps(loadedTranscriptId);
        const loadedEdits = storedOps.reduce(
          applyEditOp,
          loadedTranscript.edits.data
        );
        unsavedOpsRef.current = storedOps;
        setReappliedCount(storedOps.length);
        editsRef.current = loadedEdits;
        versionRef.current = loadedTranscript.edits.version;
        setEdits(loadedEdits);
        setTranscript(loadedTranscript);
        setMoments(loadedMoments);

        let loaded: TranscriptWord[] = [];
        for (
          let fromChunk = 0;
          fromChunk < loadedTranscript.chunkCount;
          fromChunk += TRANSCRIPT_MAX_CHUNKS_PER_READ
        ) {
          const toChunk = Math.min(
            fromChunk + TRANSCRIPT_MAX_CHUNKS_PER_READ,
            loadedTranscript.chunkCount
          );
          const chunks = await transcriptHelpers.getWords(
            loadedTranscriptId,
            fromChunk,
            toChunk - 1
          );
          if (cancelled) return;
          loaded = [
            ...loaded,
            ...[...chunks]
              .sort((a, b) => a.chunkIndex - b.chunkIndex)
              .flatMap((chunk) => chunk.words),
          ];
          setWords(loaded);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(errorMessage(error, 'Failed to load the transcript.'));
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [resourceId]);

  // --- Corrections -------------------------------------------------------

  // Saves the corrections. On a conflict another tab saved first: take the
  // server's edits, replay this tab's unsaved changes over them, and save
  // again with the server's version.
  const flushEdits = useStableCallback(async () => {
    if (savingRef.current || !transcriptId) return;
    if (unsavedOpsRef.current.length === 0) return;

    savingRef.current = true;
    setSaveState('saving');
    try {
      while (unsavedOpsRef.current.length > 0) {
        const sentOps = unsavedOpsRef.current.length;
        const result = await transcriptHelpers.saveEdits(
          transcriptId,
          editsRef.current,
          versionRef.current
        );
        if (result.conflict) {
          const replayed = unsavedOpsRef.current.reduce(
            applyEditOp,
            result.edits.data
          );
          editsRef.current = replayed;
          versionRef.current = result.edits.version;
          setEdits(replayed);
          continue;
        }
        versionRef.current = result.version;
        unsavedOpsRef.current = unsavedOpsRef.current.slice(sentOps);
        writeStoredOps(transcriptId, unsavedOpsRef.current);
      }
      setSaveState('saved');
    } catch (error) {
      console.error('Failed to save transcript corrections', error);
      setSaveState('error');
    } finally {
      savingRef.current = false;
    }
  });

  const scheduleFlush = useMemo(
    () => debounce(() => void flushEdits(), EDITS_SAVE_DELAY_MS),
    [flushEdits]
  );

  const applyEdit = (op: EditOp) => {
    unsavedOpsRef.current = [...unsavedOpsRef.current, op];
    writeStoredOps(transcriptId, unsavedOpsRef.current);
    setReappliedCount(0);
    const next = applyEditOp(editsRef.current, op);
    editsRef.current = next;
    setEdits(next);
    scheduleFlush();
  };

  // Leaving the workspace saves what the delay was still holding.
  useEffect(() => {
    return () => {
      void flushEdits();
    };
  }, [flushEdits]);

  // Corrections applied again after a reload are saved as soon as the
  // transcript is known.
  useEffect(() => {
    if (transcriptId && unsavedOpsRef.current.length > 0) void flushEdits();
  }, [transcriptId, flushEdits]);

  // Reload, tab close, Back and links ask while corrections or moment writes
  // are not yet saved.
  useUnsavedGuard(
    () =>
      unsavedOpsRef.current.length > 0 ||
      savingRef.current ||
      momentQueue.length() > 0
  );

  const handleClose = () => {
    if (
      unsavedOpsRef.current.length > 0 &&
      saveState === 'error' &&
      !window.confirm(
        'Your corrections are not saved. Close the transcript anyway?'
      )
    ) {
      return;
    }
    onClose?.();
  };

  const handleCommitOverride = useStableCallback(
    (wordIndex: number, text: string) => {
      const trimmed = text.trim();
      if (trimmed === '') {
        setActionError(
          "A word can't be left empty. To leave it out, use Exclude words."
        );
        return;
      }
      setActionError(null);
      const original = words[wordIndex][0];
      const hasOverride = edits.wordOverrides[String(wordIndex)] !== undefined;
      if (trimmed === original) {
        if (hasOverride) applyEdit({ op: 'clearOverride', index: wordIndex });
      } else if (trimmed !== edits.wordOverrides[String(wordIndex)]) {
        applyEdit({ op: 'setOverride', index: wordIndex, text: trimmed });
      }
      setEditingWord(null);
    }
  );

  const handleClearOverride = useStableCallback((wordIndex: number) => {
    applyEdit({ op: 'clearOverride', index: wordIndex });
    setEditingWord(null);
  });

  const handleRemoveExclusion = useStableCallback((range: WordRange) => {
    applyEdit({ op: 'removeExclusion', range });
  });

  const handleCancelEdit = useStableCallback(() => {
    setEditingWord(null);
  });

  // --- Moments -----------------------------------------------------------

  // Queues one write to the moments. Writes run one at a time, each built
  // from what the server last confirmed, and a failure shows its message.
  const enqueueMomentWrite = (run: () => Promise<void>) => {
    momentQueue.enqueue(async () => {
      try {
        await run();
      } catch (error) {
        setActionError(errorMessage(error, 'The change could not be saved.'));
      }
    });
  };

  const storeMoment = (updated: ResolvedMoment) => {
    setMoments(
      momentsRef.current.map((moment) =>
        moment.id === updated.id ? updated : moment
      )
    );
  };

  // After another tab deleted a moment: show the moments as they are now.
  const reloadDeletedElsewhere = async () => {
    setActionError('This moment was deleted elsewhere.');
    const reloaded = await transcriptHelpers.getMoments(transcriptId);
    setMoments(reloaded);
    setActiveMomentId((current) =>
      current !== null && reloaded.some((moment) => moment.id === current)
        ? current
        : null
    );
  };

  // Queues one change to a moment as an operation, not as a finished body:
  // when it runs, and again after a version conflict, it is built from the
  // moment as it is then.
  const queueMomentUpdate = (momentId: string, op: MomentOp) =>
    enqueueMomentWrite(async () => {
      const outcome = await runMomentUpdate({
        momentId,
        op,
        getMoment: (id) =>
          momentsRef.current.find((moment) => moment.id === id),
        storeMoment,
        update: transcriptHelpers.updateMoment,
      });
      if (outcome.kind === 'refused') {
        setActionError(outcome.message);
      } else if (outcome.kind === 'conflict') {
        setActionError(
          'This moment keeps changing elsewhere. Your change was not saved.'
        );
      } else if (outcome.kind === 'gone') {
        await reloadDeletedElsewhere();
      }
    });

  const createMoment = (range: WordRange) =>
    enqueueMomentWrite(async () => {
      const created = await transcriptHelpers.createMoment(transcriptId, {
        label: '',
        startWord: range.startWord,
        endWord: range.endWord,
        spans: [],
      });
      setMoments([...momentsRef.current, created]);
      setActiveMomentId(created.id);
    });

  const handleRemoveSpan = useStableCallback(
    (momentId: string, span: ResolvedMomentSpan) => {
      queueMomentUpdate(momentId, removeSpanOp(span));
    }
  );

  const handleRename = (momentId: string, label: string) => {
    setActionError(null);
    queueMomentUpdate(momentId, renameOp(label));
  };

  const handleMove = (momentId: string, direction: 'up' | 'down') => {
    setActionError(null);
    enqueueMomentWrite(async () => {
      const current = momentsRef.current;
      const order = moveMomentOrder(
        current.map((moment) => moment.id),
        momentId,
        direction
      );
      if (!order) return;
      await transcriptHelpers.reorderMoments(transcriptId, order);
      const byId = new Map(current.map((moment) => [moment.id, moment]));
      setMoments(
        order.flatMap((id, position) => {
          const moment = byId.get(id);
          return moment ? [{ ...moment, position: position + 1 }] : [];
        })
      );
    });
  };

  const handleDelete = (momentId: string) => {
    const moment = moments.find((candidate) => candidate.id === momentId);
    if (!moment) return;
    const confirmed = window.confirm(
      `Are you sure you want to delete "${moment.label}"? Its selections are deleted with it. This action cannot be undone.`
    );
    if (!confirmed) return;

    setActionError(null);
    enqueueMomentWrite(async () => {
      try {
        await transcriptHelpers.deleteMoment(momentId);
      } catch (error) {
        if ((error as { status?: number } | null)?.status === 404) {
          await reloadDeletedElsewhere();
          return;
        }
        throw error;
      }
      setMoments(
        momentsRef.current.filter((candidate) => candidate.id !== momentId)
      );
      setActiveMomentId((current) => (current === momentId ? null : current));
    });
  };

  // --- Moving around -----------------------------------------------------

  const jumpToWord = (wordIndex: number) => {
    if (wordIndex < 0 || wordIndex >= words.length) return;
    setFocusWord(wordIndex);
    setScrollRequest({ wordIndex, nonce: Date.now() });
  };

  // Opened on a moment (from a page's section in the editor): once, when the
  // moment's first word has loaded, it becomes the active moment and comes
  // into view.
  const initialMomentDone = useRef(false);
  useEffect(() => {
    if (!initialMomentId || initialMomentDone.current) return;
    const moment = moments.find(
      (candidate) => candidate.id === initialMomentId
    );
    if (!moment || words.length <= moment.startWord) return;
    initialMomentDone.current = true;
    setShowMoments(true);
    setActiveMomentId(moment.id);
    jumpToWord(moment.startWord);
  }, [initialMomentId, moments, words.length]);

  // Plays from a word, when the video is showing.
  const playFromWord = (wordIndex: number) => {
    const player = playerRef.current;
    if (!player || !words[wordIndex]) return;
    player.seek(words[wordIndex][1] / 1000);
    player.play();
  };

  const handleActivateMoment = useStableCallback((momentId: string) => {
    const moment = moments.find((candidate) => candidate.id === momentId);
    if (!moment) return;
    setActiveMomentId(momentId);
    setTool('moments');
    setPick(null);
    setShowMoments(false);
    jumpToWord(moment.startWord);
  });

  const handleSeekTimecode = (text: string): boolean => {
    const ms = parseTimecode(text);
    if (ms === null || words.length === 0) return false;
    const wordIndex = wordIndexAtMs(words, ms);
    jumpToWord(wordIndex);
    playFromWord(wordIndex);
    return true;
  };

  const handleResultClick = (wordIndex: number) => {
    jumpToWord(wordIndex);
    playFromWord(wordIndex);
  };

  // --- Search ------------------------------------------------------------

  const normalizedWords = useMemo(
    () =>
      words.map((word, index) =>
        normalizeForSearch(
          edits.wordOverrides[String(index)] !== undefined
            ? edits.wordOverrides[String(index)]
            : word[0]
        )
      ),
    [words, edits.wordOverrides]
  );

  const hits = useMemo(
    () =>
      query.trim().length >= SEARCH_MIN_LENGTH
        ? searchTranscript(normalizedWords, query)
        : [],
    [normalizedWords, query]
  );

  const hitWords = useMemo(() => {
    const covered = new Set<number>();
    hits.forEach((hit) => {
      for (let offset = 0; offset < hit.length; offset++) {
        covered.add(hit.wordIndex + offset);
      }
    });
    return covered;
  }, [hits]);

  const searchResults = useMemo<SearchResultGroup[]>(() => {
    if (!transcript) return [];
    const groups = new Map<number, SearchResultGroup>();
    hits.forEach((hit) => {
      const paragraphIndex = segmentIndexForWord(
        transcript.paragraphs,
        hit.wordIndex
      );
      const paragraphStartMs =
        paragraphIndex >= 0
          ? transcript.paragraphs[paragraphIndex][2]
          : words[hit.wordIndex][1];
      const from = Math.max(0, hit.wordIndex - SNIPPET_WORDS_BEFORE);
      const to = Math.min(
        words.length - 1,
        hit.wordIndex + hit.length - 1 + SNIPPET_WORDS_AFTER
      );
      const snippet: string[] = [];
      for (let index = from; index <= to; index++) {
        snippet.push(displayText(words, edits, index));
      }
      const group = groups.get(paragraphStartMs) || {
        paragraphStartMs,
        hits: [],
      };
      group.hits.push({
        wordIndex: hit.wordIndex,
        startMs: words[hit.wordIndex][1],
        snippet: `${from > 0 ? '… ' : ''}${snippet.join(' ')}${to < words.length - 1 ? ' …' : ''}`,
      });
      groups.set(paragraphStartMs, group);
    });
    return [...groups.values()];
  }, [hits, transcript, words, edits]);

  // --- Clicking words ----------------------------------------------------

  const activeMoment =
    moments.find((moment) => moment.id === activeMomentId) || null;

  const handleWordClick = useStableCallback((wordIndex: number) => {
    const now = Date.now();
    const isDoubleClick =
      lastClickRef.current.index === wordIndex &&
      now - lastClickRef.current.at <= DOUBLE_CLICK_MS;
    lastClickRef.current = { index: wordIndex, at: now };
    setActionError(null);

    if (tool === 'correct') {
      if (pick && pick.kind === 'exclude') {
        if (pick.startWord === null) {
          setPick({ kind: 'exclude', startWord: wordIndex });
        } else if (!isDoubleClick) {
          applyEdit({
            op: 'addExclusion',
            range: {
              startWord: Math.min(pick.startWord, wordIndex),
              endWord: Math.max(pick.startWord, wordIndex),
            },
          });
          setPick(null);
        }
        return;
      }
      setEditingWord(wordIndex);
      playFromWord(wordIndex);
      return;
    }

    if (pick && pick.kind === 'new') {
      if (pick.startWord === null) {
        setPick({ kind: 'new', startWord: wordIndex });
      } else if (!isDoubleClick) {
        // A double click on the first word is not a one-word moment.
        const range = {
          startWord: Math.min(pick.startWord, wordIndex),
          endWord: Math.max(pick.startWord, wordIndex),
        };
        setPick(null);
        createMoment(range);
      }
      return;
    }

    if (pick && pick.kind === 'bound') {
      setPick(null);
      queueMomentUpdate(pick.momentId, moveBoundOp(pick.bound, wordIndex));
      return;
    }

    const clicked = momentAtWord(moments, wordIndex);
    if (clicked && clicked.id !== activeMomentId) {
      setActiveMomentId(clicked.id);
      setPick(null);
      playFromWord(wordIndex);
      return;
    }

    if (activeMoment && clicked && spanType) {
      if (isDoubleClick && transcript) {
        // The second click of a double click: take the whole sentence, kept
        // inside the moment.
        const sentenceIndex = segmentIndexForWord(
          transcript.sentences,
          wordIndex
        );
        setPick(null);
        if (sentenceIndex < 0) return;
        const sentence = transcript.sentences[sentenceIndex];
        queueMomentUpdate(
          activeMoment.id,
          addSpanOp(spanType, {
            startWord: Math.max(sentence[0], activeMoment.startWord),
            endWord: Math.min(sentence[1], activeMoment.endWord),
          })
        );
        return;
      }
      if (pick && pick.kind === 'select') {
        const range = {
          startWord: Math.min(pick.startWord, wordIndex),
          endWord: Math.max(pick.startWord, wordIndex),
        };
        setPick(null);
        queueMomentUpdate(activeMoment.id, addSpanOp(spanType, range));
      } else {
        setPick({ kind: 'select', startWord: wordIndex });
      }
      return;
    }

    playFromWord(wordIndex);
  });

  const handleMoveBound = useStableCallback(
    (momentId: string, bound: 'start' | 'stop') => {
      setActionError(null);
      setPick({ kind: 'bound', momentId, bound });
    }
  );

  // While a pick is in progress, the only words that can be clicked.
  const allowed = useMemo<WordRange | null>(() => {
    if (!pick) return null;
    if (pick.kind === 'new') {
      return pick.startWord === null
        ? null
        : freeRangeAround(moments, pick.startWord, words.length);
    }
    if (pick.kind === 'bound') {
      const moment = moments.find(
        (candidate) => candidate.id === pick.momentId
      );
      return moment
        ? boundRangeFor(moments, moment, pick.bound, words.length)
        : null;
    }
    if (pick.kind === 'select' && activeMoment) {
      return {
        startWord: activeMoment.startWord,
        endWord: activeMoment.endWord,
      };
    }
    return null;
  }, [pick, moments, words.length, activeMoment]);

  const pickHint = ((): string | null => {
    if (!pick) return null;
    switch (pick.kind) {
      case 'new':
        return pick.startWord === null
          ? 'Click the word where the moment starts'
          : 'Now click the word where it stops';
      case 'bound':
        return pick.bound === 'start'
          ? 'Click the new first word of the moment'
          : 'Click the new last word of the moment';
      case 'select':
        return 'Now click the last word of the selection';
      case 'exclude':
        return pick.startWord === null
          ? 'Click the first word to leave out'
          : 'Now click the last word to leave out';
    }
  })();

  const pickStart =
    pick && pick.kind !== 'bound' && pick.startWord !== null
      ? pick.startWord
      : null;

  const handleUsePlayhead = () => {
    const wordIndex = currentWord.get();
    if (wordIndex < 0) return;
    if (
      allowed &&
      (wordIndex < allowed.startWord || wordIndex > allowed.endWord)
    ) {
      setActionError('The word being spoken is outside what can be picked.');
      return;
    }
    if (
      pick &&
      pick.kind === 'new' &&
      pick.startWord === null &&
      momentAtWord(moments, wordIndex)
    ) {
      setActionError('The word being spoken is already inside a moment.');
      return;
    }
    // Never a double click.
    lastClickRef.current = { index: -1, at: 0 };
    handleWordClick(wordIndex);
  };

  const handleToolChange = (next: TranscriptTool) => {
    setTool(next);
    setPick(null);
    setEditingWord(null);
    setActionError(null);
  };

  // --- Listening ---------------------------------------------------------

  const handlePlayerControls = useStableCallback(
    (controls: BunnyPlayerControls | null) => {
      playerRef.current = controls;
      setPlayerReady(controls !== null);
      if (!controls) currentWord.set(-1);
    }
  );

  // Each time the player reports its position, find the word being spoken.
  // The search is binary, and the store only changes when the word does.
  useEffect(() => {
    const controls = playerRef.current;
    if (!playerReady || !controls) return;
    return controls.timeMs.listen((ms) => {
      const wordIndex = wordIndexAtMs(wordsRef.current, ms);
      if (wordIndex !== currentWord.get()) currentWord.set(wordIndex);
    });
  }, [playerReady, currentWord]);

  const handleUserScroll = useStableCallback(() => {
    // Scrolling by hand stops the transcript following playback, until Follow
    // is turned back on.
    if (listening && follow) setFollow(false);
  });

  // --- Render ------------------------------------------------------------

  const momentsByWord = useMemo(
    () => [...moments].sort((a, b) => a.startWord - b.startWord),
    [moments]
  );

  const spanCounts: Record<string, number> = {};
  (activeMoment?.spans || []).forEach((span) => {
    spanCounts[span.type] = (spanCounts[span.type] || 0) + 1;
  });

  const saveStateLabel =
    saveState === 'saving'
      ? 'Saving corrections...'
      : saveState === 'saved'
        ? 'Corrections saved'
        : saveState === 'error'
          ? 'Corrections not saved. They are tried again with your next change.'
          : '';
  const reappliedLabel =
    reappliedCount === 0
      ? ''
      : reappliedCount === 1
        ? 'Re-applied 1 correction that was not saved.'
        : `Re-applied ${reappliedCount} corrections that were not saved.`;
  const saveLabel = [reappliedLabel, saveStateLabel]
    .filter((label) => label !== '')
    .join(' ');

  if (loadError) {
    return (
      <div className="fixed inset-0 z-105 flex flex-col items-center justify-center gap-4 bg-white p-6">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {loadError}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-white px-4 py-2 text-sm font-bold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
          >
            Close
          </button>
        )}
      </div>
    );
  }

  const wordsLoading = !transcript || words.length < transcript.wordCount;

  return (
    <div className="fixed inset-0 z-105 flex flex-col bg-white">
      <TranscriptToolbar
        title={title}
        saveLabel={saveLabel}
        tool={tool}
        onToolChange={handleToolChange}
        query={query}
        onQueryChange={setQuery}
        results={searchResults}
        resultCount={hits.length}
        onResultClick={handleResultClick}
        onSeekTimecode={handleSeekTimecode}
        listening={listening}
        onListeningChange={(next) => {
          setListening(next);
          if (next) setFollow(true);
        }}
        follow={follow}
        onFollowChange={setFollow}
        pickHint={pickHint}
        canUsePlayhead={playerReady && pick !== null}
        onUsePlayhead={handleUsePlayhead}
        onCancelPick={() => setPick(null)}
        onNewMoment={() => {
          setActionError(null);
          setPick({ kind: 'new', startWord: null });
        }}
        activeMomentLabel={activeMoment ? activeMoment.label : null}
        spanTypeIds={spanTypeIds}
        spanCounts={spanCounts}
        spanType={spanType}
        onSpanTypeChange={(next) => {
          setSpanType(next);
          setPick(null);
        }}
        onExclude={() => {
          setEditingWord(null);
          setPick({ kind: 'exclude', startWord: null });
        }}
        momentCount={moments.length}
        onShowMoments={() => setShowMoments(true)}
        onClose={onClose ? handleClose : undefined}
      />

      {actionError && (
        <div
          role="alert"
          className="flex-shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 md:px-6"
        >
          {actionError}
        </div>
      )}

      {/* Narrow: the player strip, then the transcript; the moments list
          opens over them. Wide (xl): the transcript beside a column holding
          the player and the moments list. */}
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row-reverse">
        <div className="flex flex-shrink-0 flex-col xl:min-h-0 xl:w-96 xl:border-l xl:border-gray-200">
          {listening && video.guid && video.libraryId && (
            <div className="flex-shrink-0 border-b border-gray-200 bg-gray-900">
              <TranscriptPlayer
                libraryId={video.libraryId}
                guid={video.guid}
                title={title}
                onControls={handlePlayerControls}
              />
            </div>
          )}

          <aside
            className={`min-h-0 bg-white xl:static xl:block xl:flex-1 ${
              showMoments ? 'fixed inset-0 z-10' : 'hidden'
            }`}
          >
            <MomentList
              moments={moments}
              activeMomentId={activeMomentId}
              spanTypeIds={spanTypeIds}
              busy={busy}
              onActivate={handleActivateMoment}
              onRename={handleRename}
              onMove={handleMove}
              onDelete={handleDelete}
              onHide={() => setShowMoments(false)}
            />
          </aside>
        </div>

        <div className="relative min-h-0 flex-1">
          {transcript && (
            <TranscriptView
              words={words}
              paragraphs={transcript.paragraphs}
              edits={edits}
              moments={momentsByWord}
              activeMomentId={activeMomentId}
              tool={tool}
              spanType={spanType}
              hitWords={hitWords}
              focusWord={focusWord}
              pickStart={pickStart}
              allowed={allowed}
              blockMoments={
                pick !== null && pick.kind === 'new' && pick.startWord === null
              }
              editingWord={editingWord}
              currentWord={currentWord}
              follow={listening && follow}
              scrollRequest={scrollRequest}
              onUserScroll={handleUserScroll}
              onWordClick={handleWordClick}
              onActivateMoment={handleActivateMoment}
              onMoveBound={handleMoveBound}
              onRemoveSpan={handleRemoveSpan}
              onRemoveExclusion={handleRemoveExclusion}
              onCommitOverride={handleCommitOverride}
              onClearOverride={handleClearOverride}
              onCancelEdit={handleCancelEdit}
            />
          )}
          {wordsLoading && (
            <div className="pointer-events-none absolute bottom-4 left-4 flex items-center gap-2 rounded-md bg-white px-3 py-2 text-sm text-gray-600 shadow ring-1 ring-black ring-opacity-5">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-gray-300 border-t-cyan-600" />
              Loading the transcript...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
