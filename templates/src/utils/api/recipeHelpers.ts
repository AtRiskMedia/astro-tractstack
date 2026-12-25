import { TractStackAPI } from '../api';
import type {
  PageRecipe,
  RecipeInputHashItem,
  RecipeLLM,
  RecipeListEntry,
  RecipePreviewResponse,
  RecipeRunRequest,
  RecipeRunResponse,
  RecipeSection,
  RecipeValidation,
} from '@/types/pageRecipe';
import { llmErrorMessage } from '@/utils/compositor/llmErrors';
import { parseAiCopyHtml } from '@/utils/compositor/aiPaneParser';
import { ingestWarnings } from '@/utils/compositor/ingestReport';

const getApi = () => {
  return new TractStackAPI(
    typeof window !== 'undefined'
      ? (window as any).TRACTSTACK_CONFIG?.tenantId || 'default'
      : 'default'
  );
};

// Thrown by saveRecipe when the backend refuses the recipe: nothing was stored,
// and `validation` says why.
export class RecipeValidationError extends Error {
  validation: RecipeValidation;

  constructor(message: string, validation: RecipeValidation) {
    super(message);
    this.name = 'RecipeValidationError';
    this.validation = validation;
  }
}

export const recipeHelpers = {
  getRecipes: async (): Promise<Record<string, RecipeListEntry[]>> => {
    const api = getApi();
    const response = await api.get<Record<string, RecipeListEntry[]>>(
      '/api/v1/recipes/templates'
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to fetch recipes');
    }
    return response.data;
  },

  getRecipe: async (
    category: string,
    name: string
  ): Promise<{ recipe: PageRecipe; validation: RecipeValidation }> => {
    const api = getApi();
    const response = await api.get<{
      recipe: PageRecipe;
      validation: RecipeValidation;
    }>(`/api/v1/recipes/templates/${category}/${name}`);
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to fetch recipe');
    }
    return response.data;
  },

  // Validates, then saves. Returns the validation of the saved recipe (it can
  // still carry warnings). A refused save throws RecipeValidationError.
  saveRecipe: async (
    category: string,
    name: string,
    recipe: PageRecipe
  ): Promise<RecipeValidation> => {
    const api = getApi();
    const response = await api.post<{ validation: RecipeValidation }>(
      `/api/v1/recipes/templates/${category}/${name}`,
      recipe
    );
    if (!response.success) {
      // A failed request keeps only the body's `error` and `data`.
      const validation = response.data?.validation;
      if (validation) {
        throw new RecipeValidationError(
          response.error || 'Validation failed',
          validation
        );
      }
      throw new Error(response.error || 'Failed to save recipe');
    }
    return response.data?.validation || { errors: [], warnings: [] };
  },

  deleteRecipe: async (category: string, name: string): Promise<void> => {
    const api = getApi();
    const response = await api.request(
      `/api/v1/recipes/templates/${category}/${name}`,
      { method: 'DELETE' }
    );
    if (!response.success) {
      throw new Error(response.error || 'Failed to delete recipe');
    }
  },

  // Test-runs one section's prompt against sample values. Nothing is saved.
  previewSection: async (
    section: RecipeSection,
    llm: RecipeLLM | undefined,
    values: Record<string, string>,
    shellJson: string
  ): Promise<RecipePreviewResponse> => {
    const api = getApi();
    const response = await api.post<RecipePreviewResponse>(
      '/api/v1/recipes/preview',
      { section, llm: llm || {}, values, shellJson }
    );
    if (!response.success || !response.data) {
      throw new Error(llmErrorMessage(response.error) || 'Test-run failed');
    }
    return response.data;
  },

  // Generates the copy of one instance of a stored recipe's section for a
  // video: the whole of a text section, or one moment of a moments section.
  // Only ids and the design shell are sent; the backend reads the transcript.
  runSection: async (request: RecipeRunRequest): Promise<RecipeRunResponse> => {
    const api = getApi();
    const response = await api.post<RecipeRunResponse>(
      '/api/v1/recipes/run-section',
      request
    );
    if (!response.success || !response.data) {
      throw new Error(llmErrorMessage(response.error) || 'Generation failed');
    }
    const html = response.data.html || '';
    // What the parser will not keep from this copy, said beside the backend's
    // own warnings. A recipe's design is the container, so the copy is read the
    // way buildCopyPane reads it.
    const lost = ingestWarnings(
      parseAiCopyHtml(html, 'recipe-check', { container: {} }).report
    ).map((message) => ({ field: 'copy', message }));
    return {
      html,
      warnings: [...(response.data.warnings || []), ...lost],
      requestId: response.data.requestId || '',
      inputHash: response.data.inputHash || '',
      vendor: response.data.vendor || '',
      model: response.data.model || '',
    };
  },

  // The current input hash of each instance, in the order asked: what its
  // copy would be written from now. No model is called and nothing is saved.
  inputHashes: async (
    resourceId: string,
    recipe: string,
    items: RecipeInputHashItem[]
  ): Promise<RecipeInputHashItem[]> => {
    if (items.length === 0) return [];
    const api = getApi();
    const response = await api.post<{ hashes: RecipeInputHashItem[] }>(
      '/api/v1/recipes/input-hashes',
      { resourceId, recipe, items }
    );
    if (!response.success || !response.data) {
      throw new Error(response.error || 'Failed to read the transcript');
    }
    return response.data.hashes || [];
  },
};
