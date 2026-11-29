import { useEffect, useState, type ChangeEvent } from 'react';
import CheckIcon from '@heroicons/react/24/outline/CheckIcon';
import { reservedSlugs } from '@/constants';
import { RECIPE_RESOURCE_CATEGORY } from '@/constants/pageRecipes';
import { formatVideoLength } from '@/constants/bunnyVideo';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import { findUniqueSlug, titleToSlug } from '@/utils/helpers';
import type { ResourceConfig } from '@/types/tractstack';
import type {
  PageRecipe,
  RecipeListEntry,
  RecipeValidation,
} from '@/types/pageRecipe';

// What the wizard is started with.
export interface VideoPageSetupResult {
  resource: ResourceConfig;
  // "<category>/<name>"
  recipeRef: string;
  recipe: PageRecipe;
  title: string;
  slug: string;
}

interface VideoPageSetupProps {
  // The videos a page can be made from: transcribed, with at least one
  // moment, and without a page yet.
  videos: ResourceConfig[];
  recipes: RecipeListEntry[];
  // Every page and pane slug in use.
  existingSlugs: string[];
  homeSlug: string;
  preselectedResourceId: string | null;
  onStart: (setup: VideoPageSetupResult) => void;
}

const TITLE_MIN = 5;
const TITLE_MAX = 70;
const SLUG_MIN = 3;
const SLUG_MAX = 75;

// The rules a new page's slug must meet, as the editor's slug panel applies
// them. Returns what is wrong, or null.
export function videoPageSlugError(
  slug: string,
  existingSlugs: string[],
  homeSlug: string
): string | null {
  if (slug.length < SLUG_MIN) {
    return `The slug needs at least ${SLUG_MIN} characters`;
  }
  if (reservedSlugs.includes(slug)) {
    return 'This URL is reserved and cannot be used';
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return 'Slug must start and end with letters or numbers, and no consecutive hyphens';
  }
  if (slug === homeSlug || existingSlugs.includes(slug)) {
    return 'This slug is already in use';
  }
  return null;
}

const inputClass =
  'w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-cyan-700 focus:ring-cyan-700';
const labelClass = 'mb-1 block text-sm font-bold text-gray-700';

