import { useState, useEffect, useRef } from 'react';
import { useUnsavedGuard } from '@/hooks/useUnsavedGuard';
import {
  recipeHelpers,
  RecipeValidationError,
} from '@/utils/api/recipeHelpers';
import { findUniqueSlug } from '@/utils/helpers';
import {
  RECIPE_DEFAULT_STRIPING,
  RECIPE_SECTION_KINDS,
  createRecipeSection,
  recipeSectionKind,
  withSeekButtonStyle,
} from '@/constants/pageRecipes';
import ColorPicker from '@/components/form/ColorPicker';
import SectionPanel from './SectionPanel';
import TestRunModal from './TestRunModal';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type {
  PageRecipe,
  RecipeSection,
  RecipeSectionKind,
  RecipeValidation,
} from '@/types/pageRecipe';

interface RecipeBuilderProps {
  category: string;
  recipeName: string;
  // An unsaved recipe (new, duplicated or imported). Nothing is stored until
  // Save. Without it, the stored recipe is loaded.
  initialRecipe?: PageRecipe;
  designLibrary: DesignLibraryConfig;
  onClose: () => void;
}

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500';
const labelClass = 'mb-1 block text-xs font-bold text-gray-700';

export default function RecipeBuilder({
  category,
  recipeName,
  initialRecipe,
  designLibrary,
  onClose,
}: RecipeBuilderProps) {
  const [recipe, setRecipe] = useState<PageRecipe | null>(
    initialRecipe
      ? {
          ...initialRecipe,
          sections: (initialRecipe.sections || []).map(withSeekButtonStyle),
        }
      : null
  );
  const [validation, setValidation] = useState<RecipeValidation | null>(null);
  const [isLoading, setIsLoading] = useState(!initialRecipe);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [isDirty, setIsDirty] = useState(Boolean(initialRecipe));
  // Reload, tab close, Back and links ask while the recipe is unsaved. The
  // refs are read when the user leaves.
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  const isSavingRef = useRef(isSaving);
  isSavingRef.current = isSaving;
  useUnsavedGuard(() => isDirtyRef.current && !isSavingRef.current);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [testRunIdx, setTestRunIdx] = useState<number | null>(null);

  useEffect(() => {
    if (initialRecipe) return;
    const load = async () => {
      try {
        const data = await recipeHelpers.getRecipe(category, recipeName);
        setRecipe({
          ...data.recipe,
          sections: (data.recipe.sections || []).map(withSeekButtonStyle),
        });
        setValidation(data.validation);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load recipe');
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, [category, recipeName, initialRecipe]);

  const update = (next: PageRecipe) => {
    setRecipe(next);
    setIsDirty(true);
    setSavedAt(null);
  };

  const handleSave = async () => {
    if (!recipe) return;
    try {
      setIsSaving(true);
      setSaveError(null);
      const result = await recipeHelpers.saveRecipe(
        category,
        recipeName,
        recipe
      );
      setValidation(result);
      setIsDirty(false);
      setSavedAt(Date.now());
    } catch (err) {
      if (err instanceof RecipeValidationError) {
        setValidation(err.validation);
        setSaveError('Not saved: fix the errors listed below.');
      } else {
        setSaveError(err instanceof Error ? err.message : 'Failed to save');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    if (
      isDirty &&
      !window.confirm('Leave without saving? Your changes will be lost.')
    ) {
      return;
    }
    onClose();
  };

  if (isLoading) return <div>Loading...</div>;
  if (error) {
    return (
      <div className="space-y-4">
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
        <button
          onClick={onClose}
          className="text-sm font-bold text-gray-500 hover:text-gray-900"
        >
          &larr; Back
        </button>
      </div>
    );
  }
  if (!recipe) return null;

  const sections = recipe.sections;

  // The recipe's video: the player section every text and moments section
  // draws from.
  const videoSectionId =
    sections.find((section) => section.kind === 'player')?.id || '';
  const videoCount = sections.filter(
    (section) => section.kind === 'player'
  ).length;
  // Text and moments blocks draw from the recipe's video. With one video the
  // binding is never a choice, so the editor keeps it.
  const bindToVideo = (list: RecipeSection[]): RecipeSection[] => {
    const playerId = list.find((section) => section.kind === 'player')?.id;
    if (!playerId) return list;
    return list.map((section) =>
      section.kind === 'player' || section.video === playerId
        ? section
        : { ...section, video: playerId }
    );
  };

  const updateSection = (index: number, section: RecipeSection) => {
    const next = [...sections];
    next[index] = section;
    update({ ...recipe, sections: bindToVideo(next) });
  };

  const addSection = (kind: RecipeSectionKind) => {
    const id = findUniqueSlug(
      kind,
      sections.map((section) => section.id)
    );
    update({
      ...recipe,
      sections: bindToVideo([
        ...sections,
        createRecipeSection(kind, id, videoSectionId),
      ]),
    });
    setSelectedIdx(sections.length);
  };

  // The video can't go while other blocks draw from it.
  const canDeleteSection = (index: number) =>
    sections[index]?.kind !== 'player' || sections.length === 1;

  const deleteSection = (index: number) => {
    if (!canDeleteSection(index)) return;
    update({ ...recipe, sections: sections.filter((_, i) => i !== index) });
    setSelectedIdx(null);
  };

  const moveSection = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === sections.length - 1) return;
    const next = [...sections];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    [next[index], next[targetIdx]] = [next[targetIdx], next[index]];
    update({ ...recipe, sections: next });
    setSelectedIdx(targetIdx);
  };

  const hasFindings =
    validation &&
    (validation.errors.length > 0 || validation.warnings.length > 0);

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white">
      <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          <button
            onClick={handleBack}
            className="text-sm font-bold text-gray-500 hover:text-gray-900"
          >
            &larr; Back
          </button>
          <div className="hidden shrink-0 flex-col border-r border-gray-200 pr-4 md:flex">
            <span className="text-xs font-bold uppercase tracking-wide text-gray-400">
              Recipe file
            </span>
            <span className="max-w-xs truncate text-sm font-bold text-gray-700">
              {category}/{recipeName}.json
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <label className="text-xs font-bold text-gray-500">Title</label>
            <input
              type="text"
              value={recipe.title || ''}
              onChange={(e) => update({ ...recipe, title: e.target.value })}
              className="w-full min-w-0 border-0 bg-transparent p-0 text-sm font-bold focus:ring-0"
              placeholder="Recipe title..."
            />
          </div>
        </div>
        <div className="flex items-center gap-3">
          {savedAt && !isDirty && (
            <span className="text-xs font-bold text-green-700">Saved</span>
          )}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-500 disabled:opacity-50"
          >
            {isSaving ? 'Saving...' : 'Save Recipe'}
          </button>
        </div>
      </div>

      {(saveError || hasFindings) && (
        <div className="space-y-3 border-b border-gray-200 p-4">
          {saveError && (
            <div className="rounded-md bg-red-50 p-3 text-sm font-bold text-red-700">
              {saveError}
            </div>
          )}
          {validation && validation.errors.length > 0 && (
            <div className="rounded-md bg-red-50 p-3">
              <h4 className="text-sm font-bold text-red-800">Errors</h4>
              <ul className="mt-2 space-y-1">
                {validation.errors.map((item, i) => (
                  <li key={`error-${i}`} className="text-sm text-red-700">
                    <code className="rounded bg-white px-1 text-xs font-bold">
                      {item.field}
                    </code>{' '}
                    {item.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {validation && validation.warnings.length > 0 && (
            <div className="rounded-md bg-amber-50 p-3">
              <h4 className="text-sm font-bold text-amber-800">Warnings</h4>
              <ul className="mt-2 space-y-1">
                {validation.warnings.map((item, i) => (
                  <li key={`warning-${i}`} className="text-sm text-amber-800">
                    <code className="rounded bg-white px-1 text-xs font-bold">
                      {item.field}
                    </code>{' '}
                    {item.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-col md:flex-row">
        <div className="min-w-0 flex-1 space-y-8 bg-gray-50 p-6">
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-gray-900">Stripes</h3>
            <p className="text-xs text-gray-500">
              A page made from this recipe is striped with these two colours:
              its moment panes take them in turn, and each visual break takes
              its colours from the panes around it. The page can be given other
              colours later, in its own settings.
            </p>
            <label className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <input
                type="checkbox"
                checked={!!recipe.striping}
                onChange={(e) => {
                  const next = { ...recipe };
                  if (e.target.checked) {
                    next.striping = { colours: [...RECIPE_DEFAULT_STRIPING] };
                  } else {
                    delete next.striping;
                  }
                  update(next);
                }}
                className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
              />
              Stripe the page
            </label>
            {recipe.striping && (
              <div className="flex flex-wrap gap-4">
                {([0, 1] as const).map((index) => (
                  <div key={index} className="w-48">
                    <ColorPicker
                      id={`recipe-stripe-${index}`}
                      label={index === 0 ? 'First colour' : 'Second colour'}
                      value={recipe.striping?.colours[index] || ''}
                      required
                      onChange={(value) => {
                        const colours: [string, string] = [
                          recipe.striping?.colours[0] || '',
                          recipe.striping?.colours[1] || '',
                        ];
                        colours[index] = value;
                        update({ ...recipe, striping: { colours } });
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-gray-900">Blocks</h3>
            {sections.length === 0 && (
              <p className="text-sm text-gray-500">
                No blocks yet. Start with the video.
              </p>
            )}
            <ul className="space-y-2">
              {sections.map((section, index) => (
                <li key={`${section.id}-${index}`}>
                  <div
                    className={`flex items-center justify-between rounded-md border bg-white px-4 py-3 ${
                      selectedIdx === index
                        ? 'border-cyan-500 ring-1 ring-cyan-500'
                        : 'border-gray-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedIdx(index)}
                      className="flex min-w-0 flex-1 flex-col text-left"
                    >
                      <span className="truncate text-sm font-bold text-gray-900">
                        {recipeSectionKind(section.kind)?.label || section.kind}
                      </span>
                      <span className="truncate text-xs text-gray-500">
                        {section.design?.title || 'No design chosen yet'}
                      </span>
                    </button>
                    <div className="ml-4 flex shrink-0 gap-2 text-gray-400">
                      <button
                        type="button"
                        onClick={() => moveSection(index, 'up')}
                        disabled={index === 0}
                        className="hover:text-gray-900 disabled:opacity-50"
                        title="Move up"
                      >
                        &uarr;
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(index, 'down')}
                        disabled={index === sections.length - 1}
                        className="hover:text-gray-900 disabled:opacity-50"
                        title="Move down"
                      >
                        &darr;
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2 pt-2">
              {/* A recipe has one of each block; only a missing one can be added. */}
              {RECIPE_SECTION_KINDS.filter(
                (kind) => !sections.some((section) => section.kind === kind.id)
              ).map((kind) => (
                <button
                  key={kind.id}
                  onClick={() => addSection(kind.id)}
                  disabled={kind.id !== 'player' && videoCount === 0}
                  className="rounded border bg-white px-3 py-1 text-sm font-bold text-gray-600 disabled:opacity-50"
                  title={kind.description}
                >
                  + {kind.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="w-full shrink-0 border-t border-gray-200 bg-white p-4 md:w-96 md:border-l md:border-t-0">
          {selectedIdx !== null && sections[selectedIdx] ? (
            <SectionPanel
              section={sections[selectedIdx]}
              canDelete={canDeleteSection(selectedIdx)}
              designLibrary={designLibrary}
              onChange={(section) => updateSection(selectedIdx, section)}
              onDelete={() => deleteSection(selectedIdx)}
              onMoveUp={() => moveSection(selectedIdx, 'up')}
              onMoveDown={() => moveSection(selectedIdx, 'down')}
              onTestRun={() => setTestRunIdx(selectedIdx)}
            />
          ) : (
            <div className="text-sm text-gray-500">
              Select a section to edit its settings.
            </div>
          )}
        </div>
      </div>

      {testRunIdx !== null && sections[testRunIdx] && (
        <TestRunModal
          section={sections[testRunIdx]}
          llm={recipe.llm}
          designLibrary={designLibrary}
          onClose={() => setTestRunIdx(null)}
        />
      )}
    </div>
  );
}
