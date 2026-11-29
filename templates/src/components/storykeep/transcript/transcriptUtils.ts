import type {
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
