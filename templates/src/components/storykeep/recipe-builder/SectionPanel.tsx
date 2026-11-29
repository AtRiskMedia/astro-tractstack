import {
  buttonStyleClasses,
  buttonStyleOptions,
} from '@/constants/buttonStyles';
import { SPAN_TYPES } from '@/constants/spanTypes';
import {
  RECIPE_BREAK_COLLECTION,
  RECIPE_BREAK_VARIANTS,
  RECIPE_DEFAULT_SEEK_BUTTON_LABEL,
  RECIPE_INPUT_SOURCES,
  recipePlaceholders,
  recipeSectionKind,
} from '@/constants/pageRecipes';
import DesignPicker from './DesignPicker';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type {
  RecipeBreaks,
  RecipeInputSource,
  RecipeSection,
  RecipeSeekButton,
} from '@/types/pageRecipe';

interface SectionPanelProps {
  section: RecipeSection;
  // False for a block others depend on: the video, while the recipe still has
  // text or moments blocks.
  canDelete: boolean;
  designLibrary: DesignLibraryConfig;
  onChange: (section: RecipeSection) => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onTestRun: () => void;
}

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500';
const labelClass = 'mb-1 block text-xs font-bold text-gray-700';

const sameClasses = (
  a: Record<string, string[]> | undefined,
  b: Record<string, string[]>
) => {
  const left = a || {};
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Array.isArray(b[key]) &&
        left[key].length === b[key].length &&
        left[key].every((value, i) => value === b[key][i])
    )
  );
};

// The index of the quick style a seek button carries, or -1.
function seekButtonStyleIndex(seekButton: RecipeSeekButton | undefined) {
  return buttonStyleClasses.findIndex(
    ([classes, hoverClasses]) =>
      sameClasses(seekButton?.buttonClasses, classes) &&
      sameClasses(seekButton?.buttonHoverClasses, hoverClasses)
  );
}

function SpanTypeChecks({
  label,
  selected,
  options,
  onChange,
}: {
  label: string;
  selected: string[];
  options: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div>
      <span className={labelClass}>{label}</span>
      <div className="flex flex-wrap gap-3">
        {SPAN_TYPES.filter((spanType) => options.includes(spanType.id)).map(
          (spanType) => (
            <label
              key={spanType.id}
              className="flex items-center gap-1 text-sm text-gray-700"
            >
              <input
                type="checkbox"
                checked={selected.includes(spanType.id)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...selected, spanType.id]
                      : selected.filter((id) => id !== spanType.id)
                  )
                }
                className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
              />
              <span className={`rounded px-1 ${spanType.colourClass}`}>
                {spanType.label}
              </span>
            </label>
          )
        )}
      </div>
    </div>
  );
}

