import { useMemo, useState } from 'react';
import { NodesContext } from '@/stores/nodes';
import { createEmptyStorykeep } from '@/utils/compositor/nodesHelper';
import { convertStorageToLiveTemplate } from '@/utils/compositor/designLibraryHelper';
import {
  PaneSnapshotGenerator,
  type SnapshotData,
} from '@/components/compositor/preview/PaneSnapshotGenerator';
import {
  PanesPreviewGenerator,
  type PanePreviewRequest,
  type PaneFragmentResult,
} from '@/components/compositor/preview/PanesPreviewGenerator';
import type { StoragePane } from '@/types/compositorTypes';
import type {
  DesignLibraryConfig,
  DesignLibraryEntry,
} from '@/types/tractstack';
import type { RecipeDesignRef } from '@/types/pageRecipe';

export function findDesignEntry(
  designLibrary: DesignLibraryConfig,
  ref: RecipeDesignRef
): DesignLibraryEntry | undefined {
  return designLibrary.find(
    (entry) => entry.category === ref.category && entry.title === ref.title
  );
}

const designKey = (ref: RecipeDesignRef) => `${ref.category}\u0000${ref.title}`;

// A snapshot of one design-library entry, as the design library shows it.
const DesignPreview = ({
  storageTemplate,
  title,
}: {
  storageTemplate: StoragePane;
  title: string;
}) => {
  const [previewState, setPreviewState] = useState<{
    htmlFragment?: string;
    snapshot?: SnapshotData;
    error?: string;
  } | null>(null);

  const liveTemplate = useMemo(
    () => convertStorageToLiveTemplate(storageTemplate),
    [storageTemplate]
  );

  const fragmentRequest = useMemo((): PanePreviewRequest[] => {
    if (!liveTemplate.id) return [];
    const ctx = new NodesContext();
    ctx.isTemplate.set(true);
    ctx.addNode(createEmptyStorykeep('tmp'));
    ctx.addTemplatePane('tmp', liveTemplate);
    return [{ id: liveTemplate.id, ctx }];
  }, [liveTemplate]);

  const handleFragmentComplete = (results: PaneFragmentResult[]) => {
    const result = results[0];
    if (result?.htmlString) {
      setPreviewState({ htmlFragment: result.htmlString });
    } else {
      setPreviewState({
        error: result?.error || 'Failed to generate HTML fragment.',
      });
    }
  };

  return (
    <div className="relative overflow-hidden rounded-t-md border-b bg-gray-50">
      {!previewState?.snapshot && !previewState?.error && (
        <div className="flex h-24 w-full animate-pulse items-center justify-center bg-gray-200 text-xs text-gray-500">
          Generating preview...
        </div>
      )}

      {previewState?.error && (
        <div className="flex h-24 items-center justify-center p-2">
          <p className="text-xs text-red-500">{previewState.error}</p>
        </div>
      )}

      {fragmentRequest.length > 0 &&
        !previewState?.htmlFragment &&
        !previewState?.error && (
          <PanesPreviewGenerator
            requests={fragmentRequest}
            onComplete={handleFragmentComplete}
            onError={(err) => setPreviewState({ error: err })}
          />
        )}

      {previewState?.htmlFragment &&
        !previewState.snapshot &&
        !previewState.error &&
        liveTemplate.id && (
          <PaneSnapshotGenerator
            id={liveTemplate.id}
            htmlString={previewState.htmlFragment}
            outputWidth={800}
            onComplete={(_id, data) =>
              setPreviewState((prev) =>
                prev ? { ...prev, snapshot: data } : null
              )
            }
            onError={(_id, err) =>
              setPreviewState((prev) =>
                prev ? { ...prev, error: err } : { error: err }
              )
            }
          />
        )}

      {previewState?.snapshot && (
        <img
          src={previewState.snapshot.imageData}
          alt={`Preview for ${title}`}
          className="block h-auto w-full object-contain"
        />
      )}
    </div>
  );
};

interface DesignPickerProps {
  label: string;
  hint?: string;
  design: RecipeDesignRef | undefined;
  designLibrary: DesignLibraryConfig;
  onChange: (design: RecipeDesignRef | undefined) => void;
}

// One design slot of a section: a design-library entry, with its preview.
// A design is the styled container the copy goes into, never the copy itself.
export default function DesignPicker({
  label,
  hint,
  design,
  designLibrary,
  onChange,
}: DesignPickerProps) {
  const sortedLibrary = useMemo(
    () =>
      [...designLibrary].sort(
        (a, b) =>
          a.category.localeCompare(b.category) || a.title.localeCompare(b.title)
      ),
    [designLibrary]
  );

  const entry = design ? findDesignEntry(designLibrary, design) : undefined;

  return (
    <div className="space-y-2">
      <label className="block text-xs font-bold text-gray-700">{label}</label>
      {hint && <p className="text-xs text-gray-500">{hint}</p>}

      {design && (
        <div className="rounded-md border border-gray-200 bg-white">
          {entry ? (
            <DesignPreview
              key={designKey(design)}
              storageTemplate={entry.template}
              title={entry.title}
            />
          ) : (
            <div className="rounded-md bg-red-50 p-3 text-xs font-bold text-red-700">
              "{design.category} / {design.title}" is not in the design library
            </div>
          )}
        </div>
      )}

      <select
        value={design ? designKey(design) : ''}
        onChange={(e) => {
          const chosen = sortedLibrary.find(
            (candidate) => designKey(candidate) === e.target.value
          );
          onChange(
            chosen
              ? { category: chosen.category, title: chosen.title }
              : undefined
          );
        }}
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500"
      >
        <option value="">Choose a design...</option>
        {design && !entry && (
          <option value={designKey(design)}>
            {design.category} / {design.title}
          </option>
        )}
        {sortedLibrary.map((candidate) => (
          <option key={designKey(candidate)} value={designKey(candidate)}>
            {candidate.category} / {candidate.title}
          </option>
        ))}
      </select>
    </div>
  );
}
