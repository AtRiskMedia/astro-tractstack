import { ulid } from 'ulid';
import type {
  TemplatePane,
  TemplateNode,
  TemplateMarkdown,
  ParentClassesPayload,
  DefaultClasses,
  ResponsiveClasses,
  ButtonPayload,
  GridLayoutNode,
} from '@/types/compositorTypes';
import { isDeepEqual } from '@/utils/helpers';
import { tailwindClasses } from '@/utils/compositor/tailwindClasses';
import { tailwindToHex } from '@/utils/compositor/tailwindColors';
import { paneHeadingTag } from '@/utils/compositor/markdownCopy';
import { safeHref } from '@/utils/safeUrl';
import {
  emptyReport,
  mergeReports,
  note,
  type IngestReport,
} from '@/utils/compositor/ingestReport';

type LLMShellLayer = {
  mobile?: string;
  tablet?: string;
  desktop?: string;
};

type LLMColumnLayer = {
  gridClasses: {
    mobile?: string;
    tablet?: string;
    desktop?: string;
  };
};

type LLMDefaultClasses = {
  [tagName: string]: {
    mobile?: string;
    tablet?: string;
    desktop?: string;
  };
};

export type ShellJson = {
  bgColour: string;
  parentClasses: LLMShellLayer[];
  defaultClasses: LLMDefaultClasses;
  columns?: LLMColumnLayer[];
};

// The shape of a shell reply, as a JSON schema the model's reply is held to.
// It says what parseAiPane reads; a schema cannot limit which classes a string
// holds, so those are still checked class by class.
//
// All three sizes are required in every layer (an empty string says "nothing
// changes here"). Claude refuses a schema with more than 24 optional fields,
// and optional sizes in every layer passed that: the two-column shell had 26.
// A test counts them.
const SHELL_LAYER_SCHEMA = {
  type: 'object',
  properties: {
    mobile: { type: 'string' },
    tablet: { type: 'string' },
    desktop: { type: 'string' },
  },
  required: ['mobile', 'tablet', 'desktop'],
  additionalProperties: false,
};

