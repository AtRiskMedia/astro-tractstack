import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { ReadableAtom } from 'nanostores';
import { SPAN_TYPES, findSpanType } from '@/constants/spanTypes';
import {
  displayText,
  formatTimecode,
  segmentIndexForWord,
} from './transcriptUtils';
import type {
  ResolvedMoment,
  ResolvedMomentSpan,
  TranscriptEditsData,
  TranscriptSegment,
  TranscriptWord,
  WordRange,
} from '@/utils/api/transcriptHelpers';

export type TranscriptTool = 'moments' | 'correct';

// A request to bring a word into view. `nonce` makes a repeat of the same
// word a new request.
export interface ScrollRequest {
  wordIndex: number;
  nonce: number;
}

interface TranscriptViewProps {
  words: TranscriptWord[];
  paragraphs: TranscriptSegment[];
  edits: TranscriptEditsData;
  moments: ResolvedMoment[];
  activeMomentId: string | null;
  tool: TranscriptTool;
  // The selection type being marked, which wins when a word carries several.
  spanType: string | null;
  // The span types shown. Null shows every type.
  visibleSpanTypes: string[] | null;
  // Word indices covered by a search hit.
  hitWords: Set<number>;
  // The word a search result, a timecode or the list last jumped to.
  focusWord: number | null;
  // The first word of a pick in progress (a new moment, a selection, an
  // excluded stretch).
  pickStart: number | null;
  // While a pick is in progress, the only words that can be clicked.
  allowed: WordRange | null;
  // While the start of a new moment is being picked, words inside a moment
  // can't be clicked.
  blockMoments: boolean;
  editingWord: number | null;
  currentWord: ReadableAtom<number>;
  follow: boolean;
  scrollRequest: ScrollRequest | null;
  onUserScroll: () => void;
  onWordClick: (wordIndex: number) => void;
  onActivateMoment: (momentId: string) => void;
  onMoveBound: (momentId: string, bound: 'start' | 'stop') => void;
  onRemoveSpan: (momentId: string, span: ResolvedMomentSpan) => void;
  onRemoveExclusion: (range: WordRange) => void;
  onCommitOverride: (wordIndex: number, text: string) => void;
  onClearOverride: (wordIndex: number) => void;
  onCancelEdit: () => void;
}

// Everything a paragraph needs except the playback position.
type ParagraphContext = Omit<
  TranscriptViewProps,
  'paragraphs' | 'follow' | 'scrollRequest' | 'onUserScroll'
>;

// Subscribes to the current word, but re-renders only when it enters, moves
// inside or leaves first..last. So during playback only the paragraph being
// spoken renders.
function useCurrentWordIn(
  currentWord: ReadableAtom<number>,
  first: number,
  last: number
): number {
  const inRange = (index: number) =>
    index >= first && index <= last ? index : -1;
  const [current, setCurrent] = useState(() => inRange(currentWord.get()));

  useEffect(() => {
    setCurrent(inRange(currentWord.get()));
    return currentWord.listen((index) => {
      setCurrent(inRange(index));
    });
  }, [currentWord, first, last]);

  return current;
}

interface WordEditorProps {
  initialText: string;
  hasOverride: boolean;
  onCommit: (text: string) => void;
  onClear: () => void;
  onCancel: () => void;
}

