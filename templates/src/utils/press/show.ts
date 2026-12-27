import { scopedPaneCss } from '@/utils/compositor/scopeCss';
import { serializeAstToHtml } from '@/utils/compositor/htmlAst';
import { goBackendUrl } from '@/utils/goBackend';
import type { CreativePanePayload } from '@/types/compositorTypes';

// How a draft is drawn before it is a page: each section in one frame of its own, away
// from StoryKeep's styles, in the draft's own typefaces.

const RESET = `*,:before,:after{box-sizing:border-box;border:0 solid}html{-webkit-text-size-adjust:100%;line-height:1.5}body{margin:0;overflow-x:hidden;background:#fff;color:#111;font-family:var(--font-main),system-ui,sans-serif}h1,h2,h3,h4,h5,h6,p,ul,ol,figure,blockquote{margin:0;padding:0;font-size:inherit;font-weight:inherit}ul,ol{list-style:none}a{color:inherit;text-decoration:inherit}button{font:inherit;color:inherit;background:none;padding:0;cursor:pointer}img,svg{display:block;max-width:100%}img{height:auto}.plain{max-width:768px;margin:auto;font-size:18px;line-height:1.7}.plain h2{font-family:var(--font-action);font-size:36px;line-height:1.15}.plain h3{font-size:24px;margin-top:24px}.plain p,.plain ul,.plain ol{margin-top:18px}.plain ul{list-style:disc;padding-left:24px}`;

// The page a frame is given: no script runs in it.
// brand is the site's eight colours, which its blocks are drawn in.
export function framePage(
  fontCss: string,
  siteFonts?: [string, string],
  brand?: string[] | null
) {
  const [heading, text] = fontCss
    ? ["'Site-Heading'", "'Site-Text'"]
    : siteFonts || ['inherit', 'inherit'];
  const faces = fontCss.replace(/url\('\//g, `url('${goBackendUrl()}/`);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${faces}</style><style>${RESET}:root{--font-action:${heading};--font-main:${text}${(brand || []).map((colour, index) => `;--brand-${index + 1}:#${colour.replace('#', '')}`).join('')}}</style></head><body></body></html>`;
}

export const PICTURE = /^picture:(p\d+)$/;

// A creative pane as HTML, with its pictures' data in place of their names.
export function paneHtml(
  key: string,
  pane: CreativePanePayload,
  pictures: Record<string, string>
): string {
  const { className, css } = scopedPaneCss(pane.css || '', `press-${key}`);
  const html = serializeAstToHtml(pane.tree).replace(
    /src="picture:([a-zA-Z0-9-]+)"/g,
    (_, id: string) => `src="${pictures[id] || ''}"`
  );
  return `<style>${css}</style><div class="${className}">${html}</div>`;
}

export const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
