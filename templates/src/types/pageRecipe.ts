// A page recipe: everything needed to generate one type of page from a
// resource. Recipes are stored by the backend as
// recipes/<resourceCategory>/<name>.json and validated there.

export type RecipeSectionKind = 'text' | 'moments' | 'player';

export type RecipeInputSource = 'fullTranscript' | 'moments';

export interface RecipeLLM {
  model?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutSeconds?: number;
}

export interface RecipeDesignRef {
  category: string;
  title: string;
}

export interface RecipeSectionInput {
  source: RecipeInputSource;
  allowedSpanTypes?: string[];
  requiredSpanTypes?: string[];
}

export interface RecipePrompt {
  system: string;
  user_template: string;
}

export interface RecipeSeekButton {
  label: string;
  buttonClasses: Record<string, string[]>;
  buttonHoverClasses: Record<string, string[]>;
}

// One visual break in front of each moment pane, cycling through `variants`
// in order.
export interface RecipeBreaks {
  enabled: boolean;
  variants: string[];
  collection: string;
}

// One building block of a recipe.
//
// A design is the styled container the copy goes into, never the copy itself.
// Every section has one `design`. The striped look of a page comes from the
// recipe's `striping`, not from a second design.
//
// `video` names the player section a text or moments section draws from.
export interface RecipeSection {
  id: string;
  label: string;
  kind: RecipeSectionKind;
  video?: string;
  input?: RecipeSectionInput;
  prompt?: RecipePrompt;
  design?: RecipeDesignRef;
  // No longer read: a recipe written before striping may still carry it.
  alternateDesign?: RecipeDesignRef;
  llm?: RecipeLLM;
  verbatimSpanTypes?: string[];
  // The button the wizard adds to each moment pane. Never generated copy.
  seekButton?: RecipeSeekButton;
  breaks?: RecipeBreaks;
}

export interface PageRecipe {
  id: string;
  title: string;
  version: number;
  source: { resourceCategory: string };
  llm?: RecipeLLM;
  // The two colours a page made from the recipe is striped with. Without it
  // the page is not striped.
  striping?: RecipeStriping;
  sections: RecipeSection[];
}

export interface RecipeStriping {
  colours: [string, string];
}

// One validation finding. `field` is the JSON path into the recipe; `message`
// is shown to the user as is.
export interface RecipeValidationItem {
  field: string;
  message: string;
}

// Errors block a save and a run; warnings never block.
export interface RecipeValidation {
  errors: RecipeValidationItem[];
  warnings: RecipeValidationItem[];
}

/** One row from GET /api/v1/recipes/templates (merged manifests). */
export interface RecipeListEntry {
  name: string;
  adminTitle: string;
}

export interface RecipePreviewResponse {
  html: string;
  requestId: string;
}

// The body of POST /api/v1/recipes/run-section.
export interface RecipeRunRequest {
  resourceId: string;
  // "<category>/<name>"
  recipe: string;
  sectionId: string;
  // A moments section: the moment, and its place among the chosen moments.
  momentId?: string;
  momentIndex?: number;
  momentCount?: number;
  shellJson: string;
  // Replaces the section's user template for this run only.
  userTemplateOverride?: string;
}

// `warnings` never block. `field` is the span type a warning is about.
// `inputHash` says what the transcript gave this instance: a different hash
// later means its words or selections changed.
export interface RecipeRunResponse {
  html: string;
  warnings: RecipeValidationItem[];
  requestId: string;
  inputHash: string;
  // What wrote the copy, as the backend names them ('' from a backend older
  // than 2.17.0). Kept in the pane's record of what made it.
  vendor: string;
  model: string;
}

// One instance in POST /api/v1/recipes/input-hashes: a text section, or one
// moment of a moments section. An answer carries its current hash, or why it
// has none (a deleted moment, a section the recipe no longer has).
export interface RecipeInputHashItem {
  sectionId: string;
  momentId?: string;
  inputHash?: string;
  error?: string;
}

// The page record of a story: the page meta key `story`. It says what the
// page was made from, so the wizard can be opened on it again.
export const STORY_META_KEY = 'story';

export interface StoryInstanceRecord {
  sectionId: string;
  // A moment's id; absent for a text section.
  momentId?: string;
  // The pane the instance was written into.
  paneId: string;
  // The break the wizard put in front of it, when it did.
  breakPaneId?: string;
  // The user's edit of the prompt for this instance.
  override?: string;
  inputHash: string;
  writtenAt: string;
}

export interface StoryRecord {
  version: 1;
  // The video resource.
  resourceId: string;
  // "<category>/<name>"
  recipe: string;
  playerPaneId?: string;
  // By the section id (a text section) or the moment id.
  instances: Record<string, StoryInstanceRecord>;
}

// Reads a page's `story` meta value. Anything that is not a version 1 record
// is no record.
export function parseStoryRecord(value: unknown): StoryRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<StoryRecord>;
  if (
    record.version !== 1 ||
    typeof record.resourceId !== 'string' ||
    typeof record.recipe !== 'string' ||
    !record.instances ||
    typeof record.instances !== 'object'
  ) {
    return null;
  }
  return record as StoryRecord;
}