// Retypes one word in place.
function WordEditor({
  initialText,
  hasOverride,
  onCommit,
  onClear,
  onCancel,
}: WordEditorProps) {
  const [text, setText] = useState(initialText);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      onCommit(text);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  return (
    <span className="mx-1 inline-flex items-center gap-1 align-baseline">
      <input
        type="text"
        value={text}
        autoFocus
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        aria-label="Corrected word"
        style={{ width: `${Math.max(text.length, 4) + 3}ch` }}
        className="rounded border border-cyan-600 px-1 py-0.5 text-base text-gray-900 focus:border-cyan-700 focus:ring-cyan-700"
      />
      <button
        type="button"
        onClick={() => onCommit(text)}
        className="rounded bg-cyan-600 px-2 py-0.5 text-xs font-bold text-white hover:bg-cyan-500"
      >
        Save
      </button>
      {hasOverride && (
        <button
          type="button"
          onClick={onClear}
          title="Go back to the word as transcribed"
          className="rounded bg-white px-2 py-0.5 text-xs font-bold text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
        >
          Restore
        </button>
      )}
      <button
        type="button"
        onClick={onCancel}
        className="rounded bg-white px-2 py-0.5 text-xs font-bold text-gray-700 ring-1 ring-inset ring-gray-300 hover:bg-gray-50"
      >
        Cancel
      </button>
    </span>
  );
}

interface ParagraphProps {
  segment: TranscriptSegment;
  context: ParagraphContext;
}