export default function SectionPanel({
  section,
  canDelete,
  designLibrary,
  onChange,
  onDelete,
  onMoveUp,
  onMoveDown,
  onTestRun,
}: SectionPanelProps) {
  const kind = recipeSectionKind(section.kind);
  const takesPrompt = Boolean(kind && kind.sources.length > 0);
  const placeholders = recipePlaceholders(section.input?.source);

  const updateInput = (patch: Partial<NonNullable<RecipeSection['input']>>) => {
    if (!section.input) return;
    onChange({ ...section, input: { ...section.input, ...patch } });
  };

  const updatePrompt = (
    patch: Partial<NonNullable<RecipeSection['prompt']>>
  ) => {
    onChange({
      ...section,
      prompt: {
        system: section.prompt?.system || '',
        user_template: section.prompt?.user_template || '',
        ...patch,
      },
    });
  };

  const updateSeekButton = (patch: Partial<RecipeSeekButton>) => {
    onChange({
      ...section,
      seekButton: {
        label: section.seekButton?.label ?? RECIPE_DEFAULT_SEEK_BUTTON_LABEL,
        buttonClasses: section.seekButton?.buttonClasses || {},
        buttonHoverClasses: section.seekButton?.buttonHoverClasses || {},
        ...patch,
      },
    });
  };

  const breaks: RecipeBreaks = section.breaks || {
    enabled: false,
    variants: [],
    collection: RECIPE_BREAK_COLLECTION,
  };
  const updateBreaks = (patch: Partial<RecipeBreaks>) => {
    onChange({ ...section, breaks: { ...breaks, ...patch } });
  };
  const moveVariant = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= breaks.variants.length) return;
    const next = [...breaks.variants];
    [next[index], next[target]] = [next[target], next[index]];
    updateBreaks({ variants: next });
  };

  const seekStyleIndex = seekButtonStyleIndex(section.seekButton);
  const allowedSpanTypes = section.input?.allowedSpanTypes || [];

  return (
    <div className="space-y-6">
      <div className="flex min-w-0 items-center justify-between border-b border-gray-200 pb-4">
        <h3 className="min-w-0 flex-1 truncate text-sm font-bold text-gray-900">
          {kind?.label || section.kind}
        </h3>
        <div className="flex shrink-0 gap-2 text-gray-400">
          <button onClick={onMoveUp} className="hover:text-gray-900">
            &uarr;
          </button>
          <button onClick={onMoveDown} className="hover:text-gray-900">
            &darr;
          </button>
          <button
            onClick={onDelete}
            disabled={!canDelete}
            title={
              canDelete
                ? 'Remove this block'
                : 'The other blocks draw from this video. Remove them first.'
            }
            className="hover:text-red-600 disabled:opacity-30 disabled:hover:text-gray-400"
          >
            &times;
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {kind && <p className="text-xs text-gray-500">{kind.description}</p>}

        {takesPrompt && kind && (
          <div>
            <label className={labelClass}>Input source</label>
            <select
              value={section.input?.source || ''}
              onChange={(e) =>
                onChange({
                  ...section,
                  input: {
                    ...(section.input || {}),
                    source: e.target.value as RecipeInputSource,
                  },
                })
              }
              className={inputClass}
            >
              {!kind.sources.includes(
                section.input?.source as RecipeInputSource
              ) && (
                <option value={section.input?.source || ''}>
                  {section.input?.source || 'Choose...'}
                </option>
              )}
              {RECIPE_INPUT_SOURCES.filter((source) =>
                kind.sources.includes(source.id)
              ).map((source) => (
                <option key={source.id} value={source.id}>
                  {source.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {section.kind === 'moments' && (
          <>
            <SpanTypeChecks
              label="Allowed span types"
              selected={allowedSpanTypes}
              options={SPAN_TYPES.map((spanType) => spanType.id)}
              onChange={(next) =>
                section.input &&
                onChange({
                  ...section,
                  input: {
                    ...section.input,
                    allowedSpanTypes: next,
                    requiredSpanTypes: (
                      section.input.requiredSpanTypes || []
                    ).filter((id) => next.includes(id)),
                  },
                  verbatimSpanTypes: (section.verbatimSpanTypes || []).filter(
                    (id) => next.includes(id)
                  ),
                })
              }
            />
            <SpanTypeChecks
              label="Required span types"
              selected={section.input?.requiredSpanTypes || []}
              options={allowedSpanTypes}
              onChange={(next) => updateInput({ requiredSpanTypes: next })}
            />
            <div>
              <SpanTypeChecks
                label="Verbatim span types"
                selected={section.verbatimSpanTypes || []}
                options={allowedSpanTypes}
                onChange={(next) =>
                  onChange({ ...section, verbatimSpanTypes: next })
                }
              />
              <p className="mt-1 text-xs text-gray-500">
                Spans of these types must appear word for word in the generated
                copy.
              </p>
            </div>
          </>
        )}
      </div>

      {takesPrompt && (
        <div className="space-y-4 border-t border-gray-200 pt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-gray-900">Prompt</h4>
            <button
              type="button"
              onClick={onTestRun}
              className="rounded-md bg-gray-100 px-3 py-1 text-xs font-bold text-gray-700 hover:bg-gray-200"
            >
              Test-run
            </button>
          </div>
          <div>
            <label className={labelClass}>System</label>
            <textarea
              rows={4}
              value={section.prompt?.system || ''}
              onChange={(e) => updatePrompt({ system: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>User template</label>
            <textarea
              rows={12}
              value={section.prompt?.user_template || ''}
              onChange={(e) => updatePrompt({ user_template: e.target.value })}
              className={`${inputClass} font-mono text-xs`}
            />
          </div>
          <div className="rounded-md bg-gray-50 p-3">
            <p className="mb-2 text-xs font-bold text-gray-700">
              Placeholders (click to add to the user template)
            </p>
            <ul className="space-y-1">
              {placeholders.map((placeholder) => (
                <li key={placeholder.name} className="text-xs text-gray-600">
                  <button
                    type="button"
                    onClick={() =>
                      updatePrompt({
                        user_template: `${section.prompt?.user_template || ''}{{${placeholder.name}}}`,
                      })
                    }
                    className="rounded bg-white px-1 font-mono font-bold text-cyan-700 hover:bg-cyan-50"
                  >
                    {`{{${placeholder.name}}}`}
                  </button>{' '}
                  {placeholder.description}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="space-y-4 border-t border-gray-200 pt-4">
        <h4 className="text-sm font-bold text-gray-900">
          {section.kind === 'moments' ? 'Designs' : 'Design'}
        </h4>
        <p className="text-xs text-gray-500">
          A design is the styled container the copy goes into: its background,
          spacing and text styles. Its own placeholder text is not used.
        </p>
        {section.kind === 'moments' ? (
          <>
            <DesignPicker
              label="Moment design"
              hint="The first moment pane, and every second one after it."
              design={section.design}
              designLibrary={designLibrary}
              onChange={(design) => onChange({ ...section, design })}
            />
            <DesignPicker
              label="Alternate design"
              hint="Every other moment pane. Normally the same design with a different background, which gives the striped page."
              design={section.alternateDesign}
              designLibrary={designLibrary}
              onChange={(alternateDesign) =>
                onChange({ ...section, alternateDesign })
              }
            />
          </>
        ) : (
          <DesignPicker
            label="Design"
            hint={
              section.kind === 'player'
                ? 'Choose a design that holds a Bunny video player.'
                : undefined
            }
            design={section.design}
            designLibrary={designLibrary}
            onChange={(design) => onChange({ ...section, design })}
          />
        )}
      </div>

      {section.kind === 'moments' && (
        <div className="space-y-4 border-t border-gray-200 pt-4">
          <label className="flex items-center gap-2 text-sm font-bold text-gray-900">
            <input
              type="checkbox"
              checked={breaks.enabled}
              onChange={(e) => updateBreaks({ enabled: e.target.checked })}
              className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
            />
            Visual break before each moment
          </label>
          {breaks.enabled && (
            <div className="space-y-3">
              <p className="text-xs text-gray-500">
                Breaks use these shapes in order, then start again. Each break
                takes its two colours from the panes above and below it, so the
                two designs need different backgrounds.
              </p>
              {breaks.variants.length === 0 && (
                <p className="text-xs text-gray-500">No shape chosen yet.</p>
              )}
              <ol className="space-y-2">
                {breaks.variants.map((variant, index) => (
                  <li
                    key={`${variant}-${index}`}
                    className="flex items-center justify-between rounded-md border border-gray-200 bg-white px-3 py-2 text-sm"
                  >
                    <span className="font-bold text-gray-900">
                      {index + 1}. {variant}
                    </span>
                    <span className="flex shrink-0 gap-2 text-gray-400">
                      <button
                        type="button"
                        onClick={() => moveVariant(index, -1)}
                        disabled={index === 0}
                        className="hover:text-gray-900 disabled:opacity-30"
                        title="Move up"
                      >
                        &uarr;
                      </button>
                      <button
                        type="button"
                        onClick={() => moveVariant(index, 1)}
                        disabled={index === breaks.variants.length - 1}
                        className="hover:text-gray-900 disabled:opacity-30"
                        title="Move down"
                      >
                        &darr;
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateBreaks({
                            variants: breaks.variants.filter(
                              (_, i) => i !== index
                            ),
                          })
                        }
                        className="hover:text-red-600"
                        title="Remove"
                      >
                        &times;
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              <select
                value=""
                onChange={(e) => {
                  if (!e.target.value) return;
                  updateBreaks({
                    variants: [...breaks.variants, e.target.value],
                  });
                }}
                className={inputClass}
              >
                <option value="">Add a shape...</option>
                {RECIPE_BREAK_VARIANTS.map((variant) => (
                  <option key={variant} value={variant}>
                    {variant}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {section.kind === 'moments' && (
        <div className="space-y-4 border-t border-gray-200 pt-4">
          <h4 className="text-sm font-bold text-gray-900">Seek button</h4>
          <p className="text-xs text-gray-500">
            Added to each moment pane after its copy is written. It plays the
            video from that moment.
          </p>
          <div>
            <label className={labelClass}>Button text</label>
            <input
              type="text"
              value={
                section.seekButton?.label ?? RECIPE_DEFAULT_SEEK_BUTTON_LABEL
              }
              onChange={(e) => updateSeekButton({ label: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Style</label>
            <select
              value={seekStyleIndex >= 0 ? String(seekStyleIndex) : 'custom'}
              onChange={(e) => {
                const pair = buttonStyleClasses[Number(e.target.value)];
                if (!pair) return;
                updateSeekButton({
                  buttonClasses: pair[0],
                  buttonHoverClasses: pair[1],
                });
              }}
              className={inputClass}
            >
              {seekStyleIndex < 0 && (
                <option value="custom">Custom (from the recipe file)</option>
              )}
              {buttonStyleOptions.map((name, index) => (
                <option key={name} value={String(index)}>
                  {name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-gray-500">
              The same quick styles a link gets in the page editor, where the
              button can be restyled afterwards.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
