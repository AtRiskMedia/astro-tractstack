import { siteLang } from '@/utils/siteLang';
import type { BrandConfig } from '@/types/tractstack';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ENTITIES[char]);

// What a visitor sees at a site whose home page has nothing on it yet: that it is
// being set up, under the site's name once it has one. Never indexed, never cached.
export function beingSetUpPage(brandConfig: BrandConfig): Response {
  const name = escapeHtml(brandConfig.OGTITLE?.trim() || '');
  const notice = 'This site is being set up';
  const html = `<!doctype html>
<html lang="${escapeHtml(siteLang(brandConfig))}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>${name || notice}</title>
  </head>
  <body style="margin:0;font-family:Arial,sans-serif;color:#1f2937;background:#ffffff">
    <main style="min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:24px;box-sizing:border-box">
      <h1 style="margin:0 0 12px;font-size:28px">${name || notice}</h1>
      <p style="margin:0 0 32px">${name ? `${notice}. ` : ''}Please come back soon.</p>
      <a href="/storykeep" style="color:#4b5563;font-size:14px">Sign in</a>
    </main>
  </body>
</html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}