const SHELL_DEFAULT_TAGS = ['h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'a'];

const shellSchemaProperties = {
  bgColour: { type: 'string' },
  parentClasses: { type: 'array', items: SHELL_LAYER_SCHEMA },
  defaultClasses: {
    type: 'object',
    properties: Object.fromEntries(
      SHELL_DEFAULT_TAGS.map((tag) => [tag, SHELL_LAYER_SCHEMA])
    ),
    required: ['h2', 'p'],
    additionalProperties: false,
  },
};

export const SHELL_SCHEMA = {
  type: 'object',
  properties: shellSchemaProperties,
  required: ['bgColour', 'parentClasses', 'defaultClasses'],
  additionalProperties: false,
};

export const SHELL_SCHEMA_2COLS = {
  type: 'object',
  properties: {
    ...shellSchemaProperties,
    columns: {
      type: 'array',
      items: {
        type: 'object',
        properties: { gridClasses: SHELL_LAYER_SCHEMA },
        required: ['gridClasses'],
        additionalProperties: false,
      },
    },
  },
  required: ['bgColour', 'parentClasses', 'defaultClasses', 'columns'],
  additionalProperties: false,
};

type ParsedNode = {
  flatNode: TemplateNode;
  responsiveClasses: ResponsiveClasses;
};

type DefaultClassValue = {
  mobile: Record<string, string>;
  tablet: Record<string, string>;
  desktop: Record<string, string>;
};

type ClassLookupValue = {
  key: string;
  value: string;
  viewport: 'mobile' | 'tablet' | 'desktop';
};

let RESPONSIVE_CLASS_LOOKUP: Map<string, ClassLookupValue> | null = null;
let BUTTON_CLASS_LOOKUP: Map<string, { key: string; value: string }> | null =
  null;

export const ALLOWED_TAGS = new Set([
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'h4',
  'p',
  'span',
  'em',
  'strong',
  'button',
  'a',
]);

// Tags that open a block. Text and inline tags that reach the top of a pane
// without one are put in a paragraph.
const BLOCK_TAGS = new Set(['ul', 'ol', 'li', 'h2', 'h3', 'h4', 'p']);

// Tags a standard pane cannot hold and that carry nothing to keep: dropped with
// whatever is inside them.
const DROPPED_TAGS = new Set([
  'img',
  'picture',
  'iframe',
  'video',
  'audio',
  'svg',
  'canvas',
  'script',
  'style',
  'input',
  'select',
  'textarea',
]);

// Tags a standard pane cannot hold but whose text is kept: unwrapped, and
// reported, because their structure is lost.
const LOSSY_UNWRAPPED_TAGS = new Set(['table', 'form']);

// A pane's background colour is written straight into a style attribute, so it
// must be a colour and nothing else: a hex colour, an rgb() or hsl() call, a
// CSS variable, or a named colour. The Go renderer applies the same rule.
const BG_COLOUR = new RegExp(
  '^(?:#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})' +
    '|(?:rgb|rgba|hsl|hsla)\\([0-9.,%/ ]+\\)' +
    '|var\\(--[a-zA-Z0-9-]+\\)' +
    '|[a-zA-Z]{1,30})$'
);

export const isPaneColour = (value: unknown): value is string =>
  typeof value === 'string' && BG_COLOUR.test(value.trim());

const DEAD_BREAKPOINT = /^(sm|lg|2xl):/;

export function buildResponsiveClassLookup(): Map<string, ClassLookupValue> {
  if (RESPONSIVE_CLASS_LOOKUP) {
    return RESPONSIVE_CLASS_LOOKUP;
  }

  const classMap = new Map<string, ClassLookupValue>();
  const viewports: Array<{
    prefix: string;
    key: 'mobile' | 'tablet' | 'desktop';
  }> = [
    { prefix: '', key: 'mobile' },
    { prefix: 'md:', key: 'tablet' },
    { prefix: 'xl:', key: 'desktop' },
  ];

  for (const tailwindKey in tailwindClasses) {
    const def = tailwindClasses[tailwindKey];
    const classKey = tailwindKey;

    def.values.forEach((value) => {
      const className = def.useKeyAsClass ? value : `${def.prefix}${value}`;
      viewports.forEach((vp) => {
        const fullClassName = `${vp.prefix}${className}`;
        classMap.set(fullClassName, {
          key: classKey,
          value: value,
          viewport: vp.key,
        });
      });
    });

    if (def.allowNegative) {
      def.values.forEach((value) => {
        if (value === '0') return;
        const className = def.useKeyAsClass ? value : `${def.prefix}${value}`;
        viewports.forEach((vp) => {
          const fullClassName = `${vp.prefix}-${className}`;
          classMap.set(fullClassName, {
            key: classKey,
            value: `-${value}`,
            viewport: vp.key,
          });
        });
      });
    }
  }
  RESPONSIVE_CLASS_LOOKUP = classMap;
  return classMap;
}

export function buildButtonClassLookup(): Map<
  string,
  { key: string; value: string }
> {
  if (BUTTON_CLASS_LOOKUP) {
    return BUTTON_CLASS_LOOKUP;
  }

  const classMap = new Map<string, { key: string; value: string }>();

  for (const tailwindKey in tailwindClasses) {
    const def = tailwindClasses[tailwindKey];
    const classKey = tailwindKey;

    def.values.forEach((value) => {
      const className = def.useKeyAsClass ? value : `${def.prefix}${value}`;
      classMap.set(className, {
        key: classKey,
        value: value,
      });
    });

    if (def.allowNegative) {
      def.values.forEach((value) => {
        if (value === '0') return;
        const className = def.useKeyAsClass ? value : `${def.prefix}${value}`;
        classMap.set(`-${className}`, {
          key: classKey,
          value: `-${value}`,
        });
      });
    }
  }
  BUTTON_CLASS_LOOKUP = classMap;
  return classMap;
}

function sanitizeResponsiveClasses(
  classString: string | null | undefined,
  report: IngestReport
): ResponsiveClasses {
  const responsive: ResponsiveClasses = {};

  if (!classString) {
    return responsive;
  }

  const classMap = buildResponsiveClassLookup();
  const classes = classString.split(/\s+/).filter(Boolean);

  classes.forEach((className) => {
    const lookup = classMap.get(className);
    if (lookup) {
      if (!responsive[lookup.viewport]) {
        responsive[lookup.viewport] = {};
      }
      responsive[lookup.viewport]![lookup.key] = lookup.value;
    } else {
      note(report, 'class-dropped', className);
    }
  });

  return responsive;
}

function sanitizeButtonClasses(
  classString: string | null | undefined,
  report: IngestReport
): ButtonPayload {
  const buttonPayload: ButtonPayload = {
    buttonClasses: {},
    buttonHoverClasses: {},
    callbackPayload: '',
  };

  if (!classString) {
    return buttonPayload;
  }

  const classMap = buildButtonClassLookup();
  const classes = classString.split(/\s+/).filter(Boolean);

  classes.forEach((className) => {
    let targetClasses = buttonPayload.buttonClasses;
    let cleanClassName = className;

    if (className.startsWith('hover:')) {
      targetClasses = buttonPayload.buttonHoverClasses;
      cleanClassName = className.substring(6);
    }

    const lookup = classMap.get(cleanClassName);
    if (lookup) {
      if (!targetClasses[lookup.key]) {
        targetClasses[lookup.key] = [];
      }
      targetClasses[lookup.key]!.push(lookup.value);
    } else {
      // A button takes base and hover: classes only, so md: and xl: land here too.
      note(report, 'class-dropped', className);
    }
  });

  return buttonPayload;
}

// What one walk of a reply carries: the nodes so far, the report, and the
// paragraph that loose text at the top of the pane is being gathered into.
type Walk = {
  parsedNodes: ParsedNode[];
  markdownId: string;
  report: IngestReport;
  looseParagraphId: string | null;
};

// The parent for text or an inline tag. At the top of the pane that is a
// paragraph made for it (shared by what follows, until a block starts), so no
// text is stored bare under the pane.
function inlineParent(walk: Walk, parentId: string): string {
  if (parentId !== walk.markdownId) return parentId;
  if (!walk.looseParagraphId) {
    const paragraphId = ulid();
    walk.parsedNodes.push({
      flatNode: {
        id: paragraphId,
        nodeType: 'TagElement',
        parentId: walk.markdownId,
        tagName: 'p',
      },
      responsiveClasses: {},
    });
    walk.looseParagraphId = paragraphId;
    note(walk.report, 'text-wrapped');
  }
  return walk.looseParagraphId;
}

function walkDom(domNode: Node, parentId: string, walk: Walk) {
  const { parsedNodes, markdownId, report } = walk;

  if (domNode.nodeType === Node.TEXT_NODE) {
    const copy = domNode.textContent || '';
    const trimmedCopy = copy.replace(/\s+/g, ' ').trim();

    if (trimmedCopy.length > 0) {
      let finalCopy = copy.replace(/\s+/g, ' ');
      if (copy.startsWith(' ') && domNode.previousSibling) {
        finalCopy = ' ' + finalCopy.trimStart();
      }
      if (copy.endsWith(' ') && domNode.nextSibling) {
        finalCopy = finalCopy.trimEnd() + ' ';
      }

      const textNode: TemplateNode = {
        id: ulid(),
        nodeType: 'TagElement',
        parentId: inlineParent(walk, parentId),
        tagName: 'text',
        copy: finalCopy,
      };
      parsedNodes.push({
        flatNode: textNode,
        responsiveClasses: {},
      });
    }
    return;
  }

  if (domNode.nodeType !== Node.ELEMENT_NODE) {
    return;
  }

  const el = domNode as Element;
  // A pane's headings are h2 to h4, whatever level the copy was written with.
  const headingLevel = /^h([1-6])$/.exec(el.tagName.toLowerCase());
  const tagName = headingLevel
    ? paneHeadingTag(Number(headingLevel[1]))
    : el.tagName.toLowerCase();

  if (!ALLOWED_TAGS.has(tagName)) {
    if (DROPPED_TAGS.has(tagName)) {
      note(report, 'tag-dropped', tagName);
      return;
    }
    if (LOSSY_UNWRAPPED_TAGS.has(tagName)) {
      note(report, 'tag-dropped', tagName);
    } else if (tagName !== 'br') {
      note(report, 'tag-unwrapped', tagName);
    }
    el.childNodes.forEach((child) => walkDom(child, parentId, walk));
    return;
  }

  if (tagName === 'button') {
    let finalParentId = parentId;

    const parentDomEl = el.parentNode as Element;
    const parentTagName = parentDomEl?.tagName?.toLowerCase();

    if (parentId === markdownId || parentTagName === 'li') {
      const pNodeId = ulid();
      const pNode: TemplateNode = {
        id: pNodeId,
        nodeType: 'TagElement',
        parentId: parentId,
        tagName: 'p',
      };
      parsedNodes.push({
        flatNode: pNode,
        responsiveClasses: {},
      });
      finalParentId = pNodeId;
      // A button has a paragraph of its own; loose text after it starts another.
      if (parentId === markdownId) walk.looseParagraphId = null;
    }

    const buttonPayload = sanitizeButtonClasses(
      el.getAttribute('class'),
      report
    );

    const flatNode: TemplateNode = {
      id: ulid(),
      nodeType: 'TagElement',
      parentId: finalParentId,
      tagName: 'a',
      href: '#',
      buttonPayload: {
        ...buttonPayload,
        callbackPayload: '',
      },
    };

    parsedNodes.push({
      flatNode,
      responsiveClasses: {},
    });

    el.childNodes.forEach((child) => walkDom(child, flatNode.id!, walk));
    return;
  }

  const responsive = sanitizeResponsiveClasses(
    el.getAttribute('class'),
    report
  );

  const isBlock = BLOCK_TAGS.has(tagName);
  if (isBlock && parentId === markdownId) walk.looseParagraphId = null;

  const flatNode: TemplateNode = {
    id: ulid(),
    nodeType: 'TagElement',
    parentId: isBlock ? parentId : inlineParent(walk, parentId),
    tagName: tagName,
  };

  if (tagName === 'span') {
    flatNode.overrideClasses = responsive;
  }
  if (tagName === 'a') {
    flatNode.href = safeHref(el.getAttribute('href'));
  }

  parsedNodes.push({
    flatNode,
    responsiveClasses: responsive,
  });

  el.childNodes.forEach((child) => walkDom(child, flatNode.id!, walk));
}

function findMostCommonClasses(nodes: ParsedNode[]): ResponsiveClasses {
  if (nodes.length === 0) return {};
  const classCounts = new Map<string, number>();
  const classMap = new Map<string, ResponsiveClasses>();

  nodes.forEach((node) => {
    const key = JSON.stringify(
      node.responsiveClasses,
      Object.keys(node.responsiveClasses).sort()
    );
    classCounts.set(key, (classCounts.get(key) || 0) + 1);
    if (!classMap.has(key)) {
      classMap.set(key, node.responsiveClasses);
    }
  });

  let mostCommonKey = '';
  let maxCount = 0;
  classCounts.forEach((count, key) => {
    if (count > maxCount) {
      maxCount = count;
      mostCommonKey = key;
    }
  });

  return classMap.get(mostCommonKey) || {};
}

/**
 * Calculates the difference between a node's full style and the default theme for its tag.
 * @returns An object with only the override styles, or undefined if there are no overrides.
 */
function calculateOverrides(
  fullStyle: ResponsiveClasses,
  defaultStyle: DefaultClassValue
): ResponsiveClasses | undefined {
  const overrides: ResponsiveClasses = {};
  const viewports: Array<keyof ResponsiveClasses> = [
    'mobile',
    'tablet',
    'desktop',
  ];

  for (const viewport of viewports) {
    const fullVPStyle = fullStyle[viewport];
    const defaultVPStyle = defaultStyle[viewport];

    if (!fullVPStyle) {
      continue;
    }

    for (const key in fullVPStyle) {
      if (
        Object.prototype.hasOwnProperty.call(fullVPStyle, key) &&
        fullVPStyle[key] !== defaultVPStyle?.[key]
      ) {
        if (!overrides[viewport]) {
          overrides[viewport] = {};
        }
        overrides[viewport]![key] = fullVPStyle[key];
      }
    }
  }

  if (Object.keys(overrides).length > 0 && !isDeepEqual(overrides, {})) {
    return overrides;
  }

  return undefined;
}

/**
 * Reconciles classes for a set of final TemplateNodes against a base theme.
 * It discovers the true theme from the content, merges it into the base theme,
 * and then mutates the nodes to only contain true override classes.
 * @param nodes The array of TemplateNode objects to mutate.
 * @param baseDefaults The base theme object to mutate.
 */
function reconcileClasses(
  nodes: TemplateNode[],
  baseDefaults: DefaultClasses
): void {
  const nodesByTag: Record<string, TemplateNode[]> = {};
  const tempParsedNodes: ParsedNode[] = [];

  nodes.forEach((node) => {
    // Create a temporary ParsedNode structure for analysis
    const tempParsedNode: ParsedNode = {
      flatNode: node,
      responsiveClasses: node.overrideClasses || {},
    };
    tempParsedNodes.push(tempParsedNode);

    const tagName = node.tagName;
    if (!['p', 'h2', 'h3', 'h4'].includes(tagName)) {
      return;
    }
    if (!nodesByTag[tagName]) {
      nodesByTag[tagName] = [];
    }
    nodesByTag[tagName].push(node);
  });

  const finalDefaults = JSON.parse(JSON.stringify(baseDefaults));

  for (const tagName in nodesByTag) {
    const nodesForTag = nodesByTag[tagName];
    const tempParsedForTag = nodesForTag.map((n) => ({
      flatNode: n,
      responsiveClasses: n.overrideClasses || {},
    }));

    const commonStyleForTag = findMostCommonClasses(tempParsedForTag);
    const mergedDefault = mergeResponsive(
      finalDefaults[tagName],
      commonStyleForTag
    );
    finalDefaults[tagName] = ensureRequiredViewports(mergedDefault);
  }

  nodes.forEach((node) => {
    const tagName = node.tagName;
    const defaultStyleForTag = finalDefaults[tagName];
    const fullStyle = node.overrideClasses || {};

    if (defaultStyleForTag) {
      const overrides = calculateOverrides(fullStyle, defaultStyleForTag);
      node.overrideClasses = overrides;
    } else if (Object.keys(fullStyle).length > 0 && node.tagName !== 'span') {
      if (!isDeepEqual(fullStyle, {})) {
        node.overrideClasses = fullStyle;
      } else {
        node.overrideClasses = undefined;
      }
    } else if (node.tagName !== 'span') {
      node.overrideClasses = undefined;
    }
  });

  Object.keys(baseDefaults).forEach((key) => delete baseDefaults[key]);
  Object.assign(baseDefaults, finalDefaults);
}

function ensureRequiredViewports(
  responsive: ResponsiveClasses | undefined
): DefaultClassValue {
  const base = responsive || {};
  return {
    mobile: base.mobile || {},
    tablet: base.tablet || {},
    desktop: base.desktop || {},
  };
}

function mergeResponsive(
  base: ResponsiveClasses | DefaultClassValue | undefined,
  override: ResponsiveClasses | DefaultClassValue | undefined
): ResponsiveClasses {
  const merged = base ? JSON.parse(JSON.stringify(base)) : {};
  if (!override) return merged;

  (['mobile', 'tablet', 'desktop'] as Array<keyof ResponsiveClasses>).forEach(
    (vp) => {
      if (override[vp]) {
        if (!merged[vp]) {
          merged[vp] = {};
        }
        merged[vp] = { ...merged[vp], ...override[vp] };
      }
    }
  );

  const result: ResponsiveClasses = {};
  if (merged.mobile && Object.keys(merged.mobile).length > 0)
    result.mobile = merged.mobile;
  if (merged.tablet && Object.keys(merged.tablet).length > 0)
    result.tablet = merged.tablet;
  if (merged.desktop && Object.keys(merged.desktop).length > 0)
    result.desktop = merged.desktop;
  return result;
}

type Viewport = 'mobile' | 'tablet' | 'desktop';

const VIEWPORT_PREFIX: Record<Viewport, string> = {
  mobile: '',
  tablet: 'md:',
  desktop: 'xl:',
};

// Reads one class string of a shell, which is written for one viewport. The
// classes are meant to be plain (the viewport's prefix is added here), but a
// model often writes the prefix anyway: "md:px-8" under tablet. That prefix is
// read once. A class written for a different viewport than its string is dropped.
function shellLayerClasses(
  classString: string | undefined,
  viewport: Viewport,
  report: IngestReport
): Record<string, string> {
  if (typeof classString !== 'string') return {};
  const prefix = VIEWPORT_PREFIX[viewport];
  const classMap = buildResponsiveClassLookup();
  const result: Record<string, string> = {};

  classString
    .split(/\s+/)
    .filter(Boolean)
    .forEach((className) => {
      let plain = className;
      if (prefix && className.startsWith(prefix)) {
        plain = className.slice(prefix.length);
        note(report, 'shell-prefix', className);
      }
      const lookup = classMap.get(plain);
      // Only an unprefixed class is right here: the prefix is the string's own.
      if (lookup && lookup.viewport === 'mobile') {
        result[lookup.key] = lookup.value;
      } else {
        note(report, 'class-dropped', className);
      }
    });

  return result;
}

function shellLayer(
  layer: LLMShellLayer | undefined,
  report: IngestReport
): DefaultClassValue {
  const source = layer && typeof layer === 'object' ? layer : {};
  return {
    mobile: shellLayerClasses(source.mobile, 'mobile', report),
    tablet: shellLayerClasses(source.tablet, 'tablet', report),
    desktop: shellLayerClasses(source.desktop, 'desktop', report),
  };
}

function parseDefaultClassesFromShell(
  llmDefaults: LLMDefaultClasses,
  report: IngestReport
): DefaultClasses {
  const sanitizedDefaults: DefaultClasses = {};
  for (const tagName of Object.keys(llmDefaults)) {
    sanitizedDefaults[tagName] = shellLayer(llmDefaults[tagName], report);
  }
  return sanitizedDefaults;
}

// How a reply's own classes are treated.
// - 'free': the reply styles the pane. Every class it wrote is kept, and where a
//   pane has one text area the commonest set per tag becomes that tag's default.
// - a DefaultClasses: the design is the container (a design-library entry). The
//   reply writes copy only: block elements keep no classes, a span keeps its own.
export type CopyClassMode = 'free' | { container: DefaultClasses };

/**
 * Parses a model's HTML into the nodes of a standard pane, and reports what was
 * repaired and what could not be kept.
 * @param copyHtml The HTML.
 * @param markdownId The parent ID for the top-level nodes.
 * @param mode How the reply's classes are treated; see CopyClassMode.
 */
export function parseAiCopyHtml(
  copyHtml: string,
  markdownId: string,
  mode: CopyClassMode = 'free'
): { nodes: TemplateNode[]; report: IngestReport } {
  const report = emptyReport();
  const parser = new DOMParser();
  const doc = parser.parseFromString(copyHtml, 'text/html');

  const walk: Walk = {
    parsedNodes: [],
    markdownId,
    report,
    looseParagraphId: null,
  };
  doc.body.childNodes.forEach((child) => walkDom(child, markdownId, walk));

  const nodes = walk.parsedNodes.map((pNode) => {
    if (pNode.flatNode.tagName === 'span') return pNode.flatNode;
    if (Object.keys(pNode.responsiveClasses).length === 0) {
      return pNode.flatNode;
    }
    if (mode === 'free') {
      pNode.flatNode.overrideClasses = pNode.responsiveClasses;
    } else {
      note(report, 'block-classes-removed', pNode.flatNode.tagName);
    }
    return pNode.flatNode;
  });

  return { nodes, report };
}

// Reads a shell reply into the shape parseAiPane uses. A reply that is not JSON
// is the one thing that cannot be used at all. Anything missing or misshapen
// inside it is treated as empty, and a background colour that is not a colour
// becomes white.
function readShell(shellJson: string, report: IngestReport): ShellJson {
  let raw: any;
  try {
    raw = JSON.parse(shellJson);
  } catch {
    raw = null;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(
      'The design came back in a form that could not be read. Try again.'
    );
  }

  const isObject = (value: unknown) =>
    !!value && typeof value === 'object' && !Array.isArray(value);

  const shell: ShellJson = {
    bgColour: '#ffffff',
    parentClasses: [],
    defaultClasses: {},
  };

  if (isPaneColour(raw.bgColour)) {
    shell.bgColour = raw.bgColour.trim();
  } else {
    note(report, 'bg-colour');
  }

  if (Array.isArray(raw.parentClasses)) {
    shell.parentClasses = raw.parentClasses.filter(isObject);
    if (shell.parentClasses.length !== raw.parentClasses.length) {
      note(report, 'shell-shape', 'parentClasses');
    }
  } else if (raw.parentClasses !== undefined) {
    note(report, 'shell-shape', 'parentClasses');
  }

  if (isObject(raw.defaultClasses)) {
    for (const tagName of Object.keys(raw.defaultClasses)) {
      if (isObject(raw.defaultClasses[tagName])) {
        shell.defaultClasses[tagName] = raw.defaultClasses[tagName];
      } else {
        note(report, 'shell-shape', `defaultClasses.${tagName}`);
      }
    }
  } else if (raw.defaultClasses !== undefined) {
    note(report, 'shell-shape', 'defaultClasses');
  }

  if (Array.isArray(raw.columns)) {
    shell.columns = raw.columns.map((column: any) => {
      if (isObject(column) && isObject(column.gridClasses)) {
        return { gridClasses: column.gridClasses };
      }
      note(report, 'shell-shape', 'columns');
      return { gridClasses: {} };
    });
  } else if (raw.columns !== undefined) {
    note(report, 'shell-shape', 'columns');
  }

  return shell;
}

// Relative luminance of a six-digit hex colour (WCAG 2), or null.
function luminance(colour: string): number | null {
  const match = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  if (!match) return null;
  const channel = (i: number) => {
    const v = parseInt(match[1].slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

const paletteHex = (colour: string | undefined): string =>
  colour ? tailwindToHex(colour, null) || '' : '';

/**
 * Notes each default text colour of a design that is plainly hard to read
 * against what is behind it: a contrast under 3 to 1, the least WCAG AA allows
 * for any text. (AA asks 4.5 to 1 of body text; that stricter line is not
 * enforced here, because the default design's own link colour does not meet
 * it.) What is behind the text is the element's own background colour, or the
 * innermost wrapper layer that has one, or else the pane's. Nothing is changed.
 * Text over a gradient is not judged, and neither is a colour that is not in
 * the palette.
 */
const MIN_CONTRAST = 3;

function noteLowContrast(
  bgColour: string,
  parentClasses: ParentClassesPayload,
  defaults: DefaultClasses,
  report: IngestReport
): void {
  const layers = parentClasses.map((layer) => layer.mobile || {});
  const hasGradient = layers.some((layer) =>
    Object.keys(layer).some((key) => /^(bgGradient|gradient)/.test(key))
  );
  if (hasGradient) return;
  const layerColour = [...layers].reverse().find((layer) => layer.bgCOLOR);
  const background = layerColour ? paletteHex(layerColour.bgCOLOR) : bgColour;
  const bg = luminance(background);
  if (bg === null) return;

  for (const [tagName, classes] of Object.entries(defaults)) {
    const own = classes?.mobile || {};
    if (Object.keys(own).some((key) => /^(bgGradient|gradient)/.test(key)))
      continue;
    const behind = own.bgCOLOR ? luminance(paletteHex(own.bgCOLOR)) : bg;
    const fg = luminance(paletteHex(own.textCOLOR));
    if (fg === null || behind === null) continue;
    const ratio = (Math.max(behind, fg) + 0.05) / (Math.min(behind, fg) + 0.05);
    if (ratio < MIN_CONTRAST) {
      note(
        report,
        'low-contrast',
        `${tagName} text-${own.textCOLOR} (${ratio.toFixed(1)} to 1)`
      );
    }
  }
}

export type ParsedAiPane = Omit<TemplatePane, 'nodes'> & {
  nodes?: (TemplateMarkdown | GridLayoutNode)[];
};

// Builds a standard pane from a shell (JSON) and copy (HTML): one text area for
// a string of copy, a two-column grid for an array of two. Returns the pane and
// the report of what ingest repaired or could not keep.
export const parseAiPane = (
  shellJson: string,
  copyHtml: string | string[],
  layout: string,
  mode: CopyClassMode = 'free'
): { pane: ParsedAiPane; report: IngestReport } => {
  const shellReport = emptyReport();
  const shell = readShell(shellJson, shellReport);
  const paneId = ulid();

  const shellDefaults = parseDefaultClassesFromShell(
    shell.defaultClasses,
    shellReport
  );
  const parentClasses: ParentClassesPayload = shell.parentClasses.map((layer) =>
    shellLayer(layer, shellReport)
  );
  noteLowContrast(shell.bgColour, parentClasses, shellDefaults, shellReport);

  // --- GRID LAYOUT PATH ---
  // Copy for two columns makes a grid, whatever the shell says about columns: a
  // shell with too few gets plain ones, and one with too many loses the extra.
  if (Array.isArray(copyHtml)) {
    const columns = shell.columns || [];
    if (columns.length !== copyHtml.length) {
      note(shellReport, 'shell-shape', 'columns');
    }
    shell.columns = copyHtml.map(
      (_, index) => columns[index] || { gridClasses: {} }
    );
  }
  if (shell.columns && Array.isArray(copyHtml)) {
    const gridLayoutId = ulid();
    const copyReports: IngestReport[] = [];
    const allNodes: TemplateNode[] = [];

    const childMarkdownNodes = shell.columns.map((column, index) => {
      const markdownId = ulid();
      const gridClasses = shellLayer(column.gridClasses, shellReport);
      const parsed = parseAiCopyHtml(copyHtml[index] || '', markdownId, mode);
      copyReports.push(parsed.report);
      allNodes.push(...parsed.nodes);

      const markdownNode: TemplateMarkdown = {
        id: markdownId,
        nodeType: 'Markdown',
        parentId: gridLayoutId,
        type: 'markdown',
        markdownId: ulid(),
        gridClasses,
        nodes: parsed.nodes,
      };
      return markdownNode;
    });

    // The columns share one set of defaults, so they are reconciled together.
    // A container's defaults are the design's own and are never rewritten.
    if (mode === 'free') reconcileClasses(allNodes, shellDefaults);

    const gridLayoutNode: GridLayoutNode & { nodes: TemplateMarkdown[] } = {
      id: gridLayoutId,
      nodeType: 'GridLayoutNode',
      parentId: paneId,
      type: 'grid-layout',
      parentClasses,
      defaultClasses: shellDefaults,
      gridColumns: {
        mobile: 1,
        tablet: 2,
        desktop: 2,
      },
      nodes: childMarkdownNodes,
    };

    const templatePane = {
      id: paneId,
      nodeType: 'Pane' as const,
      parentId: '',
      title: 'AI Pane',
      slug: `ai-${paneId.slice(-4)}`,
      bgColour: shell.bgColour,
      isDecorative: false,
      gridLayout: gridLayoutNode,
    };
    return {
      pane: templatePane,
      report: mergeReports(shellReport, ...copyReports),
    };
  }

  // --- SINGLE-COLUMN LAYOUT PATH ---
  if (typeof copyHtml === 'string') {
    const markdownId = ulid();
    const parsed = parseAiCopyHtml(copyHtml, markdownId, mode);

    if (mode === 'free') reconcileClasses(parsed.nodes, shellDefaults);

    const markdownNode: TemplateMarkdown = {
      id: markdownId,
      nodeType: 'Markdown',
      parentId: paneId,
      type: 'markdown',
      markdownId: ulid(),
      parentClasses,
      defaultClasses: shellDefaults,
      nodes: parsed.nodes,
    };

    const templatePane = {
      id: paneId,
      nodeType: 'Pane' as const,
      parentId: '',
      title: 'AI Pane',
      slug: `ai-${paneId.slice(-4)}`,
      bgColour: shell.bgColour,
      isDecorative: false,
      markdown: markdownNode,
    };
    return {
      pane: templatePane,
      report: mergeReports(shellReport, parsed.report),
    };
  }

  // Neither a string of copy nor an array of it.
  throw new Error(
    `The design and the copy do not match (${layout}). Try again.`
  );
};

/**
 * Generates a default design shell when AI styling is disabled.
 * Provides a clean, white-label structure compatible with the parser.
 * It holds only classes the parser keeps (a test checks this): a default takes
 * no hover: or focus-visible: class, so none is written here.
 */
export function createDefaultShell(layout: 'standard' | 'grid'): ShellJson {
  const baseDefaults: LLMDefaultClasses = {
    h2: {
      mobile: 'text-3xl font-bold tracking-tight text-gray-900',
      tablet: 'text-4xl',
    },
    h3: {
      mobile: 'text-2xl font-bold tracking-tight text-gray-900',
    },
    p: {
      mobile: 'mt-6 text-lg leading-8 text-gray-600',
    },
    ul: {
      mobile: 'mt-6 list-disc list-outside ml-6 text-gray-600',
    },
    li: {
      mobile: 'mb-2',
    },
    a: {
      mobile: 'text-cyan-600 font-bold',
    },
    button: {
      mobile:
        'rounded-md bg-cyan-600 px-3.5 py-2.5 text-sm font-bold text-white shadow-sm',
    },
  };

  if (layout === 'grid') {
    return {
      bgColour: '#ffffff',
      parentClasses: [
        { mobile: 'mx-auto max-w-7xl' },
        { mobile: 'px-6 py-24', tablet: 'px-8 py-32' },
      ],
      defaultClasses: baseDefaults,
      columns: [
        { gridClasses: { mobile: 'flex flex-col gap-y-4' } }, // Left Column
        { gridClasses: { mobile: 'flex flex-col gap-y-4' } }, // Right Column
      ],
    };
  }

  // Standard Layout
  return {
    bgColour: '#ffffff',
    parentClasses: [
      { mobile: 'mx-auto max-w-3xl text-base leading-7' },
      { mobile: 'px-6 py-24', tablet: 'px-8 py-32' },
    ],
    defaultClasses: baseDefaults,
  };
}
