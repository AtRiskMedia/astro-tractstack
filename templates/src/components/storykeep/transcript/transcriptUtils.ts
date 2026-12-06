import type {
  MomentInput,
  MomentSpan,
  ResolvedMoment,
  TranscriptEditsData,
  TranscriptSegment,
  TranscriptWord,
  WordRange,
} from '@/utils/api/transcriptHelpers';

// One unsaved change to a transcript's corrections. Unsaved changes are kept
// as a list, so they can be replayed over the server's edits after a conflict.
export type EditOp =
  | { op: 'setOverride'; index: number; text: string }
  | { op: 'clearOverride'; index: number }
  | { op: 'addExclusion'; range: WordRange }
  | { op: 'removeExclusion'; range: WordRange };

// Formats a time in ms as h:mm:ss.
export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

// Reads h:mm:ss, m:ss or a number of seconds, and returns ms. Null when the
// text is not a time.
export function parseTimecode(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length === 0 || parts.length > 3) return null;
  let seconds = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    seconds = seconds * 60 + parseInt(part, 10);
  }
  return seconds * 1000;
}

// The index of the word being spoken at a time: the last word that starts at
// or before it. Binary search, since this runs on every player time update.
export function wordIndexAtMs(words: TranscriptWord[], ms: number): number {
  if (words.length === 0) return -1;
  let low = 0;
  let high = words.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (words[middle][1] <= ms) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

// The index of the sentence or paragraph that holds a word, or -1.
export function segmentIndexForWord(
  segments: TranscriptSegment[],
  wordIndex: number
): number {
  let low = 0;
  let high = segments.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const segment = segments[middle];
    if (wordIndex < segment[0]) {
      high = middle - 1;
    } else if (wordIndex > segment[1]) {
      low = middle + 1;
    } else {
      return middle;
    }
  }
  return -1;
}

// A word as shown: its correction when it has one.
export function displayText(
  words: TranscriptWord[],
  edits: TranscriptEditsData,
  index: number
): string {
  const override = edits.wordOverrides[String(index)];
  return override !== undefined ? override : words[index][0];
}

export function isExcluded(excluded: WordRange[], index: number): boolean {
  return excluded.some(
    (range) => range.startWord <= index && index <= range.endWord
  );
}

