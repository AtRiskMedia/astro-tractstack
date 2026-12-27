import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  chooseFonts,
  findFonts,
  getFontOptions,
  installFont,
  removeFont,
  sampleFaces,
  uploadFont,
  type FontChoice,
  type FontFamily,
  type FontOptions,
  type FoundFont,
} from '@/utils/api/fontConfig';
import { goBackendUrl } from '@/utils/goBackend';
import { brandConfigStore } from '@/stores/storykeep';
import type { BrandFonts } from '@/types/tractstack';

const button =
  'rounded bg-cyan-600 px-3 py-1.5 text-sm font-bold text-white hover:bg-cyan-700 disabled:opacity-50';
const quietButton =
  'rounded bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 hover:bg-gray-200 disabled:opacity-50';
const field =
  'block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-normal';

const tenant = () => window.TRACTSTACK_CONFIG?.tenantId || 'default';
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong';

// The choice shown as picked: a pair, a heading and a text, or what the site has now.
type Picked = { pair: string } | { heading: string; text: string } | null;

const pickedFrom = (chosen: BrandFonts | null): Picked =>
  !chosen
    ? null
    : chosen.pair
      ? { pair: chosen.pair }
      : { heading: chosen.heading, text: chosen.text };

// This page's own stylesheet of the site's fonts follows the choice, for its samples of
// the site and the social card.
function followChoice(chosen: BrandFonts | null) {
  document.getElementById('site-fonts-css')?.remove();
  if (!chosen) return;
  const link = document.createElement('link');
  link.id = 'site-fonts-css';
  link.rel = 'stylesheet';
  link.href = `/media/css/fonts.css?v=${Date.now()}`;
  document.head.insertBefore(
    link,
    document.head.querySelector('link[href*="storykeep.css"]')
  );
}

