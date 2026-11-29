import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { atom } from 'nanostores';
import { SPAN_TYPES } from '@/constants/spanTypes';
import { debounce } from '@/utils/helpers';
import {
  transcriptHelpers,
  TRANSCRIPT_MAX_CHUNKS_PER_READ,
  type MomentInput,
  type MomentSpan,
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
  applyEditOp,
  boundRangeFor,
  displayText,
  freeRangeAround,
  momentAtWord,
  normalizeForSearch,
  parseTimecode,
  searchTranscript,
  segmentIndexForWord,
  wordIndexAtMs,
  type EditOp,
} from './transcriptUtils';

interface TranscriptWorkspaceProps {
  // The bunny-video resource whose transcript is opened.
  resourceId: string;
  // 'edit' is the full workspace. 'select' also lets the caller's user tick
  // the moments to use.
  mode: 'edit' | 'select';
  // Select mode: the selection types a moment may carry and must carry. The
  // backend applies them; the workspace shows what it answers.
  allowedSpanTypes?: string[];
  requiredSpanTypes?: string[];
  // Select mode: called with the ticked moments, in position order.
  onSelect?: (moments: ResolvedMoment[]) => void;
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

function toInput(moment: ResolvedMoment, spans: MomentSpan[]): MomentInput {
  return {
    label: moment.label,
    startWord: moment.startWord,
    endWord: moment.endWord,
    spans: spans.map((span) => ({
      type: span.type,
      startWord: span.startWord,
      endWord: span.endWord,
    })),
  };
}

// The transcript workspace of one video: mark moments, make selections inside
// them, correct words, and search or jump by time.
export default function TranscriptWorkspace({
  resourceId,
  mode,
  allowedSpanTypes,
  requiredSpanTypes,
  onSelect,
  onClose,
}: TranscriptWorkspaceProps) {
  const selecting = mode === 'select';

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
  const editsRef = useRef(edits);
  const versionRef = useRef(0);
  const unsavedOpsRef = useRef<EditOp[]>([]);
  const savingRef = useRef(false);

  // Every moment as stored, in position order. Writes are built from these.
  const [moments, setMoments] = useState<ResolvedMoment[]>([]);
  // Select mode: the same moments as the backend resolves them for the
  // caller's allowed and required selection types.
  const [selectable, setSelectable] = useState<ResolvedMoment[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeMomentId, setActiveMomentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
  // Keyed by content, so a caller passing a new array each render changes
  // nothing.
  const allowedKey = (allowedSpanTypes || []).join(',');
  const requiredKey = (requiredSpanTypes || []).join(',');
  const spanTypeIds = useMemo(
    () =>
      selecting && allowedKey !== ''
        ? allowedKey.split(',')
        : SPAN_TYPES.map((type) => type.id),
    [selecting, allowedKey]
  );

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
        editsRef.current = loadedTranscript.edits.data;
        versionRef.current = loadedTranscript.edits.version;
        setEdits(loadedTranscript.edits.data);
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

  // Select mode: what the backend makes of the moments for the caller's
  // allowed and required selection types.
  const reloadSelectable = useCallback(async () => {
    if (!selecting || !transcriptId) return;
    try {
      const resolved = await transcriptHelpers.getMoments(
        transcriptId,
        allowedKey === '' ? [] : allowedKey.split(','),
        requiredKey === '' ? [] : requiredKey.split(',')
      );
      setSelectable(resolved);
      // A moment that lost a required selection can't stay ticked.
      setSelectedIds((ids) =>
        ids.filter((id) =>
          resolved.some(
            (moment) => moment.id === id && moment.missingSpanTypes.length === 0
          )
        )
      );
    } catch (error) {
      setActionError(errorMessage(error, 'Failed to load the moments.'));
    }
  }, [selecting, transcriptId, allowedKey, requiredKey]);

  useEffect(() => {
    void reloadSelectable();
  }, [reloadSelectable]);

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

  // Runs one change to the moments and shows its error, if any.
  const runMomentAction = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      await reloadSelectable();
    } catch (error) {
      setActionError(errorMessage(error, 'The change could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const replaceMoment = (updated: ResolvedMoment) => {
    setMoments((current) =>
      current.map((moment) => (moment.id === updated.id ? updated : moment))
    );
  };

  const saveMoment = (moment: ResolvedMoment, input: MomentInput) =>
    runMomentAction(async () => {
      replaceMoment(await transcriptHelpers.updateMoment(moment.id, input));
    });

  const createMoment = (range: WordRange) =>
    runMomentAction(async () => {
      const created = await transcriptHelpers.createMoment(transcriptId, {
        label: '',
        startWord: range.startWord,
        endWord: range.endWord,
        spans: [],
      });
      setMoments((current) => [...current, created]);
      setActiveMomentId(created.id);
    });

  const addSpan = (moment: ResolvedMoment, type: string, range: WordRange) =>
    saveMoment(
      moment,
      toInput(moment, [
        ...moment.spans,
        { type, startWord: range.startWord, endWord: range.endWord },
      ])
    );

  const handleRemoveSpan = useStableCallback(
    (momentId: string, span: ResolvedMomentSpan) => {
      const moment = moments.find((candidate) => candidate.id === momentId);
      if (!moment) return;
      void saveMoment(
        moment,
        toInput(
          moment,
          moment.spans.filter(
            (candidate) =>
              candidate.type !== span.type ||
              candidate.startWord !== span.startWord ||
              candidate.endWord !== span.endWord
          )
        )
      );
    }
  );

  const handleRename = (momentId: string, label: string) => {
    const moment = moments.find((candidate) => candidate.id === momentId);
    if (!moment || moment.label === label) return;
    void saveMoment(moment, { ...toInput(moment, moment.spans), label });
  };

  const handleMove = (momentId: string, direction: 'up' | 'down') => {
    const index = moments.findIndex((moment) => moment.id === momentId);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= moments.length) return;

    const reordered = [...moments];
    [reordered[index], reordered[target]] = [
      reordered[target],
      reordered[index],
    ];
    void runMomentAction(async () => {
      await transcriptHelpers.reorderMoments(
        transcriptId,
        reordered.map((moment) => moment.id)
      );
      setMoments(
        reordered.map((moment, position) => ({
          ...moment,
          position: position + 1,
        }))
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

    void runMomentAction(async () => {
      await transcriptHelpers.deleteMoment(momentId);
      setMoments((current) =>
        current.filter((candidate) => candidate.id !== momentId)
      );
      if (activeMomentId === momentId) setActiveMomentId(null);
    });
  };

  // --- Moving around -----------------------------------------------------

  const jumpToWord = (wordIndex: number) => {
    if (wordIndex < 0 || wordIndex >= words.length) return;
    setFocusWord(wordIndex);
    setScrollRequest({ wordIndex, nonce: Date.now() });
  };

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
        void createMoment(range);
      }
      return;
    }

    if (pick && pick.kind === 'bound') {
      const moment = moments.find(
        (candidate) => candidate.id === pick.momentId
      );
      setPick(null);
      if (!moment) return;
      void saveMoment(moment, {
        ...toInput(moment, moment.spans),
        startWord: pick.bound === 'start' ? wordIndex : moment.startWord,
        endWord: pick.bound === 'stop' ? wordIndex : moment.endWord,
      });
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
        void addSpan(activeMoment, spanType, {
          startWord: Math.max(sentence[0], activeMoment.startWord),
          endWord: Math.min(sentence[1], activeMoment.endWord),
        });
        return;
      }
      if (pick && pick.kind === 'select') {
        const range = {
          startWord: Math.min(pick.startWord, wordIndex),
          endWord: Math.max(pick.startWord, wordIndex),
        };
        setPick(null);
        void addSpan(activeMoment, spanType, range);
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

  // --- Select mode -------------------------------------------------------

  const handleToggleSelected = (momentId: string) => {
    setSelectedIds((ids) =>
      ids.includes(momentId)
        ? ids.filter((id) => id !== momentId)
        : [...ids, momentId]
    );
  };

  const handleUseSelected = () => {
    if (!onSelect) return;
    onSelect(selectable.filter((moment) => selectedIds.includes(moment.id)));
  };

  // --- Render ------------------------------------------------------------

  const momentsByWord = useMemo(
    () => [...moments].sort((a, b) => a.startWord - b.startWord),
    [moments]
  );
  const visibleSpanTypes = selecting ? spanTypeIds : null;

  const spanCounts: Record<string, number> = {};
  (activeMoment?.spans || []).forEach((span) => {
    spanCounts[span.type] = (spanCounts[span.type] || 0) + 1;
  });

  const saveLabel =
    saveState === 'saving'
      ? 'Saving corrections...'
      : saveState === 'saved'
        ? 'Corrections saved'
        : saveState === 'error'
          ? 'Corrections not saved. They are tried again with your next change.'
          : '';

  if (loadError) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-white p-6">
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
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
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
        onClose={onClose}
      />

      {actionError && (
        <div
          role="alert"
          className="flex-shrink-0 border-b border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 md:px-6"
        >
          {actionError}
        </div>
      )}

      <div className="lg:grid-cols-[minmax(0,1fr)_22rem] grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)]">
        {listening && video.guid && video.libraryId && (
          <div className="lg:col-start-2 row-start-1 border-b border-gray-200 bg-gray-900">
            <TranscriptPlayer
              libraryId={video.libraryId}
              guid={video.guid}
              title={title}
              onControls={handlePlayerControls}
            />
          </div>
        )}

        <div className="lg:col-start-1 lg:row-span-2 lg:row-start-1 relative row-start-2 min-h-0">
          {transcript && (
            <TranscriptView
              words={words}
              paragraphs={transcript.paragraphs}
              edits={edits}
              moments={momentsByWord}
              activeMomentId={activeMomentId}
              tool={tool}
              spanType={spanType}
              visibleSpanTypes={visibleSpanTypes}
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

        <aside
          className={`lg:static lg:col-start-2 lg:row-start-2 lg:block min-h-0 border-l border-gray-200 bg-white ${
            showMoments ? 'fixed inset-0 z-10' : 'hidden'
          }`}
        >
          <MomentList
            moments={selecting ? selectable : moments}
            activeMomentId={activeMomentId}
            spanTypeIds={spanTypeIds}
            busy={busy}
            onActivate={handleActivateMoment}
            onRename={handleRename}
            onMove={handleMove}
            onDelete={handleDelete}
            onHide={() => setShowMoments(false)}
            selecting={selecting}
            selectedIds={selectedIds}
            onToggleSelected={handleToggleSelected}
            onUseSelected={handleUseSelected}
          />
        </aside>
      </div>
    </div>
  );
}
