import type { FullContentMapItem } from '@/types/tractstack';

/**
 * The rows of StoryKeep's Search & Share screen: every page and every context
 * page, with the description, topics and social image each has, and what is
 * missing. Read from the content map, which carries all of it.
 *
 * What is missing matters beyond the page's own head: a page with no
 * description shows the site's, is left out of /rss.xml, and has no
 * description in its structured data or in /llms.txt.
 */
export interface SeoRow {
  id: string;
  kind: 'page' | 'context';
  title: string;
  slug: string;
  // A page that is not published yet: only StoryKeep lists it.
  isDraft: boolean;
  description: string;
  // A context page has no topics.
  topics: string[];
  // The row's own social image, or '' when it uses the site's or the stock one.
  imagePath: string;
  thumbSrc: string;
  missing: { description: boolean; image: boolean; topics: boolean };
}

export function seoRows(contentMap: FullContentMapItem[]): SeoRow[] {
  const rows: SeoRow[] = [];
  for (const item of contentMap) {
    const isPage = item.type === 'StoryFragment';
    const isContext = item.type === 'Pane' && item.isContext === true;
    if (!isPage && !isContext) continue;
    const description = (item.description || '').trim();
    const topics = isPage ? (item.topics || []).filter(Boolean) : [];
    const imagePath = item.socialImagePath || '';
    rows.push({
      id: item.id,
      kind: isPage ? 'page' : 'context',
      title: item.title,
      slug: item.slug,
      isDraft: item.isPublished === false,
      description,
      topics,
      imagePath,
      thumbSrc: item.thumbSrc || '',
      missing: {
        description: description === '',
        image: imagePath === '',
        // Only a page can have topics, so only a page can lack them.
        topics: isPage && topics.length === 0,
      },
    });
  }
  // Pages first, then context pages, each by title.
  return rows.sort(
    (a, b) =>
      (a.kind === b.kind ? 0 : a.kind === 'page' ? -1 : 1) ||
      a.title.localeCompare(b.title)
  );
}

export const isMissingSomething = (row: SeoRow): boolean =>
  row.missing.description || row.missing.image || row.missing.topics;

// The rows a run of "Write missing descriptions" writes for: those with no
// description. A row that has one is never rewritten by the run.
export const rowsToWrite = (rows: SeoRow[]): SeoRow[] =>
  rows.filter((row) => row.missing.description);

// Where a row's social image comes from when a visitor shares it.
export function imageSource(
  row: SeoRow,
  siteImage: string | undefined
): 'own' | 'site' | 'stock' {
  if (row.imagePath) return 'own';
  return siteImage ? 'site' : 'stock';
}

// The topics every page of the site uses, each once: the writer is shown them
// so that it reuses the site's own spelling.
export function siteTopics(rows: SeoRow[]): string[] {
  return Array.from(new Set(rows.flatMap((row) => row.topics))).sort();
}

/**
 * A description a model wrote for a row, waiting for the user. Nothing is
 * saved until the user accepts it and saves. suggestedTopics are offered, never
 * added by themselves.
 */
export interface SeoDraft {
  description: string;
  suggestedTopics: string[];
  // Topics the user chose to add from the suggestions.
  addedTopics: string[];
  accepted: boolean;
  inputTokens: number;
  outputTokens: number;
  model: string;
  error?: string;
}

/**
 * What the narrow save is sent for a row: the accepted description, and the
 * row's topics with the ones the user added, when there are any to add. null
 * when the draft is not accepted or is empty: nothing is saved for that row.
 */
export function draftUpdate(
  row: SeoRow,
  draft: SeoDraft | undefined
): { description: string; topics?: string[] } | null {
  if (!draft || !draft.accepted || draft.error) return null;
  const description = draft.description.trim();
  if (description === '') return null;
  const update: { description: string; topics?: string[] } = { description };
  if (row.kind === 'page' && draft.addedTopics.length > 0) {
    update.topics = Array.from(new Set([...row.topics, ...draft.addedTopics]));
  }
  return update;
}

// Topics typed as "hair, scalp care , wigs": trimmed, each once, none empty.
export function readTopics(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(',')
        .map((topic) => topic.trim())
        .filter(Boolean)
    )
  );
}
