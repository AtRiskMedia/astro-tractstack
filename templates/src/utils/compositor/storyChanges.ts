import { map } from 'nanostores';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import type { StoryRecord } from '@/types/pageRecipe';

// The panes of the story open in the editor whose transcript text changed
// since they were written, by pane id. Filled once per page load.
export const storyChangedPanes = map<Record<string, boolean>>({});

// The pages already asked about in this page load.
const asked = new Set<string>();

// Asks, once per page load, what each instance of a story would be written
// from now, and marks the panes whose source changed since. It calls no
// model. A failed request marks nothing: the mark is a help, not a gate.
export function loadStoryChanges(pageId: string, record: StoryRecord): void {
  if (asked.has(pageId)) return;
  asked.add(pageId);

  const entries = Object.values(record.instances).filter(
    (entry) => !!entry.inputHash
  );
  if (entries.length === 0) return;

  recipeHelpers
    .inputHashes(
      record.resourceId,
      record.recipe,
      entries.map((entry) => ({
        sectionId: entry.sectionId,
        ...(entry.momentId ? { momentId: entry.momentId } : {}),
      }))
    )
    .then((answers) => {
      const changed: Record<string, boolean> = {};
      answers.forEach((answer, index) => {
        const entry = entries[index];
        if (answer.inputHash && answer.inputHash !== entry.inputHash) {
          changed[entry.paneId] = true;
        }
      });
      storyChangedPanes.set({ ...storyChangedPanes.get(), ...changed });
    })
    .catch(() => {
      // Nothing is marked.
    });
}

// A pane that was just written again is current.
export function clearStoryChange(paneId: string): void {
  if (!storyChangedPanes.get()[paneId]) return;
  storyChangedPanes.setKey(paneId, false);
}