const Paragraph = memo(function Paragraph({
  segment,
  context,
}: ParagraphProps) {
  const [first, last, startMs] = segment;
  const {
    words,
    edits,
    moments,
    activeMomentId,
    tool,
    spanType,
    visibleSpanTypes,
    hitWords,
    focusWord,
    pickStart,
    allowed,
    blockMoments,
    editingWord,
  } = context;
  const current = useCurrentWordIn(context.currentWord, first, last);

  const momentsHere = moments.filter(
    (moment) => moment.startWord <= last && moment.endWord >= first
  );
  const excludedHere = edits.excluded.filter(
    (range) => range.startWord <= last && range.endWord >= first
  );

  const elements = [];
  for (let index = first; index <= last; index++) {
    const word = words[index];
    if (!word) break;

    const moment = momentsHere.find(
      (candidate) => candidate.startWord <= index && index <= candidate.endWord
    );
    const isActiveMoment = Boolean(moment && moment.id === activeMomentId);
    const spans = moment
      ? moment.spans.filter(
          (span) =>
            span.startWord <= index &&
            index <= span.endWord &&
            (!visibleSpanTypes || visibleSpanTypes.includes(span.type))
        )
      : [];
    const shownSpan =
      spans.find((span) => span.type === spanType) ||
      SPAN_TYPES.map((type) =>
        spans.find((span) => span.type === type.id)
      ).find(Boolean);
    const exclusion = excludedHere.find(
      (range) => range.startWord <= index && index <= range.endWord
    );
    const override = edits.wordOverrides[String(index)];
    const blocked =
      (allowed !== null &&
        (index < allowed.startWord || index > allowed.endWord)) ||
      (blockMoments && Boolean(moment));

    // The moment's opening marker: its name and start time. On the active
    // moment it is followed by the handle that moves the start.
    if (moment && moment.startWord === index) {
      elements.push(
        <span
          key={`open-${moment.id}`}
          className="mr-1 inline-flex items-center gap-1 align-baseline"
        >
          <button
            type="button"
            onClick={() => context.onActivateMoment(moment.id)}
            title="Work on this moment"
            className={`rounded-l-md px-2 py-0.5 text-xs font-bold ${
              isActiveMoment
                ? 'bg-emerald-600 text-white'
                : 'bg-gray-600 text-white hover:bg-gray-500'
            }`}
          >
            {moment.label} · {formatTimecode(moment.startMs)}
          </button>
          {isActiveMoment && tool === 'moments' && (
            <button
              type="button"
              onClick={() => context.onMoveBound(moment.id, 'start')}
              className="rounded bg-white px-1.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600 hover:bg-emerald-50"
            >
              Move start
            </button>
          )}
        </span>
      );
    }

    if (editingWord === index) {
      elements.push(
        <WordEditor
          key={`edit-${index}`}
          initialText={displayText(words, edits, index)}
          hasOverride={override !== undefined}
          onCommit={(text) => context.onCommitOverride(index, text)}
          onClear={() => context.onClearOverride(index)}
          onCancel={context.onCancelEdit}
        />
      );
    } else {
      const classes = ['px-0.5', 'py-0.5'];
      if (current === index) {
        classes.push('bg-cyan-700 text-white');
      } else if (hitWords.has(index)) {
        classes.push('bg-yellow-200 text-gray-900');
      } else if (shownSpan) {
        classes.push(findSpanType(shownSpan.type)?.colourClass || '');
        if (shownSpan.startWord === index) classes.push('rounded-l');
        if (shownSpan.endWord === index) classes.push('rounded-r');
      } else if (moment) {
        classes.push(isActiveMoment ? 'bg-emerald-50' : 'bg-gray-100');
      }
      // The line under a moment's words stays visible under a selection.
      if (moment) {
        classes.push(
          'border-b-2',
          isActiveMoment ? 'border-emerald-500' : 'border-gray-400'
        );
      }
      if (spans.length > 1) classes.push('ring-1 ring-inset ring-gray-500');
      if (exclusion) classes.push('text-gray-400 line-through');
      if (override !== undefined) {
        classes.push('underline decoration-cyan-700 decoration-dotted');
      }
      if (focusWord === index) classes.push('rounded ring-2 ring-cyan-600');
      if (pickStart === index) classes.push('rounded ring-2 ring-emerald-600');
      classes.push(
        blocked
          ? 'cursor-not-allowed opacity-30'
          : 'cursor-pointer hover:outline hover:outline-1 hover:outline-gray-500'
      );

      elements.push(
        <span
          key={index}
          data-word={index}
          onClick={blocked ? undefined : () => context.onWordClick(index)}
          title={
            override !== undefined ? `Transcribed as "${word[0]}"` : undefined
          }
          className={classes.join(' ')}
        >
          {override !== undefined ? override : word[0]}{' '}
        </span>
      );
    }

    // One remove button after the last word of each selection of the active
    // moment.
    if (isActiveMoment && tool === 'moments' && moment) {
      for (const span of spans) {
        if (span.endWord !== index) continue;
        const type = findSpanType(span.type);
        elements.push(
          <button
            key={`remove-${span.type}-${span.startWord}`}
            type="button"
            onClick={() => context.onRemoveSpan(moment.id, span)}
            title={`Remove this ${(type?.label || span.type).toLowerCase()}`}
            aria-label={`Remove this ${(type?.label || span.type).toLowerCase()}`}
            className={`mr-1 rounded px-1.5 text-xs font-bold ring-1 ring-inset ring-gray-400 hover:ring-gray-700 ${type?.colourClass || ''}`}
          >
            ×
          </button>
        );
      }
    }

    if (tool === 'correct' && exclusion && exclusion.endWord === index) {
      elements.push(
        <button
          key={`include-${exclusion.startWord}`}
          type="button"
          onClick={() => context.onRemoveExclusion(exclusion)}
          title="Put these words back"
          aria-label="Put these words back"
          className="mr-1 rounded bg-white px-1.5 text-xs font-bold text-gray-700 ring-1 ring-inset ring-gray-400 hover:ring-gray-700"
        >
          ×
        </button>
      );
    }

    // The moment's closing marker: its stop time. On the active moment it
    // follows the handle that moves the stop.
    if (moment && moment.endWord === index) {
      elements.push(
        <span
          key={`close-${moment.id}`}
          className="mr-1 inline-flex items-center gap-1 align-baseline"
        >
          {isActiveMoment && tool === 'moments' && (
            <button
              type="button"
              onClick={() => context.onMoveBound(moment.id, 'stop')}
              className="rounded bg-white px-1.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-inset ring-emerald-600 hover:bg-emerald-50"
            >
              Move stop
            </button>
          )}
          <span
            className={`rounded-r-md px-2 py-0.5 text-xs font-bold text-white ${
              isActiveMoment ? 'bg-emerald-600' : 'bg-gray-600'
            }`}
          >
            {formatTimecode(moment.endMs)}
          </span>
        </span>
      );
    }
  }

  return (
    <div className="flex gap-3 px-3 py-2 md:px-6">
      <div className="w-14 flex-shrink-0 select-none pt-1 text-right text-xs text-gray-400">
        {formatTimecode(startMs)}
      </div>
      <p className="min-w-0 flex-1 text-base leading-loose text-gray-900">
        {elements}
      </p>
    </div>
  );
});

