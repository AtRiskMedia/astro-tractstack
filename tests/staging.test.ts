// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  setStagingMode,
  stagingMode,
  stagingModeStore,
} from '@/stores/backend';
import { getBrandConfig, getFullBrandConfig } from '@/utils/api/brandConfig';
import { PUT } from '@/pages/api/staging';
import { GET, HEAD } from '@/pages/sitemap.xml';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = (path: string) =>
  readFileSync(join(root, 'templates/src', path), 'utf-8');

// Stands in for the Go server: what it answers, by the end of the path.
type Answer = { status?: number; body: unknown } | Error;
let answers: Record<string, Answer>;
let asked: { path: string; init?: RequestInit }[];

beforeEach(() => {
  stagingModeStore.set({});
  answers = {};
  asked = [];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    asked.push({ path, init });
    const key = Object.keys(answers).find((end) => path.endsWith(end));
    const answer = key ? answers[key] : new TypeError('fetch failed');
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body), {
      status: answer.status ?? 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const locals = { tenant: { id: 'one' } };
const put = (body: unknown) =>
  PUT({
    locals,
    request: new Request('https://site.test/api/staging', {
      method: 'PUT',
      headers: { cookie: 'admin_auth_one=abc' },
      body: JSON.stringify(body),
    }),
  } as any);

describe('the staging route', () => {
  it('has the Go server save it, then sets the store of that tenant', async () => {
    answers['/config/advanced'] = { body: { success: true } };
    expect((await put({ on: true })).status).toBe(200);
    expect(stagingMode('one')).toBe(true);
    expect(stagingMode('two')).toBe(false);
    const headers = asked[0].init?.headers as Record<string, string>;
    expect(headers.Cookie).toBe('admin_auth_one=abc');
    expect(headers['X-Tenant-ID']).toBe('one');
    expect(asked[0].init?.body).toBe('{"STAGING_MODE":true}');
    expect((await put({ on: false })).status).toBe(200);
    expect(stagingMode('one')).toBe(false);
  });

  it('leaves the store when it is refused or not answered', async () => {
    for (const status of [401, 403, 500]) {
      answers['/config/advanced'] = { status, body: { error: 'no' } };
      expect((await put({ on: true })).status).toBe(status);
      expect(stagingMode('one')).toBe(false);
    }
    answers['/config/advanced'] = new TypeError('fetch failed');
    expect((await put({ on: true })).status).toBe(502);
    expect(stagingMode('one')).toBe(false);
  });

  it('takes nothing but true and false', async () => {
    for (const body of [{}, { on: 'true' }, null]) {
      expect((await put(body)).status).toBe(400);
    }
    expect(asked).toEqual([]);
  });
});

describe('the brand config tells the store', () => {
  it('from either answer, on and off', async () => {
    answers['/config/brand'] = { body: { STAGING_MODE: true } };
    answers['/config/brand/full'] = { body: {} };
    await getBrandConfig('one');
    expect(stagingMode('one')).toBe(true);
    await getFullBrandConfig('one', '');
    expect(stagingMode('one')).toBe(false);
    answers['/config/brand/full'] = { body: { STAGING_MODE: true } };
    await getFullBrandConfig('one', '');
    expect(stagingMode('one')).toBe(true);
    answers['/config/brand'] = { body: {} };
    await getBrandConfig('one');
    expect(stagingMode('one')).toBe(false);
  });

  it('but not from the defaults given while the Go server is away', async () => {
    setStagingMode('one', true);
    const config = await getBrandConfig('one');
    expect(config.HOME_SLUG).toBe('hello');
    expect(stagingMode('one')).toBe(true);
  });
});

describe('the sitemap', () => {
  const contentMap = {
    body: {
      data: {
        data: [
          { type: 'StoryFragment', slug: 'about', created: '2026-01-01' },
          { type: 'Pane', isContext: true, slug: 'c', created: '2026-01-01' },
        ],
      },
    },
  };

  it('is empty and not kept in staging mode', async () => {
    answers['/config/brand'] = { body: { STAGING_MODE: true } };
    answers['/content/full-map'] = contentMap;
    const got = await GET({ locals } as any);
    const xml = await got.text();
    expect(xml).toContain('<urlset');
    expect(xml).toContain('</urlset>');
    expect(xml).not.toContain('<url>');
    expect(got.headers.get('Cache-Control')).toBe('no-store');
    expect(asked.some(({ path }) => path.includes('full-map'))).toBe(false);
    const head = await HEAD({ locals } as any);
    expect(head.headers.get('Cache-Control')).toBe('no-store');
  });

  it('is as before without it', async () => {
    answers['/config/brand'] = { body: { SITE_URL: 'https://site.test' } };
    answers['/content/full-map'] = contentMap;
    const got = await GET({ locals } as any);
    const xml = await got.text();
    expect(xml).toContain('<loc>https://site.test/about</loc>');
    expect(xml).toContain('<loc>https://site.test/context/c</loc>');
    expect(got.headers.get('Cache-Control')).toBe('public, max-age=3600');
    const head = await HEAD({ locals } as any);
    expect(head.headers.get('Cache-Control')).toBe('public, max-age=3600');
  });
});

describe('every page', () => {
  it('has noindex from the layout, or its own', () => {
    expect(source('layouts/Layout.astro')).toMatch(
      /\(isDraft \|\| noindex \|\| staging\) && \(\s*<meta name="robots" content="noindex" \/>/
    );
    for (const page of ['maint', 'storykeep/init', 'storykeep/logout']) {
      expect(source(`pages/${page}.astro`), page).toContain(
        '{stagingMode(tenantId) && <meta name="robots" content="noindex" />}'
      );
    }
  });

  it('has the banner', () => {
    expect(source('layouts/Layout.astro')).toContain(
      '<StagingBanner place={bannerPlace} />'
    );
    expect(source('pages/maint.astro')).toContain(
      '<StagingBanner place="page" />'
    );
    for (const page of ['[...slug]/edit', 'context/[...contextSlug]/edit']) {
      expect(source(`pages/${page}.astro`), page).toMatch(
        /id="storykeepHeader"[^>]* z-102 [^>]*>\s*<StagingBanner place="editor" \/>/
      );
    }
  });

  it('uses the layout where it used to have its own HTML', () => {
    for (const page of [
      'privacy',
      'terms',
      '404',
      'storykeep/login',
      'storykeep/forgot',
      'storykeep/reset',
    ]) {
      const text = source(`pages/${page}.astro`);
      expect(text, page).toContain('<Layout');
      expect(text, page).not.toContain('<!doctype');
      expect(text, page).not.toContain('DOMContentLoaded');
    }
    expect(source('pages/storykeep/reset.astro')).toContain(
      "brandConfig={{ ...brandConfig, GTAG: '' }}"
    );
  });
});

describe('the banner', () => {
  const banner = source('components/StagingBanner.astro');

  it('has only classes that both stylesheets have', () => {
    const classes = [
      'flex',
      'hidden',
      ...[...banner.matchAll(/'((?:w-full|sticky) [^']+)'/g)].flatMap((m) =>
        m[1].split(' ')
      ),
      ...[...banner.matchAll(/class="([^"]+)"/g)].flatMap((m) =>
        m[1].split(' ')
      ),
    ];
    expect(classes).toContain('bg-amber-400');
    expect(classes).toContain('z-102');
    expect(classes).toContain('bg-black');
    for (const file of ['storykeep.css', 'frontend.css']) {
      const css = readFileSync(join(root, 'templates/css', file), 'utf-8');
      const missing = classes.filter(
        (name) => !css.includes(`.${name.replace(/[.:/]/g, '\\$&')}`)
      );
      expect(missing, file).toEqual([]);
    }
  });

  it('reaches a site', () => {
    const listed = readFileSync(join(root, 'utils/inject-files.ts'), 'utf-8');
    for (const path of [
      'components/StagingBanner.astro',
      'utils/stagingSwitch.ts',
      'pages/api/staging.ts',
    ]) {
      expect(listed).toContain(`'src/${path}'`);
    }
  });
});

describe('Make it yours', () => {
  it('sets staging mode before anything else is saved', () => {
    const form = source('components/storykeep/widgets/MakeItYours.tsx');
    const at = (words: string) => form.indexOf(words);
    expect(at('await switchStaging(data.staging)')).toBeGreaterThan(0);
    expect(at('await switchStaging(data.staging)')).toBeLessThan(
      at('await chooseFonts(')
    );
    expect(at('await chooseFonts(')).toBeLessThan(at('await saveSetupFields('));
    expect(form).toContain('staging: true,\n      },');
  });
});
