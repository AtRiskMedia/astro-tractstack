import { useState, useEffect, useRef, type ChangeEvent } from 'react';
import { recipeHelpers } from '@/utils/api/recipeHelpers';
import { findUniqueSlug, titleToSlug } from '@/utils/helpers';
import {
  RECIPE_RESOURCE_CATEGORY,
  createPageRecipe,
} from '@/constants/pageRecipes';
import RecipeBuilder from './RecipeBuilder';
import type { DesignLibraryConfig } from '@/types/tractstack';
import type { PageRecipe, RecipeListEntry } from '@/types/pageRecipe';

interface RecipeListProps {
  designLibrary: DesignLibraryConfig;
}

interface EditingRecipe {
  category: string;
  name: string;
  // Set for a new, duplicated or imported recipe: not stored until Save.
  initialRecipe?: PageRecipe;
}

export default function RecipeList({ designLibrary }: RecipeListProps) {
  const [recipes, setRecipes] = useState<Record<string, RecipeListEntry[]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [editingRecipe, setEditingRecipe] = useState<EditingRecipe | null>(
    null
  );
  const importInputRef = useRef<HTMLInputElement>(null);

  const category = RECIPE_RESOURCE_CATEGORY;
  const entries = recipes[category] || [];

  useEffect(() => {
    loadRecipes();
  }, []);

  const loadRecipes = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const data = await recipeHelpers.getRecipes();
      setRecipes(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load recipes');
    } finally {
      setIsLoading(false);
    }
  };

  // A new recipe's file name comes from its title, unique in this category.
  const uniqueName = (title: string) =>
    findUniqueSlug(
      titleToSlug(title),
      entries.map((entry) => entry.name)
    );

  const handleCreate = () => {
    const title = newTitle.trim();
    if (!title) return;
    const name = uniqueName(title);
    setActionError(null);
    setNewTitle('');
    setEditingRecipe({
      category,
      name,
      initialRecipe: createPageRecipe(name, title),
    });
  };

  const handleDuplicate = async (entry: RecipeListEntry) => {
    try {
      setBusyName(entry.name);
      setActionError(null);
      const { recipe } = await recipeHelpers.getRecipe(category, entry.name);
      const title = `${recipe.title || entry.adminTitle} copy`;
      const name = uniqueName(title);
      setEditingRecipe({
        category,
        name,
        initialRecipe: { ...recipe, id: name, title },
      });
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to duplicate recipe'
      );
    } finally {
      setBusyName(null);
    }
  };

  const handleExport = async (entry: RecipeListEntry) => {
    try {
      setBusyName(entry.name);
      setActionError(null);
      const { recipe } = await recipeHelpers.getRecipe(category, entry.name);
      const blob = new Blob([JSON.stringify(recipe, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${entry.name}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to export recipe'
      );
    } finally {
      setBusyName(null);
    }
  };

  const handleDelete = async (entry: RecipeListEntry) => {
    if (
      !window.confirm(
        `Delete the recipe "${entry.adminTitle}"? This cannot be undone.`
      )
    ) {
      return;
    }
    try {
      setBusyName(entry.name);
      setActionError(null);
      await recipeHelpers.deleteRecipe(category, entry.name);
      await loadRecipes();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to delete recipe'
      );
    } finally {
      setBusyName(null);
    }
  };

  // Import loads the file into the builder; nothing is stored until Save.
  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setActionError(null);
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('The file does not hold a recipe.');
      }
      const title =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim()
          : file.name.replace(/\.json$/i, '');
      const name = uniqueName(title);
      setEditingRecipe({
        category,
        name,
        initialRecipe: {
          ...parsed,
          id: name,
          title,
          sections: Array.isArray(parsed.sections) ? parsed.sections : [],
        } as PageRecipe,
      });
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Could not import "${file.name}": ${err.message}`
          : `Could not import "${file.name}".`
      );
    }
  };

  if (editingRecipe) {
    return (
      <RecipeBuilder
        category={editingRecipe.category}
        recipeName={editingRecipe.name}
        initialRecipe={editingRecipe.initialRecipe}
        designLibrary={designLibrary}
        onClose={() => {
          setEditingRecipe(null);
          void loadRecipes();
        }}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-cyan-600" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
        {error}
      </div>
    );
  }

  const actionClass =
    'rounded-md bg-white font-bold text-cyan-600 hover:text-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:ring-offset-2 disabled:opacity-50';

  return (
    <div className="space-y-8">
      {actionError && (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-gray-200 bg-white p-4">
        <div className="min-w-0 flex-1">
          <label className="mb-1 block text-xs font-bold text-gray-700">
            New recipe title
          </label>
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="Sermon highlights"
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-cyan-500 focus:ring-cyan-500"
          />
        </div>
        <button
          onClick={handleCreate}
          disabled={!newTitle.trim()}
          className="rounded-md bg-cyan-600 px-4 py-2 text-sm font-bold text-white hover:bg-cyan-500 disabled:opacity-50"
        >
          Create
        </button>
        <button
          onClick={() => importInputRef.current?.click()}
          className="rounded-md bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700 hover:bg-gray-200"
        >
          Import JSON
        </button>
        <input
          ref={importInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImportFile}
          className="hidden"
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
          <h3 className="text-sm font-bold text-gray-900">{category}</h3>
        </div>
        {entries.length === 0 ? (
          <p className="px-4 py-6 text-sm text-gray-500">
            No recipes yet. Create one above, or import a recipe file.
          </p>
        ) : (
          <ul className="divide-y divide-gray-200">
            {entries.map((entry) => (
              <li
                key={entry.name}
                className="flex items-center justify-between px-4 py-4 md:px-6"
              >
                <div className="flex min-w-0 flex-col">
                  <p className="truncate text-sm font-bold text-gray-900">
                    {entry.adminTitle}
                  </p>
                  <p className="truncate text-xs text-gray-500">
                    {entry.name}.json
                  </p>
                </div>
                <div className="ml-4 flex flex-shrink-0 gap-4 text-sm">
                  <button
                    onClick={() =>
                      setEditingRecipe({ category, name: entry.name })
                    }
                    disabled={busyName === entry.name}
                    className={actionClass}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => handleDuplicate(entry)}
                    disabled={busyName === entry.name}
                    className={actionClass}
                  >
                    Duplicate
                  </button>
                  <button
                    onClick={() => handleExport(entry)}
                    disabled={busyName === entry.name}
                    className={actionClass}
                  >
                    Export
                  </button>
                  <button
                    onClick={() => handleDelete(entry)}
                    disabled={busyName === entry.name}
                    className="rounded-md bg-white font-bold text-red-600 hover:text-red-500 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
