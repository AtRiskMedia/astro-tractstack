import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arrivalOf } from '@/lib/arrival';
import { campaignLink, codeFromName } from '@/utils/api/campaignConfig';

const arrive = (address: string, headers: Record<string, string> = {}) =>
  arrivalOf(new URL(address), new Headers(headers));

describe('where a visitor came from', () => {
  it('is the ending of a campaign link', () => {
    expect(arrive('https://a.com/?from=lighting-video')).toEqual({
      code: 'lighting-video',
    });
    expect(arrive('https://a.com/?from=%20Lighting-Video')).toEqual({
      code: 'lighting-video',
    });
  });

  it('is nothing for an ending no link could have', () => {
    for (const from of ['', '/storykeep', 'a b', 'a--b', 'x'.repeat(41)]) {
      expect(
        arrive(`https://a.com/?from=${encodeURIComponent(from)}`)
      ).toBeUndefined();
    }
    expect(arrive('https://a.com/')).toBeUndefined();
  });

  it('is the host name of the site that linked here, and no more of it', () => {
    expect(
      arrive('https://a.com/', {
        referer: 'https://www.Example.org:8443/private/page?token=1#x',
      })
    ).toEqual({ referrerHost: 'example.org' });
  });

  it('is never the site itself, by any of its names', () => {
    const referer = 'https://www.a.com/people';
    expect(arrive('https://a.com/', { referer })).toBeUndefined();
    expect(
      arrive('http://localhost:4321/', { referer, host: 'a.com' })
    ).toBeUndefined();
    expect(
      arrive('http://localhost:4321/', {
        referer,
        host: 'localhost:4321',
        'x-forwarded-host': 'a.com',
      })
    ).toBeUndefined();
  });

  it('is nothing for a header that is no web address', () => {
    for (const referer of ['about:blank', 'nonsense', 'android-app://x.y']) {
      expect(arrive('https://a.com/', { referer })).toBeUndefined();
    }
  });
});

describe('a campaign link', () => {
  it('ends as its name suggests, in letters a link can hold', () => {
    expect(codeFromName('Lighting video, part 2')).toBe(
      'lighting-video-part-2'
    );
    expect(codeFromName('  Été à Montréal! ')).toBe('ete-a-montreal');
    expect(codeFromName('!!!')).toBe('');
    expect(codeFromName(`${'a'.repeat(39)} b`)).toBe('a'.repeat(39));
  });

  it("goes to the page, and to the home page at the site's own address", () => {
    expect(campaignLink('https://a.com', 'hello', 'hello', 'x')).toBe(
      'https://a.com/?from=x'
    );
    expect(campaignLink('https://a.com/', 'hello', 'people', 'x')).toBe(
      'https://a.com/people?from=x'
    );
  });
});

it('every campaign file reaches a site', () => {
  const listed = readFileSync('utils/inject-files.ts', 'utf-8');
  for (const file of [
    'src/lib/arrival.ts',
    'src/utils/api/campaignConfig.ts',
    'src/components/storykeep/CampaignsModal.tsx',
  ]) {
    expect(listed).toContain(`'../templates/${file}'`);
  }
});
