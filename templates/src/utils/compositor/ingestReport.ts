// What ingest did to a model's reply (or to pasted HTML) on its way into a pane.
// A repair fixed something and lost nothing. Anything else was lost, and is what
// the editor shows and what a second try is told to avoid.

export type IngestKind =
  // standard panes
  | 'text-wrapped'
  | 'tag-unwrapped'
  | 'tag-dropped'
  | 'class-dropped'
  | 'block-classes-removed'
  | 'shell-prefix'
  | 'shell-shape'
  | 'bg-colour'
  | 'low-contrast'
  // creative panes
  | 'wrapper-renamed'
  | 'h1-renamed'
  | 'text-made-editable'
  | 'link-freed'
  | 'svg-restyled'
  | 'payload-dropped'
  | 'css-dropped'
  | 'dead-breakpoint'
  | 'element-removed'
  | 'text-not-editable'
  | 'link-not-configurable'
  | 'link-unset';

export type IngestItem = {
  kind: IngestKind;
  // true: fixed, nothing lost. false: something was lost.
  repaired: boolean;
  count: number;
  // Class names or tag names, each once.
  detail: string[];
};

export type IngestReport = { items: IngestItem[] };

const REPAIRS: IngestKind[] = [
  'text-wrapped',
  'tag-unwrapped',
  'block-classes-removed',
  'shell-prefix',
  'shell-shape',
  'wrapper-renamed',
  'h1-renamed',
  'text-made-editable',
  'link-freed',
  'svg-restyled',
];

export const emptyReport = (): IngestReport => ({ items: [] });

// Records one occurrence of a kind, with the class or tag it concerns.
export function note(
  report: IngestReport,
  kind: IngestKind,
  detail?: string,
  count = 1
): void {
  let item = report.items.find((i) => i.kind === kind);
  if (!item) {
    item = { kind, repaired: REPAIRS.includes(kind), count: 0, detail: [] };
    report.items.push(item);
  }
  item.count += count;
  if (detail && !item.detail.includes(detail)) item.detail.push(detail);
}

export function mergeReports(...reports: IngestReport[]): IngestReport {
  const merged = emptyReport();
  for (const report of reports) {
    for (const item of report.items) {
      if (item.detail.length === 0)
        note(merged, item.kind, undefined, item.count);
      item.detail.forEach((detail, index) =>
        note(merged, item.kind, detail, index === 0 ? item.count : 0)
      );
    }
  }
  return merged;
}

// The items where something was lost.
export const ingestLost = (report: IngestReport): IngestItem[] =>
  report.items.filter((item) => !item.repaired);

const MAX_NAMES = 10;

function names(detail: string[]): string {
  const shown = detail.slice(0, MAX_NAMES).join(', ');
  const more = detail.length - MAX_NAMES;
  return more > 0 ? `${shown} and ${more} more` : shown;
}

const plural = (count: number, one: string, many: string) =>
  count === 1 ? one : many;

const ELEMENT_NAMES: Record<string, string> = {
  img: 'An image',
  picture: 'An image',
  table: 'A table',
  form: 'A form',
  input: 'A form field',
  textarea: 'A form field',
  select: 'A form field',
  label: 'A form label',
  iframe: 'An embedded frame',
  video: 'A video',
  audio: 'An audio player',
  svg: 'A drawing',
  canvas: 'A canvas',
  script: 'A script',
  style: 'A style block',
};

const elementName = (tag: string) => ELEMENT_NAMES[tag] || `A <${tag}> element`;

