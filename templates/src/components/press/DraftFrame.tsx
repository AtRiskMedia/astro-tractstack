import { useEffect, useRef, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ListBlock from '@/components/codehooks/ListBlock';
import { brandColours } from '@/utils/press/look';
import { listOptions } from '@/utils/press/make';
import { hookOf, nodesOf } from '@/utils/press/lists';
import { escapeHtml, framePage, paneHtml } from '@/utils/press/show';
import { plainHtml } from '@/utils/press/bring';
import { isListKind, type PressPane, type PressView } from '@/utils/press/api';

interface DraftFrameProps {
  view: PressView;
  // Which page is shown.
  page: number;
  onPage: (page: number) => void;
  // The visitor the page is seen as; '' is everyone.
  seenAs: string;
  onSeenAs: (visitor: string) => void;
  pictures: Record<string, string>;
}

function videoHtml(pane: PressPane): string {
  const colour = pane.onDark ? '#ffffff' : '#111827';
  const words = (pane.visibleText || [])
    .map(
      (text) =>
        `<p style="margin-top:12px;font-size:18px">${escapeHtml(text)}</p>`
    )
    .join('');
  return `<section style="background:${pane.background};color:${colour};padding:96px 24px"><div style="max-width:768px;margin:auto"><h2 style="font-family:var(--font-action);font-size:32px;line-height:1.15">${escapeHtml(pane.heading)}</h2>${words}<img style="margin-top:24px;width:100%;aspect-ratio:16/9;object-fit:cover" alt="${escapeHtml(pane.heading)}" src="https://i.ytimg.com/vi/${encodeURIComponent(pane.videoId)}/hqdefault.jpg"></div></section>`;
}

function formHtml(pane: PressPane): string {
  const fields = (
    pane.kind === 'contact-form'
      ? ['Name', 'Email', 'Message']
      : ['Name', 'Email']
  )
    .map(
      (name) =>
        `<p style="margin-top:16px;font-weight:700">${name}</p><div style="border:1px solid #9ca3af;height:${name === 'Message' ? 96 : 44}px;margin-top:4px"></div>`
    )
    .join('');
  return `<section style="background:#fff;color:#111827;padding:80px 24px"><div style="max-width:560px;margin:auto"><h2 style="font-family:var(--font-action);font-size:32px;line-height:1.15">${escapeHtml(pane.heading)}</h2>${(
    pane.visibleText || []
  )
    .map(
      (text) =>
        `<p style="margin-top:12px;font-size:18px">${escapeHtml(text)}</p>`
    )
    .join(
      ''
    )}${fields}<p style="margin-top:20px"><span style="display:inline-block;background:#111827;color:#fff;padding:12px 20px;font-weight:700">${escapeHtml(pane.actions?.[0]?.label || 'Send')}</span></p></div></section>`;
}

const waitingHtml = (pane: PressPane) =>
  `<section style="background:${pane.background};color:${pane.onDark ? '#ffffff' : '#111827'};padding:72px 24px"><div style="max-width:1000px;margin:auto;opacity:.45"><h2 style="font-family:var(--font-action);font-size:36px;line-height:1.1">${escapeHtml(pane.heading)}</h2><p style="margin-top:14px">${pane.draft === 'failed' ? 'This section was not written.' : 'Writing this section…'}</p></div></section>`;

// A list as the site's own block draws it.
function listHtml(
  pane: PressPane,
  view: PressView,
  pictures: Record<string, string>
): string {
  if (!isListKind(pane.kind)) return '';
  const items = view.lists?.[pane.kind] || [];
  return renderToStaticMarkup(
    <ListBlock
      hook={hookOf(pane.kind)}
      options={pane.made?.pane?.options || listOptions(pane, pane.kind, view)}
      items={nodesOf(pane.kind, items, pictures)}
      now={Math.floor(Date.now() / 1000)}
      lang={view.card?.language || 'en'}
    />
  );
}

function html(
  pane: PressPane,
  pictures: Record<string, string>,
  view: PressView
): string {
  if (isListKind(pane.kind)) return listHtml(pane, view, pictures);
  if (!pane.has && pane.kind === 'creative') return waitingHtml(pane);
  if (pane.kind === 'video') return videoHtml(pane);
  if (pane.kind === 'plain') {
    const template = pane.made?.pane?.template;
    const colour = /^#[0-9a-f]{6}$/i.test(template?.bgColour)
      ? template.bgColour
      : '#ffffff';
    return `<section style="background:${colour};padding:96px 24px"><div class="plain">${plainHtml(template)}</div></section>`;
  }
  if (pane.kind !== 'creative') return formHtml(pane);
  const made = pane.made?.pane?.htmlAst;
  return made ? paneHtml(pane.key, made, pictures) : waitingHtml(pane);
}

function questionHtml(view: PressView, seenAs: string): string {
  const answers = view.held
    .filter((pane) => !pane.loose)
    .map((pane) => {
      const chosen = pane.visitor === seenAs;
      return `<button type="button" data-visitor="${escapeHtml(pane.visitor || '')}" aria-pressed="${chosen}" style="border:2px solid #111827;padding:12px 18px;font-weight:700;${chosen ? 'background:#111827;color:#fff' : 'background:#fff;color:#111827'}">${escapeHtml(pane.answer || '')}</button>`;
    })
    .join('');
  return `<section style="background:${view.look?.palette.paper || '#fff'};color:#111827;padding:64px 24px"><div style="max-width:768px;margin:auto"><h2 style="font-family:var(--font-action);font-size:28px;line-height:1.2">${escapeHtml(view.question)}</h2><div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:20px">${answers}</div></div></section>`;
}

// The draft as a visitor would see it, section by section as they come. It is only a
// view: a press on an answer changes what is shown here, and is kept nowhere.
export default function DraftFrame({
  view,
  page,
  onPage,
  seenAs,
  onSeenAs,
  pictures,
}: DraftFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(0);
  const [height, setHeight] = useState(600);
  const source = framePage(
    view.fontCss,
    [
      getComputedStyle(document.documentElement).getPropertyValue(
        '--font-action'
      ) || 'inherit',
      getComputedStyle(document.documentElement).getPropertyValue(
        '--font-main'
      ) || 'inherit',
    ],
    view.look && brandColours(view.look.palette)
  );
  const latest = useRef({ view, onPage, onSeenAs });
  latest.current = { view, onPage, onSeenAs };

  useEffect(() => {
    const body = frame.current?.contentDocument?.body;
    if (!body || !ready) return;
    const shown = view.pages[page];
    const wanted: [string, string][] = [];
    (shown?.panes || []).forEach((pane, index) => {
      wanted.push([pane.key, html(pane, pictures, view)]);
      if (page !== 0 || index !== 0) return;
      if (view.question) wanted.push(['question', questionHtml(view, seenAs)]);
      for (const held of view.held) {
        if (held.loose || (held.visitor === seenAs && seenAs !== '')) {
          wanted.push([held.key, html(held, pictures, view)]);
        }
      }
    });
    if (shown && shown.panes.length === 0) {
      wanted.push([
        'planning',
        `<section style="padding:96px 24px"><p style="max-width:768px;margin:auto;font-size:18px">Planning this page…</p></section>`,
      ]);
    }
    // Only what changed is drawn again, so the page does not jump while it is read.
    const have = new Map(
      [...body.children].map((element) => [
        element.getAttribute('data-key'),
        element as HTMLElement,
      ])
    );
    wanted.forEach(([key, content], index) => {
      let element = have.get(key);
      have.delete(key);
      if (!element) {
        element = body.ownerDocument.createElement('div');
        element.setAttribute('data-key', key);
      }
      if ((element as any).drawn !== content) {
        element.innerHTML = content;
        (element as any).drawn = content;
      }
      if (body.children[index] !== element) {
        body.insertBefore(element, body.children[index] || null);
      }
    });
    have.forEach((element) => element.remove());
  }, [view, page, seenAs, pictures, ready]);

  useEffect(() => {
    const inside = frame.current?.contentDocument;
    if (!inside?.body || !ready) return;
    const measure = () =>
      setHeight(
        Math.max(400, Math.ceil(inside.body.getBoundingClientRect().height))
      );
    const watch = new ResizeObserver(measure);
    watch.observe(inside.body);
    const press = (event: Event) => {
      const target = event.target as Element;
      const answer = target.closest?.('[data-visitor]');
      if (answer) {
        latest.current.onSeenAs(answer.getAttribute('data-visitor') || '');
        return;
      }
      const link = target.closest?.('a');
      if (!link) return;
      event.preventDefault();
      const to = /^page:(.+)$/.exec(link.getAttribute('href') || '')?.[1];
      const index = latest.current.view.pages.findIndex(
        (item, at) => (at === 0 ? 'home' : item.slug.replace(/^\//, '')) === to
      );
      if (index >= 0) latest.current.onPage(index);
    };
    inside.addEventListener('click', press);
    return () => {
      watch.disconnect();
      inside.removeEventListener('click', press);
    };
  }, [ready]);

  return (
    <iframe
      ref={frame}
      title="Your draft"
      // As tall as its page, so it never scrolls. With a scrollbar its page is narrower
      // and shorter, the height is measured from that, and the scrollbar stays.
      scrolling="no"
      sandbox="allow-same-origin"
      srcDoc={source}
      onLoad={() => setReady((count) => count + 1)}
      style={{ height }}
      className="block w-full bg-white"
    />
  );
}
