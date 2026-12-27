import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RENEW_LIFETIME,
  mintSandboxToken,
  verifySandboxToken,
  visitorAddress,
} from '@/utils/sandboxToken';
import {
  hubOf,
  orderError,
  orderHosting,
  passwordError,
} from '@/utils/press/sandboxSite';
import sandbox from '@/custom/sandbox';
import { packPage } from '@/utils/press/pack';
import { unpack, type Suitcase } from '@/utils/press/unpack';
import { widgetPane } from '@/utils/press/make';

const SID = 'a'.repeat(32);
const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv('PRIVATE_SANDBOX_SECRET', 'a-long-shared-secret');
  vi.stubEnv('PUBLIC_ENABLE_MULTI_TENANT', 'false');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// A Headers in a browser-like test drops "cookie", so the request is made by hand.
const request = (
  token: string,
  sid = SID,
  more: Record<string, string> = {}
) => {
  const headers: Record<string, string> = {
    'x-sandbox-token': token,
    cookie: `other=1; sandbox_sid=${sid}`,
    ...more,
  };
  return {
    headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
  } as unknown as Request;
};

describe('the sandbox token', () => {
  it('runs out in two hours, and is renewed for a week', () => {
    const old = mintSandboxToken(
      'a-long-shared-secret',
      SID,
      Date.now() - 3 * HOUR
    );
    expect(verifySandboxToken(request(old)).ok).toBe(false);
    expect(verifySandboxToken(request(old), RENEW_LIFETIME)).toMatchObject({
      ok: true,
      sid: SID,
    });
    const older = mintSandboxToken(
      'a-long-shared-secret',
      SID,
      Date.now() - 8 * 24 * HOUR
    );
    expect(verifySandboxToken(request(older), RENEW_LIFETIME).ok).toBe(false);
  });

  it('is no good with another cookie, another secret or no time', () => {
    const good = mintSandboxToken('a-long-shared-secret', SID, Date.now());
    expect(verifySandboxToken(request(good)).ok).toBe(true);
    expect(verifySandboxToken(request(good, 'b'.repeat(32))).ok).toBe(false);
    const forged = mintSandboxToken('another', SID, Date.now());
    expect(verifySandboxToken(request(forged)).ok).toBe(false);
    expect(verifySandboxToken(request(`x.${good.split('.')[1]}`)).ok).toBe(
      false
    );
  });

  it('takes an address only from the header the server sets', () => {
    const from = (headers: Record<string, string>, name?: string) =>
      visitorAddress(request('', SID, headers), name);
    expect(from({ 'x-real-ip': '203.0.113.9' })).toBe('203.0.113.9');
    expect(from({ 'x-forwarded-for': '203.0.113.9' })).toBe('');
    expect(
      from({ 'cf-connecting-ip': '2001:db8::1' }, 'CF-Connecting-IP')
    ).toBe('2001:db8::1');
    expect(from({ 'x-real-ip': 'x, y' })).toBe('');
  });
});

describe("a site's own sandbox file", () => {
  const plans = [{ id: 'm', name: 'Monthly', price: '$20' }];

  it('names no hub as it is made', () => {
    expect(hubOf(sandbox)).toBeUndefined();
    expect(hubOf(undefined)).toBeUndefined();
    expect(
      hubOf({ hub: { address: 'https://hub.example/x', plans: [] } })
    ).toBeUndefined();
    expect(
      hubOf({ hub: { address: 'http://hub.example', plans } })
    ).toBeUndefined();
    expect(
      hubOf({ hub: { address: 'https://hub.example/x', plans } })?.address
    ).toBe('https://hub.example');
  });

  it('checks an order before it is sent', () => {
    const order = {
      siteId: 'my-site',
      name: 'Ann',
      email: 'a@b.example',
      password: 'long enough',
      plan: 'm',
    };
    expect(orderError(order)).toBe('');
    expect(orderError({ ...order, siteId: '-x' })).toContain('site id');
    expect(orderError({ ...order, email: 'a' })).toContain('email');
    expect(passwordError('é'.repeat(37))).not.toBe('');
    expect(passwordError('é'.repeat(36))).toBe('');
  });

  it('does not send a draft the hub would turn away', async () => {
    const sent = vi.fn(async () =>
      Response.json({ checkoutUrl: 'https://pay.example/1' })
    );
    vi.stubGlobal('fetch', sent);
    const order = {
      siteId: 'my-site',
      name: 'Ann',
      email: 'a@b.example',
      password: 'long enough',
      plan: 'm',
    };
    await expect(
      orderHosting(
        'https://hub.example',
        order,
        'x'.repeat(13 * 1024 * 1024),
        '/'
      )
    ).rejects.toThrow('too large');
    expect(sent).not.toHaveBeenCalled();
    expect(
      await orderHosting(
        'https://hub.example',
        order,
        '{}',
        'https://a.example/sandbox'
      )
    ).toBe('https://pay.example/1');
    const body = JSON.parse((sent.mock.calls[0] as any)[1].body);
    expect(body).toMatchObject({
      tenant_id: 'my-site',
      initialization_payload: '{}',
      return_to: 'https://a.example/sandbox',
    });
  });
});