export default function FontsSection({ siteName }: { siteName: string }) {
  const [options, setOptions] = useState<FontOptions | null>(null);
  const [picked, setPicked] = useState<Picked>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<FoundFont[] | null>(null);
  const [uploadName, setUploadName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getFontOptions(tenant())
      .then((loaded) => {
        setOptions(loaded);
        setPicked(pickedFrom(loaded.chosen));
      })
      .catch((err) => setError(message(err)));
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await work();
    } catch (err) {
      setError(message(err));
    }
    setBusy(false);
  }

  const heading = (
    <h3 className="text-lg font-bold text-gray-900" id="fonts">
      Fonts
    </h3>
  );
  if (!options) {
    return (
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        {heading}
        <p className="mt-2 text-sm text-gray-600" role="status">
          {error || 'Loading fonts...'}
        </p>
      </div>
    );
  }

  const families = [...options.core.families, ...options.added];
  const family = (id: string) => families.find((item) => item.id === id);
  const changed =
    JSON.stringify(picked) !== JSON.stringify(pickedFrom(options.chosen));
  const pick = (next: Picked) => {
    setPicked(next);
    setSaved(false);
  };

  const save = () =>
    run(async () => {
      const chosen = await chooseFonts(tenant(), (picked || {}) as FontChoice);
      setOptions({ ...options, chosen });
      setPicked(pickedFrom(chosen));
      const brand = brandConfigStore.get();
      if (brand) {
        brandConfigStore.set({ ...brand, BRAND_FONTS: chosen || undefined });
      }
      followChoice(chosen);
      setSaved(true);
    });

  const addFamily = (added: FontFamily) => {
    setOptions({
      ...options,
      added: [...options.added.filter((item) => item.id !== added.id), added],
    });
    const beside =
      picked && 'text' in picked
        ? picked.text
        : options.core.pairs.find(
            (pair) => picked && 'pair' in picked && pair.id === picked.pair
          )?.text;
    pick({ heading: added.id, text: beside || added.id });
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => setFound(await findFonts(tenant(), query)));
  };
  const upload = (event: FormEvent) => {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError('Choose a woff2 file first.');
    void run(async () => {
      addFamily(await uploadFont(tenant(), uploadName, file));
      setUploadName('');
      if (fileRef.current) fileRef.current.value = '';
    });
  };

  const card = (chosen: boolean) =>
    `block cursor-pointer rounded-lg border p-4 ${chosen ? 'border-cyan-600 bg-cyan-50' : 'border-gray-200 bg-white hover:bg-gray-50'}`;
  const own = picked && 'heading' in picked ? picked : null;

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-6">
      <style>{sampleFaces(options, goBackendUrl())}</style>
      {heading}
      <p className="mt-1 text-sm text-gray-600">
        One typeface for headings and one for reading, on every page of your
        site.
      </p>

      <fieldset className="mt-4" disabled={busy}>
        <legend className="sr-only">Fonts</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className={card(picked === null)}>
            <input
              type="radio"
              name="font-pair"
              className="mr-2"
              checked={picked === null}
              onChange={() => pick(null)}
            />
            <span className="text-sm font-bold text-gray-900">
              What the site has now
            </span>
            <span className="mt-1 block text-sm text-gray-600">
              The fonts in your site's own stylesheet.
            </span>
          </label>
          {options.core.pairs.map((pair) => {
            const title = family(pair.heading);
            const text = family(pair.text);
            if (!title || !text) return null;
            const chosen =
              !!picked && 'pair' in picked && picked.pair === pair.id;
            return (
              <label key={pair.id} className={card(chosen)}>
                <input
                  type="radio"
                  name="font-pair"
                  className="mr-2"
                  checked={chosen}
                  onChange={() => pick({ pair: pair.id })}
                />
                <span className="text-sm text-gray-600">
                  {title.id === text.id
                    ? title.name
                    : `${title.name} and ${text.name}`}
                </span>
                <span
                  className="mt-2 block break-words text-gray-900"
                  style={{
                    fontFamily: `'sample-${title.id}', ${title.generic}`,
                    fontWeight: pair.headingWeight,
                    fontSize: 28,
                    lineHeight: 1.15,
                  }}
                >
                  {siteName}
                </span>
                <span
                  className="mt-1 block text-gray-700"
                  style={{
                    fontFamily: `'sample-${text.id}', ${text.generic}`,
                    fontSize: 16,
                  }}
                >
                  Open Tuesday to Saturday, <b>10 to 6</b>. Écrivez-nous!
                </span>
              </label>
            );
          })}
        </div>

        {options.canAdd && (
          <details className="mt-4" open={own !== null || undefined}>
            <summary className="cursor-pointer text-sm font-bold text-gray-900">
              Use other fonts
            </summary>
            <div className="mt-3 space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {(['heading', 'text'] as const).map((part) => (
                  <label
                    key={part}
                    className="block text-sm font-bold text-gray-700"
                  >
                    {part === 'heading' ? 'Headings' : 'Reading'}
                    <select
                      className={field}
                      value={own?.[part] || ''}
                      onChange={(event) => {
                        const id = event.target.value;
                        pick({
                          heading: own?.heading || id,
                          text: own?.text || id,
                          [part]: id,
                        });
                      }}
                    >
                      {!own && <option value="">As in the pair above</option>}
                      {families.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                    <span
                      className="mt-2 block break-words font-normal text-gray-900"
                      style={{
                        fontFamily: `'sample-${own?.[part]}'`,
                        fontSize: part === 'heading' ? 24 : 16,
                      }}
                    >
                      {own && siteName}
                    </span>
                  </label>
                ))}
              </div>
              {options.added.length > 0 && (
                <ul className="space-y-1">
                  {options.added.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-sm text-gray-700"
                    >
                      {item.name}
                      <button
                        type="button"
                        className={quietButton}
                        aria-label={`Remove ${item.name}`}
                        onClick={() =>
                          void run(async () => {
                            await removeFont(tenant(), item.id);
                            setOptions({
                              ...options,
                              added: options.added.filter(
                                (other) => other.id !== item.id
                              ),
                            });
                            if (
                              own?.heading === item.id ||
                              own?.text === item.id
                            ) {
                              pick(pickedFrom(options.chosen));
                            }
                          })
                        }
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={search} className="space-y-2">
                <label className="block text-sm font-bold text-gray-700">
                  Find a font by name
                  <span className="flex gap-2">
                    <input
                      className={field}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Lora"
                    />
                    <button type="submit" className={quietButton}>
                      Find
                    </button>
                  </span>
                </label>
                <p className="text-sm text-gray-600">
                  From Fontsource: open fonts, free to use on any site. The one
                  you add is copied to yours.
                </p>
                {found?.length === 0 && (
                  <p className="text-sm text-gray-600">
                    No open font has that name.
                  </p>
                )}
                {found && found.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {found.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={quietButton}
                          onClick={() =>
                            void run(async () =>
                              addFamily(await installFont(tenant(), item.id))
                            )
                          }
                        >
                          Add {item.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </form>
              <form onSubmit={upload} className="space-y-2">
                <label className="block text-sm font-bold text-gray-700">
                  Or upload your own
                  <input
                    className={field}
                    value={uploadName}
                    onChange={(event) => setUploadName(event.target.value)}
                    placeholder="Its name"
                    maxLength={60}
                  />
                </label>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".woff2,font/woff2"
                  aria-label="Font file"
                  className="block text-sm text-gray-700"
                />
                <button type="submit" className={quietButton}>
                  Upload
                </button>
                <p className="text-sm text-gray-600">
                  A woff2 file, 2 MB at most, that you have the right to use on
                  a website.
                </p>
              </form>
            </div>
          </details>
        )}
      </fieldset>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          className={button}
          disabled={busy || !changed}
          onClick={() => void save()}
        >
          {busy ? 'Working...' : 'Save fonts'}
        </button>
        <span role="status" className="text-sm text-gray-600">
          {saved && !changed && 'Saved. Every page has them now.'}
        </span>
      </div>
    </div>
  );
}
