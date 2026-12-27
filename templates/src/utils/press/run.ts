import {
  PressError,
  press,
  type PressPane,
  type PressView,
} from '@/utils/press/api';
import {
  draftMessages,
  isDrafted,
  makeDraft,
  makeFixed,
  type Draft,
} from '@/utils/press/make';

// Follows a build and does the browser's part of it: hands each section over as soon as it
// is planned, and makes panes of the replies. Closing the page stops this and nothing
// else; opened again, it goes on from what the backend kept.

const EVERY = 1000;

export interface PressRun {
  stop: () => void;
  // Looks again at once, after something was asked.
  again: () => void;
}

// A view with what the backend left out because it had not changed.
export function merged(next: PressView, before: PressView | null): PressView {
  const known = new Map<string, PressPane>();
  for (const pane of before
    ? [...before.pages.flatMap((page) => page.panes), ...before.held]
    : []) {
    if (pane.made) known.set(pane.key, pane);
  }
  const whole = (pane: PressPane): PressPane =>
    pane.has && !pane.made && known.get(pane.key)?.made
      ? { ...pane, made: known.get(pane.key)!.made }
      : pane;
  return {
    ...next,
    lists: next.lists || before?.lists,
    pages: next.pages.map((page) => ({
      ...page,
      panes: page.panes.map(whole),
    })),
    held: next.held.map(whole),
  };
}

export const panesOf = (view: PressView): PressPane[] => [
  ...view.pages.flatMap((page) => page.panes),
  ...view.held,
];

// A draft saved while its paths are being written goes without them, so they are waited
// for. One that failed is not.
export function pathsWritten(view: PressView): boolean {
  if (view.steps?.who?.state === 'running') return false;
  if (!view.candidate) return true;
  const paths = view.steps?.paths?.state;
  if (paths === 'failed') return true;
  return (
    paths === 'done' &&
    view.held.every((pane) => pane.has || pane.draft === 'failed')
  );
}

export const isFinished = (view: PressView): boolean =>
  view.whole &&
  pathsWritten(view) &&
  view.pages.length > 0 &&
  view.pages.every((page) => page.panes.every((pane) => pane.has));

export function followBuild(
  id: string,
  onView: (view: PressView) => void,
  onError: (error: Error) => void
): PressRun {
  let view: PressView | null = null;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let looking = false;
  let misses = 0;
  // Sections this page is busy with, by brief, and first drafts that are being bettered.
  const busy = new Set<string>();
  const first = new Map<string, Draft>();

  const keep = async (pane: PressPane, made: Draft['made']) => {
    await press('keep', { id, part: pane.key }, made);
    again();
  };

  const work = async (pane: PressPane) => {
    const brief = pane.brief!;
    if (!isDrafted(pane)) return keep(pane, makeFixed(pane, view));
    if (pane.draft === '') {
      await press(
        'draft',
        { id, part: pane.key },
        { brief: brief.key, ...draftMessages(brief) }
      );
      return again();
    }
    if (pane.draft !== 'done' || !pane.reply || !view) return;
    const draft = await makeDraft(pane, pane.reply, view);
    const before = first.get(brief.key);
    if (!before && draft.weight > 0 && (pane.tries || 1) < 2) {
      first.set(brief.key, draft);
      await press(
        'draft',
        { id, part: pane.key },
        { brief: brief.key, ...draftMessages(brief, draft.faults) }
      );
      return again();
    }
    first.delete(brief.key);
    return keep(
      pane,
      before && before.weight < draft.weight ? before.made : draft.made
    );
  };

  const drive = () => {
    if (!view || view.status === 'saved' || view.status === 'dealt') return;
    for (const pane of panesOf(view)) {
      if (pane.has || !pane.brief) continue;
      // The second try failed: the first draft is there, and is kept.
      const kept = first.get(pane.brief.key);
      const job = `${pane.brief.key}:${pane.draft}:${pane.tries || 0}`;
      if (pane.draft === 'running' || busy.has(job)) continue;
      if (pane.draft === 'failed' && !kept) continue;
      busy.add(job);
      const doing =
        pane.draft === 'failed' && kept ? keep(pane, kept.made) : work(pane);
      doing.catch((error) => {
        console.error(`The section ${pane.key} was not made:`, error);
        // Tried again when the page is next looked at, but not at once.
        setTimeout(() => busy.delete(job), 5000);
      });
    }
  };

  const look = async () => {
    if (stopped || looking) return;
    looking = true;
    clearTimeout(timer);
    try {
      const next = await press<PressView>('view', {
        id,
        since: view?.version || 0,
      });
      if (stopped) return;
      misses = 0;
      if (!next.unchanged) {
        view = merged(next, view);
        onView(view);
      }
      drive();
    } catch (error) {
      if (stopped) return;
      // One answer lost on the way is not the end of it.
      if (error instanceof PressError || ++misses > 10) {
        onError(error instanceof Error ? error : new Error(String(error)));
        return;
      }
    } finally {
      looking = false;
    }
    const quiet =
      view && view.status !== 'running' && panesOf(view).every((p) => p.has);
    if (!stopped) timer = setTimeout(look, quiet ? EVERY * 5 : EVERY);
  };
  const again = () => {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(look, 100);
  };
  void look();
  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
    },
    again,
  };
}

// Asks for the sections that failed once more.
export async function draftAgain(id: string, pane: PressPane): Promise<void> {
  if (!pane.brief) return;
  await press(
    'draft',
    { id, part: pane.key },
    { brief: pane.brief.key, ...draftMessages(pane.brief) }
  );
}