// The transcript, one row per paragraph. Only the paragraphs near the viewport
// are rendered: a two-hour transcript has tens of thousands of words.
export default function TranscriptView(props: TranscriptViewProps) {
  const { paragraphs, follow, scrollRequest, onUserScroll, ...rest } = props;
  const { words, currentWord } = rest;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Words arrive chunk by chunk; a paragraph shows once all its words are in.
  const loadedParagraphs = useMemo(
    () => paragraphs.filter((segment) => segment[1] < words.length),
    [paragraphs, words.length]
  );

  const virtualizer = useVirtualizer({
    count: loadedParagraphs.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 140,
    overscan: 4,
  });

  // The latest values, for callbacks that outlive a render.
  const latest = useRef({ loadedParagraphs, virtualizer, follow });
  latest.current = { loadedParagraphs, virtualizer, follow };

  // Brings a word into view. The word's paragraph may not be rendered yet, so
  // scroll to the paragraph first and then to the word itself.
  const revealWord = (wordIndex: number, always: boolean) => {
    const container = scrollRef.current;
    if (!container || wordIndex < 0) return;

    const scrollToElement = (): boolean => {
      const element = container.querySelector<HTMLElement>(
        `[data-word="${wordIndex}"]`
      );
      if (!element) return false;
      const box = element.getBoundingClientRect();
      const view = container.getBoundingClientRect();
      const margin = 48;
      if (
        always ||
        box.top < view.top + margin ||
        box.bottom > view.bottom - margin
      ) {
        container.scrollTop +=
          box.top - view.top - view.height / 2 + box.height / 2;
      }
      return true;
    };

    if (scrollToElement()) return;
    const paragraphIndex = segmentIndexForWord(
      latest.current.loadedParagraphs,
      wordIndex
    );
    if (paragraphIndex < 0) return;
    latest.current.virtualizer.scrollToIndex(paragraphIndex, {
      align: 'start',
    });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(scrollToElement);
    });
  };

  useEffect(() => {
    if (scrollRequest) revealWord(scrollRequest.wordIndex, true);
  }, [scrollRequest]);

  // Following playback: keep the word being spoken in view.
  useEffect(() => {
    return currentWord.listen((index) => {
      if (latest.current.follow) revealWord(index, false);
    });
  }, [currentWord]);

  const context = useMemo<ParagraphContext>(
    () => rest,
    [
      rest.words,
      rest.edits,
      rest.moments,
      rest.activeMomentId,
      rest.tool,
      rest.spanType,
      rest.visibleSpanTypes,
      rest.hitWords,
      rest.focusWord,
      rest.pickStart,
      rest.allowed,
      rest.blockMoments,
      rest.editingWord,
      rest.currentWord,
      rest.onWordClick,
      rest.onActivateMoment,
      rest.onMoveBound,
      rest.onRemoveSpan,
      rest.onRemoveExclusion,
      rest.onCommitOverride,
      rest.onClearOverride,
      rest.onCancelEdit,
    ]
  );

  return (
    <div
      ref={scrollRef}
      onWheel={onUserScroll}
      onTouchMove={onUserScroll}
      className="h-full overflow-y-auto bg-white"
    >
      <div
        className="relative w-full"
        style={{ height: `${virtualizer.getTotalSize()}px` }}
      >
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            data-index={item.index}
            ref={virtualizer.measureElement}
            className="absolute left-0 top-0 w-full"
            style={{ transform: `translateY(${item.start}px)` }}
          >
            <Paragraph
              segment={loadedParagraphs[item.index]}
              context={context}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