describe('a page changed in the sandbox', () => {
  const kit = (): Suitcase => ({
    format: 'tractstack-suitcase',
    version: 1,
    made: { at: '', in: 'sandbox', release: '' },
    source: { kind: 'website', address: '' },
    site: { name: 'A', language: 'en', fonts: '', logo: '' },
    menu: [],
    questions: [{ key: 'why', question: 'Why?', answers: ['One', 'Two'] }],
    pages: [
      {
        key: 'home',
        home: true,
        title: 'Home',
        slug: 'a',
        description: '',
        panes: [
          {
            key: 'a',
            title: 'A',
            kind: 'creative',
            brief: { key: 'k' },
            pane: {
              htmlAst: {
                css: '',
                viewportCss: {},
                tree: [
                  {
                    tag: 'img',
                    id: '01JAAAAAAAAAAAAAAAAAAAAAA1',
                    attrs: { src: 'picture:p1' },
                  },
                  {
                    tag: 'a',
                    id: '01JAAAAAAAAAAAAAAAAAAAAAA2',
                    attrs: { href: 'page:more' },
                  },
                ],
                editableElements: {},
              },
            },
            edited: false,
          },
          {
            key: 'question',
            title: 'Why?',
            kind: 'question',
            pane: { question: 'why', background: '#ffffff' },
            edited: false,
          },
          {
            key: 'b',
            title: 'B',
            kind: 'standard',
            for: [{ question: 'why', answer: 'Two' }],
            pane: {
              template: widgetPane(
                '<h2>Hello</h2>',
                { copy: 'youtube(x|y)', params: ['x', 'y'] },
                '#ffffff',
                false
              ),
            },
            edited: false,
          },
          {
            key: 'c',
            title: 'C',
            kind: 'block',
            pane: { name: 'mailing-list', options: '{}' },
            edited: false,
          },
        ],
      },
      {
        key: 'more',
        home: false,
        title: 'More',
        slug: 'more',
        description: '',
        panes: [],
      },
    ],
    pictures: [
      {
        id: 'p1',
        type: 'image/webp',
        width: 1,
        height: 1,
        alt: '',
        data: 'QUJD',
      },
    ],
  });
  const facts = {
    takenSlugs: [],
    beliefs: [],
    emptyHome: null,
    blocks: ['mailing-list'],
    categories: {},
    hasMenu: true,
  };

  it('goes back into the draft as it stands, and comes out again the same', () => {
    const case1 = kit();
    const first = unpack(case1, facts);
    const page = first.ctx.allNodes.get().get(first.pages[0].id) as any;
    // The reader moves the last section up and takes the block away.
    const [a, question, b] = page.paneIds;
    first.ctx.allNodes
      .get()
      .set(page.id, { ...page, paneIds: [b, a, question] });
    const packed = packPage(first.ctx, page.id, case1, first);
    expect(packed.panes.map((pane) => [pane.key, pane.kind])).toEqual([
      ['b', 'standard'],
      ['a', 'creative'],
      ['question', 'question'],
    ]);
    expect(packed.panes[0].for).toEqual([{ question: 'why', answer: 'Two' }]);
    expect(packed.questions).toEqual(case1.questions);
    const text = JSON.stringify(packed.panes[1]);
    expect(text).toContain('picture:p1');
    expect(text).toContain('page:more');
    expect(text).toContain('"brief":{"key":"k"}');

    const case2 = kit();
    case2.pages[0].panes = JSON.parse(JSON.stringify(packed.panes));
    const second = unpack(case2, facts);
    const again = packPage(second.ctx, second.pages[0].id, case2, second);
    const plain = (value: unknown) =>
      JSON.stringify(value)
        .replace(/[0-7][0-9A-HJKMNP-TV-Z]{25}/g, 'ID')
        .replace(/ID-[^"]*|"slug":"[^"]*"/g, '');
    expect(plain(again.panes[0].pane.template.markdown)).toBe(
      plain(packed.panes[0].pane.template.markdown)
    );
    expect(plain(again.panes[1])).toBe(plain(packed.panes[1]));
  });
});
