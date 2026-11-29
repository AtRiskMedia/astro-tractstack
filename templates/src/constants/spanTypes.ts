// The span types a moment can carry. This mirrors the backend registry
// (internal/domain/entities/transcript/span_types.go) for display; allowed and
// required span types are enforced by the backend.
export interface SpanType {
  id: string;
  label: string;
  // The prompt placeholder that receives a moment's spans of this type.
  placeholder: string;
  // Tailwind classes that mark a span of this type.
  colourClass: string;
}

export const SPAN_TYPES: SpanType[] = [
  {
    id: 'headline',
    label: 'Headline',
    placeholder: 'HEADLINES',
    colourClass: 'bg-amber-100 text-amber-900',
  },
  {
    id: 'anecdote',
    label: 'Anecdote',
    placeholder: 'ANECDOTES',
    colourClass: 'bg-cyan-100 text-cyan-900',
  },
  {
    id: 'quote',
    label: 'Quote',
    placeholder: 'QUOTES',
    colourClass: 'bg-purple-100 text-purple-900',
  },
];

export function findSpanType(id: string): SpanType | undefined {
  return SPAN_TYPES.find((spanType) => spanType.id === id);
}
