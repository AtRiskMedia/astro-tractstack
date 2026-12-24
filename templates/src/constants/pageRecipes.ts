import { BUNNY_VIDEO_CATEGORY } from '@/constants/bunnyVideo';
import { SPAN_TYPES } from '@/constants/spanTypes';
import { buttonStyleClasses } from '@/constants/buttonStyles';
import { SvgBreaks } from '@/constants/shapes';
import type {
  PageRecipe,
  RecipeInputSource,
  RecipeSection,
  RecipeSectionKind,
} from '@/types/pageRecipe';

// The resource category the Transcripts area edits recipes for.
export const RECIPE_RESOURCE_CATEGORY = BUNNY_VIDEO_CATEGORY;

// Section kinds, each with the input sources it accepts. A kind with no
// sources takes no input and no prompt. This mirrors the backend registry,
// which enforces it.
export const RECIPE_SECTION_KINDS: {
  id: RecipeSectionKind;
  label: string;
  description: string;
  sources: RecipeInputSource[];
}[] = [
  {
    id: 'text',
    label: 'Intro',
    description: 'One pane of AI copy.',
    sources: ['fullTranscript'],
  },
  {
    id: 'moments',
    label: 'Moments',
    description:
      "One pane of AI copy per moment, striped with the recipe's two colours.",
    sources: ['moments'],
  },
  {
    id: 'player',
    label: 'Video player',
    description: 'The video player pane. No AI.',
    sources: [],
  },
];

export const RECIPE_INPUT_SOURCES: { id: RecipeInputSource; label: string }[] =
  [
    { id: 'fullTranscript', label: 'Full transcript' },
    { id: 'moments', label: 'Moments' },
  ];

export function recipeSectionKind(kind: string) {
  return RECIPE_SECTION_KINDS.find((entry) => entry.id === kind);
}

// A recipe has one video for now. Sections already name their video, so
// raising this doesn't reshape recipes. The backend enforces the same cap.
export const RECIPE_MAX_VIDEOS = 1;

export const RECIPE_DEFAULT_SEEK_BUTTON_LABEL = 'Watch this Moment';

// The stripe colours a new recipe starts with.
export const RECIPE_DEFAULT_STRIPING: [string, string] = ['#ffffff', '#f8fafc'];

// A seek button always carries a style, or it wouldn't look clickable. The
// default is the page editor's first quick style, "Plain text inline".
const [DEFAULT_SEEK_CLASSES, DEFAULT_SEEK_HOVER_CLASSES] =
  buttonStyleClasses[0];

// Gives a moments block's seek button the default style when it has none.
export function withSeekButtonStyle(section: RecipeSection): RecipeSection {
  if (section.kind !== 'moments') return section;
  const hasStyle =
    Object.keys(section.seekButton?.buttonClasses || {}).length > 0;
  if (hasStyle) return section;
  return {
    ...section,
    seekButton: {
      label: section.seekButton?.label ?? RECIPE_DEFAULT_SEEK_BUTTON_LABEL,
      buttonClasses: DEFAULT_SEEK_CLASSES,
      buttonHoverClasses: DEFAULT_SEEK_HOVER_CLASSES,
    },
  };
}

export const RECIPE_BREAK_COLLECTION = 'kCz';

// Every break variant of the collection, from the shapes themselves.
export const RECIPE_BREAK_VARIANTS: string[] = Object.keys(SvgBreaks)
  .filter((key) => key.startsWith(RECIPE_BREAK_COLLECTION))
  .map((key) => key.slice(RECIPE_BREAK_COLLECTION.length));

export function isFlippedBreakVariant(variant: string): boolean {
  return Boolean(SvgBreaks[`${RECIPE_BREAK_COLLECTION}${variant}`]?.flipped);
}

export interface RecipePlaceholder {
  name: string;
  description: string;
}

const SHELL_PLACEHOLDER: RecipePlaceholder = {
  name: 'SHELL_JSON',
  description: "The design's colours and default styles, as JSON",
};
const TITLE_PLACEHOLDER: RecipePlaceholder = {
  name: 'VIDEO_TITLE',
  description: "The video's title",
};

// The placeholders a section's prompt can use, by input source.
export function recipePlaceholders(
  source: RecipeInputSource | undefined
): RecipePlaceholder[] {
  switch (source) {
    case 'fullTranscript':
      return [
        SHELL_PLACEHOLDER,
        TITLE_PLACEHOLDER,
        {
          name: 'TRANSCRIPT',
          description:
            'The corrected transcript, paragraphs separated by blank lines',
        },
      ];
    case 'moments':
      return [
        SHELL_PLACEHOLDER,
        TITLE_PLACEHOLDER,
        {
          name: 'RANGE_TEXT',
          description:
            'Everything said in the moment, from its start to its stop, corrected',
        },
        ...SPAN_TYPES.map((spanType) => ({
          name: spanType.placeholder,
          description: `The moment's ${spanType.label.toLowerCase()} selections, one per line`,
        })),
        {
          name: 'MOMENT_INDEX',
          description: "The moment's position, starting at 1",
        },
        { name: 'MOMENT_COUNT', description: 'The number of moments' },
      ];
    default:
      return [];
  }
}

// A new section of the given kind, with that kind's defaults. `video` is the
// id of the player section a text or moments section draws from.
export function createRecipeSection(
  kind: RecipeSectionKind,
  id: string,
  video: string
): RecipeSection {
  switch (kind) {
    case 'player':
      return { id, label: 'Video player', kind };
    case 'moments':
      return {
        id,
        label: 'Moments',
        kind,
        video,
        input: {
          source: 'moments',
          allowedSpanTypes: SPAN_TYPES.map((spanType) => spanType.id),
          requiredSpanTypes: [],
        },
        prompt: { system: '', user_template: '' },
        verbatimSpanTypes: [],
        seekButton: {
          label: RECIPE_DEFAULT_SEEK_BUTTON_LABEL,
          buttonClasses: DEFAULT_SEEK_CLASSES,
          buttonHoverClasses: DEFAULT_SEEK_HOVER_CLASSES,
        },
        breaks: {
          enabled: false,
          variants: [],
          collection: RECIPE_BREAK_COLLECTION,
        },
      };
    default:
      return {
        id,
        label: 'Intro',
        kind: 'text',
        video,
        input: { source: 'fullTranscript' },
        prompt: { system: '', user_template: '' },
      };
  }
}

// A new recipe: the three building blocks of a video page, bound to its one
// video. Their designs and prompts are still to be chosen.
export function createPageRecipe(id: string, title: string): PageRecipe {
  return {
    id,
    title,
    version: 1,
    source: { resourceCategory: RECIPE_RESOURCE_CATEGORY },
    // No model is named: the site's own text service picks its default.
    llm: {
      maxTokens: 2000,
      timeoutSeconds: 90,
    },
    striping: { colours: [...RECIPE_DEFAULT_STRIPING] },
    sections: [
      createRecipeSection('text', 'intro', 'player'),
      createRecipeSection('player', 'player', ''),
      createRecipeSection('moments', 'moments', 'player'),
    ],
  };
}
