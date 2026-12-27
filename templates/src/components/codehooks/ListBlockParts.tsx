import type { ReactNode } from 'react';
import { BAND_COLOURS, type ListOptions } from '@/constants/listBlocks';
import {
  dayWords,
  isoDate,
  splitText,
  type ListItem,
  type ListNode,
  type ListPage,
  type ListPhoto,
} from '@/utils/listBlocks';

// What the four list blocks share. They are drawn on the server with no script, and the
// preview of a draft draws the same components, so their styles are plain CSS of their own:
// no Tailwind class, only the site's colours and typefaces.

export interface ListBlockProps {
  options: ListOptions;
  // The resources of the block's category.
  items: ListNode[];
  // Pages of the site; the News block takes the articles from them.
  articles?: ListPage[];
  // Seconds since 1970.
  now: number;
  // The site's language, as a tag.
  lang?: string;
}

const CSS = `
.t8k-list{container-type:inline-size;background:var(--list-bg);color:var(--list-ink);font-family:var(--font-main),system-ui,sans-serif;font-size:18px;line-height:1.6;text-align:left}
.t8k-list *{box-sizing:border-box}
.t8k-list h2,.t8k-list h3,.t8k-list h4,.t8k-list p,.t8k-list ul{margin:0;padding:0}
.t8k-list ul{list-style:none}
.t8k-list a{color:inherit;text-decoration:underline;text-decoration-color:var(--brand-3);text-decoration-thickness:2px;text-underline-offset:4px}
.t8k-list a:hover{text-decoration-thickness:4px}
.t8k-list a:focus-visible,.t8k-list summary:focus-visible{outline:3px solid currentColor;outline-offset:4px}
.t8k-list img{display:block;width:100%;height:auto;max-width:none}
.t8k-list-in{max-width:1152px;margin:0 auto;padding:64px 24px}
.t8k-list-title{font-family:var(--font-action),system-ui,sans-serif;font-size:36px;font-weight:700;line-height:1.1;text-wrap:balance;margin-bottom:40px!important}
.t8k-list-group{font-family:var(--font-action),system-ui,sans-serif;font-size:26px;font-weight:700;line-height:1.2;padding-top:20px!important;border-top:3px solid var(--brand-3)}
.t8k-list-part+.t8k-list-part{margin-top:64px}
.t8k-list-group+*{margin-top:28px!important}
.t8k-list-name{font-family:var(--font-action),system-ui,sans-serif;font-size:22px;font-weight:700;line-height:1.25;text-wrap:balance;overflow-wrap:anywhere}
.t8k-list-date{font-size:16px;font-weight:700;line-height:1.4}
.t8k-list-text{overflow-wrap:break-word}
.t8k-list-text p+p,.t8k-list-text p+details,.t8k-list-text details p+p{margin-top:12px}
.t8k-list-text summary{display:inline-block;padding:8px 0;font-weight:700;cursor:pointer;list-style:none;text-decoration:underline;text-decoration-color:var(--brand-3);text-decoration-thickness:2px;text-underline-offset:4px}
.t8k-list summary::-webkit-details-marker{display:none}
.t8k-list-text details[open] summary,.t8k-list-text:has(details[open]) .t8k-list-cut{display:none}
.t8k-list-off{display:inline-block;border:2px solid currentColor;padding:2px 10px;font-size:15px;font-weight:700}
@container (min-width:800px){.t8k-list-in{padding:96px 40px}.t8k-list-title{font-size:52px;margin-bottom:56px!important}.t8k-list-group{font-size:30px}}
@media print{.t8k-list-text details>*{display:block}}
`;

const colour = (n: number) => `var(--brand-${n})`;

export function ListFrame({
  options,
  css,
  children,
}: {
  options: ListOptions;
  css: string;
  children: ReactNode;
}) {
  const [background, ink] = BAND_COLOURS[options.band];
  return (
    <section
      className="t8k-list"
      style={
        {
          '--list-bg': colour(background),
          '--list-ink': colour(ink),
        } as Record<string, string>
      }
    >
      <style dangerouslySetInnerHTML={{ __html: CSS + css }} />
      <div className="t8k-list-in">
        {options.title && <h2 className="t8k-list-title">{options.title}</h2>}
        {children}
      </div>
    </section>
  );
}

// A heading one level under what is above it: the block's own heading, then a group's.
export function Heading({
  above,
  className,
  children,
}: {
  above: number;
  className: string;
  children: ReactNode;
}) {
  const Tag = `h${Math.min(6, 2 + above)}` as 'h2';
  return <Tag className={className}>{children}</Tag>;
}

export function Photo({ photo, sizes }: { photo: ListPhoto; sizes: string }) {
  // The name stands beside it, so a description would only say it twice.
  return (
    <img
      src={photo.src}
      {...(photo.srcSet && { srcSet: photo.srcSet, sizes })}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

// A link to somewhere else opens as a link does; only its address is checked.
export function Named({ item }: { item: ListItem }) {
  return item.link ? <a href={item.link}>{item.title}</a> : <>{item.title}</>;
}

// "cut" says the last of them stops in the middle of a sentence.
const paragraphs = (text: string, cut = false) =>
  text
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part, index, all) => (
      <p key={index}>
        {part}
        {cut && index === all.length - 1 && (
          <span className="t8k-list-cut">…</span>
        )}
      </p>
    ));

export function LongText({
  text,
  more,
  about,
  whole = false,
}: {
  text: string;
  more: string;
  // Whose text it is, for someone who hears "More" and sees nothing.
  about: string;
  whole?: boolean;
}) {
  if (!text) return null;
  const [lead, rest] = whole ? [text, ''] : splitText(text);
  return (
    <div className="t8k-list-text">
      {paragraphs(lead, !!rest && !/[.!?…]$/.test(lead))}
      {rest && (
        <details>
          <summary aria-label={`${more}: ${about}`}>{more}</summary>
          {paragraphs(rest)}
        </details>
      )}
    </div>
  );
}

export function Dated({
  item,
  tz,
  lang,
}: {
  item: ListItem;
  tz: string;
  lang: string;
}) {
  if (!item.date) {
    return item.when ? <p className="t8k-list-date">{item.when}</p> : null;
  }
  return (
    <p className="t8k-list-date">
      <time dateTime={isoDate(item.date)}>{dayWords(item.date, tz, lang)}</time>
    </p>
  );
}