// Sorts ranges by start and merges the ones that overlap, as the backend does
// before it stores them. Ranges that only touch stay separate.
export function mergeWordRanges(ranges: WordRange[]): WordRange[] {
  const sorted = [...ranges].sort(
    (a, b) => a.startWord - b.startWord || a.endWord - b.endWord
  );
  const merged: WordRange[] = [];
  for (const current of sorted) {
    const last = merged[merged.length - 1];
    if (last && current.startWord <= last.endWord) {
      merged[merged.length - 1] = {
        startWord: last.startWord,
        endWord: Math.max(last.endWord, current.endWord),
      };
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
}

// Returns new edits with one change applied. Nothing is mutated.
export function applyEditOp(
  data: TranscriptEditsData,
  op: EditOp
): TranscriptEditsData {
  switch (op.op) {
    case 'setOverride':
      return {
        ...data,
        wordOverrides: { ...data.wordOverrides, [String(op.index)]: op.text },
      };
    case 'clearOverride': {
      const wordOverrides = { ...data.wordOverrides };
      delete wordOverrides[String(op.index)];
      return { ...data, wordOverrides };
    }
    case 'addExclusion':
      return {
        ...data,
        excluded: mergeWordRanges([...data.excluded, op.range]),
      };
    case 'removeExclusion':
      return {
        ...data,
        excluded: data.excluded.filter(
          (range) =>
            range.startWord !== op.range.startWord ||
            range.endWord !== op.range.endWord
        ),
      };
  }
}

// Lower-cased, with punctuation trimmed from both ends.
export function normalizeForSearch(text: string): string {
  return text.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

export interface SearchHit {
  // Global index of the hit's first word, and how many words it covers.
  wordIndex: number;
  length: number;
}

export const SEARCH_MAX_HITS = 200;

// Finds a word or phrase in the transcript as displayed. One search word
// matches anywhere inside a transcript word. A phrase matches consecutive
// words: its first word may be the end of one, its last the start of one.
export function searchTranscript(
  normalizedWords: string[],
  query: string
): SearchHit[] {
  const tokens = query
    .split(/\s+/)
    .map(normalizeForSearch)
    .filter((token) => token !== '');
  if (tokens.length === 0) return [];

  const hits: SearchHit[] = [];
  const lastToken = tokens.length - 1;
  for (let i = 0; i + lastToken < normalizedWords.length; i++) {
    let matches = true;
    for (let t = 0; t < tokens.length && matches; t++) {
      const word = normalizedWords[i + t];
      if (tokens.length === 1) {
        matches = word.includes(tokens[t]);
      } else if (t === 0) {
        matches = word.endsWith(tokens[t]);
      } else if (t === lastToken) {
        matches = word.startsWith(tokens[t]);
      } else {
        matches = word === tokens[t];
      }
    }
    if (matches) {
      hits.push({ wordIndex: i, length: tokens.length });
      if (hits.length >= SEARCH_MAX_HITS) break;
    }
  }
  return hits;
}

export function momentAtWord(
  moments: ResolvedMoment[],
  index: number
): ResolvedMoment | undefined {
  return moments.find(
    (moment) => moment.startWord <= index && index <= moment.endWord
  );
}

// The words a new moment may cover when it holds `index`: everything between
// the moments on either side of it.
export function freeRangeAround(
  moments: ResolvedMoment[],
  index: number,
  wordCount: number
): WordRange {
  let startWord = 0;
  let endWord = wordCount - 1;
  for (const moment of moments) {
    if (moment.endWord < index) {
      startWord = Math.max(startWord, moment.endWord + 1);
    } else if (moment.startWord > index) {
      endWord = Math.min(endWord, moment.startWord - 1);
    }
  }
  return { startWord, endWord };
}

// The words a moment's start (or stop) may move to: not into a neighbouring
// moment, and not inward past one of its own selections.
export function boundRangeFor(
  moments: ResolvedMoment[],
  moment: ResolvedMoment,
  bound: 'start' | 'stop',
  wordCount: number
): WordRange {
  const others = moments.filter((other) => other.id !== moment.id);
  const free = freeRangeAround(others, moment.startWord, wordCount);
  if (bound === 'start') {
    const firstSelection = moment.spans.reduce(
      (lowest, span) => Math.min(lowest, span.startWord),
      moment.endWord
    );
    return { startWord: free.startWord, endWord: firstSelection };
  }
  const lastSelection = moment.spans.reduce(
    (highest, span) => Math.max(highest, span.endWord),
    moment.startWord
  );
  return { startWord: lastSelection, endWord: free.endWord };
}

// --- Stored corrections ---------------------------------------------------

// Where a transcript's unsaved corrections are kept in sessionStorage, so a
// reload in the same tab does not lose them.
export function editsStorageKey(transcriptId: string): string {
  return `transcriptEdits:${transcriptId}`;
}

export function serializeStoredEditOps(
  transcriptId: string,
  ops: EditOp[]
): string {
  return JSON.stringify({ transcriptId, ops });
}

function isWordIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isStoredRange(value: unknown): value is WordRange {
  if (!value || typeof value !== 'object') return false;
  const range = value as Partial<WordRange>;
  return (
    isWordIndex(range.startWord) &&
    isWordIndex(range.endWord) &&
    range.startWord <= range.endWord
  );
}

function readStoredEditOp(value: unknown): EditOp | null {
  if (!value || typeof value !== 'object') return null;
  const stored = value as Record<string, unknown>;
  switch (stored.op) {
    case 'setOverride':
      return isWordIndex(stored.index) &&
        typeof stored.text === 'string' &&
        stored.text !== ''
        ? { op: 'setOverride', index: stored.index, text: stored.text }
        : null;
    case 'clearOverride':
      return isWordIndex(stored.index)
        ? { op: 'clearOverride', index: stored.index }
        : null;
    case 'addExclusion':
    case 'removeExclusion':
      return isStoredRange(stored.range)
        ? {
            op: stored.op,
            range: {
              startWord: stored.range.startWord,
              endWord: stored.range.endWord,
            },
          }
        : null;
    default:
      return null;
  }
}

// Reads what serializeStoredEditOps wrote for this transcript. Anything that
// is not a well-formed operation is left out.
export function parseStoredEditOps(
  raw: string | null,
  transcriptId: string
): EditOp[] {
  if (!raw) return [];
  try {
    const stored = JSON.parse(raw) as { transcriptId?: unknown; ops?: unknown };
    if (!stored || stored.transcriptId !== transcriptId) return [];
    if (!Array.isArray(stored.ops)) return [];
    return stored.ops
      .map(readStoredEditOp)
      .filter((op): op is EditOp => op !== null);
  } catch {
    return [];
  }
}

// --- Moment writes --------------------------------------------------------

// One change to a moment, kept as a function of the moment as the server has
// it now, so it can be built again after another write or another tab changed
// the moment. Null means there is nothing left to do.
export type MomentOp = (latest: ResolvedMoment) => MomentInput | null;

function momentInput(
  moment: ResolvedMoment,
  changes: Partial<MomentInput>
): MomentInput {
  return {
    label: moment.label,
    startWord: moment.startWord,
    endWord: moment.endWord,
    spans: moment.spans.map((span) => ({
      type: span.type,
      startWord: span.startWord,
      endWord: span.endWord,
    })),
    ...changes,
  };
}

const sameSpan = (a: MomentSpan, b: MomentSpan) =>
  a.type === b.type && a.startWord === b.startWord && a.endWord === b.endWord;

export function addSpanOp(type: string, range: WordRange): MomentOp {
  const added: MomentSpan = {
    type,
    startWord: range.startWord,
    endWord: range.endWord,
  };
  return (latest) => {
    if (latest.spans.some((span) => sameSpan(span, added))) return null;
    const input = momentInput(latest, {});
    return { ...input, spans: [...input.spans, added] };
  };
}

export function removeSpanOp(removed: MomentSpan): MomentOp {
  return (latest) => {
    if (!latest.spans.some((span) => sameSpan(span, removed))) return null;
    const input = momentInput(latest, {});
    return {
      ...input,
      spans: input.spans.filter((span) => !sameSpan(span, removed)),
    };
  };
}

export function moveBoundOp(
  bound: 'start' | 'stop',
  wordIndex: number
): MomentOp {
  return (latest) => {
    if (bound === 'start') {
      return latest.startWord === wordIndex
        ? null
        : momentInput(latest, { startWord: wordIndex });
    }
    return latest.endWord === wordIndex
      ? null
      : momentInput(latest, { endWord: wordIndex });
  };
}

export function renameOp(label: string): MomentOp {
  return (latest) =>
    latest.label === label ? null : momentInput(latest, { label });
}

// The order of ids with one moved up or down from where it is now, or null
// when it cannot move (it is first or last, or no longer in the list).
export function moveMomentOrder(
  ids: string[],
  momentId: string,
  direction: 'up' | 'down'
): string[] | null {
  const index = ids.indexOf(momentId);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= ids.length) return null;
  const reordered = [...ids];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

// How often an update is built again after the server refused it as stale.
export const MOMENT_CONFLICT_RETRIES = 3;

export type MomentUpdateResult =
  | { conflict: false; moment: ResolvedMoment }
  // The update was refused as stale; `moment` is what the server holds now.
  | { conflict: true; moment: ResolvedMoment };

export type MomentUpdateOutcome =
  | { kind: 'saved'; moment: ResolvedMoment }
  // The operation had nothing left to do, or its moment is no longer listed.
  | { kind: 'nothing' }
  // The server no longer has the moment (404).
  | { kind: 'gone' }
  // The server refused the change, or the request failed.
  | { kind: 'refused'; message: string }
  // Still stale after every retry.
  | { kind: 'conflict' };

interface MomentUpdateRun {
  momentId: string;
  op: MomentOp;
  // The moment as the server last confirmed it.
  getMoment: (momentId: string) => ResolvedMoment | undefined;
  storeMoment: (moment: ResolvedMoment) => void;
  // Sends one update. A failure is thrown, with the HTTP status in `status`
  // when the server answered.
  update: (
    momentId: string,
    input: MomentInput,
    version: number
  ) => Promise<MomentUpdateResult>;
}

// Runs one queued update: builds the input from the latest confirmed moment
// and sends it with that moment's version. When the server answers that the
// version is stale, its moment is stored and the operation is built again
// over it.
export async function runMomentUpdate(
  run: MomentUpdateRun
): Promise<MomentUpdateOutcome> {
  for (let attempt = 0; attempt <= MOMENT_CONFLICT_RETRIES; attempt++) {
    const latest = run.getMoment(run.momentId);
    if (!latest) return { kind: 'nothing' };
    const input = run.op(latest);
    if (!input) return { kind: 'nothing' };

    let result: MomentUpdateResult;
    try {
      result = await run.update(run.momentId, input, latest.version);
    } catch (error) {
      if ((error as { status?: number } | null)?.status === 404) {
        return { kind: 'gone' };
      }
      return {
        kind: 'refused',
        message:
          error instanceof Error && error.message
            ? error.message
            : 'The change could not be saved.',
      };
    }
    run.storeMoment(result.moment);
    if (!result.conflict) return { kind: 'saved', moment: result.moment };
  }
  return { kind: 'conflict' };
}

// Runs writes one at a time, in the order they were queued. onLength is told
// how many are queued or running each time that changes. A write that throws
// does not stop the ones behind it.
export function createSerialQueue(onLength: (length: number) => void) {
  let tail: Promise<void> = Promise.resolve();
  let length = 0;
  return {
    enqueue(run: () => Promise<void>) {
      length += 1;
      onLength(length);
      tail = tail
        .then(run)
        .catch((error) => {
          console.error('A queued write failed', error);
        })
        .then(() => {
          length -= 1;
          onLength(length);
        });
    },
    length: () => length,
    // Resolves when everything queued so far has run.
    idle: () => tail,
  };
}