// What the editor shows for one lost item: one or more plain sentences.
export function ingestMessages(item: IngestItem): string[] {
  const n = item.count;
  switch (item.kind) {
    case 'class-dropped':
      return [
        `${n} ${plural(n, 'style was', 'styles were')} not used because TractStack has no such class: ${names(item.detail)}`,
      ];
    case 'tag-dropped':
      return item.detail.map((tag) =>
        tag === 'img' || tag === 'picture'
          ? 'An image was left out. Add images in the editor.'
          : tag === 'table' || tag === 'form'
            ? `${elementName(tag)} was left out; its text was kept.`
            : `${elementName(tag)} was left out.`
      );
    case 'bg-colour':
      return ['The background colour could not be read, so the pane is white.'];
    case 'low-contrast':
      return [
        `${n} text ${plural(n, 'colour is', 'colours are')} hard to read on this background: ${names(item.detail)}`,
      ];
    case 'payload-dropped':
      return [
        `${n} video ${plural(n, 'button has', 'buttons have')} settings that could not be read. Set ${plural(n, 'it', 'each one')} in the editor.`,
      ];
    case 'css-dropped':
      return [
        `${n} ${plural(n, 'part', 'parts')} of this pane's own CSS ${plural(n, 'is', 'are')} not in the new version: ${names(item.detail)}`,
      ];
    case 'dead-breakpoint':
      return [
        `${n} ${plural(n, 'style uses', 'styles use')} a screen size TractStack doesn't have, so ${plural(n, 'it does', 'they do')} nothing: ${names(item.detail)}`,
      ];
    case 'element-removed':
      return item.detail.map(
        (tag) =>
          `${elementName(tag)} was removed. Creative panes can't hold ${tag === 'form' ? 'forms' : `<${tag}>`}.`
      );
    case 'text-not-editable':
      return [
        "Some text is not in a heading, paragraph or list item. It can't be edited later.",
      ];
    case 'link-not-configurable':
      return [
        `${n} ${plural(n, 'link or button sits', 'links or buttons sit')} inside a heading or list item. ${plural(n, 'Its', 'Their')} destination can't be set in the editor.`,
      ];
    case 'link-unset':
      return [
        `${n} ${plural(n, 'link has', 'links have')} no destination yet. Set ${plural(n, 'it', 'each one')} in the editor.`,
      ];
    default:
      return [];
  }
}

// Every sentence for everything that was lost.
export const ingestWarnings = (report: IngestReport): string[] =>
  ingestLost(report).flatMap(ingestMessages);

// The same items as instructions for the model's second try. An unset link is
// not a fault of the reply: a destination is set by the site owner.
export function ingestFaults(report: IngestReport): string[] {
  return ingestLost(report).flatMap((item): string[] => {
    switch (item.kind) {
      case 'class-dropped':
        return [
          `Do not use these classes, they are not available: ${item.detail.join(' ')}`,
        ];
      case 'tag-dropped':
        return [
          `Do not use these elements, they are not available: ${item.detail.map((t) => `<${t}>`).join(' ')}`,
        ];
      case 'bg-colour':
        return ['bgColour must be a hex colour such as #0d1117.'];
      case 'low-contrast':
        return [
          `These default text colours are hard to read against what is behind them. Body text needs a contrast of 4.5 to 1 and headings 3 to 1. Choose a shade further from the background: ${item.detail.join('; ')}`,
        ];
      case 'css-dropped':
        return [
          `The current section's CSS has these and your reply does not: ${item.detail.join('; ')}. Unless the request asked to remove them, keep them: in the <style> block, rewritten under class names of your own that you also put on the elements, or as a Tailwind class where a class can say it.`,
        ];
      case 'dead-breakpoint':
        return [`Only md: and xl: exist. Do not use: ${item.detail.join(' ')}`];
      case 'element-removed':
        return [
          `Do not use these elements, they are removed from the page: ${item.detail.map((t) => `<${t}>`).join(' ')}`,
        ];
      case 'text-not-editable':
        return [
          'Put all text inside a heading (h2 to h6), a <p> or an <li>. Text directly inside a <div> or a <span> that is not within one of those cannot be edited. The label of a link or button is the one exception.',
        ];
      case 'link-not-configurable':
        return [
          'Do not put an <a>, <button> or <img> inside a heading, a <p> or an <li>. Place it beside them, as a sibling.',
        ];
      default:
        return [];
    }
  });
}