// The three choices made before the wizard opens: the video, the page's title
// and slug, and the page recipe.
export default function VideoPageSetup({
  videos,
  recipes,
  existingSlugs,
  homeSlug,
  preselectedResourceId,
  onStart,
}: VideoPageSetupProps) {
  const [resourceId, setResourceId] = useState('');
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  // Once the slug is typed by hand it stops following the title.
  const [slugEdited, setSlugEdited] = useState(false);

  const [recipeName, setRecipeName] = useState('');
  const [recipe, setRecipe] = useState<PageRecipe | null>(null);
  const [validation, setValidation] = useState<RecipeValidation | null>(null);
  const [isLoadingRecipe, setIsLoadingRecipe] = useState(false);
  const [recipeError, setRecipeError] = useState<string | null>(null);

  const resource = videos.find((video) => video.id === resourceId) || null;

  const slugFromTitle = (value: string) =>
    findUniqueSlug(titleToSlug(value), [
      ...existingSlugs,
      ...reservedSlugs,
      homeSlug,
    ]);

  const selectVideo = (video: ResourceConfig) => {
    setResourceId(video.id);
    // The title starts as the video's title, and the slug follows it.
    const nextTitle = (video.title || '').slice(0, TITLE_MAX);
    setTitle(nextTitle);
    setSlug(slugFromTitle(nextTitle));
    setSlugEdited(false);
  };

  // Arriving from a video's row selects that video.
  useEffect(() => {
    if (!preselectedResourceId || preselectedResourceId === resourceId) return;
    const video = videos.find((item) => item.id === preselectedResourceId);
    if (video) selectVideo(video);
  }, [preselectedResourceId, videos]);

  // With a single recipe there is nothing to pick.
  useEffect(() => {
    if (!recipeName && recipes.length === 1) setRecipeName(recipes[0].name);
  }, [recipes, recipeName]);

  useEffect(() => {
    setRecipe(null);
    setValidation(null);
    setRecipeError(null);
    if (!recipeName) return;

    let cancelled = false;
    setIsLoadingRecipe(true);
    recipeHelpers
      .getRecipe(RECIPE_RESOURCE_CATEGORY, recipeName)
      .then((loaded) => {
        if (cancelled) return;
        setRecipe(loaded.recipe);
        setValidation(loaded.validation);
      })
      .catch((error) => {
        if (cancelled) return;
        setRecipeError(
          error instanceof Error ? error.message : 'Failed to load the recipe'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingRecipe(false);
      });
    return () => {
      cancelled = true;
    };
  }, [recipeName]);

  const handleTitleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextTitle = event.target.value;
    if (nextTitle.length > TITLE_MAX) return;
    setTitle(nextTitle);
    if (!slugEdited) setSlug(slugFromTitle(nextTitle));
  };

  const handleSlugChange = (event: ChangeEvent<HTMLInputElement>) => {
    const nextSlug = event.target.value
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '');
    if (nextSlug.length > SLUG_MAX) return;
    setSlug(nextSlug);
    setSlugEdited(true);
  };

  const trimmedTitle = title.trim();
  const titleError =
    trimmedTitle.length < TITLE_MIN
      ? `The title needs at least ${TITLE_MIN} characters`
      : null;
  const slugError = videoPageSlugError(slug, existingSlugs, homeSlug);
  const recipeErrors = validation?.errors || [];
  const recipeWarnings = validation?.warnings || [];

  const canStart =
    !!resource &&
    !titleError &&
    !slugError &&
    !!recipe &&
    recipeErrors.length === 0;

  const handleStart = () => {
    if (!canStart || !resource || !recipe) return;
    onStart({
      resource,
      recipeRef: `${RECIPE_RESOURCE_CATEGORY}/${recipeName}`,
      recipe,
      title: trimmedTitle,
      slug,
    });
  };

  if (videos.length === 0) {
    return (
      <p className="rounded-md bg-gray-50 p-4 text-sm text-gray-600">
        Every video that has moments already has a page. Open a video's page
        from the Imported tab.
      </p>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <h3 className="mb-3 text-lg font-bold text-gray-900">1. Video</h3>
        <ul className="divide-y divide-gray-200 overflow-hidden rounded-md border border-gray-200">
          {videos.map((video) => {
            const payload = video.optionsPayload || {};
            const thumbnailUrl =
              typeof payload.thumbnailUrl === 'string'
                ? payload.thumbnailUrl
                : '';
            const selected = video.id === resourceId;
            return (
              <li key={video.id}>
                <button
                  type="button"
                  onClick={() => selectVideo(video)}
                  aria-pressed={selected}
                  className={`flex w-full items-center gap-3 px-4 py-3 text-left ${
                    selected ? 'bg-cyan-50' : 'bg-white hover:bg-gray-50'
                  }`}
                >
                  {thumbnailUrl ? (
                    <img
                      src={thumbnailUrl}
                      alt=""
                      loading="lazy"
                      className="h-12 w-20 flex-shrink-0 rounded bg-gray-100 object-cover"
                    />
                  ) : (
                    <div className="h-12 w-20 flex-shrink-0 rounded bg-gray-100" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-gray-900">
                      {video.title}
                    </span>
                    <span className="block text-xs text-gray-500">
                      {formatVideoLength(payload.lengthSeconds)}
                    </span>
                  </span>
                  {selected && (
                    <CheckIcon className="h-5 w-5 flex-shrink-0 text-cyan-600" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {resource && (
        <section>
          <h3 className="mb-3 text-lg font-bold text-gray-900">
            2. Page title and slug
          </h3>
          <div className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="video-page-title">
                Page title
              </label>
              <input
                id="video-page-title"
                type="text"
                value={title}
                onChange={handleTitleChange}
                className={inputClass}
              />
              <p
                className={`mt-1 text-xs ${
                  titleError ? 'text-red-600' : 'text-gray-500'
                }`}
              >
                {titleError || `${title.length}/${TITLE_MAX} characters`}
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="video-page-slug">
                Slug
              </label>
              <input
                id="video-page-slug"
                type="text"
                value={slug}
                onChange={handleSlugChange}
                className={inputClass}
              />
              <p
                className={`mt-1 text-xs ${
                  slugError ? 'text-red-600' : 'text-gray-500'
                }`}
              >
                {slugError || `The page's address will be /${slug}`}
              </p>
            </div>
          </div>
        </section>
      )}

      {resource && (
        <section>
          <h3 className="mb-3 text-lg font-bold text-gray-900">
            3. Page recipe
          </h3>
          <select
            value={recipeName}
            onChange={(event) => setRecipeName(event.target.value)}
            className={inputClass}
            aria-label="Page recipe"
          >
            <option value="">Choose a page recipe</option>
            {recipes.map((entry) => (
              <option key={entry.name} value={entry.name}>
                {entry.adminTitle || entry.name}
              </option>
            ))}
          </select>

          {isLoadingRecipe && (
            <p className="mt-2 text-sm text-gray-500">Loading the recipe...</p>
          )}
          {recipeError && (
            <p className="mt-2 text-sm font-bold text-red-600">{recipeError}</p>
          )}
          {recipeErrors.length > 0 && (
            <div className="mt-3 rounded-md bg-red-50 p-4 text-sm text-red-700">
              <p className="font-bold">
                This recipe has errors and can't be used until they are fixed in
                the Page recipes tab:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {recipeErrors.map((item, index) => (
                  <li key={`${item.field}-${index}`}>{item.message}</li>
                ))}
              </ul>
            </div>
          )}
          {recipeErrors.length === 0 && recipeWarnings.length > 0 && (
            <div className="mt-3 rounded-md bg-amber-50 p-4 text-sm text-amber-800">
              <ul className="list-disc space-y-1 pl-5">
                {recipeWarnings.map((item, index) => (
                  <li key={`${item.field}-${index}`}>{item.message}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {resource && (
        <div className="border-t border-gray-200 pt-4">
          <button
            type="button"
            onClick={handleStart}
            disabled={!canStart}
            className="inline-flex items-center rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Start
          </button>
        </div>
      )}
    </div>
  );
}
