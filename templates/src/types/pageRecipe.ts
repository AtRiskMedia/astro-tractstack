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
// Every section has one `design`. A moments section also has an
// `alternateDesign`: its panes start with `design` and flip between the two.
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
  sections: RecipeSection[];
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
export interface RecipeRunResponse {
  html: string;
  warnings: RecipeValidationItem[];
  requestId: string;
}
